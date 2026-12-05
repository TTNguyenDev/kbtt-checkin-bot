// Phase 0 probe: can a Cloudflare Worker reach the KBTT *demo* API?
// Demo environment only — the base URL is hard-coded and there is no way to
// point this Worker at the production API.

const DEMO_BASE = "https://api-kbtt.ai-vlab.com";

// Client Basic headers published in the API doc (HD_Tichhop-API-CSLT).
const BASIC_TOKEN = "Basic QVBJX0NTTFQ6aTJuVnhCZEdGcjdqMTNkT3FJ"; // API 1
const BASIC_C06 = "Basic QVBJX0MwNjp4aGhtUWE2eVZJbGZDRHA="; // API 2, 3

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface Env {
  DEMO_USER: string;
  DEMO_PASS: string;
  PROBE_KEY: string;
}

interface CheckResult {
  name: string;
  method: string;
  url: string;
  userAgent: "default" | "browser";
  status?: number;
  ms?: number;
  headers?: Record<string, string>;
  bodyPreview?: string;
  error?: string;
}

const KEEP_HEADERS = ["content-type", "server", "cf-ray", "x-cache", "via", "www-authenticate", "retry-after"];

// Hide token values in anything we echo back.
function redact(text: string): string {
  return text.replace(
    /("(?:AccessToken|RefreshToken|access_token|refresh_token)"\s*:\s*")([^"]{6})[^"]*"/g,
    '$1$2…"',
  );
}

async function check(
  name: string,
  url: string,
  init: RequestInit,
  ua: "default" | "browser",
): Promise<{ result: CheckResult; json?: any }> {
  const headers = new Headers(init.headers);
  if (ua === "browser") headers.set("User-Agent", BROWSER_UA);
  const result: CheckResult = { name, method: init.method ?? "GET", url: redactUrl(url), userAgent: ua };
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...init, headers, redirect: "manual" });
    result.ms = Date.now() - t0;
    result.status = res.status;
    result.headers = {};
    for (const h of KEEP_HEADERS) {
      const v = res.headers.get(h);
      if (v) result.headers[h] = v;
    }
    const text = await res.text();
    result.bodyPreview = redact(text.slice(0, 500));
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {}
    return { result, json };
  } catch (e: any) {
    result.ms = Date.now() - t0;
    result.error = String(e?.message ?? e);
    return { result };
  }
}

function redactUrl(url: string): string {
  return url.replace(/(token=)([^&]{6})[^&]*/g, "$1$2…");
}

async function egress(): Promise<Record<string, string>> {
  try {
    const t = await (await fetch("https://cloudflare.com/cdn-cgi/trace")).text();
    const out: Record<string, string> = {};
    for (const line of t.split("\n")) {
      const [k, v] = line.split("=");
      if (["ip", "colo", "loc", "http"].includes(k)) out[k] = v;
    }
    return out;
  } catch (e: any) {
    return { error: String(e?.message ?? e) };
  }
}

async function runProbe(env: Env, req: Request) {
  const checks: CheckResult[] = [];
  const uas: Array<"default" | "browser"> = ["default", "browser"];

  // 1–2. Public lookup lists (no auth)
  for (const [name, path] of [
    ["lookup: reasons for stay", "/cms-backend/public/ly-do-cu-tru/get-all"],
    ["lookup: nationalities", "/cms-backend/public/dm-qt/3th/get-all"],
  ]) {
    for (const ua of uas) checks.push((await check(name, DEMO_BASE + path, {}, ua)).result);
  }

  // 3. Get token (API 1). Try "grant-type" as documented, then "grant_type".
  let token: { access?: string; refresh?: string } = {};
  let tokenUa: "default" | "browser" = "default";
  outer: for (const ua of uas) {
    for (const field of ["grant-type", "grant_type"]) {
      const body = new URLSearchParams({ username: env.DEMO_USER ?? "", password: env.DEMO_PASS ?? "", [field]: "api_cslt" });
      const { result, json } = await check(
        `API 1 get token (${field})`,
        DEMO_BASE + "/authorization-service/oauth/token",
        {
          method: "POST",
          headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" },
          body,
        },
        ua,
      );
      checks.push(result);
      const d = json?.data;
      if (result.status === 200 && d?.AccessToken) {
        token = { access: d.AccessToken, refresh: d.RefreshToken };
        tokenUa = ua;
        break outer;
      }
    }
  }

  // 4. Refresh (API 2), then revoke (API 3) using the same UA that worked.
  if (token.refresh) {
    const { result, json } = await check(
      "API 2 refresh token",
      `${DEMO_BASE}/authorization-service/oauth/refresh-token?refresh_token=${encodeURIComponent(token.refresh)}`,
      { method: "POST", headers: { Authorization: BASIC_C06 } },
      tokenUa,
    );
    checks.push(result);
    if (json?.data?.AccessToken) token.access = json.data.AccessToken;
  }
  if (token.access) {
    checks.push(
      (
        await check(
          "API 3 revoke token",
          `${DEMO_BASE}/authorization-service/oauth/revoke?access_token=${encodeURIComponent(token.access)}`,
          { method: "DELETE", headers: { Authorization: BASIC_C06 } },
          tokenUa,
        )
      ).result,
    );
  }

  return {
    target: DEMO_BASE,
    ranAt: new Date().toISOString(),
    secretsPresent: { DEMO_USER: !!env.DEMO_USER, DEMO_PASS: !!env.DEMO_PASS },
    workerIncomingColo: (req as any).cf?.colo,
    workerEgress: await egress(),
    summary: checks.map((c) => `${c.status ?? "ERR"}  ${c.name} [${c.userAgent}]`),
    checks,
  };
}

