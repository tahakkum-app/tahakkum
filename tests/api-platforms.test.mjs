import assert from 'node:assert';
import { apiConnector, resolveConfig, configProblem, PLATFORMS } from '../src/connectors/api-platforms.js';
assert.deepEqual(PLATFORMS, ['hungerstation','jahez','keeta','ninja','chefz','toyou']);
let calls=0; const fetchImpl=async()=>{calls++; return {ok:true,json:async()=>({orders:[{id:9,status:'delivered',total:50}]})};};
for (const p of PLATFORMS) {
  const c=apiConnector(p,{fetchImpl});
  const r=await c.fetchOrders({platform:p,contract_status:'not_started'}, {readSecret:async()=>''});
  assert.equal(r.ok,false); assert.equal(r.reason,p==='toyou'?'sync_paused':'api_not_contracted');
}
assert.equal(calls,0,'uncontracted/disabled apps must not hit network');
for (const p of PLATFORMS.filter((x) => x !== 'toyou')) {
  const mock=await apiConnector(p,{fetchImpl}).fetchOrders({platform:p,api_config:{mode:'mock'}},{readSecret:async()=>''});
  assert.equal(mock.ok,true,p+' mock'); assert.equal(mock.orders.length,2,p+' mock rows'); assert.equal(mock.orders[0].demo,true);
}
const toyouMock=await apiConnector('toyou',{fetchImpl}).fetchOrders({platform:'toyou',api_config:{mode:'mock'}},{readSecret:async()=>''});
assert.equal(toyouMock.ok,false); assert.equal(toyouMock.reason,'sync_paused');
assert.equal(calls,0,'mock/disabled apps must not hit network');
const live=await apiConnector('jahez',{fetchImpl}).fetchOrders(
 {platform:'jahez',contract_status:'keys_received',merchant_id:'m1',vault_ref:'x',api_config:{base_url:'https://example.test',orders_path:'/orders'}},
 {readSecret:async()=>JSON.stringify({api_key:'k',api_secret:'s'})});
assert.equal(live.ok,true); assert.equal(live.orders[0].status,'completed'); assert.equal(calls,1);
assert.equal(configProblem('keeta',resolveConfig('keeta',{contract_status:'keys_received'},'{}')),'api_not_configured');
console.log('api-platforms tests passed');
