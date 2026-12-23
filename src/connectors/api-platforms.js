// API-first connector layer (owner directive 2026-12-23).
// Portal username/password pulling is removed. Each delivery app is an
// official-API integration that only runs after a partner contract supplies
// credentials + confirmed endpoints. Until then the connector is explicit:
// api_not_contracted / api_not_configured, and makes NO network call.
// Every app, ToYou included, is a normal API integration: it only runs
// after a partner contract supplies credentials + confirmed endpoints,
// or in explicit mock mode with no network call.

export const CONTRACT_STATUSES = ['not_started', 'in_negotiation', 'contracted', 'keys_received', 'live'];

export const API_PLATFORMS = {
  hungerstation: {
    label_ar: 'هنقرستيشن', env: 'HS', auth: 'oauth_client_credentials',
    default_base_url: '', default_orders_path: '/v2/chains/{merchant_id}/orders',
    credential_fields: ['merchant_id', 'client_id', 'client_secret'],
    onboarding: 'Partner API application -> contract -> chainID + client_id/secret -> sandbox -> live keys',
  },
  jahez: {
    label_ar: 'جاهز', env: 'JZ', auth: 'api_key_and_secret_headers',
    default_base_url: 'https://integration-api.jahez.net', default_orders_path: '/api/v1/orders',
    credential_fields: ['merchant_id', 'api_key', 'api_secret'],
    onboarding: 'Integration request -> contract -> API key + Secret Key + confirmed paths/webhook -> live',
  },
  keeta: {
    label_ar: 'كيتا', env: 'KT', auth: 'api_key_bearer',
    default_base_url: '', default_orders_path: '/orders',
    credential_fields: ['merchant_id', 'api_key', 'api_secret'],
    onboarding: 'Open-platform partner application -> contract -> app key/secret + shop id -> sandbox -> live',
  },
  ninja: {
    label_ar: 'نينجا', env: 'NJ', auth: 'api_key_bearer',
    default_base_url: '', default_orders_path: '/orders',
    credential_fields: ['merchant_id', 'api_key', 'api_secret'],
    onboarding: 'Partner integration request -> contract -> API credentials + restaurant id -> sandbox -> live',
  },
  chefz: {
    label_ar: 'ذا شيفز', env: 'CZ', auth: 'api_key_bearer',
    default_base_url: '', default_orders_path: '/orders',
    credential_fields: ['merchant_id', 'api_key', 'api_secret'],
    onboarding: 'Partner integration request -> contract -> API credentials + branch id -> sandbox -> live',
  },
  toyou: {
    label_ar: 'تويو', env: 'TY', auth: 'api_key_bearer',
    default_base_url: '', default_orders_path: '/orders',
    credential_fields: ['merchant_id', 'api_key', 'api_secret'],
    onboarding: 'Partner integration request -> contract -> API credentials + branch id -> sandbox -> live',
  },
};

export const PLATFORMS = Object.keys(API_PLATFORMS);

function envCfg(platform) {
  const p = API_PLATFORMS[platform].env;
  return {
    base_url: process.env[`${p}_API_BASE`] || '',
    orders_path: process.env[`${p}_API_ORDERS_PATH`] || '',
    // Deliberately no env credentials/merchant/mode: one client's saved
    // API account must never inherit another tenant's keys from the server
    // environment. Env may only provide non-secret endpoint defaults.
    api_key: '', api_secret: '', merchant_id: '', mode: '',
  };
}

export function parseSecret(raw) {
  if (!raw) return {};
  try { const j = JSON.parse(raw); return j && typeof j === 'object' ? j : { api_secret: String(raw) }; }
  catch { return { api_secret: String(raw) }; }
}

