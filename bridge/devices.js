'use strict';
// WhatsApp device pool: one WhatsApp login per Team Member, separate from the
// company's main inbox number.
//
// A TM links their phone by scanning the login QR (or the "My WhatsApp for
// Campaigns" card). The scan starts in a temporary "login_…" slot; once the phone
// is known and matched to an account, the slot is adopted by that TM's user id.
// Their session then stays linked: campaigns send their share from it, their own
// chats go out from it, and replies come back into Chatly.
//
// Sessions live in <dataDir>/devices/<dir>/ (dir never changes after creation, so
// the running WhatsApp socket keeps writing its keys to the same place) and are
// restored on bridge start. meta.json records which user owns the folder.
const fs = require('node:fs');
const path = require('node:path');
const { submitOnce } = require('./submit');
const { normalizeProxyUrl, maskProxyUrl, resolveProxy } = require('./proxy');

const safeId = id => String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
const LOGIN_PREFIX = 'login_';
const LOGIN_TTL_MS = 30 * 60 * 1000;      // an unclaimed login scan is dropped after 30 minutes

function normalizePhone(raw) {
  let p = String(raw || '').replace(/\D/g, '');
  if (p.startsWith('0092')) p = p.slice(2);
  else if (p.startsWith('03') && p.length === 11) p = '92' + p.slice(1);
  else if (p.startsWith('3') && p.length === 10) p = '92' + p;
  return p;
}
const samePhone = (a, b) => {
  a = normalizePhone(a); b = normalizePhone(b);
  return !!a && !!b && (a === b || (a.length >= 9 && b.length >= 9 && a.slice(-9) === b.slice(-9)));
};

