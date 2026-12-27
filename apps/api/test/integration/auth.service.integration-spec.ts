import { randomUUID } from "node:crypto";
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { AuthService } from "../../src/auth/auth.service.js";
import type { EnvConfig } from "../../src/config/env.schema.js";
import * as schema from "../../src/database/schema.js";

describe("AuthService (integration)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let service: AuthService;
  const createdUserIds: string[] = [];
  const createdTenantIds: string[] = [];

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });
    const config = new ConfigService<EnvConfig, true>({
      NODE_ENV: "test",
      PORT: 3000,
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: process.env.DATABASE_URL!,
      JWT_ACCESS_SECRET: "a".repeat(32),
      JWT_REFRESH_SECRET: "b".repeat(32),
    });
    service = new AuthService(new JwtService(), config, db);
  });

  afterEach(async () => {
    if (createdUserIds.length > 0) {
      await db.delete(schema.users).where(inArray(schema.users.id, createdUserIds));
      createdUserIds.length = 0;
    }
    if (createdTenantIds.length > 0) {
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
      createdTenantIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("registers a manager with a new tenant in a single transaction", async () => {
    const slug = `grand-${randomUUID()}`;
    const email = `manager-${randomUUID()}@cinema.local`;

    const session = await service.registerManager({
      email,
      password: "Password1!",
      tenantName: "Grand Cinema",
      tenantSlug: slug,
    });
    createdUserIds.push(session.user.id);
    if (session.user.tenantId) createdTenantIds.push(session.user.tenantId);

    expect(session.user).toMatchObject({ email, role: "MANAGER" });
    expect("passwordHash" in session.user).toBe(false);

    const [tenant] = await db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, session.user.tenantId!));
    expect(tenant).toMatchObject({ name: "Grand Cinema", slug });
    expect(await service.verifyAccessToken(session.accessToken)).toMatchObject({
      sub: session.user.id,
      role: "MANAGER",
      tenantId: session.user.tenantId,
    });
  });

  it("rolls back tenant creation on duplicate manager email and rejects duplicate slug", async () => {
    const existingEmail = `dup-${randomUUID()}@cinema.local`;
    const first = await service.registerCustomer({ email: existingEmail, password: "Password1!" });
    createdUserIds.push(first.user.id);

    const orphanSlug = `orphan-${randomUUID()}`;
    await expect(
      service.registerManager({
        email: existingEmail,
        password: "Password1!",
        tenantName: "Orphan Cinema",
        tenantSlug: orphanSlug,
      }),
    ).rejects.toThrow(ConflictException);
    expect(
      await db.select().from(schema.tenants).where(eq(schema.tenants.slug, orphanSlug)),
    ).toHaveLength(0);

    const slug = `dup-slug-${randomUUID()}`;
    const mgr = await service.registerManager({
      email: `m1-${randomUUID()}@cinema.local`,
      password: "Password1!",
      tenantName: "First Cinema",
      tenantSlug: slug,
    });
    createdUserIds.push(mgr.user.id);
    if (mgr.user.tenantId) createdTenantIds.push(mgr.user.tenantId);

    await expect(
      service.registerManager({
        email: `m2-${randomUUID()}@cinema.local`,
        password: "Password1!",
        tenantName: "Second Cinema",
        tenantSlug: slug,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("registers a customer with null tenantId and rejects duplicate email", async () => {
    const email = `customer-${randomUUID()}@cinema.local`;
    const session = await service.registerCustomer({ email, password: "Password1!" });
    createdUserIds.push(session.user.id);

    expect(session.user).toEqual({
      id: expect.any(String),
      email,
      role: "CUSTOMER",
      tenantId: null,
    });
    await expect(service.registerCustomer({ email, password: "Password1!" })).rejects.toThrow(
      ConflictException,
    );
  });

  it("logs in with valid credentials and returns identical UnauthorizedException on invalid email or password", async () => {
    const email = `login-${randomUUID()}@cinema.local`;
    const registered = await service.registerCustomer({ email, password: "Password1!" });
    createdUserIds.push(registered.user.id);

    const loggedIn = await service.login({ email, password: "Password1!" });
    expect(loggedIn.user).toEqual(registered.user);
    expect(await service.verifyAccessToken(loggedIn.accessToken)).toMatchObject({
      sub: registered.user.id,
    });

    await expect(
      service.login({ email: `missing-${randomUUID()}@cinema.local`, password: "Password1!" }),
    ).rejects.toThrow(new UnauthorizedException("Invalid email or password"));
    await expect(service.login({ email, password: "WrongPassword1!" })).rejects.toThrow(
      new UnauthorizedException("Invalid email or password"),
    );
  });

  it("refreshes session with valid refresh token and rejects access, invalid, or deleted-user tokens", async () => {
    const email = `refresh-${randomUUID()}@cinema.local`;
    const registered = await service.registerCustomer({ email, password: "Password1!" });
    createdUserIds.push(registered.user.id);

    const refreshed = await service.refreshSession(registered.refreshToken);
    expect(refreshed.user).toEqual(registered.user);
    expect(await service.verifyAccessToken(refreshed.accessToken)).toMatchObject({
      sub: registered.user.id,
    });

    await expect(service.refreshSession(registered.accessToken)).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(service.refreshSession("not-a-jwt")).rejects.toThrow(UnauthorizedException);

    await db.delete(schema.users).where(eq(schema.users.id, registered.user.id));
    await expect(service.refreshSession(registered.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
