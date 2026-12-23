// Full audit regressions: selected-brand comparison, commission math,
// completed-vs-active orders, partial secret saves, inventory clamp,
// POS idempotency, menu/offer delete, and UI wiring for new sections.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

process.env.JZ_API_KEY = 'env-key-must-not-leak';
process.env.JZ_API_SECRET = 'env-secret-must-not-leak';
process.env.JZ_MERCHANT_ID = 'env-merchant-must-not-leak';
const { resolveConfig } = await import('../src/connectors/api-platforms.js');
const envCfg = resolveConfig('jahez', { contract_status: 'keys_received', api_config: { mode: 'live' } }, '{}');
assert.equal(envCfg.api_key, '', 'env API key never inherited by a tenant');
assert.equal(envCfg.api_secret, '', 'env API secret never inherited by a tenant');
assert.equal(envCfg.merchant_id, '', 'env merchant id never inherited by a tenant');
delete process.env.JZ_API_KEY; delete process.env.JZ_API_SECRET; delete process.env.JZ_MERCHANT_ID;

const { pushOrderToPos } = await import('../src/pos.js');
{
    const rows = [{ id: 'o1', platform: 'jahez', platform_order_id: '42', status: 'accepted', gross: 10, pos_status: 'sent', pos_order_id: 'P1', pos_pushed_at: new Date().toISOString() }];
    const fakeStore = { update: (col, id, patch) => Object.assign(rows.find((r) => r.id === id), patch) };
    const r = await pushOrderToPos(fakeStore, { pos_config: { enabled: true, mode: 'mock' } }, rows[0]);
    assert.equal(r.duplicate, true, 'POS push is idempotent on webhook retry');
}

const PORT = 18107;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-audit-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123',
    MASTER_KEY: 'd'.repeat(64), JZ_WEBHOOK_KEY: 'jz-key' };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
