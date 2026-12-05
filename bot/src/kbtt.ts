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
}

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
    return { access: d.AccessToken, refresh: d.RefreshToken, exp: Number(d.Exp) * 1000 };
  }

  private async login(): Promise<Tok> {
    const res = await fetch(this.base + "/authorization-service/oauth/token", {
      method: "POST",
      headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" },
      // Field is "grant-type" (hyphen) — verified against the demo server.
      body: new URLSearchParams({ username: this.env.KBTT_USER, password: this.env.KBTT_PASS, "grant-type": "api_cslt" }),
    });
    const json: any = await res.json().catch(() => null);
    const t = Kbtt.parseTok(json);
    if (!t) throw new Error(`KBTT login failed: ${json?.message ?? res.status}`);
    return t;
  }

  private async refresh(refreshToken: string): Promise<Tok | null> {
    const res = await fetch(
      `${this.base}/authorization-service/oauth/refresh-token?refresh_token=${encodeURIComponent(refreshToken)}`,
      { method: "POST", headers: { Authorization: BASIC_C06 } },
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

  /** The API answers HTTP 200 even for errors; success is json.code === "200". */
  private async post(path: string, body: unknown): Promise<ApiResult> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.token(attempt > 0);
      const res = await fetch(this.base + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if ((res.status === 401 || res.status === 403) && attempt === 0) continue;
      const text = await res.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {}
      const code = String(json?.code ?? res.status);
      if (code === "401" && attempt === 0) continue;
      return { ok: code === "200", code, message: String(json?.message ?? text.slice(0, 300)) };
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
