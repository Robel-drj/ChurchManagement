import { z } from "zod";

// Kept in this folder on purpose: auth.validation.js is separately
// modified by Robel and must not be touched by this stage.

export const forgotPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254),
    code: z
      .string()
      .trim()
      .regex(/^[0-9]{6}$/, "Enter the 6-digit code."),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(72, "Password must be at most 72 characters."),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({
    identifier: z.string().trim().min(3).max(64),
    churchId: z.string().uuid("Choose your church."),
  })
  .strict();
