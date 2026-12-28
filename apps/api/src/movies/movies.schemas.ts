import { z } from "zod";

const MAX_POSTER_SIZE_MB = 5;
const BYTES_PER_KB = 1024;
const KB_PER_MB = 1024;
export const MAX_POSTER_SIZE_BYTES = MAX_POSTER_SIZE_MB * KB_PER_MB * BYTES_PER_KB;

export const POSTER_MIME_TO_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export const posterContentTypeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export const posterUploadUrlSchema = z.strictObject({
  contentType: posterContentTypeSchema,
  fileSizeBytes: z.number().int().min(1).max(MAX_POSTER_SIZE_BYTES),
});

const MAX_MOVIE_TITLE_LENGTH = 200;
const MAX_MOVIE_DESCRIPTION_LENGTH = 2000;
const MAX_MOVIE_DURATION_MINUTES = 600;
const MAX_POSTER_S3_KEY_LENGTH = 512;

const movieTitleSchema = z.string().trim().min(1).max(MAX_MOVIE_TITLE_LENGTH);
const movieDescriptionSchema = z.string().trim().max(MAX_MOVIE_DESCRIPTION_LENGTH).nullable();
const movieDurationSchema = z.number().int().min(1).max(MAX_MOVIE_DURATION_MINUTES);
const posterS3KeySchema = z.string().trim().min(1).max(MAX_POSTER_S3_KEY_LENGTH).nullable();

export const createMovieSchema = z.strictObject({
  title: movieTitleSchema,
  description: movieDescriptionSchema.optional(),
  durationMinutes: movieDurationSchema,
  posterS3Key: posterS3KeySchema.optional(),
});

export const updateMovieSchema = z
  .strictObject({
    title: movieTitleSchema.optional(),
    description: movieDescriptionSchema.optional(),
    durationMinutes: movieDurationSchema.optional(),
    posterS3Key: posterS3KeySchema.optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.description !== undefined ||
      value.durationMinutes !== undefined ||
      value.posterS3Key !== undefined,
    {
      message: "At least one field must be provided",
    },
  );

export const movieIdParamSchema = z.uuid();

export type PosterUploadUrlInput = z.infer<typeof posterUploadUrlSchema>;
export type CreateMovieInput = z.infer<typeof createMovieSchema>;
export type UpdateMovieInput = z.infer<typeof updateMovieSchema>;
