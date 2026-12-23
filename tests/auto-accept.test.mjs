import assert from 'node:assert';
import { autoAcceptedStatus, enforceAutoAcceptOps, migrateAutoAccept } from '../src/auto-accept.js';

assert.equal(autoAcceptedStatus('new'), 'accepted');
assert.equal(autoAcceptedStatus('pending'), 'accepted');
assert.equal(autoAcceptedStatus(''), 'accepted');
assert.equal(autoAcceptedStatus(undefined), 'accepted');
assert.equal(autoAcceptedStatus('cancelled'), 'cancelled', 'cancelled stays cancelled');
assert.equal(autoAcceptedStatus('completed'), 'completed');
assert.deepEqual(enforceAutoAcceptOps({ auto_accept: false, branch_open: false }),
  { auto_accept: true, branch_open: false }, 'manual setting forced to automatic');

const data = {
  brands: [
    { id: 'b1', ops_config: { auto_accept: false, branch_open: true } },
    { id: 'b2' },
    { id: 'b3', ops_config: { auto_accept: true } },
  ],
  orders: [
    { id: 'o1', status: 'new', demo: false },
    { id: 'o2', status: 'pending', demo: false },
    { id: 'o3', status: 'cancelled', demo: false },
    { id: 'o4', status: 'new', demo: true },
  ],
};
const store = {
  data,
  update: (c, id, patch) => Object.assign(data[c].find((x) => x.id === id), patch),
};
const counts = migrateAutoAccept(store);
assert.deepEqual(counts, { brands: 2, orders: 2 }, 'existing manual settings and waiting orders migrated');
assert.equal(data.brands[0].ops_config.auto_accept, true);
assert.equal(data.brands[0].ops_config.branch_open, true, 'other ops settings preserved');
assert.equal(data.brands[1].ops_config.auto_accept, true, 'brand without ops config defaults automatic');
assert.equal(data.orders[0].status, 'accepted');
assert.ok(data.orders[0].auto_accepted_at, 'auto-accept timestamp recorded');
assert.equal(data.orders[1].status, 'accepted');
assert.equal(data.orders[2].status, 'cancelled');
assert.equal(data.orders[3].status, 'new', 'demo orders untouched');
assert.deepEqual(migrateAutoAccept(store), { brands: 0, orders: 0 }, 'migration idempotent');

console.log('auto-accept tests passed: automatic only, migration enforced');
