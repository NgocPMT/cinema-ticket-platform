import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import request from "supertest";
import type { App } from "supertest/types.js";
import { AppModule } from "../../src/app.module.js";
import * as schema from "../../src/database/schema.js";
import { configureApp } from "../../src/setup-app.js";

function findSetCookie(headers: Record<string, unknown>, name: string): string | undefined {
  const raw = headers["set-cookie"];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  return list.find((entry) => typeof entry === "string" && entry.startsWith(`${name}=`));
}

describe("Auth registration endpoints (integration)", () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  const createdUserIds: string[] = [];
  const createdTenantIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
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
    await app.close();
    await pool.end();
  });

  it("POST /auth/register-manager creates manager & tenant, sets httpOnly cookie, and rejects duplicates", async () => {
    const email = `mgr-${randomUUID()}@cinema.local`;
    const tenantSlug = `slug-${randomUUID()}`;

    const res = await request(app.getHttpServer())
      .post("/auth/register-manager")
      .send({ email, password: "Password1!", tenantName: "Grand Cinema", tenantSlug })
      .expect(201);

    createdUserIds.push(res.body.user.id);
    createdTenantIds.push(res.body.user.tenantId);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email, role: "MANAGER" });
    expect("passwordHash" in res.body.user).toBe(false);

    const cookie = findSetCookie(res.headers, "refresh_token");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/auth/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    await request(app.getHttpServer())
      .post("/auth/register-manager")
      .send({
        email,
        password: "Password1!",
        tenantName: "Other",
        tenantSlug: `other-${randomUUID()}`,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post("/auth/register-manager")
      .send({
        email: `mgr2-${randomUUID()}@cinema.local`,
        password: "Password1!",
        tenantName: "Other",
        tenantSlug,
      })
      .expect(409);
  });

  it("POST /auth/register-customer creates customer with null tenantId and rejects extra fields", async () => {
    const email = `cust-${randomUUID()}@cinema.local`;

    const res = await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({ email, password: "Password1!" })
      .expect(201);

    createdUserIds.push(res.body.user.id);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email,
      role: "CUSTOMER",
      tenantId: null,
    });
    expect(findSetCookie(res.headers, "refresh_token")).toBeDefined();

    await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({ email: `bad-${randomUUID()}@cinema.local`, password: "Password1!", role: "MANAGER" })
      .expect(400);
  });
});
