import { z } from "zod";

const empty = (v: unknown) => (v === "" ? undefined : v);

export const createReviewSchema = z.object({
  orderId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid order id"),
  rating: z
    .number()
    .int("Rating must be a whole number")
    .min(1, "Choose a rating from 1 to 5")
    .max(5, "Choose a rating from 1 to 5"),
  comment: z.string().trim().min(5, "Write at least 5 characters").max(500, "Comment is too long"),
});

export const reviewQuerySchema = z.object({
  rating: z.preprocess(empty, z.coerce.number().int().min(1).max(5).optional()),
  page: z.preprocess(empty, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(empty, z.coerce.number().int().min(1).max(50).default(10)),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ReviewQuery = z.infer<typeof reviewQuerySchema>;
