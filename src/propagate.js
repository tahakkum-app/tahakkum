// Push a Tahakkum command (offer/menu/ops) to every app of a brand, once
// from Tahakkum to all six apps. Uncontracted apps report
// api_not_contracted and make no network call; mock apps record a local
// success; contracted apps get a real API POST to their configured path.
import { PLATFORMS, getConnector } from './connectors/index.js';
import { decryptSecret } from './vault.js';

export async function propagateToApps(store, brandId, action, payload) {
    const results = {};
    for (const platform of PLATFORMS) {
        const acc = store.one('platform_accounts', (a) => a.brand_id === brandId && a.platform === platform);
        if (!acc) { results[platform] = { ok: false, reason: 'api_not_contracted' }; continue; }
        const connector = await getConnector(platform);
        const r = await connector.pushAction(acc, {
            readSecret: async (a) => decryptSecret(a.vault_ref), action, payload,
        }).catch(() => ({ ok: false, reason: 'connector_exception' }));
        results[platform] = { ok: !!r.ok, ...(r.mock ? { mock: true } : {}), ...(r.ok ? {} : { reason: r.reason || 'unknown' }), at: new Date().toISOString() };
        store.insert('sync_jobs', { brand_id: brandId, platform, platform_account_id: acc.id,
            kind: 'command', type: action + '_push', status: r.ok ? 'done' : 'skipped',
            error: r.ok ? null : (r.reason || 'unknown'),
            started_at: new Date().toISOString(), finished_at: new Date().toISOString() });
    }
    return results;
}

// After inventory deduction/restore flips a product's availability
// (out of stock / back in stock), push the updated menu item to all apps
// so no app keeps selling a product that ran out.
export async function propagateInventoryAvailability(store, brandId, changes) {
    const pushed = [];
    for (const change of changes || []) {
        if (!change.availability_changed) continue;
        const item = store.one('menu_items', (m) => m.id === change.menu_item_id && m.brand_id === brandId);
        if (!item) continue;
        const propagation = await propagateToApps(store, brandId, 'menu', { item });
        store.update('menu_items', item.id, { platform_status: propagation });
        pushed.push({ menu_item_id: item.id, available: item.available, propagation });
    }
    return pushed;
}
