// Role separation + unlimited multi-brand test: boots the real server.
// Owner = clients/licences admin only. Client = merchant operations only,
// with any number of brands (12 tested) in one account, each separate.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18105;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-role-test-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123',
    MASTER_KEY: 'a'.repeat(64) };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
let server, log = '';
server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
async function req(method, p, { cookie, body } = {}) {
    const r = await fetch(base + p, { method,
        headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = {};
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
try {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
        await new Promise((r) => setTimeout(r, 200));
        if (i === 49) throw new Error('server did not start: ' + log.slice(-1000));
    }
    // UI: every merchant section is merchantOnly, admin is ownerOnly, and
    // boot() toggles both classes by role (ops/POS were the leak).
    const page = await (await fetch(base + '/')).text();
    for (const id of ['overviewSection','analyticsSection','opsSection','posSection','appsSection','invoicesSection','reportsSection','menuSection','brandChips','brandBar','compareSection','alerts','inventoryAlerts','orderAlerts']) {
        assert.match(page, new RegExp(`id="${id}"[^>]*merchantOnly|merchantOnly[^>]*id="${id}"`), `${id} merchantOnly`);
    }
    assert.match(page, /id="adminSection" class="ownerOnly/, 'adminSection ownerOnly');
    assert.ok(page.includes("querySelectorAll('.merchantOnly')"), 'boot toggles merchantOnly');
    assert.ok(page.includes("querySelectorAll('.ownerOnly')"), 'boot toggles ownerOnly');
    assert.ok(!page.includes('clMaxBrands'), 'no brand-limit field in owner form');
    for (const id of ['brandSelect','newBrandName','addBrandBtn','compareBtn','compareDays','compareBody']) {
        assert.ok(page.includes(`id="${id}"`), `brand selector UI ${id}`);
    }
    assert.ok(page.includes('/api/brands-compare'), 'comparison view wired');
    assert.ok(page.includes('دون حد أقصى'), 'unlimited brands labelled');

    const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123' } });
    assert.equal(owner.status, 200, 'owner login');
    const created = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'براند 1', email: 'multi@test.local', password: 'multi-pass-123',
        license_days: 365, max_brands: 1 } }); // legacy limit input must be ignored
    assert.equal(created.status, 200, 'create client: ' + JSON.stringify(created.json));
    assert.equal(created.json.license.max_brands, null, 'license brands unlimited');
    const clientId = created.json.merchant.id;
    const firstBrand = created.json.brand.id;

    // Owner allowed: profile + clients/licences admin only.
    assert.equal((await req('GET', '/api/me', { cookie: owner.cookie })).status, 200);
    assert.equal((await req('GET', '/api/admin/merchants', { cookie: owner.cookie })).status, 200);
    assert.equal((await req('GET', '/api/admin/sync-jobs', { cookie: owner.cookie })).status, 200);
    // Owner forbidden: every merchant data/action route.
    const ownerForbidden = [
        ['GET', '/api/brands'], ['POST', '/api/brands', { name_ar: 'x' }],
        ['PATCH', `/api/brands/${firstBrand}`, { name_ar: 'x' }],
        ['GET', `/api/brands/${firstBrand}/dashboard`],
        ['GET', `/api/brands/${firstBrand}/analytics`],
        ['GET', `/api/brands/${firstBrand}/invoices`],
        ['GET', `/api/brands/${firstBrand}/reports`],
        ['POST', `/api/brands/${firstBrand}/reports`, {}],
        ['GET', `/api/brands/${firstBrand}/menu`],
        ['POST', `/api/brands/${firstBrand}/menu`, { name_ar: 'x', price: 1 }],
        ['POST', `/api/brands/${firstBrand}/menu/bulk`, { items: [{ name_ar: 'x', price: 1 }] }],
        ['POST', `/api/brands/${firstBrand}/menu/push-all`, {}],
        ['POST', `/api/brands/${firstBrand}/offers`, { title_ar: 'x', discount_pct: 5 }],
        ['GET', `/api/brands/${firstBrand}/ops-config`],
        ['POST', `/api/brands/${firstBrand}/ops-config`, {}],
        ['GET', `/api/brands/${firstBrand}/pos-config`],
        ['POST', `/api/brands/${firstBrand}/pos-config`, {}],
        ['GET', `/api/brands/${firstBrand}/platform-accounts`],
        ['POST', `/api/brands/${firstBrand}/platform-accounts`, { platform: 'jahez', mode: 'mock' }],
        ['PATCH', `/api/brands/${firstBrand}/commission`, { platform: 'jahez', rate: 10 }],
        ['POST', '/api/me/terms', {}],
        ['GET', '/api/brands-compare?days=7'],
    ];
    for (const [m, p, body] of ownerForbidden) {
        const r = await req(m, p, { cookie: owner.cookie, body });
        assert.equal(r.status, 403, `owner forbidden ${m} ${p}: ${r.status}`);
        assert.equal(r.json.error, 'owner_admin_only', `owner error ${m} ${p}`);
    }

    const client = await req('POST', '/api/login', { body: { email: 'multi@test.local', password: 'multi-pass-123', terms_accepted: true } });
    assert.equal(client.status, 200, 'client login');
    // Client forbidden: every admin route.
    const clientForbidden = [
        ['GET', '/api/admin/merchants'],
        ['POST', '/api/admin/merchants', { restaurant_name: 'x', email: 'x@test.local' }],
        ['PATCH', `/api/admin/merchants/${clientId}/license`, { action: 'renew', days: 30 }],
        ['POST', `/api/admin/merchants/${clientId}/reset-password`, {}],
        ['POST', `/api/admin/merchants/${clientId}/reset-link`, {}],
        ['DELETE', `/api/admin/merchants/${clientId}`],
        ['GET', '/api/admin/sync-jobs'],
    ];
    for (const [m, p, body] of clientForbidden) {
        const r = await req(m, p, { cookie: client.cookie, body });
        assert.equal(r.status, 403, `client forbidden ${m} ${p}: ${r.status}`);
        assert.equal(r.json.error, 'owner_only', `client error ${m} ${p}`);
    }

    // Unlimited brands: initial brand + 11 more = 12 in one account.
    const brandIds = [firstBrand];
    for (let i = 2; i <= 12; i++) {
        const r = await req('POST', '/api/brands', { cookie: client.cookie, body: { name_ar: `براند ${i}` } });
        assert.equal(r.status, 200, `add brand ${i}: ` + JSON.stringify(r.json));
        brandIds.push(r.json.brand.id);
    }
    assert.equal(new Set(brandIds).size, 12, '12 distinct brands');
    const list = await req('GET', '/api/brands', { cookie: client.cookie });
    assert.equal(list.json.brands.length, 12, 'brand switcher list has 12');
    assert.deepEqual(list.json.brands.map((b) => b.name_ar),
        Array.from({ length: 12 }, (_, i) => `براند ${i + 1}`), 'all 12 brands listed');

    // Each brand separate: own menu item, own app account, own dashboard.
    for (let i = 0; i < 12; i++) {
        const item = await req('POST', `/api/brands/${brandIds[i]}/menu`, { cookie: client.cookie,
            body: { name_ar: `منتج براند ${i + 1}`, price: 10 + i } });
        assert.equal(item.status, 200, `menu brand ${i + 1}`);
        const acc = await req('POST', `/api/brands/${brandIds[i]}/platform-accounts`, { cookie: client.cookie,
            body: { platform: 'jahez', merchant_id: `branch-${i + 1}`, mode: 'mock', contract_status: 'not_started' } });
        assert.equal(acc.status, 200, `app account brand ${i + 1}`);
    }
    for (let i = 0; i < 12; i++) {
        const menu = await req('GET', `/api/brands/${brandIds[i]}/menu`, { cookie: client.cookie });
        assert.deepEqual(menu.json.items.map((m) => m.name_ar), [`منتج براند ${i + 1}`], `menu isolated brand ${i + 1}`);
        const accs = await req('GET', `/api/brands/${brandIds[i]}/platform-accounts`, { cookie: client.cookie });
        assert.equal(accs.json.accounts.length, 1, `apps isolated brand ${i + 1}`);
        assert.equal(accs.json.accounts[0].merchant_id, `branch-${i + 1}`);
        const dash = await req('GET', `/api/brands/${brandIds[i]}/dashboard`, { cookie: client.cookie });
        assert.equal(dash.status, 200, `dashboard brand ${i + 1}`);
        assert.deepEqual((dash.json.menu || []).map((m) => m.name_ar), [`منتج براند ${i + 1}`], `dashboard menu brand ${i + 1}`);
    }
    // Owner sees the client with all 12 brands in admin list.
    const adminList = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
    const row = adminList.json.merchants.find((m) => m.id === clientId);
    assert.equal(row.brands.length, 12, 'owner admin sees 12 brands');
    assert.equal(row.license.max_brands, null, 'owner admin license unlimited');

    // Comparison view data: all 12 brands side by side, isolated counts.
    const cmp = await req('GET', '/api/brands-compare?days=7', { cookie: client.cookie });
    assert.equal(cmp.status, 200, 'compare: ' + JSON.stringify(cmp.json).slice(0, 300));
    assert.equal(cmp.json.brands.length, 12, 'compare lists 12 brands');
    assert.equal(cmp.json.totals.brands, 12);
    for (let i = 0; i < 12; i++) {
        const row = cmp.json.brands.find((r) => r.id === brandIds[i]);
        assert.ok(row, `compare row brand ${i + 1}`);
        assert.equal(row.name_ar, `براند ${i + 1}`);
        assert.equal(row.menu_items, 1, `compare menu brand ${i + 1}`);
        assert.equal(row.apps_connected, 1, `compare apps brand ${i + 1}`);
        assert.ok(row.by_platform.jahez, 'compare per-app split');
        assert.ok('orders' in row.totals && 'gross' in row.totals && 'cancelled' in row.totals, 'compare sales/orders');
    }

    console.log('role-separation + unlimited brands (12) + comparison OK');
} finally {
    if (server && server.exitCode === null) {
        const exited = new Promise((r) => server.once('exit', r));
        server.kill('SIGTERM'); await exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
}
