# Tahakkum architecture — API only

One Arabic dashboard for every delivery app. There is no portal login, no
browser scraping, and no CSV/Excel report import anywhere in the system.

## Integration model
- Each app (HungerStation, Jahez, Keeta, Ninja, The Chefz, ToYou) is an
  official-API integration with its own partner contract and credentials.
- Contract states per app: not started → in negotiation → contracted →
  keys received → live. Uncontracted apps make no network call.
- Entering complete live API keys promotes the app to "keys received" and
  starts sync immediately; polling then runs every 10 minutes and shortly
  after every boot.
- Mock mode exercises the full pipeline with sample orders and no network.
- Partner webhooks: `POST /api/webhooks/<platform>` with `x-api-key`
  matching `<ENV>_WEBHOOK_KEY` or the webhook secret saved with the app's
  API config. Orders upsert by platform order id and push to the POS.
- POS/cashier: new API orders push to the restaurant POS; status callbacks
  arrive at `POST /api/webhooks/pos`.

## Layout
- `src/server.js` — HTTP API + static dashboard host.
- `src/connectors/api-platforms.js` — per-app API config, auth, polling fetch.
- `src/scheduler.js` — 10-minute polling, sync jobs, weekly reports.
- `src/pos.js` — POS push + status handling.
- `src/cleanup-old-links.js` — boot purge of any legacy linking/import data.
- `src/store.js` — libsql (SQLite/Turso) persistence, in-memory API.
- `src/vault.js` — AES-256-GCM secret encryption, password hashing.
- `public/index.html` — Arabic RTL dashboard (English toggle).

## Security
- API keys/secrets are encrypted at rest and never returned by the API.
- HTTPS only in production; webhook keys compared in constant time.