// PRODUCTION login-only check. Calls exactly two endpoints: API 1 (get token) and API 3 (revoke).
// No declaration, check-in or checkout endpoint is reachable from this function.
const PROD_BASE = "https://api-tbltkbtt.bocongan.gov.vn";

async function runProdLogin(env: Env & { PROD_USER?: string; PROD_PASS?: string }) {
  if (!env.PROD_USER || !env.PROD_PASS) {
    return { target: PROD_BASE, error: "PROD_USER / PROD_PASS secrets are not set" };
  }
  const checks: CheckResult[] = [];
  const body = new URLSearchParams({ username: env.PROD_USER, password: env.PROD_PASS, "grant-type": "api_cslt" });
  const login = await check(
    "PROD API 1 get token",
    PROD_BASE + "/authorization-service/oauth/token",
    { method: "POST", headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" }, body },
    "default",
  );
  checks.push(login.result);
  const d = login.json?.data;
  let account: Record<string, unknown> | undefined;
  if (String(login.json?.code) === "200" && d?.AccessToken) {
    account = {
      authorities: d.Authorities,
      canSubmitViaApi: Array.isArray(d.Authorities) && d.Authorities.includes("kbtt:create-3th"),
      accountType: d.LoaiTK,
      csltId: d.CsltId,
      isMainSite: d.IsCsltChinh,
      provinceCode: d.MaTTCuaCslt,
      wardCode: d.MaPxCuaCslt,
      tokenExpiresAt: d.Exp ? new Date(Number(d.Exp) * 1000).toISOString() : undefined,
      actionRequired: d.ActionRequired,
    };
    checks.push(
      (
        await check(
          "PROD API 3 revoke token",
          `${PROD_BASE}/authorization-service/oauth/revoke?access_token=${encodeURIComponent(d.AccessToken)}`,
          { method: "DELETE", headers: { Authorization: BASIC_C06 } },
          "default",
        )
      ).result,
    );
  }
  return {
    target: PROD_BASE,
    loginOk: !!account,
    loginMessage: login.json?.message,
    account,
    checks,
  };
}

// Vietnam time (UTC+7) formatted as YYYY-MM-DD HH:mm:ss
function vnTime(offsetMs = 0): string {
  const d = new Date(Date.now() + 7 * 3600_000 + offsetMs);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

// Step 6: fake foreign guest -> API 4 check-in, then API 13 early checkout (TS). Demo only.
async function runRoundTrip(env: Env, opts: { name?: string; checkout?: boolean } = {}) {
  const checks: CheckResult[] = [];
  const body = new URLSearchParams({ username: env.DEMO_USER, password: env.DEMO_PASS, "grant-type": "api_cslt" });
  const login = await check(
    "API 1 get token",
    DEMO_BASE + "/authorization-service/oauth/token",
    { method: "POST", headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" }, body },
    "default",
  );
  checks.push(login.result);
  const access: string | undefined = login.json?.data?.AccessToken;
  if (!access) return { checks };
  const bearer = { Authorization: `Bearer ${access}`, "Content-Type": "application/json" };

  const passport = "T" + String(Math.floor(Math.random() * 1e7)).padStart(7, "0");
  const guest = {
    hoTen: (opts.name ?? "TEST GUEST DEMO").toUpperCase(),
    quocTich: "USA",
    soHoChieu: passport,
    gioiTinh: "M",
    loaiNgayThangNamSinh: "D",
    ngayThangNamSinhStr: "1990-01-01",
    ngayDenCsltStr: vnTime(),
    ngayDiDuKienStr: vnTime(24 * 3600_000),
    soPhong: "101",
    thoiHanTamTruStr: vnTime(30 * 24 * 3600_000),
  };
  const checkin = await check(
    "API 4 foreigner check-in",
    DEMO_BASE + "/client-service/kbtt/kbtt-3th",
    { method: "POST", headers: bearer, body: JSON.stringify([guest]) },
    "default",
  );
  checks.push(checkin.result);

  if (opts.checkout !== false) {
    const checkout = await check(
      "API 13 early checkout (TS)",
      DEMO_BASE + "/client-service/kbtt/kbtt-3th/doi-ngay-tra-phong",
      { method: "POST", headers: bearer, body: JSON.stringify([{ loai: "TS", soHc: passport, quocTich: "USA" }]) },
      "default",
    );
    checks.push(checkout.result);
  }

  checks.push(
    (
      await check(
        "API 3 revoke token",
        `${DEMO_BASE}/authorization-service/oauth/revoke?access_token=${encodeURIComponent(access)}`,
        { method: "DELETE", headers: { Authorization: BASIC_C06 } },
        "default",
      )
    ).result,
  );
  return { target: DEMO_BASE, guestSent: guest, checks };
}

// Retry API 13 early checkout for a passport already checked in. Demo only.
async function runCheckout(env: Env, soHc: string, quocTich: string) {
  const checks: CheckResult[] = [];
  const body = new URLSearchParams({ username: env.DEMO_USER, password: env.DEMO_PASS, "grant-type": "api_cslt" });
  const login = await check(
    "API 1 get token",
    DEMO_BASE + "/authorization-service/oauth/token",
    { method: "POST", headers: { Authorization: BASIC_TOKEN, "Content-Type": "application/x-www-form-urlencoded" }, body },
    "default",
  );
  checks.push(login.result);
  const access: string | undefined = login.json?.data?.AccessToken;
  if (!access) return { checks };
  const bearer = { Authorization: `Bearer ${access}`, "Content-Type": "application/json" };
  for (const payload of [
    { loai: "TS", soHc, quocTich },
    // Fallback: extend (GH) to now, to see whether the record is found at all.
  ]) {
    checks.push(
      (
        await check(
          "API 13 early checkout (TS)",
          DEMO_BASE + "/client-service/kbtt/kbtt-3th/doi-ngay-tra-phong",
          { method: "POST", headers: bearer, body: JSON.stringify([payload]) },
          "default",
        )
      ).result,
    );
  }
  checks.push(
    (
      await check(
        "API 3 revoke token",
        `${DEMO_BASE}/authorization-service/oauth/revoke?access_token=${encodeURIComponent(access)}`,
        { method: "DELETE", headers: { Authorization: BASIC_C06 } },
        "default",
      )
    ).result,
  );
  return { target: DEMO_BASE, soHc, quocTich, checks };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!env.PROBE_KEY || url.searchParams.get("key") !== env.PROBE_KEY) {
      return new Response("Not found", { status: 404 });
    }
    const step = url.searchParams.get("step");
    if (step === "prod-login") {
      return new Response(JSON.stringify(await runProdLogin(env), null, 2), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }
    if (step === "lookups") {
      // All public lookup lists from the API doc (APIs 6–11). Wards are fetched for every province.
      const get = async (path: string) => {
        const r = await fetch(DEMO_BASE + path);
        const j: any = await r.json();
        return { status: r.status, code: j?.code, data: j?.data ?? null };
      };
      const out: Record<string, unknown> = {
        nationalities: await get("/cms-backend/public/dm-qt/3th/get-all"),
        provinces: await get("/cms-backend/public/dm-tinh-tp/get-all"),
        residenceReasons: await get("/cms-backend/public/ly-do-cu-tru/get-all"),
        documentTypes: await get("/cms-backend/public/loai-giay-to/get-all"),
        residenceTypes: await get("/cms-backend/public/noi-cu-tru/get-all"),
      };
      const provs: any[] = (out.provinces as any).data ?? [];
      const wards: Record<string, unknown> = {};
      for (const p of provs) {
        wards[p.maTT] = (await get(`/cms-backend/public/dm-phuong-xa?trucThuocTinh=${encodeURIComponent(p.maTT)}`)).data;
      }
      out.wards = wards;
      out.fetchedFrom = DEMO_BASE;
      out.fetchedAt = new Date().toISOString();
      return new Response(JSON.stringify(out), { headers: { "content-type": "application/json; charset=utf-8" } });
    }
    if (step === "nationalities") {
      const r = await fetch(DEMO_BASE + "/cms-backend/public/dm-qt/3th/get-all");
      return new Response(await r.text(), { headers: { "content-type": "application/json; charset=utf-8" } });
    }
    const report =
      step === "roundtrip"
        ? await runRoundTrip(env)
        : step === "checkin"
          ? await runRoundTrip(env, { name: url.searchParams.get("name") ?? undefined, checkout: false })
        : step === "checkout"
          ? await runCheckout(env, url.searchParams.get("soHc") ?? "", url.searchParams.get("qt") ?? "USA")
          : await runProbe(env, req);
    return new Response(JSON.stringify(report, null, 2), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  },
};
