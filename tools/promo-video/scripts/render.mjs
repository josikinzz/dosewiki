import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const mode = process.argv[2] || "stills";
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
page.on("console", (m) => { if (m.type() === "error") console.error("page:", m.text()); });
page.on("pageerror", (e) => console.error("pageerror:", e.message));
await page.goto(`http://127.0.0.1:${port}/stage/index.html`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const { duration, fps } = await page.evaluate(() => ({ duration: window.__stage.duration, fps: window.__stage.fps }));
console.log("duration", duration.toFixed(2), "s");

const frameEl = page.locator("#frame");
fs.mkdirSync(root + "out", { recursive: true });
const cueData = JSON.stringify(await page.evaluate(() => ({ cues: window.__stage.cues, duration: window.__stage.duration, segments: window.__stage.segments })));
if (mode !== "video") fs.writeFileSync(root + "out/cues.preview.json", cueData);
if (mode === "cues") {
  console.log("wrote out/cues.preview.json");
} else if (mode === "stills") {
  const times = (process.argv[3] || "1.5,4.2,6,9,12,15,18.5,21,24").split(",").map(Number);
  fs.mkdirSync(root + "out/stills", { recursive: true });
  for (const t of times) {
    await page.evaluate((v) => window.__stage.renderAt(v), t);
    await frameEl.screenshot({ path: `${root}out/stills/t${t.toFixed(2)}.jpg`, type: "jpeg", quality: 92 });
  }
} else {
  fs.mkdirSync(root + "out", { recursive: true });
  const total = Math.round(duration * fps);
  const outFile = root + "out/dosewiki-open-data-ad.silent.mp4";
  const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", outFile], { stdio: ["pipe", "inherit", "inherit"] });
  const started = Date.now();
  for (let i = 0; i < total; i++) {
    await page.evaluate((v) => window.__stage.renderAt(v), i / fps);
    const buf = await frameEl.screenshot({ type: "jpeg", quality: 96 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % 60 === 0) console.log(`frame ${i}/${total} ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  const [code, signal] = await new Promise((r) => ff.on("close", (c, s) => r([c, s])));
  if (code !== 0) throw new Error(`ffmpeg failed (code ${code}, signal ${signal}); ${outFile} is incomplete`);
  fs.writeFileSync(root + "out/cues.json", cueData);
  console.log("wrote", outFile, "and out/cues.json");
}
await browser.close();
server.close();
