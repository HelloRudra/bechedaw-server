import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./category.service.js";
import { createCategorySchema, updateCategorySchema } from "./category.validation.js";

export const getCategories = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await service.listActive() });
});

export const getAllCategories = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await service.listAll() });
});

export const getCategory = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getById(String(req.params.id)) });
});

export const createCategory = asyncHandler(async (req, res) => {
  const input = createCategorySchema.parse(req.body); // throws if invalid
  const data = await service.create(input);
  res.status(201).json({ success: true, message: "Category created", data });
});

export const updateCategory = asyncHandler(async (req, res) => {
  const input = updateCategorySchema.parse(req.body);
  const data = await service.update(String(req.params.id), input);
  res.json({ success: true, message: "Category updated", data });
});

export const deleteCategory = asyncHandler(async (req, res) => {
  await service.remove(String(req.params.id));
  res.json({ success: true, message: "Category deleted" });
});