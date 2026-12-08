(async () => {
  const FILES = [
    { name: "SubstanceIndex.json", tab: "SubstanceIndex", path: "/open-data/SubstanceIndex.json" },
    { name: "EffectIndex.json", tab: "EffectIndex", path: "/open-data/EffectIndex.json" },
    { name: "TripReports.json", tab: "TripReports", path: "/open-data/TripReports.json" },
    { name: "Glossary.json", tab: "Glossary", path: "/open-data/Glossary.json" },
    { name: "dosewiki-molecules.zip", tab: "molecules.zip", path: "/dosewiki-molecules.zip" },
  ];

  const findIn = (lines, re, from = 0, to = lines.length) => { for (let i = Math.max(0, from); i < to; i++) if (re.test(lines[i])) return i; return -1; };
  const recordEnd = (lines, start) => { for (let i = start + 1; i < lines.length; i++) if (lines[i] === "    }," || lines[i] === "    }") return i; return lines.length; };
  const anchor = (file, label, i) => { if (i < 0) throw new Error(`${file.name}: could not find ${label}`); return i; };
  const recordStart = (lines, i) => { while (i > 0 && lines[i] !== "    {") i--; return i; };
  const WRAP = 52;
  const softWrap = (file) => {
    const out = [], nos = [], cont = new Set();
    file.lines.forEach((l, n) => {
      if (l.length <= WRAP || /^\s*"[^"]*_raw": /.test(l) || !/"/.test(l)) { out.push(l); nos.push(n + 1); return; }
      const pad = " ".repeat(l.match(/^\s*/)[0].length + 2);
      let rest = l, first = true;
      while (rest.length > WRAP) {
        let cut = rest.lastIndexOf(" ", WRAP);
        if (cut <= pad.length + 4) cut = WRAP;
        out.push(rest.slice(0, cut)); nos.push(first ? n + 1 : null);
        if (!first) cont.add(out.length - 1);
        rest = pad + rest.slice(cut).replace(/^ /, "");
        first = false;
      }
      out.push(rest); nos.push(null); cont.add(out.length - 1);
    });
    file.lines = out; file.nos = nos; file.cont = cont;
  };

  async function loadJson(file) {
    const text = await (await fetch(file.path)).text();
    const data = JSON.parse(text);
    file.data = data;
    file.lines = JSON.stringify(data, null, 2).replace(/[\u2028\u2029]/g, " ").split("\n");
    file.bytes = new TextEncoder().encode(text).length;
    file.count = data.count;
    if (file.tab !== "SubstanceIndex") softWrap(file);
    const L = file.lines;
    if (file.tab === "SubstanceIndex") {
      const lsd = recordStart(L, anchor(file, "the lsd record", findIn(L, /^ {6}"slug": "lsd",$/)));
      const end = recordEnd(L, lsd);
      const section = (key) => anchor(file, `lsd ${key}`, findIn(L, new RegExp(`^ {6}"${key}": \\{`), lsd, end));
      file.marks = { lsd, dosage: section("dosage"), interactions: section("interactions"), legality: section("legality") };
    } else if (file.tab === "EffectIndex") {
      const rec = recordStart(L, anchor(file, "the geometry record", findIn(L, /^ {6}"slug": "geometry",$/)));
      file.marks = { focus: anchor(file, "geometry summary", findIn(L, /^ {6}"summary": /, rec, recordEnd(L, rec))) };
    } else if (file.tab === "TripReports") {
      const rec = recordStart(L, anchor(file, "the i-am-a-mannequin record", findIn(L, /^ {6}"slug": "i-am-a-mannequin",$/)));
      file.marks = { focus: anchor(file, "the T2:00 peak description", findIn(L, /^ {10}"description": "I begin feeling/, rec, recordEnd(L, rec))) };
    } else if (file.tab === "Glossary") {
      file.marks = { focus: recordStart(L, anchor(file, "the ja Dangerous entry", findIn(L, /^ {6}"rendering": "危険",$/))) };
    }
  }

  async function inflate(bytes, method) {
    if (method === 0) return bytes;
    const ds = new DecompressionStream("deflate-raw");
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
  }

  async function loadZip(file) {
    const buf = new Uint8Array(await (await fetch(file.path)).arrayBuffer());
    file.bytes = buf.length;
    const dv = new DataView(buf.buffer);
    let eocd = buf.length - 22;
    while (eocd > 0 && dv.getUint32(eocd, true) !== 0x06054b50) eocd--;
    const total = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder();
    const entries = [];
    for (let i = 0; i < total; i++) {
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
      entries.push({ name, method, csize, local });
      p += 46 + nlen + xlen + clen;
    }
    const mols = entries.filter((e) => /^molecules-dark\/[^/]+\.svg$/.test(e.name));
    file.count = mols.length;
    file.entryCount = entries.length;
    file.mols = await Promise.all(mols.map(async (e) => {
      const ln = dv.getUint16(e.local + 26, true);
      const lx = dv.getUint16(e.local + 28, true);
      const start = e.local + 30 + ln + lx;
      const svg = await inflate(buf.subarray(start, start + e.csize), e.method);
      return { slug: e.name.replace(/^molecules-dark\//, "").replace(/\.svg$/, ""), url: URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })) };
    }));
  }

  await Promise.all(FILES.map((f) => (f.path.endsWith(".zip") ? loadZip(f) : loadJson(f))));

  document.head.innerHTML = "<title>SubstanceIndex.json</title>";
  document.body.innerHTML = "";
  const css = document.createElement("style");
  css.textContent = `
    html, body { margin: 0; height: 100%; background: #0b0810; color: #e9e1f5; overflow: hidden; }
    body { font-family: Blinker, "Inter", system-ui, sans-serif; }
    #dw-head { position: relative; z-index: 2; height: 98px; box-sizing: border-box; padding: 10px 12px 0; background: #140e1c; border-bottom: 1px solid #2c2139; }
    #dw-row1 { display: flex; align-items: center; gap: 6px; }
    #dw-icon { flex: 0 0 26px; height: 26px; border-radius: 7px; background: linear-gradient(135deg, #f0abfc, #ae50bf); color: #1a0d26; display: grid; place-items: center; font: 700 13px/1 ui-monospace, Menlo, monospace; }
    #dw-tabs { position: relative; flex: 1; min-width: 0; height: 34px; overflow: hidden; }
    #dw-strip { position: absolute; left: 0; top: 0; height: 100%; display: flex; align-items: center; gap: 3px; padding: 0 2px; will-change: transform; }
    .tab { position: relative; flex: 0 0 auto; font: 600 12.5px/1 system-ui, sans-serif; color: #8f7fa8; padding: 8px 9px 9px; border-radius: 8px; white-space: nowrap; }
    .tab .ext { color: #66587d; font-weight: 500; }
    .tab.on { color: #fbeaff; background: #2a1c3d; box-shadow: inset 0 0 0 1px #4a3366; text-shadow: 0 0 6px rgba(231,168,251,calc(0.75 * var(--g, 1))), 0 0 16px rgba(200,120,255,calc(0.55 * var(--g, 1))); }
    .tab.on .ext { color: #c9a6e3; }
    .tab.on::after { content: ""; position: absolute; left: 9px; right: 9px; bottom: 2px; height: 2px; border-radius: 2px; background: #e7a8fb; box-shadow: 0 0 8px #e7a8fb; transform-origin: left center; transform: scaleX(var(--u, 1)); }
    .chip { display: inline-block; box-sizing: border-box; text-align: center; font: 500 12px/1 system-ui, sans-serif; font-variant-numeric: tabular-nums; color: #cdb9e8; padding: 5px 9px; border-radius: 99px; background: #221833; border: 1px solid #3a2b4f; white-space: nowrap; }
    .chip.cc0 { color: #1a0d26; background: #d9a2fb; border-color: #d9a2fb; font-weight: 700; }
    #dw-row2 { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
    #dw-search { flex: 1; min-width: 0; height: 31px; box-sizing: border-box; border-radius: 8px; border: 1px solid #3a2b4f; background: #0b0810; color: #f4ecff; padding: 0 10px; font: 500 13px/1 ui-monospace, Menlo, monospace; display: flex; align-items: center; gap: 8px; overflow: hidden; white-space: nowrap; }
    #dw-search i { font-style: normal; color: #7d6c95; }
    #dw-q { display: inline-flex; align-items: center; }
    #dw-q b { display: inline-block; font-weight: 700; color: #fbeaff; text-shadow: 0 0 6px rgba(231,168,251,0.85), 0 0 14px rgba(200,120,255,0.6); }
    #dw-search .caret { width: 1.5px; height: 15px; margin-left: -6px; background: #e7a8fb; box-shadow: 0 0 6px #e7a8fb; }
    #dw-code, #dw-grid, #dw-ghost { position: absolute; top: 98px; left: 0; right: 0; bottom: 0; overflow: hidden; }
    #dw-ghost { pointer-events: none; z-index: 1; background: #0b0810; }
    #dw-ghost > * { position: absolute !important; inset: 0 !important; top: 0 !important; display: block !important; }
    #dw-code, #dw-ghost { font: 13px/20px "SF Mono", ui-monospace, Menlo, monospace; }
    #dw-inner, #dw-ginner { position: absolute; left: 0; right: 0; top: 0; will-change: transform; }
    .ln { display: flex; height: 20px; white-space: pre; }
    .ln.hl { box-shadow: inset 3px 0 0 rgba(231,168,251,var(--g, 1)), inset 4px 0 10px -4px rgba(231,168,251,calc(0.8 * var(--g, 1))); }
    .ln.hl .no { color: #e7a8fb; }
    .ln.hl .k { font-weight: 800; color: #fbe3ff; text-shadow: 0 0 6px rgba(231,168,251,var(--g, 1)), 0 0 16px rgba(231,168,251,calc(0.9 * var(--g, 1))), 0 0 28px rgba(200,120,255,calc(0.6 * var(--g, 1))); }
    .ln.gl { background: linear-gradient(90deg, rgba(217,162,251,calc(0.16 * var(--g, 1))), rgba(217,162,251,0) 75%); }
    .ln.gl .no { color: #c89ee6; }
    .ln.gl .k { font-weight: 800; color: #fbe3ff; text-shadow: 0 0 5px rgba(231,168,251,var(--g, 1)), 0 0 14px rgba(231,168,251,calc(0.9 * var(--g, 1))), 0 0 26px rgba(200,120,255,calc(0.7 * var(--g, 1))); }
    .ln.gl .s { font-weight: 700; color: #effff5; text-shadow: 0 0 5px rgba(165,232,192,calc(0.9 * var(--g, 1))), 0 0 14px rgba(200,120,255,calc(0.75 * var(--g, 1))), 0 0 26px rgba(200,120,255,calc(0.45 * var(--g, 1))); }
    .no { flex: 0 0 64px; text-align: right; padding-right: 12px; color: #54476a; user-select: none; }
    .tx { flex: 1; overflow: hidden; text-overflow: ellipsis; padding-right: 10px; }
    .k { color: #e7a8fb; } .s { color: #a5e8c0; } .n { color: #ffd38f; } .b { color: #8fb8ff; } .p { color: #7f7094; }
    #dw-ginner { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; padding: 10px 12px; }
    .mol { height: 112px; box-sizing: border-box; border-radius: 12px; background: linear-gradient(160deg, #1b1327, #120c1a); border: 1px solid #2e2240; display: flex; flex-direction: column; align-items: center; padding: 8px 6px 6px; }
    .mol img { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
    .mol span { margin-top: 4px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 500 10.5px/1.2 "SF Mono", ui-monospace, Menlo, monospace; color: #b9a6d6; }
  `;
  document.head.appendChild(css);
  const tabLabel = (f) => {
    const m = f.name.match(/^(.*?)(\.[a-z]+)$/);
    return `${m[1]}<span class="ext">${m[2]}</span>`;
  };
  document.body.innerHTML = `
    <div id="dw-head">
      <div id="dw-row1"><div id="dw-icon">{ }</div><div id="dw-tabs"><div id="dw-strip">${FILES.map((f, i) => `<div class="tab" data-i="${i}">${tabLabel(f)}</div>`).join("")}</div></div></div>
      <div id="dw-row2"><span class="chip" id="dw-count"></span><span class="chip" id="dw-size"></span><span class="chip cc0" id="dw-free">Free download</span>
        <div id="dw-search"><i>⌕</i><span id="dw-q"><i>Find…</i></span></div></div>
    </div>
    <div id="dw-code"><div id="dw-inner"></div></div>
    <div id="dw-grid"><div id="dw-ginner"></div></div>
    <div id="dw-ghost"></div>`;
  const $ = (id) => document.getElementById(id);
  const inner = $("dw-inner");
  const ginner = $("dw-ginner");
  const tabsBox = $("dw-tabs");
  const strip = $("dw-strip");
  const tabs = [...document.querySelectorAll(".tab")];
  const ghost = $("dw-ghost");
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const paint = (raw) => {
    const m = raw.match(/^(\s*)(.*)$/);
    let rest = m[2];
    let html = m[1];
    const km = rest.match(/^("(?:[^"\\]|\\.)*")(: )(.*)$/);
    if (km) { html += `<span class="k">${esc(km[1])}</span><span class="p">:</span> `; rest = km[3]; }
    const trail = rest.match(/^(.*?)(,?)$/);
    const v = trail[1];
    let vh;
    if (/^"/.test(v)) vh = `<span class="s">${esc(v)}</span>`;
    else if (/^-?\d/.test(v)) vh = `<span class="n">${esc(v)}</span>`;
    else if (/^(true|false|null)$/.test(v)) vh = `<span class="b">${v}</span>`;
    else vh = `<span class="p">${esc(v)}</span>`;
    return html + vh + (trail[2] ? '<span class="p">,</span>' : "");
  };
  const fmtBytes = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const easeOut = (k) => 1 - Math.pow(1 - clamp01(k), 3);
  const easeInOut = (t) => { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const back = (k) => { k = clamp01(k); const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const bump = (k) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k) * Math.pow(1 - k, 0.6));

  const S = {
    f: null,
    file: FILES[0], idx: 0, line: 0, hl: -1, hlStart: null, glow: [], gy: 0,
    tabOff: 0, tabAnim: null, press: null,
    openStart: null, openFirst: true, switchStart: null,
    focusStart: null, typed: "", typedStart: null,
    gridStart: null,
  };
  const now = () => (S.f == null ? null : S.f + 1);

  const glowLinesFor = (L, i) => {
    if (i < 0) return [];
    const out = [];
    if (L[i] === "    {") {
      for (let j = i + 1; j < Math.min(L.length, i + 16) && L[j] !== "    }," && L[j] !== "    }"; j++) {
        if (/^ {6}"(title|slug|name|term|rendering|locale)": /.test(L[j])) out.push(j);
      }
    } else if (/\[$/.test(L[i])) {
      for (let j = i + 1; j < Math.min(L.length, i + 10); j++) {
        if (/^\s*\]/.test(L[j]) && L[j].length - L[j].trimStart().length <= L[i].length - L[i].trimStart().length) break;
        if (/": "/.test(L[j])) out.push(j);
      }
    }
    return out;
  };

  const hlLevel = () => (S.hlStart == null || S.f == null ? 1 : clamp01((S.f - S.hlStart) / 9));
  const view = (line) => {
    S.line = line;
    const lines = S.file.lines;
    if (!lines) return;
    const first = Math.max(0, Math.floor(line));
    const k = hlLevel();
    const d = S.hlStart == null || S.f == null ? 99 : S.f - S.hlStart;
    const rows = [];
    for (let i = first; i < Math.min(lines.length, first + 24); i++) {
      let cls = "ln";
      let style = "";
      if (i === S.hl && d >= 0) {
        cls += " hl";
        const w = easeOut(k) * 100;
        const glint = d < 14 ? `linear-gradient(90deg, rgba(255,235,255,0), rgba(255,225,255,${0.55 * (1 - clamp01((d - 8) / 6))}), rgba(255,235,255,0)) ${(easeOut(d / 11) * 560 - 60).toFixed(1)}px 0 / 90px 100% no-repeat, ` : "";
        style = `--g:${(0.35 + 0.65 * easeOut(k) + 0.5 * bump(clamp01((d - 6) / 14))).toFixed(3)};background:${glint}linear-gradient(90deg, rgba(217,162,251,0.30), rgba(217,162,251,0.08)) 0 0 / ${w.toFixed(1)}% 100% no-repeat`;
      } else {
        const gi = S.glow.indexOf(i);
        const gk = gi < 0 ? 0 : S.hlStart == null || S.f == null ? 1 : easeOut((S.f - S.hlStart - 4 - gi * 3) / 8);
        if (gk > 0) {
          cls += " gl";
          style = `--g:${gk.toFixed(3)}`;
        }
      }
      const no = S.file.nos ? S.file.nos[i] : i + 1;
      const tx = S.file.cont?.has(i) ? lines[i].replace(/^(\s*)(.*)$/, (_, a, b) => `${a}<span class="s">${esc(b)}</span>`) : paint(lines[i]);
      rows.push(`<div class="${cls}"${style ? ` style="${style}"` : ""}><span class="no">${no == null ? "" : no.toLocaleString("en-US")}</span><span class="tx">${tx}</span></div>`);
    }
    inner.innerHTML = rows.join("");
    inner.style.transform = `translateY(${-(line - first) * 20}px)`;
  };
  const gridTo = (y) => { S.gy = y; ginner.style.transform = `translateY(${-y}px)`; };

  const tabMax = () => Math.max(0, strip.scrollWidth - tabsBox.clientWidth);
  const FADE = 26;
  const applyTabOff = (off) => {
    S.tabOff = off;
    strip.style.transform = `translateX(${-off}px)`;
    const max = tabMax();
    const l = Math.min(FADE, off);
    const r = Math.min(FADE, max - off);
    const m = `linear-gradient(90deg, transparent 0, #000 ${l.toFixed(1)}px, #000 calc(100% - ${r.toFixed(1)}px), transparent 100%)`;
    tabsBox.style.webkitMaskImage = m;
    tabsBox.style.maskImage = m;
  };
  const centerTarget = (i) => {
    const t = tabs[i];
    return Math.min(tabMax(), Math.max(0, t.offsetLeft + t.offsetWidth / 2 - tabsBox.clientWidth / 2));
  };
  const revealTarget = (i) => {
    const t = tabs[i];
    const W = tabsBox.clientWidth;
    const lo = t.offsetLeft - FADE - 4;
    const hi = t.offsetLeft + t.offsetWidth + FADE + 4 - W;
    let off = S.tabOff;
    if (off > lo) off = lo;
    if (off < hi) off = hi;
    return Math.min(tabMax(), Math.max(0, off));
  };
  const scrollTabsTo = (to, dur) => {
    if (Math.abs(to - S.tabOff) < 0.5) { S.tabAnim = null; return 0; }
    S.tabAnim = { from: S.tabOff, to, start: now(), dur };
    return dur;
  };

  const chipFinal = (f) => ({ count: `${f.count.toLocaleString("en-US")} ${f.mols ? "molecules" : "entries"}`, size: fmtBytes(f.bytes) });
  const measure = (el, text) => { el.style.minWidth = "0"; el.textContent = text; return el.getBoundingClientRect().width; };
  const setChips = (f) => {
    const fin = chipFinal(f);
    const c = $("dw-count");
    const s = $("dw-size");
    c.style.minWidth = `${Math.ceil(measure(c, fin.count))}px`;
    s.style.minWidth = `${Math.ceil(measure(s, fin.size))}px`;
  };

  const open = async (i) => {
    const prevPane = S.file.mols ? $("dw-grid") : $("dw-code");
    const first = S.openFirst;
    S.openFirst = false;
    if (!first) {
      ghost.innerHTML = "";
      const clone = prevPane.cloneNode(true);
      clone.removeAttribute("id");
      clone.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
      ghost.appendChild(clone);
      S.switchStart = now();
      S.press = { i, start: now() };
      scrollTabsTo(centerTarget(i), 16);
    }
    const f = FILES[i];
    S.file = f;
    S.idx = i;
    S.hl = -1;
    S.glow = [];
    S.hlStart = null;
    tabs.forEach((t, j) => t.classList.toggle("on", j === i));
    setChips(f);
    S.openStart = first ? null : now();
    S.typed = "";
    S.focusStart = null;
    $("dw-q").innerHTML = "<i>Find…</i>";
    document.querySelector("#dw-search .caret")?.remove();
    document.title = f.name;
    history.replaceState(null, "", f.path);
    const isGrid = Boolean(f.mols);
    $("dw-code").style.display = isGrid ? "none" : "";
    $("dw-grid").style.display = isGrid ? "" : "none";
    if (isGrid) {
      if (!ginner.children.length) {
        ginner.innerHTML = f.mols.map((m) => `<div class="mol"><img src="${m.url}"><span>${esc(m.slug)}</span></div>`).join("");
        await Promise.all([...ginner.querySelectorAll("img")].map((im) => im.decode().catch(() => {})));
        S.gridStart = now();
      }
      gridTo(0);
    } else view(0);
    if (S.f != null) tick(S.f);
  };

  const renderTabs = (f) => {
    if (S.tabAnim) {
      const a = S.tabAnim;
      const k = clamp01((f - a.start) / a.dur);
      applyTabOff(a.from + (a.to - a.from) * easeInOut(k));
      if (k >= 1) S.tabAnim = null;
    }
    tabs.forEach((t, j) => {
      let sc = 1;
      let g = 1;
      let u = 1;
      if (S.press && S.press.i === j) {
        const d = f - S.press.start;
        if (d >= 0 && d < 3) sc = 1 - 0.07 * Math.sin((Math.PI / 2) * ((d + 1) / 3));
        else if (d >= 3 && d < 12) sc = 1 - 0.07 * Math.cos(((d - 3) / 9) * Math.PI * 1.5) * Math.pow(1 - (d - 3) / 9, 2);
        g = 1 + 1.3 * Math.max(0, 1 - Math.max(0, d) / 20);
        u = easeOut((d + 1) / 8);
      }
      t.style.transform = sc === 1 ? "" : `scale(${sc.toFixed(4)})`;
      t.style.setProperty("--g", g.toFixed(3));
      t.style.setProperty("--u", u.toFixed(3));
    });
  };

  const renderChips = (f) => {
    const free = $("dw-free");
    const s = (Math.sin(f / 9) + 1) / 2;
    free.style.boxShadow = `0 0 ${(5 + 9 * s).toFixed(1)}px rgba(217,162,251,${(0.22 + 0.4 * s).toFixed(3)}), 0 0 0 ${(s * 1.5).toFixed(2)}px rgba(240,200,255,${(0.35 * s).toFixed(3)})`;
    if (S.openStart == null) return;
    const parts = [[$("dw-count"), 0], [$("dw-size"), 2]];
    parts.forEach(([el, lag]) => {
      const d = f - S.openStart - lag;
      const k = easeOut(clamp01(d / 14));
      const isCount = el.id === "dw-count";
      el.textContent = isCount
        ? `${Math.round(S.file.count * k).toLocaleString("en-US")} ${S.file.mols ? "molecules" : "entries"}`
        : (S.file.bytes >= 1e6 ? `${((S.file.bytes * k) / 1e6).toFixed(1)} MB` : `${Math.round((S.file.bytes * k) / 1e3)} KB`);
      const b = bump(clamp01((d - 1) / 10));
      const g = d < 0 ? 0 : Math.max(0, 1 - d / 26);
      el.style.transform = b ? `scale(${(1 + 0.14 * b).toFixed(4)})` : "";
      el.style.color = g > 0 ? `color-mix(in srgb, #fbeaff ${Math.round(g * 100)}%, #cdb9e8)` : "";
      el.style.borderColor = g > 0 ? `rgba(231,168,251,${(0.25 + 0.7 * g).toFixed(3)})` : "";
      el.style.textShadow = g > 0 ? `0 0 6px rgba(231,168,251,${(0.9 * g).toFixed(3)}), 0 0 14px rgba(200,120,255,${(0.6 * g).toFixed(3)})` : "";
      el.style.boxShadow = g > 0 ? `0 0 ${(14 * g).toFixed(1)}px rgba(200,120,255,${(0.5 * g).toFixed(3)})` : "";
    });
  };

  const renderSearch = (f) => {
    const box = $("dw-search");
    if (S.focusStart == null) { box.style.borderColor = ""; box.style.boxShadow = ""; return; }
    const d = f - S.focusStart;
    const k = easeOut(d / 7);
    const flash = Math.max(0, 1 - d / 14);
    box.style.borderColor = `rgba(231,168,251,${(0.35 + 0.55 * k).toFixed(3)})`;
    box.style.boxShadow = `0 0 0 ${(3 * k + 2 * flash).toFixed(2)}px rgba(231,168,251,${(0.22 * k + 0.25 * flash).toFixed(3)}), 0 0 ${(16 * k).toFixed(1)}px rgba(200,120,255,${(0.35 * k).toFixed(3)})`;
    const caret = box.querySelector(".caret");
    if (caret) {
      const sinceType = S.typedStart == null ? d : f - S.typedStart;
      caret.style.opacity = sinceType < 12 || Math.floor((sinceType - 12) / 14) % 2 === 1 ? "1" : "0.15";
    }
    const chars = box.querySelectorAll("#dw-q b");
    chars.forEach((c, j) => {
      if (j !== chars.length - 1 || S.typedStart == null) { c.style.transform = ""; c.style.textShadow = ""; return; }
      const td = f - S.typedStart;
      const pop = 1 + 0.6 * (1 - easeOut((td + 1) / 6));
      const gl = Math.max(0, 1 - td / 12);
      c.style.transform = `translateY(${(-3 * Math.max(0, 1 - (td + 1) / 4)).toFixed(2)}px) scale(${pop.toFixed(3)})`;
      c.style.textShadow = `0 0 ${(6 + 6 * gl).toFixed(1)}px rgba(240,190,255,${(0.85 + 0.15 * gl).toFixed(3)}), 0 0 ${(14 + 14 * gl).toFixed(1)}px rgba(200,120,255,${(0.6 + 0.3 * gl).toFixed(3)})`;
    });
  };

  const renderPanes = (f) => {
    const pane = S.file.mols ? $("dw-grid") : $("dw-code");
    if (S.switchStart == null) { ghost.style.display = "none"; pane.style.opacity = ""; pane.style.transform = ""; return; }
    const d = f - S.switchStart;
    const kOut = easeOut((d + 1) / 6);
    const kIn = easeOut((d - 3) / 10);
    if (kOut >= 1) { ghost.style.display = "none"; ghost.innerHTML = ""; }
    else {
      ghost.style.display = "";
      ghost.style.opacity = String(1 - kOut);
      ghost.style.transform = `translateX(${(-40 * kOut).toFixed(1)}px)`;
    }
    pane.style.opacity = String(kIn);
    pane.style.transform = kIn >= 1 ? "" : `translateX(${(56 * (1 - kIn)).toFixed(1)}px)`;
    if (kIn >= 1 && kOut >= 1) S.switchStart = null;
  };

  const renderGrid = (f) => {
    if (!S.file.mols || S.gridStart == null) return;
    const cards = ginner.children;
    let busy = false;
    for (let j = 0; j < cards.length; j++) {
      const row = Math.floor(j / 5);
      const col = j % 5;
      const delay = 3 + Math.min(row, 6) * 3 + col * 1.2;
      const k = clamp01((f - S.gridStart - delay) / 9);
      const c = cards[j];
      if (k >= 1) { if (c.style.opacity) { c.style.opacity = ""; c.style.transform = ""; c.style.boxShadow = ""; c.style.borderColor = ""; } continue; }
      busy = true;
      c.style.opacity = String(easeOut(k * 1.6));
      c.style.transform = `translateY(${(14 * (1 - easeOut(k))).toFixed(1)}px) scale(${(0.72 + 0.28 * back(k)).toFixed(4)})`;
      const g = bump(k);
      c.style.borderColor = `rgba(231,168,251,${(0.2 + 0.7 * g).toFixed(3)})`;
      c.style.boxShadow = `0 0 ${(18 * g).toFixed(1)}px rgba(200,120,255,${(0.55 * g).toFixed(3)})`;
    }
    if (!busy) S.gridStart = null;
  };

  function tick(f) {
    S.f = f;
    renderTabs(f);
    renderChips(f);
    renderSearch(f);
    renderPanes(f);
    if (S.file.mols) renderGrid(f);
    else view(S.line);
  }

  await open(0);
  applyTabOff(0);
  window.__viewer = {
    ready: true,
    marks: FILES[0].marks,
    files: FILES.map((f) => ({ tab: f.tab, name: f.name, marks: f.marks || null, count: f.count })),
    get line() { return S.line; },
    get gy() { return S.gy; },
    gridHeight: () => ginner.scrollHeight,
    view,
    gridTo,
    open,
    tick,
    tabScroll(off) { S.tabAnim = null; applyTabOff(Math.min(tabMax(), Math.max(0, off))); },
    revealTab(i, dur = 12) {
      const to = revealTarget(i);
      const frames = scrollTabsTo(to, dur);
      const r = tabs[i].getBoundingClientRect();
      return { frames, x: r.left - (to - S.tabOff), y: r.top, w: r.width, h: r.height };
    },
    focus() { S.focusStart = now(); },
    popChips() { S.openStart = now(); },
    highlight(i, delay = 0) {
      S.hl = i;
      S.hlStart = now() + delay;
      S.glow = glowLinesFor(S.file.lines, i);
      for (let j = i + 1; S.file.cont?.has(j) && j < i + 14; j++) S.glow.push(j);
      view(S.line);
    },
    type(q) {
      S.typed = q;
      S.typedStart = now();
      if (S.focusStart == null) S.focusStart = now();
      $("dw-q").innerHTML = [...q].map((c) => `<b>${esc(c)}</b>`).join("");
      if (!document.querySelector("#dw-search .caret")) $("dw-q").insertAdjacentHTML("afterend", '<span class="caret"></span>');
      if (S.f != null) renderSearch(S.f + 1);
    },
  };
})();
