'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { getWaVersion, invalidateWaVersionCache } = require('../baileys-client');
const { createDevicePool } = require('../devices');
const { createService } = require('../service');

test('getWaVersion prefers newest live version and never poisons cache on failure', async () => {
  invalidateWaVersionCache();
  let calls = 0;
  // First call: Baileys returns isLatest:false stale version, WaWeb rejects -> falls back cleanly
  const vFallback = await getWaVersion({
    fetchWaWeb: async () => { calls++; throw new Error('network down'); },
    fetchBaileys: async () => { calls++; return { version: [2, 3000, 1043857760], isLatest: false }; }
  });
  assert.equal(calls, 2);
  assert.equal(vFallback[0], 2);
  assert.equal(vFallback[1], 3000);
  assert.ok(vFallback[2] >= 1056722174);

  // Invalidate (e.g. after 405 or cooldown) -> next call recovers when WaWeb/Baileys succeeds
  invalidateWaVersionCache();
  const vRecovered = await getWaVersion({
    fetchWaWeb: async () => ({ version: [2, 3000, 1056999111], isLatest: true }),
    fetchBaileys: async () => ({ version: [2, 3000, 1056491763], isLatest: true })
  });
  assert.deepEqual(vRecovered, [2, 3000, 1056999111]);

  // Cached live version is reused across concurrent connects
  const cached = await getWaVersion({
    fetchWaWeb: async () => { throw new Error('should not be called while fresh'); },
    fetchBaileys: async () => { throw new Error('should not be called while fresh'); }
  });
  assert.deepEqual(cached, [2, 3000, 1056999111]);
  invalidateWaVersionCache();
});

test('devicePool surfaces pre-QR qr_error and fatal 403 instead of looping starting state', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatly-qrerr-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const clients = [];
  const pool = createDevicePool({
    dataDir,
    qrImage: async v => v,
    createClient: () => {
      const c = new EventEmitter();
      c.initialize = async () => {};
      c.destroy = async () => {};
      clients.push(c);
      return c;
    }
  });
  t.after(() => pool.closeAll());

  // 1) Anonymous login_* device hitting 405/connection error surfaces error state (not deleted into infinite starting loop)
  pool.connect('login_abc123', 'Login');
  await new Promise(r => setImmediate(r));
  clients[0].emit('qr_error', { statusCode: 405, message: 'Connection Failure' });
  const loginSnap = pool.get('login_abc123');
  assert.equal(loginSnap.state, 'error');
  assert.match(loginSnap.message, /405/);
  assert.ok(typeof loginSnap.error_at === 'number' && loginSnap.error_at > 0);

  // 2) Closer device hitting 403 during starting surfaces error instead of staying stuck on 'starting'
  pool.connect('tm-closer-1', 'Closer');
  await new Promise(r => setImmediate(r));
  clients[1].emit('disconnected', { statusCode: 403, fatalReason: 'WhatsApp restricted this connection (403).' });
  const closerSnap = pool.get('tm-closer-1');
  assert.equal(closerSnap.state, 'error');
  assert.match(closerSnap.message, /403/);
});

test('devicePool restoreAll staggers device startups and closeAll cancels pending timers', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatly-stagger-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  for (const id of ['TM-A', 'TM-B', 'TM-C']) {
    const authDir = path.join(dataDir, 'devices', id, 'baileys_auth');
    fs.mkdirSync(authDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'devices', id, 'meta.json'), JSON.stringify({ owner: id, name: id }));
    fs.writeFileSync(path.join(authDir, 'creds.json'), JSON.stringify({ me: { id: '923000000000@s.whatsapp.net' } }));
  }

  const startedAt = [];
  const pool = createDevicePool({
    dataDir,
    qrImage: async v => v,
    createClient: (_authPath, _name, opts) => {
      startedAt.push({ id: opts.deviceId, t: Date.now() });
      const c = new EventEmitter();
      c.initialize = async () => {};
      c.destroy = async () => {};
      return c;
    }
  });

  pool.restoreAll({ staggerMs: 40 });
  // All devices visible immediately in starting phase
  assert.equal(pool.list().length, 3);
  assert.ok(pool.list().every(d => d.state === 'starting'));

  await new Promise(r => setTimeout(r, 140));
  assert.equal(startedAt.length, 3);
  assert.ok(startedAt[2].t - startedAt[0].t >= 60, 'expected staggered startup across restored devices');
  await pool.closeAll();
});

