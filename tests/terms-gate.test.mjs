// Dynamic terms gate on ONE login link + anti-sharing: terms start hidden;
// owner opens directly; a verified client gets terms_required (no session),
// agrees, then opens. One active session per client (new login kills old).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18101;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-terms-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'a'.repeat(64) };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
const server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });

async function req(method, p, { cookie, body } = {}) {
    const r = await fetch(base + p, { method,
        headers: { 'content-type': 'application/json', origin: base, ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json = {}; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

try {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
        await new Promise((r) => setTimeout(r, 200));
        if (i === 49) throw new Error('server did not start: ' + log.slice(-500));
    }
    // One login page: exact red terms + checkbox ship HIDDEN, revealed only
    // after a client's credentials verify (terms_required).
    const page = await (await fetch(base + '/')).text();
    assert.ok(page.includes('id="loginTerms" class="hidden"'), 'terms hidden initially on the one login link');
    assert.ok(page.includes("e.error === 'terms_required'"), 'UI reveals terms on terms_required');
    assert.ok(page.includes('showTerms()'), 'showTerms reveals the box');
    assert.ok(page.includes('شروط الاستخدام'), 'terms title on client login page');
    assert.ok(page.includes('هذا الترخيص خاص بالمطعم/العميل المسمى في الحساب فقط. ممنوع إعادة بيع الحساب أو مشاركته أو نقله لطرف آخر، وممنوع استخدام تحكم لمطعم غير المرخص له. يحق لإدارة تحكم إيقاف الترخيص عند المخالفة أو انتهاء مدة الاشتراك.'), 'exact terms text');
    assert.ok(page.includes('id="loginTerms"'), 'terms box on client login');
    assert.ok(page.includes('id="termsAgree"'), 'agreement checkbox');
    assert.ok(page.includes('تمت الموافقة على الشروط.'), 'agreement label');
    assert.ok(page.includes('#b71c1c'), 'terms in red');
    assert.ok(page.includes('syncLoginBtn'), 'confirm locked until agreement once terms shown');

    // Separate owner login page: no terms box at all.
    const ownerPageRes = await fetch(base + '/owner');
    assert.equal(ownerPageRes.status, 200, 'owner login page loads');
    const ownerPage = await ownerPageRes.text();
    assert.ok(ownerPage.includes('تسجيل دخول المالك'), 'owner login label');
    assert.ok(ownerPage.includes('id="loginBtn"'), 'owner login form present');
    assert.ok(!ownerPage.includes('id="loginTerms"'), 'no terms box on owner page');
    assert.ok(!ownerPage.includes('id="termsAgree"'), 'no agreement checkbox on owner page');
    assert.ok(!ownerPage.includes('login-terms-start'), 'terms block stripped server-side on owner page');
    assert.equal((await fetch(base + '/owner/')).status, 200, 'owner page trailing slash');

    const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123' } });
    assert.equal(owner.status, 200, 'owner login without terms agreement');
    const ownerFalse = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123', terms_accepted: false } });
    assert.equal(ownerFalse.status, 200, 'owner exempt even with terms_accepted=false');
    const created = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', contact_name: 'Manager', email: 'client@test.local', password: 'client-pass-123', license_days: 365, max_brands: 1 } });
    assert.equal(created.status, 200, 'create client: ' + JSON.stringify(created.json));

    // Wrong client password: plain invalid credentials, terms not revealed.
    const wrongPass = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'wrong-pass-123' } });
    assert.equal(wrongPass.status, 401, 'wrong password rejected before terms');
    assert.equal(wrongPass.json.error, 'invalid_credentials');
    // Verified client without agreement: terms_required, no session.
    const noAgree = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123' } });
    assert.equal(noAgree.status, 403, 'login without agreement blocked');
    assert.equal(noAgree.json.error, 'terms_required');
    assert.equal(noAgree.json.terms_required, true);
    assert.ok(!noAgree.cookie.includes('th_session='), 'no session cookie without agreement');
    const falseAgree = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123', terms_accepted: false } });
    assert.equal(falseAgree.status, 403, 'explicit false blocked');

    // With agreement: login works, terms recorded.
    const first = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123', terms_accepted: true } });
    assert.equal(first.status, 200, 'login with agreement');
    const me = await req('GET', '/api/me', { cookie: first.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.terms_required, false, 'terms recorded');
    assert.ok(me.json.license.terms_accepted_at, 'acceptance timestamp stored');
    assert.equal((await req('GET', '/api/brands', { cookie: first.cookie })).status, 200, 'work opens after agreement');

    // Anti-sharing: second login (another device/person) kills first session.
    const second = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123', terms_accepted: true } });
    assert.equal(second.status, 200, 'second login');
    assert.notEqual(second.cookie, first.cookie);
    assert.equal((await req('GET', '/api/me', { cookie: first.cookie })).status, 401, 'old session invalidated');
    assert.equal((await req('GET', '/api/me', { cookie: second.cookie })).status, 200, 'new session active');

    console.log('terms-gate: all passed');
} finally {
    server.kill('SIGTERM');
}
