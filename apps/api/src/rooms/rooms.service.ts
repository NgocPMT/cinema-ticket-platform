import { ROOM_TEMPLATES, type RoomTemplate } from "@cinema/shared";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, asc, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { isUniqueViolation } from "../database/pg-errors.js";
import * as schema from "../database/schema.js";
import type { CreateRoomInput, UpdateRoomInput } from "./rooms.schemas.js";

export type RoomRecord = typeof schema.rooms.$inferSelect;

@Injectable()
export class RoomsService {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase<typeof schema>) {}

  listTemplates(): RoomTemplate[] {
    return Object.values(ROOM_TEMPLATES);
  }

  listRooms(tenantId: string): Promise<RoomRecord[]> {
    return this.db
      .select()
      .from(schema.rooms)
      .where(eq(schema.rooms.tenantId, tenantId))
      .orderBy(asc(schema.rooms.name));
  }

  async createRoom(tenantId: string, input: CreateRoomInput): Promise<RoomRecord> {
    try {
      const [room] = await this.db
        .insert(schema.rooms)
        .values({
          tenantId,
          name: input.name,
          roomType: input.roomType,
        })
        .returning();

      return room;
    } catch (error) {
      if (isUniqueViolation(error, "rooms_tenant_name_uidx") || isUniqueViolation(error)) {
        throw new ConflictException("Room name is already in use for this tenant");
      }
      throw error;
    }
  }

  async updateRoom(tenantId: string, roomId: string, input: UpdateRoomInput): Promise<RoomRecord> {
    try {
      const [room] = await this.db
        .update(schema.rooms)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.roomType !== undefined ? { roomType: input.roomType } : {}),
        })
        .where(and(eq(schema.rooms.id, roomId), eq(schema.rooms.tenantId, tenantId)))
        .returning();

      if (!room) {
        throw new NotFoundException("Room not found");
      }

      return room;
    } catch (error) {
      if (isUniqueViolation(error, "rooms_tenant_name_uidx") || isUniqueViolation(error)) {
        throw new ConflictException("Room name is already in use for this tenant");
      }
      throw error;
    }
  }

  async deleteRoom(tenantId: string, roomId: string): Promise<void> {
    const [deleted] = await this.db
      .delete(schema.rooms)
      .where(and(eq(schema.rooms.id, roomId), eq(schema.rooms.tenantId, tenantId)))
      .returning({ id: schema.rooms.id });

    if (!deleted) {
      throw new NotFoundException("Room not found");
    }
  }
}
