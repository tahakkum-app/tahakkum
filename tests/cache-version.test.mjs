// Cache / stale-tab guard: strong no-cache headers everywhere, embedded
// build version matching /api/build-version, auto-reload-once script, and
// .hidden !important so merchant sections can never leak to the owner.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const PORT = 18106;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-cache-test-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
    OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123',
    MASTER_KEY: 'a'.repeat(64) };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
let server, log = '';
server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
function assertNoCache(r, label) {
    const cc = r.headers.get('cache-control') || '';
    for (const part of ['no-store', 'no-cache', 'must-revalidate', 'max-age=0']) {
        assert.ok(cc.includes(part), `${label} cache-control has ${part}: ${cc}`);
    }
    assert.equal(r.headers.get('pragma'), 'no-cache', `${label} pragma`);
    assert.equal(r.headers.get('expires'), '0', `${label} expires`);
}
try {
    for (let i = 0; i < 50; i++) {
        try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
        await new Promise((r) => setTimeout(r, 200));
        if (i === 49) throw new Error('server did not start: ' + log.slice(-1000));
    }
    const pageRes = await fetch(base + '/');
    assertNoCache(pageRes, 'page');
    const page = await pageRes.text();
    assert.ok(page.includes('.hidden { display: none !important; }'), '.hidden !important');
    const m = page.match(/<meta name="tahakkum-build" content="([0-9a-f]{16})">/);
    assert.ok(m, 'embedded build version present (placeholder replaced)');
    assert.ok(!page.includes('__TAHAKKUM_BUILD__'), 'no placeholder left');
    // Auto-reload-once guard wired to the version endpoint.
    assert.ok(page.includes('/api/build-version'), 'version poll wired');
    assert.ok(page.includes('tahakkum_reloaded_'), 'reload-once guard');
    assert.ok(page.includes('location.reload()'), 'reload on new build');
    assert.ok(page.includes('visibilitychange'), 'checks when tab returns');

    const bvRes = await fetch(base + '/api/build-version');
    assertNoCache(bvRes, 'build-version');
    const bv = await bvRes.json();
    assert.equal(bv.build, m[1], 'embedded build matches server build');

    const healthRes = await fetch(base + '/health');
    assertNoCache(healthRes, 'health');
    assert.equal((await healthRes.json()).build, m[1], 'health build matches');

    const ownerPageRes = await fetch(base + '/owner');
    assertNoCache(ownerPageRes, 'owner page');
    assert.ok((await ownerPageRes.text()).includes(`content="${m[1]}"`), 'owner page build embedded');

    console.log('cache-version OK');
} finally {
    if (server && server.exitCode === null) {
        const exited = new Promise((r) => server.once('exit', r));
        server.kill('SIGTERM'); await exited;
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
}
