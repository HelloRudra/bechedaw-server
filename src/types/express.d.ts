import type { ObjectId } from "mongodb";

export type Role = "admin" | "user" | "seller";

export interface AuthUser {
  id: string;
  _id: ObjectId;
  email: string;
  role: Role;
  sellerStatus?: "pending" | "approved" | "rejected";
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}