import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { ApiError } from "../../utils/ApiError.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./ai.service.js";

const router = Router();

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().trim().min(1, "Message is empty").max(500, "Message is too long (max 500 characters)"),
      })
    )
    .min(1)
    .max(20),
});

// Basic protection for your API key: 12 messages per minute per visitor
const hits = new Map<string, { count: number; resetAt: number }>();
function limiter(req: Request, _res: Response, next: NextFunction) {
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "unknown").split(",")[0].trim();
  const now = Date.now();
  if (hits.size > 5000) hits.clear();

  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  if (entry.count >= 12) return next(new ApiError(429, "Too many messages. Please wait a minute and try again."));
  entry.count += 1;
  next();
}

router.post(
  "/chat",
  limiter,
  asyncHandler(async (req, res) => {
    const { messages } = chatSchema.parse(req.body);
    res.json({ success: true, data: await service.chat(messages) });
  })
);

export default router;
