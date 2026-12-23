// Every Tahakkum command/action, end to end, with all six apps in mock mode.
// Offer/menu/ops propagation to all apps is asserted per platform.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const APPS = ['hungerstation', 'jahez', 'keeta', 'ninja', 'chefz', 'toyou'];
const PORT = 18103;
const base = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tahakkum-actions-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: dataDir,
  OWNER_EMAIL: 'owner@test.local', OWNER_PASSWORD: 'owner-test-password-123', MASTER_KEY: 'c'.repeat(64),
  HS_WEBHOOK_KEY: 'hs-key', JZ_WEBHOOK_KEY: 'jz-key', KT_WEBHOOK_KEY: 'kt-key',
  NJ_WEBHOOK_KEY: 'nj-key', CZ_WEBHOOK_KEY: 'cz-key', TY_WEBHOOK_KEY: 'ty-key' };
delete env.TURSO_URL; delete env.TURSO_TOKEN; delete env.OWNER_PASSWORD_RESET;
const server = spawn('node', ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });
async function req(method, p, { cookie, body, headers, raw } = {}) {
  const r = await fetch(base + p, { method,
    headers: { origin: base, ...(raw ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}
const ok = (r, label) => assert.equal(r.status, 200, label + ': ' + JSON.stringify(r.json).slice(0, 300));
try {
  for (let i = 0; i < 50; i++) {
    try { const h = await fetch(base + '/health'); if (h.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  ok(await req('GET', '/health'), 'health');
  const home = await req('GET', '/');
  assert.equal(home.status, 200, 'dashboard page');
  assert.equal(home.text.includes('استيراد تقرير'), false, 'no import UI');
  assert.equal(home.text.includes('موقوف حاليًا بقرار المالك'), false, 'no ToYou stopped notice');
  assert.ok(home.text.includes('إرسال الكل إلى جميع المنصات'), 'bulk send-all button');
  assert.ok(home.text.includes('حفظ مسودة'), 'bulk draft button');
  assert.ok(home.text.includes('bulkAddRow'), 'add-row button');
  assert.equal(home.text.includes('id="opsAuto"'), false, 'no manual/auto acceptance selector');
  assert.equal(home.text.includes('>يدوي<'), false, 'no manual acceptance option');
  assert.ok(home.text.includes('تلقائي دائمًا'), 'automatic acceptance shown as fixed');
  assert.ok(home.text.includes('id="ops86Item"'), '86 dropdown lists menu items');
  assert.ok(home.text.includes('id="ops86Stop"'), '86 stop button');
  assert.ok(home.text.includes('id="ops86Resume"'), '86 resume button');
  assert.ok(home.text.includes('renderOps86(d.menu'), '86 dropdown populated from all menu items');
  assert.ok(home.text.includes('setInterval(loadOps86,5000)'), '86 dropdown live-updated by polling');
  assert.ok(home.text.includes('/menu`); if(currentBrand===brand'), '86 dropdown polls entered menu endpoint');

  assert.equal((await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'wrong', terms_accepted: true } })).status, 401, 'bad login');
  const owner = await req('POST', '/api/login', { body: { email: 'owner@test.local', password: 'owner-test-password-123', terms_accepted: true } });
  ok(owner, 'owner login');
  ok(await req('GET', '/api/me', { cookie: owner.cookie }), 'me');
  const ownerBrandsRes = await req('GET', '/api/brands', { cookie: owner.cookie }); assert.equal(ownerBrandsRes.status, 403, 'owner admin only: no merchant brands API'); assert.equal(ownerBrandsRes.json.error, 'owner_admin_only');

  const created = await req('POST', '/api/admin/merchants', { cookie: owner.cookie,
    body: { restaurant_name: 'مطعم الأفعال', email: 'client@test.local', password: 'client-test-pass-1', license_days: 365, max_brands: 2 } });
  ok(created, 'create merchant');
  const merchantId = created.json.merchant.id;
  const merchants = await req('GET', '/api/admin/merchants', { cookie: owner.cookie });
  ok(merchants, 'list merchants');
  assert.ok(merchants.json.merchants.some((m) => m.id === merchantId), 'merchant listed');

  const client = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-test-pass-1', terms_accepted: true } });
  ok(client, 'client login');
  ok(await req('POST', '/api/me/terms', { cookie: client.cookie, body: {} }), 'accept terms');
  let brands = await req('GET', '/api/brands', { cookie: client.cookie });
  const brandId = brands.json.brands[0].id;
  const brand2 = await req('POST', '/api/brands', { cookie: client.cookie, body: { name_ar: 'فرع ثانٍ', name_en: 'Branch 2' } });
  ok(brand2, 'add brand');
  const renamed = await req('PATCH', `/api/brands/${brandId}`, { cookie: client.cookie, body: { name_ar: 'مطعم الأفعال الجديد' } });
  ok(renamed, 'rename brand');
  assert.equal(renamed.json.brand.name_ar, 'مطعم الأفعال الجديد');

  // Connect all six apps in mock; immediate sync each.
  const accountIds = {};
  for (const p of APPS) {
    const r = await req('POST', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie,
      body: { platform: p, merchant_id: 'm-' + p, mode: 'mock', contract_status: 'not_started' } });
    ok(r, p + ' connect mock');
    assert.equal(r.json.verify.ok, true, p + ' immediate sync');
    accountIds[p] = r.json.account.id;
  }
  const accounts = await req('GET', `/api/brands/${brandId}/platform-accounts`, { cookie: client.cookie });
  ok(accounts, 'list accounts');
  assert.equal(accounts.json.accounts.length, 6, 'six accounts');
  for (const p of APPS) {
    const sync = await req('POST', `/api/brands/${brandId}/platform-accounts/${accountIds[p]}/sync`, { cookie: client.cookie, body: {} });
    ok(sync, p + ' sync now');
    assert.equal(sync.json.ok, true, p + ' sync ok');
  }

  // Offer propagates to ALL apps (mock), then toggle propagates again.
  const offer = await req('POST', `/api/brands/${brandId}/offers`, { cookie: client.cookie,
    body: { title_ar: 'خصم الافتتاح', discount_pct: 20 } });
  ok(offer, 'add offer');
  for (const p of APPS) {
    assert.equal(offer.json.propagation[p].ok, true, 'offer -> ' + p);
    assert.equal(offer.json.propagation[p].mock, true, 'offer mock ' + p);
    assert.equal(offer.json.offer.platform_status[p].ok, true, 'offer status ' + p);
  }
  const offerOff = await req('PATCH', `/api/brands/${brandId}/offers/${offer.json.offer.id}`,
    { cookie: client.cookie, body: { active: false } });
  ok(offerOff, 'toggle offer');
  for (const p of APPS) assert.equal(offerOff.json.propagation[p].ok, true, 'offer toggle -> ' + p);

  // Menu add + availability toggle propagate to all apps.
  const menu = await req('POST', `/api/brands/${brandId}/menu`, { cookie: client.cookie,
    body: { name_ar: 'برجر تحكم', price: 35, platform: 'jahez' } });
  ok(menu, 'add menu item');
  for (const p of APPS) assert.equal(menu.json.propagation[p].ok, true, 'menu -> ' + p);
  const menuOff = await req('PATCH', `/api/brands/${brandId}/menu/${menu.json.item.id}`,
    { cookie: client.cookie, body: { available: false } });
  ok(menuOff, 'toggle menu item');
  for (const p of APPS) assert.equal(menuOff.json.propagation[p].ok, true, 'menu toggle -> ' + p);

  // Shared product (no platform) with category/description/image/availability
  // entered once in Tahakkum propagates to all apps.
  const shared = await req('POST', `/api/brands/${brandId}/menu`, { cookie: client.cookie,
    body: { name_ar: 'عصير برتقال', price: 18, category_ar: 'مشروبات',
      description_ar: 'عصير طبيعي 350 مل', image_url: 'https://example.com/juice.png', available: true } });
  ok(shared, 'add shared product');
  assert.equal(shared.json.item.platform, null, 'shared product has no single platform');
  assert.equal(shared.json.item.category_ar, 'مشروبات');
  assert.equal(shared.json.item.description_ar, 'عصير طبيعي 350 مل');
  assert.equal(shared.json.item.image_url, 'https://example.com/juice.png');
  for (const p of APPS) assert.equal(shared.json.propagation[p].ok, true, 'shared product -> ' + p);
  const sharedEdit = await req('PATCH', `/api/brands/${brandId}/menu/${shared.json.item.id}`,
    { cookie: client.cookie, body: { price: 20, available: false } });
  ok(sharedEdit, 'edit shared product');
  assert.equal(sharedEdit.json.item.price, 20);
  assert.equal(sharedEdit.json.item.available, false);
  for (const p of APPS) assert.equal(sharedEdit.json.propagation[p].ok, true, 'shared edit -> ' + p);
  // 86 control: resume then stop the chosen item across all apps.
  const resume86 = await req('PATCH', `/api/brands/${brandId}/menu/${shared.json.item.id}`,
    { cookie: client.cookie, body: { available: true } });
  ok(resume86, '86 resume item');
  assert.equal(resume86.json.item.available, true);
  for (const p of APPS) assert.equal(resume86.json.propagation[p].ok, true, '86 resume -> ' + p);
  const stop86 = await req('PATCH', `/api/brands/${brandId}/menu/${shared.json.item.id}`,
    { cookie: client.cookie, body: { available: false } });
  ok(stop86, '86 stop item');
  assert.equal(stop86.json.item.available, false);
  for (const p of APPS) assert.equal(stop86.json.propagation[p].ok, true, '86 stop -> ' + p);
  const badImg = await req('POST', `/api/brands/${brandId}/menu`, { cookie: client.cookie,
    body: { name_ar: 'x', price: 1, image_url: 'javascript:alert(1)' } });
  assert.equal(badImg.status, 400, 'bad image url rejected');

  // Bulk entry: save ALL products as draft first (nothing sent), then one
  // push-all sends every draft to all six apps at once.
  const draft = await req('POST', `/api/brands/${brandId}/menu/bulk`, { cookie: client.cookie,
    body: { send: false, items: [
      { name_ar: 'شاورما دجاج', price: 22, category_ar: 'ساندويتش', stock_quantity: 40 },
      { name_ar: 'بطاطس', price: 12, category_ar: 'جانبي' },
      { name_ar: 'كولا', price: 6, category_ar: 'مشروبات' } ] } });
  ok(draft, 'bulk save draft');
  const menuList = await req('GET', `/api/brands/${brandId}/menu`, { cookie: client.cookie });
  ok(menuList, 'list entered menu for 86 dropdown');
  assert.deepEqual(menuList.json.items.map((m) => m.name_ar),
    ['برجر تحكم', 'عصير برتقال', 'شاورما دجاج', 'بطاطس', 'كولا'],
    '86 dropdown source is all and exactly the entered items, in entry order');
  assert.equal(draft.json.items.length, 3);
  assert.equal(draft.json.propagation, null, 'draft not sent');
  for (const i of draft.json.items) { assert.equal(i.draft, true); assert.equal(i.platform, null); }
  const pushAll = await req('POST', `/api/brands/${brandId}/menu/push-all`, { cookie: client.cookie, body: {} });
  ok(pushAll, 'push all drafts');
  assert.equal(pushAll.json.items.length, 3);
  for (const p of APPS) assert.equal(pushAll.json.propagation[p].ok, true, 'push-all -> ' + p);
  for (const i of pushAll.json.items) {
    assert.equal(i.draft, false);
    for (const p of APPS) assert.equal(i.platform_status[p].ok, true, 'item status ' + p);
  }
  const pushAgain = await req('POST', `/api/brands/${brandId}/menu/push-all`, { cookie: client.cookie, body: {} });
  ok(pushAgain, 'push-all with no drafts');
  assert.equal(pushAgain.json.items.length, 0, 'no drafts left');

  // Bulk send directly: whole batch pushed in one call.
  const bulkSend = await req('POST', `/api/brands/${brandId}/menu/bulk`, { cookie: client.cookie,
    body: { send: true, items: [
      { name_ar: 'بيتزا مارجريتا', price: 45, category_ar: 'بيتزا' },
      { name_ar: 'سلطة سيزر', price: 28, category_ar: 'سلطات' } ] } });
  ok(bulkSend, 'bulk send');
  assert.equal(bulkSend.json.items.length, 2);
  for (const p of APPS) assert.equal(bulkSend.json.propagation[p].ok, true, 'bulk send -> ' + p);
  for (const i of bulkSend.json.items) assert.equal(i.draft, false);

  // One bad row rejects the whole batch: nothing saved.
  const dashBefore = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  const menuCount = dashBefore.json.menu.length;
  const badBulk = await req('POST', `/api/brands/${brandId}/menu/bulk`, { cookie: client.cookie,
    body: { send: true, items: [ { name_ar: 'تمام', price: 10 }, { name_ar: '', price: 5 } ] } });
  assert.equal(badBulk.status, 400, 'bad bulk row rejected');
  assert.equal(badBulk.json.index, 1, 'bad row index reported');
  const dashAfter = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  assert.equal(dashAfter.json.menu.length, menuCount, 'bad batch saved nothing');
  assert.equal((await req('POST', `/api/brands/${brandId}/menu/bulk`, { cookie: client.cookie, body: { items: [] } })).status, 400, 'empty bulk rejected');

  // Bulk send before contracting: nothing reaches any app, so items must
  // STAY draft (retryable after contracting), not be marked sent.
  const brand2Id = brand2.json.brand.id;
  const early = await req('POST', `/api/brands/${brand2Id}/menu/bulk`, { cookie: client.cookie,
    body: { send: true, items: [ { name_ar: 'منتج بدري', price: 15 } ] } });
  ok(early, 'bulk send uncontracted');
  for (const p of APPS) assert.equal(early.json.propagation[p].ok, false, 'uncontracted ' + p);
  assert.equal(early.json.items[0].draft, true, 'unreached item stays draft for retry');
  for (const p of APPS) {
    const r = await req('POST', `/api/brands/${brand2Id}/platform-accounts`, { cookie: client.cookie,
      body: { platform: p, merchant_id: 'm2-' + p, mode: 'mock', contract_status: 'not_started' } });
    ok(r, p + ' connect mock brand2');
  }
  const retry = await req('POST', `/api/brands/${brand2Id}/menu/push-all`, { cookie: client.cookie, body: {} });
  ok(retry, 'push-all retry after contracting');
  assert.equal(retry.json.items.length, 1, 'draft retried');
  for (const p of APPS) assert.equal(retry.json.propagation[p].ok, true, 'retry -> ' + p);
  assert.equal(retry.json.items[0].draft, false, 'draft cleared once all apps reached');

  // Ops settings propagate to all apps.
  const opsGet = await req('GET', `/api/brands/${brandId}/ops-config`, { cookie: client.cookie });
  ok(opsGet, 'get ops');
  assert.equal(opsGet.json.ops.auto_accept, true, 'auto-accept is the only mode by default');
  const ops = await req('POST', `/api/brands/${brandId}/ops-config`, { cookie: client.cookie,
    body: { auto_accept: false, branch_open: true, menu_sync: true } });
  ok(ops, 'save ops');
  assert.equal(ops.json.ops.auto_accept, true, 'manual acceptance attempt forced back to automatic');
  for (const p of APPS) assert.equal(ops.json.propagation[p].ok, true, 'ops -> ' + p);

  // Commission, dashboard, analytics, invoices.
  ok(await req('PATCH', `/api/brands/${brandId}/commission`, { cookie: client.cookie, body: { platform: 'jahez', rate: 15 } }), 'commission');
  const dash = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  ok(dash, 'dashboard');
  assert.equal(dash.json.offers.length, 1, 'dashboard offer');
  ok(await req('GET', `/api/brands/${brandId}/analytics?days=7`, { cookie: client.cookie }), 'analytics');
  ok(await req('GET', `/api/brands/${brandId}/invoices?days=7`, { cookie: client.cookie }), 'invoices');

  // Reports: list, generate, download.
  ok(await req('GET', `/api/brands/${brandId}/reports`, { cookie: client.cookie }), 'list reports');
  const report = await req('POST', `/api/brands/${brandId}/reports`, { cookie: client.cookie, body: {} });
  ok(report, 'generate report');
  const dl = await req('GET', `/api/brands/${brandId}/reports/${report.json.report.id}/download`, { cookie: client.cookie });
  assert.equal(dl.status, 200, 'download report');
  assert.ok(dl.text.startsWith('%PDF'), 'report is PDF');

  // POS config (mock), webhook order, push to POS, POS status callback.
  ok(await req('GET', `/api/brands/${brandId}/pos-config`, { cookie: client.cookie }), 'get pos');
  ok(await req('POST', `/api/brands/${brandId}/pos-config`, { cookie: client.cookie,
    body: { enabled: true, mode: 'mock', base_url: '', api_key: 'pos-key' } }), 'save pos');
  const keys = { hungerstation: 'hs-key', jahez: 'jz-key', keeta: 'kt-key', ninja: 'nj-key', chefz: 'cz-key', toyou: 'ty-key' };
  for (const p of APPS) {
    const hook = await req('POST', '/api/webhooks/' + p, { headers: { 'x-api-key': keys[p] },
      body: { order: { id: 'A-' + p, status: 'delivered', total: 90, merchant_id: 'm-' + p } } });
    ok(hook, p + ' webhook');
  }
  const push = await req('POST', `/api/brands/${brandId}/orders/A-jahez/push-pos`, { cookie: client.cookie, body: {} });
  ok(push, 'push pos');
  assert.equal(push.json.ok, true, 'pos mock push');
  const newHook = await req('POST', '/api/webhooks/jahez', { headers: { 'x-api-key': 'jz-key' },
    body: { order: { id: 'N-jahez', status: 'new', total: 55, merchant_id: 'm-jahez' } } });
  ok(newHook, 'new-order webhook auto-accepted');
  const dashAuto = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  assert.equal(dashAuto.json.order_alerts.find((a) => a.id === 'N-jahez')?.status, 'accepted',
    'incoming new order is accepted immediately, never waiting for staff');
  const posHook = await req('POST', '/api/webhooks/pos', { headers: { 'x-tahakkum-pos-key': 'pos-key' },
    body: { brand_id: brandId, platform_order_id: 'A-jahez', status: 'ready' } });
  ok(posHook, 'pos webhook');

  // Order alerts per app with toggles: cancelled jahez alert off, new keeta off.
  const cancelHook = await req('POST', '/api/webhooks/jahez', { headers: { 'x-api-key': 'jz-key' },
    body: { order: { id: 'C-jahez', status: 'cancelled', total: 40, merchant_id: 'm-jahez' } } });
  ok(cancelHook, 'cancelled webhook');
  let dashAlerts = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  assert.ok(dashAlerts.json.order_alerts.some((a) => a.id === 'C-jahez' && a.kind === 'cancelled'), 'cancelled alert on by default');
  assert.ok(dashAlerts.json.order_alerts.some((a) => a.platform === 'keeta' && a.kind === 'new'), 'new alert on by default');
  const alertOps = await req('POST', `/api/brands/${brandId}/ops-config`, { cookie: client.cookie,
    body: { alerts: { jahez: { cancelled: false }, keeta: { new: false } } } });
  ok(alertOps, 'toggle alerts');
  assert.equal(alertOps.json.ops.alerts.jahez.cancelled, false);
  assert.equal(alertOps.json.ops.alerts.jahez.new, true, 'other toggle preserved');
  assert.equal(alertOps.json.ops.alerts.keeta.new, false);
  dashAlerts = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  assert.equal(dashAlerts.json.order_alerts.some((a) => a.id === 'C-jahez'), false, 'cancelled alert toggled off');
  assert.equal(dashAlerts.json.order_alerts.some((a) => a.platform === 'keeta' && a.kind === 'new'), false, 'new alert toggled off');
  assert.ok(dashAlerts.json.order_alerts.some((a) => a.platform === 'jahez' && a.kind === 'new'), 'jahez new alert still on');
  const alertBack = await req('POST', `/api/brands/${brandId}/ops-config`, { cookie: client.cookie,
    body: { alerts: { jahez: { cancelled: true }, keeta: { new: true } } } });
  ok(alertBack, 'toggle alerts back on');
  dashAlerts = await req('GET', `/api/brands/${brandId}/dashboard`, { cookie: client.cookie });
  assert.ok(dashAlerts.json.order_alerts.some((a) => a.id === 'C-jahez'), 'cancelled alert back on');

  // Unlink one app; legacy routes stay gone.
  ok(await req('DELETE', `/api/brands/${brandId}/platform-accounts/${accountIds.chefz}`, { cookie: client.cookie }), 'unlink app');
  assert.equal((await req('GET', `/api/brands/${brandId}/import-orders`, { cookie: client.cookie })).status, 404, 'no import route');

  // Owner: sync jobs, license actions, reset, delete a throwaway merchant.
  ok(await req('GET', '/api/admin/sync-jobs', { cookie: owner.cookie }), 'sync jobs');
  ok(await req('PATCH', `/api/admin/merchants/${merchantId}/license`, { cookie: owner.cookie, body: { action: 'renew', days: 30 } }), 'renew license');
  const temp = await req('POST', '/api/admin/merchants', { cookie: owner.cookie,
    body: { restaurant_name: 'مؤقت', email: 'temp@test.local', password: 'temp-test-pass-1', license_days: 30, max_brands: 1 } });
  ok(temp, 'create temp merchant');
  const tempId = temp.json.merchant.id;
  ok(await req('PATCH', `/api/admin/merchants/${tempId}/license`, { cookie: owner.cookie, body: { action: 'suspend' } }), 'suspend');
  ok(await req('PATCH', `/api/admin/merchants/${tempId}/license`, { cookie: owner.cookie, body: { action: 'activate' } }), 'activate');
  const reset = await req('POST', `/api/admin/merchants/${tempId}/reset-password`, { cookie: owner.cookie, body: {} });
  ok(reset, 'reset password');
  assert.ok(reset.json.generated_password, 'generated password returned once');
  ok(await req('DELETE', `/api/admin/merchants/${tempId}`, { cookie: owner.cookie }), 'delete merchant');

  // Password change + logout + relogin.
  const changed = await req('POST', '/api/me/password', { cookie: client.cookie,
    body: { currentPassword: 'client-test-pass-1', newPassword: 'client-test-pass-2' } });
  ok(changed, 'change password');
  const client2 = await req('POST', '/api/login', { body: { email: 'client@test.local', password: 'client-test-pass-2', terms_accepted: true } });
  ok(client2, 'relogin new password');
  ok(await req('POST', '/api/logout', { cookie: client2.cookie, body: {} }), 'logout');
  console.log('actions tests passed: every command/action verified, offer/menu/ops propagated to all six mock apps');
} finally {
  server.kill('SIGTERM');
}
