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

    const batches: WriteRequest[][] = [];
    for (let i = 0; i < requests.length; i += BATCH_WRITE_LIMIT) {
      batches.push(requests.slice(i, i + BATCH_WRITE_LIMIT));
    }

    await Promise.all(batches.map((batch) => this.writeBatchWithRetries(batch)));
  }

  listSeats(showtimeId: string): Promise<SeatStateRecord[]> {
    return this.queryAllPages(showtimeId, [], undefined);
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

  private async queryAllPages(
    showtimeId: string,
    accumulated: SeatStateRecord[],
    exclusiveStartKey: Record<string, unknown> | undefined,
  ): Promise<SeatStateRecord[]> {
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

    const pageItems = ((response.Items ?? []) as RawSeatItem[]).map((raw) => ({
      seatId: raw.seat_id,
      status: raw.status,
      ...(raw.order_id !== undefined ? { orderId: raw.order_id } : {}),
      ...(raw.checked_in_at !== undefined ? { checkedInAt: raw.checked_in_at } : {}),
    }));

    const combined = [...accumulated, ...pageItems];
    const nextKey = response.LastEvaluatedKey as Record<string, unknown> | undefined;
    if (!nextKey) {
      return combined;
    }

    return this.queryAllPages(showtimeId, combined, nextKey);
  }

  private async writeBatchWithRetries(batch: WriteRequest[], attempt = 0): Promise<void> {
    const response = await this.docClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [this.tableName]: batch,
        },
      }),
    );

    const unprocessed = response.UnprocessedItems?.[this.tableName] ?? [];
    if (unprocessed.length === 0) {
      return;
    }

    if (attempt >= MAX_UNPROCESSED_RETRIES) {
      throw new Error(
        `Failed to write ${unprocessed.length} unprocessed seat items to DynamoDB after ${MAX_UNPROCESSED_RETRIES} retries`,
      );
    }

    await this.writeBatchWithRetries(unprocessed, attempt + 1);
  }
}
