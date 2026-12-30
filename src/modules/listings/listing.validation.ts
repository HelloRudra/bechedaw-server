import { z } from "zod";

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const conditions = ["new", "like-new", "used", "refurbished"] as const;

// ---------- Create / update (seller) ----------
const listingFields = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters").max(120, "Title is too long"),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2000, "Description is too long"),
  price: z.number().positive("Price must be greater than 0").max(100000000, "Price is too high"),
  categoryId: objectIdString,
  condition: z.enum(conditions),
  location: z.string().trim().min(2, "Location is required").max(100, "Location is too long"),
  images: z
    .array(z.string().trim().url("Each image must be a valid URL"))
    .min(1, "Add at least one image")
    .max(5, "You can add up to 5 images"),
});

export const createListingSchema = listingFields;
export const updateListingSchema = listingFields.partial();

// ---------- Admin actions ----------
export const statusSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reason: z.string().trim().max(300).optional(),
});
export const featureSchema = z.object({ isFeatured: z.boolean() });

// ---------- Search query (?search=&category=&minPrice=...) ----------
// Empty values like "?search=" are treated as "not provided"
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);

export const listQuerySchema = z.object({
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  category: z.preprocess(emptyToUndefined, objectIdString.optional()),
  minPrice: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  maxPrice: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  condition: z.preprocess(emptyToUndefined, z.string().max(100).optional()), // "used,like-new"
  location: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected", "sold"]).optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(["newest", "price_asc", "price_desc", "popular"]).default("newest")),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(12)),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;
export type UpdateListingInput = z.infer<typeof updateListingSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;