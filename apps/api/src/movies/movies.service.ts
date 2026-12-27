import { randomUUID } from "node:crypto";
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, desc, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { DEFAULT_PRESIGN_TTL_SECONDS, S3StorageService } from "../aws/s3-storage.service.js";
import * as schema from "../database/schema.js";
import {
  type CreateMovieInput,
  POSTER_MIME_TO_EXT,
  type PosterUploadUrlInput,
  type UpdateMovieInput,
} from "./movies.schemas.js";

export type MovieRecord = typeof schema.movies.$inferSelect;

export interface PosterUploadUrlResult {
  uploadUrl: string;
  posterS3Key: string;
  expiresInSeconds: number;
}

@Injectable()
export class MoviesService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase<typeof schema>,
    private readonly s3Storage: S3StorageService,
  ) {}

  async createPosterUploadUrl(
    tenantId: string,
    input: PosterUploadUrlInput,
  ): Promise<PosterUploadUrlResult> {
    const extension = POSTER_MIME_TO_EXT[input.contentType];
    const posterS3Key = `posters/${tenantId}/${randomUUID()}.${extension}`;
    const expiresInSeconds = DEFAULT_PRESIGN_TTL_SECONDS;

    const uploadUrl = await this.s3Storage.createPosterUploadUrl({
      key: posterS3Key,
      contentType: input.contentType,
      expiresInSeconds,
    });

    return { uploadUrl, posterS3Key, expiresInSeconds };
  }

  listMovies(tenantId: string): Promise<MovieRecord[]> {
    return this.db
      .select()
      .from(schema.movies)
      .where(eq(schema.movies.tenantId, tenantId))
      .orderBy(desc(schema.movies.createdAt));
  }

  async getMovie(tenantId: string, movieId: string): Promise<MovieRecord> {
    const [movie] = await this.db
      .select()
      .from(schema.movies)
      .where(and(eq(schema.movies.id, movieId), eq(schema.movies.tenantId, tenantId)))
      .limit(1);

    if (!movie) {
      throw new NotFoundException("Movie not found");
    }

    return movie;
  }

  async createMovie(tenantId: string, input: CreateMovieInput): Promise<MovieRecord> {
    this.assertPosterKeyBelongsToTenant(tenantId, input.posterS3Key);

    const [movie] = await this.db
      .insert(schema.movies)
      .values({
        tenantId,
        title: input.title,
        description: input.description ?? null,
        durationMinutes: input.durationMinutes,
        posterS3Key: input.posterS3Key ?? null,
      })
      .returning();

    return movie;
  }

  async updateMovie(
    tenantId: string,
    movieId: string,
    input: UpdateMovieInput,
  ): Promise<MovieRecord> {
    this.assertPosterKeyBelongsToTenant(tenantId, input.posterS3Key);

    const [movie] = await this.db
      .update(schema.movies)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        ...(input.posterS3Key !== undefined ? { posterS3Key: input.posterS3Key } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.movies.id, movieId), eq(schema.movies.tenantId, tenantId)))
      .returning();

    if (!movie) {
      throw new NotFoundException("Movie not found");
    }

    return movie;
  }

  async deleteMovie(tenantId: string, movieId: string): Promise<void> {
    const [deleted] = await this.db
      .delete(schema.movies)
      .where(and(eq(schema.movies.id, movieId), eq(schema.movies.tenantId, tenantId)))
      .returning({ id: schema.movies.id });

    if (!deleted) {
      throw new NotFoundException("Movie not found");
    }
  }

  private assertPosterKeyBelongsToTenant(
    tenantId: string,
    posterS3Key: string | null | undefined,
  ): void {
    if (posterS3Key && !posterS3Key.startsWith(`posters/${tenantId}/`)) {
      throw new BadRequestException("Poster key does not belong to this tenant");
    }
  }
}
