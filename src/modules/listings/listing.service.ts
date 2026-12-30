import { Document, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import type { AuthUser } from "../../types/express.js";
import { applyFilters, paginate, listings, notDeleted } from "./listing.query.js";
import type { ListQuery, CreateListingInput, UpdateListingInput } from "./listing.validation.js";

const ACTIVE_ORDER_STATUSES = ["pending", "confirmed", "shipped"];

// ---------- helpers ----------
async function validCategory(categoryId: string) {
  const category = await getDb()
    .collection("categories")
    .findOne({ _id: toObjectId(categoryId, "category id"), isActive: true });
  if (!category) throw new ApiError(400, "Selected category does not exist");
  return category._id;
}

async function assertNoActiveOrders(listingId: ObjectId) {
  const count = await getDb()
    .collection("orders")
    .countDocuments({ listingId, status: { $in: ACTIVE_ORDER_STATUSES } });
  if (count > 0) throw new ApiError(409, "This listing has an order in progress and cannot be changed");
}

// ---------- public ----------
export function searchPublic(q: ListQuery) {
  const match = applyFilters({ status: "approved", ...notDeleted }, q);
  return paginate(match, q);
}

export async function featured(limit: number) {
  const q = { page: 1, limit, sort: "newest" } as ListQuery;
  const result = await paginate({ status: "approved", isFeatured: true, ...notDeleted }, q);
  return result.data;
}

export async function getPublic(id: string) {
  const _id = toObjectId(id, "listing id");

  // Count the view only if the listing is public
  const counted = await listings().updateOne(
    { _id, status: "approved", ...notDeleted },
    { $inc: { views: 1 } }
  );
  if (counted.matchedCount === 0) throw new ApiError(404, "Listing not found");

  const [doc] = await listings()
    .aggregate([
      { $match: { _id } },
      { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
      { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
      { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
      { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          title: 1, description: 1, images: 1, price: 1, condition: 1, location: 1,
          views: 1, isFeatured: 1, createdAt: 1, sellerId: 1, categoryId: 1,
          "category._id": 1, "category.name": 1,
          // only safe, public seller details: never email or phone
          "seller._id": 1, "seller.name": 1, "seller.image": 1,
          "seller.businessName": 1, "seller.createdAt": 1,
        },
      },
    ])
    .toArray();
  return doc;
}

// ---------- seller ----------
export function listMine(user: AuthUser, q: ListQuery) {
  const match = applyFilters({ sellerId: user._id, ...notDeleted }, q);
  if (q.status) match.status = q.status;
  return paginate(match, q);
}

export async function getMine(user: AuthUser, id: string) {
  // 404 (not 403) for other people's listings: we do not reveal that they exist
  const listing = await listings().findOne({ _id: toObjectId(id, "listing id"), sellerId: user._id, ...notDeleted });
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
}

export async function create(user: AuthUser, input: CreateListingInput) {
  const categoryId = await validCategory(input.categoryId);
  const now = new Date();
  const doc = {
    title: input.title,
    description: input.description,
    images: input.images,
    price: input.price,
    categoryId,
    condition: input.condition,
    location: input.location,
    sellerId: user._id, // taken from the verified token, never from the request body
    status: "pending", // waits for admin approval
    isFeatured: false,
    views: 0,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
  };
  const result = await listings().insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function update(user: AuthUser, id: string, input: UpdateListingInput) {
  const _id = toObjectId(id, "listing id");
  if (Object.keys(input).length === 0) throw new ApiError(400, "Nothing to update");

  const listing = await listings().findOne({ _id, ...notDeleted });
  if (!listing) throw new ApiError(404, "Listing not found");
  if (!listing.sellerId.equals(user._id)) throw new ApiError(403, "You can only edit your own listings");
  if (listing.status === "sold") throw new ApiError(409, "A sold listing cannot be edited");
  await assertNoActiveOrders(_id);

  const { categoryId, ...rest } = input;
  const set: Document = { ...rest, status: "pending", updatedAt: new Date() }; // re-approval needed
  if (categoryId) set.categoryId = await validCategory(categoryId);

  return listings().findOneAndUpdate(
    { _id },
    { $set: set, $unset: { rejectionReason: "" } },
    { returnDocument: "after" }
  );
}

// Soft delete: the document stays so past orders keep their history
export async function remove(user: AuthUser, id: string) {
  const _id = toObjectId(id, "listing id");
  const listing = await listings().findOne({ _id, ...notDeleted });
  if (!listing) throw new ApiError(404, "Listing not found");

  const isAdmin = user.role === "admin";
  if (!isAdmin) {
    if (!listing.sellerId.equals(user._id)) throw new ApiError(403, "You can only delete your own listings");
    await assertNoActiveOrders(_id);
  }

  await listings().updateOne(
    { _id },
    { $set: { isDeleted: true, isFeatured: false, deletedAt: new Date(), updatedAt: new Date() } }
  );
}

// ---------- admin ----------
export function listAdmin(q: ListQuery) {
  const match = applyFilters({ ...notDeleted }, q);
  if (q.status) match.status = q.status;
  return paginate(match, q, true);
}

export async function setStatus(id: string, status: "approved" | "rejected", reason?: string) {
  const _id = toObjectId(id, "listing id");
  const now = new Date();

  const update: Document =
    status === "rejected"
      ? { $set: { status, rejectionReason: reason ?? "", isFeatured: false, updatedAt: now } }
      : { $set: { status, updatedAt: now }, $unset: { rejectionReason: "" } };

  const updated = await listings().findOneAndUpdate(
    { _id, status: { $ne: "sold" }, ...notDeleted },
    update,
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(404, "Listing not found or already sold");
  return updated;
}

export async function setFeatured(id: string, isFeatured: boolean) {
  const _id = toObjectId(id, "listing id");
  const updated = await listings().findOneAndUpdate(
    { _id, status: "approved", ...notDeleted },
    { $set: { isFeatured, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "Only approved listings can be featured");
  return updated;
}