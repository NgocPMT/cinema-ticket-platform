import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../src/database/schema.js";

describe("PostgreSQL schema constraints (integration)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("enforces unique tenant slugs", async () => {
    const slug = `cinema-${randomUUID()}`;
    await db.insert(schema.tenants).values({ name: "Cinema A", slug });

    await expect(db.insert(schema.tenants).values({ name: "Cinema B", slug })).rejects.toThrow();
  });

  it("enforces unique user emails and role-tenant check constraint", async () => {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Cinema Role", slug: `role-${randomUUID()}` })
      .returning();

    const email = `user-${randomUUID()}@example.com`;
    await db.insert(schema.users).values({
      email,
      passwordHash: "hashed",
      role: "CUSTOMER",
      tenantId: null,
    });

    await expect(
      db.insert(schema.users).values({
        email,
        passwordHash: "hashed",
        role: "CUSTOMER",
        tenantId: null,
      }),
    ).rejects.toThrow();

    await expect(
      db.insert(schema.users).values({
        email: `mgr-no-tenant-${randomUUID()}@example.com`,
        passwordHash: "hashed",
        role: "MANAGER",
        tenantId: null,
      }),
    ).rejects.toThrow();

    await expect(
      db.insert(schema.users).values({
        email: `cust-with-tenant-${randomUUID()}@example.com`,
        passwordHash: "hashed",
        role: "CUSTOMER",
        tenantId: tenant.id,
      }),
    ).rejects.toThrow();
  });

  it("enforces unique room names per tenant while allowing same name across tenants", async () => {
    const [tenantA, tenantB] = await db
      .insert(schema.tenants)
      .values([
        { name: "Tenant A", slug: `ta-${randomUUID()}` },
        { name: "Tenant B", slug: `tb-${randomUUID()}` },
      ])
      .returning();

    await db.insert(schema.rooms).values({
      tenantId: tenantA.id,
      name: "Room 1",
      roomType: "SMALL_6X8",
    });

    await expect(
      db.insert(schema.rooms).values({
        tenantId: tenantA.id,
        name: "Room 1",
        roomType: "MEDIUM_8X10",
      }),
    ).rejects.toThrow();

    const [roomB] = await db
      .insert(schema.rooms)
      .values({
        tenantId: tenantB.id,
        name: "Room 1",
        roomType: "LARGE_8X12",
      })
      .returning();

    expect(roomB.roomType).toBe("LARGE_8X12");
  });

  it("allows multiple orders for the same showtime and seat", async () => {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Cinema Orders", slug: `orders-${randomUUID()}` })
      .returning();
    const [customer] = await db
      .insert(schema.users)
      .values({
        email: `buyer-${randomUUID()}@example.com`,
        passwordHash: "hashed",
        role: "CUSTOMER",
        tenantId: null,
      })
      .returning();
    const [room] = await db
      .insert(schema.rooms)
      .values({ tenantId: tenant.id, name: "Hall 1", roomType: "SMALL_6X8" })
      .returning();
    const [movie] = await db
      .insert(schema.movies)
      .values({ tenantId: tenant.id, title: "Dune 2", durationMinutes: 166 })
      .returning();
    const [showtime] = await db
      .insert(schema.showtimes)
      .values({
        tenantId: tenant.id,
        movieId: movie.id,
        roomId: room.id,
        startsAt: new Date("2026-12-30T12:00:00.000Z"),
        endsAt: new Date("2026-12-30T14:46:00.000Z"),
      })
      .returning();

    const inserted = await db
      .insert(schema.orders)
      .values([
        {
          tenantId: tenant.id,
          userId: customer.id,
          showtimeId: showtime.id,
          seatId: "A1",
          status: "ISSUED",
          qrS3Key: `qr/${tenant.id}/${showtime.id}/order-1.png`,
          issuedAt: new Date(),
        },
        {
          tenantId: tenant.id,
          userId: customer.id,
          showtimeId: showtime.id,
          seatId: "A1",
          status: "FAILED_SOLD_OUT",
          failureReason: "Seat already sold",
        },
      ])
      .returning();

    expect(inserted).toHaveLength(2);
    expect(inserted.map((o) => o.status).sort()).toEqual(["FAILED_SOLD_OUT", "ISSUED"]);
  });
});
