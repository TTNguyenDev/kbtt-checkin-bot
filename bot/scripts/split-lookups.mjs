// Split the probe Worker's /?step=lookups output into one data file per lookup list.
// Usage: node scripts/split-lookups.mjs <lookups.json>
import { readFileSync, writeFileSync } from "node:fs";

const src = JSON.parse(readFileSync(process.argv[2], "utf8"));
const out = new URL("../src/data/", import.meta.url);
const meta = { source: src.fetchedFrom, fetchedAt: src.fetchedAt };
const write = (name, items, doc) => {
  writeFileSync(new URL(name, out), JSON.stringify({ ...meta, doc, items }, null, 1) + "\n");
  console.log(name, Array.isArray(items) ? items.length : Object.keys(items).length);
};
const data = (k) => {
  if (String(src[k]?.code) !== "200" || !src[k]?.data) throw new Error(`${k} failed: ${JSON.stringify(src[k])}`);
  return src[k].data;
};

write("nationalities.json", data("nationalities"), "API 6 – maQT is the value for quocTich");
write("provinces.json", data("provinces"), "API 7 – maTT is the value for maTT");
// Wards keyed by province code (maTT) -> list
const wards = Object.fromEntries(Object.entries(src.wards).map(([k, v]) => [k, v ?? []]));
write("wards.json", wards, "API 8 – keyed by province maTT; maPhuongXa is the value for maPX");
write("residence-reasons.json", data("residenceReasons"), "API 9 – id is the value for lyDoCuTru (20 = other, use lyDoChiTiet)");
write("document-types.json", data("documentTypes"), "API 10 – id is the value for loaiGiayTo");
write("residence-types.json", data("residenceTypes"), "API 11 – id is the value for noiCuTru");