export function resolveConfig(platform, account = {}, secretRaw = '') {
  const def = API_PLATFORMS[platform];
  const secret = parseSecret(secretRaw);
  const saved = account.api_config && typeof account.api_config === 'object' ? account.api_config : {};
  const env = envCfg(platform);
  const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && String(v).trim() !== '') || '';
  return {
    platform,
    contract_status: CONTRACT_STATUSES.includes(account.contract_status) ? account.contract_status : 'not_started',
    mode: pick(saved.mode, account.api_mode, 'live'),
    base_url: pick(saved.base_url, env.base_url, def.default_base_url).replace(/\/$/, ''),
    orders_path: pick(saved.orders_path, env.orders_path, def.default_orders_path),
    menu_path: pick(saved.menu_path, process.env[`${def.env}_API_MENU_PATH`], '/menu'),
    offer_path: pick(saved.offer_path, process.env[`${def.env}_API_OFFER_PATH`], '/offers'),
    ops_path: pick(saved.ops_path, process.env[`${def.env}_API_OPS_PATH`], '/ops'),
    merchant_id: pick(saved.merchant_id, account.merchant_id, env.merchant_id),
    api_key: pick(secret.api_key, secret.client_id, saved.api_key, env.api_key),
    api_secret: pick(secret.api_secret, secret.client_secret, env.api_secret),
    client_id: pick(secret.client_id, secret.api_key, env.api_key),
    client_secret: pick(secret.client_secret, secret.api_secret, env.api_secret),
    token_path: pick(saved.token_path, process.env[`${def.env}_TOKEN_PATH`], '/oauth/token'),
    api_key_header: pick(saved.api_key_header, process.env[`${def.env}_API_KEY_HEADER`], 'x-api-key').toLowerCase(),
    api_secret_header: pick(saved.api_secret_header, process.env[`${def.env}_API_SECRET_HEADER`], 'secret-key').toLowerCase(),
  };
}

export function configProblem(platform, cfg) {
  if (cfg.mode === 'mock') return null;
  if (!['keys_received', 'live'].includes(cfg.contract_status)) return 'api_not_contracted';
  if (!cfg.base_url || !cfg.orders_path || !cfg.api_key || !cfg.api_secret) return 'api_not_configured';
  return null;
}

const STATUS = { delivered:'completed', completed:'completed', taken:'completed', cancelled:'cancelled', canceled:'cancelled', rejected:'cancelled', refunded:'cancelled', failed:'cancelled', new:'new', pending:'new', accepted:'accepted', preparing:'accepted', ready:'ready_for_pickup', ready_for_pickup:'ready_for_pickup', out_for_delivery:'out_for_delivery', picked_up:'picked_up' };
const first = (...v) => v.find((x) => x !== undefined && x !== null && x !== '');
export function normalizeOrder(platform, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = first(raw.platform_order_id, raw.orderId, raw.order_id, raw.orderNumber, raw.order_number, raw.id);
  if (id === undefined) return null;
  const grossRaw = Number(first(raw.gross, raw.orderAmount, raw.total, raw.totalAmount, raw.amount, raw.grandTotal, 0));
  const gross = Number.isFinite(grossRaw) && grossRaw > 0 ? Math.min(grossRaw, 10000000) : 0;
  const rawStatus = String(first(raw.status, raw.orderStatus, raw.state, 'unknown')).toLowerCase().replace(/\s+/g, '_');
  const dateRaw = first(raw.placed_at, raw.createdAt, raw.created_at, raw.orderDate, raw.date);
  const t = dateRaw ? Date.parse(dateRaw) : NaN;
  return {
    platform_order_id: String(id), status: STATUS[rawStatus] || rawStatus,
    status_detail: `${platform}_api:${rawStatus}`, gross,
    commission_rate: Number.isFinite(Number(raw.commission_rate)) && raw.commission_rate !== null && raw.commission_rate !== undefined ? Math.min(100, Math.max(0, Number(raw.commission_rate))) : null,
    net: Number.isFinite(Number(raw.net ?? raw.netAmount)) && (raw.net ?? raw.netAmount) !== null && (raw.net ?? raw.netAmount) !== undefined ? Math.max(0, Number(raw.net ?? raw.netAmount)) : null,
    customer_hash: null, branch_name: first(raw.branchName, raw.branch_name, null) || null,
    items: (Array.isArray(raw.items) ? raw.items : Array.isArray(raw.order_items) ? raw.order_items
      : Array.isArray(raw.products) ? raw.products : []).map((it) => ({
        menu_item_id: first(it.menu_item_id, it.product_id, it.item_id, it.sku, it.id, null),
        name_ar: first(it.name_ar, it.name, it.title, ''),
        quantity: Math.min(100000, Math.max(0, Math.floor(Number(it.quantity ?? it.qty ?? it.count ?? 1)) || 0)),
        price: Math.max(0, Number(it.price ?? it.unit_price ?? 0) || 0),
      })).filter((it) => it.quantity > 0),
    placed_at: Number.isNaN(t) ? new Date().toISOString() : new Date(t).toISOString(), demo: false,
  };
}
export function extractOrders(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') for (const k of ['data','result','orders','items','records']) {
    if (Array.isArray(body[k])) return body[k];
    if (body[k] && typeof body[k] === 'object') for (const k2 of ['data','result','orders','items','records']) if (Array.isArray(body[k][k2])) return body[k][k2];
  }
  return [];
}
function mockOrders(platform) {
  const today = new Date(); today.setHours(12,0,0,0);
  return [1,2].map((n) => normalizeOrder(platform, {
    id: `MOCK-${platform}-${n}`, status: 'completed', total: n === 1 ? 120 : 85,
    createdAt: today.toISOString(),
  })).map((o) => ({ ...o, demo: true, status_detail: `${platform}_mock` }));
}

