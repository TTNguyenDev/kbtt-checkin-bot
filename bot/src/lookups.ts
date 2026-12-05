// Lookup lists from the KBTT public GET APIs, saved in src/data/ (one file per list).
// Refresh: probe Worker /?step=lookups > lookups.json, then `node scripts/split-lookups.mjs lookups.json`.
// Only import what the bot uses, so large lists (wards) stay out of the Worker bundle.
import type { Nationality } from "./types";
import nationalitiesFile from "./data/nationalities.json";
import documentTypesFile from "./data/document-types.json";

export const NATIONALITIES: Nationality[] = nationalitiesFile.items;

/** API 10 ids, e.g. 4 = Hộ chiếu (passport). */
export const DOCUMENT_TYPES: { id: number; name: string }[] = documentTypesFile.items;
