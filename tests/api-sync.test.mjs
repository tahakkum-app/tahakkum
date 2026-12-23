// API-only sync verification: mock for every app, immediate sync on save,
// 10-minute polling tick, generic webhooks, and no legacy import/pull routes.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { startScheduler } from '../src/scheduler.js';

const APPS = ['hungerstation', 'jahez', 'keeta', 'ninja', 'chefz'];

// Polling tick: mock accounts for all five apps sync with no network.
{
  const data = { brands: [{ id: 'b1', tenant_id: null }], platform_accounts: [], orders: [], sync_jobs: [], users: [], licenses: [] };
  let n = 0;
  const store = {
    data,
    insert(col, row) { row.id = row.id || `${col}-${++n}`; data[col].push(row); return row; },
    update(col, id, patch) { const r = data[col].find((x) => x.id === id); if (r) Object.assign(r, patch); return r; },
    remove(col, pred) { data[col] = data[col].filter((x) => !pred(x)); },
    find(col, pred) { return data[col].filter(pred); },
    one(col, pred) { return data[col].find(pred) || null; },
    flush: async () => {},
  };
  for (const p of APPS) store.insert('platform_accounts', {
    brand_id: 'b1', platform: p, status: 'pending', contract_status: 'not_started',
    api_mode: 'mock', api_config: { mode: 'mock' }, vault_ref: '',
  });
  store.insert('platform_accounts', {
    brand_id: 'b1', platform: 'toyou', status: 'pending', contract_status: 'not_started',
    api_mode: 'mock', api_config: { mode: 'mock' }, vault_ref: '',
  });
  const sched = startScheduler(store, () => {});
  await sched.tick();
  sched.stop();
  for (const p of APPS) {
    const acc = data.platform_accounts.find((a) => a.platform === p);
    assert.equal(acc.status, 'active', p + ' polling active');
    assert.equal(data.orders.filter((o) => o.platform === p).length, 2, p + ' polling orders');
  }
  assert.equal(data.orders.filter((o) => o.platform === 'toyou').length, 0, 'toyou never syncs');
}

// Server integration.
const PORT = 18102;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-api-sync-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
  OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'b'.repeat(64),
  HS_WEBHOOK_KEY: 'hs-key', JZ_WEBHOOK_KEY: 'jz-key', KT_WEBHOOK_KEY: 'kt-key',
  NJ_WEBHOOK_KEY: 'nj-key', CZ_WEBHOOK_KEY: 'cz-key' };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
const server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
async function req(method, p, { cookie, body, headers } = {}) {
  const r = await fetch(base + p, { method,
    headers: { origin: base, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
try {
  for (let i = 0; i < 50; i++) {
    try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123' } });
  assert.equal(owner.status, 200, 'owner login: ' + log.slice(-500));
  await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: { restaurant_name: 'مطعم اختبار', email: 'client@test.local', password: 'client-test-pass-1', license_days: 365, max_brands: 1 } });
  const client = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-test-pass-1' } });
  assert.equal(client.status, 200, 'client login');
  const brands = await req('GET', '/api/brands', { cookie: client.cookie });
  const brandId = brands.json.brands[0].id;

  // Saving mock config syncs immediately for every app.
  for (const p of APPS) {
    const r = await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie,
      body: { platform: p, merchant_id: 'm-' + p, mode: 'mock', contract_status: 'not_started' } });
    assert.equal(r.status, 200, p + ' save');
    assert.equal(r.json.verify.ok, true, p + ' immediate mock sync');
    assert.equal(r.json.verify.rows, 2, p + ' immediate rows');
    assert.equal(r.json.account.status, 'active', p + ' active');
    assert.equal('username' in r.json.account, false, p + ' no legacy username');
    assert.equal('pending_pull' in r.json.account, false, p + ' no pending_pull');
    const sync = await req('POST', `/api/brands/${brandId}/platform-accounts/${r.json.account.id}/sync`, { cookie: client.cookie, body: {} });
    assert.equal(sync.json.ok, true, p + ' manual API sync');
    const legacy = await req('POST', `/api/brands/${brandId}/platform-accounts/${r.json.account.id}/pull-request`, { cookie: client.cookie, body: {} });
    assert.equal(legacy.status, 404, p + ' pull-request route removed');
  }

  // Complete live keys auto-promote to keys_received (sync attempted at once;
  // unreachable test host proves the attempt without a real partner call).
  const live = await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie,
    body: { platform: 'keeta', merchant_id: 'm-keeta', mode: 'live', contract_status: 'contracted',
      api_key: 'k', api_secret: 's', base_url: 'https://127.0.0.1:9', orders_path: '/orders' } });
  assert.equal(live.json.account.contract_status, 'keys_received', 'keys auto-promote');
  assert.notEqual(live.json.verify.reason, 'api_not_contracted', 'live sync attempted immediately');

  // Generic webhook per app replaces mock orders with a real one.
  const keys = { hungerstation: 'hs-key', jahez: 'jz-key', keeta: 'kt-key', ninja: 'nj-key', chefz: 'cz-key' };
  for (const p of APPS) {
    const bad = await req('POST', '/api/webhooks/' + p, { headers: { 'x-api-key': 'wrong' },
      body: { order: { id: 'W-' + p, status: 'delivered', total: 77, merchant_id: 'm-' + p } } });
    assert.equal(bad.status, 401, p + ' webhook auth');
    const ok = await req('POST', '/api/webhooks/' + p, { headers: { 'x-api-key': keys[p] },
      body: { order: { id: 'W-' + p, status: 'delivered', total: 77, merchant_id: 'm-' + p } } });
    assert.equal(ok.status, 200, p + ' webhook: ' + JSON.stringify(ok.json));
    assert.equal(ok.json.action, 'created', p + ' webhook created');
  }

  // Legacy import route is gone; ToYou stays unsynced even in mock mode.
  const imp = await req('GET', `/api/brands/${brandId}/import-orders`, { cookie: client.cookie });
  assert.equal(imp.status, 404, 'import route removed');
  const ty = await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie,
    body: { platform: 'toyou', merchant_id: 'm-toyou', mode: 'mock', contract_status: 'not_started' } });
  assert.equal(ty.json.verify.ok, false, 'toyou mock blocked');
  assert.equal(ty.json.verify.reason, 'sync_paused', 'toyou sync paused');
  const tyHook = await req('POST', '/api/webhooks/toyou', { headers: { 'x-api-key': 'x' },
    body: { order: { id: 'T1', status: 'delivered', total: 10 } } });
  assert.equal(tyHook.status, 403, 'toyou webhook blocked');
  console.log('api-sync tests passed');
} finally {
  server.kill('SIGTERM');
}
