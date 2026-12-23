// Sync scheduler: pulls every active platform account on a fixed cadence and
// records each run in sync_jobs. Connector failures mark the account and stop
// after 3 consecutive failures until a human looks (alert surface for the
// owner dashboard).
import { getConnector } from './connectors/index.js';
import { decryptSecret } from './vault.js';
import { generateWeeklyReport, previousWeekRange } from './report.js';
import { pushOrderToPos } from './pos.js';
import { applyOrderInventory } from './inventory.js';
import { propagateInventoryAvailability } from './propagate.js';
import { autoAcceptedStatus } from './auto-accept.js';

const ORDERS_INTERVAL_MS = 10 * 60 * 1000;   // orders every 10 minutes
const MAX_CONSECUTIVE_FAILURES = 3;

// No platform is paused: every app syncs the same API way once contracted
// with keys, or in explicit mock mode. Uncontracted apps never hit network.
export function platformSyncPaused() { return false; }

export function startScheduler(store, log = console.log) {
    const inFlight = new Map();
    async function syncAccount(acc, { manual = false } = {}) {
        // Manual sync + 10-minute tick for the same account must not run
        // twice at once (duplicate jobs/orders/POS pushes).
        if (inFlight.has(acc.id)) return inFlight.get(acc.id);
        const run = syncAccountOnce(acc, { manual });
        inFlight.set(acc.id, run);
        try { return await run; } finally { inFlight.delete(acc.id); }
    }
    async function syncAccountOnce(acc, { manual = false } = {}) {
        const connector = await getConnector(acc.platform);
        const readSecret = async (a) => decryptSecret(a.vault_ref);
        const job = store.insert('sync_jobs', {
            brand_id: acc.brand_id, platform_account_id: acc.id,
            kind: 'orders', started_at: new Date().toISOString(), status: 'running',
        });
        let result;
        try { result = await connector.fetchOrders(acc, { readSecret, manual }); }
        catch (e) { result = { ok: false, reason: 'connector_exception' }; }
        const nowIso = new Date().toISOString();
        store.update('platform_accounts', acc.id, {
            last_sync_at: nowIso,
            last_error: result.ok ? null : (result.reason || 'unknown'),
            last_rows: result.ok ? result.orders.length : 0,
        });
        if (!result.ok && ['api_not_contracted','api_not_configured'].includes(result.reason)) {
            // No partner contract/keys yet: not an account failure, no retry loop.
            store.update('platform_accounts', acc.id, { status: 'needs_setup', consecutive_failures: 0 });
            store.update('sync_jobs', job.id, { status: 'skipped', error: result.reason, finished_at: new Date().toISOString() });
            await store.flush();
            return result;
        }
        if (result.ok) {
            if (result.orders.length) {
                store.remove('orders', (o) => o.brand_id === acc.brand_id && o.platform === acc.platform && o.demo);
            }
            for (const o of result.orders) {
                const ex = store.find('orders', (x) => x.brand_id === acc.brand_id && x.platform === acc.platform && x.platform_order_id === o.platform_order_id);
                if (ex.length) {
                    const incoming = autoAcceptedStatus(o.status);
                    const terminal = /(cancel|reject|refund|fail|completed|delivered|taken)/.test(String(ex[0].status || '').toLowerCase());
                    const nextStatus = terminal && !/(cancel|reject|refund|fail|completed|delivered|taken)/.test(incoming) ? ex[0].status : incoming;
                    store.update('orders', ex[0].id, { status: nextStatus,
                        auto_accepted_at: ex[0].auto_accepted_at || (nextStatus === 'accepted' ? new Date().toISOString() : ex[0].auto_accepted_at),
                        gross: o.gross || ex[0].gross, net: o.net ?? ex[0].net,
                        commission_rate: o.commission_rate ?? ex[0].commission_rate,
                        demo: false, source: ex[0].source || 'api_sync',
                        ...(o.customer_hash && !ex[0].customer_hash ? { customer_hash: o.customer_hash } : {}) });
                    const inv1 = applyOrderInventory(store, store.one('orders', (x) => x.id === ex[0].id), o.items);
                    await propagateInventoryAvailability(store, acc.brand_id, inv1.changes);
                    const brand1 = store.one('brands', (b) => b.id === acc.brand_id);
                    if (brand1) await pushOrderToPos(store, brand1, store.one('orders', (x) => x.id === ex[0].id)).catch(() => {});
                    continue;
                }
                const { items, ...orderRow } = o;
                const inserted = store.insert('orders', { ...orderRow, status: autoAcceptedStatus(orderRow.status), auto_accepted_at: autoAcceptedStatus(orderRow.status) === 'accepted' ? new Date().toISOString() : orderRow.auto_accepted_at, brand_id: acc.brand_id, platform: acc.platform });
                const inv2 = applyOrderInventory(store, inserted, items);
                await propagateInventoryAvailability(store, acc.brand_id, inv2.changes);
                const brand = store.one('brands', (b) => b.id === acc.brand_id);
                if (brand) await pushOrderToPos(store, brand, inserted).catch(() => {});
            }
            store.update('platform_accounts', acc.id, { status: 'active', consecutive_failures: 0, last_success_at: new Date().toISOString() });
            store.update('sync_jobs', job.id, { status: 'done', rows_pulled: result.orders.length, finished_at: new Date().toISOString() });
            await store.flush();
        } else {
            const freshAcc = store.one('platform_accounts', (a) => a.id === acc.id) || acc;
            const failures = (freshAcc.consecutive_failures || 0) + 1;
            const reasonStatus = result.reason === 'api_auth_failed' ? 'invalid_credentials' : null;
            store.update('platform_accounts', acc.id, {
                consecutive_failures: failures,
                status: reasonStatus || (failures >= MAX_CONSECUTIVE_FAILURES ? 'broken' : freshAcc.status),
            });
            store.update('sync_jobs', job.id, { status: 'failed', error: result.detail ? `${result.reason} ${result.detail}`.slice(0, 2000) : result.reason, finished_at: new Date().toISOString() });
            await store.flush();
            log(`[sync] ${acc.platform} for account ${acc.id} failed: ${result.reason}${result.detail ? ' ' + result.detail : ''}`);
        }
        return result;
    }

    function tenantLicenseBlocked(brandId) {
        const brand = store.one('brands', (b) => b.id === brandId);
        if (!brand) return true;
        const tenant = store.one('users', (u) => u.id === brand.tenant_id);
        if (!tenant || tenant.role !== 'merchant') return true;
        const lic = store.one('licenses', (l) => l.tenant_id === tenant.id);
        if (!lic) return true;
        return lic.status === 'suspended' || (lic.expires_at && new Date(lic.expires_at) <= new Date());
    }

    let ticking = false;
    async function tick() {
        if (ticking) return;
        ticking = true;
        try { await tickOnce(); } finally { ticking = false; }
    }
    async function tickOnce() {
        // Suspended/expired clients stop syncing until renewed.
        // API-only: only contracted accounts with keys (or explicit mock
        // mode) are polled. Uncontracted apps never hit the network.
        const retryAfter = Date.now() - 6 * 60 * 60 * 1000;
        const accounts = store.find('platform_accounts', (a) => (a.status === 'active' || a.status === 'pending'
            || ((a.status === 'broken' || a.status === 'invalid_credentials') && (!a.last_sync_at || new Date(a.last_sync_at).getTime() < retryAfter)))
            && (['keys_received','live'].includes(a.contract_status) || a.api_mode === 'mock' || a.api_config?.mode === 'mock')
            && !tenantLicenseBlocked(a.brand_id));
        for (const acc of accounts) await syncAccount(acc);
        await weeklyReports();
    }

    // Weekly PDF: once the previous ISO week has a report missing for a brand
    // that had any orders that week, generate it. Idempotent: existing reports
    // are skipped, so this is safe to run on every tick.
    async function weeklyReports() {
        try {
            const range = previousWeekRange();
            for (const brand of store.data.brands) {
                if (tenantLicenseBlocked(brand.id)) continue;
                if (store.one('reports', (r) => r.brand_id === brand.id && r.week_start === range.start && r.week_end === range.end)) continue;
                const hasOrders = store.find('orders', (o) => {
                    if (o.brand_id !== brand.id) return false;
                    const d = new Date(new Date(o.placed_at).getTime() + 3 * 3600000).toISOString().slice(0, 10);
                    return d >= range.start && d <= range.end;
                }).length > 0;
                if (!hasOrders) continue;
                await generateWeeklyReport(store, brand, range);
                log(`[report] weekly report generated for brand ${brand.id} (${range.start}..${range.end})`);
            }
        } catch (e) {
            log(`[report] weekly report generation failed: ${e.message || e}`);
        }
    }

    const timer = setInterval(tick, ORDERS_INTERVAL_MS);
    timer.unref();
    // Free hosting sleeps and restarts: sync shortly after every boot too.
    const boot = setTimeout(() => tick().catch((e) => log(`[sync] boot tick failed: ${e.message || e}`)), 20000);
    boot.unref();
    return { tick, syncAccount, stop: () => clearInterval(timer) };
}
