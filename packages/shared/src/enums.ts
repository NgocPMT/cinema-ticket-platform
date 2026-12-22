import { z } from "zod";

export const RoleSchema = z.enum(["MANAGER", "CUSTOMER"]);
export type Role = z.infer<typeof RoleSchema>;

export const OrderStatusSchema = z.enum([
  "PROCESSING",
  "ISSUED",
  "FAILED_SOLD_OUT",
  "FAILED_SYSTEM",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const SeatStatusSchema = z.enum(["AVAILABLE", "SOLD", "CHECKED_IN"]);
export type SeatStatus = z.infer<typeof SeatStatusSchema>;

export const RoomTemplateIdSchema = z.enum(["SMALL_6X8", "MEDIUM_8X10", "LARGE_8X12"]);
export type RoomTemplateId = z.infer<typeof RoomTemplateIdSchema>;
