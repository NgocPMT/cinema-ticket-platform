import { envSchema } from "../../src/config/env.schema.js";

const VALID_DATABASE_URL = "postgresql://postgres:admin@127.0.0.1:5432/cinema-ticket";
const VALID_ACCESS_SECRET = "a".repeat(32);
const VALID_REFRESH_SECRET = "b".repeat(32);

const baseValidEnv = {
  CORS_ORIGIN: "http://localhost:5173",
  DATABASE_URL: VALID_DATABASE_URL,
  JWT_ACCESS_SECRET: VALID_ACCESS_SECRET,
  JWT_REFRESH_SECRET: VALID_REFRESH_SECRET,
};

describe("envSchema", () => {
  it("applies defaults for NODE_ENV, PORT, and AWS resource settings when omitted", () => {
    const parsed = envSchema.parse(baseValidEnv);

    expect(parsed).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      AWS_REGION: "us-east-1",
      S3_FORCE_PATH_STYLE: false,
      S3_POSTERS_BUCKET: "posters",
      S3_QR_BUCKET: "qr-codes",
      DYNAMODB_SEAT_STATE_TABLE: "seat-state",
      ...baseValidEnv,
    });
  });

  it("parses optional AWS endpoints and coerces S3_FORCE_PATH_STYLE boolean strings", () => {
    const parsed = envSchema.parse({
      ...baseValidEnv,
      AWS_REGION: "ap-southeast-1",
      AWS_ENDPOINT_URL: "http://localstack:4566",
      S3_PUBLIC_ENDPOINT_URL: "http://localhost:4566",
      S3_FORCE_PATH_STYLE: "true",
      S3_POSTERS_BUCKET: "custom-posters",
      S3_QR_BUCKET: "custom-qr",
      DYNAMODB_SEAT_STATE_TABLE: "custom-seats",
    });

    expect(parsed).toMatchObject({
      AWS_REGION: "ap-southeast-1",
      AWS_ENDPOINT_URL: "http://localstack:4566",
      S3_PUBLIC_ENDPOINT_URL: "http://localhost:4566",
      S3_FORCE_PATH_STYLE: true,
      S3_POSTERS_BUCKET: "custom-posters",
      S3_QR_BUCKET: "custom-qr",
      DYNAMODB_SEAT_STATE_TABLE: "custom-seats",
    });

    expect(
      envSchema.parse({ ...baseValidEnv, S3_FORCE_PATH_STYLE: "false" }).S3_FORCE_PATH_STYLE,
    ).toBe(false);
    expect(envSchema.safeParse({ ...baseValidEnv, AWS_ENDPOINT_URL: "not-a-url" }).success).toBe(
      false,
    );
    expect(
      envSchema.safeParse({ ...baseValidEnv, S3_PUBLIC_ENDPOINT_URL: "not-a-url" }).success,
    ).toBe(false);
  });

  it("coerces PORT from a numeric string", () => {
    const parsed = envSchema.parse({
      ...baseValidEnv,
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "https://tickets.example.com",
    });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.NODE_ENV).toBe("production");
  });

  it("rejects missing required CORS_ORIGIN, DATABASE_URL, or JWT secrets", () => {
    const { CORS_ORIGIN: _, ...withoutCors } = baseValidEnv;
    const { DATABASE_URL: __, ...withoutDb } = baseValidEnv;
    const { JWT_ACCESS_SECRET: ___, ...withoutAccess } = baseValidEnv;
    const { JWT_REFRESH_SECRET: ____, ...withoutRefresh } = baseValidEnv;

    expect(envSchema.safeParse(withoutCors).success).toBe(false);
    expect(envSchema.safeParse(withoutDb).success).toBe(false);
    expect(envSchema.safeParse(withoutAccess).success).toBe(false);
    expect(envSchema.safeParse(withoutRefresh).success).toBe(false);
  });

  it("rejects invalid NODE_ENV, PORT, CORS_ORIGIN, DATABASE_URL, or short JWT secrets", () => {
    expect(envSchema.safeParse({ ...baseValidEnv, NODE_ENV: "staging" }).success).toBe(false);

    for (const badPort of ["abc", "0", "-1", "70000", "3000.5"]) {
      expect(envSchema.safeParse({ ...baseValidEnv, PORT: badPort }).success).toBe(false);
    }

    expect(envSchema.safeParse({ ...baseValidEnv, CORS_ORIGIN: "not-a-url" }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseValidEnv, DATABASE_URL: "not-a-url" }).success).toBe(false);

    expect(
      envSchema.safeParse({ ...baseValidEnv, JWT_ACCESS_SECRET: "a".repeat(31) }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...baseValidEnv, JWT_REFRESH_SECRET: "b".repeat(31) }).success,
    ).toBe(false);
  });
});
