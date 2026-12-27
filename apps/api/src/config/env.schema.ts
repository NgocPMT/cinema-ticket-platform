import { z } from "zod";

const booleanEnvSchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((value) => value === true || value === "true")
  .default(false);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGIN: z.url(),
  DATABASE_URL: z.url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  AWS_REGION: z.string().min(1).default("us-east-1"),
  AWS_ENDPOINT_URL: z.url().optional(),
  S3_PUBLIC_ENDPOINT_URL: z.url().optional(),
  S3_FORCE_PATH_STYLE: booleanEnvSchema,
  S3_POSTERS_BUCKET: z.string().min(1).default("posters"),
  S3_QR_BUCKET: z.string().min(1).default("qr-codes"),
  DYNAMODB_SEAT_STATE_TABLE: z.string().min(1).default("seat-state"),
});

export type EnvConfig = z.infer<typeof envSchema>;
