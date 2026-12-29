import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import request from "supertest";
import type { App } from "supertest/types.js";
import { AppModule } from "../../src/app.module.js";
import { DynamoSeatService } from "../../src/aws/dynamo-seat.service.js";
import * as schema from "../../src/database/schema.js";
import { configureApp } from "../../src/setup-app.js";

describe("Manager showtimes endpoints (integration)", () => {
  let app: INestApplication<App>;
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  const seedSeats = vi.fn().mockResolvedValue(undefined);
  const listSeats = vi.fn().mockResolvedValue([{ seatId: "A1", status: "AVAILABLE" }]);
  const countSeats = vi.fn().mockReturnValue({ available: 1, sold: 0, checkedIn: 0, total: 1 });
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
    })
      .overrideProvider(DynamoSeatService)
      .useValue({ seedSeats, listSeats, countSeats })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    seedSeats.mockClear();
    listSeats.mockClear();
    countSeats.mockClear();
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

  it("protects /manager/showtimes with 401 unauthenticated and 403 for customers", async () => {
    await request(app.getHttpServer()).get("/manager/showtimes").expect(401);
    const customerToken = await registerCustomer();
    await request(app.getHttpServer())
      .get("/manager/showtimes")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(403);
  });

  it("creates, lists, blocks overlaps, and returns seat monitor data scoped to tenant", async () => {
    const mgrA = await registerManager();
    const mgrB = await registerManager();

    const movie = await request(app.getHttpServer())
      .post("/manager/movies")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ title: "Arrival", durationMinutes: 116 })
      .expect(201);

    const room = await request(app.getHttpServer())
      .post("/manager/rooms")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({ name: "Hall 1", roomType: "SMALL_6X8" })
      .expect(201);

    const created = await request(app.getHttpServer())
      .post("/manager/showtimes")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({
        movieId: movie.body.id,
        roomId: room.body.id,
        startsAt: "2027-01-15T14:00:00.000Z",
      })
      .expect(201);

    expect(created.body.endsAt).toBe("2027-01-15T15:56:00.000Z");
    expect(seedSeats).toHaveBeenCalledTimes(1);

    await request(app.getHttpServer())
      .post("/manager/showtimes")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .send({
        movieId: movie.body.id,
        roomId: room.body.id,
        startsAt: "2027-01-15T15:00:00.000Z",
      })
      .expect(409);

    const listA = await request(app.getHttpServer())
      .get("/manager/showtimes")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(200);
    expect(listA.body).toHaveLength(1);

    const monitor = await request(app.getHttpServer())
      .get(`/manager/showtimes/${created.body.id}/seats`)
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(200);
    expect(monitor.body).toMatchObject({
      roomType: "SMALL_6X8",
      counts: { available: 1, sold: 0, checkedIn: 0, total: 1 },
    });

    await request(app.getHttpServer())
      .get(`/manager/showtimes/${created.body.id}/seats`)
      .set("Authorization", `Bearer ${mgrB.accessToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get("/manager/showtimes/not-a-uuid/seats")
      .set("Authorization", `Bearer ${mgrA.accessToken}`)
      .expect(400);
  });
});
