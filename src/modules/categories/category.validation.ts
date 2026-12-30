import { z } from "zod";

const fields = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(50, "Name is too long"),
  description: z.string().trim().max(300, "Description is too long"),
  image: z.union([z.string().trim().url("Image must be a valid URL"), z.literal("")]),
  isActive: z.boolean(),
});

// Create: only the name is required
export const createCategorySchema = fields.partial({
  description: true,
  image: true,
  isActive: true,
});

// Update: every field is optional, but whatever is sent must be valid
export const updateCategorySchema = fields.partial();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;