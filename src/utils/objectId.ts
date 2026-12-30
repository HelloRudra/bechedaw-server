import { ObjectId } from "mongodb";
import { ApiError } from "./ApiError.js";

export function toObjectId(id: string, label = "id") {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new ApiError(400, `Invalid ${label}`);
  return new ObjectId(id);
}
