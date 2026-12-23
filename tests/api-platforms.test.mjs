import assert from 'node:assert';
import { apiConnector, resolveConfig, configProblem, PLATFORMS } from '../src/connectors/api-platforms.js';
assert.deepEqual(PLATFORMS, ['hungerstation','jahez','keeta','ninja','chefz','toyou']);
let calls=0; const fetchImpl=async()=>{calls++; return {ok:true,json:async()=>({orders:[{id:9,status:'delivered',total:50}]})};};
for (const p of PLATFORMS) {
  const c=apiConnector(p,{fetchImpl});
  const r=await c.fetchOrders({platform:p,contract_status:'not_started'}, {readSecret:async()=>''});
  assert.equal(r.ok,false); assert.equal(r.reason,'api_not_contracted');
}
assert.equal(calls,0,'uncontracted/disabled apps must not hit network');
for (const p of PLATFORMS) {
  const mock=await apiConnector(p,{fetchImpl}).fetchOrders({platform:p,api_config:{mode:'mock'}},{readSecret:async()=>''});
  assert.equal(mock.ok,true,p+' mock'); assert.equal(mock.orders.length,2,p+' mock rows'); assert.equal(mock.orders[0].demo,true);
}
assert.equal(calls,0,'mock apps must not hit network');
const live=await apiConnector('jahez',{fetchImpl}).fetchOrders(
 {platform:'jahez',contract_status:'keys_received',merchant_id:'m1',vault_ref:'x',api_config:{base_url:'https://example.test',orders_path:'/orders'}},
 {readSecret:async()=>JSON.stringify({api_key:'k',api_secret:'s'})});
assert.equal(live.ok,true); assert.equal(live.orders[0].status,'completed'); assert.equal(calls,1);
assert.equal(configProblem('keeta',resolveConfig('keeta',{contract_status:'keys_received'},'{}')),'api_not_configured');
console.log('api-platforms tests passed');

// Menu push: one product entered in Tahakkum is POSTed to every contracted
// app at its configured menu_path, with auth and the item in the body.
for (const p of PLATFORMS) {
  const seen = [];
  const stub = async (url, opts) => {
    if (String(url).includes('/oauth/token')) return { ok: true, json: async () => ({ access_token: 'tok' }) };
    seen.push({ url: String(url), opts });
    return { ok: true, json: async () => ({}) };
  };
  const r = await apiConnector(p, { fetchImpl: stub }).pushAction(
    { platform: p, contract_status: 'keys_received', merchant_id: 'm1', vault_ref: 'x',
      api_config: { base_url: 'https://example.test', orders_path: '/orders', menu_path: '/partner/menu/items' } },
    { readSecret: async () => JSON.stringify({ api_key: 'k', api_secret: 's' }),
      action: 'menu', payload: { item: { id: 'i1', name_ar: 'برجر', price: 35, available: true } } });
  assert.equal(r.ok, true, p + ' menu push ok');
  assert.equal(seen.length, 1, p + ' one push call');
  assert.equal(seen[0].url, 'https://example.test/partner/menu/items', p + ' configured menu_path');
  assert.equal(seen[0].opts.method, 'POST', p + ' POST');
  const body = JSON.parse(seen[0].opts.body);
  assert.equal(body.action, 'menu', p + ' action');
  assert.equal(body.item.name_ar, 'برجر', p + ' item in body');
  assert.equal(body.merchant_id, 'm1', p + ' merchant_id');
  const hdrs = Object.keys(seen[0].opts.headers).join(',').toLowerCase();
  assert.ok(hdrs.includes('authorization') || hdrs.includes('x-api-key'), p + ' auth header');
  // Uncontracted: no network call at all.
  let calls2 = 0;
  const r2 = await apiConnector(p, { fetchImpl: async () => { calls2++; return { ok: true, json: async () => ({}) }; } })
    .pushAction({ platform: p, contract_status: 'not_started' }, { readSecret: async () => '', action: 'menu', payload: { item: {} } });
  assert.equal(r2.ok, false, p + ' uncontracted push refused');
  assert.equal(calls2, 0, p + ' uncontracted push no network');
}
console.log('menu push tests passed: all six apps');

// Bulk payload: the whole batch (items + bulk flag) is POSTed once per app.
for (const p of PLATFORMS) {
  const seen = [];
  const stub = async (url, opts) => {
    if (String(url).includes('/oauth/token')) return { ok: true, json: async () => ({ access_token: 'tok' }) };
    seen.push({ url: String(url), opts });
    return { ok: true, json: async () => ({}) };
  };
  const items = [{ id:'b1', name_ar:'شاورما', price:22 }, { id:'b2', name_ar:'بطاطس', price:12 }, { id:'b3', name_ar:'كولا', price:6 }];
  const r = await apiConnector(p, { fetchImpl: stub }).pushAction(
    { platform: p, contract_status: 'keys_received', merchant_id: 'm1', vault_ref: 'x',
      api_config: { base_url: 'https://example.test', orders_path: '/orders', menu_path: '/partner/menu/items' } },
    { readSecret: async () => JSON.stringify({ api_key: 'k', api_secret: 's' }),
      action: 'menu', payload: { items, bulk: true } });
  assert.equal(r.ok, true, p + ' bulk push ok');
  assert.equal(seen.length, 1, p + ' bulk one call');
  const body = JSON.parse(seen[0].opts.body);
  assert.equal(body.bulk, true, p + ' bulk flag');
  assert.equal(body.items.length, 3, p + ' all items in one body');
  assert.equal(body.items[0].name_ar, 'شاورما', p + ' item names preserved');
}
console.log('bulk menu push tests passed: all six apps, whole batch in one POST each');