async function authHeaders(platform, cfg, fetchImpl) {
  const def = API_PLATFORMS[platform];
  if (def.auth === 'api_key_and_secret_headers') return { [cfg.api_key_header]: cfg.api_key, [cfg.api_secret_header]: cfg.api_secret };
  if (def.auth === 'oauth_client_credentials') {
    const res = await fetchImpl(cfg.base_url + cfg.token_path, { method:'POST', signal: AbortSignal.timeout(15000), headers:{'content-type':'application/json'},
      body: JSON.stringify({ grant_type:'client_credentials', client_id: cfg.client_id, client_secret: cfg.api_secret }) });
    if (!res.ok) throw Object.assign(new Error('auth'), { reason:'api_auth_failed' });
    const body = await res.json();
    if (!body.access_token) throw Object.assign(new Error('auth'), { reason:'api_auth_failed' });
    return { authorization: `Bearer ${body.access_token}` };
  }
  return { authorization: `Bearer ${cfg.api_key}`, 'x-api-secret': cfg.api_secret };
}

export function apiConnector(platform, { fetchImpl = fetch } = {}) {
  const def = API_PLATFORMS[platform];
  async function cfgFor(account, readSecret) {
    const raw = readSecret && account.vault_ref ? await readSecret(account).catch(() => '') : '';
    return resolveConfig(platform, account || {}, raw);
  }
  return {
    platform, kind: 'official_api', note: def.onboarding,
    async login(account, { readSecret } = {}) {
      const cfg = await cfgFor(account, readSecret);
      const problem = configProblem(platform, cfg);
      return problem ? { ok:false, reason: problem } : { ok:true, session:{ kind:'api', mode:cfg.mode } };
    },
    async fetchOrders(account, { readSecret, since } = {}) {
      const cfg = await cfgFor(account, readSecret);
      const problem = configProblem(platform, cfg);
      if (problem) return { ok:false, reason: problem, orders: [] };
      if (cfg.mode === 'mock') return { ok:true, orders: mockOrders(platform), mock:true };
      try {
        const headers = { accept:'application/json', ...(await authHeaders(platform, cfg, fetchImpl)) };
        const path = cfg.orders_path.replace('{merchant_id}', encodeURIComponent(cfg.merchant_id)).replace('{chainId}', encodeURIComponent(cfg.merchant_id));
        const url = new URL(cfg.base_url + (path.startsWith('/') ? path : '/' + path));
        if (since) url.searchParams.set('from', since);
        if (cfg.merchant_id && !cfg.orders_path.includes('{')) url.searchParams.set('merchant_id', cfg.merchant_id);
        const res = await fetchImpl(url, { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
        if (res.status === 401 || res.status === 403) return { ok:false, reason:'api_auth_failed', orders:[] };
        if (res.status === 429) return { ok:false, reason:'rate_limited', orders:[] };
        if (!res.ok) return { ok:false, reason:`api_http_${res.status}`, orders:[] };
        const body = await res.json().catch(() => null);
        if (!body) return { ok:false, reason:'api_bad_json', orders:[] };
        const rawOrders = [...extractOrders(body)];
        // Follow simple page pagination when the partner API advertises it,
        // bounded so a misbehaving endpoint cannot loop forever.
        let pageBody = body;
        for (let page = 2; page <= 10; page++) {
          const totalPages = Number(pageBody.total_pages ?? pageBody.totalPages ?? pageBody.pagination?.total_pages ?? pageBody.meta?.total_pages ?? 0);
          const hasNext = pageBody.next_page ?? pageBody.nextPage ?? pageBody.pagination?.next_page ?? pageBody.links?.next;
          if (!(totalPages >= page || hasNext)) break;
          const pageUrl = new URL(url);
          pageUrl.searchParams.set('page', String(page));
          const pageRes = await fetchImpl(pageUrl, { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
          if (!pageRes.ok) break;
          pageBody = await pageRes.json().catch(() => null);
          if (!pageBody) break;
          const rows = extractOrders(pageBody);
          if (!rows.length) break;
          rawOrders.push(...rows);
        }
        const seen = new Set();
        const orders = rawOrders.map((o) => normalizeOrder(platform, o))
          .filter((o) => o && !seen.has(o.platform_order_id) && seen.add(o.platform_order_id));
        return { ok:true, orders };
      } catch (e) { return { ok:false, reason: e.reason || 'api_unreachable', orders: [] }; }
    },
    // Outbound command propagation: offers, menu items and ops settings
    // created in Tahakkum are pushed to every contracted app. Mock mode
    // records success locally with no network call.
    async pushAction(account, { readSecret, action, payload } = {}) {
      const cfg = await cfgFor(account, readSecret);
      const problem = configProblem(platform, cfg);
      if (problem) return { ok:false, reason: problem };
      if (cfg.mode === 'mock') return { ok:true, mock:true, action };
      const paths = { offer:'/offers', menu:'/menu', ops:'/ops' };
      try {
        const headers = { 'content-type':'application/json', accept:'application/json', ...(await authHeaders(platform, cfg, fetchImpl)) };
        const path = (cfg[`${action}_path`] || paths[action] || '/commands').replace('{merchant_id}', encodeURIComponent(cfg.merchant_id));
        const res = await fetchImpl(cfg.base_url + (path.startsWith('/') ? path : '/' + path),
          { method:'POST', redirect:'error', headers, signal: AbortSignal.timeout(15000), body: JSON.stringify({ merchant_id: cfg.merchant_id, action, ...payload }) });
        if (res.status === 401 || res.status === 403) return { ok:false, reason:'api_auth_failed' };
        if (res.status === 429) return { ok:false, reason:'rate_limited' };
        if (!res.ok) return { ok:false, reason:`api_http_${res.status}` };
        return { ok:true, action };
      } catch (e) { return { ok:false, reason: e.reason || 'api_unreachable' }; }
    },
    async fetchMenu() { return { ok:false, reason:'api_not_contracted', items:[] }; },
    async fetchPayouts() { return { ok:false, reason:'api_not_contracted', payouts:[] }; },
    async fetchRatings() { return { ok:false, reason:'api_not_contracted' }; },
  };
}
