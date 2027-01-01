import { Router } from "express";
import { getDb } from "../../config/db.js";
import { verifyJWT } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { toObjectId } from "../../utils/objectId.js";

const router = Router();
router.use(verifyJWT);

const col = () => getDb().collection("notifications");

router.get("/", asyncHandler(async (req, res) => {
  const userId = req.user!._id;
  const [items, unread] = await Promise.all([
    col().find({ userId }).sort({ createdAt: -1 }).limit(15).toArray(),
    col().countDocuments({ userId, isRead: false }),
  ]);
  res.json({ success: true, data: { items, unread } });
}));

router.patch("/read-all", asyncHandler(async (req, res) => {
  await col().updateMany({ userId: req.user!._id, isRead: false }, { $set: { isRead: true } });
  res.json({ success: true });
}));

// The userId filter means nobody can touch someone else's notification
router.patch("/:id/read", asyncHandler(async (req, res) => {
  await col().updateOne(
    { _id: toObjectId(String(req.params.id), "notification id"), userId: req.user!._id },
    { $set: { isRead: true } }
  );
  res.json({ success: true });
}));

export default router;
