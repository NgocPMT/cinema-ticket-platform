import {
  createShowtimeSchema,
  showtimeIdParamSchema,
} from "../../src/showtimes/showtimes.schemas.js";

describe("showtimes schemas", () => {
  const validMovieId = "11111111-1111-4111-8111-111111111111";
  const validRoomId = "22222222-2222-4222-8222-222222222222";

  it("validates createShowtimeSchema and rejects invalid UUIDs, timestamps, or extra fields", () => {
    const parsed = createShowtimeSchema.parse({
      movieId: validMovieId,
      roomId: validRoomId,
      startsAt: "2027-01-15T14:00:00.000Z",
    });

    expect(parsed).toEqual({
      movieId: validMovieId,
      roomId: validRoomId,
      startsAt: new Date("2027-01-15T14:00:00.000Z"),
    });

    expect(
      createShowtimeSchema.safeParse({
        movieId: "bad-id",
        roomId: validRoomId,
        startsAt: "2027-01-15T14:00:00.000Z",
      }).success,
    ).toBe(false);

    expect(
      createShowtimeSchema.safeParse({
        movieId: validMovieId,
        roomId: validRoomId,
        startsAt: "2027-01-15 14:00:00",
      }).success,
    ).toBe(false);

    expect(
      createShowtimeSchema.safeParse({
        movieId: validMovieId,
        roomId: validRoomId,
        startsAt: "2027-01-15T14:00:00.000Z",
        endsAt: "2027-01-15T16:00:00.000Z",
      }).success,
    ).toBe(false);
  });

  it("validates UUID strings for showtimeIdParamSchema", () => {
    expect(showtimeIdParamSchema.parse(validMovieId)).toBe(validMovieId);
    expect(showtimeIdParamSchema.safeParse("not-a-uuid").success).toBe(false);
  });
});
