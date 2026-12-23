# Tahakkum Architecture — API-Based Integration

Tahakkum is a unified Arabic and English dashboard for delivery-platform operations. It does not use platform-portal sign-in, browser scraping, or CSV/Excel report imports.

## Integration Model

- Each platform (HungerStation, Jahez, Keeta, Ninja, The Chefz, and ToYou) is integrated through its official API under a separate partner contract and credentials.
- Contract states are: not started, contracting in progress, contracted, credentials received, and live. Platforms without a completed contract do not receive network calls.
- Entering complete live API credentials marks the platform as “credentials received” and starts synchronization immediately; polling then runs every 10 minutes and shortly after startup.
- Simulation mode (Mock) exercises the complete workflow with sample orders and no network calls.
- Partner webhooks are received at `POST /api/webhooks/<platform>` and authenticated with `x-api-key`, matched against `<ENV>_WEBHOOK_KEY` or the webhook secret saved with the platform configuration. Orders are upserted by platform order ID and forwarded to the point-of-sale system.
- New API orders are sent to the restaurant point-of-sale system; status callbacks are received at `POST /api/webhooks/pos`.
- Live integration requires each platform’s contract, credentials, confirmed API paths, and test environment. Simulation data is never presented as live platform data.

## Layout

- `src/server.js` — HTTP API and static dashboard host.
- `src/connectors/api-platforms.js` — per-platform API configuration, authentication, and polling.
- `src/scheduler.js` — 10-minute polling, synchronization jobs, and weekly reports.
- `src/pos.js` — point-of-sale order forwarding and status handling.
- `src/cleanup-old-links.js` — startup removal of legacy linking and import data.
- `src/store.js` — libsql (SQLite/Turso) persistence with an in-memory API.
- `src/vault.js` — AES-256-GCM secret encryption and password hashing.
- `public/index.html` — responsive Arabic RTL and English LTR dashboard with a persisted language preference.

## Security

- API keys and secrets are encrypted at rest and are never returned by the API.
- HTTPS is required in production, and webhook keys are compared in constant time.
- Owner and merchant roles are separated and enforced by the server.
