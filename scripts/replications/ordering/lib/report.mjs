import { SHOWCASE_CAP } from "./config.mjs";
import { resolvePreviewVideoUrl, resolveRawThumbnailUrl, resolveThumbnailUrl } from "./media.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCard({ candidate, rankIndex, previousRankIndex, mediaBaseUrl, isBefore }) {
  const row = candidate.row;
  const s = candidate.scoreRecord?.scores ?? null;
  const thumbUrl = resolveThumbnailUrl(row, mediaBaseUrl, 384);
  const rawThumbUrl = resolveRawThumbnailUrl(row, mediaBaseUrl);
  const videoUrl = resolvePreviewVideoUrl(row, mediaBaseUrl);

  let deltaBadge = "";
  if (!isBefore) {
    if (previousRankIndex === -1 || previousRankIndex === undefined) {
      deltaBadge = `<span class="badge badge-new">NEW</span>`;
    } else {
      const shift = previousRankIndex - rankIndex;
      if (shift > 0) deltaBadge = `<span class="badge badge-up">+${shift}</span>`;
      else if (shift < 0) deltaBadge = `<span class="badge badge-down">${shift}</span>`;
      else deltaBadge = `<span class="badge badge-same">=</span>`;
    }
  }

  const flagBadges = [];
  if (candidate.combo.isCombo) {
    flagBadges.push(`<span class="badge badge-warn">COMBO (${escapeHtml(candidate.combo.sources.join("+"))})</span>`);
  }
  if (candidate.flags.isMeme) flagBadges.push(`<span class="badge badge-danger">MEME</span>`);
  if (candidate.flags.isHeavyWatermark) flagBadges.push(`<span class="badge badge-warn">WATERMARK</span>`);
  if (candidate.flags.isAiSlop) flagBadges.push(`<span class="badge badge-warn">AI-SLOP</span>`);
  if (candidate.flags.isUnsettling) flagBadges.push(`<span class="badge badge-warn">UNSETTLING</span>`);
  if (candidate.flags.deferredAsset) flagBadges.push(`<span class="badge badge-danger">DEFERRED</span>`);
  if (candidate.flags.isNotReplication) flagBadges.push(`<span class="badge badge-danger">NOT-REPL</span>`);

  const provBadge =
    candidate.provenance?.matchedVia && candidate.provenance.matchedVia !== "specific_drug"
      ? `<span class="badge badge-muted">${escapeHtml(candidate.provenance.matchedVia)}</span>`
      : "";

  const fallbackAttr =
    rawThumbUrl && rawThumbUrl !== thumbUrl
      ? ` onerror="if(!this.dataset.fb){this.dataset.fb='1';this.src='${escapeHtml(rawThumbUrl)}';}"`
      : "";

  const mediaEl = videoUrl
    ? `<video class="thumb" muted loop playsinline preload="none" poster="${escapeHtml(thumbUrl || rawThumbUrl || "")}" onmouseenter="this.play()" onmouseleave="this.pause();this.currentTime=0;"><source src="${escapeHtml(videoUrl)}" type="video/mp4"></video>`
    : thumbUrl
      ? `<img class="thumb" loading="lazy" src="${escapeHtml(thumbUrl)}"${fallbackAttr} alt="${escapeHtml(row.title)}">`
      : `<div class="thumb thumb-empty">No preview</div>`;

  const scoreLine = s
    ? `<div class="scores"><strong>${candidate.compositeQuality.toFixed(1)}</strong> · T:${s.taste_and_class} C:${s.craft_and_clarity} R:${s.phenomenological_realism} H:${s.showcase_hook}</div>`
    : `<div class="scores">Unscored</div>`;

  return `
    <div class="card">
      <div class="media-wrap">
        <span class="rank-pill">#${rankIndex + 1}</span>
        <span class="type-pill">${escapeHtml(candidate.mediaKindLabel.toUpperCase())} · ${escapeHtml(candidate.viewingMode === "open-eye" ? "OEV" : candidate.viewingMode === "closed-eye" ? "CEV" : candidate.viewingMode)}</span>
        ${mediaEl}
      </div>
      <div class="card-body">
        <div class="title-row">
          <span class="title" title="${escapeHtml(row.title)}">${escapeHtml(row.title)}</span>
          ${deltaBadge}
        </div>
        <div class="artist">${escapeHtml(row.artist || "Unknown")}</div>
        ${scoreLine}
        <div class="badges">${provBadge}${flagBadges.join("")}</div>
        ${s?.one_line_rationale ? `<div class="rationale">${escapeHtml(s.one_line_rationale)}</div>` : ""}
      </div>
    </div>
  `;
}

