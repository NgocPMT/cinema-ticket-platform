import { z } from "zod";

export const createShowtimeSchema = z.strictObject({
  movieId: z.uuid(),
  roomId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
});

export const showtimeIdParamSchema = z.uuid();

export type CreateShowtimeInput = z.infer<typeof createShowtimeSchema>;
