import { chromium } from "playwright-core";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const FPS = 30;
const VW = 540;
const VH = 500;
const DPR = 2;
const site = fileURLToPath(new URL("../stage/site/", import.meta.url));
const out = fileURLToPath(new URL("../stage/site.capturing/", import.meta.url));
const viewerSource = fs.readFileSync(new URL("./json-viewer.js", import.meta.url), "utf8");
const traySource = fs.readFileSync(new URL("./download-tray.js", import.meta.url), "utf8");
const fxSource = `(() => {
  if (window.__fx) return;
  const st = document.createElement("style");
  st.textContent = "*, *::before, *::after { transition: none !important; }";
  document.head.appendChild(st);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const easeOut = (k) => 1 - Math.pow(1 - clamp01(k), 3);
  const fx = [];
  let last = 0;
  const glowText = (g) => g > 0.01 ? "0 0 6px rgba(231,168,251," + (0.95 * g).toFixed(3) + "), 0 0 16px rgba(200,120,255," + (0.7 * g).toFixed(3) + ")" : "";
  const pressScale = (d, depth) => d < 0 ? 1 : d < 3 ? 1 - depth * ((d + 1) / 3) : 1 - depth * Math.cos(((d - 3) / 10) * Math.PI * 1.5) * Math.pow(1 - clamp01((d - 3) / 10), 2);
  window.__fx = {
    add(el, kind, opts = {}) { fx.push({ el, kind, start: last + 1, ...opts }); },
    tile(sel, kind) { const el = document.querySelector(sel); if (el) this.add(el, kind); },
    pill(label) { const el = document.querySelector('button[aria-label="' + label + '"]'); if (el) this.add(el, "pill"); },
    render(f) {
      last = f;
      for (const e of fx) {
        const d = f - e.start;
        if (e.kind === "tile-hover" || e.kind === "tile-press") {
          const icon = e.el.querySelector(".theme-home-nav-icon");
          const label = e.el.querySelector(".theme-home-nav-label");
          if (e.kind === "tile-hover") {
            const g = easeOut((d + 1) / 8);
            icon.style.boxShadow = "0 0 " + (22 * g).toFixed(1) + "px rgba(200,120,255," + (0.55 * g).toFixed(3) + "), inset 0 0 0 1px rgba(231,168,251," + (0.8 * g).toFixed(3) + ")";
            label.style.color = "color-mix(in srgb, #fbeaff " + Math.round(g * 100) + "%, currentColor)";
            label.style.textShadow = glowText(g);
            icon.style.transform = "scale(" + (1 + 0.05 * g).toFixed(4) + ")";
          } else {
            icon.style.transform = "scale(" + (1.05 * pressScale(d, 0.1)).toFixed(4) + ")";
            label.style.textShadow = glowText(1 + Math.max(0, 1 - d / 6));
          }
        } else if (e.kind === "pill") {
          const g = Math.max(0, 1 - Math.max(0, d) / 22);
          const s = pressScale(d, 0.035);
          e.el.style.transform = s === 1 ? "" : "scale(" + s.toFixed(4) + ")";
          e.el.style.boxShadow = g > 0 ? "0 0 " + (20 * g).toFixed(1) + "px rgba(200,120,255," + (0.6 * g).toFixed(3) + "), inset 0 0 0 1px rgba(231,168,251," + (0.9 * g).toFixed(3) + ")" : "";
          e.el.style.textShadow = glowText(g);
          e.el.style.color = g > 0 ? "color-mix(in srgb, #fbeaff " + Math.round(g * 100) + "%, var(--theme-accent-strong, #e7a8fb))" : "";
        }
      }
    },
  };
})()`;
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR, colorScheme: "dark", acceptDownloads: true });
const page = await context.newPage();
page.on("download", (d) => d.cancel().catch(() => {}));

