// Clients & licensing integration test: boots the real server on a temp DB.
// Run: npm test
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18099;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-test-'));
const env = {
    ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123',
    MASTER_KEY: 'a'.repeat(64),
};
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;

let server;
let log = '';
function startServer(extraEnv = {}) {
    server = spawn('node', ['src/server.js'], { env: { ...env, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.on('data', (d) => { log += d; });
    server.stderr.on('data', (d) => { log += d; });
}
async function waitForServer() {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) return; } catch {}
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('server did not start: ' + log.slice(-1000));
}
async function stopServer() {
    if (!server || server.exitCode !== null) return;
    const exited = new Promise((r) => server.once('exit', r));
    server.kill('SIGTERM');
    await exited;
}
// Pre-seed a merchant login with NO license: boot must not auto-license it,
// and login must be blocked (only owner-created licensed clients get in).
{
    const { createClient } = await import('@libsql/client');
    const { hashPassword } = await import('../src/vault.js');
    const db = createClient({ url: `file:${path.join(dataDir, 'tahakkum.db')}` });
    await db.execute('CREATE TABLE IF NOT EXISTS entities (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (collection, id))');
    const ghost = { id: 'usr_ghost_nolicense', email: 'ghost@test.local', password_hash: hashPassword('ghost-pass-123'), role: 'merchant', name: 'Ghost' };
    await db.execute({ sql: 'INSERT INTO entities (collection, id, data) VALUES (?, ?, ?)', args: ['users', ghost.id, JSON.stringify(ghost)] });
    db.close();
}
startServer();

async function req(method, p, { cookie, body } = {}) {
    const r = await fetch(base + p, {
        method,
        headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await r.text();
    let json = {};
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
async function login(email, password) {
    const r = await req('POST', '/api/login', { body: { email, password, terms_accepted: true } });
    return r;
}

try {
    await waitForServer();
    // Unauthenticated access is blocked everywhere; no self-signup route.
    for (const p of ['/api/me', '/api/brands', '/api/admin/merchants']) {
        const unauth = await req('GET', p);
        assert.equal(unauth.status, 401, `unauthenticated GET ${p} blocked`);
    }
    for (const p of ['/api/register', '/api/signup', '/api/admin/merchants']) {
        const signup = await req('POST', p, { body: { restaurant_name: 'Self', email: 'self@test.local', password: 'self-pass-123' } });
        assert.ok([401, 404].includes(signup.status), `no self-signup via POST ${p}: ${signup.status}`);
        assert.ok(!signup.json.merchant, 'self-signup created no client');
    }
    const ghostLogin = await login('ghost@test.local', 'ghost-pass-123');
    assert.equal(ghostLogin.status, 403, 'merchant without license blocked at login');
    assert.equal(ghostLogin.json.error, 'license_missing');
    const owner = await login('owner@test.local', 'owner-test-password-123');
    assert.equal(owner.status, 200, 'owner login');
    const ownerBrands = await req('GET', '/api/brands', { cookie: owner.cookie });
    assert.equal(ownerBrands.status, 403, 'owner page/API has no brands'); assert.equal(ownerBrands.json.error, 'owner_admin_only');
    const ownerCreateBrand = await req('POST', '/api/brands', { cookie: owner.cookie, body: { name_ar: 'براند مالك' } });
    assert.equal(ownerCreateBrand.status, 403, 'owner cannot create brands');
    assert.equal(ownerCreateBrand.json.error, 'owner_admin_only');

    // Fresh API-only system: no legacy archive client is created.
    const initialList = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
    assert.equal(initialList.json.merchants.find((m) => m.internal_archive), undefined, 'no legacy archive');
    const ownerDash = await req('GET', '/api/brands/legacy-brand-id/dashboard', { cookie: owner.cookie });
    assert.equal(ownerDash.status, 403, 'owner cannot open brand dashboards directly');

    // Create two clients; second gets a generated password.
    const c1 = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'مطعم العميل الأول', contact_name: 'أحمد', email: 'client1@test.local',
        password: 'client-one-pass', license_days: 365, max_brands: 1, notes: 'test',
    }});
    assert.equal(c1.status, 200, 'create client1: ' + JSON.stringify(c1.json));
    assert.equal(c1.json.license.state, 'active');
    const c2 = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Client Two', contact_name: 'Sara', email: 'client2@test.local', license_days: 30, max_brands: 2,
    }});
    assert.equal(c2.status, 200, 'create client2');
    assert.ok(c2.json.generated_password && c2.json.generated_password.length >= 8, 'generated password returned once');

    // Duplicate email rejected; non-owner cannot create clients.
    const dup = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: { restaurant_name: 'X', email: 'client1@test.local' } });
    assert.equal(dup.status, 409, 'duplicate email');
    assert.match(dup.json.message_ar || '', /مستخدم بالفعل/, 'duplicate email Arabic message');

    // Specific Arabic validation messages (regression: 6-digit initial
    // password used to surface only a generic failure in the UI).
    const shortPw = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', contact_name: 'Manager', email: 'test-client@test.local',
        password: '123456', license_days: 365, max_brands: 1,
    }});
    assert.equal(shortPw.status, 400, 'short initial password rejected');
    assert.equal(shortPw.json.error, 'password_min8_required');
    assert.match(shortPw.json.message_ar || '', /8/, 'short password message states the minimum');
    const badEmail = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', email: 'not-an-email', license_days: 365, max_brands: 1,
    }});
    assert.equal(badEmail.status, 400, 'invalid email rejected');
    assert.equal(badEmail.json.error, 'valid_email_required');
    assert.ok(badEmail.json.message_ar, 'invalid email Arabic message');
    const noName = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        email: 'noname@test.local', license_days: 365, max_brands: 1,
    }});
    assert.equal(noName.status, 400, 'missing restaurant name rejected');
    assert.equal(noName.json.error, 'restaurant_name_required');

    // The exact owner scenario with a valid password creates end-to-end:
    // merchant + active 1-year license + first brand, and the client logs in.
    const cTest = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', contact_name: 'Manager', email: 'test-client@test.local',
        password: 'test-pass-123', license_days: 365, max_brands: 1,
    }});
    assert.equal(cTest.status, 200, 'create Test client: ' + JSON.stringify(cTest.json));
    assert.equal(cTest.json.license.state, 'active');
    assert.equal(cTest.json.license.max_brands, null, 'brands unlimited');
    assert.equal(cTest.json.brand.name_ar, 'Test');
    const lTest = await login('test-client@test.local', 'test-pass-123');
    assert.equal(lTest.status, 200, 'Test client login');

    const l1 = await login('client1@test.local', 'client-one-pass');
    assert.equal(l1.status, 200, 'client1 login');
    const merchantCreate = await req('POST', '/api/admin/merchants', { cookie: l1.cookie, body: {
        restaurant_name: 'Sneaky', email: 'sneaky@test.local', password: 'sneaky-pass-123',
    }});
    assert.ok([403, 404].includes(merchantCreate.status), 'merchant cannot create clients');
    assert.ok(!merchantCreate.json.merchant, 'merchant-created client not created');
    const l2 = await login('client2@test.local', c2.json.generated_password);
    assert.equal(l2.status, 200, 'client2 login with generated password');

    // Isolation: each sees only own brand; cross-access forbidden.
    const b1 = await req('GET', '/api/brands', { cookie: l1.cookie });
    const b2 = await req('GET', '/api/brands', { cookie: l2.cookie });
    assert.equal(b1.json.brands.length, 1);
    assert.equal(b2.json.brands.length, 1);
    assert.notEqual(b1.json.brands[0].id, b2.json.brands[0].id);
    const cross = await req('GET', `/api/brands/${b2.json.brands[0].id}/dashboard`, { cookie: l1.cookie });
    assert.equal(cross.status, 403, 'cross-tenant dashboard forbidden');
    const crossInv = await req('GET', `/api/brands/${b1.json.brands[0].id}/invoices`, { cookie: l2.cookie });
    assert.equal(crossInv.status, 403, 'cross-tenant invoices forbidden');

    // No brand limit: client1 (created with legacy max_brands=1) can add more.
    const over = await req('POST', '/api/brands', { cookie: l1.cookie, body: { name_ar: 'فرع إضافي' } });
    assert.equal(over.status, 200, 'unlimited brands: ' + JSON.stringify(over.json));
    assert.ok(over.json.brand.id);

    // Terms: agreed on the login page, so already accepted after login.
    const me1 = await req('GET', '/api/me', { cookie: l1.cookie });
    assert.equal(me1.json.terms_required, false);
    assert.equal(me1.json.license.restaurant_name, 'مطعم العميل الأول');
    const terms = await req('POST', '/api/me/terms', { cookie: l1.cookie, body: {} });
    assert.equal(terms.status, 200);
    const me1b = await req('GET', '/api/me', { cookie: l1.cookie });
    assert.equal(me1b.json.terms_required, false);

    // Client password change works and revokes sessions.
    const pw = await req('POST', '/api/me/password', { cookie: l1.cookie, body: { currentPassword: 'client-one-pass', newPassword: 'client-one-new-pass' } });
    assert.equal(pw.status, 200, 'client password change: ' + JSON.stringify(pw.json));
    const oldSession = await req('GET', '/api/me', { cookie: l1.cookie });
    assert.equal(oldSession.status, 401, 'old session revoked');
    const l1b = await login('client1@test.local', 'client-one-new-pass');
    assert.equal(l1b.status, 200, 'login with new password');

    // Suspend blocks existing session and new login; reactivate restores.
    const id1 = c1.json.merchant.id;
    const susp = await req('PATCH', `/api/admin/merchants/${id1}/license`, { cookie: owner.cookie, body: { action: 'suspend' } });
    assert.equal(susp.json.license.state, 'suspended');
    const blockedSession = await req('GET', '/api/me', { cookie: l1b.cookie });
    assert.ok([401, 403].includes(blockedSession.status), 'suspended session blocked (revoked or license error)');
    const blockedLogin = await login('client1@test.local', 'client-one-new-pass');
    assert.equal(blockedLogin.status, 403);
    assert.ok(blockedLogin.json.message_ar && blockedLogin.json.message_en, 'bilingual block message');
    await req('PATCH', `/api/admin/merchants/${id1}/license`, { cookie: owner.cookie, body: { action: 'activate' } });
    const back = await login('client1@test.local', 'client-one-new-pass');
    assert.equal(back.status, 200, 'reactivated login');

    // Expiry blocks; renewal restores and extends.
    await req('PATCH', `/api/admin/merchants/${id1}/license`, { cookie: owner.cookie, body: { expires_at: new Date(Date.now() - 86400000).toISOString() } });
    const expired = await login('client1@test.local', 'client-one-new-pass');
    assert.equal(expired.status, 403);
    assert.equal(expired.json.error, 'license_expired');
    const renewed = await req('PATCH', `/api/admin/merchants/${id1}/license`, { cookie: owner.cookie, body: { action: 'renew', days: 365 } });
    assert.equal(renewed.json.license.state, 'active');
    assert.ok(new Date(renewed.json.license.expires_at) > new Date(Date.now() + 300 * 86400000), 'renewal extends ~1y');
    const back2 = await login('client1@test.local', 'client-one-new-pass');
    assert.equal(back2.status, 200, 'renewed login');

    // Owner buyer list shows both purchasers with license state/expiry,
    // owner still has no brands.
    const list = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
    const buyers = list.json.merchants.filter((m) => !m.internal_archive && m.license);
    assert.equal(buyers.length, 3, 'three buying restaurants listed');
    const ghostListed = list.json.merchants.find((m) => m.email === 'ghost@test.local');
    assert.ok(ghostListed && !ghostListed.license, 'unlicensed login visible to owner with no license');
    assert.ok(buyers.every((m) => m.license && m.license.state && 'expires_at' in m.license && m.brands.length >= 1));
    assert.ok(buyers.some((m) => m.license.restaurant_name === 'مطعم العميل الأول'), 'buyer restaurant name listed');
    assert.equal(list.json.merchants.some((m) => m.internal_archive), false, 'no legacy archive');
    const ownerBrandsAfter = await req('GET', '/api/brands', { cookie: owner.cookie });
    assert.equal(ownerBrandsAfter.status, 403, 'owner still has no brands');

    // App credential linking: each client links own platform accounts,
    // passwords never returned, cross-tenant access forbidden, update
    // replaces, unlink deletes credentials, stub apps are honest.
    const brand1 = b1.json.brands[0].id, brand2 = b2.json.brands[0].id;
    const link1 = await req('POST', `/api/brands/${brand1}/platform-accounts`, { cookie: back2.cookie, body: { platform: 'keeta', merchant_id: 'rest1', api_key: 'keeta-key-1', api_secret: 'keeta-secret-1', contract_status: 'in_negotiation' } });
    assert.equal(link1.status, 200, 'client1 links keeta');
    assert.equal(link1.json.account.connector_supported, true, 'keeta has API connector');
    assert.equal(link1.json.verify.reason, 'api_not_contracted', 'uncontracted keeta does not sync');
    assert.ok(!JSON.stringify(link1.json).includes('keeta-secret-1'), 'password not returned on link');
    const link2 = await req('POST', `/api/brands/${brand2}/platform-accounts`, { cookie: l2.cookie, body: { platform: 'keeta', merchant_id: 'rest2', api_key: 'keeta-key-2', api_secret: 'keeta-secret-2' } });
    assert.equal(link2.status, 200, 'client2 links keeta');
    const accs1 = await req('GET', `/api/brands/${brand1}/platform-accounts`, { cookie: back2.cookie });
    assert.equal(accs1.json.accounts.length, 1);
    assert.ok(!JSON.stringify(accs1.json).includes('keeta-secret'), 'passwords never listed');
    assert.ok(!JSON.stringify(accs1.json).includes('rest2'), 'client1 cannot see client2 account');
    const crossAcc = await req('GET', `/api/brands/${brand2}/platform-accounts`, { cookie: back2.cookie });
    assert.equal(crossAcc.status, 403, 'cross-tenant accounts forbidden');
    const ownerAcc = await req('GET', `/api/brands/${brand1}/platform-accounts`, { cookie: owner.cookie });
    assert.equal(ownerAcc.status, 403, 'owner cannot see client credentials');
    const upd = await req('POST', `/api/brands/${brand1}/platform-accounts`, { cookie: back2.cookie, body: { platform: 'keeta', username: 'rest1-new@keeta', password: 'keeta-secret-3' } });
    assert.equal(upd.status, 200, 'update credentials');
    const accs1b = await req('GET', `/api/brands/${brand1}/platform-accounts`, { cookie: back2.cookie });
    assert.equal(accs1b.json.accounts.length, 1, 'update does not duplicate account');
    assert.ok(!JSON.stringify(accs1b.json).includes('keeta-secret-3'), 'updated password hidden');
    const unlink = await req('DELETE', `/api/brands/${brand1}/platform-accounts/${accs1b.json.accounts[0].id}`, { cookie: back2.cookie });
    assert.equal(unlink.status, 200, 'unlink works');
    const accs1c = await req('GET', `/api/brands/${brand1}/platform-accounts`, { cookie: back2.cookie });
    assert.equal(accs1c.json.accounts.length, 0, 'credentials deleted after unlink');
    const accs2 = await req('GET', `/api/brands/${brand2}/platform-accounts`, { cookie: l2.cookie });
    assert.equal(accs2.json.accounts.length, 1, 'client2 link untouched by client1 unlink');

    // Owner password reset via env: reboot on the same DB with
    // OWNER_PASSWORD_RESET; new password works, old one fails, and the
    // reset value never appears in the server log.
    await stopServer();
    const resetPassword = 'owner-reset-password-456';
    startServer({ OWNER_PASSWORD_RESET: resetPassword });
    await waitForServer();
    const ownerOld = await login('owner@test.local', 'owner-test-password-123');
    assert.equal(ownerOld.status, 401, 'old owner password rejected after reset');
    const ownerNew = await login('owner@test.local', resetPassword);
    assert.equal(ownerNew.status, 200, 'new owner password accepted after reset');
    assert.ok(!log.includes(resetPassword), 'reset password never logged');

    console.log('clients-licensing: all assertions passed');
} finally {
    await stopServer();
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (process.exitCode) console.error(log.slice(-2000));
}