function createDevicePool({ dataDir, createClient, qrImage, onMessage, onAck, getUsersPath }) {
  const root = path.join(dataDir, 'devices');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const devices = new Map();   // owner id (user id, or login_… while unclaimed) -> device

  const usersFile = typeof getUsersPath === 'function' ? getUsersPath() : path.resolve(dataDir, '../users.json');
  const proxyFor = d => resolveProxy({ deviceId: d?.id, metaProxy: d?.proxyUrl, dataDir, usersFile });

  const metaFile = d => path.join(root, d.dir, 'meta.json');
  function saveMeta(d) {
    try {
      const meta = { owner: d.id, name: d.name, number: d.number, linkedAt: d.linkedAt, createdAt: d.createdAt };
      if (d.proxyUrl) meta.proxy_url = d.proxyUrl;
      fs.writeFileSync(metaFile(d), JSON.stringify(meta), { mode: 0o600 });
    } catch (_) {}
  }

  const PAIRING_TTL_MS = 3 * 60 * 1000;
  function snapshot(d) {
    if (!d) return { success: true, state: 'disconnected', is_connected: false, connected_number: '', qr: null, proxy_configured: false, proxy_host: '' };
    const pairing = d.pairing && d.phase === 'qr' && Date.now() - d.pairing.at < PAIRING_TTL_MS ? d.pairing : null;
    const effectiveProxy = proxyFor(d);
    return {
      success: true, user_id: d.id, name: d.name, state: d.phase, is_connected: d.phase === 'ready',
      connected_number: d.number, qr: d.phase === 'qr' ? d.qr : null, message: d.error || '',
      error_at: d.errorAt || null,
      linked_at: d.linkedAt || null, sent: d.sent || 0, claimed: !d.id.startsWith(LOGIN_PREFIX),
      pairing_code: pairing ? pairing.code : null, pairing_phone: pairing ? pairing.phone : null,
      proxy_configured: Boolean(effectiveProxy), proxy_host: maskProxyUrl(effectiveProxy),
    };
  }

  // Link a device with a phone-number code instead of a QR. Starts the device if needed,
  // waits until it is ready for a login (it has produced a QR), then asks WhatsApp for a code.
  async function pairWithPhone(id, phone, name) {
    id = safeId(id);
    const digits = normalizePhone(phone);
    if (!/^\d{10,15}$/.test(digits)) {
      throw Object.assign(new Error('Enter your WhatsApp number with country code, e.g. 923001234567 or 03001234567.'), { status: 400 });
    }
    let d = devices.get(id);
    if (d && d.phase === 'ready') throw Object.assign(new Error('This WhatsApp is already linked.'), { status: 409 });
    if (!d || !['qr', 'starting'].includes(d.phase) || !d.client) { connect(id, name, true); d = devices.get(id); }
    for (let i = 0; i < 40 && d.phase !== 'qr'; i++) {
      if (['error', 'disconnected', 'ready'].includes(d.phase)) break;
      await new Promise(r => setTimeout(r, 400));
    }
    if (d.phase !== 'qr' || !d.client || typeof d.client.requestPairingCode !== 'function') {
      throw Object.assign(new Error(d.error || 'WhatsApp is still starting. Try again in a few seconds.'), { status: 409 });
    }
    const code = await d.client.requestPairingCode(digits);
    d.pairing = { code: code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code, phone: digits, at: Date.now() };
    return snapshot(d);
  }

  function get(id) { return devices.get(safeId(id)) || null; }

  function newDevice(id, name, dir, proxyUrl = '') {
    return { id, dir: dir || id, name: name || id, phase: 'idle', qr: null, number: '', error: '', errorAt: null, client: null,
      queue: Promise.resolve(), sent: 0, linkedAt: null, createdAt: Date.now(), proxyUrl: normalizeProxyUrl(proxyUrl), _seq: 0, _restoreTimer: null };
  }

  function formatQrError(info) {
    const code = info && info.statusCode ? Number(info.statusCode) : null;
    const rawMsg = (info && info.message) ? String(info.message) : '';
    if (code === 403) {
      return 'WhatsApp blocked or rate-limited this connection (403). Try a proxy or wait a few minutes, then retry.';
    }
    if (code === 405) {
      return 'WhatsApp rejected this connection version (405). Click Refresh / Try again.';
    }
    if (code === 408 || /timed out/i.test(rawMsg)) {
      return 'Timed out connecting to WhatsApp servers. Check network/proxy and try again.';
    }
    if (rawMsg) {
      return `Could not reach WhatsApp (${code ? code + ': ' : ''}${rawMsg.slice(0, 120)}). Try again.`;
    }
    return 'Could not connect to WhatsApp to generate a QR code. Try again.';
  }

  function connect(id, name, force = false) {
    id = safeId(id);
    if (!id) throw Object.assign(new Error('A user id is required.'), { status: 400 });
    let d = devices.get(id);
    if (!d) { d = newDevice(id, name); devices.set(id, d); }
    else if (name && !id.startsWith(LOGIN_PREFIX)) d.name = name;
    if (!force && (d.starting || ['ready', 'qr', 'authenticated', 'starting'].includes(d.phase))) return snapshot(d);
    start(d);
    return snapshot(d);
  }

  function start(d) {
    if (d._restoreTimer) { clearTimeout(d._restoreTimer); d._restoreTimer = null; }
    const seq = (d._seq || 0) + 1;
    d._seq = seq;
    d.phase = 'starting'; d.qr = null; d.error = ''; d.errorAt = null; d.pairing = null;
    const dir = path.join(root, d.dir);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    d.starting = (async () => {
      if (d.client) { d.client.removeAllListeners(); await d.client.destroy().catch(() => {}); }
      if (d._seq !== seq) return;
      const proxyUrl = proxyFor(d);
      const client = createClient(path.join(dir, 'baileys_auth'), 'Chatly', { deviceId: d.id, proxyUrl });
      d.client = client;
      client.on('qr', async value => {
        if (d.client !== client || d._seq !== seq) return;
        d.phase = 'qr';
        try { d.qr = await qrImage(value); } catch (_) { d.phase = 'error'; d.error = 'Could not generate the QR code. Try again.'; d.errorAt = Date.now(); }
      });
      client.on('authenticated', () => { if (d.client === client && d._seq === seq) { d.phase = 'authenticated'; d.qr = null; } });
      client.on('ready', () => {
        if (d.client !== client || d._seq !== seq) return;
        d.phase = 'ready'; d.qr = null; d.error = ''; d.errorAt = null;
        d.number = normalizePhone(client.info?.wid?.user || d.number);
        if (!d.linkedAt) d.linkedAt = Date.now();
        saveMeta(d);
      });
      client.on('auth_failure', () => {
        if (d.client !== client || d._seq !== seq) return;
        d.phase = 'disconnected'; d.qr = null; d.number = ''; d.error = 'This WhatsApp was logged out. Link it again.'; d.errorAt = null;
        try { fs.unlinkSync(metaFile(d)); } catch (_) {}
      });
      client.on('disconnected', info => {
        if (d.client !== client || d._seq !== seq) return;
        if (d.phase === 'ready' || d.phase === 'authenticated') {
          d.phase = 'starting';
          d.error = (info && info.message) || 'Connection interrupted. Reconnecting...';
        } else if (d.phase === 'starting' && info && info.fatalReason) {
          d.phase = 'error';
          d.qr = null;
          d.error = info.fatalReason;
          d.errorAt = Date.now();
        } else if (d.phase === 'starting' && info && info.message) {
          d.error = info.message;
        }
      });
      client.on('qr_error', info => {
        if (d.client !== client || d._seq !== seq) return;
        d.phase = 'error'; d.qr = null;
        d.error = formatQrError(info);
        d.errorAt = Date.now();
      });
      client.on('qr_expired', () => {
        if (d.client !== client || d._seq !== seq) return;
        // An unscanned login QR is dropped: an open login page asks for a fresh one on
        // its next poll, an abandoned page costs nothing. A TM's own device waits for "Link".
        if (d.id.startsWith(LOGIN_PREFIX)) { disconnect(d.id, true).catch(() => {}); return; }
        d.phase = 'disconnected'; d.qr = null; d.error = 'The QR code expired. Click Link to show a new one.'; d.errorAt = null;
      });
      client.on('message_create', message => {
        if (typeof onMessage === 'function') onMessage(d, client, message);
      });
      client.on('message_ack', (message, ack) => {
        if (typeof onAck === 'function') onAck(d, client, message, ack);
      });
      await client.initialize();
    })().catch(err => {
      if (d._seq !== seq) return;
      d.phase = 'error'; d.qr = null;
      d.error = 'WhatsApp could not start for this device. Try again.';
      d.errorAt = Date.now();
      console.error(`[Devices] ${d.id} failed to start:`, err.message);
    }).finally(() => { if (d._seq === seq) d.starting = null; });
  }

  async function disconnect(id, wipe = true) {
    const d = get(id);
    if (!d) return snapshot(null);
    d._seq = (d._seq || 0) + 1;
    if (d._restoreTimer) { clearTimeout(d._restoreTimer); d._restoreTimer = null; }
    d.phase = 'disconnected'; d.qr = null; d.number = ''; d.error = ''; d.errorAt = null;
    if (d.client) {
      const c = d.client; d.client = null;
      c.removeAllListeners();
      if (wipe && typeof c.resetSession === 'function') await c.resetSession().catch(() => {});
      else await c.destroy().catch(() => {});
    }
    if (wipe) {
      try { fs.rmSync(path.join(root, d.dir), { recursive: true, force: true }); } catch (_) {}
      devices.delete(d.id);
    }
    return snapshot(null);
  }

  // A login scan becomes the TM's own device. Any older device of that TM is replaced.
  async function adopt(fromId, toId, name) {
    fromId = safeId(fromId); toId = safeId(toId);
    const d = devices.get(fromId);
    if (!d) throw Object.assign(new Error('That login session has expired. Scan the QR again.'), { status: 404 });
    if (fromId === toId) return snapshot(d);
    const old = devices.get(toId);
    // A newly scanned QR always has fresh Signal keys. Remove the previous
    // session even when it is the same phone; retaining it can make restoreAll
    // pick the stale auth directory on the next restart.
    if (old && old !== d) await disconnect(toId, true);
    // Clean up older duplicate directories left by previous same-number adopts.
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name === d.dir || safeId(entry.name) !== entry.name) continue;
        const dir = path.join(root, entry.name);
        let meta = {};
        try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); } catch (_) {}
        if (safeId(meta.owner || entry.name) === toId) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }
    } catch (err) {
      console.warn(`[Devices] Could not remove superseded session folders for ${toId}:`, err.message);
    }
    devices.delete(fromId);
    d.id = toId;
    if (name) d.name = name;
    devices.set(toId, d);
    saveMeta(d);
    return snapshot(d);
  }

  // Send one message from a TM's own WhatsApp. Serialized per device.
  function send(id, body) {
    const d = get(id);
    const job = (d ? d.queue : Promise.resolve()).then(async () => {
      if (!d || d.phase !== 'ready' || !d.client) {
        throw Object.assign(new Error('This TM\'s WhatsApp is not connected.'), { status: 409, deviceOffline: true });
      }
      const phone = normalizePhone(body.phone);
      if (!/^\d{10,18}$/.test(phone)) throw Object.assign(new Error('Invalid recipient number.'), { status: 400 });
      const message = typeof body.message === 'string' ? body.message : '';
      if (!message.trim() && !body.media) throw Object.assign(new Error('A message is required.'), { status: 400 });
      const recipient = await d.client.getNumberId(phone);
      if (!recipient) throw Object.assign(new Error('This number is not registered on WhatsApp.'), { status: 400 });
      let content = message;
      if (body.media) {
        try { const { MessageMedia } = require('whatsapp-web.js'); content = new MessageMedia(body.media.mimetype, body.media.data, body.media.filename || 'attachment'); }
        catch (_) { content = body.media; }
      }
      const sendOpts = body.media
        ? {
            sendAudioAsVoice: Boolean(body.media.voice && String(body.media.mimetype || '').startsWith('audio/')),
            caption: message,
            ...(Array.isArray(body.media.waveform) && body.media.waveform.length === 64 ? { waveform: body.media.waveform } : {})
          }
        : {};
      const sent = await submitOnce(d.client, recipient._serialized, content, 60000, sendOpts);
      d.sent = (d.sent || 0) + 1;
      if (typeof onMessage === 'function') onMessage(d, d.client, sent, phone);
      return { success: true, dispatch_mode: 'tm_device', from_number: d.number, to_number: phone, message_id: sent?.id?._serialized || ('dev_' + Date.now()) };
    });
    if (d) d.queue = job.catch(() => {});
    return job;
  }

  function list() {
    return [...devices.values()].filter(d => !d.id.startsWith(LOGIN_PREFIX)).map(snapshot);
  }

  function isReady(id) { const d = get(id); return !!(d && d.phase === 'ready'); }

  // Bring back every TM that had linked before the restart (staggered so many closers don't stampede WhatsApp at boot).
  function restoreAll({ staggerMs = 150 } = {}) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }).filter(e => e.isDirectory()); } catch (_) {}
    let idx = 0;
    for (const e of entries) {
      const dir = e.name;
      if (safeId(dir) !== dir) continue;
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(root, dir, 'meta.json'), 'utf8')); } catch (_) {}
      const owner = safeId(meta.owner || dir);
      const hasCreds = fs.existsSync(path.join(root, dir, 'baileys_auth', 'creds.json'));
      // Unclaimed login scans are not kept across restarts.
      if (!hasCreds || owner.startsWith(LOGIN_PREFIX)) {
        if (owner.startsWith(LOGIN_PREFIX)) { try { fs.rmSync(path.join(root, dir), { recursive: true, force: true }); } catch (_) {} }
        continue;
      }
      if (devices.has(owner)) continue;
      const d = newDevice(owner, meta.name || owner, dir, meta.proxy_url || meta.proxy || '');
      d.number = meta.number || '';
      d.linkedAt = meta.linkedAt || null;
      d.phase = 'starting';
      devices.set(owner, d);
      const delay = idx * Math.max(0, Number(staggerMs) || 0);
      idx++;
      if (delay === 0) {
        start(d);
      } else {
        d._restoreTimer = setTimeout(() => {
          d._restoreTimer = null;
          if (devices.get(owner) === d && !d.client && !d.starting && d.phase === 'starting') {
            start(d);
          }
        }, delay);
      }
    }
  }

  function setProxy(id, proxyUrl = '') {
    id = safeId(id);
    if (!id) throw Object.assign(new Error('A user id is required.'), { status: 400 });
    const raw = String(proxyUrl || '').trim();
    const norm = raw ? normalizeProxyUrl(raw) : '';
    if (raw && !norm) {
      throw Object.assign(new Error('Invalid proxy URL. Use http://, https://, socks5://, or socks5h://.'), { status: 400 });
    }
    let d = devices.get(id);
    if (!d) {
      d = newDevice(id, id, id, norm);
      devices.set(id, d);
      fs.mkdirSync(path.join(root, d.dir), { recursive: true, mode: 0o700 });
      saveMeta(d);
      return snapshot(d);
    }
    d.proxyUrl = norm;
    saveMeta(d);
    if (d.client || ['ready', 'qr', 'authenticated', 'starting'].includes(d.phase)) {
      start(d);
    }
    return snapshot(d);
  }

  // Drop login scans nobody claimed (abandoned signups), so they don't stay linked.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const d of [...devices.values()]) {
      if (d.id.startsWith(LOGIN_PREFIX) && now - (d.createdAt || now) > LOGIN_TTL_MS) disconnect(d.id, true).catch(() => {});
    }
  }, 5 * 60 * 1000);
  if (sweeper.unref) sweeper.unref();

  async function closeAll() {
    clearInterval(sweeper);
    for (const d of devices.values()) {
      d._seq = (d._seq || 0) + 1;
      if (d._restoreTimer) { clearTimeout(d._restoreTimer); d._restoreTimer = null; }
      if (d.client) { d.client.removeAllListeners(); await d.client.destroy().catch(() => {}); }
    }
  }

  const clients = () => [...devices.values()].filter(d => d.client && d.phase === 'ready').map(d => d.client);
  // The live client of one TM's linked WhatsApp (for presence), or null if it is not connected.
  const clientOf = id => { const d = get(id); return d && d.phase === 'ready' && d.client ? d.client : null; };

  return { connect, disconnect, adopt, send, list, get: id => snapshot(get(id)), isReady, restoreAll, closeAll, clients, clientOf, pairWithPhone, setProxy };
}

module.exports = { createDevicePool, normalizePhone, samePhone };
