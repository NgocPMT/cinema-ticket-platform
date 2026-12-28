import { z } from "zod";

export const MAX_POSTER_SIZE_BYTES = 5 * 1024 * 1024;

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

const movieTitleSchema = z.string().trim().min(1).max(200);
const movieDescriptionSchema = z.string().trim().max(2000).nullable();
const movieDurationSchema = z.number().int().min(1).max(600);
const posterS3KeySchema = z.string().trim().min(1).max(512).nullable();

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
