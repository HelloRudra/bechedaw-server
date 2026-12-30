import type { Request } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./listing.service.js";
import {
  listQuerySchema,
  createListingSchema,
  updateListingSchema,
  statusSchema,
  featureSchema,
} from "./listing.validation.js";

const idOf = (req: Request) => String(req.params.id);

// ----- public -----
export const searchListings = asyncHandler(async (req, res) => {
  const result = await service.searchPublic(listQuerySchema.parse(req.query));
  res.json({ success: true, ...result });
});

export const getFeatured = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 8, 20);
  res.json({ success: true, data: await service.featured(limit) });
});

export const getListing = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getPublic(idOf(req)) });
});

// ----- seller -----
export const getMyListings = asyncHandler(async (req, res) => {
  const result = await service.listMine(req.user!, listQuerySchema.parse(req.query));
  res.json({ success: true, ...result });
});

export const getMyListing = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getMine(req.user!, idOf(req)) });
});

export const createListing = asyncHandler(async (req, res) => {
  const data = await service.create(req.user!, createListingSchema.parse(req.body));
  res.status(201).json({ success: true, message: "Listing submitted for approval", data });
});

export const updateListing = asyncHandler(async (req, res) => {
  const data = await service.update(req.user!, idOf(req), updateListingSchema.parse(req.body));
  res.json({ success: true, message: "Listing updated and sent for re-approval", data });
});

export const deleteListing = asyncHandler(async (req, res) => {
  await service.remove(req.user!, idOf(req));
  res.json({ success: true, message: "Listing deleted" });
});

// ----- admin -----
export const getAdminListings = asyncHandler(async (req, res) => {
  const result = await service.listAdmin(listQuerySchema.parse(req.query));
  res.json({ success: true, ...result });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const { status, reason } = statusSchema.parse(req.body);
  const data = await service.setStatus(idOf(req), status, reason);
  res.json({ success: true, message: `Listing ${status}`, data });
});

export const updateFeatured = asyncHandler(async (req, res) => {
  const { isFeatured } = featureSchema.parse(req.body);
  const data = await service.setFeatured(idOf(req), isFeatured);
  res.json({ success: true, message: isFeatured ? "Listing featured" : "Listing unfeatured", data });
});