import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { BatchWriteCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { generateSeatIds } from "@cinema/shared";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { Test, type TestingModule } from "@nestjs/testing";
import { AwsModule } from "../../src/aws/aws.module.js";
import { DYNAMODB_DOC_CLIENT, S3_CLIENT } from "../../src/aws/aws.tokens.js";
import { DynamoSeatService } from "../../src/aws/dynamo-seat.service.js";
import { S3StorageService } from "../../src/aws/s3-storage.service.js";
import { type EnvConfig, envSchema } from "../../src/config/env.schema.js";

describe("AWS adapters (integration with LocalStack)", () => {
  let moduleFixture: TestingModule;
  let s3Client: S3Client;
  let docClient: DynamoDBDocumentClient;
  let s3Storage: S3StorageService;
  let dynamoSeats: DynamoSeatService;
  let postersBucket: string;
  let qrBucket: string;
  let seatTable: string;

  const createdS3Objects: Array<{ bucket: string; key: string }> = [];
  const createdSeatKeys: Array<{ showtime_id: string; seat_id: string }> = [];

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          validationSchema: envSchema,
          envFilePath: [".env", "../../.env"],
        }),
        AwsModule,
      ],
    }).compile();

    const config = moduleFixture.get<ConfigService<EnvConfig, true>>(ConfigService);
    postersBucket = config.get("S3_POSTERS_BUCKET", { infer: true });
    qrBucket = config.get("S3_QR_BUCKET", { infer: true });
    seatTable = config.get("DYNAMODB_SEAT_STATE_TABLE", { infer: true });

    s3Client = moduleFixture.get<S3Client>(S3_CLIENT);
    docClient = moduleFixture.get<DynamoDBDocumentClient>(DYNAMODB_DOC_CLIENT);
    s3Storage = moduleFixture.get(S3StorageService);
    dynamoSeats = moduleFixture.get(DynamoSeatService);
  });

  afterEach(async () => {
    for (const obj of createdS3Objects.splice(0)) {
      await s3Client.send(new DeleteObjectCommand({ Bucket: obj.bucket, Key: obj.key }));
    }

    const keys = createdSeatKeys.splice(0);
    for (let i = 0; i < keys.length; i += 25) {
      await docClient.send(
        new BatchWriteCommand({
          RequestItems: {
            [seatTable]: keys.slice(i, i + 25).map((key) => ({
              DeleteRequest: { Key: key },
            })),
          },
        }),
      );
    }
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  it("uploads a poster via presigned PUT URL with signed Content-Type", async () => {
    const key = `integration/posters/${randomUUID()}.png`;
    const body = Buffer.from("fake-poster-bytes");
    createdS3Objects.push({ bucket: postersBucket, key });

    const uploadUrl = await s3Storage.createPosterUploadUrl({
      key,
      contentType: "image/png",
    });

    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "image/png" },
      body,
    });
    expect(uploadResponse.status).toBe(200);

    const stored = await s3Client.send(new GetObjectCommand({ Bucket: postersBucket, Key: key }));
    expect(stored.ContentType).toBe("image/png");
    const storedBytes = Buffer.from(await stored.Body!.transformToByteArray());
    expect(storedBytes.equals(body)).toBe(true);
  });

  it("downloads a QR object via presigned GET URL", async () => {
    const key = `integration/qr/${randomUUID()}.png`;
    const body = Buffer.from("fake-qr-png-bytes");
    createdS3Objects.push({ bucket: qrBucket, key });

    await s3Client.send(
      new PutObjectCommand({
        Bucket: qrBucket,
        Key: key,
        ContentType: "image/png",
        Body: body,
      }),
    );

    const downloadUrl = await s3Storage.createQrDownloadUrl(key);
    const response = await fetch(downloadUrl);
    expect(response.status).toBe(200);
    const downloadedBytes = Buffer.from(await response.arrayBuffer());
    expect(downloadedBytes.equals(body)).toBe(true);
  });

  it("seeds 96 seats into DynamoDB, lists them back, and computes accurate counts", async () => {
    const showtimeId = `integration-${randomUUID()}`;
    const seatIds = generateSeatIds("LARGE_8X12");
    for (const seatId of seatIds) {
      createdSeatKeys.push({ showtime_id: showtimeId, seat_id: seatId });
    }

    await dynamoSeats.seedSeats(showtimeId, seatIds);
    const seats = await dynamoSeats.listSeats(showtimeId);

    expect(seats).toHaveLength(96);
    expect(seats.every((seat) => seat.status === "AVAILABLE")).toBe(true);
    expect(dynamoSeats.countSeats(seats)).toEqual({
      available: 96,
      sold: 0,
      checkedIn: 0,
      total: 96,
    });
  });
});
