import { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import type { Role } from "../types/express.js";

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(`${process.env.BETTER_AUTH_URL}/api/auth/jwks`)
    );
  }
  return jwks;
}

// Step 1: who are you? (checks the token, loads the user from the database)
export async function verifyJWT(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Missing authentication token" });
    }

    const baseUrl = process.env.BETTER_AUTH_URL as string;
    const { payload } = await jwtVerify(header.slice(7), getJwks(), {
      issuer: baseUrl,
      audience: baseUrl,
    });

const userId = String(payload.sub ?? payload.id ?? "");
if (!/^[a-f\d]{24}$/i.test(userId)) {
  return res.status(401).json({ success: false, message: "Invalid token subject" });
}

const user = await getDb()
  .collection("users")
  .findOne({ _id: new ObjectId(userId) });

    if (!user) {
      return res.status(401).json({ success: false, message: "User not found" });
    }
    if (user.isBanned) {
      return res.status(403).json({ success: false, message: "Your account has been banned" });
    }

    req.user = {
      id: user._id.toString(),
      _id: user._id,
      email: user.email,
      role: (user.role ?? "user") as Role,
      sellerStatus: user.sellerStatus,
    };
    next();
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired token" });
  }
}

// Step 2: are you allowed? (checks the role)
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Not authenticated" });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have access to this resource" });
    }
    next();
  };

// Seller APIs: must be a seller AND approved by the admin
export function requireApprovedSeller(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: "Not authenticated" });
  }
  if (req.user.role !== "seller") {
    return res.status(403).json({ success: false, message: "Seller account required" });
  }
  if (req.user.sellerStatus !== "approved") {
    return res.status(403).json({ success: false, message: "Your seller account is not approved yet" });
  }
  next();
}