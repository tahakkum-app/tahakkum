import assert from 'node:assert';
import { startScheduler, platformSyncPaused } from '../src/scheduler.js';

assert.equal(platformSyncPaused('toyou', {}), true);
assert.equal(platformSyncPaused('toyou', { TAHAKKUM_ENABLE_TOYOU_SYNC: '1' }), false);
assert.equal(platformSyncPaused('jahez', {}), false);
assert.equal(platformSyncPaused('hungerstation', {}), false);

const inserts = [];
const store = {
  data: { brands: [] },
  insert: (t, row) => { inserts.push(t); return { id: inserts.length, ...row }; },
  update: () => {}, remove: () => {}, flush: async () => {},
  find: () => [], one: () => null,
};
const sched = startScheduler(store, () => {});
const paused = await sched.syncAccount({ id: 1, brand_id: 1, platform: 'toyou' }, { manual: true });
assert.deepEqual(paused, { ok: false, reason: 'sync_paused', orders: [] });
assert.equal(inserts.length, 0, 'paused ToYou sync must not create a job or touch the connector');
const other = await sched.syncAccount({ id: 2, brand_id: 1, platform: 'jahez' });
assert.equal(other.reason, 'api_not_contracted', 'uncontracted API app makes no network call');
sched.stop();
console.log('sync-paused tests passed');
