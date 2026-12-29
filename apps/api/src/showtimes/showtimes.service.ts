import { generateSeatIds, type RoomTemplateId } from "@cinema/shared";
import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, asc, eq, gt, lt } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  DynamoSeatService,
  type SeatCountSummary,
  type SeatStateRecord,
} from "../aws/dynamo-seat.service.js";
import * as schema from "../database/schema.js";
import type { CreateShowtimeInput } from "./showtimes.schemas.js";

const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = SECONDS_PER_MINUTE * MS_PER_SECOND;

export type ShowtimeRecord = typeof schema.showtimes.$inferSelect;

export interface ManagerShowtimeListItem {
  id: string;
  tenantId: string;
  movieId: string;
  movieTitle: string;
  roomId: string;
  roomName: string;
  roomType: RoomTemplateId;
  startsAt: Date;
  endsAt: Date;
  createdAt: Date;
}

export interface ManagerShowtimeSeatsResponse {
  showtime: ShowtimeRecord;
  roomType: RoomTemplateId;
  counts: SeatCountSummary;
  seats: SeatStateRecord[];
}

@Injectable()
export class ShowtimesService {
  constructor(
    @InjectDrizzle() private readonly db: NodePgDatabase<typeof schema>,
    private readonly dynamoSeats: DynamoSeatService,
  ) {}

  async createShowtime(tenantId: string, input: CreateShowtimeInput): Promise<ShowtimeRecord> {
    const [movie] = await this.db
      .select({ id: schema.movies.id, durationMinutes: schema.movies.durationMinutes })
      .from(schema.movies)
      .where(and(eq(schema.movies.id, input.movieId), eq(schema.movies.tenantId, tenantId)))
      .limit(1);

    if (!movie) {
      throw new NotFoundException("Movie not found");
    }

    const [room] = await this.db
      .select({ id: schema.rooms.id, roomType: schema.rooms.roomType })
      .from(schema.rooms)
      .where(and(eq(schema.rooms.id, input.roomId), eq(schema.rooms.tenantId, tenantId)))
      .limit(1);

    if (!room) {
      throw new NotFoundException("Room not found");
    }

    const endsAt = new Date(input.startsAt.getTime() + movie.durationMinutes * MS_PER_MINUTE);

    const [overlap] = await this.db
      .select({ id: schema.showtimes.id })
      .from(schema.showtimes)
      .where(
        and(
          eq(schema.showtimes.roomId, room.id),
          lt(schema.showtimes.startsAt, endsAt),
          gt(schema.showtimes.endsAt, input.startsAt),
        ),
      )
      .limit(1);

    if (overlap) {
      throw new ConflictException("Showtime overlaps with an existing screening in this room");
    }

    const [created] = await this.db
      .insert(schema.showtimes)
      .values({
        tenantId,
        movieId: movie.id,
        roomId: room.id,
        startsAt: input.startsAt,
        endsAt,
      })
      .returning();

    try {
      await this.dynamoSeats.seedSeats(created.id, generateSeatIds(room.roomType));
    } catch (error) {
      await this.db
        .delete(schema.showtimes)
        .where(eq(schema.showtimes.id, created.id))
        .catch(() => undefined);
      throw error;
    }

    return created;
  }

  listManagerShowtimes(tenantId: string): Promise<ManagerShowtimeListItem[]> {
    return this.db
      .select({
        id: schema.showtimes.id,
        tenantId: schema.showtimes.tenantId,
        movieId: schema.showtimes.movieId,
        movieTitle: schema.movies.title,
        roomId: schema.showtimes.roomId,
        roomName: schema.rooms.name,
        roomType: schema.rooms.roomType,
        startsAt: schema.showtimes.startsAt,
        endsAt: schema.showtimes.endsAt,
        createdAt: schema.showtimes.createdAt,
      })
      .from(schema.showtimes)
      .innerJoin(schema.movies, eq(schema.showtimes.movieId, schema.movies.id))
      .innerJoin(schema.rooms, eq(schema.showtimes.roomId, schema.rooms.id))
      .where(eq(schema.showtimes.tenantId, tenantId))
      .orderBy(asc(schema.showtimes.startsAt));
  }

  async getManagerShowtimeSeats(
    tenantId: string,
    showtimeId: string,
  ): Promise<ManagerShowtimeSeatsResponse> {
    const [row] = await this.db
      .select({
        showtime: schema.showtimes,
        roomType: schema.rooms.roomType,
      })
      .from(schema.showtimes)
      .innerJoin(schema.rooms, eq(schema.showtimes.roomId, schema.rooms.id))
      .where(and(eq(schema.showtimes.id, showtimeId), eq(schema.showtimes.tenantId, tenantId)))
      .limit(1);

    if (!row) {
      throw new NotFoundException("Showtime not found");
    }

    const seats = await this.dynamoSeats.listSeats(showtimeId);
    const counts = this.dynamoSeats.countSeats(seats);

    return {
      showtime: row.showtime,
      roomType: row.roomType,
      counts,
      seats,
    };
  }
}
