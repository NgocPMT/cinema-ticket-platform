import { RoomTemplateIdSchema } from "@cinema/shared";
import { z } from "zod";

const MIN_ROOM_NAME_LENGTH = 2;
const MAX_ROOM_NAME_LENGTH = 120;

const roomNameSchema = z.string().trim().min(MIN_ROOM_NAME_LENGTH).max(MAX_ROOM_NAME_LENGTH);

export const createRoomSchema = z.strictObject({
  name: roomNameSchema,
  roomType: RoomTemplateIdSchema,
});

export const updateRoomSchema = z
  .strictObject({
    name: roomNameSchema.optional(),
    roomType: RoomTemplateIdSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.roomType !== undefined, {
    message: "At least one field (name or roomType) must be provided",
  });

export const roomIdParamSchema = z.uuid();

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
