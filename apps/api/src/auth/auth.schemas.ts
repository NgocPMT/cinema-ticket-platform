import { z } from "zod";

const TENANT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SPECIAL_CHAR_PATTERN = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;

const emailSchema = z.string().trim().toLowerCase().max(255).pipe(z.email());

const registrationPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number")
  .regex(SPECIAL_CHAR_PATTERN, "Password must contain at least one special character");

export const registerManagerSchema = z.strictObject({
  email: emailSchema,
  password: registrationPasswordSchema,
  tenantName: z.string().trim().min(2).max(120),
  tenantSlug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(TENANT_SLUG_PATTERN, "Slug must contain lowercase letters, numbers, and single hyphens"),
});

export const registerCustomerSchema = z.strictObject({
  email: emailSchema,
  password: registrationPasswordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export type RegisterManagerInput = z.infer<typeof registerManagerSchema>;
export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
