import assert from 'node:assert';
import { pushOrderToPos } from '../src/pos.js';
const updates=[]; const store={update:(t,id,f)=>updates.push(f)};
const brand={pos_config:{enabled:true,mode:'mock'}};
const r=await pushOrderToPos(store,brand,{id:1,platform:'jahez',platform_order_id:'42',status:'new',gross:100});
assert.equal(r.ok,true); assert.equal(updates[0].status,'accepted','POS receives auto-accepted order'); assert.ok(updates[0].auto_accepted_at); assert.equal(updates[1].pos_status,'sent_mock');
assert.equal((await pushOrderToPos(store,{pos_config:{enabled:false}}, {id:2})).reason,'pos_disabled');
console.log('pos tests passed');
