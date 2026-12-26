import { envSchema } from "../../src/config/env.schema.js";

const VALID_DATABASE_URL = "postgresql://postgres:admin@127.0.0.1:5432/cinema-ticket";

describe("envSchema", () => {
  it("applies defaults for NODE_ENV and PORT when omitted", () => {
    const parsed = envSchema.parse({
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: VALID_DATABASE_URL,
    });

    expect(parsed).toEqual({
      NODE_ENV: "development",
      PORT: 3000,
      CORS_ORIGIN: "http://localhost:5173",
      DATABASE_URL: VALID_DATABASE_URL,
    });
  });

  it("coerces PORT from a numeric string", () => {
    const parsed = envSchema.parse({
      NODE_ENV: "production",
      PORT: "4000",
      CORS_ORIGIN: "https://tickets.example.com",
      DATABASE_URL: VALID_DATABASE_URL,
    });

    expect(parsed.PORT).toBe(4000);
    expect(parsed.NODE_ENV).toBe("production");
  });

  it("rejects missing required CORS_ORIGIN or DATABASE_URL", () => {
    expect(envSchema.safeParse({ DATABASE_URL: VALID_DATABASE_URL }).success).toBe(false);
    expect(envSchema.safeParse({ CORS_ORIGIN: "http://localhost:5173" }).success).toBe(false);
  });

  it("rejects invalid NODE_ENV, PORT, CORS_ORIGIN, or DATABASE_URL values", () => {
    expect(
      envSchema.safeParse({
        NODE_ENV: "staging",
        CORS_ORIGIN: "http://localhost:5173",
        DATABASE_URL: VALID_DATABASE_URL,
      }).success,
    ).toBe(false);

    for (const badPort of ["abc", "0", "-1", "70000", "3000.5"]) {
      expect(
        envSchema.safeParse({
          PORT: badPort,
          CORS_ORIGIN: "http://localhost:5173",
          DATABASE_URL: VALID_DATABASE_URL,
        }).success,
      ).toBe(false);
    }

    expect(
      envSchema.safeParse({
        CORS_ORIGIN: "not-a-url",
        DATABASE_URL: VALID_DATABASE_URL,
      }).success,
    ).toBe(false);

    expect(
      envSchema.safeParse({
        CORS_ORIGIN: "http://localhost:5173",
        DATABASE_URL: "not-a-url",
      }).success,
    ).toBe(false);
  });
});
