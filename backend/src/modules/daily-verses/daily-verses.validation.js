import { z } from "zod";

const VERSE_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// A verse date must be a real calendar date, not only YYYY-MM-DD shaped
// (for example 2026-02-30 is rejected, 2028-02-29 is accepted).
export function isValidVerseDate(value) {
  if (typeof value !== "string" || !VERSE_DATE_REGEX.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const verseDateSchema = z
  .string()
  .regex(VERSE_DATE_REGEX, "verseDate must use YYYY-MM-DD format.")
  .refine(isValidVerseDate, "verseDate must be a real calendar date.");

// Optional language fields: omitted, null, and blank strings all become null.
function optionalText(maxLength) {
  return z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));
}

export const dailyVerseSchema = z
  .object({
    verseDate: verseDateSchema,
    amharicText: optionalText(1000),
    englishText: optionalText(1000),
    referenceAmharic: optionalText(200),
    referenceEnglish: optionalText(200),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.amharicText && !data.englishText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["amharicText"],
        message:
          "Provide the verse text in Amharic, English, or both.",
      });
    }

    if (data.amharicText && !data.referenceAmharic) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceAmharic"],
        message:
          "referenceAmharic is required when amharicText is provided.",
      });
    }

    if (!data.amharicText && data.referenceAmharic) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceAmharic"],
        message:
          "referenceAmharic cannot be provided without amharicText.",
      });
    }

    if (data.englishText && !data.referenceEnglish) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceEnglish"],
        message:
          "referenceEnglish is required when englishText is provided.",
      });
    }

    if (!data.englishText && data.referenceEnglish) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceEnglish"],
        message:
          "referenceEnglish cannot be provided without englishText.",
      });
    }
  });

export const dailyVerseIdSchema = z.string().uuid();

export const listDailyVersesQuerySchema = z
  .object({
    from: verseDateSchema.optional(),
    to: verseDateSchema.optional(),
  })
  .strict()
  .refine(
    (data) => !data.from || !data.to || data.from <= data.to,
    {
      message: "from must be on or before to.",
      path: ["from"],
    }
  );
