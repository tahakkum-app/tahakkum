// POS / cashier integration. Tahakkum receives delivery-app orders via API,
// pushes each new order to the restaurant POS, and accepts status callbacks.
// Live mode needs the POS vendor contract: base URL + API key + confirmed
// paths. Mock mode records the push locally with no network call.
import { decryptSecret } from './vault.js';
import { autoAcceptedStatus } from './auto-accept.js';

export function posConfig(brand) {
  const c = brand?.pos_config || {};
  return { enabled: !!c.enabled, mode: c.mode === 'mock' ? 'mock' : 'live',
    base_url: String(c.base_url || '').replace(/\/$/, ''),
    orders_path: c.orders_path || '/orders', status_path: c.status_path || '/orders/{id}/status' };
}
export async function pushOrderToPos(store, brand, order, { fetchImpl = fetch } = {}) {
  // Acceptance is automatic only: the cashier always receives an accepted
  // order, never one waiting for an employee to accept it.
  const acceptedStatus = autoAcceptedStatus(order.status);
  if (acceptedStatus !== order.status) {
    const auto_accepted_at = order.auto_accepted_at || new Date().toISOString();
    store.update('orders', order.id, { status: acceptedStatus, auto_accepted_at });
    order = { ...order, status: acceptedStatus, auto_accepted_at };
  }
  const cfg = posConfig(brand);
  if (!cfg.enabled) return { ok: false, reason: 'pos_disabled' };
  // Idempotent: webhook retries / polling updates must not create a second
  // cashier order. A failed push (pos_http_*/pos_unreachable) may retry.
  if (order.pos_pushed_at && ['sent', 'sent_mock'].includes(order.pos_status)) {
    return { ok: true, duplicate: true, mock: order.pos_status === 'sent_mock', pos_order_id: order.pos_order_id || '' };
  }
  if (cfg.mode === 'mock') {
    const pos_order_id = `POS-MOCK-${order.platform}-${order.platform_order_id}`;
    store.update('orders', order.id, { pos_status: 'sent_mock', pos_order_id, pos_pushed_at: new Date().toISOString() });
    return { ok: true, mock: true, pos_order_id };
  }
  if (!cfg.base_url || !brand.pos_vault_ref) return { ok: false, reason: 'pos_not_configured' };
  try {
    const apiKey = decryptSecret(brand.pos_vault_ref);
    const items = Array.isArray(order.items) && order.items.length ? order.items
      : store.find('order_items', (it) => it.order_id === order.id).map((it) => ({ name_ar: it.name_ar, quantity: it.quantity, price: it.price, menu_item_id: it.menu_item_id }));
    const res = await fetchImpl(cfg.base_url + (cfg.orders_path.startsWith('/') ? cfg.orders_path : '/' + cfg.orders_path), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ source: 'tahakkum', platform: order.platform,
        platform_order_id: order.platform_order_id, status: order.status, auto_accept: true,
        gross: order.gross, net: order.net, placed_at: order.placed_at, items }) });
    if (!res.ok) { store.update('orders', order.id, { pos_status: `pos_http_${res.status}` }); return { ok: false, reason: `pos_http_${res.status}` }; }
    const body = await res.json().catch(() => ({}));
    const pos_order_id = String(body.id || body.order_id || body.pos_order_id || '');
    store.update('orders', order.id, { pos_status: 'sent', pos_order_id, pos_pushed_at: new Date().toISOString() });
    return { ok: true, pos_order_id };
  } catch { store.update('orders', order.id, { pos_status: 'pos_unreachable' }); return { ok: false, reason: 'pos_unreachable' }; }
}
export const POS_STATUSES = ['accepted','preparing','ready','picked_up','delivered','cancelled','rejected'];
