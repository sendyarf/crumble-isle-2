// Development tool, not part of the game: drives installed Chrome over the DevTools protocol to
// open a staged scene, wait for window.__shotReady, and save a real JPEG render.
// usage: node tools/shoot.mjs <url> <out.jpg> [width] [height] [quality]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , url, outPath, widthArg = '1280', heightArg = '720', qualityArg = '82'] = process.argv;
const width = Number(widthArg);
const height = Number(heightArg);
const quality = Number(qualityArg);

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'google-chrome',
].filter(Boolean);

const port = 9400 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'ci-shot-'));
let child;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(path, options) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, options);
  return res.json();
}

function launch(candidate) {
  child = spawn(candidate, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--mute-audio',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--window-size=' + width + ',' + height,
    'about:blank',
  ], { stdio: 'ignore' });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      }
    };
  }

  send(method, params = {}) {
    this.id += 1;
    const id = this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function openSocket(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => resolve(ws);
    ws.onerror = (event) => reject(new Error(String(event?.message ?? 'websocket error')));
  });
}

async function main() {
  let lastError;
  for (const candidate of CANDIDATES) {
    try {
      launch(candidate);
      for (let i = 0; i < 80; i += 1) {
        try {
          await fetchJson('/json/version');
          lastError = null;
          break;
        } catch {
          await sleep(120);
        }
      }
      if (!lastError) break;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw lastError;

  const target = await fetchJson(`/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  const ws = await openSocket(target.webSocketDebuggerUrl);
  const cdp = new Cdp(ws);

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  let ready = false;
  for (let i = 0; i < 200; i += 1) {
    await sleep(120);
    const result = await cdp.send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true }).catch(() => null);
    if (result?.result?.value === true) {
      ready = true;
      break;
    }
  }
  const logs = await cdp.send('Runtime.evaluate', {
    expression: 'JSON.stringify(window.__shotLog ?? [])',
    returnByValue: true,
  }).catch(() => null);
  if (logs?.result?.value) console.log('page log:', logs.result.value);

  if (!ready) throw new Error('scene never became ready');
  await sleep(350);
  const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
  writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log(`saved ${outPath} (${(Buffer.from(shot.data, 'base64').length / 1024).toFixed(1)} KiB)`);
  ws.close();
}

main()
  .catch((error) => {
    console.error('shoot failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (child) child.kill();
  });
