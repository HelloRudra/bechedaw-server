import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.validation.js";

const categories = () => getDb().collection("categories");

// "Phones" and "phones" count as the same name
const caseInsensitive = { collation: { locale: "en", strength: 2 } };

export async function listActive() {
  return categories().find({ isActive: true }).sort({ name: 1 }).toArray();
}

export async function listAll() {
  return categories().find().sort({ name: 1 }).toArray();
}

export async function getById(id: string) {
  const category = await categories().findOne({ _id: toObjectId(id, "category id") });
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

export async function create(input: CreateCategoryInput) {
  const exists = await categories().findOne({ name: input.name }, caseInsensitive);
  if (exists) throw new ApiError(409, "A category with this name already exists");

  const doc = {
    name: input.name as string,
    description: input.description ?? "",
    image: input.image ?? "",
    isActive: input.isActive ?? true,
    createdAt: new Date(),
  };
  const result = await categories().insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

export async function update(id: string, input: UpdateCategoryInput) {
  const _id = toObjectId(id, "category id");
  if (Object.keys(input).length === 0) throw new ApiError(400, "Nothing to update");

  if (input.name) {
    const duplicate = await categories().findOne(
      { name: input.name, _id: { $ne: _id } },
      caseInsensitive
    );
    if (duplicate) throw new ApiError(409, "A category with this name already exists");
  }

  const updated = await categories().findOneAndUpdate(
    { _id },
    { $set: { ...input, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(404, "Category not found");
  return updated;
}

export async function remove(id: string) {
  const _id = toObjectId(id, "category id");

  // Business rule from your spec: no deleting categories that have listings
  const inUse = await getDb().collection("listings").countDocuments({ categoryId: _id });
  if (inUse > 0) {
    throw new ApiError(409, `Cannot delete: ${inUse} listing(s) use this category`);
  }

  const result = await categories().deleteOne({ _id });
  if (result.deletedCount === 0) throw new ApiError(404, "Category not found");
}