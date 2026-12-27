import { randomUUID } from "node:crypto";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../src/database/schema.js";
import { RoomsService } from "../../src/rooms/rooms.service.js";

describe("RoomsService (integration)", () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let service: RoomsService;
  const createdTenantIds: string[] = [];

  async function createTenant(): Promise<string> {
    const [tenant] = await db
      .insert(schema.tenants)
      .values({ name: "Test Cinema", slug: `cinema-${randomUUID()}` })
      .returning({ id: schema.tenants.id });
    createdTenantIds.push(tenant.id);
    return tenant.id;
  }

  beforeAll(() => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle({ client: pool, schema });
    service = new RoomsService(db);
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

  it("lists the three fixed room templates", () => {
    const templates = service.listTemplates();
    expect(templates.map((t) => t.id)).toEqual(["SMALL_6X8", "MEDIUM_8X10", "LARGE_8X12"]);
  });

  it("creates and lists rooms scoped to the tenant", async () => {
    const tenantA = await createTenant();
    const tenantB = await createTenant();

    await service.createRoom(tenantA, { name: "Hall 1", roomType: "SMALL_6X8" });
    await service.createRoom(tenantB, { name: "Hall 1", roomType: "LARGE_8X12" });

    const roomsA = await service.listRooms(tenantA);
    const roomsB = await service.listRooms(tenantB);

    expect(roomsA).toHaveLength(1);
    expect(roomsA[0]).toMatchObject({ tenantId: tenantA, name: "Hall 1", roomType: "SMALL_6X8" });
    expect(roomsB).toHaveLength(1);
    expect(roomsB[0]).toMatchObject({ tenantId: tenantB, name: "Hall 1", roomType: "LARGE_8X12" });
  });

  it("throws ConflictException when creating or renaming a room to a duplicate name in the same tenant", async () => {
    const tenantId = await createTenant();
    await service.createRoom(tenantId, { name: "Hall 1", roomType: "SMALL_6X8" });
    const second = await service.createRoom(tenantId, { name: "Hall 2", roomType: "MEDIUM_8X10" });

    await expect(
      service.createRoom(tenantId, { name: "Hall 1", roomType: "LARGE_8X12" }),
    ).rejects.toThrow(ConflictException);

    await expect(service.updateRoom(tenantId, second.id, { name: "Hall 1" })).rejects.toThrow(
      ConflictException,
    );
  });

  it("throws NotFoundException when updating or deleting a missing or cross-tenant room", async () => {
    const tenantA = await createTenant();
    const tenantB = await createTenant();
    const roomA = await service.createRoom(tenantA, { name: "Hall A", roomType: "SMALL_6X8" });

    await expect(service.updateRoom(tenantB, roomA.id, { name: "Hijacked" })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.deleteRoom(tenantB, roomA.id)).rejects.toThrow(NotFoundException);

    await expect(service.updateRoom(tenantA, randomUUID(), { name: "Missing" })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.deleteRoom(tenantA, randomUUID())).rejects.toThrow(NotFoundException);

    const updated = await service.updateRoom(tenantA, roomA.id, { roomType: "LARGE_8X12" });
    expect(updated.roomType).toBe("LARGE_8X12");

    await service.deleteRoom(tenantA, roomA.id);
    expect(await service.listRooms(tenantA)).toHaveLength(0);
  });
});
