// Client password recovery: forgot-password generic answer, expiring
// single-use hashed tokens, email webhook when configured, owner-visible
// fallback + owner-generated link, sessions invalidated, logged-in change.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18102;
const MAIL_PORT = 18103;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-reset-'));
const mail = [];
const mailServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => { try { mail.push(JSON.parse(raw)); } catch {} res.end('{}'); });
});
await new Promise((r) => mailServer.listen(MAIL_PORT, r));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'a'.repeat(64),
    MAIL_WEBHOOK_URL: `http://127.0.0.1:${MAIL_PORT}/mail` };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
delete env.RESEND_API_KEY; delete env.MAIL_FROM;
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
const tokenOf = (url) => new URL(url).searchParams.get('reset_token');

try {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
        await new Promise((r) => setTimeout(r, 200));
        if (i === 49) throw new Error('server did not start: ' + log.slice(-500));
    }
    const page = await (await fetch(base + '/')).text();
    assert.ok(page.includes('id="forgotBtn"'), 'forgot button on login page');
    assert.ok(page.includes('id="resetPanel"'), 'reset panel on login page');
    // After a reset the login form is prefilled with the client's email and
    // the exact new password, so signing in cannot fail on a stale email
    // (e.g. the owner's) or a browser-autofilled old password.
    assert.ok(page.includes("$('loginEmail').value = j.email"), 'reset prefills client email');
    assert.ok(page.includes("$('loginPass').value = np"), 'reset prefills new password');
    assert.ok(!page.includes('لا توجد استعادة بالبريد'), 'old no-recovery text gone');

    const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123' } });
    assert.equal(owner.status, 200, 'owner login without terms');
    const created = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', contact_name: 'Manager', email: 'client@test.local', password: 'client-pass-123', license_days: 365, max_brands: 1 } });
    assert.equal(created.status, 200, 'create client');
    const clientId = created.json.merchant.id;

    // Client-creation variants: specific Arabic errors, owner-only guard.
    const dup = await req('POST', '/api/admin/merchants', { cookie: owner.cookie, body: {
        restaurant_name: 'Test', email: 'client@test.local', password: 'client-pass-123', license_days: 365, max_brands: 1 } });
    assert.equal(dup.status, 409); assert.match(dup.json.message_ar, /مستخدم من قبل/);
    const client = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123', terms_accepted: true } });
    assert.equal(client.status, 200, 'client login');
    const sneaky = await req('POST', '/api/admin/merchants', { cookie: client.cookie, body: {
        restaurant_name: 'Sneaky', email: 'sneaky@test.local', password: 'sneaky-pass-123', license_days: 365, max_brands: 1 } });
    assert.equal(sneaky.status, 403); assert.equal(sneaky.json.error, 'owner_only');
    assert.match(sneaky.json.message_ar, /للمالك فقط/);

    // Forgot: unknown email gets the same generic answer, no mail, no pending.
    const unknown = await req('POST', '/api/forgot-password', { body: { email: 'nobody@test.local' } });
    assert.equal(unknown.status, 200); assert.equal(mail.length, 0, 'no mail for unknown');
    // Forgot for the client: generic answer + email webhook delivers the link.
    const forgot = await req('POST', '/api/forgot-password', { body: { email: 'client@test.local' } });
    assert.equal(forgot.status, 200);
    assert.equal(forgot.json.message_ar, unknown.json.message_ar, 'generic answer, no enumeration');
    assert.equal(mail.length, 1, 'reset email sent via webhook');
    assert.equal(mail[0].to, 'client@test.local');
    const mailToken = tokenOf(mail[0].reset_url);
    assert.ok(mailToken && mailToken.length >= 32, 'strong token in email link');

    // Owner sees the pending request (never the token).
    let list = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
    let row = list.json.merchants.find((m) => m.id === clientId);
    assert.ok(row.password_reset_requested_at, 'owner sees pending reset request');
    assert.ok(!JSON.stringify(list.json).includes(mailToken), 'token never listed');

    // Owner fallback link supersedes the emailed one.
    const link1 = await req('POST', `/api/admin/merchants/${clientId}/reset-link`, { cookie: owner.cookie, body: {} });
    assert.equal(link1.status, 200); assert.ok(link1.json.reset_url.includes('reset_token='));
    const stale = await req('POST', '/api/reset-password', { body: { token: mailToken, newPassword: 'brand-new-pass-1' } });
    assert.equal(stale.status, 400, 'superseded emailed token rejected');
    assert.equal(stale.json.error, 'invalid_or_expired_token');

    const token1 = tokenOf(link1.json.reset_url);
    const short = await req('POST', '/api/reset-password', { body: { token: token1, newPassword: 'short' } });
    assert.equal(short.status, 400); assert.equal(short.json.error, 'password_min10_required');
    const done = await req('POST', '/api/reset-password', { body: { token: token1, newPassword: 'brand-new-pass-1' } });
    assert.equal(done.status, 200, 'reset with owner link: ' + JSON.stringify(done.json));
    assert.equal(done.json.email, 'client@test.local', 'reset returns the client email for login prefill');
    const reuse = await req('POST', '/api/reset-password', { body: { token: token1, newPassword: 'brand-new-pass-2' } });
    assert.equal(reuse.status, 400, 'single-use: reuse rejected');
    assert.equal((await req('GET', '/api/me', { cookie: client.cookie })).status, 401, 'old session invalidated');
    assert.equal((await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-pass-123', terms_accepted: true } })).status, 401, 'old password dead');
    let relogin = await req('POST', '/api/login', { body: { email: done.json.email, password: 'brand-new-pass-1', terms_accepted: true } });
    assert.equal(relogin.status, 200, 'login with reset password');
    relogin = await req('POST', '/api/login', { body: { email: ' Client@Test.Local ', password: 'brand-new-pass-1', terms_accepted: true } });
    assert.equal(relogin.status, 200, 'login email trimmed/lowercased');
    list = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
    row = list.json.merchants.find((m) => m.id === clientId);
    assert.equal(row.password_reset_requested_at, null, 'pending request cleared after reset');

    // Logged-in change invalidates sessions and outstanding reset links.
    const link2 = await req('POST', `/api/admin/merchants/${clientId}/reset-link`, { cookie: owner.cookie, body: {} });
    const changed = await req('POST', '/api/me/password', { cookie: relogin.cookie,
        body: { currentPassword: 'brand-new-pass-1', newPassword: 'changed-pass-123' } });
    assert.equal(changed.status, 200, 'logged-in change');
    assert.equal((await req('GET', '/api/me', { cookie: relogin.cookie })).status, 401, 'session invalidated after change');
    const deadLink = await req('POST', '/api/reset-password', { body: { token: tokenOf(link2.json.reset_url), newPassword: 'whatever-pass-1' } });
    assert.equal(deadLink.status, 400, 'outstanding reset link killed by password change');
    assert.equal((await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'changed-pass-123', terms_accepted: true } })).status, 200, 'login after change');

    console.log('password-reset: all passed');
} finally {
    server.kill('SIGTERM');
    mailServer.close();
}
