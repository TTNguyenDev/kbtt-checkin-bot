# Guest check-in bot (KBTT)

Telegram bot that registers foreign guests with Vietnam's temporary-residence system (KBTT,
Bộ Công an) through the third-party API. Guests fill in a form in Telegram, the host approves,
and the bot submits the declaration. Runs on Cloudflare Workers, no server.

- `bot/` — the Telegram bot (Cloudflare Worker + KV, English/Vietnamese)
- `probe/` — API test Worker (demo round-trip tests, production login-only check)

## Bot

| | Dev | Prod |
|---|---|---|
| Worker | `kbtt-bot-dev` | `kbtt-bot-prod` |
| KBTT API | demo `api-kbtt.ai-vlab.com` | real `api-tbltkbtt.bocongan.gov.vn` |
| Secrets | `bot/.env.dev` | `bot/.env.prod` |

```bash
cd bot
npm install
cp .env.dev.example .env.dev      # fill in values (never commit)
npm test
npm run deploy:dev                 # tests + deploy
npm run secrets:dev                # upload .env.dev as Worker secrets
npm run setup:dev                  # point the Telegram bot at the Worker
```
Use `:prod` variants for production.

Guest flow: owner sends `/invite <room>` → guest opens the link → step-by-step form →
owner taps **Approve & submit** → API 4. Early checkout: `/checkout` → approve → API 13.
Owner commands: `/invite`, `/checkin`, `/pending`, `/active`, `/reject`, `/language`.

Lookup lists (nationalities, provinces, wards, reasons, document types, residence types) are
saved in `bot/src/data/`; refresh with the probe's `?step=lookups` route and
`node bot/scripts/split-lookups.mjs`.
