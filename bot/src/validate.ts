// Input parsing + the business rules from the KBTT API doc.
import type { Guest } from "./types";
import type { Key } from "./i18n";
import { pad, vnDateStr, vnToEpoch } from "./time";

/** Errors are i18n keys so they can be shown in the guest's language. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: Key };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const err = <T>(error: Key): Result<T> => ({ ok: false, error });

/** DD/MM/YYYY (also - or . separators) or YYYY-MM-DD -> YYYY-MM-DD. */
export function parseDate(input: string): Result<string> {
  const s = input.trim();
  let y: number, m: number, d: number;
  let mt = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (mt) [d, m, y] = [+mt[1], +mt[2], +mt[3]];
  else if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+mt[1], +mt[2], +mt[3]];
  else return err("err.dateFormat");
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return err("err.dateInvalid");
  }
  return ok(`${y}-${pad(m)}-${pad(d)}`);
}

/** HH:mm (also 14h30, 1430, 14.30) -> HH:mm:00. */
export function parseTime(input: string): Result<string> {
  const mt = input.trim().toLowerCase().match(/^(\d{1,2})[:h.]?(\d{2})$/);
  if (!mt || +mt[1] > 23 || +mt[2] > 59) return err("err.timeFormat");
  return ok(`${pad(+mt[1])}:${mt[2]}:00`);
}

export function parseName(input: string): Result<string> {
  const s = input.trim().replace(/\s+/g, " ").toUpperCase();
  if (s.length < 2 || s.length > 100) return err("err.nameLength");
  if (!/^\p{L}[\p{L}' .\-]*$/u.test(s)) return err("err.nameChars");
  return ok(s);
}

export function parsePassport(input: string): Result<string> {
  const s = input.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{1,10}$/.test(s)) return err("err.passport");
  return ok(s);
}

export function parseRoom(input: string): Result<string> {
  const s = input.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9 \-/.]{0,19}$/.test(s)) return err("err.room");
  return ok(s);
}

export function parseSex(input: string): Result<"M" | "F"> {
  const s = input.trim().toLowerCase();
  if (["m", "male", "man", "nam"].includes(s)) return ok("M");
  if (["f", "female", "woman", "nữ", "nu"].includes(s)) return ok("F");
  return err("err.sex");
}

export function checkDob(date: string, now = Date.now()): Result<string> {
  if (date >= vnDateStr(0, now)) return err("err.dobFuture");
  if (date < "1900-01-01") return err("err.dobOld");
  return ok(date);
}

/** API: check-in must be today or yesterday (Vietnam time), and not in the future. */
export function checkCheckin(dt: string, now = Date.now()): Result<string> {
  const day = dt.slice(0, 10);
  if (day !== vnDateStr(0, now) && day !== vnDateStr(-1, now)) {
    return err("err.checkinWindow");
  }
  if (vnToEpoch(dt) > now + 10 * 60_000) return err("err.checkinFuture");
  return ok(dt);
}

/** API: departure >= arrival and >= yesterday. */
export function checkCheckout(out: string, checkin: string, now = Date.now()): Result<string> {
  if (out < checkin) return err("err.checkoutBeforeIn");
  if (out.slice(0, 10) < vnDateStr(-1, now)) return err("err.checkoutPast");
  return ok(out);
}

/** API: permitted stay (visa) must be today or later. */
export function checkVisa(dt: string, now = Date.now()): Result<string> {
  if (dt.slice(0, 10) < vnDateStr(0, now)) return err("err.visaExpired");
  return ok(dt);
}

/** Full re-check right before submitting (time may have passed since the guest filled it in). */
export function validateGuest(g: Partial<Guest>, now = Date.now()): Key[] {
  const errors: Key[] = [];
  const need: (keyof Guest)[] = [
    "hoTen", "quocTich", "soHoChieu", "gioiTinh", "ngayThangNamSinhStr",
    "ngayDenCsltStr", "ngayDiDuKienStr", "thoiHanTamTruStr", "soPhong",
  ];
  if (need.some((k) => !g[k])) return ["err.missing"];
  const checks = [
    checkDob(g.ngayThangNamSinhStr!, now),
    checkCheckin(g.ngayDenCsltStr!, now),
    checkCheckout(g.ngayDiDuKienStr!, g.ngayDenCsltStr!, now),
    checkVisa(g.thoiHanTamTruStr!, now),
  ];
  for (const c of checks) if (!c.ok) errors.push(c.error);
  return errors;
}
