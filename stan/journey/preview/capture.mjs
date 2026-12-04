// Capture every shell screen at phone/tablet/desktop/wide (Stan visual gate).
// Uses CDP device emulation: plain --window-size clamps to a 500px minimum
// in headless Chrome, which crops (not reflows) a 390px phone shot.
// Usage: node capture.mjs <output-dir>
import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = process.argv[2];
if (!out) { console.error("output dir required"); process.exit(1); }
mkdirSync(out, { recursive: true });
const dir = dirname(fileURLToPath(import.meta.url));
const chrome = process.env.CHROME ||
  `${process.env.HOME}/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome`;
const port = 9334;
const proc = spawn(chrome, ["--headless", "--disable-gpu", "--no-sandbox",
  `--remote-debugging-port=${port}`, "about:blank"], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    wsUrl = tabs[0]?.webSocketDebuggerUrl;
  } catch { await sleep(200); }
}
if (!wsUrl) { proc.kill(); throw new Error("chrome CDP did not start"); }

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const i = ++id; pending.set(i, resolve);
  ws.send(JSON.stringify({ id: i, method, params }));
});

await send("Page.enable");
const sizes = [[390, 844], [768, 1024], [1280, 900], [1920, 1080]];
const screens = ["journey", "templates", "account", "branch", "seams"];
for (const [w, h] of sizes) {
  await send("Emulation.setDeviceMetricsOverride",
    { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  for (const screen of screens) {
    await send("Page.navigate", { url: `file://${join(dir, "index.html")}?screen=${screen}` });
    await sleep(600);
    const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    writeFileSync(join(out, `${screen}-${w}.png`), Buffer.from(data, "base64"));
    console.log(`captured ${screen}-${w}.png`);
  }
}
ws.close(); proc.kill();
