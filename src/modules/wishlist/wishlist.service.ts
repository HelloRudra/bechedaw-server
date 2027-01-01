import type { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { asUpdate } from "../../utils/mongoUpdate.js";
import type { AuthUser } from "../../types/express.js";
import { paginate } from "../listings/listing.query.js";
import type { ListQuery } from "../listings/listing.validation.js";

const users = () => getDb().collection("users");

export async function ids(user: AuthUser) {
  const doc = await users().findOne({ _id: user._id }, { projection: { wishlist: 1 } });
  return ((doc?.wishlist ?? []) as ObjectId[]).map((id) => id.toString());
}

export async function list(user: AuthUser) {
  const saved = (await ids(user)).map((id) => toObjectId(id));
  return paginate(
    { _id: { $in: saved }, status: "approved", isDeleted: { $ne: true } },
    { page: 1, limit: 50, sort: "newest" } as ListQuery
  );
}

export async function add(user: AuthUser, listingId: string) {
  const _id = toObjectId(listingId, "listing id");
  const listing = await getDb()
    .collection("listings")
    .findOne({ _id, status: "approved", isDeleted: { $ne: true } }, { projection: { _id: 1 } });
  if (!listing) throw new ApiError(404, "Listing not found");
  await users().updateOne({ _id: user._id }, asUpdate({ $addToSet: { wishlist: _id } }));
}

export async function remove(user: AuthUser, listingId: string) {
  await users().updateOne({ _id: user._id }, asUpdate({ $pull: { wishlist: toObjectId(listingId, "listing id") } }));
}
