import type { Nationality } from "./types";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

// Common ways guests type a country that don't match the official list names.
const ALIASES: Record<string, string> = {
  us: "USA", usa: "USA", america: "USA", "united states": "USA", american: "USA",
  uk: "GBR", britain: "GBR", "great britain": "GBR", england: "GBR", scotland: "GBR", wales: "GBR", british: "GBR",
  korea: "KOR", "south korea": "KOR", korean: "KOR",
  germany: "D", deutschland: "D", german: "D", deu: "D",
  russia: "RUS", russian: "RUS", china: "CHN", chinese: "CHN", taiwan: "TWN", japan: "JPN", japanese: "JPN",
  vietnam: "VNM", "viet nam": "VNM", holland: "NLD", netherlands: "NLD", dutch: "NLD", french: "FRA",
  australian: "AUS", canadian: "CAN", indian: "IND",
};

/** Best matches for what the guest typed (country name, demonym or passport code). */
export function searchNationality(list: Nationality[], query: string, limit = 8): Nationality[] {
  const q = norm(query);
  if (!q) return [];
  const byCode = new Map(list.map((n) => [n.maQT.toUpperCase(), n]));
  const out: Nationality[] = [];
  const add = (n?: Nationality) => {
    if (n && !out.includes(n)) out.push(n);
  };
  add(byCode.get(query.trim().toUpperCase()));
  if (ALIASES[q]) add(byCode.get(ALIASES[q]));
  for (const n of list) if (norm(n.tenQTEn) === q || norm(n.tenQT) === q) add(n);
  for (const n of list) if (norm(n.tenQTEn).startsWith(q) || norm(n.tenQT).startsWith(q)) add(n);
  if (q.length >= 3) for (const n of list) if (norm(n.tenQTEn).includes(q) || norm(n.tenQT).includes(q)) add(n);
  return out.slice(0, limit);
}
