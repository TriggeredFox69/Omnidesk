'use strict';
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const { createHash } = require('node:crypto');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { SocksProxyAgent } = require('socks-proxy-agent');

const VALID_PROTOCOLS = new Set(['http:', 'https:', 'socks:', 'socks4:', 'socks4a:', 'socks5:', 'socks5h:']);
const BAD_PROXY_TTL_MS = 30 * 60 * 1000;
const badProxies = new Map(); // normalized proxy url -> expiresAt ms

function normalizeProxyUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (!VALID_PROTOCOLS.has(u.protocol)) return '';
    return u.toString();
  } catch (_) {
    return '';
  }
}

function maskProxyUrl(raw) {
  const s = normalizeProxyUrl(raw);
  if (!s) return '';
  try {
    const u = new URL(s);
    return `${u.protocol}//${u.hostname}${u.port ? ':' + u.port : ''}`;
  } catch (_) {
    return '';
  }
}

function buildProxyAgent(raw) {
  const url = normalizeProxyUrl(raw);
  if (!url) return null;
  try {
    const u = new URL(url);
    const agent = u.protocol.startsWith('socks')
      ? new SocksProxyAgent(url)
      : new HttpsProxyAgent(url);
    return {
      url,
      masked: maskProxyUrl(url),
      agent,
      fetchAgent: agent
    };
  } catch (err) {
    console.warn('[Proxy] Could not create proxy agent:', err.message);
    return null;
  }
}

function readJsonSafe(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8') || 'null');
    }
  } catch (_) {}
  return null;
}

function isProxyBad(raw) {
  const url = normalizeProxyUrl(raw);
  if (!url) return true;
  const exp = badProxies.get(url);
  if (!exp) return false;
  if (Date.now() > exp) {
    badProxies.delete(url);
    return false;
  }
  return true;
}

function markProxyBad(raw, ttlMs = BAD_PROXY_TTL_MS) {
  const url = normalizeProxyUrl(raw);
  if (!url) return;
  badProxies.set(url, Date.now() + Math.max(1000, Number(ttlMs) || BAD_PROXY_TTL_MS));
}

function clearBadProxies() {
  badProxies.clear();
}

function pickStickyFromPool(pool, key) {
  if (!Array.isArray(pool) || !pool.length) return '';
  const valid = pool.map(normalizeProxyUrl).filter(Boolean);
  if (!valid.length) return '';
  const healthy = valid.filter(u => !isProxyBad(u));
  const candidates = healthy.length ? healthy : valid;
  const digest = createHash('sha256').update(String(key || 'default')).digest();
  const idx = digest.readUInt32BE(0) % candidates.length;
  return candidates[idx];
}

function proxiesFileOf(dataDir) {
  if (!dataDir) return '';
  const p1 = path.join(dataDir, 'proxies.json');
  if (fs.existsSync(p1)) return p1;
  const p2 = path.resolve(dataDir, '../proxies.json');
  if (fs.existsSync(p2)) return p2;
  return p1;
}

function rotateProxy({ deviceId, badProxyUrl, dataDir } = {}) {
  if (badProxyUrl) markProxyBad(badProxyUrl);
  const cfgFile = proxiesFileOf(dataDir);
  const cfg = readJsonSafe(cfgFile);
  if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.pool)) return '';
  const valid = cfg.pool.map(normalizeProxyUrl).filter(Boolean);
  const healthy = valid.filter(u => !isProxyBad(u) && u !== normalizeProxyUrl(badProxyUrl));
  if (!healthy.length) return '';
  const digest = createHash('sha256').update(`${deviceId || 'dev'}:${Date.now()}:${Math.random()}`).digest();
  return healthy[digest.readUInt32BE(0) % healthy.length];
}

function probeProxy(rawUrl, timeoutMs = 4000) {
  const url = normalizeProxyUrl(rawUrl);
  if (!url) return Promise.resolve(false);
  return new Promise(resolve => {
    let settled = false;
    const done = ok => { if (!settled) { settled = true; resolve(ok); } };
    try {
      const u = new URL(url);
      const agent = u.protocol.startsWith('socks') ? new SocksProxyAgent(url) : new HttpsProxyAgent(url);
      const req = https.get('https://web.whatsapp.com/sw.js', { agent, timeout: timeoutMs }, res => {
        res.resume();
        done(res.statusCode >= 200 && res.statusCode < 400);
      });
      req.on('error', () => done(false));
      req.on('timeout', () => { req.destroy(); done(false); });
    } catch (_) {
      done(false);
    }
  });
}

