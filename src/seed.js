// Boot seed: owner account only, then purge any old linking so the system
// starts API-only and fresh (owner directive 2026-12-23). No demo brands,
// demo orders or demo catalog are created anymore.
// Owner credentials come from env OWNER_EMAIL / OWNER_PASSWORD, or are
// generated once and printed. OWNER_PASSWORD_RESET resets on boot; remove
// it from the environment after the reset boot. Values are never logged
// except a freshly generated owner password, printed once.
import { Store } from './store.js';
import { hashPassword, randomToken } from './vault.js';
import { cleanupOldLinks } from './cleanup-old-links.js';

export async function seed(store, { quiet } = {}) {
  const email = String(process.env.OWNER_EMAIL || 'owner@tahakkum.app').trim().toLowerCase();
  const resetPassword = process.env.OWNER_PASSWORD_RESET;
  let password = resetPassword || process.env.OWNER_PASSWORD;
  const existing = store.one('users', (u) => String(u.email || '').trim().toLowerCase() === email);
  if (!existing) {
    if (!password) password = randomToken().slice(0, 14);
    store.insert('users', { email, password_hash: hashPassword(password), role: 'owner', name: 'Owner' });
    if (!quiet && !resetPassword) console.log(`[seed] owner created: ${email} / ${password}`);
    if (!quiet && resetPassword) console.log('[seed] owner created with reset password');
  } else if (resetPassword) {
    store.update('users', existing.id, { email, password_hash: hashPassword(resetPassword), role: 'owner' });
    store.remove('sessions', (s) => s.user_id === existing.id);
    if (!quiet) console.log('[seed] owner password reset applied');
  }
  const counts = cleanupOldLinks(store);
  if (!quiet) console.log('[seed] old links purged:', counts);
  await store.flush();
  return counts;
}

// Kept for callers that create a brand: a fresh brand starts empty.
// No demo menu or offers are seeded.
export function seedCatalog() {}

if (import.meta.url === `file://${process.argv[1]}`) {
  const store = new Store(process.env.DATA_DIR || new URL('../data', import.meta.url).pathname);
  await store.init();
  await seed(store);
}
