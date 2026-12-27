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

describe("Manager room endpoints (integration)", () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  const createdUserIds: string[] = [];
  const createdTenantIds: string[] = [];

  async function registerManager(): Promise<{ accessToken: string; tenantId: string }> {
    const res = await request(app.getHttpServer())
      .post("/auth/register-manager")
      .send({
        email: `mgr-${randomUUID()}@cinema.local`,
        password: "Password1!",
        tenantName: "Test Cinema",
        tenantSlug: `slug-${randomUUID()}`,
      })
      .expect(201);

    createdUserIds.push(res.body.user.id);
    createdTenantIds.push(res.body.user.tenantId);
    return { accessToken: res.body.accessToken, tenantId: res.body.user.tenantId };
  }

  async function registerCustomer(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post("/auth/register-customer")
      .send({
        email: `cust-${randomUUID()}@cinema.local`,
        password: "Password1!",
      })
      .expect(201);

    createdUserIds.push(res.body.user.id);
    return res.body.accessToken;
  }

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

  it("protects /manager routes with 401 for unauthenticated and 403 for customers", async () => {
    await request(app.getHttpServer()).get("/manager/rooms").expect(401);
    await request(app.getHttpServer()).get("/manager/room-templates").expect(401);

    const customerToken = await registerCustomer();
    await request(app.getHttpServer())
      .get("/manager/rooms")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(403);
  });

  it("lists fixed room templates for managers", async () => {
    const mgr = await registerManager();
    const res = await request(app.getHttpServer())
      .get("/manager/room-templates")
      .set("Authorization", `Bearer ${mgr.accessToken}`)
      .expect(200);

    expect(res.body).toHaveLength(3);
    expect(res.body.map((t: { id: string }) => t.id)).toEqual([
      "SMALL_6X8",
      "MEDIUM_8X10",
      "LARGE_8X12",
    ]);
  });

  it("creates, lists, updates, and deletes tenant-scoped rooms with proper conflict and not-found codes", async () => {
    const mgrA = await registerManager();
    const mgrB = await registerManager();

    const created = await request(app.getHttpServer())
      .post("/manager/rooms")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "  Hall 1  ", roomType: "SMALL_6X8" })
      .expect(201);

    expect(created.body).toMatchObject({
      tenantId: mgrA.tenantId,
      name: "Hall 1",
      roomType: "SMALL_6X8",
    });

    await request(app.getHttpServer())
      .post("/manager/rooms")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "Hall 1", roomType: "LARGE_8X12" })
      .expect(409);

    await request(app.getHttpServer())
      .post("/manager/rooms")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "Bad", roomType: "UNKNOWN" })
      .expect(400);

    await request(app.getHttpServer())
      .post("/manager/rooms")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "Bad", roomType: "SMALL_6X8", tenantId: mgrB.tenantId })
      .expect(400);

    const listB = await request(app.getHttpServer())
      .get("/manager/rooms")
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(200);
    expect(listB.body).toEqual([]);

    await request(app.getHttpServer())
      .patch(`/manager/rooms/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .send({ name: "Hijacked" })
      .expect(404);

    await request(app.getHttpServer())
      .patch("/manager/rooms/not-a-uuid")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "Valid Name" })
      .expect(400);

    const updated = await request(app.getHttpServer())
      .patch(`/manager/rooms/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "IMAX Hall", roomType: "LARGE_8X12" })
      .expect(200);
    expect(updated.body).toMatchObject({ name: "IMAX Hall", roomType: "LARGE_8X12" });

    await request(app.getHttpServer())
      .delete(`/manager/rooms/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/manager/rooms/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .delete(`/manager/rooms/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(404);
  });
});
