import { z } from "zod";

const MIN_PORT = 1;
const MAX_PORT = 65535;
const DEFAULT_PORT = 3000;
const MIN_JWT_SECRET_LENGTH = 32;

const booleanEnvSchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => value === true || value === "true")
  .default(false);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(MIN_PORT).max(MAX_PORT).default(DEFAULT_PORT),
  CORS_ORIGIN: z.url(),
  DATABASE_URL: z.url(),
  JWT_ACCESS_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH),
  JWT_REFRESH_SECRET: z.string().min(MIN_JWT_SECRET_LENGTH),
  AWS_REGION: z.string().min(1).default("us-east-1"),
  AWS_ENDPOINT_URL: z.url().optional(),
  S3_PUBLIC_ENDPOINT_URL: z.url().optional(),
  S3_FORCE_PATH_STYLE: booleanEnvSchema,
  S3_POSTERS_BUCKET: z.string().min(1).default("posters"),
  S3_QR_BUCKET: z.string().min(1).default("qr-codes"),
  DYNAMODB_SEAT_STATE_TABLE: z.string().min(1).default("seat-state"),
});

export type EnvConfig = z.infer<typeof envSchema>;
