// Inventory: manager enters quantity per menu product; incoming orders
// deduct it, cancellations restore it, and a low-stock alert fires before
// the product runs out. Deduction is idempotent per order: the same order
// arriving again via webhook retry or API polling never deducts twice.
const isCancelled = (o) => /(cancel|reject|refund|fail)/.test(String(o?.status || '').toLowerCase());
const normName = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function parseStockFields(body = {}) {
    // Returns { patch } or { error }. Absent fields stay absent (untracked
    // products keep stock_quantity = null and never alert).
    const patch = {};
    const qty = (v) => {
        if (v === null || v === '') return null;
        const n = Number(v);
        return Number.isInteger(n) && n >= 0 && n <= 1000000 ? n : undefined;
    };
    if ('stock_quantity' in body) {
        const n = qty(body.stock_quantity);
        if (n === undefined) return { error: 'bad_stock_quantity' };
        patch.stock_quantity = n;
    }
    if ('low_stock_threshold' in body) {
        const n = qty(body.low_stock_threshold);
        if (n === undefined) return { error: 'bad_low_stock_threshold' };
        patch.low_stock_threshold = n;
    }
    if ('low_stock_alert_enabled' in body) patch.low_stock_alert_enabled = body.low_stock_alert_enabled !== false;
    return { patch };
}

export function inventoryState(item) {
    const tracked = item && item.stock_quantity !== null && item.stock_quantity !== undefined;
    const remaining = tracked ? Number(item.stock_quantity) : null;
    const threshold = item?.low_stock_threshold ?? 5;
    const alertEnabled = item?.low_stock_alert_enabled !== false;
    return {
        tracked, remaining, threshold, alert_enabled: alertEnabled,
        low: tracked && remaining > 0 && remaining <= threshold,
        out: tracked && remaining <= 0,
        alert: tracked && alertEnabled && remaining <= threshold,
    };
}

export function lowStockAlerts(store, brandId) {
    return store.find('menu_items', (m) => m.brand_id === brandId)
        .map((m) => ({ item: m, state: inventoryState(m) }))
        .filter(({ state }) => state.alert)
        .sort((a, b) => a.state.remaining - b.state.remaining)
        .map(({ item, state }) => ({
            menu_item_id: item.id, name_ar: item.name_ar, category_ar: item.category_ar || 'عام',
            remaining: state.remaining, threshold: state.threshold,
            kind: state.out ? 'out_of_stock' : 'low_stock',
        }));
}

function matchMenuItem(store, brandId, line) {
    const items = store.find('menu_items', (m) => m.brand_id === brandId);
    const ids = [line.menu_item_id, line.product_id, line.item_id, line.sku, line.external_id]
        .filter((v) => v !== undefined && v !== null && v !== '').map(String);
    if (ids.length) {
        const byId = items.find((m) => ids.includes(String(m.id)) || (m.sku && ids.includes(String(m.sku))));
        if (byId) return byId;
    }
    const name = normName(line.name_ar || line.name || line.title);
    if (name) return items.find((m) => normName(m.name_ar) === name) || null;
    return null;
}

// Apply (or reverse) an order's inventory effect exactly once. Call after
// the order row exists and its items are known. Demo/mock orders and
// cancelled orders never hold stock; a cancellation restores what was taken.
export function applyOrderInventory(store, order, lines) {
    if (!order || order.demo === true) return { applied: false, changes: [] };
    const shouldHold = !isCancelled(order);
    const holds = order.inventory_applied === true;
    if (shouldHold === holds) return { applied: false, changes: [] };
    // Prefer the lines saved on first sight; later payloads may omit items.
    let rows = store.find('order_items', (it) => it.order_id === order.id);
    if (!rows.length && Array.isArray(lines) && lines.length) {
        for (const line of lines) {
            const qty = Math.max(0, Math.floor(Number(line.quantity ?? line.qty ?? line.count ?? 1)) || 0);
            if (!qty) continue;
            const item = matchMenuItem(store, order.brand_id, line);
            rows.push(store.insert('order_items', {
                order_id: order.id, brand_id: order.brand_id,
                menu_item_id: item ? item.id : null,
                name_ar: String(line.name_ar || line.name || line.title || (item ? item.name_ar : '')).trim(),
                quantity: qty, price: Math.max(0, Number(line.price ?? line.unit_price ?? (item ? item.price : 0)) || 0),
            }));
        }
    }
    if (shouldHold && !rows.length) return { applied: false, changes: [], reason: 'no_items_yet' };
    const sign = shouldHold ? -1 : 1;
    const changes = [];
    for (const row of rows) {
        if (!row.menu_item_id) continue;
        const item = store.one('menu_items', (m) => m.id === row.menu_item_id && m.brand_id === order.brand_id);
        if (!item || item.stock_quantity === null || item.stock_quantity === undefined) continue;
        const before = Number(item.stock_quantity);
        // Restore only what was actually deducted. If an order asked for
        // more than stock, clamping at zero then restoring the full qty
        // would invent inventory on cancellation.
        const move = shouldHold ? Math.min(before, Number(row.quantity || 0)) : Number(row.inventory_deducted ?? row.quantity ?? 0);
        const after = Math.max(0, before + sign * move);
        store.update('order_items', row.id, { inventory_deducted: shouldHold ? move : 0 });
        const patch = { stock_quantity: after, stock_updated_at: new Date().toISOString() };
        if (after === 0 && item.available !== false) { patch.available = false; patch.stock_auto_unavailable = true; }
        if (after > 0 && item.stock_auto_unavailable) { patch.available = true; patch.stock_auto_unavailable = false; }
        store.update('menu_items', item.id, patch);
        changes.push({ menu_item_id: item.id, name_ar: item.name_ar, before, after,
            availability_changed: patch.available !== undefined && patch.available !== item.available,
            available: patch.available !== undefined ? patch.available : item.available,
            ...inventoryState({ ...item, ...patch }) });
    }
    store.update('orders', order.id, { inventory_applied: shouldHold, inventory_at: new Date().toISOString() });
    return { applied: true, changes };
}
