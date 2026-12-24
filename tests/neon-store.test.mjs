import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';

// Fake Postgres pool recording queries; simulates entities table.
const rows = new Map();
const queries = [];
const client = {
  async query(sql, args = []) {
    queries.push(sql);
    if (sql.startsWith('INSERT')) rows.set(args[0] + '/' + args[1], JSON.parse(args[2]));
    if (sql.startsWith('DELETE')) rows.delete(args[0] + '/' + args[1]);
    return { rows: [] };
  },
  release() {},
};
const pool = {
  async query(sql) {
    queries.push(sql);
    if (sql.startsWith('SELECT')) return { rows: [...rows.entries()].map(([k, data]) => ({ collection: k.split('/')[0], data })) };
    return { rows: [] };
  },
  async connect() { return client; },
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-neon-'));
const store = new Store(dir, { databaseUrl: 'postgresql://u:p@ep-x.neon.tech/db?sslmode=require', pgPool: pool });
assert.equal(store.backend, 'postgres');
await store.init();
const brand = store.insert('brands', { name: 'Brand A' });
store.update('brands', brand.id, { name: 'Brand B' });
await store.flush();
assert.equal(rows.get('brands/' + brand.id).name, 'Brand B', 'upsert persisted to Postgres');

// Reload from Postgres (simulates redeploy): data survives.
const store2 = new Store(dir, { databaseUrl: 'postgresql://u:p@ep-x.neon.tech/db?sslmode=require', pgPool: pool });
await store2.init();
assert.equal(store2.one('brands', (b) => b.id === brand.id).name, 'Brand B', 'data survives reload');

store2.remove('brands', (b) => b.id === brand.id);
await store2.flush();
assert.equal(rows.has('brands/' + brand.id), false, 'delete persisted');

// Fallback: no DATABASE_URL -> local libsql.
delete process.env.DATABASE_URL;
const local = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-local-')), { databaseUrl: '' });
assert.equal(local.backend, 'libsql');
await local.init();
local.insert('brands', { name: 'Local' });
await local.flush();
console.log('neon-store ok');
