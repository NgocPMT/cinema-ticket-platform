import {
  BatchWriteCommand,
  type DynamoDBDocumentClient,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { generateSeatIds } from "@cinema/shared";
import { ConfigService } from "@nestjs/config";
import { DynamoSeatService } from "../../src/aws/dynamo-seat.service.js";
import type { EnvConfig } from "../../src/config/env.schema.js";

describe("DynamoSeatService", () => {
  const send = vi.fn();
  const docClient = { send } as unknown as DynamoDBDocumentClient;
  let service: DynamoSeatService;

  beforeEach(() => {
    send.mockReset();
    const config = new ConfigService<EnvConfig, true>({
      DYNAMODB_SEAT_STATE_TABLE: "seat-state-test",
    } as EnvConfig);
    service = new DynamoSeatService(docClient, config);
  });

  it("chunks 96 seats into 4 BatchWriteCommand calls of 25/25/25/21 items", async () => {
    send.mockResolvedValue({ UnprocessedItems: {} });
    const seatIds = generateSeatIds("LARGE_8X12");
    expect(seatIds).toHaveLength(96);

    await service.seedSeats("show-1", seatIds);

    expect(send).toHaveBeenCalledTimes(4);
    const batchSizes = send.mock.calls.map(([cmd]) => {
      expect(cmd).toBeInstanceOf(BatchWriteCommand);
      return cmd.input.RequestItems["seat-state-test"].length;
    });
    expect(batchSizes).toEqual([25, 25, 25, 21]);

    const firstItem =
      send.mock.calls[0][0].input.RequestItems["seat-state-test"][0].PutRequest.Item;
    expect(firstItem).toEqual({
      showtime_id: "show-1",
      seat_id: "A1",
      status: "AVAILABLE",
    });
  });

  it("retries UnprocessedItems until all items are written", async () => {
    const retryRequest = {
      PutRequest: {
        Item: { showtime_id: "show-1", seat_id: "A2", status: "AVAILABLE" },
      },
    };
    send
      .mockResolvedValueOnce({
        UnprocessedItems: { "seat-state-test": [retryRequest] },
      })
      .mockResolvedValueOnce({ UnprocessedItems: {} });

    await service.seedSeats("show-1", ["A1", "A2"]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0].input.RequestItems["seat-state-test"]).toEqual([retryRequest]);
  });

  it("throws when UnprocessedItems persist past the retry limit", async () => {
    const stuckRequest = {
      PutRequest: {
        Item: { showtime_id: "show-1", seat_id: "A1", status: "AVAILABLE" },
      },
    };
    send.mockResolvedValue({
      UnprocessedItems: { "seat-state-test": [stuckRequest] },
    });

    await expect(service.seedSeats("show-1", ["A1"])).rejects.toThrow(/unprocessed/i);
  });

  it("lists seats across paginated queries and counts statuses accurately", async () => {
    send
      .mockResolvedValueOnce({
        Items: [
          { showtime_id: "show-1", seat_id: "A1", status: "AVAILABLE" },
          { showtime_id: "show-1", seat_id: "A2", status: "SOLD", order_id: "order-1" },
        ],
        LastEvaluatedKey: { showtime_id: "show-1", seat_id: "A2" },
      })
      .mockResolvedValueOnce({
        Items: [
          {
            showtime_id: "show-1",
            seat_id: "A3",
            status: "CHECKED_IN",
            order_id: "order-2",
            checked_in_at: "2026-12-27T10:00:00.000Z",
          },
          { showtime_id: "show-1", seat_id: "A4", status: "AVAILABLE" },
        ],
      });

    const seats = await service.listSeats("show-1");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toBeInstanceOf(QueryCommand);
    expect(send.mock.calls[1][0].input.ExclusiveStartKey).toEqual({
      showtime_id: "show-1",
      seat_id: "A2",
    });
    expect(seats).toHaveLength(4);
    expect(seats[2]).toEqual({
      seatId: "A3",
      status: "CHECKED_IN",
      orderId: "order-2",
      checkedInAt: "2026-12-27T10:00:00.000Z",
    });

    expect(service.countSeats(seats)).toEqual({
      available: 2,
      sold: 1,
      checkedIn: 1,
      total: 4,
    });
  });
});
