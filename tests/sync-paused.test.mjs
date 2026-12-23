import assert from 'node:assert';
import { startScheduler, platformSyncPaused } from '../src/scheduler.js';

// No app is paused: ToYou is a normal API integration like the others.
// Uncontracted apps still make no network call.
for (const p of ['hungerstation','jahez','keeta','ninja','chefz','toyou']) {
  assert.equal(platformSyncPaused(p, {}), false, p + ' not paused');
}
const inserts = [];
const store = {
  data: { brands: [] },
  insert: (t, row) => { inserts.push(t); return { id: inserts.length, ...row }; },
  update: () => {}, remove: () => {}, flush: async () => {},
  find: () => [], one: () => null,
};
const sched = startScheduler(store, () => {});
const r = await sched.syncAccount({ id: 1, brand_id: 1, platform: 'toyou', contract_status: 'not_started' }, { manual: true });
assert.equal(r.ok, false);
assert.equal(r.reason, 'api_not_contracted', 'uncontracted ToYou makes no network call');
sched.stop();
console.log('sync-paused tests passed (no platform paused)');
