import { describe, expect, it } from "vitest";
import nationalities from "../src/data/nationalities.json";
import provinces from "../src/data/provinces.json";
import wards from "../src/data/wards.json";
import reasons from "../src/data/residence-reasons.json";
import docTypes from "../src/data/document-types.json";
import residenceTypes from "../src/data/residence-types.json";
import { searchNationality } from "../src/nationality";
import { NATIONALITIES } from "../src/lookups";

describe("saved lookup data (from the KBTT GET APIs)", () => {
  it("has every list with the documented fields", () => {
    expect(nationalities.items.length).toBeGreaterThan(200);
    expect(nationalities.items[0]).toHaveProperty("maQT");
    expect(provinces.items).toHaveLength(34);
    expect(provinces.items[0]).toHaveProperty("maTT");
    for (const p of provinces.items) expect((wards.items as Record<string, unknown[]>)[p.maTT]?.length).toBeGreaterThan(0);
    expect(reasons.items.find((r) => r.id === 20)?.name).toBe("Mục đích khác");
    expect(docTypes.items.find((d) => d.id === 4)?.name).toBe("Hộ chiếu");
    expect(residenceTypes.items.map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("finds common guest nationalities in the real list", () => {
    const code = (q: string) => searchNationality(NATIONALITIES, q)[0]?.maQT;
    expect(code("usa")).toBe("USA");
    expect(code("United States")).toBe("USA");
    expect(code("germany")).toBe("D");
    expect(code("uk")).toBe("GBR");
    expect(code("south korea")).toBe("KOR");
    expect(code("japan")).toBe("JPN");
    expect(code("australia")).toBe("AUS");
    expect(code("france")).toBe("FRA");
    expect(code("russia")).toBe("RUS");
    expect(code("china")).toBe("CHN");
    expect(code("india")).toBe("IND");
    expect(code("Hàn Quốc")).toBe("KOR");
  });
});