test('service reports pre-QR errors clearly on /status instead of stale waiting state', async t => {
  const client = new EventEmitter();
  client.initialize = async () => {};
  client.destroy = async () => {};
  const token = 'test-token-'.repeat(5);
  const service = createService({ token, createClient: () => client, qrImage: async v => v });
  await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
  t.after(() => service.close());

  service.connect();
  await new Promise(r => setImmediate(r));
  client.emit('qr_error', { statusCode: 405, message: 'Connection Failure' });
  const snap = service.snapshot();
  assert.equal(snap.state, 'error');
  assert.match(snap.message, /405/);
});

test('devicePool vaults ready closer sessions and reconnects without relinking when devices dir is missing', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatly-vault-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const clients = [];
  const pool = createDevicePool({
    dataDir: dir,
    qrImage: async v => v,
    createClient: authPath => {
      const c = new EventEmitter();
      c.info = { wid: { user: '923001234567' } };
      c.initialize = async () => {
        fs.mkdirSync(authPath, { recursive: true });
        fs.writeFileSync(path.join(authPath, 'creds.json'), JSON.stringify({ noiseKey: { pub: 1 }, signedIdentityKey: { pub: 2 } }));
      };
      c.destroy = async () => {};
      clients.push(c);
      return c;
    }
  });

  pool.connect('EMP-VAULT-1', 'Erij');
  await new Promise(r => setImmediate(r));
  clients[0].emit('ready');
  await new Promise(r => setImmediate(r));

  const readySnap = pool.get('EMP-VAULT-1');
  assert.equal(readySnap.state, 'ready');
  assert.equal(readySnap.has_vault, true);

  // Simulate devices/<id> folder lost/corrupted while vault remains intact
  fs.rmSync(path.join(dir, 'devices', 'EMP-VAULT-1'), { recursive: true, force: true });
  clients[0].emit('qr_error', { statusCode: 500, message: 'temporary bridge error' });
  assert.equal(pool.get('EMP-VAULT-1').state, 'error');

  // Admin reconnects from vault without wiping or requiring a QR scan
  const rec = pool.reconnect('EMP-VAULT-1');
  assert.equal(rec.state, 'starting');
  await new Promise(r => setImmediate(r));
  assert.ok(fs.existsSync(path.join(dir, 'devices', 'EMP-VAULT-1', 'baileys_auth', 'creds.json')));
  await pool.closeAll();
});

test('devicePool reconnectAll heals errored devices and skips confirmed authFailed devices', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatly-recall-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const clients = {};
  const pool = createDevicePool({
    dataDir: dir,
    qrImage: async v => v,
    createClient: (authPath, _name, opts) => {
      const c = new EventEmitter();
      c.info = { wid: { user: '923009998877' } };
      c.initialize = async () => {
        fs.mkdirSync(authPath, { recursive: true });
        fs.writeFileSync(path.join(authPath, 'creds.json'), JSON.stringify({ noiseKey: { pub: 1 }, signedIdentityKey: { pub: 2 } }));
      };
      c.destroy = async () => {};
      clients[opts.deviceId] = c;
      return c;
    }
  });

  pool.connect('EMP-1', 'Closer 1');
  pool.connect('EMP-2', 'Closer 2');
  await new Promise(r => setImmediate(r));

  clients['EMP-1'].emit('qr_error', { statusCode: 428, message: 'dropped' });
  clients['EMP-2'].emit('auth_failure');

  const res = pool.reconnectAll({ staggerMs: 0 });
  assert.equal(res.success, true);
  assert.deepEqual(res.reconnected, ['EMP-1']);
  assert.equal(pool.get('EMP-2').needs_relink, true);
  await pool.closeAll();
});
