// Tahakkum API + static host. Node stdlib only (no npm install needed for the skeleton).
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './store.js';
import { encryptSecret, decryptSecret, hashPassword, verifyPassword, randomToken } from './vault.js';
import { seed, seedCatalog } from './seed.js';
import { startScheduler } from './scheduler.js';
import { PLATFORMS, API_PLATFORMS, CONTRACT_STATUSES, getConnector, normalizeOrder } from './connectors/index.js';
import { generateWeeklyReport, previousWeekRange } from './report.js';
import { pushOrderToPos, posConfig, POS_STATUSES } from './pos.js';
import { parseStockFields, inventoryState, lowStockAlerts, applyOrderInventory } from './inventory.js';
import { propagateToApps, propagateInventoryAvailability } from './propagate.js';
import { autoAcceptedStatus, enforceAutoAcceptOps, migrateAutoAccept } from './auto-accept.js';

const DATA_DIR = process.env.DATA_DIR || new URL('../data', import.meta.url).pathname;
const PORT = Number(process.env.PORT || 8080);
const PUBLIC_DIR = new URL('../public', import.meta.url).pathname;
// Build version = hash of the shipped page, so any deploy that changes
// the UI changes the version and open tabs reload themselves once.
const BUILD_VERSION = (() => {
    try { return crypto.createHash('sha256').update(fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'))).digest('hex').slice(0, 16); }
    catch { return 'dev'; }
})();
const NO_CACHE_HEADERS = {
    'cache-control': 'no-store, no-cache, must-revalidate, max-age=0',
    pragma: 'no-cache',
    expires: '0',
};

console.log('[tahakkum] booting');
const store = new Store(DATA_DIR);
await store.init();
console.log('[tahakkum] store loaded');
await seed(store, { quiet: true });
// Acceptance is automatic only: migrate every brand/order still on manual.
migrateAutoAccept(store);
// Access rule: only the owner and merchant clients the owner created with
// a license may use Tahakkum. There is no self-signup, and a merchant
// login without a license is blocked (no automatic/grandfathered license).
await store.flush();
const scheduler = startScheduler(store);
const passwordChanges = new Set();
const loginAttempts = new Map();
const sessionCookie = (req, token, maxAge) => `th_session=${token}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax${(req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : ''}`;

function sameOrigin(req) {
    try {
        const proto = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
        return req.headers.origin === new URL(`${proto}://${req.headers.host}`).origin;
    } catch { return false; }
}

function parseCookies(req) {
    const out = {};
    for (const c of String(req.headers.cookie || '').split(';')) {
        const i = c.indexOf('=');
        if (i <= 0) continue;
        try { out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim()); } catch { /* ignore malformed cookie */ }
    }
    return out;
}

function currentUser(req) {
    const token = parseCookies(req).th_session;
    if (!token) return null;
    const session = store.one('sessions', (s) => s.token === token && new Date(s.expires_at) > new Date());
    if (!session) return null;
    return store.one('users', (u) => u.id === session.user_id);
}

function licenseFor(user) {
    if (!user || user.role !== 'merchant') return null;
    return store.one('licenses', (l) => l.tenant_id === user.id);
}
function licenseBlock(user) {
    if (!user || user.role !== 'merchant') return null;
    const lic = licenseFor(user);
    if (!lic) return 'license_missing';
    if (lic.status === 'suspended') return 'license_suspended';
    if (lic.expires_at && new Date(lic.expires_at) <= new Date()) return 'license_expired';
    return null;
}
function licenseBlockedBody(code, lic) {
    return {
        error: code,
        message_ar: code === 'license_expired'
            ? 'انتهى ترخيص حسابك في تحكّم. يرجى التواصل معنا لتجديد الاشتراك واستعادة إمكانية تسجيل الدخول.'
            : code === 'license_missing'
                ? 'حسابك غير مرخّص في تحكّم. يقتصر تسجيل الدخول على العملاء الذين أنشأ لهم المالك حسابًا وترخيصًا.'
                : 'تم إيقاف ترخيص حسابك في تحكّم مؤقتًا. يرجى التواصل معنا لمعرفة السبب وإعادة التفعيل.',
        message_en: code === 'license_expired'
            ? 'Your Tahakkum license has expired. Contact us to renew and restore access.'
            : code === 'license_missing'
                ? 'Your account is not licensed in Tahakkum. Access is limited to clients for whom the owner has created an account and license.'
                : 'Your Tahakkum license is currently suspended. Contact us to reactivate it.',
        expires_at: lic ? lic.expires_at : null,
    };
}
function publicLicense(lic) {
    if (!lic) return null;
    const { id, tenant_id, ...rest } = lic;
    return { ...rest, max_brands: null, state: lic.status === 'suspended' ? 'suspended'
        : (lic.expires_at && new Date(lic.expires_at) <= new Date() ? 'expired' : 'active') };
}
// Client password recovery: single-use, expiring reset tokens. Only the
// SHA-256 hash is stored; the raw token travels in the reset link (email
// when configured, or a link the owner generates and hands to the client).
const RESET_TTL_MS = 30 * 60 * 1000;
const forgotAttempts = new Map();
function hashResetToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex');
}
function createPasswordReset(user, source) {
    // A new request supersedes every earlier unused link for this client.
    for (const r of store.find('password_resets', (x) => x.user_id === user.id && !x.used_at)) {
        store.update('password_resets', r.id, { used_at: new Date().toISOString(), superseded: true });
    }
    const token = crypto.randomBytes(32).toString('base64url');
    const row = store.insert('password_resets', {
        user_id: user.id, token_hash: hashResetToken(token), source,
        expires_at: new Date(Date.now() + RESET_TTL_MS).toISOString(), used_at: null,
    });
    return { token, expires_at: row.expires_at };
}
function pendingPasswordReset(userId) {
    return store.find('password_resets', (x) => x.user_id === userId && !x.used_at
        && new Date(x.expires_at) > new Date())
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null;
}
function publicBaseUrl(req) {
    if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
    const host = String(req.headers.host || '');
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return `http://${host}`;
    return 'https://tahakkum.onrender.com';
}
async function sendPasswordResetEmail(req, user, token, expiresAt) {
    const resetUrl = `${publicBaseUrl(req)}/?reset_token=${encodeURIComponent(token)}`;
    const subject = 'استعادة كلمة مرور حساب تحكّم';
    const text = `لقد طلبت استعادة كلمة مرور حسابك في تحكّم.\nاستخدم الرابط التالي لتعيين كلمة مرور جديدة (صالح لمدة 30 دقيقة ويُستخدم مرة واحدة):\n${resetUrl}\nإذا لم تطلب استعادة كلمة المرور، يرجى تجاهل هذه الرسالة.`;
    try {
        if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) {
            const r = await fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
                body: JSON.stringify({ from: process.env.MAIL_FROM, to: [user.email], subject, text }),
                signal: AbortSignal.timeout(10000),
            });
            return r.ok;
        }
        if (process.env.MAIL_WEBHOOK_URL) {
            const r = await fetch(process.env.MAIL_WEBHOOK_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json',
                    ...(process.env.MAIL_WEBHOOK_KEY ? { authorization: `Bearer ${process.env.MAIL_WEBHOOK_KEY}` } : {}) },
                body: JSON.stringify({ to: user.email, subject, text, reset_url: resetUrl, expires_at: expiresAt }),
                signal: AbortSignal.timeout(10000),
            });
            return r.ok;
        }
    } catch { /* owner-visible fallback below still applies */ }
    return false;
}
function isPrivateApiUrl(raw) {
    try {
        const u = new URL(raw);
        const h = u.hostname.toLowerCase();
        if (h === 'localhost' || h.endsWith('.local') || h === '::1' || h === '[::1]') return true;
        const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
        if (!m) return false;
        const [a, b] = [Number(m[1]), Number(m[2])];
        return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 169 && b === 254);
    } catch { return true; }
}
function brandTenantBlocked(brandId) {
    const b = store.one('brands', (x) => x.id === brandId);
    if (!b) return false;
    const tenant = store.one('users', (u) => u.id === b.tenant_id);
    return !!licenseBlock(tenant);
}

function send(res, code, body, headers = {}) {
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(code, { 'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'same-origin', ...NO_CACHE_HEADERS, ...headers });
    res.end(payload);
}

async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 1e6) throw Object.assign(new Error('body_too_large'), { status: 413, code: 'body_too_large' });
        chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    if (!raw) return {};
    try { return JSON.parse(raw); }
    catch { throw Object.assign(new Error('bad_json'), { status: 400, code: 'bad_json' }); }
}