const frames = [];
const events = [];
let frame = 0;
let cursor = { x: 400, y: 260 };
let pressed = 0;
let segment = "home";

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const urlLabel = () => page.url().replace(/^https?:\/\//, "").replace(/\/$/, "");

async function shoot() {
  const file = `${String(frame).padStart(4, "0")}.jpg`;
  await page.evaluate((f) => {
    window.__fx?.render(f);
    window.__tray?.render(f);
    window.__viewer?.tick?.(f);
  }, frame);
  await page.screenshot({ path: out + file, type: "jpeg", quality: 90 });
  frames.push({ frame, file, cursor: { ...cursor }, pressed, url: urlLabel(), segment });
  frame += 1;
  pressed = Math.max(0, pressed - 1);
}
const mark = (type, data = {}) => events.push({ type, frame, ...data });

async function hold(seconds) {
  for (let i = 0, n = Math.round(seconds * FPS); i < n; i++) await shoot();
}

async function moveCursor(to, seconds) {
  const from = { ...cursor };
  const n = Math.round(seconds * FPS);
  for (let i = 1; i <= n; i++) {
    const k = ease(i / n);
    const arc = Math.sin(Math.PI * k) * 30;
    cursor = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k - arc };
    await page.mouse.move(cursor.x, cursor.y);
    await shoot();
  }
}

async function scrollTo(y, seconds, cursorTo) {
  const start = await page.evaluate(() => scrollY);
  mark("scroll", { label: "page", dur: seconds });
  const cFrom = { ...cursor };
  for (let i = 1, n = Math.round(seconds * FPS); i <= n; i++) {
    const k = ease(i / n);
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), start + (y - start) * k);
    if (cursorTo) {
      cursor = { x: cFrom.x + (cursorTo.x - cFrom.x) * k, y: cFrom.y + (cursorTo.y - cFrom.y) * k };
      await page.mouse.move(cursor.x, cursor.y);
    }
    await shoot();
  }
}

async function viewTo(line, seconds, cursorTo) {
  const start = await page.evaluate(() => window.__viewer.line);
  mark("scroll", { label: "code", dur: seconds });
  const cFrom = { ...cursor };
  for (let i = 1, n = Math.round(seconds * FPS); i <= n; i++) {
    const k = ease(i / n);
    await page.evaluate((v) => window.__viewer.view(v), start + (line - start) * k);
    if (cursorTo) cursor = { x: cFrom.x + (cursorTo.x - cFrom.x) * k, y: cFrom.y + (cursorTo.y - cFrom.y) * k };
    await shoot();
  }
}

async function settle() {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
}

await page.goto("https://dose.wiki/", { waitUntil: "networkidle" });
await page.addStyleTag({ content: "main.theme-home-shell { max-height: none !important; overflow: visible !important; }" });
await settle();
await page.evaluate(fxSource);
await page.evaluate(() => { document.querySelector(".app-content").style.transform = "translateY(0px)"; });
await page.waitForTimeout(200);
await page.mouse.move(cursor.x, cursor.y);
await hold(0.5);
const aboutBox = await page.locator("main a[href='/about']:visible").first().boundingBox();
const lift = Math.max(0, aboutBox.y + aboutBox.height + 34 - (VH - 120));
{
  const cFrom = { ...cursor };
  mark("scroll", { label: "page", dur: 0.9 });
  for (let i = 1, n = Math.round(0.9 * FPS); i <= n; i++) {
    const k = ease(i / n);
    await page.evaluate((y) => { document.querySelector(".app-content").style.transform = `translateY(${-y}px)`; }, lift * k);
    cursor = { x: cFrom.x + (330 - cFrom.x) * k, y: cFrom.y + (300 - cFrom.y) * k };
    await page.mouse.move(cursor.x, cursor.y);
    await shoot();
  }
}
await hold(0.15);
const about = await page.locator("main a[href='/about']:visible").first().boundingBox();
console.log("about box", about);
await moveCursor({ x: about.x + about.width / 2, y: about.y + about.height / 2 - 10 }, 0.75);
await page.evaluate(() => window.__fx.tile("main a[href='/about']", "tile-hover"));
await hold(0.4);
pressed = 6;
mark("click", { label: "about" });
await page.evaluate(() => window.__fx.tile("main a[href='/about']", "tile-press"));
await shoot();
await shoot();
await Promise.all([page.waitForURL("**/about"), page.mouse.click(cursor.x, cursor.y)]);
await page.waitForLoadState("networkidle");
await page.evaluate(() => {
  const c = document.querySelector(".app-content");
  if (c) c.style.transform = "";
  document.querySelectorAll("style").forEach((st) => { if (st.textContent.includes("theme-home-shell")) st.remove(); });
  window.scrollTo({ top: 0, behavior: "instant" });
});
await settle();
segment = "about";
await page.evaluate(fxSource);
await page.mouse.move(cursor.x, cursor.y);
await hold(0.6);

