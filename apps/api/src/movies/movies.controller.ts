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
  type CreateMovieInput,
  createMovieSchema,
  movieIdParamSchema,
  type PosterUploadUrlInput,
  posterUploadUrlSchema,
  type UpdateMovieInput,
  updateMovieSchema,
} from "./movies.schemas.js";
import { type MovieRecord, MoviesService, type PosterUploadUrlResult } from "./movies.service.js";

@Controller("manager/movies")
@UseGuards(AuthGuard, RolesGuard)
@Roles("MANAGER")
export class MoviesController {
  constructor(private readonly moviesService: MoviesService) {}

  @Post("poster-upload-url")
  createPosterUploadUrl(
    @CurrentUser() user: AuthUser,
    @Body({ schema: posterUploadUrlSchema }) body: PosterUploadUrlInput,
  ): Promise<PosterUploadUrlResult> {
    return this.moviesService.createPosterUploadUrl(this.requireTenantId(user), body);
  }

  @Get()
  listMovies(@CurrentUser() user: AuthUser): Promise<MovieRecord[]> {
    return this.moviesService.listMovies(this.requireTenantId(user));
  }

  @Get(":id")
  getMovie(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: movieIdParamSchema }) movieId: string,
  ): Promise<MovieRecord> {
    return this.moviesService.getMovie(this.requireTenantId(user), movieId);
  }

  @Post()
  createMovie(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createMovieSchema }) body: CreateMovieInput,
  ): Promise<MovieRecord> {
    return this.moviesService.createMovie(this.requireTenantId(user), body);
  }

  @Patch(":id")
  updateMovie(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: movieIdParamSchema }) movieId: string,
    @Body({ schema: updateMovieSchema }) body: UpdateMovieInput,
  ): Promise<MovieRecord> {
    return this.moviesService.updateMovie(this.requireTenantId(user), movieId, body);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMovie(
    @CurrentUser() user: AuthUser,
    @Param("id", { schema: movieIdParamSchema }) movieId: string,
  ): Promise<void> {
    await this.moviesService.deleteMovie(this.requireTenantId(user), movieId);
  }

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException("Manager account is missing a tenant");
    }
    return user.tenantId;
  }
}
