#!/usr/bin/env node
// Render one title-card HTML page to a PNG with headless Chromium over CDP.
//
// Usage:
//   node scripts/render-title-card.mjs <chrome-bin> <html-file> <out.png>
//        <width> <height> <deviceScaleFactor>
//
// No npm dependencies: drives the DevTools protocol over Node's built-in
// WebSocket. Text is rasterized by Chromium's own font engine (Skia) —
// the same engine that renders the site's HTML titles — which is the
// entire point of the 2026-12-10 pipeline replacement: the old Pillow
// rasterizer baked stepped glyph edges into every card.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [chromeBin, htmlFile, outPath, wArg, hArg, dsfArg] = process.argv.slice(2);
const width = parseInt(wArg, 10);
const height = parseInt(hArg, 10);
const dsf = parseFloat(dsfArg);

function fail(msg) {
  console.error(`render-title-card: ${msg}`);
  process.exit(1);
}

const profileDir = mkdtempSync(join(tmpdir(), 'card-chrome-'));
const chrome = spawn(chromeBin, [
  '--headless',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  '--disable-software-rasterizer',
  '--no-first-run',
  '--hide-scrollbars',
  '--remote-debugging-port=0',
  `--user-data-dir=${profileDir}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  const timer = setTimeout(() => reject(new Error('timed out waiting for DevTools endpoint')), 60000);
  chrome.stderr.on('data', (d) => {
    buf += d.toString();
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) { clearTimeout(timer); resolve(m[1]); }
  });
  chrome.on('exit', (code) => { clearTimeout(timer); reject(new Error(`chrome exited early (${code})`)); });
}).catch((e) => { fail(e.message); });

const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let nextId = 0;
const pending = new Map();
const eventWaiters = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  } else if (msg.method) {
    for (let i = eventWaiters.length - 1; i >= 0; i--) {
      if (eventWaiters[i].method === msg.method && eventWaiters[i].sessionId === msg.sessionId) {
        eventWaiters[i].resolve(msg.params);
        eventWaiters.splice(i, 1);
      }
    }
  }
};

function send(method, params = {}, sessionId) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
}

function waitEvent(method, sessionId, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const entry = { method, sessionId, resolve };
    eventWaiters.push(entry);
    setTimeout(() => {
      const i = eventWaiters.indexOf(entry);
      if (i >= 0) { eventWaiters.splice(i, 1); reject(new Error(`timed out waiting for ${method}`)); }
    }, timeoutMs);
  });
}

try {
  const url = pathToFileURL(htmlFile).href;
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: dsf, mobile: false,
  }, sessionId);
  const loaded = waitEvent('Page.loadEventFired', sessionId);
  await send('Page.navigate', { url }, sessionId);
  await loaded;

  // Wait until the page's own fit script signals readiness (it runs after
  // document.fonts.ready so canvas measurements use the real font).
  const deadline = Date.now() + 30000;
  for (;;) {
    const { result } = await send('Runtime.evaluate', {
      expression: `window.__cardError ? 'ERR:' + window.__cardError
        : (window.__cardReady === true ? 'OK' : '')`,
      returnByValue: true,
    }, sessionId);
    const v = result && result.value;
    if (v === 'OK') break;
    if (typeof v === 'string' && v.startsWith('ERR:')) fail(`page error: ${v.slice(4)}`);
    if (Date.now() > deadline) fail('page never signalled __cardReady');
    await new Promise((r) => setTimeout(r, 100));
  }

  const { data } = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: false,
  }, sessionId);
  writeFileSync(outPath, Buffer.from(data, 'base64'));
} catch (e) {
  fail(e.message);
} finally {
  try { ws.close(); } catch {}
  chrome.kill('SIGKILL');
  rmSync(profileDir, { recursive: true, force: true });
}
