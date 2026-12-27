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

describe("Manager movies endpoints (integration)", () => {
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
      .send({ email: `cust-${randomUUID()}@cinema.local`, password: "Password1!" })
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

  it("protects /manager/movies routes with 401 unauthenticated and 403 for customers", async () => {
    await request(app.getHttpServer()).get("/manager/movies").expect(401);
    const customerToken = await registerCustomer();
    await request(app.getHttpServer())
      .get("/manager/movies")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(403);
  });

  it("creates poster upload URLs and validates MIME type and file size", async () => {
    const mgr = await registerManager();
    const res = await request(app.getHttpServer())
      .post("/manager/movies/poster-upload-url")
      .set("Authorization", `Bearer ${mgr.accessToken}`)
      .send({ contentType: "image/png", fileSizeBytes: 2048 })
      .expect(201);

    expect(res.body.uploadUrl).toEqual(expect.any(String));
    expect(res.body.posterS3Key).toMatch(new RegExp(`^posters/${mgr.tenantId}/.+\\.png$`));
    expect(res.body.expiresInSeconds).toBe(300);

    await request(app.getHttpServer())
      .post("/manager/movies/poster-upload-url")
      .set("Authorization", `Bearer ${mgr.accessToken}`)
      .send({ contentType: "image/svg+xml", fileSizeBytes: 100 })
      .expect(400);
  });

  it("handles tenant-scoped movie CRUD, cross-tenant 404, invalid poster keys, and invalid UUIDs", async () => {
    const mgrA = await registerManager();
    const mgrB = await registerManager();

    const created = await request(app.getHttpServer())
      .post("/manager/movies")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({
        title: "  Interstellar  ",
        durationMinutes: 169,
        posterS3Key: `posters/${mgrA.tenantId}/poster.png`,
      })
      .expect(201);

    expect(created.body).toMatchObject({
      tenantId: mgrA.tenantId,
      title: "Interstellar",
      durationMinutes: 169,
    });

    await request(app.getHttpServer())
      .post("/manager/movies")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({
        title: "Bad Poster",
        durationMinutes: 90,
        posterS3Key: `posters/${mgrB.tenantId}/other.png`,
      })
      .expect(400);

    const listB = await request(app.getHttpServer())
      .get("/manager/movies")
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(200);
    expect(listB.body).toEqual([]);

    await request(app.getHttpServer())
      .get(`/manager/movies/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .patch("/manager/movies/not-a-uuid")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ title: "Nope" })
      .expect(400);

    const updated = await request(app.getHttpServer())
      .patch(`/manager/movies/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ title: "Interstellar (IMAX)" })
      .expect(200);
    expect(updated.body.title).toBe("Interstellar (IMAX)");

    await request(app.getHttpServer())
      .delete(`/manager/movies/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/manager/movies/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .delete(`/manager/movies/${created.body.id}`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(404);
  });
});