async function fetchFreeProxyCandidates(limitPerProto = 25) {
  const urls = [];
  const sources = [
    ['socks5', 'https://api.proxyscrape.com/v2/?request=displayproxies&protocol=socks5&timeout=3000&country=all'],
    ['http', 'https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=3000&country=all']
  ];
  for (const [proto, api] of sources) {
    try {
      const res = await fetch(api, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      const text = await res.text();
      for (const line of text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, limitPerProto)) {
        if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(line)) urls.push(`${proto}://${line}`);
      }
    } catch (_) {}
  }
  return [...new Set(urls)];
}

async function refreshFreeProxies(dataDir, { probeFn = probeProxy, fetchFn = fetchFreeProxyCandidates, keep = 12 } = {}) {
  const cfgFile = proxiesFileOf(dataDir);
  if (!cfgFile) return { success: false, message: 'No dataDir configured.', working: [], total_checked: 0 };
  const existing = readJsonSafe(cfgFile) || {};
  const existingPool = Array.isArray(existing.pool) ? existing.pool.map(normalizeProxyUrl).filter(Boolean) : [];
  const fetched = await fetchFn();
  const candidates = [...new Set([...existingPool, ...fetched])].slice(0, 60);
  const checked = await Promise.all(candidates.map(async u => ({ u, ok: await probeFn(u) })));
  const working = checked.filter(r => r.ok).map(r => r.u).slice(0, keep);
  for (const r of checked) {
    if (r.ok) badProxies.delete(r.u);
    else markProxyBad(r.u);
  }
  const nextCfg = {
    ...existing,
    auto_free_pool: existing.auto_free_pool !== false,
    last_refreshed_at: new Date().toISOString(),
    pool: working
  };
  try {
    fs.mkdirSync(path.dirname(cfgFile), { recursive: true, mode: 0o700 });
    const tmp = cfgFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(nextCfg, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, cfgFile);
  } catch (err) {
    return { success: false, message: err.message, working, total_checked: candidates.length };
  }
  return { success: true, total_checked: candidates.length, healthy: working.length, pool: working };
}

/**
 * Resolves a dedicated sticky proxy URL for a WhatsApp device.
 * Priority:
 *  1. Device meta.json proxy_url
 *  2. proxies.json (devices[id] -> users[id] -> companies[companyId] -> deterministic pool[id] -> default)
 *  3. users.json user.proxy_url / user.proxy
 *  4. WHATSAPP_PROXY_URL env var
 */
function resolveProxy({ deviceId, companyId, metaProxy, dataDir, usersFile } = {}) {
  const explicit = normalizeProxyUrl(metaProxy);
  if (explicit) return explicit;

  const id = String(deviceId || '');
  let resolvedCompany = String(companyId || '');
  let userProxy = '';

  const users = readJsonSafe(usersFile || (dataDir ? path.resolve(dataDir, '../users.json') : ''));
  if (Array.isArray(users) && id) {
    const u = users.find(entry => entry && String(entry.id) === id);
    if (u) {
      if (!resolvedCompany && u.company_id) resolvedCompany = String(u.company_id);
      userProxy = normalizeProxyUrl(u.proxy_url || u.proxy);
    }
  }

  const candidates = [];
  if (dataDir) {
    candidates.push(path.join(dataDir, 'proxies.json'), path.resolve(dataDir, '../proxies.json'));
  }
  for (const cfgFile of candidates) {
    const cfg = readJsonSafe(cfgFile);
    if (!cfg || typeof cfg !== 'object') continue;
    const fromDevices = id && cfg.devices ? normalizeProxyUrl(cfg.devices[id]) : '';
    if (fromDevices) return fromDevices;
    const fromUsers = id && cfg.users ? normalizeProxyUrl(cfg.users[id]) : '';
    if (fromUsers) return fromUsers;
    if (userProxy) return userProxy;
    const fromCompany = resolvedCompany && cfg.companies ? normalizeProxyUrl(cfg.companies[resolvedCompany]) : '';
    if (fromCompany) return fromCompany;
    const fromPool = pickStickyFromPool(cfg.pool, id || resolvedCompany || 'main');
    if (fromPool) return fromPool;
    const fromDefault = normalizeProxyUrl(cfg.default);
    if (fromDefault) return fromDefault;
  }

  if (userProxy) return userProxy;
  return normalizeProxyUrl(process.env.WHATSAPP_PROXY_URL);
}

module.exports = {
  normalizeProxyUrl,
  maskProxyUrl,
  buildProxyAgent,
  resolveProxy,
  rotateProxy,
  markProxyBad,
  clearBadProxies,
  isProxyBad,
  probeProxy,
  refreshFreeProxies
};
