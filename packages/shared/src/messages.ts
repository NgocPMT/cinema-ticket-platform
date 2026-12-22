import { z } from "zod";
import { SeatIdSchema } from "./room-templates.js";

export const BookingQueueMessageSchema = z.strictObject({
  orderId: z.uuid(),
  tenantId: z.uuid(),
  showtimeId: z.uuid(),
  seatId: SeatIdSchema,
  userId: z.uuid(),
  requestedAt: z.iso.datetime(),
});
export type BookingQueueMessage = z.infer<typeof BookingQueueMessageSchema>;

export const OrderResultCallbackSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ISSUED"),
    qrS3Key: z.string().min(1),
    issuedAt: z.iso.datetime(),
  }),
  z.strictObject({
    status: z.literal("FAILED_SOLD_OUT"),
    reason: z.string().min(1).optional(),
  }),
  z.strictObject({
    status: z.literal("FAILED_SYSTEM"),
    reason: z.string().min(1).optional(),
  }),
]);
export type OrderResultCallback = z.infer<typeof OrderResultCallbackSchema>;