export function renderQaHtmlReport({ plan, playlistDetails, mediaBaseUrl }) {
  const navLinks = playlistDetails
    .map(
      (detail) =>
        `<a class="nav-pill" href="#pl-${escapeHtml(detail.kind)}-${escapeHtml(detail.slug)}">${escapeHtml(detail.kind)}: ${escapeHtml(detail.title)} (${detail.totalMembers})</a>`,
    )
    .join("");

  const sections = playlistDetails
    .map((detail) => {
      const beforeRankMap = new Map(detail.currentOrder.map((slug, idx) => [slug, idx]));
      const bySlug = new Map(detail.rankedCandidates.map((c) => [c.slug, c]));

      const beforeTop = detail.currentOrder
        .slice(0, SHOWCASE_CAP)
        .map((slug) => bySlug.get(slug))
        .filter(Boolean);
      const afterTop = detail.rankedCandidates.slice(0, SHOWCASE_CAP);

      const beforeHtml = beforeTop
        .map((candidate, idx) =>
          renderCard({
            candidate,
            rankIndex: idx,
            previousRankIndex: idx,
            mediaBaseUrl,
            isBefore: true,
          }),
        )
        .join("");

      const afterHtml = afterTop
        .map((candidate, idx) =>
          renderCard({
            candidate,
            rankIndex: idx,
            previousRankIndex: beforeRankMap.get(candidate.slug),
            mediaBaseUrl,
            isBefore: false,
          }),
        )
        .join("");

      const TAIL_PREVIEW_CAP = 88;
      const BOTTOM_PREVIEW_CAP = 24;
      const restCandidates = detail.rankedCandidates.slice(SHOWCASE_CAP);
      const headTail = restCandidates.slice(0, TAIL_PREVIEW_CAP);
      const restHtml = headTail
        .map((candidate, idx) =>
          renderCard({
            candidate,
            rankIndex: SHOWCASE_CAP + idx,
            previousRankIndex: beforeRankMap.get(candidate.slug),
            mediaBaseUrl,
            isBefore: false,
          }),
        )
        .join("");

      const hasBottomSplit = restCandidates.length > TAIL_PREVIEW_CAP + BOTTOM_PREVIEW_CAP;
      const bottomStartIdx = detail.rankedCandidates.length - BOTTOM_PREVIEW_CAP;
      const bottomHtml = hasBottomSplit
        ? detail.rankedCandidates
            .slice(bottomStartIdx)
            .map((candidate, idx) =>
              renderCard({
                candidate,
                rankIndex: bottomStartIdx + idx,
                previousRankIndex: beforeRankMap.get(candidate.slug),
                mediaBaseUrl,
                isBefore: false,
              }),
            )
            .join("")
        : "";

      const fullTailSection = restCandidates.length > 0
        ? `<details class="full-tail">
            <summary>Show ranks #${SHOWCASE_CAP + 1}–#${SHOWCASE_CAP + headTail.length}${restCandidates.length > headTail.length ? ` (of ${detail.rankedCandidates.length} total)` : ""}</summary>
            <div class="tail-grid">${restHtml}</div>
          </details>${
            hasBottomSplit
              ? `<details class="full-tail">
                  <summary>Show bottom ${BOTTOM_PREVIEW_CAP} works (#${bottomStartIdx + 1}–#${detail.rankedCandidates.length} — combos, CEVs, deferred)</summary>
                  <div class="tail-grid">${bottomHtml}</div>
                </details>`
              : ""
          }`
        : "";

      const stats = detail.stats;
      return `
        <section class="playlist" id="pl-${escapeHtml(detail.kind)}-${escapeHtml(detail.slug)}">
          <div class="playlist-head">
            <div>
              <span class="kind-tag">${escapeHtml(detail.kind.toUpperCase())}</span>
              <h2>${escapeHtml(detail.title)} <span class="slug-sub">(${escapeHtml(detail.slug)})</span></h2>
            </div>
            <div class="playlist-metrics">
              <span><strong>${detail.totalMembers}</strong> works</span>
              <span>Top-12 OEV Videos: <strong>${stats.beforeTop12OevVideos}</strong> → <strong>${stats.afterTop12OevVideos}</strong></span>
              <span>Top-12 Avg Quality: <strong>${stats.beforeTop12AvgQuality}</strong> → <strong>${stats.afterTop12AvgQuality}</strong></span>
              <span>Top-12 Unique Artists: <strong>${stats.beforeTop12UniqueArtists}</strong> → <strong>${stats.afterTop12UniqueArtists}</strong></span>
              <span>Combos flagged: <strong>${stats.combosDetected}</strong></span>
              <span>Memes/Horror deferred: <strong>${stats.deferredOrFlagged}</strong></span>
            </div>
          </div>
          ${detail.editorialNote ? `<div class="editorial-note"><strong>Stage 3 Editorial Note:</strong> ${escapeHtml(detail.editorialNote)}</div>` : ""}
          <div class="compare-grid">
            <div>
              <h3 class="col-title">Current Top ${Math.min(SHOWCASE_CAP, beforeTop.length)}</h3>
              <div class="card-grid">${beforeHtml || "<p class='empty'>No stored order</p>"}</div>
            </div>
            <div>
              <h3 class="col-title col-title-after">Proposed Top ${Math.min(SHOWCASE_CAP, afterTop.length)}</h3>
              <div class="card-grid">${afterHtml}</div>
            </div>
          </div>
          ${fullTailSection}
        </section>
      `;
    })
    .join("\n");

  const costText =
    typeof plan.summary.estimatedCostUsd === "number"
      ? `$${plan.summary.estimatedCostUsd.toFixed(4)}`
      : "n/a";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Dose.wiki Replication Playlist Ordering QA — ${escapeHtml(plan.runId)}</title>
  <style>
    :root { --bg:#0d1017; --panel:#161b26; --card:#1d2433; --border:#2b3548; --text:#e6edf7; --muted:#93a1b8; --accent:#5eead4; --up:#34d399; --down:#f87171; --warn:#fbbf24; }
    * { box-sizing: border-box; }
    body { margin:0; padding:24px; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; line-height:1.4; }
    header { max-width:1700px; margin:0 auto 24px; padding:20px 24px; background:var(--panel); border:1px solid var(--border); border-radius:12px; }
    h1 { margin:0 0 8px; font-size:22px; }
    .meta-row { display:flex; flex-wrap:wrap; gap:16px; color:var(--muted); font-size:13px; margin-bottom:14px; }
    .meta-row strong { color:var(--text); }
    .nav { display:flex; flex-wrap:wrap; gap:8px; }
    .nav-pill { color:var(--accent); text-decoration:none; font-size:12px; padding:5px 10px; border:1px solid var(--border); border-radius:999px; background:#121722; }
    .nav-pill:hover { border-color:var(--accent); }
    .playlist { max-width:1700px; margin:0 auto 32px; padding:20px 24px; background:var(--panel); border:1px solid var(--border); border-radius:12px; }
    .playlist-head { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-end; gap:12px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--border); }
    .playlist-head h2 { margin:4px 0 0; font-size:20px; }
    .slug-sub { color:var(--muted); font-weight:400; font-size:14px; }
    .kind-tag { display:inline-block; font-size:10px; letter-spacing:0.08em; padding:2px 7px; border-radius:4px; background:#233047; color:var(--accent); font-weight:700; }
    .playlist-metrics { display:flex; flex-wrap:wrap; gap:14px; font-size:12px; color:var(--muted); }
    .playlist-metrics strong { color:var(--text); }
    .editorial-note { margin-bottom:16px; padding:10px 14px; background:#13202a; border-left:3px solid var(--accent); border-radius:6px; font-size:13px; color:#cbd5e1; }
    .compare-grid { display:grid; grid-template-columns:1fr 1fr; gap:20px; }
    @media (max-width: 1180px) { .compare-grid { grid-template-columns:1fr; } }
    .col-title { margin:0 0 10px; font-size:14px; text-transform:uppercase; letter-spacing:0.06em; color:var(--muted); }
    .col-title-after { color:var(--accent); }
    .card-grid { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; }
    @media (max-width: 760px) { .card-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
    .card { background:var(--card); border:1px solid var(--border); border-radius:8px; overflow:hidden; display:flex; flex-direction:column; }
    .media-wrap { position:relative; aspect-ratio:16/10; background:#090b10; overflow:hidden; }
    .thumb { width:100%; height:100%; object-fit:cover; display:block; }
    .thumb-empty { display:flex; align-items:center; justify-content:center; color:var(--muted); font-size:12px; }
    .rank-pill { position:absolute; top:6px; left:6px; background:rgba(10,12,18,0.88); color:#fff; font-weight:700; font-size:11px; padding:2px 6px; border-radius:4px; z-index:2; }
    .type-pill { position:absolute; top:6px; right:6px; background:rgba(10,12,18,0.82); color:#cbd5e1; font-weight:600; font-size:10px; padding:2px 6px; border-radius:4px; z-index:2; }
    .card-body { padding:8px 10px; display:flex; flex-direction:column; gap:3px; flex:1; }
    .title-row { display:flex; justify-content:space-between; align-items:flex-start; gap:6px; }
    .title { font-size:12px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .artist { font-size:11px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .scores { font-size:11px; color:#cbd5e1; font-variant-numeric:tabular-nums; }
    .badges { display:flex; flex-wrap:wrap; gap:4px; margin-top:2px; }
    .badge { font-size:9px; font-weight:700; padding:1px 5px; border-radius:3px; letter-spacing:0.03em; }
    .badge-up { background:#064e3b; color:#6ee7b7; }
    .badge-down { background:#450a0a; color:#fca5a5; }
    .badge-same { background:#1e293b; color:#94a3b8; }
    .badge-new { background:#164e63; color:#67e8f9; }
    .badge-warn { background:#451a03; color:#fcd34d; }
    .badge-danger { background:#4c0519; color:#fda4af; }
    .badge-muted { background:#1f2937; color:#9ca3af; }
    .rationale { font-size:10.5px; color:var(--muted); margin-top:auto; padding-top:4px; }
    .empty { color:var(--muted); font-size:13px; }
    .full-tail { margin-top:18px; padding-top:14px; border-top:1px solid var(--border); }
    .full-tail summary { cursor:pointer; color:var(--accent); font-size:13px; font-weight:600; user-select:none; }
    .tail-grid { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:10px; margin-top:12px; }
    @media (max-width: 1280px) { .tail-grid { grid-template-columns:repeat(4, minmax(0, 1fr)); } }
    @media (max-width: 760px) { .tail-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  </style>
</head>
<body>
  <header>
    <h1>Dose.wiki Replication Playlist Ordering QA</h1>
    <div class="meta-row">
      <span>Run: <strong>${escapeHtml(plan.runId)}</strong></span>
      <span>Score Model: <strong>${escapeHtml(plan.models.score)}</strong></span>
      <span>Rerank Model: <strong>${escapeHtml(plan.models.rerank || "disabled")}</strong></span>
      <span>Playlists: <strong>${plan.playlists.length}</strong></span>
      <span>Unique Works Scored: <strong>${plan.summary.uniqueWorksScored}</strong> (${plan.summary.cacheHits} cached)</span>
      <span>OpenRouter Spend: <strong>${costText}</strong></span>
      <span>Plan Digest: <code>${escapeHtml(plan.payloadDigest.slice(0, 16))}…</code></span>
    </div>
    <div class="nav">${navLinks}</div>
  </header>
  ${sections}
</body>
</html>`;
}
