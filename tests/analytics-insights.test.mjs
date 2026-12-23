// Analytics insights test: top apps, profit by commission, best sellers.
// Run: node tests/analytics-insights.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18101;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-insights-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'a'.repeat(64) };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
env.JZ_WEBHOOK_KEY='jz-test-key'; env.KT_WEBHOOK_KEY='kt-test-key';
const server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });

async function req(method, p, { cookie, body, raw } = {}) {
    const r = await fetch(base + p, {
        method,
        headers: { origin: base, ...(cookie ? { cookie } : {}), ...(raw ? {} : { 'content-type': 'application/json' }) },
        body: raw !== undefined ? raw : (body === undefined ? undefined : JSON.stringify(body)),
    });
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
    owner.cookie = client.cookie;
    const brands = await req('GET', '/api/brands', { cookie: owner.cookie });
    const brandId = brands.json.brands[0].id;
    // Rates: jahez 20%, keeta 10% -> keeta higher margin.
    await req('PATCH', `/api/brands/${brandId}/commission`, { cookie: owner.cookie, body: { platform: 'jahez', rate: 20 } });
    await req('PATCH', `/api/brands/${brandId}/commission`, { cookie: owner.cookie, body: { platform: 'keeta', rate: 10 } });
    // Seed real orders through official webhooks: jahez 3x100, keeta 1x100 + cancelled.
    for (const p of ['jahez', 'keeta']) {
        await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: owner.cookie,
            body: { platform: p, merchant_id: 'm-' + p, mode: 'mock', contract_status: 'not_started' } });
    }
    const today = new Date().toISOString();
    const hook = async (platform, key, order) => {
        const r = await fetch(base + '/api/webhooks/' + platform, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key }, body: JSON.stringify({ order }) });
        assert.equal(r.status, 200, platform + ' webhook ' + await r.text());
    };
    for (const id of ['J1','J2','J3']) await hook('jahez', 'jz-test-key', { id, status: 'delivered', total: 100, createdAt: today, merchant_id: 'm-jahez' });
    await hook('keeta', 'kt-test-key', { id: 'K1', status: 'delivered', total: 100, createdAt: today, merchant_id: 'm-keeta' });
    await hook('keeta', 'kt-test-key', { id: 'K2', status: 'cancelled', total: 50, createdAt: today, merchant_id: 'm-keeta' });
    const an = await req('GET', `/api/brands/${brandId}/analytics?days=7`, { cookie: owner.cookie });
    assert.equal(an.status, 200);
    const ins = an.json.insights;
    assert.ok(ins, 'insights present');
    assert.equal(ins.top_orders_app.platform, 'jahez', 'top orders = jahez');
    assert.equal(ins.top_profit_app.platform, 'jahez', 'top profit = jahez (240 > 90)');
    assert.equal(ins.top_profit_app.net, 240);
    assert.equal(ins.top_margin_app.platform, 'keeta', 'top margin = keeta 90%');
    assert.equal(ins.top_margin_app.margin_pct, 90);
    const keeta = ins.apps.find((a) => a.platform === 'keeta');
    assert.equal(keeta.commission_amount, 10);
    assert.equal(keeta.cancelled_gross, 50);
    assert.equal(ins.items_available, false, 'no invented items');
    assert.deepEqual(ins.best_sellers, []);
    // Rewards is a display-only placeholder: no data source, no invented
    // formula or numbers, and the UI explains that in Arabic.
    assert.equal(an.json.sections.rewards, 'unavailable', 'rewards has no data source yet');
    const ui = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
    assert.ok(ui.includes('نقاط ولاء بيجمعها العميل داخل تطبيق التوصيل نفسه'), 'rewards explanation present');
    assert.ok(ui.includes('الحساب عند التطبيق نفسه'), 'rewards formula owner explained');
    assert.ok(ui.includes('مفيش أرقام مخترعة'), 'rewards no-invented-numbers note present');
    console.log('analytics-insights: all assertions passed');
} finally {
    server.kill('SIGTERM');
}
