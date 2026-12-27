import {
  BatchWriteCommand,
  type BatchWriteCommandInput,
  type DynamoDBDocumentClient,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { SeatStatus } from "@cinema/shared";
import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { EnvConfig } from "../config/env.schema.js";
import { DYNAMODB_DOC_CLIENT } from "./aws.tokens.js";

const BATCH_WRITE_LIMIT = 25;
const MAX_UNPROCESSED_RETRIES = 5;

type WriteRequest = NonNullable<BatchWriteCommandInput["RequestItems"]>[string][number];

export interface SeatStateRecord {
  seatId: string;
  status: SeatStatus;
  orderId?: string;
  checkedInAt?: string;
}

export interface SeatCountSummary {
  available: number;
  sold: number;
  checkedIn: number;
  total: number;
}

interface RawSeatItem {
  seat_id: string;
  status: SeatStatus;
  order_id?: string;
  checked_in_at?: string;
}

@Injectable()
export class DynamoSeatService {
  private readonly tableName: string;

  constructor(
    @Inject(DYNAMODB_DOC_CLIENT) private readonly docClient: DynamoDBDocumentClient,
    configService: ConfigService<EnvConfig, true>,
  ) {
    this.tableName = configService.get("DYNAMODB_SEAT_STATE_TABLE", { infer: true });
  }

  async seedSeats(showtimeId: string, seatIds: readonly string[]): Promise<void> {
    const requests: WriteRequest[] = seatIds.map((seatId) => ({
      PutRequest: {
        Item: {
          showtime_id: showtimeId,
          seat_id: seatId,
          status: "AVAILABLE" satisfies SeatStatus,
        },
      },
    }));

    for (let i = 0; i < requests.length; i += BATCH_WRITE_LIMIT) {
      await this.writeBatchWithRetries(requests.slice(i, i + BATCH_WRITE_LIMIT));
    }
  }

  async listSeats(showtimeId: string): Promise<SeatStateRecord[]> {
    const items: SeatStateRecord[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const response = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "showtime_id = :showtimeId",
          ExpressionAttributeValues: {
            ":showtimeId": showtimeId,
          },
          ExclusiveStartKey: exclusiveStartKey,
        }),
      );

      for (const raw of (response.Items ?? []) as RawSeatItem[]) {
        items.push({
          seatId: raw.seat_id,
          status: raw.status,
          ...(raw.order_id !== undefined ? { orderId: raw.order_id } : {}),
          ...(raw.checked_in_at !== undefined ? { checkedInAt: raw.checked_in_at } : {}),
        });
      }

      exclusiveStartKey = response.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (exclusiveStartKey);

    return items;
  }

  countSeats(seats: readonly SeatStateRecord[]): SeatCountSummary {
    let available = 0;
    let sold = 0;
    let checkedIn = 0;

    for (const seat of seats) {
      if (seat.status === "AVAILABLE") {
        available += 1;
      } else if (seat.status === "SOLD") {
        sold += 1;
      } else if (seat.status === "CHECKED_IN") {
        checkedIn += 1;
      }
    }

    return {
      available,
      sold,
      checkedIn,
      total: seats.length,
    };
  }

  private async writeBatchWithRetries(batch: WriteRequest[]): Promise<void> {
    let pending: WriteRequest[] = batch;

    for (let attempt = 0; attempt <= MAX_UNPROCESSED_RETRIES; attempt++) {
      const response = await this.docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [this.tableName]: pending,
          },
        }),
      );

      const unprocessed = response.UnprocessedItems?.[this.tableName] ?? [];
      if (unprocessed.length === 0) {
        return;
      }

      pending = unprocessed;
    }

    throw new Error(
      `Failed to write ${pending.length} unprocessed seat items to DynamoDB after ${MAX_UNPROCESSED_RETRIES} retries`,
    );
  }
}