const downloadsTop = await page.evaluate(() => {
  const h = [...document.querySelectorAll("h2")].find((e) => /Downloads/.test(e.textContent));
  return h.getBoundingClientRect().top + scrollY;
});
await scrollTo(downloadsTop - 112, 2.2, { x: 330, y: 300 });
await hold(0.2);

const pills = await page.$$eval("button[aria-label^='Download']", (bs) =>
  bs.map((b) => {
    const r = b.getBoundingClientRect();
    const re = /\d[\d.,]*\s*(KB|MB|GB)/;
    const label = b.getAttribute("aria-label");
    const size = (label.match(re) || b.textContent.match(re) || b.parentElement.textContent.match(re) || [""])[0];
    return { label, size, x: r.left + r.width * 0.42, y: r.top + r.height / 2 };
  }),
);
await page.evaluate(traySource);
for (const [i, pill] of pills.slice(0, 5).entries()) {
  await moveCursor({ x: pill.x, y: pill.y }, i === 0 ? 0.6 : 0.33);
  pressed = 6;
  const name = pill.label.replace(/^Download /, "").replace(/,.*$/, "");
  const size = pill.size || (await page.evaluate(async (n) => {
    const b = (await (await fetch(`/open-data/${n}`)).arrayBuffer()).byteLength;
    return b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`;
  }, name));
  console.log("size", name, JSON.stringify(size));
  const started = page.waitForEvent("download", { timeout: 20000 });
  await page.mouse.click(cursor.x, cursor.y);
  await started;
  mark("download", { label: name });
  await page.evaluate(([n, sz, f, l]) => { window.__tray.add(n, sz, f); window.__fx.pill(l); }, [name, size, frame, pill.label]);
  await hold(i === 0 ? 0.45 : 0.22);
}
await hold(0.55);

const openAt = await page.evaluate(() => window.__tray.openRect(0));
const rowRect = await page.evaluate(() => window.__tray.rect(0));
await page.evaluate(() => window.__tray.hover(0));
mark("hover", { label: "open" });
await moveCursor({ x: openAt.x - 2, y: openAt.y }, 0.55);
await hold(0.25);
pressed = 6;
mark("click", { label: "open-json" });
await page.evaluate(() => window.__tray.press(0));
await shoot();
await shoot();
const lastAbout = (await page.screenshot({ type: "jpeg", quality: 90 })).toString("base64");
segment = "json";
await page.route("**/open-data/SubstanceIndex.json", async (route) => {
  const response = await route.fetch();
  const headers = { ...response.headers() };
  delete headers["content-disposition"];
  headers["content-type"] = "text/plain; charset=utf-8";
  delete headers["content-encoding"];
  delete headers["content-length"];
  await route.fulfill({ status: 200, headers, body: await response.body() });
});
await page.goto("https://dose.wiki/open-data/SubstanceIndex.json", { waitUntil: "load", timeout: 120000 });
await page.evaluate(viewerSource);
await page.waitForFunction(() => window.__viewer && window.__viewer.ready, null, { timeout: 120000 });
await page.evaluate(() => document.fonts.ready);
const marks = await page.evaluate(() => window.__viewer.marks);
console.log("marks", marks);
cursor = { x: 300, y: 300 };
await page.mouse.move(cursor.x, cursor.y);
await page.evaluate(() => window.__viewer.view(0));
await page.evaluate(([img, r]) => {
  document.documentElement.style.background = `#0b0810 url(data:image/jpeg;base64,${img}) 0 0 / 100% 100% no-repeat`;
  document.body.style.background = "#0b0810";
  const B = document.body.style;
  B.position = "relative";
  B.overflow = "hidden";
  B.transformOrigin = "0 0";
  window.__openAnim = (k) => {
    const e = k >= 1 ? 1 : 1 - Math.pow(2, -9 * k) * Math.cos(k * 4.2) * (1 - k);
    const W = innerWidth, H = innerHeight;
    const s0 = r.h / H;
    const sc = s0 + (1 - s0) * e;
    const cx = r.x + r.w / 2 + (W / 2 - r.x - r.w / 2) * e;
    const cy = r.y + r.h / 2 + (H / 2 - r.y - r.h / 2) * e;
    B.transform = k >= 1 ? "none" : `translate(${cx - (W / 2) * sc}px, ${cy - (H / 2) * sc}px) scale(${sc})`;
    B.borderRadius = k >= 1 ? "0" : `${(1 - e) * 40 + 10}px`;
    B.boxShadow = k >= 1 ? "none" : `0 0 0 2px rgba(231,168,251,${0.8 * (1 - k)}), 0 20px 60px rgba(0,0,0,0.7), 0 0 50px rgba(200,130,255,${0.6 * (1 - k)})`;
    B.opacity = String(Math.min(1, 0.35 + k * 2));
  };
  window.__openAnim(0);
}, [lastAbout, rowRect]);
for (let i = 1, n = 14; i <= n; i++) {
  if (i === 9) await page.evaluate(() => window.__viewer.popChips());
  await page.evaluate((k) => window.__openAnim(k), i / n);
  await shoot();
}
await page.evaluate(() => { document.documentElement.style.background = "#0b0810"; });
await hold(0.9);

const search = await page.locator("#dw-search").boundingBox();
await moveCursor({ x: search.x + 40, y: search.y + search.height / 2 }, 0.5);
pressed = 6;
mark("click", { label: "search" });
await page.evaluate(() => window.__viewer.focus());
await shoot();
for (const ch of ["L", "LS", "LSD"]) {
  mark("type", { label: ch });
  await page.evaluate((v) => window.__viewer.type(v), ch);
  await hold(0.12);
}
const HL_LEAD = 5;
const hlAfter = (m, seconds) => page.evaluate(([i, d]) => window.__viewer.highlight(i, d), [m, Math.max(0, Math.round(seconds * FPS) - HL_LEAD)]);
mark("jump", { label: "lsd" });
await hlAfter(marks.lsd, 0.9);
await viewTo(marks.lsd - 2, 0.9, { x: 420, y: 330 });
await hold(0.9);
mark("section", { label: "dosage" });
await hlAfter(marks.dosage, 1.1);
await viewTo(marks.dosage - 3, 1.1);
await hold(0.4);
await viewTo(marks.dosage + 9, 1.4);
await hold(0.6);
mark("section", { label: "interactions" });
await hlAfter(marks.interactions, 1.1);
await viewTo(marks.interactions - 2, 1.1);
await hold(1.2);
mark("section", { label: "legality" });
await hlAfter(marks.legality, 1.0);
await viewTo(marks.legality - 2, 1.0);
await hold(0.8);

const files = await page.evaluate(() => window.__viewer.files);
for (let i = 1; i < files.length; i++) {
  const tab = await page.evaluate((n) => window.__viewer.revealTab(n, 10), i);
  await moveCursor({ x: tab.x + tab.w / 2, y: tab.y + tab.h / 2 }, i === 1 ? 0.45 : 0.35);
  pressed = 6;
  mark("click", { label: `tab:${files[i].tab}` });
  await page.evaluate((n) => window.__viewer.open(n), i);
  await shoot();
  if (files[i].marks) {
    await hold(0.2);
    await hlAfter(files[i].marks.focus, 0.8);
    await viewTo(files[i].marks.focus - 2, 0.8, { x: 380, y: 330 });
    await hold(0.75);
  } else {
    await hold(0.25);
    const end = Math.max(0, Math.min(2400, (await page.evaluate(() => window.__viewer.gridHeight())) - (VH - 98)));
    const cFrom = { ...cursor };
    mark("scroll", { label: "grid", dur: 2.0 });
    for (let k = 1, n = Math.round(2.0 * FPS); k <= n; k++) {
      const e = ease(k / n);
      await page.evaluate((v) => window.__viewer.gridTo(v), end * e);
      cursor = { x: cFrom.x + (380 - cFrom.x) * e, y: cFrom.y + (330 - cFrom.y) * e };
      await shoot();
    }
    await hold(0.6);
  }
}

fs.writeFileSync(out + "timeline.json", JSON.stringify({ fps: FPS, width: VW, height: VH, dpr: DPR, frames, events }));
fs.rmSync(site, { recursive: true, force: true });
fs.renameSync(out, site);
console.log("frames", frame, "events", events.map((e) => `${e.type}:${e.label}@${e.frame}`).join(" "));
await browser.close();
