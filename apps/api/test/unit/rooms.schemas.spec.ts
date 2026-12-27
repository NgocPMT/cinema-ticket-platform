import {
  createRoomSchema,
  roomIdParamSchema,
  updateRoomSchema,
} from "../../src/rooms/rooms.schemas.js";

describe("rooms schemas", () => {
  it("validates and trims createRoomSchema and rejects invalid or extra fields", () => {
    expect(createRoomSchema.parse({ name: "  IMAX Hall  ", roomType: "LARGE_8X12" })).toEqual({
      name: "IMAX Hall",
      roomType: "LARGE_8X12",
    });

    expect(createRoomSchema.safeParse({ name: " A ", roomType: "SMALL_6X8" }).success).toBe(false);
    expect(
      createRoomSchema.safeParse({ name: "A".repeat(121), roomType: "SMALL_6X8" }).success,
    ).toBe(false);
    expect(createRoomSchema.safeParse({ name: "Hall 1", roomType: "INVALID" }).success).toBe(false);
    expect(
      createRoomSchema.safeParse({
        name: "Hall 1",
        roomType: "SMALL_6X8",
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("allows partial updates in updateRoomSchema and rejects empty or extra fields", () => {
    expect(updateRoomSchema.parse({ name: "  Room 2  " })).toEqual({ name: "Room 2" });
    expect(updateRoomSchema.parse({ roomType: "MEDIUM_8X10" })).toEqual({
      roomType: "MEDIUM_8X10",
    });
    expect(updateRoomSchema.parse({ name: "Room 2", roomType: "LARGE_8X12" })).toEqual({
      name: "Room 2",
      roomType: "LARGE_8X12",
    });

    expect(updateRoomSchema.safeParse({}).success).toBe(false);
    expect(
      updateRoomSchema.safeParse({
        name: "Room 2",
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("validates UUID strings for roomIdParamSchema", () => {
    const validId = "11111111-1111-4111-8111-111111111111";
    expect(roomIdParamSchema.parse(validId)).toBe(validId);
    expect(roomIdParamSchema.safeParse("not-a-uuid").success).toBe(false);
    expect(roomIdParamSchema.safeParse("").success).toBe(false);
  });
});
