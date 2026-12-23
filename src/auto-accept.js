// Order acceptance is automatic only (owner directive 2026-12-23):
// staff never accept orders manually, so there is no manual mode anywhere.
// Every incoming order is accepted the moment Tahakkum sees it, before it
// is pushed to the POS/cashier.
export function autoAcceptedStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return (!s || s === 'new' || s === 'pending') ? 'accepted' : status;
}

export function enforceAutoAcceptOps(ops = {}) {
    return { ...(ops || {}), auto_accept: true };
}

// Migrate existing data on boot: every brand's ops settings become
// auto-accept, and any real order still waiting as new/pending is accepted
// now instead of waiting for an employee. Idempotent.
export function migrateAutoAccept(store) {
    const counts = { brands: 0, orders: 0 };
    for (const brand of store.data.brands || []) {
        if (brand.ops_config?.auto_accept !== true) {
            store.update('brands', brand.id, { ops_config: enforceAutoAcceptOps(brand.ops_config) });
            counts.brands += 1;
        }
    }
    for (const order of store.data.orders || []) {
        if (order.demo === true) continue;
        const next = autoAcceptedStatus(order.status);
        if (next !== order.status) {
            store.update('orders', order.id, {
                status: next,
                auto_accepted_at: order.auto_accepted_at || new Date().toISOString(),
            });
            counts.orders += 1;
        }
    }
    return counts;
}
