import { z } from "zod";

const empty = (v: unknown) => (v === "" ? undefined : v);

export const applySchema = z.object({
  businessName: z.string().trim().min(2, "Business name must be at least 2 characters").max(80, "Business name is too long"),
  businessDescription: z.string().trim().min(20, "Describe your business in at least 20 characters").max(500, "Description is too long"),
  nidOrDocument: z.string().trim().url("Upload a photo of your document"),
});

export const reviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(300).optional(),
});

export const appQuerySchema = z.object({
  status: z.preprocess(empty, z.enum(["pending", "approved", "rejected"]).optional()),
  page: z.preprocess(empty, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(empty, z.coerce.number().int().min(1).max(50).default(10)),
});

export type ApplyInput = z.infer<typeof applySchema>;
export type AppQuery = z.infer<typeof appQuerySchema>;
