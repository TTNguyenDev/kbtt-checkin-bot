import { describe, expect, it } from "vitest";
import * as v from "../src/validate";
import { searchNationality } from "../src/nationality";
import { pretty, vnDateStr, vnDateTimeStr } from "../src/time";

// 2026-12-05 14:00 in Vietnam
const NOW = Date.parse("2026-12-05T07:00:00Z");

describe("time", () => {
  it("formats Vietnam time", () => {
    expect(vnDateStr(0, NOW)).toBe("2026-12-05");
    expect(vnDateStr(-1, NOW)).toBe("2026-12-04");
    expect(vnDateTimeStr(NOW)).toBe("2026-12-05 14:00:00");
    // 23:30 UTC on the 4th is already the 5th in Vietnam
    expect(vnDateStr(0, Date.parse("2026-12-04T23:30:00Z"))).toBe("2026-12-05");
    expect(pretty("2026-12-05 14:00:00")).toBe("05 Dec 2026 14:00");
    expect(pretty("1990-05-01", "vi")).toBe("01 thg 5, 1990");
  });
});

describe("parsing", () => {
  it("dates", () => {
    expect(v.parseDate("25/12/1990")).toEqual({ ok: true, value: "1990-12-25" });
    expect(v.parseDate("5.1.2000")).toEqual({ ok: true, value: "2000-01-05" });
    expect(v.parseDate("1990-12-25")).toEqual({ ok: true, value: "1990-12-25" });
    expect(v.parseDate("31/02/2000").ok).toBe(false);
    expect(v.parseDate("12/25").ok).toBe(false);
  });
  it("times", () => {
    expect(v.parseTime("14:30")).toEqual({ ok: true, value: "14:30:00" });
    expect(v.parseTime("9h05")).toEqual({ ok: true, value: "09:05:00" });
    expect(v.parseTime("1430")).toEqual({ ok: true, value: "14:30:00" });
    expect(v.parseTime("25:00").ok).toBe(false);
  });
  it("names and passports", () => {
    expect(v.parseName("  alex   smith ")).toEqual({ ok: true, value: "ALEX SMITH" });
    expect(v.parseName("Müller-O'Brien")).toEqual({ ok: true, value: "MÜLLER-O'BRIEN" });
    expect(v.parseName("A1").ok).toBe(false);
    expect(v.parsePassport("b 1234 5678")).toEqual({ ok: true, value: "B12345678" });
    expect(v.parsePassport("AB-123").ok).toBe(false);
    expect(v.parsePassport("ABCDEFGHIJK").ok).toBe(false);
  });
});

describe("business rules from the API doc", () => {
  it("check-in must be today or yesterday and not in the future", () => {
    expect(v.checkCheckin("2026-12-05 13:00:00", NOW).ok).toBe(true);
    expect(v.checkCheckin("2026-12-04 22:00:00", NOW).ok).toBe(true);
    expect(v.checkCheckin("2026-12-03 22:00:00", NOW).ok).toBe(false);
    expect(v.checkCheckin("2026-12-05 18:00:00", NOW).ok).toBe(false);
  });
  it("check-out after check-in and not before yesterday", () => {
    expect(v.checkCheckout("2026-12-06 12:00:00", "2026-12-05 14:00:00", NOW).ok).toBe(true);
    expect(v.checkCheckout("2026-12-05 12:00:00", "2026-12-05 14:00:00", NOW).ok).toBe(false);
  });
  it("visa must not be expired", () => {
    expect(v.checkVisa("2026-12-05 23:59:59", NOW).ok).toBe(true);
    expect(v.checkVisa("2026-12-04 23:59:59", NOW).ok).toBe(false);
  });
  it("dob must be in the past", () => {
    expect(v.checkDob("1990-01-01", NOW).ok).toBe(true);
    expect(v.checkDob("2026-12-05", NOW).ok).toBe(false);
  });
  it("validateGuest re-checks the check-in window at submit time", () => {
    const g = {
      hoTen: "ALEX", quocTich: "USA", quocTichName: "United States of America", soHoChieu: "T1", gioiTinh: "M" as const,
      ngayThangNamSinhStr: "1990-01-01", ngayDenCsltStr: "2026-12-05 10:00:00", ngayDiDuKienStr: "2026-12-06 12:00:00",
      thoiHanTamTruStr: "2027-01-01 23:59:59", soPhong: "101",
    };
    expect(v.validateGuest(g, NOW)).toEqual([]);
    // Two days later the arrival date is no longer accepted by the API
    expect(v.validateGuest(g, NOW + 2 * 86400_000).length).toBeGreaterThan(0);
  });
});

describe("nationality search", () => {
  const list = [
    { maQT: "USA", tenQT: "Hoa Kỳ", tenQTEn: "United States of America" },
    { maQT: "UMI", tenQT: "Quần đảo nhỏ thuộc Mỹ", tenQTEn: "United States Minor Outlying" },
    { maQT: "D", tenQT: "CH Liên bang Đức", tenQTEn: "Germany" },
    { maQT: "GBR", tenQT: "Vương quốc Anh và Bắc Ai len", tenQTEn: "United Kingdom of Great Britain and Northern Ireland" },
    { maQT: "KOR", tenQT: "CH Hàn Quốc", tenQTEn: "Korea (South)" },
  ];
  it("finds by code, alias and name", () => {
    expect(searchNationality(list, "usa")[0].maQT).toBe("USA");
    expect(searchNationality(list, "United States")[0].maQT).toBe("USA");
    expect(searchNationality(list, "germany")[0].maQT).toBe("D");
    expect(searchNationality(list, "D")[0].maQT).toBe("D");
    expect(searchNationality(list, "uk")[0].maQT).toBe("GBR");
    expect(searchNationality(list, "korea")[0].maQT).toBe("KOR");
    expect(searchNationality(list, "đức")[0].maQT).toBe("D");
    expect(searchNationality(list, "zzz")).toEqual([]);
  });
});
