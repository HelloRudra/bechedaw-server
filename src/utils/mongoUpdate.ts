import type { Document, UpdateFilter } from "mongodb";

// MongoDB's types reject "$push" on collections without a declared schema.
// This states the expected type once so the update lines stay readable.
export const asUpdate = (update: Document) => update as unknown as UpdateFilter<Document>;
