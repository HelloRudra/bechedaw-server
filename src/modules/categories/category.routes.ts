import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import {
  getCategories,
  getAllCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory,
} from "./category.controller.js";

const router = Router();
const adminOnly = [verifyJWT, requireRole("admin")];

router.get("/", getCategories); // public
router.get("/admin/all", ...adminOnly, getAllCategories); // before "/:id" on purpose
router.get("/:id", getCategory); // public
router.post("/", ...adminOnly, createCategory);
router.patch("/:id", ...adminOnly, updateCategory);
router.delete("/:id", ...adminOnly, deleteCategory);

export default router;