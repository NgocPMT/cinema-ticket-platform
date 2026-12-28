import {
  createMovieSchema,
  MAX_POSTER_SIZE_BYTES,
  movieIdParamSchema,
  posterUploadUrlSchema,
  updateMovieSchema,
} from "../../src/movies/movies.schemas.js";

describe("movies schemas", () => {
  it("validates posterUploadUrlSchema MIME types, size limits, and strict keys", () => {
    for (const contentType of ["image/jpeg", "image/png", "image/webp"] as const) {
      expect(
        posterUploadUrlSchema.parse({ contentType, fileSizeBytes: MAX_POSTER_SIZE_BYTES }),
      ).toEqual({ contentType, fileSizeBytes: MAX_POSTER_SIZE_BYTES });
    }

    expect(
      posterUploadUrlSchema.safeParse({ contentType: "image/svg+xml", fileSizeBytes: 1024 })
        .success,
    ).toBe(false);
    expect(
      posterUploadUrlSchema.safeParse({ contentType: "image/png", fileSizeBytes: 0 }).success,
    ).toBe(false);
    expect(
      posterUploadUrlSchema.safeParse({
        contentType: "image/png",
        fileSizeBytes: MAX_POSTER_SIZE_BYTES + 1,
      }).success,
    ).toBe(false);
    expect(
      posterUploadUrlSchema.safeParse({
        contentType: "image/png",
        fileSizeBytes: 1024,
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("validates createMovieSchema and rejects invalid durations or extra keys", () => {
    expect(
      createMovieSchema.parse({
        title: "  Dune: Part Two  ",
        description: "  Sci-fi epic  ",
        durationMinutes: 166,
        posterS3Key: "posters/tenant-1/abc.png",
      }),
    ).toEqual({
      title: "Dune: Part Two",
      description: "Sci-fi epic",
      durationMinutes: 166,
      posterS3Key: "posters/tenant-1/abc.png",
    });

    expect(createMovieSchema.safeParse({ title: "  ", durationMinutes: 120 }).success).toBe(false);
    expect(
      createMovieSchema.safeParse({ title: "A".repeat(201), durationMinutes: 120 }).success,
    ).toBe(false);
    expect(createMovieSchema.safeParse({ title: "Movie", durationMinutes: 0 }).success).toBe(false);
    expect(createMovieSchema.safeParse({ title: "Movie", durationMinutes: 601 }).success).toBe(
      false,
    );
    expect(createMovieSchema.safeParse({ title: "Movie", durationMinutes: 90.5 }).success).toBe(
      false,
    );
    expect(
      createMovieSchema.safeParse({
        title: "Movie",
        durationMinutes: 90,
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("allows partial updates in updateMovieSchema and rejects empty or extra keys", () => {
    expect(updateMovieSchema.parse({ title: "  Updated Title  " })).toEqual({
      title: "Updated Title",
    });
    expect(updateMovieSchema.parse({ description: null })).toEqual({ description: null });
    expect(updateMovieSchema.parse({ posterS3Key: null })).toEqual({ posterS3Key: null });
    expect(updateMovieSchema.safeParse({}).success).toBe(false);
    expect(
      updateMovieSchema.safeParse({
        title: "Updated",
        tenantId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });

  it("validates UUID strings for movieIdParamSchema", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(movieIdParamSchema.parse(id)).toBe(id);
    expect(movieIdParamSchema.safeParse("not-a-uuid").success).toBe(false);
  });
});
