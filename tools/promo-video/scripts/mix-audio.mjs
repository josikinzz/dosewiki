import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = fileURLToPath(new URL("..", import.meta.url));
const SRC = process.env.PROMO_AUDIO_DIR ?? path.join(root, "audio-source");
const LOCAL = path.join(root, "stage/assets/audio");
const SR = 48000;
const MUSIC = process.env.MUSIC || "homebrew-channel";
const MUSIC_OFFSET = Number(process.env.MUSIC_OFFSET ?? 15);
const SFX_GAIN = Number(process.env.SFX_GAIN ?? 0.45);
const MUSIC_GAIN = Number(process.env.MUSIC_GAIN ?? 0.75);

const { cues, duration, segments } = JSON.parse(fs.readFileSync(path.join(root, "out/cues.json"), "utf8"));
fs.mkdirSync(LOCAL, { recursive: true });

const srcPath = (id) => {
  const [kind, name] = id.split("/");
  const dir = { fc: "filmcow", sfx: "sfx", music: "music/cozy" }[kind];
  return path.join(SRC, dir, `${name}.m4a`);
};
const localPath = (id) => path.join(LOCAL, `${id.replace("/", "__")}.m4a`);

function decode(id, channels = 1) {
  const local = localPath(id);
  if (!fs.existsSync(local)) fs.copyFileSync(srcPath(id), local);
  const raw = execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", local, "-f", "f32le", "-ac", String(channels), "-ar", String(SR), "-"], { maxBuffer: 1 << 30 });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

const N = Math.ceil(duration * SR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

const cache = new Map();
for (const cue of cues) {
  if (!cache.has(cue.id)) cache.set(cue.id, decode(cue.id));
  const buf = cache.get(cue.id);
  const start = Math.round(cue.t * SR);
  const len = Math.min(Math.floor(buf.length / cue.rate), Math.round((cue.max ?? 0.35) * SR));
  const fade = Math.min(len, Math.round(0.06 * SR));
  for (let i = 0; i < len && start + i < N; i++) {
    const p = i * cue.rate;
    const j = Math.floor(p);
    const env = i > len - fade ? (len - i) / fade : 1;
    const v = (buf[j] + ((buf[j + 1] ?? 0) - buf[j]) * (p - j)) * cue.gain * env * SFX_GAIN;
    L[start + i] += v;
    R[start + i] += v;
  }
}

const rmsDb = (a) => { let e = 0; for (let i = 0; i < a.length; i++) e += a[i] * a[i]; return (10 * Math.log10(e / a.length + 1e-12)).toFixed(1); };
const sfxDb = rmsDb(L);
const inSite = (t) => smooth(segments.siteStart - 0.4, segments.siteStart + 0.2, t) * (1 - smooth(segments.siteEnd - 0.4, segments.siteEnd + 0.4, t));

const MUSIC_FILE = process.env.MUSIC_FILE;
const music = MUSIC_FILE
  ? (() => { const raw = execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-i", MUSIC_FILE, "-f", "f32le", "-ac", "2", "-ar", String(SR), "-"], { maxBuffer: 1 << 30 }); return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4); })()
  : decode(`music/${MUSIC}`, 2);
const off = Math.round(MUSIC_OFFSET * SR) * 2;
for (let i = 0; i < N && off + i * 2 + 1 < music.length; i++) {
  const t = i / SR;
  const g = MUSIC_GAIN * (1 - 0.1 * inSite(t));
  L[i] += music[off + i * 2] * g;
  R[i] += music[off + i * 2 + 1] * g;
}

{ const m = new Float32Array(N); for (let i = 0; i < N && off + i * 2 < music.length; i++) m[i] = music[off + i * 2] * MUSIC_GAIN; console.log("stems dB: sfx", sfxDb, "music", rmsDb(m)); }
const amb = decode("sfx/pack-amb-cave");
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const v = amb[i % amb.length] * 0.12 * (1 - 0.7 * inSite(t));
  L[i] += v;
  R[i] += v;
}

let ph1 = 0, ph2 = 0, lp = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const wob = 1 + 0.004 * Math.sin(t * 2 * Math.PI * 0.6);
  ph1 += (2 * Math.PI * 57 * wob) / SR;
  ph2 += (2 * Math.PI * 114.5 * wob) / SR;
  const noise = Math.sin(i * 12.9898) * 43758.5453 % 1;
  lp += (noise - lp) * 0.02;
  const hum = (0.5 + 0.5 * Math.sin(t * 7.3)) * 0.35 + 0.65;
  const env = 0.035 * smooth(0.15, 0.6, t) * (1 - 0.6 * inSite(t)) * (1 - smooth(duration - 0.55, duration - 0.05, t)) * hum;
  const v = (Math.sin(ph1) * 0.7 + Math.sin(ph2) * 0.35 + lp * 0.25) * env;
  L[i] += v;
  R[i] += v * 0.96;
}

const inter = new Float32Array(N * 2);
for (let i = 0; i < N; i++) { inter[i * 2] = L[i]; inter[i * 2 + 1] = R[i]; }
const rawFile = path.join(root, "out/mix.f32");
fs.writeFileSync(rawFile, Buffer.from(inter.buffer));
const wav = path.join(root, "out/mix.wav");
execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", rawFile, "-af", "loudnorm=I=-15:TP=-1.5:LRA=11,alimiter=limit=0.9", "-ar", String(SR), wav]);
fs.rmSync(rawFile);

const silent = path.join(root, "out/dosewiki-open-data-ad.silent.mp4");
const final = path.join(root, "out/dosewiki-open-data-ad.mp4");
const X = 0.4;
const D = duration;
const graph = [
  `[0:v]split[va][vb]`,
  `[va]trim=start=${X},setpts=PTS-STARTPTS[vmain]`,
  `[vb]trim=end=${X},setpts=PTS-STARTPTS[vhead]`,
  `[vmain][vhead]xfade=transition=fade:duration=${X}:offset=${(D - 2 * X).toFixed(4)},format=yuv420p[v]`,
  `[1:a]asplit[aa][ab]`,
  `[aa]atrim=start=${X},asetpts=PTS-STARTPTS[amain]`,
  `[ab]atrim=end=${X},asetpts=PTS-STARTPTS[ahead]`,
  `[amain][ahead]acrossfade=d=${X}:c1=tri:c2=tri[a]`,
].join(";");
execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-i", silent, "-i", wav, "-filter_complex", graph, "-map", "[v]", "-map", "[a]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", final]);
console.log("cues", cues.length, "sounds", cache.size, "music", MUSIC, "->", final);
