// All dates the API sees are Vietnam local time (UTC+7) strings.
const OFFSET = 7 * 3600_000;
export const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD in Vietnam, optionally shifted by whole days. */
export function vnDateStr(offsetDays = 0, now = Date.now()): string {
  const d = new Date(now + OFFSET + offsetDays * 86400_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** YYYY-MM-DD HH:mm:ss in Vietnam. */
export function vnDateTimeStr(now = Date.now()): string {
  const d = new Date(now + OFFSET);
  return `${vnDateStr(0, now)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** "YYYY-MM-DD HH:mm:ss" (Vietnam) -> epoch ms. */
export function vnToEpoch(dt: string): number {
  return Date.parse(dt.replace(" ", "T") + "+07:00");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * "YYYY-MM-DD[ HH:mm:ss]" for display, with an unambiguous month:
 * English "05 Dec 1990 14:30", Vietnamese "05 thg 12, 1990 14:30".
 */
export function pretty(dt: string | undefined, lang: "en" | "vi" = "en"): string {
  if (!dt) return "—";
  const [date, time] = dt.split(" ");
  const [y, m, d] = date.split("-");
  const day = lang === "vi" ? `${d} thg ${+m}, ${y}` : `${d} ${MONTHS[+m - 1] ?? m} ${y}`;
  return time ? `${day} ${time.slice(0, 5)}` : day;
}
