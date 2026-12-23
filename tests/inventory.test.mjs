// Inventory: quantity entered by manager, orders deduct, remaining shown,
// low-stock alert before running out, toggle, cancel restores, no double
// deduction on webhook retry, out-of-stock auto-unavailable, restock revives.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18104;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-inventory-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
  OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'd'.repeat(64),
  JZ_WEBHOOK_KEY: 'jz-key' };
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
  return { status: r.status, json, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const ok = (r, label) => assert.equal(r.status, 200, label + ': ' + JSON.stringify(r.json).slice(0, 300));
try {
  for (let i = 0; i < 50; i++) {
    try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  const home = await req('GET', '/');
  assert.ok(home.text.includes('الكمية المتاحة (المخزون)'), 'stock quantity field in UI');
  assert.ok(home.text.includes('تنبيه قرب النفاد'), 'low-stock toggle in UI');

  const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123', terms_accepted: true } });
  ok(owner, 'owner login');
  ok(await req('POST', '/api/admin/merchants', { cookie: owner.cookie,
    body: { restaurant_name: 'مطعم المخزون', email: 'inv@test.local', password: 'inv-test-pass-1', license_days: 365, max_brands: 1 } }), 'merchant');
  const client = await req('POST', '/api/login', { body: { email: 'inv@test.local', password: 'inv-test-pass-1', terms_accepted: true } });
  ok(client, 'client login');
  ok(await req('POST', '/api/me/terms', { cookie: client.cookie, body: {} }), 'terms');
  const brandId = (await req('GET', '/api/brands', { cookie: client.cookie })).json.brands[0].id;
  ok(await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie,
    body: { platform: 'jahez', merchant_id: 'm-jahez', mode: 'mock', contract_status: 'not_started' } }), 'jahez account');

  const bad = await req('POST', `/api/brands/${brandId}/menu`, { cookie: client.cookie,
    body: { name_ar: 'x', price: 1, stock_quantity: -3 } });
  assert.equal(bad.status, 400, 'negative stock rejected');

  const prod = await req('POST', `/api/brands/${brandId}/menu`, { cookie: client.cookie,
    body: { name_ar: 'برجر مخزون', price: 35, category_ar: 'برجر', stock_quantity: 10, low_stock_threshold: 3, low_stock_alert_enabled: true } });
  ok(prod, 'add product with stock');
  assert.equal(prod.json.item.stock_quantity, 10, 'quantity saved');
  assert.equal(prod.json.item.low_stock_threshold, 3, 'threshold saved');
  const itemId = prod.json.item.id;
  const dash = async () => (await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie })).json;
  const remaining = async () => (await dash()).menu.find((m) => m.id === itemId).stock_quantity;
  assert.deepEqual((await dash()).inventory_alerts, [], 'no alert at 10 > 3');

  const hook = (id, status, qty) => req('POST', '/api/webhooks/jahez', { headers: { 'x-api-key': 'jz-key' },
    body: { order: { id, status, total: 35 * qty, merchant_id: 'm-jahez', items: [{ name: 'برجر مخزون', quantity: qty, price: 35 }] } } });

  ok(await hook('INV-1', 'delivered', 8), 'order 8');
  assert.equal(await remaining(), 2, 'orders deduct: 10-8=2');
  let alerts = (await dash()).inventory_alerts;
  assert.equal(alerts.length, 1, 'low-stock alert before running out');
  assert.equal(alerts[0].kind, 'low_stock');
  assert.equal(alerts[0].remaining, 2);

  ok(await hook('INV-1', 'delivered', 8), 'webhook retry same order');
  assert.equal(await remaining(), 2, 'no double deduction on retry');

  ok(await hook('INV-1', 'cancelled', 8), 'cancel order');
  assert.equal(await remaining(), 10, 'cancellation restores stock');
  assert.deepEqual((await dash()).inventory_alerts, [], 'alert cleared after restore');

  ok(await hook('INV-2', 'delivered', 10), 'order all 10');
  assert.equal(await remaining(), 0, 'remaining 0');
  let item = (await dash()).menu.find((m) => m.id === itemId);
  assert.equal(item.available, false, 'out of stock auto-unavailable');
  alerts = (await dash()).inventory_alerts;
  assert.equal(alerts[0].kind, 'out_of_stock', 'out-of-stock alert');

  const restock = await req('PATCH', `/api/brands/${brandId}/menu/${itemId}`, { cookie: client.cookie,
    body: { stock_quantity: 20 } });
  ok(restock, 'restock');
  assert.equal(restock.json.item.stock_quantity, 20);
  assert.equal(restock.json.item.available, true, 'restock revives product');

  const toggleOff = await req('PATCH', `/api/brands/${brandId}/menu/${itemId}`, { cookie: client.cookie,
    body: { low_stock_alert_enabled: false } });
  ok(toggleOff, 'toggle alert off');
  ok(await hook('INV-3', 'delivered', 18), 'order 18');
  assert.equal(await remaining(), 2, '20-18=2');
  assert.deepEqual((await dash()).inventory_alerts, [], 'alert toggled off');
  const toggleOn = await req('PATCH', `/api/brands/${brandId}/menu/${itemId}`, { cookie: client.cookie,
    body: { low_stock_alert_enabled: true } });
  ok(toggleOn, 'toggle alert on');
  assert.equal((await dash()).inventory_alerts.length, 1, 'alert back on');

  console.log('inventory tests passed: deduct/restore/idempotent/low-stock alert/toggle/out-of-stock/restock');
} catch (e) {
  console.error(log.slice(-2000));
  throw e;
} finally {
  server.kill();
}
