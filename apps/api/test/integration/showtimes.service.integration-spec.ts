import { randomUUID } from "node:crypto";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { generateSeatIds } from "@cinema/shared";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { DynamoSeatService } from "../../src/aws/dynamo-seat.service.js";
import * as schema from "../../src/database/schema.js";
import { ShowtimesService } from "../../src/showtimes/showtimes.service.js";

describe("ShowtimesService (integration)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let service: ShowtimesService;
  const seedSeats = vi.fn();
  const listSeats = vi.fn();
  const countSeats = vi.fn();
  const createdTenantIds: string[] = [];

  async function setupTenantMovieAndRoom(
    durationMinutes = 120,
    roomType: "SMALL_6X8" | "MEDIUM_8X10" | "LARGE_8X12" = "MEDIUM_8X10",
  ) {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Cinema", slug: `cinema-${randomUUID()}` })
      .returning({ id: schema.tenants.id });
    createdTenantIds.push(tenant.id);

    const [movie] = await db
      .insert(schema.movies)
      .values({ tenantId: tenant.id, title: "Dune", durationMinutes })
      .returning();

    const [room] = await db
      .insert(schema.rooms)
      .values({ tenantId: tenant.id, name: "Hall 1", roomType })
      .returning();

    return { tenantId: tenant.id, movie, room };
  }

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });
    service = new ShowtimesService(db, {
      seedSeats,
      listSeats,
      countSeats,
    } as unknown as DynamoSeatService);
  });

  beforeEach(() => {
    seedSeats.mockReset();
    seedSeats.mockResolvedValue(undefined);
    listSeats.mockReset();
    countSeats.mockReset();
  });

  afterEach(async () => {
    if (createdTenantIds.length > 0) {
      await db.delete(schema.tenants).where(inArray(schema.tenants.id, createdTenantIds));
      createdTenantIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates a showtime, computes endsAt, seeds seats, and lists manager showtimes", async () => {
    const { tenantId, movie, room } = await setupTenantMovieAndRoom(120, "MEDIUM_8X10");
    const startsAt = new Date("2027-01-15T14:00:00.000Z");

    const created = await service.createShowtime(tenantId, {
      movieId: movie.id,
      roomId: room.id,
      startsAt,
    });

    expect(created.endsAt).toEqual(new Date("2027-01-15T16:00:00.000Z"));
    expect(seedSeats).toHaveBeenCalledWith(created.id, generateSeatIds("MEDIUM_8X10"));

    const list = await service.listManagerShowtimes(tenantId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: created.id,
      movieTitle: "Dune",
      roomName: "Hall 1",
      roomType: "MEDIUM_8X10",
    });
  });

  it("rejects overlapping showtimes in the same room while allowing back-to-back slots", async () => {
    const { tenantId, movie, room } = await setupTenantMovieAndRoom(120);

    await service.createShowtime(tenantId, {
      movieId: movie.id,
      roomId: room.id,
      startsAt: new Date("2027-01-15T14:00:00.000Z"),
    });

    await expect(
      service.createShowtime(tenantId, {
        movieId: movie.id,
        roomId: room.id,
        startsAt: new Date("2027-01-15T15:30:00.000Z"),
      }),
    ).rejects.toThrow(ConflictException);

    const next = await service.createShowtime(tenantId, {
      movieId: movie.id,
      roomId: room.id,
      startsAt: new Date("2027-01-15T16:00:00.000Z"),
    });
    expect(next.startsAt).toEqual(new Date("2027-01-15T16:00:00.000Z"));
  });

  it("throws NotFoundException when movie or room belongs to another tenant", async () => {
    const a = await setupTenantMovieAndRoom();
    const b = await setupTenantMovieAndRoom();

    await expect(
      service.createShowtime(a.tenantId, {
        movieId: b.movie.id,
        roomId: a.room.id,
        startsAt: new Date("2027-01-15T14:00:00.000Z"),
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.createShowtime(a.tenantId, {
        movieId: a.movie.id,
        roomId: b.room.id,
        startsAt: new Date("2027-01-15T14:00:00.000Z"),
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it("rolls back the inserted showtime when DynamoDB seat seeding fails", async () => {
    const { tenantId, movie, room } = await setupTenantMovieAndRoom();
    seedSeats.mockRejectedValueOnce(new Error("DynamoDB unavailable"));

    await expect(
      service.createShowtime(tenantId, {
        movieId: movie.id,
        roomId: room.id,
        startsAt: new Date("2027-01-15T14:00:00.000Z"),
      }),
    ).rejects.toThrow("DynamoDB unavailable");

    const rows = await db
      .select()
      .from(schema.showtimes)
      .where(eq(schema.showtimes.tenantId, tenantId));
    expect(rows).toHaveLength(0);
  });

  it("returns manager seat monitor data and throws NotFoundException for cross-tenant showtimes", async () => {
    const a = await setupTenantMovieAndRoom();
    const b = await setupTenantMovieAndRoom();
    const showtime = await service.createShowtime(a.tenantId, {
      movieId: a.movie.id,
      roomId: a.room.id,
      startsAt: new Date("2027-01-15T14:00:00.000Z"),
    });

    const mockSeats = [{ seatId: "A1", status: "SOLD", orderId: "order-1" }];
    const mockCounts = { available: 79, sold: 1, checkedIn: 0, total: 80 };
    listSeats.mockResolvedValueOnce(mockSeats);
    countSeats.mockReturnValueOnce(mockCounts);

    const monitor = await service.getManagerShowtimeSeats(a.tenantId, showtime.id);
    expect(monitor).toEqual({
      showtime: expect.objectContaining({ id: showtime.id }),
      roomType: "MEDIUM_8X10",
      counts: mockCounts,
      seats: mockSeats,
    });

    await expect(service.getManagerShowtimeSeats(b.tenantId, showtime.id)).rejects.toThrow(
      NotFoundException,
    );
  });
});
