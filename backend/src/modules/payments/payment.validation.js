
import { z } from "zod";

export const initializeOnlineContributionSchema = z.object({
  category_id: z.string().uuid(),
  amount: z.number()
    .finite()
    .min(5, "Minimum online contribution is 5 ETB.")
    .multipleOf(0.01),

  idempotency_key: z.string().uuid(),

  notes: z.string()
    .trim()
    .max(2000)
    .nullable()
    .optional(),
}).strict();