const server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
async function req(method, p, { cookie, body, headers, rawBody } = {}) {
    const r = await fetch(base + p, { method,
        headers: { origin: base, ...(rawBody === undefined ? { 'content-type': 'application/json' } : {}),
            ...(cookie ? { cookie } : {}), ...(headers || {}) },
        body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = {};
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const ok = (r, label) => assert.equal(r.status, 200, label + ': ' + JSON.stringify(r.json).slice(0, 400));
try {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
        await new Promise((r) => setTimeout(r, 200));
        if (i === 49) throw new Error('server did not start: ' + log.slice(-1000));
    }
    const page = await (await fetch(base + '/')).text();
    for (const id of ['comparePicker','compareAll','compareClear','compareCsv','actionCenter','actionBody','invSimPlatform','invSimRate','invSimOut','bulkPaste','bulkPasteBtn','archiveBox','archiveActions','toast']) {
        assert.ok(page.includes(`id="${id}"`), `UI wired: ${id}`);
    }
    assert.ok(page.includes('href="#posSection"'), 'POS has a nav link');
    assert.ok(page.includes("classList.toggle('role-hidden'"), 'role visibility preserves hidden state');
    assert.ok(page.includes('compareSelected'), 'brand compare checkboxes state');
    assert.ok(page.includes('brands=${encodeURIComponent(selected)}'), 'compare sends selected brands only');
    assert.ok(page.includes('bulkBrandId'), 'bulk rows isolated per brand');
    assert.ok(page.includes('invSimVat'), 'commission simulator VAT option');

    const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123' } });
    ok(owner, 'owner login');
    const created = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'براند أ', email: 'audit@test.local', password: 'audit-pass-123', license_days: 365 } });
    ok(created, 'create client');
    const client = await req('POST', '/api/login', { body: { email: 'audit@test.local', password: 'audit-pass-123', terms_accepted: true } });
    ok(client, 'client login');
    const brandA = created.json.brand.id;
    const brandB = (await req('POST', '/api/brands', { cookie: client.cookie, body: { name_ar: 'براند ب' } })).json.brand.id;
    const brandC = (await req('POST', '/api/brands', { cookie: client.cookie, body: { name_ar: 'براند ج' } })).json.brand.id;

    // Commission: 33.33 gross at 15% -> commission 5.00, net 28.33 everywhere.
    ok(await req('PATCH', `/api/brands/${brandA}/commission`, { cookie: client.cookie, body: { platform: 'jahez', rate: 15 } }), 'set rate A');
    assert.equal((await req('PATCH', `/api/brands/${brandA}/commission`, { cookie: client.cookie, body: { platform: 'jahez', rate: 101 } })).status, 400, 'rate >100 rejected');
    ok(await req('POST', `/api/brands/${brandA}/platform-accounts`, { cookie: client.cookie,
        body: { platform: 'jahez', merchant_id: 'branch-a', mode: 'mock', contract_status: 'not_started' } }), 'mock jahez A');
    const hook = (order) => req('POST', '/api/webhooks/jahez', { headers: { 'x-api-key': 'jz-key' }, body: { order } });
    ok(await hook({ id: 'A-1', status: 'delivered', total: 33.33, merchant_id: 'branch-a' }), 'completed order');
    ok(await hook({ id: 'A-2', status: 'new', total: 100, merchant_id: 'branch-a' }), 'active order auto-accepted');
    ok(await hook({ id: 'A-3', status: 'rejected', total: 50, merchant_id: 'branch-a' }), 'rejected order');
    const dash = await req('GET', `/api/brands/${brandA}/dashboard`, { cookie: client.cookie });
    assert.equal(dash.json.today_orders, 1, 'only completed counts as completed');
    assert.equal(dash.json.today_active, 1, 'accepted order is active, not sales');
    assert.equal(dash.json.today_cancelled, 1, 'rejected counts cancelled');
    assert.equal(dash.json.today_gross, 33.33, 'active/cancelled gross excluded');
    assert.equal(dash.json.today_net, 28.33, 'dashboard net uses rounded commission');
    const inv = await req('GET', `/api/brands/${brandA}/invoices?days=7`, { cookie: client.cookie });
    const jz = inv.json.platforms.find((x) => x.platform === 'jahez');
    assert.equal(jz.commission_amount, 5, 'invoice commission rounded');
    assert.equal(jz.net, 28.33, 'invoice net matches dashboard');
    assert.equal(jz.active, 1, 'invoice active separate');
    const an = await req('GET', `/api/brands/${brandA}/analytics?days=7`, { cookie: client.cookie });
    assert.equal(an.json.totals.orders, 1);
    assert.equal(an.json.totals.active, 1);
    assert.equal(an.json.by_platform.jahez.net, 28.33, 'analytics net matches');

    // Selected-brand comparison: all listed for marking, numbers selected only.
    ok(await req('POST', `/api/brands/${brandB}/platform-accounts`, { cookie: client.cookie,
        body: { platform: 'jahez', merchant_id: 'branch-b', mode: 'mock', contract_status: 'not_started' } }), 'mock jahez B');
    ok(await hook({ id: 'B-1', status: 'delivered', total: 200, merchant_id: 'branch-b' }), 'brand B order');
    const cmp = await req('GET', `/api/brands-compare?days=7&brands=${brandA},${brandB}`, { cookie: client.cookie });
    ok(cmp, 'compare selected');
    assert.equal(cmp.json.all_brands.length, 3, 'all brands listed for marking');
    assert.deepEqual(cmp.json.selected_ids.sort(), [brandA, brandB].sort(), 'only marked brands returned');
    assert.equal(cmp.json.totals.brands, 2);
    assert.equal(cmp.json.totals.gross, 233.33, 'selected totals only');
    assert.equal(cmp.json.best_gross_brand.id, brandB);
    assert.equal(cmp.json.worst_gross_brand.id, brandA);
    const cmpNone = await req('GET', '/api/brands-compare?days=7&brands=', { cookie: client.cookie });
    assert.equal(cmpNone.json.brands.length, 0, 'no marks -> no numbers');
    assert.equal(cmpNone.json.all_brands.length, 3, 'picker still lists all');
    const cmpAll = await req('GET', '/api/brands-compare?days=7', { cookie: client.cookie });
    assert.equal(cmpAll.json.brands.length, 3, 'no selection param keeps all-brands behaviour');

    // Ambiguous webhook merchant id across brands is refused, not guessed.
    ok(await req('POST', `/api/brands/${brandC}/platform-accounts`, { cookie: client.cookie,
        body: { platform: 'jahez', merchant_id: 'branch-a', mode: 'mock', contract_status: 'not_started' } }), 'duplicate merchant id brand C');
    const amb = await hook({ id: 'X-1', status: 'delivered', total: 10, merchant_id: 'branch-a' });
    assert.equal(amb.status, 409, 'ambiguous webhook brand refused');
    assert.equal(amb.json.error, 'ambiguous_brand');

    // Partial secret save must not wipe other credentials.
    const live1 = await req('POST', `/api/brands/${brandC}/platform-accounts`, { cookie: client.cookie, body: {
        platform: 'keeta', merchant_id: 'branch-c', mode: 'live', contract_status: 'contracted',
        api_key: 'key-1', api_secret: 'secret-1', base_url: 'https://example.invalid', orders_path: '/orders' } });
    ok(live1, 'live config save');
    assert.equal(live1.json.account.contract_status, 'keys_received', 'complete keys promote');
    const live2 = await req('POST', `/api/brands/${brandC}/platform-accounts`, { cookie: client.cookie, body: {
        platform: 'keeta', merchant_id: 'branch-c', mode: 'live', contract_status: 'keys_received',
        webhook_secret: 'wh-only', base_url: 'https://example.invalid', orders_path: '/orders' } });
    ok(live2, 'webhook-secret-only save');
    assert.notEqual(live2.json.verify.reason, 'api_not_configured', 'api key/secret survived webhook-only save');
    const live3 = await req('POST', `/api/brands/${brandC}/platform-accounts`, { cookie: client.cookie, body: {
        platform: 'keeta', merchant_id: 'branch-c', mode: 'live', contract_status: 'keys_received',
        api_key: 'key-2', base_url: 'https://example.invalid', orders_path: '/orders' } });
    assert.notEqual(live3.json.verify.reason, 'api_not_configured', 'api secret survived key-only save');
    assert.equal((await req('POST', `/api/brands/${brandC}/platform-accounts`, { cookie: client.cookie, body: {
        platform: 'ninja', mode: 'live', base_url: 'http://example.com', orders_path: 'orders' } })).status, 400, 'bad base/path rejected');

    // Offers/menu validation, duplicate warning, delete.
    assert.equal((await req('POST', `/api/brands/${brandA}/offers`, { cookie: client.cookie,
        body: { title_ar: 'خصم', discount_pct: 150 } })).status, 400, 'discount >100 rejected');
    const offer = await req('POST', `/api/brands/${brandA}/offers`, { cookie: client.cookie,
        body: { title_ar: 'خصم', discount_pct: 10 } });
    ok(offer, 'offer add');
    ok(await req('DELETE', `/api/brands/${brandA}/offers/${offer.json.offer.id}`, { cookie: client.cookie }), 'offer delete');
    const bulk = await req('POST', `/api/brands/${brandA}/menu/bulk`, { cookie: client.cookie, body: { send: false, items: [
        { name_ar: 'برجر', price: 30, category_ar: 'برجر' },
        { name_ar: 'برجر', price: 31, category_ar: 'برجر' } ] } });
    ok(bulk, 'bulk duplicate batch');
    assert.equal(bulk.json.warnings.length, 1, 'duplicate in batch warned');
    assert.equal(bulk.json.warnings[0].type, 'duplicate_in_batch');
    ok(await req('DELETE', `/api/brands/${brandA}/menu/${bulk.json.items[0].id}`, { cookie: client.cookie }), 'menu delete');

    // Inventory clamp: stock 2, order qty 5, cancel restores 2 (not 5).
    const stocked = await req('POST', `/api/brands/${brandB}/menu`, { cookie: client.cookie,
        body: { name_ar: 'صنف مخزون', price: 10, stock_quantity: 2 } });
    ok(stocked, 'stocked item');
    ok(await hook({ id: 'B-INV', status: 'delivered', total: 50, merchant_id: 'branch-b',
        items: [{ name: 'صنف مخزون', quantity: 5, price: 10 }] }), 'inventory order');
    let menuB = await req('GET', `/api/brands/${brandB}/menu`, { cookie: client.cookie });
    assert.equal(menuB.json.items.find((m) => m.id === stocked.json.item.id).stock_quantity, 0, 'stock clamped at zero');
    ok(await hook({ id: 'B-INV', status: 'cancelled', total: 50, merchant_id: 'branch-b',
        items: [{ name: 'صنف مخزون', quantity: 5, price: 10 }] }), 'inventory cancel');
    menuB = await req('GET', `/api/brands/${brandB}/menu`, { cookie: client.cookie });
    assert.equal(menuB.json.items.find((m) => m.id === stocked.json.item.id).stock_quantity, 2, 'restore only actually deducted');

    // Bad JSON is a clean 400, not a 500 with internals.
    const badJson = await req('POST', '/api/login', { rawBody: '{bad', headers: { 'content-type': 'application/json' } });
    assert.equal(badJson.status, 400, 'bad json 400');
    assert.equal(badJson.json.error, 'bad_json');

    console.log('full-audit tests passed: compare-selected, commission, statuses, secrets, inventory, POS, deletes');
} finally {
    if (server.exitCode === null) {
        const exited = new Promise((r) => server.once('exit', r));
        server.kill('SIGTERM'); await exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
}
