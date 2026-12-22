import { describe, expect, it } from "vitest";
import {
  OrderStatusSchema,
  RoleSchema,
  RoomTemplateIdSchema,
  SeatStatusSchema,
} from "../src/enums.js";

describe("domain enums", () => {
  it("validates allowed roles and rejects unknown values", () => {
    expect(RoleSchema.parse("MANAGER")).toBe("MANAGER");
    expect(RoleSchema.parse("CUSTOMER")).toBe("CUSTOMER");
    expect(RoleSchema.safeParse("ADMIN").success).toBe(false);
    expect(RoleSchema.safeParse("manager").success).toBe(false);
  });

  it("validates allowed order statuses and rejects unknown values", () => {
    for (const status of ["PROCESSING", "ISSUED", "FAILED_SOLD_OUT", "FAILED_SYSTEM"]) {
      expect(OrderStatusSchema.parse(status)).toBe(status);
    }
    expect(OrderStatusSchema.safeParse("PENDING").success).toBe(false);
    expect(OrderStatusSchema.safeParse("CANCELLED").success).toBe(false);
  });

  it("validates allowed seat statuses and rejects unknown values", () => {
    for (const status of ["AVAILABLE", "SOLD", "CHECKED_IN"]) {
      expect(SeatStatusSchema.parse(status)).toBe(status);
    }
    expect(SeatStatusSchema.safeParse("HELD").success).toBe(false);
    expect(SeatStatusSchema.safeParse("BOOKED").success).toBe(false);
  });

  it("validates allowed room template ids and rejects unknown values", () => {
    for (const id of ["SMALL_6X8", "MEDIUM_8X10", "LARGE_8X12"]) {
      expect(RoomTemplateIdSchema.parse(id)).toBe(id);
    }
    expect(RoomTemplateIdSchema.safeParse("XL_10X14").success).toBe(false);
    expect(RoomTemplateIdSchema.safeParse("").success).toBe(false);
  });
});
