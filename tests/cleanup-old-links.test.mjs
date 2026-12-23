import assert from 'node:assert';
import { cleanupOldLinks, isOldLink } from '../src/cleanup-old-links.js';

function fakeStore(data) {
  return {
    data,
    find: (c, p) => data[c].filter(p),
    one: (c, p) => data[c].find(p) || null,
    remove: (c, p) => { data[c] = data[c].filter((x) => !p(x)); },
    update: (c, id, patch) => Object.assign(data[c].find((x) => x.id === id), patch),
    insert: (c, row) => { row.id = row.id || 'x' + Math.random(); data[c].push(row); return row; },
  };
}

assert.equal(isOldLink({ platform: 'toyou', contract_status: 'live', api_config: { mode: 'live' } }), false, 'contracted ToYou kept like others');
assert.equal(isOldLink({ platform: 'toyou', contract_status: 'not_started', api_config: { mode: 'mock' } }), false, 'mock ToYou kept');
assert.equal(isOldLink({ platform: 'jahez', username: 'old', status: 'active' }), true);
assert.equal(isOldLink({ platform: 'jahez', contract_status: 'not_started', api_config: { mode: 'live' } }), true);
assert.equal(isOldLink({ platform: 'jahez', contract_status: 'keys_received', api_config: { mode: 'live' } }), false);
assert.equal(isOldLink({ platform: 'keeta', contract_status: 'not_started', api_config: { mode: 'mock' } }), false);

const store = fakeStore({
  brands: [
    { id: 'b1', key: 'real', commission_rates: { toyou: 20, jahez: 15 } },
    { id: 'b2', key: 'burger', commission_rates: {} },
  ],
  platform_accounts: [
    { id: 'a1', brand_id: 'b1', platform: 'toyou', status: 'active', username: 'old' },
    { id: 'a2', brand_id: 'b1', platform: 'hungerstation', status: 'active', username: 'old' },
    { id: 'a3', brand_id: 'b1', platform: 'jahez', contract_status: 'keys_received', api_config: { mode: 'live' }, username: 'old', last_import_at: 'x', webhook_branch_id: 'br1' },
    { id: 'a4', brand_id: 'b2', platform: 'keeta', contract_status: 'live', api_config: { mode: 'live' } },
  ],
  sync_jobs: [
    { id: 'j1', brand_id: 'b1', platform: 'toyou', platform_account_id: 'a1' },
    { id: 'j2', brand_id: 'b1', platform: 'jahez', platform_account_id: 'a3' },
    { id: 'j3', brand_id: 'b1', platform: 'jahez', type: 'file_import' },
  ],
  pull_requests: [{ id: 'p1', brand_id: 'b1', platform: 'toyou' }],
  orders: [
    { id: 'o1', brand_id: 'b1', platform: 'toyou', demo: false },
    { id: 'o2', brand_id: 'b1', platform: 'jahez', demo: true },
    { id: 'o3', brand_id: 'b1', platform: 'jahez', demo: false },
    { id: 'o4', brand_id: 'b2', platform: 'keeta', demo: false },
    { id: 'o5', brand_id: 'b1', platform: 'jahez', demo: false, source: 'file_import' },
  ],
  order_items: [{ id: 'i1', order_id: 'o1' }, { id: 'i3', order_id: 'o3' }],
  menu_items: [{ id: 'm1', brand_id: 'b1', demo: true }, { id: 'm2', brand_id: 'b1', demo: false }],
  offers: [{ id: 'f1', brand_id: 'b1', demo: true }],
  payouts: [{ id: 'y1', brand_id: 'b2' }],
  ratings: [], reports: [], audit_log: [],
});

cleanupOldLinks(store);
assert.deepEqual(store.data.platform_accounts.map((a) => a.id), ['a3']);
assert.deepEqual(store.data.orders.map((o) => o.id), ['o1', 'o3'], 'real ToYou orders kept');
assert.deepEqual(store.data.order_items.map((i) => i.id), ['i1', 'i3']);
assert.deepEqual(store.data.brands.map((b) => b.id), ['b1']);
assert.deepEqual(store.data.brands[0].commission_rates, { toyou: 20, jahez: 15 });
assert.deepEqual(store.data.sync_jobs.map((j) => j.id), ['j2']);
assert.equal(store.data.pull_requests.length, 0);
assert.deepEqual(store.data.menu_items.map((m) => m.id), ['m1', 'm2'], 'manual menu kept');
assert.equal(store.data.offers.length, 1, 'manual offers kept');
assert.equal('username' in store.data.platform_accounts[0], false);
assert.equal('last_import_at' in store.data.platform_accounts[0], false);
assert.equal(store.data.platform_accounts[0].merchant_id, 'br1');

// Idempotent: second run removes nothing.
const again = cleanupOldLinks(store);
assert.equal(Object.values(again).reduce((s, n) => s + n, 0), 0);

console.log('cleanup-old-links ok');
