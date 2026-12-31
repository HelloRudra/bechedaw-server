import { z } from "zod";

const empty = (v: unknown) => (v === "" ? undefined : v);

export const userQuerySchema = z.object({
  role: z.preprocess(empty, z.enum(["user", "seller"]).default("user")),
  search: z.preprocess(empty, z.string().trim().max(100).optional()),
  sellerStatus: z.preprocess(empty, z.enum(["pending", "approved", "rejected"]).optional()),
  page: z.preprocess(empty, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(empty, z.coerce.number().int().min(1).max(50).default(10)),
});

export const banSchema = z.object({ isBanned: z.boolean() });

export type UserQuery = z.infer<typeof userQuerySchema>;
