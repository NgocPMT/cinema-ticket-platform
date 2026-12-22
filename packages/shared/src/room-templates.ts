import { z } from "zod";
import type { RoomTemplateId } from "./enums.js";

export interface RoomTemplate {
  readonly id: RoomTemplateId;
  readonly label: string;
  readonly rows: number;
  readonly cols: number;
  readonly totalSeats: number;
}

export const ROOM_TEMPLATES = {
  SMALL_6X8: {
    id: "SMALL_6X8",
    label: "Small (6×8)",
    rows: 6,
    cols: 8,
    totalSeats: 48,
  },
  MEDIUM_8X10: {
    id: "MEDIUM_8X10",
    label: "Medium (8×10)",
    rows: 8,
    cols: 10,
    totalSeats: 80,
  },
  LARGE_8X12: {
    id: "LARGE_8X12",
    label: "Large (8×12)",
    rows: 8,
    cols: 12,
    totalSeats: 96,
  },
} as const satisfies Record<RoomTemplateId, RoomTemplate>;

const SEAT_ID_PATTERN = /^([A-Z])([1-9][0-9]*)$/;

export const SeatIdSchema = z.string().regex(SEAT_ID_PATTERN, {
  message: "Seat ID must be an uppercase row letter followed by a seat number (e.g. A1)",
});
export type SeatId = z.infer<typeof SeatIdSchema>;

export function generateSeatIds(templateId: RoomTemplateId): string[] {
  const { rows, cols } = ROOM_TEMPLATES[templateId];
  const seats: string[] = [];

  for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
    const rowLetter = String.fromCharCode(65 + rowIndex);
    for (let col = 1; col <= cols; col++) {
      seats.push(`${rowLetter}${col}`);
    }
  }

  return seats;
}

export function isValidSeatIdForTemplate(templateId: RoomTemplateId, seatId: string): boolean {
  const match = SEAT_ID_PATTERN.exec(seatId);
  if (!match) {
    return false;
  }

  const rowLetter = match[1];
  const colNumber = Number(match[2]);
  const { rows, cols } = ROOM_TEMPLATES[templateId];
  const rowIndex = rowLetter.charCodeAt(0) - 65;

  return rowIndex >= 0 && rowIndex < rows && colNumber >= 1 && colNumber <= cols;
}
