// Fresh API-only state (owner directive 2026-12-23): no old portal linking
// may remain or be displayed. Runs on every boot and is idempotent.
// Kept: only an account that already has an official API config AND
// (contract keys received/live OR explicit mock mode) — every app alike.
// Everything else is an old link: portal-era and uncontracted rows.
// Also purged: demo orders, imported orders, demo brands,
// legacy pull-request rows and sync jobs tied to removed accounts.

const DEMO_BRAND_KEYS = ['burger', 'zaman'];

export function isOldLink(a) {
  if (!a) return true;
  const cfg = a.api_config && typeof a.api_config === 'object' ? a.api_config : null;
  if (!cfg) return true;
  const contracted = ['in_negotiation', 'contracted', 'keys_received', 'live'].includes(a.contract_status);
  const mock = cfg.mode === 'mock' || a.api_mode === 'mock';
  return !(contracted || mock);
}

export function cleanupOldLinks(store) {
  const counts = {};
  const drop = (col, pred) => {
    const n = store.find(col, pred).length;
    if (n) store.remove(col, pred);
    counts[col] = (counts[col] || 0) + n;
    return n;
  };

  const demoBrandIds = new Set(
    store.find('brands', (b) => DEMO_BRAND_KEYS.includes(b.key)).map((b) => b.id),
  );
  const oldAccounts = store.find('platform_accounts',
    (a) => isOldLink(a) || demoBrandIds.has(a.brand_id));
  const oldAccountIds = new Set(oldAccounts.map((a) => a.id));

  const removedOrders = store.find('orders',
    (o) => o.demo === true || o.source === 'file_import' || demoBrandIds.has(o.brand_id));
  const removedOrderIds = new Set(removedOrders.map((o) => o.id));

  drop('platform_accounts', (a) => oldAccountIds.has(a.id));
  drop('sync_jobs', (j) => oldAccountIds.has(j.platform_account_id)
    || j.type === 'file_import' || demoBrandIds.has(j.brand_id));
  if (store.data.pull_requests) drop('pull_requests', () => true);
  drop('order_items', (it) => removedOrderIds.has(it.order_id));
  drop('orders', (o) => removedOrderIds.has(o.id));
  drop('menu_items', (m) => demoBrandIds.has(m.brand_id));
  drop('offers', (o) => demoBrandIds.has(o.brand_id));
  for (const col of ['payouts', 'ratings', 'reports']) {
    drop(col, (x) => demoBrandIds.has(x.brand_id));
  }
  drop('brands', (b) => demoBrandIds.has(b.id));

  // Strip legacy account fields from kept API accounts.
  for (const a of store.find('platform_accounts', (x) => 'username' in x || 'last_import_at' in x || 'webhook_branch_id' in x)) {
    const patch = {};
    if ('webhook_branch_id' in a && !a.merchant_id) patch.merchant_id = a.webhook_branch_id;
    delete a.username; delete a.last_import_at; delete a.webhook_branch_id;
    store.update('platform_accounts', a.id, patch);
    counts.legacy_account_fields_cleaned = (counts.legacy_account_fields_cleaned || 0) + 1;
  }

  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  if (total > 0) {
    store.insert('audit_log', { actor: 'system', action: 'old_links_purged', counts });
  }
  return counts;
}
