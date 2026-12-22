import { describe, expect, it } from "vitest";
import { BookingQueueMessageSchema, OrderResultCallbackSchema } from "../src/messages.js";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";
const VALID_UUID_4 = "44444444-4444-4444-8444-444444444444";
const VALID_ISO = "2026-12-22T12:00:00.000Z";

describe("BookingQueueMessageSchema", () => {
  const validMessage = {
    orderId: VALID_UUID_1,
    tenantId: VALID_UUID_2,
    showtimeId: VALID_UUID_3,
    seatId: "A1",
    userId: VALID_UUID_4,
    requestedAt: VALID_ISO,
  };

  it("accepts a valid booking queue message", () => {
    expect(BookingQueueMessageSchema.parse(validMessage)).toEqual(validMessage);
  });

  it("rejects missing required fields", () => {
    for (const key of Object.keys(validMessage) as Array<keyof typeof validMessage>) {
      const { [key]: _omitted, ...partial } = validMessage;
      expect(BookingQueueMessageSchema.safeParse(partial).success).toBe(false);
    }
  });

  it("rejects invalid UUID, seatId, or requestedAt values", () => {
    expect(
      BookingQueueMessageSchema.safeParse({
        ...validMessage,
        orderId: "not-a-uuid",
      }).success,
    ).toBe(false);
    expect(
      BookingQueueMessageSchema.safeParse({
        ...validMessage,
        seatId: "a01",
      }).success,
    ).toBe(false);
    expect(
      BookingQueueMessageSchema.safeParse({
        ...validMessage,
        requestedAt: "2026-12-22 12:00:00",
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected extra fields", () => {
    expect(
      BookingQueueMessageSchema.safeParse({
        ...validMessage,
        extra: true,
      }).success,
    ).toBe(false);
  });
});

describe("OrderResultCallbackSchema", () => {
  it("accepts a valid ISSUED callback payload", () => {
    const payload = {
      status: "ISSUED",
      qrS3Key: `qr/${VALID_UUID_2}/${VALID_UUID_3}/${VALID_UUID_1}.png`,
      issuedAt: VALID_ISO,
    };
    expect(OrderResultCallbackSchema.parse(payload)).toEqual(payload);
  });

  it("rejects ISSUED when qrS3Key or issuedAt is missing or invalid", () => {
    expect(
      OrderResultCallbackSchema.safeParse({
        status: "ISSUED",
        issuedAt: VALID_ISO,
      }).success,
    ).toBe(false);
    expect(
      OrderResultCallbackSchema.safeParse({
        status: "ISSUED",
        qrS3Key: "",
        issuedAt: VALID_ISO,
      }).success,
    ).toBe(false);
    expect(
      OrderResultCallbackSchema.safeParse({
        status: "ISSUED",
        qrS3Key: "qr/key.png",
      }).success,
    ).toBe(false);
  });

  it("accepts FAILED_SOLD_OUT and FAILED_SYSTEM with optional reason", () => {
    expect(OrderResultCallbackSchema.parse({ status: "FAILED_SOLD_OUT" })).toEqual({
      status: "FAILED_SOLD_OUT",
    });
    expect(
      OrderResultCallbackSchema.parse({
        status: "FAILED_SOLD_OUT",
        reason: "Seat already sold",
      }),
    ).toEqual({
      status: "FAILED_SOLD_OUT",
      reason: "Seat already sold",
    });
    expect(
      OrderResultCallbackSchema.parse({
        status: "FAILED_SYSTEM",
        reason: "Email delivery failed",
      }),
    ).toEqual({
      status: "FAILED_SYSTEM",
      reason: "Email delivery failed",
    });
  });

  it("rejects non-terminal PROCESSING status and extra fields", () => {
    expect(OrderResultCallbackSchema.safeParse({ status: "PROCESSING" }).success).toBe(false);
    expect(
      OrderResultCallbackSchema.safeParse({
        status: "FAILED_SOLD_OUT",
        unexpected: "value",
      }).success,
    ).toBe(false);
  });
});
