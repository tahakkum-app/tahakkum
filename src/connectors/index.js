// API-only connector registry. No portal login/scraping paths exist.
import { PLATFORMS, apiConnector, normalizeOrder } from './api-platforms.js';
export { API_PLATFORMS, PLATFORMS, CONTRACT_STATUSES, normalizeOrder } from './api-platforms.js';
export const mapApiOrder = (raw) => normalizeOrder('jahez', raw);
export async function getConnector(platform) {
  return PLATFORMS.includes(platform) ? apiConnector(platform) : null;
}