// Saudi time (UTC+3, no DST): all "today" / daily buckets use the Riyadh calendar day.
const RIYADH_MS = 3 * 3600000;
const dayKey = (t) => new Date(new Date(t).getTime() + RIYADH_MS).toISOString().slice(0, 10);
// Single cancelled definition everywhere (dashboard + analytics): platforms
// spell it both 'cancelled' and 'canceled'; exact-match checks counted the
// latter as completed sales.
const orderStatus = (o) => String(o?.status || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const isCancelled = (o) => /(cancel|reject|refund|fail)/.test(orderStatus(o));
// Only delivered/completed orders are sales. Accepted/preparing/ready are
// active orders: visible in operations, never counted as completed revenue.
const isCompleted = (o) => ['completed', 'delivered', 'taken'].includes(orderStatus(o));
const isActiveOrder = (o) => !isCancelled(o) && !isCompleted(o);
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
function commissionMath(gross, rate) {
    if (rate === undefined || rate === null || rate === '') return { commission_pct: null, commission_amount: null, net: null };
    const pct = Number(rate);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { commission_pct: null, commission_amount: null, net: null };
    const commission_amount = money(gross * pct / 100);
    return { commission_pct: pct, commission_amount, net: money(gross - commission_amount) };
}

function alertSettings(brand) {
    const saved = brand?.ops_config?.alerts || {};
    return Object.fromEntries(PLATFORMS.map((p) => [p, {
        new: saved[p]?.new !== false,
        cancelled: saved[p]?.cancelled !== false,
    }]));
}
function orderAlerts(brandId, brand) {
    const settings = alertSettings(brand);
    return store.find('orders', (o) => o.brand_id === brandId && o.demo !== true)
        .filter((o) => {
            const kind = isCancelled(o) ? 'cancelled' : 'new';
            return settings[o.platform]?.[kind] !== false;
        })
        .sort((a, b) => String(b.placed_at).localeCompare(String(a.placed_at)))
        .slice(0, 30)
        .map((o) => ({ id: o.platform_order_id, platform: o.platform,
            kind: isCancelled(o) ? 'cancelled' : 'new', status: o.status,
            gross: o.gross, at: o.placed_at }));
}
function brandDashboard(brandId) {
    // Data-trust rule: demo orders NEVER enter headline totals. They are
    // reported separately (demo_today / per-platform demo_*) and labelled.
    const orders = store.find('orders', (o) => o.brand_id === brandId);
    const real = orders.filter((o) => o.demo !== true);
    const demo = orders.filter((o) => o.demo === true);
    const brand = store.one('brands', (b) => b.id === brandId) || {};
    const rates = brand.commission_rates || {};
    const nowMs = Date.now();
    const todayKey = dayKey(nowMs);
    const weekKeys = [];
    for (let i = 6; i >= 0; i--) weekKeys.push(dayKey(nowMs - i * 86400000));
    const today = real.filter((o) => dayKey(o.placed_at) === todayKey);
    const todayOk = today.filter(isCompleted);
    const todayActive = today.filter(isActiveOrder);
    const todayCanc = today.filter(isCancelled);
    const demoToday = demo.filter((o) => dayKey(o.placed_at) === todayKey && isCompleted(o));
    const byPlatform = {};
    for (const p of PLATFORMS) {
        const po = todayOk.filter((o) => o.platform === p);
        const poCanc = todayCanc.filter((o) => o.platform === p);
        const demoPo = demoToday.filter((o) => o.platform === p);
        const week = real.filter((o) => o.platform === p && isCompleted(o) && weekKeys.includes(dayKey(o.placed_at)));
        const series = [];
        for (const key of weekKeys) {
            const thatDay = week.filter((o) => dayKey(o.placed_at) === key);
            series.push({ day: key.slice(5), orders: thatDay.length, gross: Math.round(thatDay.reduce((s, o) => s + o.gross, 0) * 100) / 100 });
        }
        const cancelled = real.filter((o) => o.platform === p && isCancelled(o) && Date.now() - new Date(o.placed_at) < 180 * 86400000);
        cancelled.sort((a, b) => String(b.placed_at).localeCompare(String(a.placed_at)));
        const demoCancelled = demo.filter((o) => o.platform === p && isCancelled(o)).length;
        byPlatform[p] = {
            orders: po.length,
            gross: Math.round(po.reduce((s, o) => s + o.gross, 0) * 100) / 100,
            // Today's cancellations per app (real only), so a bad day is
            // visible immediately instead of only in the 7-day analytics.
            today_cancelled: poCanc.length,
            today_all: po.length + poCanc.length,
            today_cancel_rate: (po.length + poCanc.length) ? Math.round((poCanc.length / (po.length + poCanc.length)) * 10000) / 100 : 0,
            today_cancelled_gross: Math.round(poCanc.reduce((s, o) => s + o.gross, 0) * 100) / 100,
            demo: demoPo.length > 0 || demoCancelled > 0,
            demo_orders: demoPo.length,
            demo_gross: Math.round(demoPo.reduce((s, o) => s + o.gross, 0) * 100) / 100,
            week_orders: week.length,
            week_gross: Math.round(week.reduce((s, o) => s + o.gross, 0) * 100) / 100,
            series,
            cancelled: {
                count: cancelled.length,
                gross: Math.round(cancelled.reduce((s, o) => s + o.gross, 0) * 100) / 100,
                demo: false,
                demo_count: demoCancelled,
                recent: cancelled.slice(0, 5).map((o) => ({ id: o.platform_order_id, gross: o.gross, date: dayKey(o.placed_at) })),
            },
        };
    }
    // Net is only shown when it is explainable: computed from the commission
    // rate the merchant entered per app. Apps without a rate are excluded
    // and flagged (net_partial) instead of assuming a hidden 18%.
    let net = 0, netKnownApps = 0, appsWithSales = 0;
    for (const p of PLATFORMS) {
        const v = byPlatform[p];
        if (v.gross <= 0) continue;
        appsWithSales++;
        const cm = commissionMath(v.gross, rates[p]);
        if (cm.net !== null) { net += cm.net; netKnownApps++; }
    }
    return {
        commission_rates: rates,
        today_orders: todayOk.length,
        today_gross: Math.round(todayOk.reduce((s, o) => s + o.gross, 0) * 100) / 100,
        today_net: netKnownApps ? Math.round(net * 100) / 100 : null,
        net_partial: netKnownApps < appsWithSales,
        net_known_apps: netKnownApps,
        net_apps_with_sales: appsWithSales,
        today_active: todayActive.length,
        today_cancelled: todayCanc.length,
        today_all: today.length,
        today_cancel_rate: today.length ? Math.round((todayCanc.length / today.length) * 10000) / 100 : 0,
        today_cancelled_gross: Math.round(todayCanc.reduce((s, o) => s + o.gross, 0) * 100) / 100,
        demo_today: {
            orders: demoToday.length,
            gross: Math.round(demoToday.reduce((s, o) => s + o.gross, 0) * 100) / 100,
        },
        has_real_today: today.length > 0,
        by_platform: byPlatform,
        menu: store.find('menu_items', (m) => m.brand_id === brandId),
        offers: store.find('offers', (o) => o.brand_id === brandId),
        alert_settings: alertSettings(brand),
        order_alerts: orderAlerts(brandId, brand),
        inventory_alerts: lowStockAlerts(store, brandId),
        pos_failed_orders: real.filter((o) => o.pos_status && !['sent', 'sent_mock'].includes(o.pos_status)
            && !['accepted','preparing','ready','picked_up','delivered','completed'].includes(orderStatus(o)))
            .sort((a, b) => String(b.placed_at).localeCompare(String(a.placed_at))).slice(0, 20)
            .map((o) => ({ id: o.id, platform_order_id: o.platform_order_id, platform: o.platform, status: o.status, pos_status: o.pos_status, gross: o.gross, at: o.placed_at })),
        demo: demo.length > 0,
    };
}


// Validate one menu product body (single or bulk row). Returns {error} or
// {fields} ready to insert (brand/platform/draft added by caller).
function validateMenuItem(body) {
    const { name_ar, price, category_ar, description_ar, image_url, available } = body || {};
    if (!name_ar || !String(name_ar).trim()) return { error: 'name_required' };
    if (String(name_ar).trim().length > 160) return { error: 'name_too_long' };
    const priceNum = Number(price);
    if (price === '' || price === null || price === undefined || !Number.isFinite(priceNum) || priceNum < 0 || priceNum > 1000000) return { error: 'bad_price' };
    const img = String(image_url || '').trim();
    if (img && !/^https?:\/\//i.test(img)) return { error: 'bad_image_url' };
    const stock = parseStockFields(body || {});
    if (stock.error) return { error: stock.error };
    return { fields: {
        stock_quantity: null, low_stock_threshold: 5, low_stock_alert_enabled: true, ...stock.patch,
        available: !(available === false || available === 'false' || available === 0),
        ...(stock.patch.stock_quantity === 0 ? { available: false, stock_auto_unavailable: true } : {}),
        name_ar: String(name_ar).trim(), price: priceNum,
        category_ar: String(category_ar || '').trim().slice(0, 80) || 'عام',
        description_ar: String(description_ar || '').trim().slice(0, 500),
        image_url: img,
        demo: false, source: 'tahakkum',
    } };
}

const r2 = (n) => Math.round(n * 100) / 100;
// All-apps analytics for the dashboard / sales / operations / orders sections.
function brandAnalytics(brandId, days, platformFilter, statusFilter, search) {
    const brand = store.one('brands', (b) => b.id === brandId) || {};
    const rates = brand.commission_rates || {};
    const accounts = store.find('platform_accounts', (a) => a.brand_id === brandId);
    const nowMs = Date.now();
    const keys = [];
    for (let i = days - 1; i >= 0; i--) keys.push(dayKey(nowMs - i * 86400000));
    const inWindow = store.find('orders', (o) => o.brand_id === brandId && keys.includes(dayKey(o.placed_at)));
    const all = inWindow.filter((o) => o.demo !== true);
    const demoAll = inWindow.filter((o) => o.demo === true);
    const per = {};
    for (const p of PLATFORMS) {
        const po = all.filter((o) => o.platform === p);
        const demoPo = demoAll.filter((o) => o.platform === p);
        const ok = po.filter(isCompleted);
        const canc = po.filter(isCancelled);
        const active = po.filter(isActiveOrder);
        const acc = accounts.find((a) => a.platform === p);
        const rate = rates[p];
        const hasRate = rate !== undefined && rate !== null && rate !== '';
        const gross = r2(ok.reduce((s, o) => s + o.gross, 0));
        let source = 'not_connected';
        if (po.length) source = 'real';
        else if (demoPo.length) source = 'demo';
        else if (acc) source = acc.status === 'active' && !acc.last_error ? 'real_no_orders' : 'connected_not_working';
        // Sync health: stale when an account that should be pulling has had
        // no successful API sync for over 48 hours.
        const lastOk = acc ? (acc.last_success_at || (acc.status === 'active' && !acc.last_error ? acc.last_sync_at : null)) : null;
        const staleHours = acc && acc.status !== 'needs_setup' && acc.status !== 'invalid_credentials'
            ? (lastOk ? Math.floor((Date.now() - new Date(lastOk).getTime()) / 3600000) : null) : null;
        const hours = Array(24).fill(0);
        for (const o of ok) hours[new Date(new Date(o.placed_at).getTime() + RIYADH_MS).getUTCHours()]++;
        per[p] = {
            source, account_status: acc ? acc.status : null, last_error: acc ? acc.last_error || null : null,
            last_sync_at: acc ? acc.last_sync_at || null : null,
            last_success_at: lastOk || null,
            sync_stale: staleHours !== null && staleHours > 48,
            sync_stale_hours: staleHours,
            demo_orders: demoPo.filter(isCompleted).length,
            demo_gross: r2(demoPo.filter(isCompleted).reduce((s2, o) => s2 + o.gross, 0)),
            orders: ok.length, active: active.length, cancelled: canc.length, gross,
            cancelled_gross: r2(canc.reduce((s, o) => s + o.gross, 0)),
            ...commissionMath(gross, rate),
            avg_order: ok.length ? r2(gross / ok.length) : 0,
            cancel_rate: po.length ? r2((canc.length / po.length) * 100) : 0,
            hours,
        };
    }
    const series = keys.map((k) => {
        const row = { day: k, orders: 0, gross: 0 };
        for (const p of PLATFORMS) row[p] = 0;
        for (const o of all) if (dayKey(o.placed_at) === k && isCompleted(o)) { row.orders++; row.gross += o.gross; row[o.platform] += o.gross; }
        row.gross = r2(row.gross);
        for (const p of PLATFORMS) row[p] = r2(row[p]);
        return row;
    });
    const ok = all.filter(isCompleted);
    const gross = r2(ok.reduce((s, o) => s + o.gross, 0));
    // Previous equal-length period, for at-a-glance comparison.
    const prevKeys = [];
    for (let i = days * 2 - 1; i >= days; i--) prevKeys.push(dayKey(nowMs - i * 86400000));
    const prev = store.find('orders', (o) => o.brand_id === brandId && o.demo !== true && prevKeys.includes(dayKey(o.placed_at)));
    const prevOk = prev.filter(isCompleted);
    const prevGross = r2(prevOk.reduce((s2, o) => s2 + o.gross, 0));
    const pctChange = (cur, old) => old > 0 ? r2(((cur - old) / old) * 100) : null;
    const previous = {
        from: prevKeys[0], to: prevKeys[prevKeys.length - 1],
        orders: prevOk.length, gross: prevGross,
        cancelled: prev.length - prevOk.length,
        cancel_rate: prev.length ? r2(((prev.length - prevOk.length) / prev.length) * 100) : 0,
        orders_change_pct: pctChange(ok.length, prevOk.length),
        gross_change_pct: pctChange(gross, prevGross),
    };
    const nets = PLATFORMS.map((p) => per[p].net);
    const wd = Array(7).fill(0);
    for (const o of ok) wd[new Date(new Date(o.placed_at).getTime() + RIYADH_MS).getUTCDay()]++;
    const hours = Array(24).fill(0);
    for (const p of PLATFORMS) per[p].hours.forEach((n, i) => { hours[i] += n; });
    const byStatus = {};
    for (const o of all) byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    let list = all.slice();
    if (platformFilter) list = list.filter((o) => o.platform === platformFilter);
    if (statusFilter === 'cancelled') list = list.filter(isCancelled);
    else if (statusFilter === 'completed') list = list.filter(isCompleted);
    else if (statusFilter === 'active') list = list.filter(isActiveOrder);
    if (search) { const q = String(search).toLowerCase(); list = list.filter((o) => String(o.platform_order_id || '').toLowerCase().includes(q) || String(o.platform || '').includes(q)); }
    list.sort((a, b) => String(b.placed_at).localeCompare(String(a.placed_at)));
    // Customers: anonymous counts only (hashed ids). New = first order we hold for this brand falls in the window.
    const brandOrders = store.find('orders', (o) => o.brand_id === brandId && o.demo !== true && isCompleted(o));
    const firstSeen = new Map();
    for (const o of brandOrders) {
        if (!o.customer_hash) continue;
        const t0 = new Date(o.placed_at).getTime();
        if (!firstSeen.has(o.customer_hash) || t0 < firstSeen.get(o.customer_hash)) firstSeen.set(o.customer_hash, t0);
    }
    const winStart = new Date(keys[0] + 'T00:00:00+03:00').getTime();
    const inWin = ok.filter((o) => o.customer_hash && !o.demo);
    const custMap = new Map();
    for (const o of inWin) custMap.set(o.customer_hash, (custMap.get(o.customer_hash) || 0) + 1);
    let newC = 0, retC = 0, repeat = 0;
    for (const [h, n] of custMap) { if (firstSeen.get(h) >= winStart) newC++; else retC++; if (n > 1) repeat++; }
    const realOrders = ok.length;
    const customers = {
        covered_orders: inWin.length, real_orders: realOrders,
        unique: custMap.size, new: newC, returning: retC, repeat_in_period: repeat,
        history_note: 'يُعد العميل جديدًا عند أول طلب مكتمل له ضمن البيانات المستلمة في تحكّم.',
        by_platform: Object.fromEntries(PLATFORMS.map((p) => {
            const set = new Set(inWin.filter((o) => o.platform === p).map((o) => o.customer_hash));
            return [p, set.size];
        })),
    };
    // Insights: which app brings the most orders, which earns the most after
    // its commission rate, per-app profit/loss shares, and best-selling items
    // when item rows exist. Net/profit stay null without a merchant-entered
    // rate — never assumed.
    const totalNetKnown = nets.some((n) => n !== null) ? r2(nets.reduce((s2, n) => s2 + (n || 0), 0)) : null;
    const share = (v, tot) => tot > 0 ? r2((v / tot) * 100) : 0;
    const apps = PLATFORMS.map((p) => {
        const v = per[p];
        const commission = v.commission_amount;
        return {
            platform: p, orders: v.orders, cancelled: v.cancelled, gross: v.gross,
            commission_pct: v.commission_pct, commission_amount: commission,
            net: v.net, margin_pct: v.commission_pct === null ? null : r2(100 - v.commission_pct),
            avg_order: v.avg_order, cancel_rate: v.cancel_rate, cancelled_gross: v.cancelled_gross,
            orders_share_pct: share(v.orders, ok.length),
            gross_share_pct: share(v.gross, gross),
            net_share_pct: v.net === null || !totalNetKnown ? null : share(v.net, totalNetKnown),
            net_per_order: v.net === null || !v.orders ? null : r2(v.net / v.orders),
        };
    });
    const topBy = (arr, key) => {
        const cand = arr.filter((a) => a[key] !== null && a[key] > 0).sort((x, y) => y[key] - x[key]);
        return cand.length ? cand[0] : null;
    };
    const okIds = new Set(ok.map((o) => o.id));
    const itemRows = store.find('order_items', (it) => okIds.has(it.order_id));
    const itemMap = new Map();
    for (const it of itemRows) {
        const name = String(it.name || it.item_name || '').trim();
        if (!name) continue;
        const cur = itemMap.get(name) || { name, qty: 0, revenue: 0, orders: new Set() };
        cur.qty += Number(it.qty || it.quantity || 1);
        cur.revenue = r2(cur.revenue + Number(it.price || 0) * Number(it.qty || it.quantity || 1));
        cur.orders.add(it.order_id);
        itemMap.set(name, cur);
    }
    const bestSellers = [...itemMap.values()]
        .map((x) => ({ name: x.name, qty: x.qty, revenue: x.revenue, orders: x.orders.size }))
        .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 10);
    const insights = {
        top_orders_app: topBy(apps, 'orders'),
        top_gross_app: topBy(apps, 'gross'),
        top_profit_app: topBy(apps, 'net'),
        top_margin_app: topBy(apps.filter((a) => a.gross > 0), 'margin_pct'),
        worst_cancel_app: topBy(apps.filter((a) => a.orders + a.cancelled >= 5), 'cancel_rate'),
        apps: apps.slice().sort((a, b) => b.gross - a.gross),
        best_sellers: bestSellers,
        items_available: bestSellers.length > 0,
        total_net_known: totalNetKnown,
    };
    return {
        days, from: keys[0], to: keys[keys.length - 1], customers, previous, insights,
        totals: {
            orders: ok.length, active: all.filter(isActiveOrder).length, cancelled: all.filter(isCancelled).length, orders_all: all.length, gross,
            avg_order: ok.length ? r2(gross / ok.length) : 0,
            cancel_rate: all.length ? r2(((all.length - ok.length) / all.length) * 100) : 0,
            net: nets.some((n) => n !== null) ? r2(nets.reduce((s2, n) => s2 + (n || 0), 0)) : null,
            net_partial: PLATFORMS.some((p) => per[p].gross > 0 && per[p].net === null),
            net_known_apps: nets.filter((n) => n !== null).length,
        },
        demo_summary: {
            orders: demoAll.filter(isCompleted).length,
            cancelled: demoAll.filter(isCancelled).length,
            gross: r2(demoAll.filter(isCompleted).reduce((s2, o) => s2 + o.gross, 0)),
        },
        by_platform: per, series, hours, weekdays: wd, by_status: byStatus,
        orders_total: list.length,
        orders: list.slice(0, 50).map((o) => ({ id: o.platform_order_id, platform: o.platform, status: o.status, gross: o.gross, at: o.placed_at, demo: o.demo === true })),
        sections: {
            dashboard: 'ready', sales: 'ready', operations: 'ready', orders: 'ready',
            customers: inWin.length ? 'ready' : 'unavailable',
        },
    };
}

// Invoices: one statement per delivery app plus a combined statement, for a
// selectable Riyadh-calendar period. Real orders only; commission/net come
// from the rate the merchant entered (null when no rate, never assumed).
function brandInvoices(brandId, fromKey, toKey) {
    const brand = store.one('brands', (b) => b.id === brandId) || {};
    const rates = brand.commission_rates || {};
    const orders = store.find('orders', (o) => o.brand_id === brandId && o.demo !== true)
        .filter((o) => { const k = dayKey(o.placed_at); return k >= fromKey && k <= toKey; });
    const platforms = PLATFORMS.map((p) => {
        const po = orders.filter((o) => o.platform === p);
        const ok = po.filter(isCompleted);
        const canc = po.filter(isCancelled);
        const active = po.filter(isActiveOrder);
        const gross = r2(ok.reduce((s2, o) => s2 + o.gross, 0));
        return {
            platform: p, orders: ok.length, active: active.length, gross,
            ...commissionMath(gross, rates[p]),
            cancelled: canc.length, cancelled_gross: r2(canc.reduce((s2, o) => s2 + o.gross, 0)),
        };
    });
    const withSales = platforms.filter((x) => x.gross > 0);
    const known = withSales.filter((x) => x.net !== null);
    return {
        brand: { id: brand.id, name_ar: brand.name_ar, name_en: brand.name_en || '' },
        from: fromKey, to: toKey, platforms,
        totals: {
            orders: platforms.reduce((s2, x) => s2 + x.orders, 0),
            active: platforms.reduce((s2, x) => s2 + x.active, 0),
            gross: r2(platforms.reduce((s2, x) => s2 + x.gross, 0)),
            commission_amount: known.length ? r2(known.reduce((s2, x) => s2 + x.commission_amount, 0)) : null,
            net: known.length ? r2(known.reduce((s2, x) => s2 + x.net, 0)) : null,
            net_partial: known.length < withSales.length,
            cancelled: platforms.reduce((s2, x) => s2 + x.cancelled, 0),
            cancelled_gross: r2(platforms.reduce((s2, x) => s2 + x.cancelled_gross, 0)),
        },
    };
}

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const user = currentUser(req);
    try {
        if (url.pathname === '/api/login' && req.method === 'POST') {
            const { email, password, terms_accepted } = await readBody(req);
            const loginEmail = String(email || '').trim().toLowerCase().slice(0, 254);
            const attemptKey = `${loginEmail}|${req.socket.remoteAddress || ''}`;
            const nowMs = Date.now();
            const recent = (loginAttempts.get(attemptKey) || []).filter((t) => nowMs - t < 15 * 60000);
            if (recent.length >= 10) return send(res, 429, { error: 'too_many_login_attempts', message_ar: 'تم تجاوز عدد محاولات تسجيل الدخول المسموح به. يرجى الانتظار قليلًا ثم المحاولة مجددًا.' });
            const u = store.one('users', (x) => x.email === loginEmail);
            if (!u || passwordChanges.has(u.id) || !verifyPassword(password || '', u.password_hash)) {
                recent.push(nowMs); loginAttempts.set(attemptKey, recent);
                if (loginAttempts.size > 5000) loginAttempts.clear();
                return send(res, 401, { error: 'invalid_credentials' });
            }
            loginAttempts.delete(attemptKey);
            const block = licenseBlock(u);
            if (block) return send(res, 403, licenseBlockedBody(block, licenseFor(u)));
            // Dynamic terms gate on the one login link: credentials are
            // verified first. The owner opens directly and never sees the
            // terms. A verified client who has not agreed gets
            // terms_required with NO session; the page then reveals the red
            // terms, and only an agreeing retry creates the session.
            if (u.role === 'merchant' && terms_accepted !== true) {
                return send(res, 403, { error: 'terms_required', terms_required: true,
                    message_ar: 'يجب الموافقة على شروط الاستخدام قبل تسجيل الدخول.',
                    message_en: 'You must agree to the terms of use before signing in.' });
            }
            if (u.role === 'merchant') {
                const lic = licenseFor(u);
                if (lic) {
                    store.update('licenses', lic.id, { terms_accepted_at: new Date().toISOString() });
                    store.insert('audit_log', { actor: u.email, action: 'terms_accepted', tenant_id: u.id });
                }
                // Anti-sharing: one active session per client account. A new
                // login (another device/person) immediately invalidates every
                // earlier session, so the account cannot be used by two at once.
                store.remove('sessions', (x) => x.user_id === u.id);
            }
            const token = randomToken();
            store.insert('sessions', { token, user_id: u.id, user_agent: String(req.headers['user-agent'] || '').slice(0, 200), expires_at: new Date(Date.now() + 30 * 86400000).toISOString() });
            await store.flush();
            return send(res, 200, { ok: true, role: u.role }, { 'set-cookie': sessionCookie(req, token, 30 * 86400) });
        }
        if (url.pathname === '/api/logout' && req.method === 'POST') {
            const token = parseCookies(req).th_session;
            if (token) { store.remove('sessions', (s) => s.token === token); await store.flush(); }
            return send(res, 200, { ok: true }, { 'set-cookie': sessionCookie(req, '', 0) });
        }
        // Forgot password (clients only). Always the same generic answer so
        // nobody can probe which emails have accounts. Email is sent when
        // configured (RESEND_API_KEY+MAIL_FROM or MAIL_WEBHOOK_URL); either
        // way the pending request is visible to the owner in the clients
        // list, where he can generate a fresh link to hand to the client.
        if (url.pathname === '/api/forgot-password' && req.method === 'POST') {
            if (req.headers.origin && !sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req).catch(() => ({}));
            const email = String(body.email || '').trim().toLowerCase();
            const generic = { ok: true,
                message_ar: 'إذا كان البريد مسجلًا لحساب عميل في تحكّم، فسيصلك رابط استعادة كلمة المرور إذا كان إرسال البريد مفعّلًا، وسيظهر طلبك لدى مالك الحساب. الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة.',
                message_en: 'If this email address belongs to a Tahakkum client account, a password reset link will be sent when email delivery is enabled, and your request will be visible to the account owner. The link is valid for 30 minutes and may be used once.' };
            const key = `${email}|${req.socket.remoteAddress || ''}`;
            const now = Date.now();
            const attempts = (forgotAttempts.get(key) || []).filter((t) => now - t < 3600000);
            if (attempts.length >= 5) return send(res, 200, generic);
            attempts.push(now); forgotAttempts.set(key, attempts);
            const u = store.one('users', (x) => x.email === email && x.role === 'merchant');
            if (u && licenseFor(u)) {
                const { token, expires_at } = createPasswordReset(u, 'forgot');
                store.insert('audit_log', { actor: u.email, action: 'password_reset_requested', tenant_id: u.id });
                await store.flush();
                await sendPasswordResetEmail(req, u, token, expires_at);
            }
            return send(res, 200, generic);
        }
        if (url.pathname === '/api/reset-password' && req.method === 'POST') {
            if (req.headers.origin && !sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req).catch(() => ({}));
            const token = String(body.token || '');
            const newPassword = String(body.newPassword || body.password || '');
            if (newPassword.length < 10 || newPassword.length > 128) {
                return send(res, 400, { error: 'password_min10_required',
                    message_ar: 'يجب أن تتكون كلمة المرور الجديدة من 10 أحرف على الأقل.',
                    message_en: 'The new password must be at least 10 characters.' });
            }
            const row = token ? store.one('password_resets', (x) => x.token_hash === hashResetToken(token)) : null;
            const u = row ? store.one('users', (x) => x.id === row.user_id && x.role === 'merchant') : null;
            if (!row || !u || row.used_at || new Date(row.expires_at) <= new Date()) {
                return send(res, 400, { error: 'invalid_or_expired_token',
                    message_ar: 'رابط الاستعادة غير صحيح أو منتهي الصلاحية. اطلب رابطًا جديدًا من خيار «نسيت كلمة المرور؟».',
                    message_en: 'This reset link is invalid or has expired. Request a new one.' });
            }
            store.update('password_resets', row.id, { used_at: new Date().toISOString() });
            store.update('users', u.id, { password_hash: hashPassword(newPassword) });
            // Prove the new password actually verifies before claiming
            // success, so "password set" can never be followed by
            // "credentials incorrect" for the same password.
            const saved = store.one('users', (x) => x.id === u.id);
            if (!saved || !verifyPassword(newPassword, saved.password_hash)) {
                return send(res, 500, { error: 'password_reset_failed',
                    message_ar: 'تعذر حفظ كلمة المرور الجديدة. اطلب رابط استعادة جديدًا وحاول مجددًا.',
                    message_en: 'The new password could not be saved. Request a new reset link and try again.' });
            }
            // Single-use + every existing session dies with the old password.
            store.remove('password_resets', (x) => x.user_id === u.id && x.id !== row.id);
            store.remove('sessions', (x) => x.user_id === u.id);
            store.insert('audit_log', { actor: u.email, action: 'password_reset_completed', tenant_id: u.id });
            await store.flush();
            return send(res, 200, { ok: true, email: u.email,
                message_ar: 'تم تعيين كلمة المرور الجديدة بنجاح. يرجى تسجيل الدخول باستخدامها.',
                message_en: 'Your new password is set. Sign in with it now.' },
                { 'set-cookie': sessionCookie(req, '', 0) });
        }
        if (url.pathname === '/health') return send(res, 200, { ok: true, build: BUILD_VERSION, at: new Date().toISOString() });
        if (url.pathname === '/api/build-version') return send(res, 200, { build: BUILD_VERSION });


        // Official partner webhooks: POST /api/webhooks/<platform>.
        // Auth: x-api-key (or x-app-key) must match <ENV>_WEBHOOK_KEY, or the
        // webhook_secret saved with that app's API config. No session cookie,
        // so this route sits before the auth gate on purpose.
        const webhookMatch = url.pathname.match(/^\/api\/webhooks\/([a-z]+)$/);
        if (webhookMatch && req.method === 'POST' && webhookMatch[1] !== 'pos') {
            const platform = webhookMatch[1];
            if (!PLATFORMS.includes(platform)) return send(res, 404, { error: 'unknown_platform' });
            let payload;
            try { payload = await readBody(req); } catch { return send(res, 400, { error: 'bad_json' }); }
            const rawOrder = payload && (payload.order || payload.data || payload);
            const mapped = normalizeOrder(platform, rawOrder);
            if (!mapped) return send(res, 400, { error: 'unrecognized_order_payload' });
            const accounts = store.find('platform_accounts', (x) => x.platform === platform);
            const branchId = String(rawOrder.branch_id ?? rawOrder.branchId ?? rawOrder.branch ?? rawOrder.merchant_id ?? rawOrder.merchantId ?? '');
            let acc = null;
            if (branchId) {
                const matches = accounts.filter((x) => String(x.merchant_id || '') === branchId);
                if (matches.length > 1) return send(res, 409, { error: 'ambiguous_brand', hint: 'Merchant / Branch ID must be unique per brand for this platform' });
                acc = matches[0] || null;
            }
            if (!acc) {
                const brandIds = [...new Set(accounts.map((x) => x.brand_id))];
                if (brandIds.length === 1) acc = accounts.find((x) => x.brand_id === brandIds[0]);
            }
            if (!acc) return send(res, 409, { error: 'ambiguous_brand', hint: 'set Merchant / Branch ID on the platform account' });
            let expected = process.env[`${API_PLATFORMS[platform].env}_WEBHOOK_KEY`] || '';
            if (!expected && acc.vault_ref) {
                try { expected = JSON.parse(decryptSecret(acc.vault_ref)).webhook_secret || ''; } catch {}
            }
            if (!expected) return send(res, 503, { error: 'webhook_not_configured' });
            const got = String(req.headers['x-api-key'] || req.headers['x-app-key'] || '');
            const a = Buffer.from(got), b = Buffer.from(expected);
            if (!got || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
                return send(res, 401, { error: 'invalid_api_key' });
            }
            if (brandTenantBlocked(acc.brand_id)) return send(res, 403, { error: 'license_inactive' });
            store.remove('orders', (o) => o.brand_id === acc.brand_id && o.platform === platform && o.demo);
            const existing = store.one('orders', (o) => o.brand_id === acc.brand_id && o.platform === platform && o.platform_order_id === mapped.platform_order_id);
            let order;
            if (existing) {
                const incoming = autoAcceptedStatus(mapped.status);
                const terminal = /(cancel|reject|refund|fail|completed|delivered|taken)/.test(String(existing.status || '').toLowerCase());
                const nextStatus = terminal && !/(cancel|reject|refund|fail|completed|delivered|taken)/.test(incoming) ? existing.status : incoming;
                store.update('orders', existing.id, { status: nextStatus, auto_accepted_at: existing.auto_accepted_at || (nextStatus === 'accepted' ? new Date().toISOString() : existing.auto_accepted_at), gross: mapped.gross || existing.gross, net: mapped.net ?? existing.net, demo: false, source: 'api_webhook' });
                order = store.one('orders', (o) => o.id === existing.id);
            } else {
                order = store.insert('orders', {
                    brand_id: acc.brand_id, platform,
                    platform_order_id: mapped.platform_order_id,
                    status: autoAcceptedStatus(mapped.status), auto_accepted_at: autoAcceptedStatus(mapped.status) === 'accepted' ? new Date().toISOString() : undefined, gross: mapped.gross || 0,
                    commission_rate: mapped.commission_rate, net: mapped.net ?? null,
                    branch_name: mapped.branch_name,
                    placed_at: mapped.placed_at || new Date().toISOString(), demo: false, source: 'api_webhook',
                });
            }
            const inventory = applyOrderInventory(store, order, mapped.items);
            await propagateInventoryAvailability(store, acc.brand_id, inventory.changes);
            order = store.one('orders', (o) => o.id === order.id);
            const brand = store.one('brands', (x) => x.id === acc.brand_id);
            if (brand) await pushOrderToPos(store, brand, order).catch(() => {});
            store.insert('sync_jobs', {
                brand_id: acc.brand_id, platform, platform_account_id: acc.id,
                kind: 'orders', type: existing ? 'webhook_update' : 'webhook_create',
                status: 'done', rows_pulled: 1, orders: 1,
                started_at: new Date().toISOString(), finished_at: new Date().toISOString(),
            });
            store.update('platform_accounts', acc.id, { last_sync_at: new Date().toISOString(), last_success_at: new Date().toISOString(), last_error: null, last_rows: 1, status: 'active' });
            await store.flush();
            return send(res, 200, { ok: true, platform, order: mapped.platform_order_id, action: existing ? 'updated' : 'created', inventory_changes: inventory.changes, inventory_alerts: lowStockAlerts(store, acc.brand_id) });
        }

        // POS status callback: cashier reports accepted/preparing/ready/etc.
        // Auth: header x-tahakkum-pos-key must match the brand's stored POS key
        // (or env POS_WEBHOOK_KEY for a shared vendor key).
        if (url.pathname === '/api/webhooks/pos' && req.method === 'POST') {
            let payload; try { payload = await readBody(req); } catch { return send(res, 400, { error: 'bad_json' }); }
            const brand = store.one('brands', (b) => b.id === String(payload.brand_id || ''));
            if (!brand) return send(res, 404, { error: 'brand_not_found' });
            const got = String(req.headers['x-tahakkum-pos-key'] || '');
            let expected = process.env.POS_WEBHOOK_KEY || '';
            if (!expected && brand.pos_vault_ref) { try { expected = decryptSecret(brand.pos_vault_ref); } catch {} }
            const gotBuf = Buffer.from(got), expBuf = Buffer.from(expected);
            if (!expected || gotBuf.length !== expBuf.length || !crypto.timingSafeEqual(gotBuf, expBuf)) return send(res, 401, { error: 'invalid_pos_key' });
            if (brandTenantBlocked(brand.id)) return send(res, 403, { error: 'license_inactive' });
            const status = String(payload.status || '');
            if (!POS_STATUSES.includes(status)) return send(res, 400, { error: 'bad_status', statuses: POS_STATUSES });
            const posId = String(payload.pos_order_id || '').trim();
            const platformId = String(payload.platform_order_id || '').trim();
            if (!posId && !platformId) return send(res, 400, { error: 'order_id_required' });
            const order = store.one('orders', (o) => o.brand_id === brand.id &&
                ((posId && o.pos_order_id === posId) || (platformId && o.platform_order_id === platformId)));
            if (!order) return send(res, 404, { error: 'order_not_found' });
            const curTerminal = /(cancel|reject|refund|fail|completed|delivered|taken)/.test(String(order.status || '').toLowerCase());
            if (curTerminal && !['delivered','cancelled','rejected'].includes(status)) {
                // Late cashier callback must not revive a finished order.
                await store.flush();
                return send(res, 200, { ok: true, ignored: 'order_terminal', order: order.platform_order_id, pos_status: order.pos_status || null });
            }
            store.update('orders', order.id, { pos_status: status, status: status === 'delivered' ? 'completed' : (status === 'rejected' ? 'cancelled' : status), pos_status_at: new Date().toISOString() });
            const posInventory = applyOrderInventory(store, store.one('orders', (o) => o.id === order.id), []);
            await propagateInventoryAvailability(store, brand.id, posInventory.changes);
            await store.flush();
            return send(res, 200, { ok: true, order: order.platform_order_id, pos_status: status });
        }
        if (!url.pathname.startsWith('/api/')) {
            // One login link at / for owner and client alike: the terms box
            // ships hidden and is revealed only when /api/login answers
            // terms_required for a verified client. The legacy /owner page
            // strips the box server-side; /api/login still requires a
            // client's agreement either way.
            const ownerPage = url.pathname === '/owner' || url.pathname === '/owner/';
            const file = path.join(PUBLIC_DIR, (url.pathname === '/' || ownerPage) ? 'index.html' : url.pathname);
            if ((file === PUBLIC_DIR || file.startsWith(PUBLIC_DIR + path.sep)) && fs.existsSync(file) && fs.statSync(file).isFile()) {
                let html = fs.readFileSync(file, 'utf8');
                if (ownerPage) html = html.replace(/<!--login-terms-start-->[\s\S]*?<!--login-terms-end-->/, '').replace(/<!--merchant-brief-start-->[\s\S]*?<!--merchant-brief-end-->/, '');
                html = html.split('__TAHAKKUM_BUILD__').join(BUILD_VERSION);
                const type = file.endsWith('.js') ? 'text/javascript; charset=utf-8'
                    : file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8';
                return send(res, 200, html, { 'content-type': type });
            }
            return send(res, 404, { error: 'not_found' });
        }
        if (!user) return send(res, 401, { error: 'auth_required' });
        const sessionBlock = licenseBlock(user);
        if (sessionBlock) return send(res, 403, licenseBlockedBody(sessionBlock, licenseFor(user)));
        // A pre-existing client session that never agreed to the terms sees
        // nothing until they log in again and agree on the login page.
        if (user.role === 'merchant' && !(licenseFor(user) && licenseFor(user).terms_accepted_at)
            && !['/api/me', '/api/me/terms', '/api/me/password'].includes(url.pathname)) {
            return send(res, 403, { error: 'terms_not_accepted',
                message_ar: 'يجب الموافقة على شروط الاستخدام قبل تسجيل الدخول.',
                message_en: 'You must agree to the terms of use before signing in.' });
        }

        // Role separation (server-enforced, not just hidden UI): the owner
        // is admin-only — clients/licences management, own profile and own
        // password. Every merchant data/action route (brands, dashboard,
        // analytics, operations, POS, apps/API accounts, menu, offers,
        // invoices, reports, commissions) is forbidden for the owner, even
        // for a legacy brand tied to the owner account. Conversely a
        // client can never reach any /api/admin/* route.
        if (user.role === 'owner'
            && !['/api/me', '/api/me/password'].includes(url.pathname)
            && !url.pathname.startsWith('/api/admin/')) {
            return send(res, 403, { error: 'owner_admin_only',
                message_ar: 'حساب المالك مخصص لإدارة العملاء والتراخيص فقط.',
                message_en: 'The owner account is reserved for client and license administration.' });
        }
        if (user.role !== 'owner' && url.pathname.startsWith('/api/admin/')) {
            return send(res, 403, { error: 'owner_only',
                message_ar: 'إدارة العملاء والتراخيص متاحة للمالك فقط.',
                message_en: 'Client and license administration is available to the owner only.' });
        }

        if (url.pathname === '/api/me/password' && req.method === 'POST') {
            const headers = { 'cache-control': 'no-store' };
            if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' }, headers);
            if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
                return send(res, 415, { error: 'json_required' }, headers);
            }
            let body;
            try { body = await readBody(req); } catch { return send(res, 400, { error: 'bad_json' }, headers); }
            const { currentPassword, newPassword } = body || {};
            if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
                currentPassword.length > 256 || newPassword.length < (user.role === 'owner' ? 16 : 10) || newPassword.length > 128 ||
                currentPassword === newPassword) {
                return send(res, 400, { error: 'invalid_password' }, headers);
            }
            if (passwordChanges.has(user.id)) return send(res, 409, { error: 'change_in_progress' }, headers);
            if (currentUser(req)?.id !== user.id || !verifyPassword(currentPassword, user.password_hash)) {
                return send(res, 403, { error: 'incorrect_current_password' }, headers);
            }
            passwordChanges.add(user.id);
            try {
                const changed = { ...user, password_hash: hashPassword(newPassword) };
                await store.flush();
                // Persist both the hash and session revocation atomically before showing success.
                await store.db.batch([
                    { sql: "UPDATE entities SET data = ? WHERE collection = 'users' AND id = ?", args: [JSON.stringify(changed), user.id] },
                    { sql: "DELETE FROM entities WHERE collection = 'sessions' AND json_extract(data, '$.user_id') = ?", args: [user.id] },
                ], 'write');
                user.password_hash = changed.password_hash;
                store.data.sessions = store.data.sessions.filter((session) => session.user_id !== user.id);
                store.remove('password_resets', (x) => x.user_id === user.id);
            } catch {
                return send(res, 500, { error: 'password_change_failed' }, headers);
            } finally {
                passwordChanges.delete(user.id);
            }
            return send(res, 200, { ok: true }, { ...headers, 'set-cookie': sessionCookie(req, '', 0) });
        }

        if (url.pathname === '/api/me') {
            const lic = licenseFor(user);
            return send(res, 200, {
                email: user.email, role: user.role, name: user.name,
                internal_archive: user.internal_archive === true,
                license: publicLicense(lic),
                terms_required: user.role === 'merchant' && !(lic && lic.terms_accepted_at),
            });
        }
        if (url.pathname === '/api/me/terms' && req.method === 'POST') {
            const lic = licenseFor(user);
            if (!lic) return send(res, 400, { error: 'no_license' });
            if (!lic.terms_accepted_at) {
                store.update('licenses', lic.id, { terms_accepted_at: new Date().toISOString() });
                store.insert('audit_log', { actor: user.email, action: 'terms_accepted', tenant_id: user.id });
                await store.flush();
            }
            return send(res, 200, { ok: true, license: publicLicense(store.one('licenses', (l) => l.id === lic.id)) });
        }

        // Brand comparison for the client: every brand in the account side
        // by side (sales/orders/cancelled/net per period, per-app split,
        // menu/offers/apps counts). Owner is blocked by the role guard.
        if (url.pathname === '/api/brands-compare' && req.method === 'GET') {
            const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 7));
            const mine = store.find('brands', (b) => b.tenant_id === user.id);
            const hasSelection = url.searchParams.has('brands');
            const selectedIds = hasSelection
                ? [...new Set(String(url.searchParams.get('brands') || '').split(',').map((x) => x.trim()).filter(Boolean))]
                : mine.map((b) => b.id);
            const selected = mine.filter((b) => selectedIds.includes(b.id));
            const rows = selected.map((b) => {
                const an = brandAnalytics(b.id, days, null, null, '');
                const menu = store.find('menu_items', (m) => m.brand_id === b.id && m.demo !== true);
                const offers = store.find('offers', (o) => o.brand_id === b.id && o.demo !== true);
                const accounts = store.find('platform_accounts', (a) => a.brand_id === b.id);
                return {
                    id: b.id, name_ar: b.name_ar, name_en: b.name_en || '',
                    totals: an.totals, previous: an.previous,
                    by_platform: Object.fromEntries(PLATFORMS.map((pl) => [pl, {
                        orders: an.by_platform[pl].orders, cancelled: an.by_platform[pl].cancelled,
                        gross: an.by_platform[pl].gross, net: an.by_platform[pl].net,
                        cancel_rate: an.by_platform[pl].cancel_rate,
                    }])),
                    menu_items: menu.length,
                    menu_available: menu.filter((m) => m.available !== false).length,
                    offers_active: offers.filter((o) => o.active).length,
                    apps: accounts.map((a) => ({ platform: a.platform, contract_status: a.contract_status || 'not_started', status: a.status })),
                    apps_connected: accounts.length,
                };
            });
            const sum = (k) => Math.round(rows.reduce((acc, r) => acc + (r.totals[k] || 0), 0) * 100) / 100;
            const best = (k) => rows.slice().sort((a, b) => (b.totals[k] || 0) - (a.totals[k] || 0))[0] || null;
            const worst = (k) => rows.slice().sort((a, b) => (a.totals[k] || 0) - (b.totals[k] || 0))[0] || null;
            const knownNet = rows.filter((r) => r.totals.net !== null && r.totals.net !== undefined);
            const totalOrders = sum('orders'), totalGross = sum('gross'), totalCancelled = sum('cancelled'), totalAll = sum('orders_all');
            return send(res, 200, { days, brands: rows,
                all_brands: mine.map((b) => ({ id: b.id, name_ar: b.name_ar, name_en: b.name_en || '' })),
                selected_ids: rows.map((r) => r.id),
                totals: { brands: rows.length, orders: totalOrders, active: sum('active'), cancelled: totalCancelled, orders_all: totalAll, gross: totalGross,
                    avg_order: totalOrders ? money(totalGross / totalOrders) : 0,
                    cancel_rate: totalAll ? money(totalCancelled / totalAll * 100) : 0,
                    net: knownNet.length ? money(knownNet.reduce((acc, r) => acc + r.totals.net, 0)) : null,
                    net_partial: rows.some((r) => r.totals.gross > 0 && (r.totals.net === null || r.totals.net_partial)) },
                best_gross_brand: best('gross') && best('gross').totals.gross > 0 ? { id: best('gross').id, name_ar: best('gross').name_ar, gross: best('gross').totals.gross } : null,
                worst_gross_brand: rows.length > 1 && worst('gross') ? { id: worst('gross').id, name_ar: worst('gross').name_ar, gross: worst('gross').totals.gross } : null,
                best_orders_brand: best('orders') && best('orders').totals.orders > 0 ? { id: best('orders').id, name_ar: best('orders').name_ar, orders: best('orders').totals.orders } : null });
        }

        if (url.pathname === '/api/brands' && req.method === 'GET') {
            // Owner is admin-only: no brands on the owner page/API.
            if (user.role === 'owner') return send(res, 200, { brands: [] });
            const brands = store.find('brands', (b) => b.tenant_id === user.id)
                .map(({ pos_vault_ref, ...b }) => b);
            return send(res, 200, { brands });
        }

        if (url.pathname === '/api/admin/merchants' && req.method === 'POST' && user.role !== 'owner') {
            return send(res, 403, { error: 'owner_only', message_ar: 'إنشاء حسابات العملاء متاح للمالك فقط. يرجى تسجيل الدخول بحساب المالك.' });
        }
        // Client onboarding (owner sells a licensed dashboard per restaurant):
        // creates the tenant login, its license and its first brand. The
        // initial password is owner-chosen or generated and returned ONCE.
        if (url.pathname === '/api/admin/merchants' && req.method === 'POST' && user.role === 'owner') {
            const body = await readBody(req);
            const email = String(body.email || '').trim().toLowerCase();
            const restaurant = String(body.restaurant_name || body.brand_ar || body.name || '').trim().slice(0, 120);
            if (!restaurant) return send(res, 400, { error: 'restaurant_name_required', message_ar: 'أدخل اسم المطعم.' });
            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'valid_email_required', message_ar: 'أدخل بريدًا إلكترونيًا صحيحًا لحساب العميل.' });
            if (store.one('users', (u) => u.email === email)) return send(res, 409, { error: 'email_exists', message_ar: 'هذا البريد مستخدم بالفعل، وربما تم إنشاء حساب العميل مسبقًا. تحقق من قائمة العملاء أعلاه أو استخدم بريدًا إلكترونيًا آخر.' });
            let password = body.password ? String(body.password) : '';
            let generated = false;
            if (!password) { password = randomToken().replace(/[^a-zA-Z0-9]/g, '').slice(0, 14); generated = true; }
            if (password.length < 8) return send(res, 400, { error: 'password_min8_required', message_ar: 'يجب أن تتكون كلمة المرور الأولية من 8 أحرف على الأقل، أو اتركها فارغة ليتم إنشاؤها تلقائيًا.' });
            const days = body.license_days === undefined ? 365 : Number(body.license_days);
            if (!Number.isFinite(days) || days < 1 || days > 3650) return send(res, 400, { error: 'bad_license_days', message_ar: 'اختر مدة ترخيص صالحة.' });
            // Brands are unlimited: a client may add any number of brands
            // (10+) in one account. Any legacy max_brands input is ignored.
            const maxBrands = null;
            const merchant = store.insert('users', { email, password_hash: hashPassword(password), role: 'merchant', name: String(body.contact_name || body.name || '').trim().slice(0, 120) });
            const license = store.insert('licenses', {
                tenant_id: merchant.id, restaurant_name: restaurant,
                contact_name: merchant.name, status: 'active',
                starts_at: new Date().toISOString(),
                expires_at: body.expires_at ? new Date(body.expires_at).toISOString() : new Date(Date.now() + days * 86400000).toISOString(),
                max_brands: maxBrands, notes: String(body.notes || '').slice(0, 500), terms_accepted_at: null,
            });
            const brand = store.insert('brands', { key: 'brand_' + merchant.id.slice(-6), name_ar: body.brand_ar || restaurant || 'علامة تجارية', name_en: body.brand_en || restaurant || 'Brand', factor: 1, tenant_id: merchant.id });
            store.insert('audit_log', { actor: user.email, action: 'client_created', merchant: merchant.email, brand_id: brand.id, expires_at: license.expires_at, max_brands: maxBrands });
            await store.flush();
            return send(res, 200, {
                merchant: { id: merchant.id, email: merchant.email, role: 'merchant', name: merchant.name },
                brand, license: publicLicense(license),
                ...(generated ? { generated_password: password } : {}),
            });
        }

        // Owner-only: list clients with license state and their brands.
        if (url.pathname === '/api/admin/merchants' && req.method === 'GET' && user.role === 'owner') {
            const merchants = store.find('users', (u) => u.role === 'merchant').map((m) => {
                const brands = store.find('brands', (b) => b.tenant_id === m.id);
                const archive = m.internal_archive === true;
                return {
                    id: m.id, email: m.email, name: m.name || '', internal_archive: archive,
                    license: publicLicense(licenseFor(m)),
                    // The owner's buyers list must never expose legacy archive
                    // brand names; only a count is returned for that account.
                    brands: archive ? [] : brands.map((b) => ({ id: b.id, name_ar: b.name_ar, name_en: b.name_en })),
                    brand_count: brands.length,
                    // Owner-visible fallback: a client asked to recover their
                    // password (the token itself is never shown here).
                    password_reset_requested_at: pendingPasswordReset(m.id)?.created_at || null,
                    password_reset_expires_at: pendingPasswordReset(m.id)?.expires_at || null,
                };
            });
            return send(res, 200, { merchants });
        }

        // Owner-only: suspend / reactivate / renew / edit a client license.
        const licMatch = url.pathname.match(/^\/api\/admin\/merchants\/([^/]+)\/license$/);
        if (licMatch && req.method === 'PATCH' && user.role === 'owner') {
            const merchant = store.one('users', (u) => u.id === licMatch[1] && u.role === 'merchant');
            if (!merchant) return send(res, 404, { error: 'not_found' });
            let lic = licenseFor(merchant);
            if (!lic) lic = store.insert('licenses', { tenant_id: merchant.id, restaurant_name: merchant.name || '', contact_name: merchant.name || '', status: 'active', starts_at: new Date().toISOString(), expires_at: null, max_brands: null, notes: '', terms_accepted_at: null });
            const body = await readBody(req);
            if (merchant.internal_archive === true &&
                (body.action === 'suspend' || (body.expires_at !== undefined && body.expires_at))) {
                return send(res, 403, { error: 'internal_archive_protected' });
            }
            const patch = {};
            if (body.action === 'suspend') patch.status = 'suspended';
            else if (body.action === 'activate') patch.status = 'active';
            else if (body.action === 'renew') {
                const days = Number(body.days) || 365;
                if (!Number.isFinite(days) || days < 1 || days > 3650) return send(res, 400, { error: 'bad_license_days' });
                const base = lic.expires_at && new Date(lic.expires_at) > new Date() ? new Date(lic.expires_at).getTime() : Date.now();
                patch.expires_at = new Date(base + days * 86400000).toISOString();
                patch.status = 'active';
            }
            if (body.expires_at !== undefined) patch.expires_at = body.expires_at ? new Date(body.expires_at).toISOString() : null;
            patch.max_brands = null; // unlimited brands; legacy limit cleared
            if (body.notes !== undefined) patch.notes = String(body.notes).slice(0, 500);
            if (body.restaurant_name !== undefined) patch.restaurant_name = String(body.restaurant_name).slice(0, 120);
            if (body.contact_name !== undefined) { patch.contact_name = String(body.contact_name).slice(0, 120); store.update('users', merchant.id, { name: patch.contact_name }); }
            if (!Object.keys(patch).length) return send(res, 400, { error: 'nothing_to_update' });
            store.update('licenses', lic.id, patch);
            if (patch.status === 'suspended') store.remove('sessions', (x) => x.user_id === merchant.id);
            store.insert('audit_log', { actor: user.email, action: 'license_' + (body.action || 'updated'), merchant: merchant.email, patch: { ...patch, notes: undefined } });
            await store.flush();
            return send(res, 200, { ok: true, license: publicLicense(store.one('licenses', (l) => l.id === lic.id)) });
        }

        // Owner-only fallback: generate a fresh single-use reset link for a
        // client (shown once to the owner to hand over, e.g. when email
        // delivery is not configured). Supersedes any earlier link.
        const resetLinkMatch = url.pathname.match(/^\/api\/admin\/merchants\/([^/]+)\/reset-link$/);
        if (resetLinkMatch && req.method === 'POST' && user.role === 'owner') {
            const merchant = store.one('users', (u) => u.id === resetLinkMatch[1] && u.role === 'merchant');
            if (!merchant) return send(res, 404, { error: 'not_found' });
            const { token, expires_at } = createPasswordReset(merchant, 'owner');
            store.insert('audit_log', { actor: user.email, action: 'password_reset_link_generated', merchant: merchant.email });
            await store.flush();
            return send(res, 200, { ok: true, expires_at,
                reset_url: `${publicBaseUrl(req)}/?reset_token=${encodeURIComponent(token)}` });
        }

        // Owner-only: reset a client password (returned once, sessions revoked).
        const resetMatch = url.pathname.match(/^\/api\/admin\/merchants\/([^/]+)\/reset-password$/);
        if (resetMatch && req.method === 'POST' && user.role === 'owner') {
            const merchant = store.one('users', (u) => u.id === resetMatch[1] && u.role === 'merchant');
            if (!merchant) return send(res, 404, { error: 'not_found' });
            const body = await readBody(req).catch(() => ({}));
            const password = body && body.password ? String(body.password) : randomToken().replace(/[^a-zA-Z0-9]/g, '').slice(0, 14);
            if (password.length < 8) return send(res, 400, { error: 'password_min8_required', message_ar: 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' });
            store.update('users', merchant.id, { password_hash: hashPassword(password) });
            store.remove('sessions', (x) => x.user_id === merchant.id);
            store.remove('password_resets', (x) => x.user_id === merchant.id);
            store.insert('audit_log', { actor: user.email, action: 'client_password_reset', merchant: merchant.email });
            await store.flush();
            return send(res, 200, { ok: true, generated_password: password });
        }

        // Owner-only: remove a client login, its license, brands and tied data.
        const delMerchMatch = url.pathname.match(/^\/api\/admin\/merchants\/([^/]+)$/);
        if (delMerchMatch && req.method === 'DELETE' && user.role === 'owner') {
            const merchant = store.one('users', (u) => u.id === delMerchMatch[1] && u.role === 'merchant');
            if (!merchant) return send(res, 404, { error: 'not_found' });
            if (merchant.internal_archive === true) return send(res, 403, { error: 'internal_archive_protected' });
            const brands = store.find('brands', (b) => b.tenant_id === merchant.id);
            const brandIds = new Set(brands.map((b) => b.id));
            const count = (col) => store.find(col, (x) => brandIds.has(x.brand_id)).length;
            const removed = {
                user: merchant.email,
                brands: brands.map((b) => b.name_ar || b.name_en),
                platform_accounts: count('platform_accounts'), orders: count('orders'), order_items: count('order_items'),
                menu_items: count('menu_items'), offers: count('offers'), payouts: count('payouts'), ratings: count('ratings'),
                sync_jobs: count('sync_jobs'), reports: count('reports'),
            };
            for (const col of ['platform_accounts', 'orders', 'order_items', 'menu_items', 'offers', 'payouts', 'ratings', 'sync_jobs', 'reports']) {
                store.remove(col, (x) => brandIds.has(x.brand_id));
            }
            store.remove('brands', (b) => brandIds.has(b.id));
            store.remove('licenses', (l) => l.tenant_id === merchant.id);
            store.remove('sessions', (x) => x.user_id === merchant.id);
            store.remove('password_resets', (x) => x.user_id === merchant.id);
            store.remove('users', (u) => u.id === merchant.id);
            store.insert('audit_log', { actor: user.email, action: 'client_removed', merchant: merchant.email, brands: removed.brands });
            await store.flush();
            return send(res, 200, { ok: true, removed });
        }

        // Self-service: a client adds a brand to their own account. The
        // owner is admin-only and owns no brands.
        if (url.pathname === '/api/brands' && req.method === 'POST') {
            if (user.role === 'owner') return send(res, 403, { error: 'owner_admin_only' });
            const body = await readBody(req);
            const name_ar = String(body.name_ar || '').trim().slice(0, 120);
            const name_en = String(body.name_en || '').trim().slice(0, 120);
            if (!name_ar && !name_en) return send(res, 400, { error: 'name_required', message_ar: 'أدخل اسم العلامة التجارية.' });
            // No brand limit: any number of brands in one client account.
            const brand = store.insert('brands', {
                key: 'brand_' + randomToken().slice(0, 8),
                name_ar: name_ar || name_en, name_en: name_en || name_ar,
                factor: 1, tenant_id: user.id,
            });
            seedCatalog(store, brand);
            store.insert('audit_log', { actor: user.email, action: 'brand_created', brand_id: brand.id });
            await store.flush();
            return send(res, 200, { brand });
        }

        const canAccess = (brandId) => {
            const b = store.one('brands', (x) => x.id === brandId);
            return b && b.tenant_id === user.id ? b : null;
        };

        const renameMatch = url.pathname.match(/^\/api\/brands\/([^/]+)$/);
        if (renameMatch && req.method === 'PATCH') {
            const brand = canAccess(renameMatch[1]);
            if (!brand) return send(res, 403, { error: 'forbidden' });
            const { name_ar, name_en } = await readBody(req);
            const patch = {};
            if (typeof name_ar === 'string' && name_ar.trim()) patch.name_ar = name_ar.trim().slice(0, 120);
            if (typeof name_en === 'string' && name_en.trim()) patch.name_en = name_en.trim().slice(0, 120);
            if (!Object.keys(patch).length) return send(res, 400, { error: 'name_required' });
            store.update('brands', brand.id, patch);
            store.insert('audit_log', { actor: user.email, action: 'brand_renamed', brand_id: brand.id, to: patch.name_ar || patch.name_en });
            await store.flush();
            return send(res, 200, { brand: store.one('brands', (b) => b.id === brand.id) });
        }

        const invMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/invoices$/);
        if (invMatch && req.method === 'GET') {
            if (!canAccess(invMatch[1])) return send(res, 403, { error: 'forbidden' });
            const validDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(v));
            let from = url.searchParams.get('from'), to = url.searchParams.get('to');
            if (!validDay(from) || !validDay(to)) {
                const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 7));
                to = dayKey(Date.now());
                from = dayKey(Date.now() - (days - 1) * 86400000);
            }
            if (from > to) [from, to] = [to, from];
            return send(res, 200, brandInvoices(invMatch[1], from, to));
        }

        const anMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/analytics$/);
        if (anMatch) {
            if (!canAccess(anMatch[1])) return send(res, 403, { error: 'forbidden' });
            const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 7));
            const pf = PLATFORMS.includes(url.searchParams.get('platform')) ? url.searchParams.get('platform') : null;
            return send(res, 200, brandAnalytics(anMatch[1], days, pf, url.searchParams.get('status'), (url.searchParams.get('q') || '').slice(0, 80)));
        }

        const dashMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/dashboard$/);
        if (dashMatch) {
            if (!canAccess(dashMatch[1])) return send(res, 403, { error: 'forbidden' });
            return send(res, 200, brandDashboard(dashMatch[1]));
        }

        // Weekly reports: list, generate on demand, download.
        const reportsMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/reports$/);
        if (reportsMatch && req.method === 'GET') {
            if (!canAccess(reportsMatch[1])) return send(res, 403, { error: 'forbidden' });
            const reports = store.find('reports', (r) => r.brand_id === reportsMatch[1])
                .sort((a, b) => String(b.week_start).localeCompare(String(a.week_start)))
                .map(({ pdf_base64, ...meta }) => meta);
            return send(res, 200, { reports });
        }
        if (reportsMatch && req.method === 'POST') {
            const brand = canAccess(reportsMatch[1]);
            if (!brand) return send(res, 403, { error: 'forbidden' });
            const report = await generateWeeklyReport(store, brand, previousWeekRange());
            const { pdf_base64, ...meta } = report;
            return send(res, 200, { report: meta });
        }
        const reportDlMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/reports\/([^/]+)\/download$/);
        if (reportDlMatch && req.method === 'GET') {
            if (!canAccess(reportDlMatch[1])) return send(res, 403, { error: 'forbidden' });
            const report = store.one('reports', (r) => r.id === reportDlMatch[2] && r.brand_id === reportDlMatch[1]);
            if (!report) return send(res, 404, { error: 'not_found' });
            const pdf = Buffer.from(report.pdf_base64, 'base64');
            res.writeHead(200, {
                'content-type': 'application/pdf',
                'content-length': pdf.length,
                'content-disposition': `attachment; filename="tahakkum-${report.week_start}.pdf"`,
            });
            return res.end(pdf);
        }

        const commMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/commission$/);
        if (commMatch && req.method === 'PATCH') {
            if (!canAccess(commMatch[1])) return send(res, 403, { error: 'forbidden' });
            const { platform, rate } = await readBody(req);
            if (!PLATFORMS.includes(platform)) return send(res, 400, { error: 'bad_platform' });
            const brand = store.one('brands', (b) => b.id === commMatch[1]);
            const rates = { ...(brand.commission_rates || {}) };
            if (rate === null || rate === '') delete rates[platform];
            else {
                const n = Number(rate);
                if (!Number.isFinite(n) || n < 0 || n > 100) return send(res, 400, { error: 'bad_rate', message_ar: 'يجب أن تكون نسبة العمولة رقمًا بين 0 و100.' });
                rates[platform] = n;
            }
            store.update('brands', brand.id, { commission_rates: rates });
            await store.flush();
            return send(res, 200, { commission_rates: rates });
        }


        // Bulk menu entry: enter ALL products, save as draft, or send the
        // whole batch to every app in ONE push. All rows validated first:
        // one bad row rejects the batch, nothing is saved.
        const menuBulkMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/menu\/bulk$/);
        if (menuBulkMatch && req.method === 'POST') {
            if (!canAccess(menuBulkMatch[1])) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req);
            const rows = Array.isArray(body.items) ? body.items : [];
            if (!rows.length) return send(res, 400, { error: 'items_required' });
            if (rows.length > 200) return send(res, 400, { error: 'too_many_items' });
            const validated = [];
            for (let i = 0; i < rows.length; i++) {
                const v = validateMenuItem(rows[i]);
                if (v.error) return send(res, 400, { error: v.error, index: i });
                validated.push(v.fields);
            }
            const normMenuName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const existingNames = new Set(store.find('menu_items', (m) => m.brand_id === menuBulkMatch[1] && !m.platform && m.demo !== true)
                .map((m) => `${normMenuName(m.category_ar)}|${normMenuName(m.name_ar)}`));
            const seenNames = new Set();
            const warnings = [];
            validated.forEach((f, index) => {
                const key = `${normMenuName(f.category_ar)}|${normMenuName(f.name_ar)}`;
                if (seenNames.has(key)) warnings.push({ index, name_ar: f.name_ar, type: 'duplicate_in_batch', message_ar: 'منتج مكرر داخل الدفعة نفسها' });
                else if (existingNames.has(key)) warnings.push({ index, name_ar: f.name_ar, type: 'duplicate_existing', message_ar: 'يوجد منتج بالاسم والتصنيف نفسيهما في قائمة الطعام بالفعل' });
                seenNames.add(key);
            });
            const sendNow = body.send === true;
            const items = validated.map((fields) => store.insert('menu_items', {
                ...fields, brand_id: menuBulkMatch[1], platform: null,
                draft: !sendNow, platform_status: null,
            }));
            let propagation = null;
            if (sendNow) {
                propagation = await propagateToApps(store, menuBulkMatch[1], 'menu', { items, bulk: true });
                // Stay draft until EVERY app confirms receipt, so an
                // uncontracted/failed app can be retried with push-all
                // after contracting instead of being marked sent.
                const allReached = Object.values(propagation).every((v) => v.ok);
                for (const item of items) store.update('menu_items', item.id, { platform_status: propagation, draft: !allReached });
            }
            await store.flush();
            return send(res, 200, { items: items.map((i) => store.one('menu_items', (m) => m.id === i.id)), propagation, sent: sendNow, warnings });
        }

        // One button: push every saved draft product to all apps at once
        // (or, with {all:true}, re-push the whole shared menu).
        const menuPushAllMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/menu\/push-all$/);
        if (menuPushAllMatch && req.method === 'POST') {
            if (!canAccess(menuPushAllMatch[1])) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req).catch(() => ({}));
            const items = store.find('menu_items', (m) => m.brand_id === menuPushAllMatch[1] && !m.platform && (body.all === true || m.draft === true));
            if (!items.length) return send(res, 200, { items: [], propagation: null, sent: false });
            const propagation = await propagateToApps(store, menuPushAllMatch[1], 'menu', { items, bulk: true });
            const allReached = Object.values(propagation).every((v) => v.ok);
            for (const item of items) store.update('menu_items', item.id, { draft: !allReached, platform_status: propagation });
            await store.flush();
            return send(res, 200, { items: items.map((i) => store.one('menu_items', (m) => m.id === i.id)), propagation, sent: true });
        }

        const menuAddMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/menu$/);
        if (menuAddMatch && req.method === 'GET') {
            if (!canAccess(menuAddMatch[1])) return send(res, 403, { error: 'forbidden' });
            // Exactly the items entered in Tahakkum for this brand, in entry
            // order (shared + per-app, drafts included, demo excluded).
            // The 86 dropdown polls this so it is always live and matching.
            const items = store.find('menu_items', (m) => m.brand_id === menuAddMatch[1] && m.demo !== true);
            return send(res, 200, { items });
        }
        if (menuAddMatch && req.method === 'POST') {
            if (!canAccess(menuAddMatch[1])) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req);
            const { platform } = body;
            if (platform && !PLATFORMS.includes(platform)) return send(res, 400, { error: 'bad_platform', platforms: PLATFORMS });
            const v = validateMenuItem(body);
            if (v.error) return send(res, 400, { error: v.error });
            const item = store.insert('menu_items', {
                ...v.fields, brand_id: menuAddMatch[1], platform: platform || null, draft: false,
            });
            const propagation = await propagateToApps(store, menuAddMatch[1], 'menu', { item });
            const allReached = Object.values(propagation).every((v) => v.ok);
            store.update('menu_items', item.id, { platform_status: propagation, draft: !allReached });
            await store.flush();
            const duplicate = store.find('menu_items', (m) => m.brand_id === menuAddMatch[1] && m.id !== item.id && m.demo !== true
                && String(m.name_ar || '').trim().toLowerCase() === item.name_ar.trim().toLowerCase()
                && String(m.category_ar || 'عام') === item.category_ar).length > 0;
            return send(res, 200, { item: store.one('menu_items', (m) => m.id === item.id), propagation,
                warnings: duplicate ? [{ name_ar: item.name_ar, type: 'duplicate_existing', message_ar: 'يوجد منتج بالاسم والتصنيف نفسيهما في قائمة الطعام بالفعل' }] : [] });
        }

        const menuMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/menu\/([^/]+)$/);
        if (menuMatch && req.method === 'PATCH') {
            if (!canAccess(menuMatch[1])) return send(res, 403, { error: 'forbidden' });
            const body = await readBody(req);
            const item = store.one('menu_items', (m) => m.id === menuMatch[2] && m.brand_id === menuMatch[1]);
            if (!item) return send(res, 404, { error: 'not_found' });
            const patch = {};
            if (body.available !== undefined) { patch.available = body.available === true || body.available === 'true' || body.available === 1; patch.stock_auto_unavailable = false; } // manual 86 stop/resume
            if (body.name_ar !== undefined) { if (!String(body.name_ar).trim()) return send(res, 400, { error: 'name_required' }); patch.name_ar = String(body.name_ar).trim(); }
            if (body.price !== undefined) { const n = Number(body.price); if (!Number.isFinite(n) || n < 0) return send(res, 400, { error: 'bad_price' }); patch.price = n; }
            if (body.category_ar !== undefined) patch.category_ar = String(body.category_ar).trim() || 'عام';
            if (body.description_ar !== undefined) patch.description_ar = String(body.description_ar).trim();
            if (body.image_url !== undefined) { const img = String(body.image_url).trim(); if (img && !/^https?:\/\//i.test(img)) return send(res, 400, { error: 'bad_image_url' }); patch.image_url = img; }
            const stock = parseStockFields(body);
            if (stock.error) return send(res, 400, { error: stock.error });
            Object.assign(patch, stock.patch);
            if (patch.stock_quantity !== undefined) {
                patch.stock_updated_at = new Date().toISOString();
                if (patch.stock_quantity === 0 && patch.available === undefined) { patch.available = false; patch.stock_auto_unavailable = true; }
                if (patch.stock_quantity > 0 && item.stock_auto_unavailable && patch.available === undefined) { patch.available = true; patch.stock_auto_unavailable = false; }
            }
            store.update('menu_items', item.id, patch);
            const propagation = await propagateToApps(store, menuMatch[1], 'menu', { item: store.one('menu_items', (m) => m.id === item.id) });
            store.update('menu_items', item.id, { platform_status: propagation, draft: !Object.values(propagation).every((v) => v.ok) });
            await store.flush();
            return send(res, 200, { item: store.one('menu_items', (m) => m.id === item.id), propagation });
        }

        if (menuMatch && req.method === 'DELETE') {
            if (!canAccess(menuMatch[1])) return send(res, 403, { error: 'forbidden' });
            const item = store.one('menu_items', (m) => m.id === menuMatch[2] && m.brand_id === menuMatch[1]);
            if (!item) return send(res, 404, { error: 'not_found' });
            const propagation = await propagateToApps(store, menuMatch[1], 'menu', { item: { ...item, available: false, deleted: true } });
            store.remove('menu_items', (m) => m.id === item.id);
            store.insert('audit_log', { actor: user.email, action: 'menu_item_deleted', brand_id: menuMatch[1], menu_item_id: item.id, propagation });
            await store.flush();
            return send(res, 200, { ok: true, propagation });
        }

        const offersMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/offers$/);
        if (offersMatch && !canAccess(offersMatch[1])) return send(res, 403, { error: 'forbidden' });
        if (offersMatch && req.method === 'GET') {
            return send(res, 200, { offers: store.find('offers', (o) => o.brand_id === offersMatch[1] && o.demo !== true) });
        }
        if (offersMatch && req.method === 'POST') {
            const body = await readBody(req);
            const title_ar = String(body.title_ar || '').trim().slice(0, 160);
            const discount = Number(body.discount_pct);
            if (!title_ar) return send(res, 400, { error: 'title_required', message_ar: 'أدخل اسم العرض.' });
            if (!Number.isFinite(discount) || discount < 0 || discount > 100) return send(res, 400, { error: 'bad_discount', message_ar: 'يجب أن تكون نسبة الخصم رقمًا بين 0 و100.' });
            const offer = store.insert('offers', { brand_id: offersMatch[1], title_ar, discount_pct: discount, active: true, demo: false, source: 'tahakkum' });
            const propagation = await propagateToApps(store, offersMatch[1], 'offer', { offer });
            store.update('offers', offer.id, { platform_status: propagation });
            store.insert('audit_log', { actor: user.email, action: 'offer_created', brand_id: offersMatch[1], offer_id: offer.id, propagation });
            await store.flush();
            return send(res, 200, { offer: store.one('offers', (o) => o.id === offer.id), propagation });
        }
        const offerMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/offers\/([^/]+)$/);
        if (offerMatch && req.method === 'PATCH') {
            if (!canAccess(offerMatch[1])) return send(res, 403, { error: 'forbidden' });
            const { active } = await readBody(req);
            const offer = store.one('offers', (o) => o.id === offerMatch[2] && o.brand_id === offerMatch[1]);
            if (!offer) return send(res, 404, { error: 'not_found' });
            store.update('offers', offer.id, { active: active === true || active === 'true' || active === 1 });
            const propagation = await propagateToApps(store, offerMatch[1], 'offer', { offer: store.one('offers', (o) => o.id === offer.id) });
            store.update('offers', offer.id, { platform_status: propagation });
            await store.flush();
            return send(res, 200, { offer: store.one('offers', (o) => o.id === offer.id), propagation });
        }



        if (offerMatch && req.method === 'DELETE') {
            if (!canAccess(offerMatch[1])) return send(res, 403, { error: 'forbidden' });
            const offer = store.one('offers', (o) => o.id === offerMatch[2] && o.brand_id === offerMatch[1]);
            if (!offer) return send(res, 404, { error: 'not_found' });
            const propagation = await propagateToApps(store, offerMatch[1], 'offer', { offer: { ...offer, active: false, deleted: true } });
            store.remove('offers', (o) => o.id === offer.id);
            store.insert('audit_log', { actor: user.email, action: 'offer_deleted', brand_id: offerMatch[1], offer_id: offer.id, propagation });
            await store.flush();
            return send(res, 200, { ok: true, propagation });
        }

        const opsMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/ops-config$/);
        if (opsMatch && !canAccess(opsMatch[1])) return send(res, 403, { error: 'forbidden' });
        if (opsMatch && req.method === 'GET') {
            const brand = store.one('brands', (b) => b.id === opsMatch[1]);
            return send(res, 200, { ops: { branch_open:true, menu_sync:true, ...enforceAutoAcceptOps(brand?.ops_config), alerts: alertSettings(brand) } });
        }
        if (opsMatch && req.method === 'POST') {
            const body = await readBody(req);
            const existingOps = store.one('brands', (b) => b.id === opsMatch[1])?.ops_config || {};
            const alerts = alertSettings({ ops_config: existingOps });
            if (body.alerts && typeof body.alerts === 'object') {
                for (const p of PLATFORMS) {
                    if (body.alerts[p] && typeof body.alerts[p] === 'object') {
                        if ('new' in body.alerts[p]) alerts[p].new = !!body.alerts[p].new;
                        if ('cancelled' in body.alerts[p]) alerts[p].cancelled = !!body.alerts[p].cancelled;
                    }
                }
            }
            store.update('brands', opsMatch[1], { ops_config: {
                auto_accept: true, // automatic only; manual acceptance does not exist
                branch_open: 'branch_open' in body ? !(body.branch_open === false || body.branch_open === 'false' || body.branch_open === 0) : existingOps.branch_open !== false,
                menu_sync: 'menu_sync' in body ? !(body.menu_sync === false || body.menu_sync === 'false' || body.menu_sync === 0) : existingOps.menu_sync !== false,
                alerts, updated_at: new Date().toISOString() } });
            const ops = store.one('brands',(b)=>b.id===opsMatch[1]).ops_config;
            const propagation = await propagateToApps(store, opsMatch[1], 'ops', { ops });
            await store.flush();
            return send(res, 200, { ops, propagation });
        }
        const posMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/pos-config$/);
        if (posMatch && !canAccess(posMatch[1])) return send(res, 403, { error: 'forbidden' });
        if (posMatch && req.method === 'GET') {
            const brand = store.one('brands', (b) => b.id === posMatch[1]);
            return send(res, 200, { pos: posConfig(brand), has_key: !!brand?.pos_vault_ref });
        }
        if (posMatch && req.method === 'POST') {
            const body = await readBody(req);
            const base_url = String(body.base_url || '').trim().replace(/\/$/, '');
            if (base_url && (!/^https:\/\//i.test(base_url) || (process.env.ALLOW_PRIVATE_API_URLS !== '1' && isPrivateApiUrl(base_url)))) return send(res, 400, { error: 'pos_base_must_be_https', message_ar: 'يجب أن يكون رابط نظام نقطة البيع عنوان HTTPS عامًا، لا عنوانًا داخليًا.' });
            for (const key of ['orders_path', 'status_path']) {
                const v = String(body[key] || '').trim();
                if (v && (!v.startsWith('/') || v.startsWith('//') || /\s/.test(v))) return send(res, 400, { error: 'bad_pos_path', message_ar: 'يجب أن يبدأ مسار نظام نقطة البيع بـ / وألا يحتوي على مسافات.' });
            }
            if (body.enabled && body.mode !== 'mock' && !base_url) return send(res, 400, { error: 'pos_base_required', message_ar: 'فعّل نظام نقطة البيع الرسمي بعد إدخال رابطه، أو اختر الوضع التجريبي (Mock) للاختبار.' });
            const brand = store.one('brands', (b) => b.id === posMatch[1]);
            if (!brand) return send(res, 404, { error: 'not_found' });
            store.update('brands', brand.id, {
                pos_config: { enabled: !!body.enabled, mode: body.mode === 'mock' ? 'mock' : 'live', base_url,
                    orders_path: String(body.orders_path || '/orders').trim(), status_path: String(body.status_path || '/orders/{id}/status').trim() },
                ...(body.api_key ? { pos_vault_ref: encryptSecret(String(body.api_key)) } : {}),
            });
            store.insert('audit_log', { actor: user.email, action: 'pos_config_stored', brand_id: brand.id });
            await store.flush();
            const fresh = store.one('brands', (b) => b.id === brand.id);
            return send(res, 200, { pos: posConfig(fresh), has_key: !!fresh.pos_vault_ref });
        }
        const posPushMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/orders\/([^/]+)\/push-pos$/);
        if (posPushMatch && req.method === 'POST') {
            if (!canAccess(posPushMatch[1])) return send(res, 403, { error: 'forbidden' });
            const brand = store.one('brands', (b) => b.id === posPushMatch[1]);
            const order = store.one('orders', (o) => o.brand_id === posPushMatch[1] && (o.id === posPushMatch[2] || o.platform_order_id === posPushMatch[2]));
            if (!brand || !order) return send(res, 404, { error: 'not_found' });
            const result = await pushOrderToPos(store, brand, order);
            await store.flush();
            return send(res, 200, result);
        }
        const accMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/platform-accounts$/);
        if (accMatch && !canAccess(accMatch[1])) return send(res, 403, { error: 'forbidden' });
        const safeAccount = (a) => {
            const { vault_ref, username, last_import_at, webhook_branch_id, api_key, api_secret, webhook_secret, client_secret, pos_vault_ref, ...safe } = a;
            return { ...safe, merchant_id: a.merchant_id || '',
                contract_status: CONTRACT_STATUSES.includes(a.contract_status) ? a.contract_status : 'not_started',
                api_mode: a.api_config?.mode || a.api_mode || 'live',
                api_config: { base_url: a.api_config?.base_url || '', orders_path: a.api_config?.orders_path || '', menu_path: a.api_config?.menu_path || '', offer_path: a.api_config?.offer_path || '', ops_path: a.api_config?.ops_path || '', mode: a.api_config?.mode || a.api_mode || 'live' },
                connector_supported: true,
                api: API_PLATFORMS[a.platform] ? { auth: API_PLATFORMS[a.platform].auth, onboarding: API_PLATFORMS[a.platform].onboarding, disabled: false } : null };
        };
        if (accMatch && req.method === 'GET') {
            return send(res, 200, { accounts: store.find('platform_accounts', (a) => a.brand_id === accMatch[1]).map(safeAccount), platforms: API_PLATFORMS, contract_statuses: CONTRACT_STATUSES });
        }
        const unlinkMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/platform-accounts\/([^/]+)$/);
        if (unlinkMatch && req.method === 'DELETE') {
            if (!canAccess(unlinkMatch[1])) return send(res, 403, { error: 'forbidden' });
            const acc = store.one('platform_accounts', (a) => a.id === unlinkMatch[2] && a.brand_id === unlinkMatch[1]);
            if (!acc) return send(res, 404, { error: 'not_found' });
            store.remove('platform_accounts', (a) => a.id === acc.id);
            store.insert('audit_log', { actor: user.email, action: 'api_credential_unlinked', platform: acc.platform, account_id: acc.id });
            await store.flush();
            return send(res, 200, { ok: true });
        }
        const syncMatch = url.pathname.match(/^\/api\/brands\/([^/]+)\/platform-accounts\/([^/]+)\/sync$/);
        if (syncMatch && req.method === 'POST') {
            if (!canAccess(syncMatch[1])) return send(res, 403, { error: 'forbidden' });
            const acc = store.one('platform_accounts', (a) => a.id === syncMatch[2] && a.brand_id === syncMatch[1]);
            if (!acc) return send(res, 404, { error: 'not_found' });
            const result = await scheduler.syncAccount(acc, { manual: true });
            const fresh = store.one('platform_accounts', (a) => a.id === acc.id);
            return send(res, 200, { ok: !!(result && result.ok), reason: result?.reason || null, rows: fresh?.last_rows || 0, last_sync_at: fresh?.last_sync_at || null, last_error: fresh?.last_error || null });
        }
        if (accMatch && req.method === 'POST') {
            const body = await readBody(req);
            const platform = body.platform;
            if (!PLATFORMS.includes(platform)) return send(res, 400, { error: 'bad_platform', platforms: PLATFORMS });
            // API credentials only: no portal username/password aliases.
            const merchant_id = String(body.merchant_id || '').trim();
            const api_key = String(body.api_key || body.client_id || '').trim();
            const api_secret = String(body.api_secret || body.client_secret || '').trim();
            const webhook_secret = String(body.webhook_secret || '').trim();
            let contract_status = CONTRACT_STATUSES.includes(body.contract_status) ? body.contract_status : 'not_started';
            const mode = body.mode === 'mock' ? 'mock' : 'live';
            const api_config = { mode, merchant_id,
                base_url: String(body.base_url || '').trim().replace(/\/$/, ''),
                orders_path: String(body.orders_path || '').trim(),
                menu_path: String(body.menu_path || '').trim(),
                offer_path: String(body.offer_path || '').trim(),
                ops_path: String(body.ops_path || '').trim() };
            if (api_config.base_url && (!/^https:\/\//i.test(api_config.base_url) || (process.env.ALLOW_PRIVATE_API_URLS !== '1' && isPrivateApiUrl(api_config.base_url)))) return send(res, 400, { error: 'api_base_must_be_https', message_ar: 'يجب أن يكون رابط واجهة برمجة التطبيقات عنوان HTTPS عامًا، لا عنوانًا داخليًا.' });
            for (const key of ['orders_path', 'menu_path', 'offer_path', 'ops_path']) {
                const v = api_config[key];
                if (v && (!v.startsWith('/') || v.startsWith('//') || /\s/.test(v))) return send(res, 400, { error: 'bad_api_path', message_ar: 'يجب أن تبدأ مسارات واجهة برمجة التطبيقات بـ / وألا تحتوي على مسافات.' });
            }
            let acc = store.one('platform_accounts', (a) => a.brand_id === accMatch[1] && a.platform === platform);
            // Merge secrets field-by-field: saving only a webhook secret (or
            // only a new key) must never wipe the other saved credentials.
            let savedSecret = {};
            if (acc?.vault_ref) { try { savedSecret = JSON.parse(decryptSecret(acc.vault_ref)) || {}; } catch {} }
            const mergedSecret = {
                api_key: api_key || savedSecret.api_key || savedSecret.client_id || '',
                api_secret: api_secret || savedSecret.api_secret || savedSecret.client_secret || '',
                webhook_secret: webhook_secret || savedSecret.webhook_secret || '',
            };
            mergedSecret.client_id = mergedSecret.api_key;
            mergedSecret.client_secret = mergedSecret.api_secret;
            // Entering complete live API keys is itself the keys-received
            // milestone: promote automatically so the immediate sync below
            // and the 10-minute polling both run without a second step.
            const def = API_PLATFORMS[platform];
            const hasKeys = !!(mergedSecret.api_key && mergedSecret.api_secret);
            const complete = hasKeys && (api_config.base_url || def.default_base_url) && (api_config.orders_path || def.default_orders_path);
            if (mode === 'live' && complete && ['not_started','in_negotiation','contracted'].includes(contract_status)) {
                contract_status = 'keys_received';
            }
            const fields = { merchant_id, contract_status, api_mode: mode, api_config,
                status: 'pending', consecutive_failures: 0, last_error: null,
                ...(mergedSecret.api_key || mergedSecret.api_secret || mergedSecret.webhook_secret ? { vault_ref: encryptSecret(JSON.stringify(mergedSecret)) } : {}) };
            if (acc) { store.update('platform_accounts', acc.id, fields); acc = store.one('platform_accounts', (a) => a.id === acc.id); }
            else acc = store.insert('platform_accounts', { brand_id: accMatch[1], platform, vault_ref: fields.vault_ref || '', ...fields });
            store.insert('audit_log', { actor: user.email, action: 'api_config_stored', platform, account_id: acc.id, contract_status });
            // Verify only through the official API connector. Uncontracted or
            // ToYou accounts return immediately with no network call.
            const result = await scheduler.syncAccount(acc, { manual: true });
            const fresh = store.one('platform_accounts', (a) => a.id === acc.id);
            return send(res, 200, { account: safeAccount(fresh), verify: { ok: !!result.ok, reason: result.reason || null, rows: fresh.last_rows || 0 } });
        }

        if (url.pathname === '/api/admin/sync-jobs' && user.role === 'owner') {
            return send(res, 200, { jobs: store.data.sync_jobs.slice(-50).reverse() });
        }

        return send(res, 404, { error: 'not_found' });
    } catch (e) {
        if (e && e.status && e.code) return send(res, e.status, { error: e.code });
        console.error('[tahakkum] request failed:', e && e.message ? e.message : e);
        return send(res, 500, { error: 'server_error', message_ar: 'حدث خطأ داخلي. يرجى المحاولة مجددًا.' });
    }
});

server.listen(PORT, () => console.log(`[tahakkum] listening on :${PORT}, data dir ${DATA_DIR}`));
process.on('SIGTERM', () => { scheduler.stop(); server.close(); });
