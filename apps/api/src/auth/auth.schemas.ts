import { z } from "zod";

const TENANT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SPECIAL_CHAR_PATTERN = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

const MAX_EMAIL_LENGTH = 255;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MIN_TENANT_NAME_LENGTH = 2;
const MAX_TENANT_NAME_LENGTH = 120;
const MIN_TENANT_SLUG_LENGTH = 2;
const MAX_TENANT_SLUG_LENGTH = 120;

const emailSchema = z.string().trim().toLowerCase().max(MAX_EMAIL_LENGTH).pipe(z.email());

const registrationPasswordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `Password must be at most ${MAX_PASSWORD_LENGTH} characters`)
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(SPECIAL_CHAR_PATTERN, "Password must contain at least one special character");

export const registerManagerSchema = z.strictObject({
  email: emailSchema,
  password: registrationPasswordSchema,
  tenantName: z.string().trim().min(MIN_TENANT_NAME_LENGTH).max(MAX_TENANT_NAME_LENGTH),
  tenantSlug: z
    .string()
    .trim()
    .min(MIN_TENANT_SLUG_LENGTH)
    .max(MAX_TENANT_SLUG_LENGTH)
    .regex(TENANT_SLUG_PATTERN, "Slug must contain lowercase letters, numbers, and single hyphens"),
});

export const registerCustomerSchema = z.strictObject({
  email: emailSchema,
  password: registrationPasswordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});

export type RegisterManagerInput = z.infer<typeof registerManagerSchema>;
export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
