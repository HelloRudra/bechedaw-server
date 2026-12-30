import { Document, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { conditions, type ListQuery } from "./listing.validation.js";

export const listings = () => getDb().collection("listings");

// Every query must skip soft-deleted listings
export const notDeleted = { isDeleted: { $ne: true } };

const sorts: Record<string, Document> = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
  popular: { views: -1, _id: -1 },
};

// Stops users from typing regex symbols that would break (or abuse) the search
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Adds the user's filters to a MongoDB "match" object
export function applyFilters(match: Document, q: ListQuery): Document {
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    match.$or = [{ title: rx }, { description: rx }];
  }

  if (q.category) match.categoryId = new ObjectId(q.category);

  if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
    throw new ApiError(400, "Minimum price cannot be greater than maximum price");
  }
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    match.price = {
      ...(q.minPrice !== undefined && { $gte: q.minPrice }),
      ...(q.maxPrice !== undefined && { $lte: q.maxPrice }),
    };
  }

  if (q.condition) {
    const chosen = q.condition
      .split(",")
      .map((c) => c.trim())
      .filter((c) => (conditions as readonly string[]).includes(c));
    if (chosen.length) match.condition = { $in: chosen };
  }

  if (q.location) match.location = new RegExp(escapeRegex(q.location), "i");

  return match;
}

// Runs the query: filter, sort, skip/limit, join category (and optionally seller)
export async function paginate(match: Document, q: ListQuery, withSeller = false) {
  const pipeline: Document[] = [
    { $match: match },
    { $sort: sorts[q.sort] },
    { $skip: (q.page - 1) * q.limit },
    { $limit: q.limit },
    { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
    { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
  ];

  const project: Document = {
    title: 1, description: 1, images: 1, price: 1, condition: 1, location: 1,
    status: 1, views: 1, isFeatured: 1, categoryId: 1, rejectionReason: 1,
    createdAt: 1, updatedAt: 1,
    "category._id": 1, "category.name": 1,
  };

  if (withSeller) {
    pipeline.push(
      { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } }
    );
    project["seller._id"] = 1;
    project["seller.name"] = 1;
    project["seller.email"] = 1;
  }
  pipeline.push({ $project: project });

  const [data, total] = await Promise.all([
    listings().aggregate(pipeline).toArray(),
    listings().countDocuments(match),
  ]);

  return {
    data,
    pagination: {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / q.limit)),
    },
  };
}