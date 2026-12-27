import type { RoomTemplate } from "@cinema/shared";
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import type { AuthUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { AuthGuard } from "../auth/guards/auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import {
  type CreateRoomInput,
  createRoomSchema,
  roomIdParamSchema,
  type UpdateRoomInput,
  updateRoomSchema,
} from "./rooms.schemas.js";
import { type RoomRecord, RoomsService } from "./rooms.service.js";

@Controller("manager")
@UseGuards(AuthGuard, RolesGuard)
@Roles("MANAGER")
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Get("room-templates")
  listTemplates(): RoomTemplate[] {
    return this.roomsService.listTemplates();
  }

  @Get("rooms")
  listRooms(@CurrentUser() user: AuthUser): Promise<RoomRecord[]> {
    return this.roomsService.listRooms(this.requireTenantId(user));
  }

  @Post("rooms")
  createRoom(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createRoomSchema }) body: CreateRoomInput,
  ): Promise<RoomRecord> {
    return this.roomsService.createRoom(this.requireTenantId(user), body);
  }

  @Patch("rooms/:id")
  updateRoom(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: roomIdParamSchema }) roomId: string,
    @Body({ schema: updateRoomSchema }) body: UpdateRoomInput,
  ): Promise<RoomRecord> {
    return this.roomsService.updateRoom(this.requireTenantId(user), roomId, body);
  }

  @Delete("rooms/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteRoom(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: roomIdParamSchema }) roomId: string,
  ): Promise<void> {
    await this.roomsService.deleteRoom(this.requireTenantId(user), roomId);
  }

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException("Manager account is missing a tenant");
    }
    return user.tenantId;
  }
}
