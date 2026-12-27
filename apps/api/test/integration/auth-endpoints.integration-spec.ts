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

describe("Auth endpoints (integration)", () => {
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

  it("POST /auth/register-manager creates manager & tenant, sets httpOnly refresh cookie, and rejects duplicates with 409", async () => {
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
    expect(cookie).toBeDefined();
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

  it("POST /auth/register-customer creates customer with null tenantId and rejects extra role/tenantId fields", async () => {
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

  it("POST /auth/login returns 200 with cookie on valid credentials and 401 on wrong credentials", async () => {
    const email = `login-${randomUUID()}@cinema.local`;
    const created = await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({ email, password: "Password1!" })
      .expect(201);
    createdUserIds.push(created.body.user.id);

    const res = await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email: `  ${email.toUpperCase()} `, password: "Password1!" })
      .expect(200);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toEqual(created.body.user);
    expect(findSetCookie(res.headers, "refresh_token")).toBeDefined();

    await request(app.getHttpServer())
      .post("/auth/login")
      .send({ email, password: "WrongPassword1!" })
      .expect(401);
  });

  it("POST /auth/refresh rotates cookie and returns new accessToken, or 401 on missing/access token", async () => {
    const email = `refresh-${randomUUID()}@cinema.local`;
    const created = await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({ email, password: "Password1!" })
      .expect(201);
    createdUserIds.push(created.body.user.id);

    const refreshCookie = findSetCookie(created.headers, "refresh_token")!.split(";")[0];

    const refreshed = await request(app.getHttpServer())
      .post("/auth/refresh")
      .set("Cookie", [refreshCookie])
      .expect(200);

    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    expect(refreshed.body.user).toEqual(created.body.user);
    expect(findSetCookie(refreshed.headers, "refresh_token")).toBeDefined();

    await request(app.getHttpServer()).post("/auth/refresh").expect(401);

    await request(app.getHttpServer())
      .post("/auth/refresh")
      .set("Cookie", [`refresh_token=${created.body.accessToken}`])
      .expect(401);
  });

  it("POST /auth/logout returns 204 and clears the refresh_token cookie", async () => {
    const res = await request(app.getHttpServer()).post("/auth/logout").expect(204);

    const cookie = findSetCookie(res.headers, "refresh_token");
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/Path=\/auth/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Expires=Thu, 01 Jan 1970/i);
  });

  it("GET /auth/me returns { id, email, role, tenantId } from bearer token or 401 when missing", async () => {
    await request(app.getHttpServer()).get("/auth/me").expect(401);

    const email = `me-${randomUUID()}@cinema.local`;
    const created = await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({ email, password: "Password1!" })
      .expect(201);
    createdUserIds.push(created.body.user.id);

    const res = await request(app.getHttpServer())
      .get("/auth/me")
      .set("Authorization", `Bearer ${created.body.accessToken}`)
      .expect(200);

    expect(res.body).toEqual({
      id: created.body.user.id,
      email,
      role: "CUSTOMER",
      tenantId: null,
    });
  });
});
