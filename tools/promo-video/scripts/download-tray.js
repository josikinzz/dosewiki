(() => {
  const css = document.createElement("style");
  css.textContent = `
    #dl-tray { position: fixed; top: 10px; right: 10px; width: 262px; z-index: 2147483000; border-radius: 16px; background: rgba(24, 16, 35, 0.97); border: 1px solid #3f2d57; box-shadow: 0 18px 50px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.03), 0 0 30px rgba(190,120,255,0.18); font-family: Blinker, system-ui, sans-serif; color: #efe4ff; overflow: hidden; transform-origin: top right; opacity: 0; }
    #dl-tray .dl-h { display: flex; justify-content: space-between; align-items: baseline; padding: 11px 14px 7px; font-weight: 600; font-size: 15px; }
    #dl-tray .dl-c { display: inline-block; font-size: 12px; font-weight: 500; color: #a996c4; font-variant-numeric: tabular-nums; transform-origin: right center; }
    #dl-tray .dl-i { position: relative; display: flex; align-items: center; gap: 10px; padding: 7px 10px 7px 12px; margin: 0 4px; border-radius: 10px; }
    #dl-tray .dl-i.hover { background: #2c1f40; box-shadow: inset 0 0 0 1px #5a3f7d, 0 0 18px rgba(200,120,255,0.22); }
    #dl-tray .dl-i.hover .dl-n { color: #fbeaff; text-shadow: 0 0 6px rgba(231,168,251,0.9), 0 0 16px rgba(200,120,255,0.65); }
    #dl-tray .dl-ic { flex: 0 0 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; font: 700 10.5px/1 ui-monospace, Menlo, monospace; color: #1a0d26; background: linear-gradient(135deg, #f0abfc, #ae50bf); }
    #dl-tray .dl-ic.zip { background: linear-gradient(135deg, #b9c8ff, #7a6cf0); }
    #dl-tray .dl-t { flex: 1; min-width: 0; }
    #dl-tray .dl-n { font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    #dl-tray .dl-s { height: 14px; white-space: nowrap; overflow: hidden; margin-top: 3px; display: flex; align-items: center; font-size: 11.5px; color: #a996c4; }
    #dl-tray .dl-bar { flex: 1; height: 4px; border-radius: 4px; background: #3a2b4f; overflow: hidden; }
    #dl-tray .dl-bar i { position: relative; display: block; height: 100%; width: 0; overflow: hidden; border-radius: 4px; background: linear-gradient(90deg, #c77dff, #f0abfc); box-shadow: 0 0 8px #e7a8fb; }
    #dl-tray .dl-bar i b { position: absolute; top: 0; bottom: 0; width: 26px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,245,255,0.95), rgba(255,255,255,0)); }
    #dl-tray .dl-ok { display: inline-block; color: #a5e8c0; font-weight: 700; margin-right: 5px; }
    #dl-tray .dl-done { display: inline-block; }
    #dl-tray .dl-open { font-size: 12px; font-weight: 700; padding: 6px 11px; border-radius: 99px; background: #d9a2fb; color: #1a0d26; opacity: 0; }
    #dl-tray .dl-i.press .dl-open { background: #f3d2ff; box-shadow: 0 0 16px #e7a8fb, 0 0 0 3px rgba(231,168,251,0.35); }
    #dl-tray .dl-foot { padding: 7px 14px 11px; font-size: 11.5px; color: #8e7ca9; }
  `;
  document.head.appendChild(css);
  const tray = document.createElement("div");
  tray.id = "dl-tray";
  tray.innerHTML = `<div class="dl-h"><span>Downloads</span><span class="dl-c"></span></div><div class="dl-list"></div><div class="dl-foot">Saved to your computer · free, no sign-up</div>`;
  document.body.appendChild(tray);
  const list = tray.querySelector(".dl-list");
  const counter = tray.querySelector(".dl-c");
  const items = [];
  const state = { hover: -1, hoverStart: 0, press: -1, pressStart: 0, lastDone: 0, doneAt: -99 };
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const easeOut = (k) => 1 - Math.pow(1 - clamp01(k), 3);
  const back = (k) => { k = clamp01(k); const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const bump = (k) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k) * Math.pow(1 - k, 0.6));
  const DUR = 11;
  let lastFrame = 0;
  window.__tray = {
    add(name, size, start) {
      const el = document.createElement("div");
      el.className = "dl-i";
      el.innerHTML = `<div class="dl-ic${name.endsWith(".zip") ? " zip" : ""}">${name.endsWith(".zip") ? "ZIP" : "{ }"}</div><div class="dl-t"><div class="dl-n">${name}</div><div class="dl-s"><div class="dl-bar"><i><b></b></i></div></div></div><div class="dl-open">Open</div>`;
      list.appendChild(el);
      items.push({ el, name, size, start, done: false, doneFrame: 0 });
    },
    hover(i) { state.hover = i; state.hoverStart = lastFrame + 1; },
    press(i) { state.press = i; state.pressStart = lastFrame + 1; },
    rect(i) { const r = items[i].el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; },
    openRect(i) { const r = items[i].el.querySelector(".dl-open").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; },
    render(frame) {
      lastFrame = frame;
      if (!items.length) return;
      const k = clamp01((frame - items[0].start) / 7);
      tray.style.opacity = String(easeOut(k));
      tray.style.transform = `translateY(${(1 - easeOut(k)) * -14}px) scale(${0.9 + 0.1 * back(k)})`;
      let done = 0;
      items.forEach((it, i) => {
        const ik = clamp01((frame - it.start) / 6);
        it.el.style.opacity = String(easeOut(ik));
        it.el.style.transform = `translateX(${(1 - easeOut(ik)) * 30}px)`;
        const p = clamp01((frame - it.start - 1) / DUR);
        const nameEl = it.el.querySelector(".dl-n");
        if (p >= 1) {
          done++;
          if (!it.done) {
            it.done = true;
            it.doneFrame = frame;
            it.el.querySelector(".dl-s").innerHTML = `<span class="dl-ok">✓</span><span class="dl-done">${it.size} · Done</span>`;
          }
          const d = frame - it.doneFrame;
          const ok = it.el.querySelector(".dl-ok");
          const tail = it.el.querySelector(".dl-done");
          const pk = clamp01((d + 1) / 7);
          ok.style.transform = pk >= 1 ? "" : `scale(${(0.2 + 0.8 * back(pk)).toFixed(3)}) rotate(${(-40 * (1 - easeOut(pk))).toFixed(1)}deg)`;
          ok.style.textShadow = d < 16 ? `0 0 ${(10 * (1 - d / 16)).toFixed(1)}px rgba(165,232,192,${(1 - d / 16).toFixed(3)})` : "";
          const tk = clamp01((d - 1) / 6);
          tail.style.opacity = String(easeOut(tk));
          tail.style.transform = tk >= 1 ? "" : `translateX(${(-8 * (1 - easeOut(tk))).toFixed(1)}px)`;
          if (state.hover !== i) {
            const g = Math.max(0, 1 - d / 22);
            nameEl.style.color = g > 0 ? `color-mix(in srgb, #fbeaff ${Math.round(g * 100)}%, #efe4ff)` : "";
            nameEl.style.textShadow = g > 0 ? `0 0 6px rgba(231,168,251,${(0.95 * g).toFixed(3)}), 0 0 16px rgba(200,120,255,${(0.7 * g).toFixed(3)})` : "";
          } else { nameEl.style.color = ""; nameEl.style.textShadow = ""; }
        } else {
          const bar = it.el.querySelector(".dl-bar i");
          bar.style.width = `${easeOut(p) * 100}%`;
          const sh = bar.querySelector("b");
          const sx = ((frame - it.start) * 22) % 120;
          sh.style.left = `${(sx / 120) * Math.max(40, bar.offsetWidth + 26) - 26}px`;
        }
        it.el.classList.toggle("hover", state.hover === i);
        const open = it.el.querySelector(".dl-open");
        if (state.hover === i) {
          const hk = clamp01((frame - state.hoverStart + 1) / 6);
          open.style.opacity = String(easeOut(hk));
          let sc = 0.7 + 0.3 * back(hk);
          if (state.press === i) {
            const pd = frame - state.pressStart;
            sc *= pd < 2 ? 0.9 : 0.9 + 0.1 * easeOut((pd - 1) / 4);
          }
          open.style.transform = `scale(${sc.toFixed(3)})`;
        } else { open.style.opacity = ""; open.style.transform = ""; }
        it.el.classList.toggle("press", state.press === i);
      });
      if (done !== state.lastDone) { state.lastDone = done; state.doneAt = frame; }
      counter.textContent = `${done} of ${items.length} complete`;
      const cd = frame - state.doneAt;
      const cb = bump(clamp01(cd / 8));
      counter.style.transform = cb ? `scale(${(1 + 0.16 * cb).toFixed(3)})` : "";
      const cg = Math.max(0, 1 - cd / 14);
      counter.style.color = cg > 0 ? `color-mix(in srgb, #fbeaff ${Math.round(cg * 100)}%, #a996c4)` : "";
      counter.style.textShadow = cg > 0 ? `0 0 6px rgba(231,168,251,${(0.9 * cg).toFixed(3)})` : "";
    },
  };
})();
