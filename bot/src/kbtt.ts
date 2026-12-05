// Client for the KBTT third-party API (see HD_Tichhop-API-CSLT).
import type { Env, Guest, Nationality, Person } from "./types";
import type { Store } from "./store";
import { NATIONALITIES } from "./lookups";

// Client Basic headers published in the API doc.
const BASIC_TOKEN = "Basic QVBJX0NTTFQ6aTJuVnhCZEdGcjdqMTNkT3FJ"; // API 1
const BASIC_C06 = "Basic QVBJX0MwNjp4aGhtUWE2eVZJbGZDRHA="; // API 2, 3

export interface ApiResult {
  ok: boolean;
  code: string;
  message: string;
  /** true when we can't tell whether the server accepted the request (timeout, network error, unreadable reply). */
  uncertain?: boolean;
}

const TIMEOUT_MS = 15_000;
const timeout = () => AbortSignal.timeout(TIMEOUT_MS);

interface Tok {
  access: string;
  refresh?: string;
  exp: number; // epoch ms
}

const TOKEN_KEY = "kbtt:token";

export class Kbtt {
  constructor(private env: Env, private store: Store) {}

  private get base() {
    return this.env.KBTT_BASE.replace(/\/$/, "");
  }

  private async save(t: Tok) {
    await this.store.put(TOKEN_KEY, t, { ttl: 86400 });
  }

  private static parseTok(json: any): Tok | null {
    const d = json?.data;
    if (String(json?.code) !== "200" || !d?.AccessToken) return null;
    // Exp has been epoch seconds on the demo server; accept ms too, and fall back to 50 minutes if missing.
    const raw = Number(d.Exp);
    const exp = !Number.isFinite(raw) || raw <= 0 ? Date.now() + 50 * 60_000 : raw > 1e12 ? raw : raw * 1000;
    return { access: d.AccessToken, refresh: d.RefreshToken, exp };
  }

  private async login(): Promise<Tok> {
    const res = await fetch(this.base + "/authorization-service/oauth/token", {
      method: "POST",
      headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" },
      // Field is "grant-type" (hyphen) — verified against the demo server.
      body: new URLSearchParams({ username: this.env.KBTT_USER, password: this.env.KBTT_PASS, "grant-type": "api_cslt" }),
      signal: timeout(),
    });
    const json: any = await res.json().catch(() => null);
    const t = Kbtt.parseTok(json);
    if (!t) throw new Error(`KBTT login failed: ${json?.message ?? res.status}`);
    return t;
  }

  private async refresh(refreshToken: string): Promise<Tok | null> {
    const res = await fetch(
      `${this.base}/authorization-service/oauth/refresh-token?refresh_token=${encodeURIComponent(refreshToken)}`,
      { method: "POST", headers: { Authorization: BASIC_C06 }, signal: timeout() },
    );
    return Kbtt.parseTok(await res.json().catch(() => null));
  }

  /** Cached access token; refreshed when under 60 s remain. */
  async token(force = false): Promise<string> {
    const t = force ? null : await this.store.get<Tok>(TOKEN_KEY);
    if (t && t.exp - Date.now() > 60_000) return t.access;
    if (t?.refresh) {
      const n = await this.refresh(t.refresh).catch(() => null);
      if (n) {
        await this.save(n);
        return n.access;
      }
    }
    const n = await this.login();
    await this.save(n);
    return n.access;
  }

  /**
   * The API answers HTTP 200 even for errors, so success is ONLY a JSON body with code "200".
   * Anything else is a failure; if the request may have reached the server but we couldn't read
   * the answer (timeout, network error, non-JSON reply), the result is marked `uncertain`.
   */
  private async post(path: string, body: unknown): Promise<ApiResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      // Login failures happen before anything is sent, so they are definite failures.
      const token = await this.token(attempt > 0);
      let res: Response;
      let text: string;
      try {
        res = await fetch(this.base + path, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: timeout(),
        });
        if ((res.status === 401 || res.status === 403) && attempt === 0) continue;
        text = await res.text();
      } catch (e: any) {
        const what = e?.name === "TimeoutError" ? `no answer within ${TIMEOUT_MS / 1000}s` : String(e?.message ?? e);
        return { ok: false, code: "network", message: what, uncertain: true };
      }
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {}
      if (!json || typeof json !== "object" || json.code == null) {
        console.log(`KBTT ${path}: unreadable reply HTTP ${res.status}: ${text.slice(0, 500)}`);
        return { ok: false, code: `http-${res.status}`, message: `Unreadable reply (HTTP ${res.status}): ${text.slice(0, 200)}`, uncertain: true };
      }
      const code = String(json.code);
      if (code === "401" && attempt === 0) continue;
      // Keep the full reply in the logs: per-record errors may hide inside a 200 reply.
      console.log(`KBTT ${path}: ${text.slice(0, 1000)}`);
      return { ok: code === "200", code, message: String(json.message ?? "") };
    }
    return { ok: false, code: "401", message: "Unauthorized" };
  }

  /** API 4 – temporary-residence declaration for a foreigner. */
  submitForeigner(g: Guest): Promise<ApiResult> {
    return this.post("/client-service/kbtt/kbtt-3th", [
      {
        hoTen: g.hoTen,
        quocTich: g.quocTich,
        soHoChieu: g.soHoChieu,
        gioiTinh: g.gioiTinh,
        loaiNgayThangNamSinh: "D",
        ngayThangNamSinhStr: g.ngayThangNamSinhStr,
        ngayDenCsltStr: g.ngayDenCsltStr,
        ngayDiDuKienStr: g.ngayDiDuKienStr,
        soPhong: g.soPhong,
        thoiHanTamTruStr: g.thoiHanTamTruStr,
      },
    ]);
  }

  /** API 13 – early checkout ("TS") for one or more foreigners. */
  earlyCheckout(people: Pick<Person, "soHoChieu" | "quocTich">[]): Promise<ApiResult> {
    return this.post(
      "/client-service/kbtt/kbtt-3th/doi-ngay-tra-phong",
      people.map((p) => ({ loai: "TS", soHc: p.soHoChieu, quocTich: p.quocTich })),
    );
  }

  /** API 6 – nationality list, from the saved data file (src/data/nationalities.json). */
  async nationalities(): Promise<Nationality[]> {
    return NATIONALITIES;
  }
}
