import { Body, Controller, ForbiddenException, Get, Param, Post, UseGuards } from "@nestjs/common";
import type { AuthUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/decorators/current-user.decorator.js";
import { Roles } from "../auth/decorators/roles.decorator.js";
import { AuthGuard } from "../auth/guards/auth.guard.js";
import { RolesGuard } from "../auth/guards/roles.guard.js";
import {
  type CreateShowtimeInput,
  createShowtimeSchema,
  showtimeIdParamSchema,
} from "./showtimes.schemas.js";
import {
  type ManagerShowtimeListItem,
  type ManagerShowtimeSeatsResponse,
  type ShowtimeRecord,
  ShowtimesService,
} from "./showtimes.service.js";

@Controller("manager/showtimes")
@UseGuards(AuthGuard, RolesGuard)
@Roles("MANAGER")
export class ShowtimesController {
  constructor(private readonly showtimesService: ShowtimesService) {}

  @Post()
  createShowtime(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createShowtimeSchema }) body: CreateShowtimeInput,
  ): Promise<ShowtimeRecord> {
    return this.showtimesService.createShowtime(this.requireTenantId(user), body);
  }

  @Get()
  listManagerShowtimes(@CurrentUser() user: AuthUser): Promise<ManagerShowtimeListItem[]> {
    return this.showtimesService.listManagerShowtimes(this.requireTenantId(user));
  }

  @Get(":id/seats")
  getManagerShowtimeSeats(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: showtimeIdParamSchema }) showtimeId: string,
  ): Promise<ManagerShowtimeSeatsResponse> {
    return this.showtimesService.getManagerShowtimeSeats(this.requireTenantId(user), showtimeId);
  }

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException("Manager account is missing a tenant");
    }
    return user.tenantId;
  }
}
