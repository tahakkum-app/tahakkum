// Tahakkum store persistence.
// Production: Neon Postgres when DATABASE_URL is set (persistent, survives
// redeploys/restarts). Fallback: libsql file DB locally, or Turso when
// TURSO_URL/TURSO_TOKEN are set. No credentials live in code.
// The class keeps a synchronous in-memory API so the rest of the app does not
// change; mutations are persisted in order on a write queue, and callers that
// need durability before responding await store.flush().
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import pg from 'pg';
import crypto from 'node:crypto';

const COLLECTIONS = ['users', 'brands', 'platform_accounts', 'orders', 'order_items', 'menu_items', 'offers', 'payouts', 'ratings', 'sessions', 'sync_jobs', 'audit_log', 'reports', 'licenses', 'password_resets'];

export class Store {
    constructor(dir, opts = {}) {
        this.dir = dir;
        this.data = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
        fs.mkdirSync(dir, { recursive: true });
        const databaseUrl = opts.databaseUrl ?? process.env.DATABASE_URL;
        this.backend = databaseUrl ? 'postgres' : 'libsql';
        if (this.backend === 'postgres') {
            const needsSsl = /sslmode=(require|verify-ca|verify-full)/.test(databaseUrl) || /\.neon\.tech\b/.test(databaseUrl);
            this.pool = opts.pgPool || new pg.Pool({
                connectionString: databaseUrl,
                ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
                max: 5,
            });
        } else {
            const url = process.env.TURSO_URL || `file:${path.join(dir, 'tahakkum.db')}`;
            this.db = createClient({ url, authToken: process.env.TURSO_TOKEN });
        }
        this.queue = Promise.resolve();
    }

    async init() {
        fs.mkdirSync(this.dir, { recursive: true });
        // Boot must never hang silently before the port opens (Render deploy
        // 2026-12-19 timed out with no startup log): bound each DB call and
        // retry, so a stuck Turso connection fails fast and visibly.
        const bounded = (label, fn) => Promise.race([
            fn(),
            new Promise((_, reject) => setTimeout(() => reject(new Error(`db_${label}_timeout`)), 20000).unref()),
        ]);
        let rs;
        for (let attempt = 1; ; attempt++) {
            try {
                if (this.backend === 'postgres') {
                    await bounded('create', () => this.pool.query('CREATE TABLE IF NOT EXISTS entities (collection TEXT NOT NULL, id TEXT NOT NULL, data JSONB NOT NULL, PRIMARY KEY (collection, id))'));
                    rs = await bounded('load', () => this.pool.query('SELECT collection, data FROM entities'));
                } else {
                    await bounded('create', () => this.db.execute('CREATE TABLE IF NOT EXISTS entities (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (collection, id))'));
                    rs = await bounded('load', () => this.db.execute('SELECT collection, data FROM entities'));
                }
                break;
            } catch (e) {
                console.error(`[store] init attempt ${attempt} failed: ${e.message || e}`);
                if (attempt >= 3) throw e;
                await new Promise((r) => setTimeout(r, 2000 * attempt));
            }
        }
        for (const row of rs.rows) {
            if (this.data[row.collection]) this.data[row.collection].push(typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
        }
    }

    _enqueue(fn) {
        this.queue = this.queue.then(fn).catch((e) => console.error('[store] persist error:', e.message || e));
    }
    async flush() {
        // Bounded: a stuck write must not block boot or a request forever;
        // the queue keeps running in the background either way.
        await Promise.race([this.queue, new Promise((r) => setTimeout(r, 20000).unref())]);
    }
    // Writes are coalesced: many inserts in one tick become a few batched
    // round trips to Turso instead of one network call per row.
    _queueWrite(col, id, row) {
        if (!this.pending) this.pending = new Map();
        this.pending.set(col + '\u0000' + id, { col, id, row });
        if (this._scheduled) return;
        this._scheduled = true;
        this._enqueue(async () => {
            this._scheduled = false;
            const items = [...this.pending.values()];
            this.pending.clear();
            if (this.backend === 'postgres') {
                const client = await this.pool.connect();
                try {
                    await client.query('BEGIN');
                    for (const it of items) {
                        if (it.row) await client.query('INSERT INTO entities (collection, id, data) VALUES ($1, $2, $3::jsonb) ON CONFLICT (collection, id) DO UPDATE SET data = EXCLUDED.data', [it.col, it.id, JSON.stringify(it.row)]);
                        else await client.query('DELETE FROM entities WHERE collection = $1 AND id = $2', [it.col, it.id]);
                    }
                    await client.query('COMMIT');
                } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
                finally { client.release(); }
            } else {
                for (let i = 0; i < items.length; i += 100) {
                    const stmts = items.slice(i, i + 100).map((it) => it.row
                        ? { sql: 'INSERT INTO entities (collection, id, data) VALUES (?, ?, ?) ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data', args: [it.col, it.id, JSON.stringify(it.row)] }
                        : { sql: 'DELETE FROM entities WHERE collection = ? AND id = ?', args: [it.col, it.id] });
                    await this.db.batch(stmts, 'write');
                }
            }
        });
    }
    _persist(col, id, row) { this._queueWrite(col, id, row); }
    _persistDelete(col, id) { this._queueWrite(col, id, null); }

    insert(col, row) {
        row.id = row.id || (col.slice(0, 3) + '_' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex'));
        row.created_at = row.created_at || new Date().toISOString();
        this.data[col].push(row);
        this._persist(col, row.id, row);
        return row;
    }
    update(col, id, patch) {
        const r = this.data[col].find((x) => x.id === id);
        if (r) { Object.assign(r, patch); this._persist(col, id, r); }
        return r;
    }
    find(col, pred) { return this.data[col].filter(pred); }
    one(col, pred) { return this.data[col].find(pred) || null; }
    remove(col, pred) {
        const removed = this.data[col].filter(pred);
        if (removed.length) {
            this.data[col] = this.data[col].filter((x) => !pred(x));
            for (const r of removed) this._persistDelete(col, r.id);
        }
    }
}
