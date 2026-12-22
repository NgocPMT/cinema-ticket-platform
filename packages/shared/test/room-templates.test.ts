import { describe, expect, it } from "vitest";
import {
  generateSeatIds,
  isValidSeatIdForTemplate,
  ROOM_TEMPLATES,
  SeatIdSchema,
} from "../src/room-templates.js";

describe("room templates", () => {
  it("defines fixed seat counts for all three templates", () => {
    expect(ROOM_TEMPLATES.SMALL_6X8.totalSeats).toBe(48);
    expect(ROOM_TEMPLATES.MEDIUM_8X10.totalSeats).toBe(80);
    expect(ROOM_TEMPLATES.LARGE_8X12.totalSeats).toBe(96);
  });

  it("generates unique ordered seat ids for SMALL_6X8", () => {
    const seats = generateSeatIds("SMALL_6X8");
    expect(seats).toHaveLength(48);
    expect(new Set(seats).size).toBe(48);
    expect(seats[0]).toBe("A1");
    expect(seats.at(-1)).toBe("F8");
  });

  it("generates unique ordered seat ids for MEDIUM_8X10", () => {
    const seats = generateSeatIds("MEDIUM_8X10");
    expect(seats).toHaveLength(80);
    expect(new Set(seats).size).toBe(80);
    expect(seats[0]).toBe("A1");
    expect(seats.at(-1)).toBe("H10");
  });

  it("generates unique ordered seat ids for LARGE_8X12", () => {
    const seats = generateSeatIds("LARGE_8X12");
    expect(seats).toHaveLength(96);
    expect(new Set(seats).size).toBe(96);
    expect(seats[0]).toBe("A1");
    expect(seats.at(-1)).toBe("H12");
  });
});

describe("SeatIdSchema", () => {
  it("accepts valid uppercase seat identifiers without leading zeros", () => {
    for (const seatId of ["A1", "F8", "H10", "H12"]) {
      expect(SeatIdSchema.parse(seatId)).toBe(seatId);
    }
  });

  it("rejects malformed seat identifiers", () => {
    for (const invalid of ["", "a1", "A0", "A01", " A1", "A1 ", "A-1", "1A"]) {
      expect(SeatIdSchema.safeParse(invalid).success).toBe(false);
    }
  });
});

describe("isValidSeatIdForTemplate", () => {
  it("accepts boundary seats within each template", () => {
    expect(isValidSeatIdForTemplate("SMALL_6X8", "A1")).toBe(true);
    expect(isValidSeatIdForTemplate("SMALL_6X8", "F8")).toBe(true);
    expect(isValidSeatIdForTemplate("MEDIUM_8X10", "H10")).toBe(true);
    expect(isValidSeatIdForTemplate("LARGE_8X12", "H12")).toBe(true);
  });

  it("rejects seats outside row/column bounds or with invalid format", () => {
    expect(isValidSeatIdForTemplate("SMALL_6X8", "G1")).toBe(false);
    expect(isValidSeatIdForTemplate("SMALL_6X8", "A9")).toBe(false);
    expect(isValidSeatIdForTemplate("MEDIUM_8X10", "H11")).toBe(false);
    expect(isValidSeatIdForTemplate("LARGE_8X12", "I1")).toBe(false);
    expect(isValidSeatIdForTemplate("LARGE_8X12", "A13")).toBe(false);
    expect(isValidSeatIdForTemplate("SMALL_6X8", "a1")).toBe(false);
    expect(isValidSeatIdForTemplate("SMALL_6X8", "A01")).toBe(false);
  });
});
