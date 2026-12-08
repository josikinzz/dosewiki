import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const params = new URLSearchParams(location.search);
const SIZE = 1080;
const FPS = 30;

const clamp = THREE.MathUtils.clamp;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, t) => { const k = clamp01((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k) => 1 - Math.pow(1 - clamp01(k), 3);
const easeOutBack = (k) => { const c1 = 1.6, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
const springOut = (k) => { const f = (x) => 1 - Math.exp(-5.2 * x) * Math.cos(x * 8.2); return f(k) + (1 - f(1)) * k; };
const pulse = (t, at, len) => { const k = (t - at) / len; return k < 0 || k > 1 ? 0 : Math.sin(Math.PI * k); };
const decay = (t, at, rate) => (t < at ? 0 : Math.exp(-(t - at) * rate));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const rand = (() => { let s = 1337; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);


const canvas = document.getElementById("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Number(params.get("pr") || 2));
renderer.setSize(SIZE, SIZE, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#120a1d");
scene.fog = new THREE.Fog("#120a1d", 12, 32);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
const FOV_TAN = Math.tan(THREE.MathUtils.degToRad(17.5));

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uCA: { value: 0.0015 },
    uVig: { value: 0.8 },
    uGrain: { value: 0.035 },
    uFlash: { value: 0 },
    uFade: { value: 0 },
    uFlashColor: { value: new THREE.Color("#f3d6ff") },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uCA, uVig, uGrain, uFlash, uFade; uniform vec3 uFlashColor; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 17.0) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * uCA * (0.6 + r2 * 3.0);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      float vig = 1.0 - smoothstep(0.2, 0.95, length(d) * 1.18);
      col *= mix(1.0, vig, uVig);
      col += (h(vUv * 1080.0) - 0.5) * uGrain;
      col = mix(col, uFlashColor, uFlash);
      col *= 1.0 - uFade;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

const PS1_RES = Number(params.get("ps1") || 540);
const PS1_SNAP = (PS1_RES / 2).toFixed(1);
const PS1_LAYER = 1;
const ps1Masks = [];

class PS1Pass extends Pass {
  constructor() {
    super();
    this.low = new THREE.WebGLRenderTarget(PS1_RES, PS1_RES, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.crisp = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tLow: { value: this.low.texture }, tCrisp: { value: this.crisp.texture }, uRes: { value: PS1_RES } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tLow, tCrisp; uniform float uRes; varying vec2 vUv;
        float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
        float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
        void main() {
          vec2 px = floor(vUv * uRes);
          vec4 lo = texture2D(tLow, (px + 0.5) / uRes);
          vec3 g = pow(max(lo.rgb, 0.0), vec3(1.0 / 2.2));
          float d = bayer4(px) - 0.5;
          vec3 q = clamp(floor(g * 31.0 + 0.5 + d) / 31.0, 0.0, 1.0);
          q = mix(q, g, step(vec3(1.0), g));
          vec3 col = pow(q, vec3(2.2)) + texture2D(tCrisp, vUv).rgb * (1.0 - clamp(lo.a, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    this.needsSwap = true;
  }
  setSize(w, h) { this.crisp.setSize(w, h); }
  render(r, writeBuffer) {
    const bg = scene.background;
    const saved = ps1Masks.map(({ src }) => src.material.opacity);
    ps1Masks.forEach(({ src, mask }) => { mask.material.opacity = src.material.opacity; src.material.opacity = 1; });
    camera.layers.set(PS1_LAYER);
    scene.background = null;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.crisp);
    r.clear();
    r.render(scene, camera);
    ps1Masks.forEach(({ src }, i) => (src.material.opacity = saved[i]));
    scene.background = bg;
    camera.layers.set(0);
    r.setRenderTarget(this.low);
    r.clear();
    r.render(scene, camera);
    r.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(r);
  }
}

function ps1Snap(mat) {
  if (!mat || mat.isShaderMaterial || mat.userData.ps1) return;
  mat.userData.ps1 = true;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <logdepthbuf_vertex>", `{ vec2 nd = gl_Position.xy / gl_Position.w; nd = floor(nd * ${PS1_SNAP} + 0.5) / ${PS1_SNAP}; gl_Position.xy = nd * gl_Position.w; }\n#include <logdepthbuf_vertex>`);
  };
  mat.customProgramCacheKey = () => "ps1";
  mat.needsUpdate = true;
}

function ps1Crisp(mesh) {
  mesh.layers.set(PS1_LAYER);
  const mask = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }));
  mesh.add(mask);
  ps1Masks.push({ src: mesh, mask });
}

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderer.getPixelRatio());
composer.setSize(SIZE, SIZE);
composer.addPass(new PS1Pass());
const bloom = new UnrealBloomPass(new THREE.Vector2(SIZE, SIZE), 0.55, 0.6, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass(GradeShader);
composer.addPass(grade);

scene.add(new THREE.HemisphereLight("#cbb5ff", "#1a0f26", 0.9));
const key = new THREE.DirectionalLight("#ffffff", 2.0);
key.position.set(3, 5, 6);
scene.add(key);
const rim = new THREE.DirectionalLight("#b26cff", 2.8);
rim.position.set(-5, 2, -4);
scene.add(rim);
const rim2 = new THREE.DirectionalLight("#ff9be6", 1.4);
rim2.position.set(5, 1, -3);
scene.add(rim2);
const glint = new THREE.PointLight("#ffffff", 0, 6, 1.5);
scene.add(glint);

function loadImage(src) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
}

async function svgTexture(src, w, h) {
  const img = await loadImage(src);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").drawImage(img, 0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function softDotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,230,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const DOT = softDotTexture();

function shaftTexture() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 512;
  const g = c.getContext("2d");
  const h = g.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0, "rgba(255,255,255,0)");
  h.addColorStop(0.5, "rgba(255,255,255,1)");
  h.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = h;
  g.fillRect(0, 0, 128, 512);
  g.globalCompositeOperation = "destination-in";
  const v = g.createLinearGradient(0, 0, 0, 512);
  v.addColorStop(0, "rgba(0,0,0,0.9)");
  v.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = v;
  g.fillRect(0, 0, 128, 512);
  return new THREE.CanvasTexture(c);
}

function fieldDiscTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(255,240,255,0.9)");
  r.addColorStop(0.3, "rgba(220,160,255,0.35)");
  r.addColorStop(1, "rgba(140,80,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(255,220,255,0.7)";
  for (let k = 1; k <= 4; k++) {
    g.lineWidth = 5 - k;
    g.beginPath();
    g.arc(128, 128, k * 28, 0, Math.PI * 2);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

function fieldBeamTexture() {
  const c = document.createElement("canvas");
  c.width = 32; c.height = 256;
  const g = c.getContext("2d");
  for (let y = 0; y < 256; y++) {
    const band = Math.pow(0.5 + 0.5 * Math.sin((y / 256) * Math.PI * 2 * 4), 6);
    g.fillStyle = `rgba(240,200,255,${0.12 + band * 0.75})`;
    g.fillRect(0, y, 32, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildCavern() {
  const group = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: "#3b2a55", roughness: 0.85, flatShading: true, envMapIntensity: 0.35 });
  const rockMatDark = new THREE.MeshStandardMaterial({ color: "#271a3a", roughness: 0.9, flatShading: true, envMapIntensity: 0.25 });
  const floorGeo = new THREE.PlaneGeometry(40, 30, 28, 20);
  const pos = floorGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, (rand() - 0.5) * 0.25);
  floorGeo.computeVertexNormals();
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: "#24183a", roughness: 0.7, metalness: 0.1, flatShading: true, envMapIntensity: 0.4 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.1;
  group.add(floor);
  const spire = (x, z, h, r, mat) => {
    const geo = new THREE.CylinderGeometry(r * (0.35 + rand() * 0.3), r, h, 5 + Math.floor(rand() * 3), 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) + (rand() - 0.5) * r * 0.35); p.setZ(i, p.getZ(i) + (rand() - 0.5) * r * 0.35); }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, -3.1 + h / 2, z);
    m.rotation.y = rand() * Math.PI;
    m.rotation.z = (rand() - 0.5) * 0.12;
    group.add(m);
  };
  for (const s of [-1, 1]) {
    spire(s * 5.4, -2.5, 7.5, 1.4, rockMat);
    spire(s * 6.8, -5.5, 9.5, 1.8, rockMatDark);
    spire(s * 4.6, 0.6, 2.0, 0.9, rockMat);
    spire(s * 3.2, -7.0, 4.2, 1.1, rockMatDark);
    spire(s * 8.0, -1.0, 5.5, 1.5, rockMat);
    spire(s * 2.2, -9.5, 6.5, 1.5, rockMatDark);
  }
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + rand() * 0.45, 0), rand() > 0.5 ? rockMat : rockMatDark);
    const side = rand() > 0.5 ? 1 : -1;
    m.position.set(side * (2.6 + rand() * 4), -3.0, -rand() * 7 + 1.0);
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    group.add(m);
  }
  const crystalMat = new THREE.MeshStandardMaterial({ color: "#f2dcff", emissive: "#c77dff", emissiveIntensity: 1.8, roughness: 0.2, flatShading: true });
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const cluster = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.12 + rand() * 0.14, 0), crystalMat);
      c.scale.y = 2.2 + rand();
      c.position.set((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3);
      c.rotation.z = (rand() - 0.5) * 0.9;
      cluster.add(c);
    }
    cluster.position.set(side * (3.6 + rand() * 3.5), -2.95 + rand() * 0.1, -rand() * 8 + 0.5);
    group.add(cluster);
  }
  const glowMat = new THREE.MeshStandardMaterial({ color: "#e9c7ff", emissive: "#d290ff", emissiveIntensity: 2.6 });
  const glowCubes = [];
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), glowMat.clone());
    const side = i % 2 ? 1 : -1;
    c.position.set(side * (2.0 + rand() * 4.5), -2.9 + rand() * 0.25, -rand() * 8 + 1.5);
    c.rotation.y = rand() * 3;
    c.userData = { phase: rand() * 6.28, y: c.position.y };
    group.add(c);
    glowCubes.push(c);
  }
  const pad = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), new THREE.MeshBasicMaterial({ map: DOT, color: "#9a5cff", transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = -3.02;
  group.add(pad);

  const shaftTex = shaftTexture();
  const shafts = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6 + rand() * 1.4, 14), new THREE.MeshBasicMaterial({ map: shaftTex, color: "#c59bff", transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.position.set(-4 + i * 2.6 + rand(), 4.5, -4 - rand() * 3);
    m.rotation.z = 0.32 + (rand() - 0.5) * 0.2;
    m.userData = { phase: rand() * 6.28, base: m.rotation.z };
    group.add(m);
    shafts.push(m);
  }

  const DUST = 320;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST * 3);
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustSeeds = Array.from({ length: DUST }, () => ({ x: (rand() - 0.5) * 16, y: rand() * 8 - 3, z: -rand() * 10 + 3.5, s: 0.3 + rand(), p: rand() * 6.28 }));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: DOT, color: "#e7c8ff", size: 0.07, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  dust.frustumCulled = false;
  group.add(dust);

  const update = (t) => {
    for (const c of glowCubes) {
      c.material.emissiveIntensity = 2.2 + Math.sin(t * 2 + c.userData.phase) * 0.8;
      c.position.y = c.userData.y + Math.sin(t * 1.3 + c.userData.phase) * 0.05;
      c.rotation.y = t * 0.6 + c.userData.phase;
    }
    crystalMat.emissiveIntensity = 1.6 + Math.sin(t * 1.7) * 0.4;
    pad.material.opacity = 0.42 + Math.sin(t * 1.7) * 0.08;
    for (const s of shafts) {
      s.rotation.z = s.userData.base + Math.sin(t * 0.3 + s.userData.phase) * 0.05;
      s.material.opacity = 0.055 + Math.sin(t * 0.7 + s.userData.phase) * 0.025;
    }
    for (let i = 0; i < DUST; i++) {
      const d = dustSeeds[i];
      dustPos[i * 3] = d.x + Math.sin(t * 0.4 * d.s + d.p) * 0.45;
      dustPos[i * 3 + 1] = ((d.y + 3 + t * 0.12 * d.s) % 8) - 3;
      dustPos[i * 3 + 2] = d.z + Math.cos(t * 0.3 * d.s + d.p) * 0.35;
    }
    dustGeo.attributes.position.needsUpdate = true;
  };
  return { group, update };
}

const FACE_PX = 512;
function makeFace() {
  const c = document.createElement("canvas");
  c.width = FACE_PX; c.height = FACE_PX;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const g = c.getContext("2d");
  const INK = "#f8e8ff";
  const GLOW = "rgba(205, 130, 255, 0.95)";

  const star = (x, y, r, a) => {
    g.save();
    g.globalAlpha = a;
    g.translate(x, y);
    g.beginPath();
    for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.28 : r; const an = (i / 8) * Math.PI * 2; g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
    g.closePath();
    g.fill();
    g.restore();
  };
  const heart = (s) => {
    g.beginPath();
    g.moveTo(0, s * 0.55);
    g.bezierCurveTo(-s * 1.15, -s * 0.15, -s * 0.55, -s * 0.95, 0, -s * 0.4);
    g.bezierCurveTo(s * 0.55, -s * 0.95, s * 1.15, -s * 0.15, 0, s * 0.55);
    g.closePath();
    g.fill();
  };

  const draw = (f) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    g.clearRect(0, 0, FACE_PX, FACE_PX);
    const bg = g.createRadialGradient(256, 230, 20, 256, 256, 300);
    bg.addColorStop(0, "#22123a");
    bg.addColorStop(1, "#06030a");
    g.fillStyle = bg;
    g.fillRect(0, 0, FACE_PX, FACE_PX);
    if (f.boot < 1) {
      g.fillStyle = "#06030a";
      g.globalAlpha = 1 - clamp01((f.boot - 0.35) / 0.4);
      g.fillRect(0, 0, FACE_PX, FACE_PX);
      const k = clamp01(f.boot / 0.35);
      g.globalAlpha = 1 - clamp01((f.boot - 0.5) / 0.3);
      g.shadowColor = GLOW;
      g.shadowBlur = 30;
      g.fillStyle = INK;
      const hgt = 6 + clamp01((f.boot - 0.35) / 0.2) * 120;
      if (f.boot > 0.02) g.fillRect(256 - 230 * k, 256 - hgt / 2, 460 * k, hgt);
      g.shadowBlur = 0;
      g.globalAlpha = 1;
    }
    g.fillStyle = "rgba(200, 150, 255, 0.06)";
    for (let y = f.scan % 6; y < FACE_PX; y += 6) g.fillRect(0, y, FACE_PX, 2);
    const vis = clamp01((f.boot - 0.55) / 0.3) * (f.flicker ? 0.55 : 1);
    if (vis <= 0) { tex.needsUpdate = true; return; }

    g.translate(256 + f.gx * 26, 250 + f.gy * 20 + f.bob * 6);
    g.scale(1 + f.squash * 0.06, 1 - f.squash * 0.08);
    g.shadowColor = GLOW;
    g.shadowBlur = 36;
    g.fillStyle = INK;
    g.strokeStyle = INK;
    g.lineCap = "round";
    g.lineJoin = "round";

    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * 112 + f.gx * 12, -26 + f.gy * 10);
      const openA = (1 - f.happy) * (1 - f.love);
      if (openA > 0.001) {
        g.globalAlpha = vis * openA;
        const w = 84 + f.wow * 26;
        const h = Math.max(14, (132 + f.wow * 20) * f.open);
        g.beginPath();
        g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2);
        g.fill();
        if (f.open > 0.45) {
          const sh = smooth(0.45, 0.8, f.open);
          g.shadowBlur = 0;
          g.fillStyle = "#2a1640";
          g.globalAlpha = vis * openA * 0.5 * sh;
          g.beginPath();
          g.ellipse(w * 0.05 + f.gx * 8, h * 0.12 + f.gy * 8, w * 0.22, h * 0.2, 0, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = "#ffffff";
          g.globalAlpha = vis * openA * sh;
          g.beginPath();
          g.ellipse(-w * 0.18 + f.gx * 6, -h * 0.24 + f.gy * 4, w * 0.13, h * 0.1, -0.4, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = INK;
          g.shadowBlur = 36;
        }
      }
      if (f.happy * (1 - f.love) > 0.001) {
        g.globalAlpha = vis * f.happy * (1 - f.love);
        g.lineWidth = 30;
        g.beginPath();
        g.arc(0, 22, 54, Math.PI * 1.08, Math.PI * 1.92);
        g.stroke();
      }
      if (f.love > 0.001) {
        g.globalAlpha = vis * f.love;
        g.fillStyle = "#ffc2ec";
        g.shadowColor = "rgba(255, 120, 220, 0.95)";
        heart(62 * (0.85 + 0.15 * Math.sin(f.time * 9 + side)) * (0.6 + 0.4 * easeOutBack(f.love)));
        g.fillStyle = INK;
        g.shadowColor = GLOW;
      }
      g.restore();
    }

    g.save();
    g.translate(f.gx * 8, 104 + f.gy * 6);
    if (f.wow > 0.02) {
      g.globalAlpha = vis * f.wow;
      g.lineWidth = 18;
      g.beginPath();
      g.ellipse(0, 6, 22 + f.wow * 6, 26 + f.wow * 8, 0, 0, Math.PI * 2);
      g.stroke();
    }
    if (f.wow < 0.98) {
      g.globalAlpha = vis * (1 - f.wow);
      const w = 44 + f.smile * 34;
      g.lineWidth = 18;
      g.beginPath();
      if (f.grin > 0.02) {
        g.moveTo(-w, -6);
        g.quadraticCurveTo(0, -6 + 74 * f.grin, w, -6);
        g.closePath();
        g.fill();
        g.stroke();
        g.shadowBlur = 0;
        g.fillStyle = "#ff9bd8";
        g.globalAlpha = vis * f.grin * 0.9;
        g.beginPath();
        g.ellipse(0, 20 * f.grin + 4, w * 0.4, 12 * f.grin + 0.1, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = INK;
        g.shadowBlur = 36;
      } else {
        g.moveTo(-w, -4);
        g.quadraticCurveTo(0, 26 + f.smile * 20, w, -4);
        g.stroke();
      }
    }
    g.restore();

    if (f.blush > 0.01) {
      g.save();
      g.shadowBlur = 0;
      g.globalAlpha = vis * f.blush * 0.55;
      g.fillStyle = "#ff8fd8";
      for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side * 150, 58, 36, 17, 0, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
    if (f.sparkle > 0.01) {
      g.shadowBlur = 22;
      g.fillStyle = INK;
      const tw = (k) => 0.55 + 0.45 * Math.sin(f.time * 7 + k * 2.1);
      star(-180, -130, 26 * tw(0), vis * f.sparkle);
      star(184, -112, 19 * tw(1), vis * f.sparkle);
      star(178, 120, 15 * tw(2), vis * f.sparkle);
      star(-170, 128, 12 * tw(3), vis * f.sparkle);
    }
    tex.needsUpdate = true;
  };
  return { tex, draw };
}

async function buildHead() {
  const text = await (await fetch("assets/logo.svg")).text();
  const data = new SVGLoader().parse(text);
  const shapes = [];
  for (const path of data.paths) {
    if (path.userData.style.fill === "#000000") continue;
    path.userData.style.fillRule = "evenodd";
    shapes.push(...SVGLoader.createShapes(path));
  }
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: 12, bevelEnabled: true, bevelThickness: 3.2, bevelSize: 0.9, bevelSegments: 4, curveSegments: 14 });
  geo.translate(-101.6, -101.6, -6);
  const s = 0.0136;
  geo.scale(s, -s, s);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#a873ee"), roughness: 0.34, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.18,
    iridescence: 0.22, iridescenceIOR: 1.3, sheen: 0.25, sheenColor: new THREE.Color("#e59bff"), sheenRoughness: 0.5,
    emissive: "#6f3fa8", emissiveIntensity: 0.14, envMapIntensity: 0.32,
  });
  const head = new THREE.Group();
  head.add(new THREE.Mesh(geo, mat));
  const face = makeFace();
  const screen = new THREE.Mesh(new THREE.CircleGeometry(0.6, 6), new THREE.MeshBasicMaterial({ map: face.tex, color: new THREE.Color(1.3, 1.3, 1.3), toneMapped: false }));
  head.add(screen);
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.6, 6), new THREE.MeshStandardMaterial({ color: "#0b0811", roughness: 0.6 }));
  back.position.z = -0.03;
  back.rotation.y = Math.PI;
  head.add(back);
  return { head, face, bbox: geo.boundingBox };
}

function buildOrbitMolecules() {
  const ATOM = {
    C: { color: "#c9a2f5", r: 0.075 },
    N: { color: "#8fb0ff", r: 0.08 },
    O: { color: "#ff8fcf", r: 0.08 },
    H: { color: "#f4ecff", r: 0.045 },
  };
  const mats = Object.fromEntries(Object.entries(ATOM).map(([k, a]) => [k, new THREE.MeshPhysicalMaterial({ color: a.color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15, emissive: a.color, emissiveIntensity: 0.18 })]));
  const bondMat = new THREE.MeshPhysicalMaterial({ color: "#a873ee", roughness: 0.35, clearcoat: 0.7, emissive: "#6f3fa8", emissiveIntensity: 0.2 });
  const ring = (n, cx, cy, r, rot = 0) => Array.from({ length: n }, (_, k) => [cx + Math.cos(rot + (k * 2 * Math.PI) / n) * r, cy + Math.sin(rot + (k * 2 * Math.PI) / n) * r, 0]);
  const cyc = (o, n) => Array.from({ length: n }, (_, k) => [o + k, o + ((k + 1) % n)]);
  const B = 0.22;
  const hex = ring(6, 0, 0, B, Math.PI / 6);
  const specs = [];
  specs.push({ atoms: hex.map((p) => [...p, "C"]), bonds: cyc(0, 6) });
  {
    const h = ring(6, 0, 0, B, 0);
    const a = h.map((p) => [...p, "C"]);
    const p1 = h[0], p2 = h[5];
    const mx = (p1[0] + p2[0]) / 2 + B * 1.2, my = (p1[1] + p2[1]) / 2;
    a.push([p1[0] + B * 0.95, p1[1] + 0.05, 0, "C"], [mx + 0.05, my, 0, "C"], [p2[0] + B * 0.95, p2[1] - 0.05, 0, "N"]);
    specs.push({ atoms: a, bonds: [...cyc(0, 6), [0, 6], [6, 7], [7, 8], [8, 5]] });
  }
  {
    const a = hex.map((p) => [...p, "C"]);
    const s = hex[0];
    a.push([s[0] + B * 0.87, s[1] + B * 0.5, 0, "C"], [s[0] + B * 1.73, s[1], 0, "C"], [s[0] + B * 2.6, s[1] + B * 0.5, 0, "N"]);
    specs.push({ atoms: a, bonds: [...cyc(0, 6), [0, 6], [6, 7], [7, 8]] });
  }
  {
    const q = 0.16;
    const a = [[0, 0, 0, "C"], [q, q, q, "H"], [-q, -q, q, "H"], [-q, q, -q, "H"], [q, -q, -q, "H"]];
    a[1][3] = "O";
    specs.push({ atoms: a, bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] });
  }
  {
    const a = [[-B * 1.3, -0.06, 0, "C"], [-B * 0.43, 0.08, 0, "C"], [B * 0.43, -0.06, 0, "O"], [-B * 1.3, -0.26, 0.08, "H"], [-B * 1.6, 0.02, -0.15, "H"], [B * 0.43, -0.26, 0, "H"]];
    specs.push({ atoms: a, bonds: [[0, 1], [1, 2], [0, 3], [0, 4], [2, 5]] });
  }
  {
    const p5 = ring(5, 0, 0, B * 0.85, Math.PI / 2);
    const a = p5.map((p, k) => [...p, k === 0 ? "O" : "C"]);
    a.push([p5[2][0] - 0.2, p5[2][1] - 0.06, 0, "N"], [p5[3][0] + 0.2, p5[3][1] - 0.06, 0, "O"]);
    specs.push({ atoms: a, bonds: [...cyc(0, 5), [2, 5], [3, 6]] });
  }
  const sphereG = new THREE.SphereGeometry(1, 14, 10);
  return specs.map(({ atoms, bonds }) => {
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const box = new THREE.Box3();
    const pts = atoms.map(([x, y, z]) => { const v = new THREE.Vector3(x, y, z); box.expandByPoint(v); return v; });
    const c = box.getCenter(new THREE.Vector3());
    atoms.forEach(([, , , el], i) => {
      const m = new THREE.Mesh(sphereG, mats[el]);
      m.scale.setScalar(ATOM[el].r * 1.0);
      m.position.copy(pts[i]).sub(c);
      inner.add(m);
    });
    for (const [i, j] of bonds) {
      const a = pts[i].clone().sub(c), b = pts[j].clone().sub(c);
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, d.length(), 8), bondMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      inner.add(m);
    }
    const size = box.getSize(new THREE.Vector3());
    inner.scale.setScalar(Math.min(1.8, 1.2 / Math.max(size.x, size.y, size.z)));
    return g;
  });
}

function buildBody(headParts) {
  const body = new THREE.Group();
  const barMat = new THREE.MeshStandardMaterial({ color: "#e2c4ff", emissive: "#b878ff", emissiveIntensity: 1.4 });
  const bars = [];
  const headMesh = headParts.head.children[0];
  const mat = headMesh.material;
  const pos = headMesh.geometry.attributes.position;
  let eb = 0, et = 0;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) > 0.15) continue;
    eb = Math.min(eb, pos.getY(i));
    et = Math.max(et, pos.getY(i));
  }
  const S = 0.62, CY = -0.22, Z = 0.12, OVER = 0.1;
  const ringMesh = new THREE.Mesh(headMesh.geometry, mat);
  ringMesh.scale.set(S, S, S);
  ringMesh.rotation.z = Math.PI;
  ringMesh.position.set(0, CY, Z);
  body.add(ringMesh);
  const topEdge = CY - eb * S;
  const botEdge = CY - et * S;
  body.userData.headY = topEdge - OVER - eb;
  const drop = botEdge + 0.78;
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.6 * S, 6), new THREE.MeshStandardMaterial({ color: "#0b0811", roughness: 0.6 }));
  back.position.set(0, CY, Z - 0.03);
  body.add(back);
  const back2 = back.clone();
  back2.position.z = Z + 0.02;
  back2.material = new THREE.MeshStandardMaterial({ color: "#0b0811", roughness: 0.6, transparent: true, opacity: 0.85 });
  body.add(back2);
  const aromatic = new THREE.Mesh(new THREE.TorusGeometry(0.3 * S, 0.035, 6, 32), barMat.clone());
  aromatic.position.set(0, CY, Z + 0.04);
  body.add(aromatic);
  bars.push(aromatic);
  const shoulderX = ((et - eb) / 2) * S * 1.1547 * 0.97;
  const shoulderY = CY;

  const makeArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * shoulderX, shoulderY, 0);
    const r = 0.07;
    pivot.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat));
    const UP = 0.27, LO = 0.25;
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(r, r, UP, 10), mat);
    upper.position.y = -UP / 2;
    pivot.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -UP;
    elbow.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), mat));
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(r, r, LO, 10), mat);
    lower.position.y = -LO / 2;
    elbow.add(lower);
    const hand = new THREE.Group();
    hand.position.y = -LO - 0.1;
    hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat));
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), mat);
    thumb.position.set(-side * 0.13, 0.07, 0.05);
    hand.add(thumb);
    elbow.add(hand);
    pivot.add(elbow);
    pivot.userData.elbow = elbow;
    pivot.userData.side = side;
    body.add(pivot);
    return pivot;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);


  const crystalMat = new THREE.MeshPhysicalMaterial({ color: "#efd6ff", emissive: "#c77dff", emissiveIntensity: 1.5, roughness: 0.12, clearcoat: 1, flatShading: true });
  const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 6, 1), crystalMat);
  crystal.rotation.x = Math.PI;
  crystal.position.y = -1.26;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.14, 6, 1), crystalMat);
  cap.position.y = -0.88;
  const crystalPivot = new THREE.Group();
  crystalPivot.add(crystal, cap);
  body.add(crystalPivot);
  const crystalLight = new THREE.PointLight("#c77dff", 6, 5, 1.8);
  crystalLight.position.y = -1.3;
  body.add(crystalLight);

  const field = new THREE.Group();
  field.position.y = -1.62;
  body.add(field);
  const addGlow = (color, opacity) => ({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const fieldRings = Array.from({ length: 5 }, (_, i) => {
    const spin = new THREE.Group();
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.028, 3, 6), new THREE.MeshBasicMaterial(addGlow(i % 2 ? "#f3c9ff" : "#b98cff", 0)));
    m.rotation.x = Math.PI / 2;
    spin.add(m);
    field.add(spin);
    return spin;
  });
  const fieldDisc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 6), new THREE.MeshBasicMaterial({ ...addGlow("#d9a8ff", 0), map: fieldDiscTexture() }));
  fieldDisc.rotation.x = -Math.PI / 2;
  fieldDisc.position.y = -0.06;
  field.add(fieldDisc);
  const beamTex = fieldBeamTexture();
  const fieldBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.78, 1.15, 6, 1, true), new THREE.MeshBasicMaterial({ ...addGlow("#c99bff", 0), map: beamTex }));
  fieldBeam.position.y = -0.58;
  field.add(fieldBeam);

  const sparks = [];
  const sparkMat = new THREE.MeshBasicMaterial({ color: "#f0d2ff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let i = 0; i < 30; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), sparkMat.clone());
    m.userData = { phase: rand(), ox: (rand() - 0.5) * 0.3, oz: (rand() - 0.5) * 0.3, speed: 0.8 + rand() * 0.7 };
    body.add(m);
    sparks.push(m);
  }
  const up = 0.66;
  crystalPivot.position.y = drop;
  crystalPivot.visible = false;
  crystalLight.position.y += drop + up;
  crystalLight.distance = 4;
  field.position.y += drop + up;
  body.userData.lightK = 0.5;
  body.userData.sparkShift = drop + up;
  return { body, armL, armR, crystalPivot, crystalMat, crystalLight, sparks, bars, field, fieldRings, fieldDisc, fieldBeam, beamTex };
}

function makeLabelTexture(icon, name, count, unit) {
  const w = 512, h = 320;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.beginPath();
  g.roundRect(6, 6, w - 12, h - 12, 36);
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#35214f");
  grad.addColorStop(1, "#160d22");
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = "#e1aefc";
  g.stroke();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(230, 160, 255, 0.9)";
  g.shadowBlur = 24;
  g.fillStyle = "#efc1ff";
  g.font = "700 112px Blinker, sans-serif";
  g.fillText(count, w / 2, h * 0.29);
  g.shadowBlur = 0;
  g.fillStyle = "#c7b2e4";
  g.font = "700 44px Blinker, sans-serif";
  g.fillText(unit, w / 2, h * 0.55);
  g.fillStyle = "#f6eefe";
  g.font = `600 ${name.length > 18 ? 40 : 48}px Blinker, sans-serif`;
  g.fillText(name, w / 2, h * 0.8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeCard(icon, name, count, unit, badge) {
  const tex = makeLabelTexture(icon, name, count, unit);
  const side = new THREE.MeshStandardMaterial({ color: "#d9a2fb", emissive: "#8f4fd6", emissiveIntensity: 0.8 });
  const face = new THREE.MeshPhysicalMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.8, roughness: 0.3, clearcoat: 1 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.625, 0.06), [side, side, side, side, face, face]);
  if (badge) mesh.add(makeBadge(badge));
  mesh.visible = false;
  return mesh;
}

function makeBadge(text) {
  const w = 512, h = 104;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.beginPath();
  g.roundRect(6, 6, w - 12, h - 12, (h - 12) / 2);
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, "#c57cff");
  grad.addColorStop(1, "#ff8fcf");
  g.fillStyle = grad;
  g.fill();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#1b0f2a";
  g.font = "800 54px Blinker, sans-serif";
  g.fillText(text, w / 2, h / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.158), mat);
  m.position.set(0, 0.39, 0.035);
  return m;
}

const SITE_W = 540, SITE_H = 500, BAR_H = 40, PANEL_PX = 2;
function buildPanel() {
  const c = document.createElement("canvas");
  c.width = SITE_W * PANEL_PX;
  c.height = (SITE_H + BAR_H) * PANEL_PX;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: DOT, color: "#a466ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.z = -0.02;
  const group = new THREE.Group();
  group.add(halo, mesh);
  ps1Crisp(mesh);
  return { group, canvas: c, tex, mesh, halo };
}

function drawCursor(g, x, y, pressedAmt) {
  if (pressedAmt > 0) {
    const k = 1 - pressedAmt / 6;
    g.beginPath();
    g.arc(x, y, 14 + k * 44, 0, Math.PI * 2);
    g.strokeStyle = `rgba(231, 168, 251, ${0.95 * (1 - k)})`;
    g.lineWidth = 7;
    g.stroke();
  }
  g.save();
  g.translate(x, y);
  const press = pressedAmt > 3 ? 0.88 : 1;
  g.scale(1.5 * press, 1.5 * press);
  g.shadowColor = "rgba(0,0,0,0.5)";
  g.shadowBlur = 8;
  g.shadowOffsetY = 3;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, 24);
  g.lineTo(6, 18.5);
  g.lineTo(10.5, 28);
  g.lineTo(14.5, 26.2);
  g.lineTo(10.2, 17);
  g.lineTo(17.5, 17);
  g.closePath();
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#140a1e";
  g.lineWidth = 2.2;
  g.fill();
  g.shadowColor = "transparent";
  g.stroke();
  g.restore();
}

function drawBurst(g, x, y, k, seed) {
  const n = 12;
  g.save();
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + hash(seed + i) * 0.5;
    const d = 18 + easeOut(k) * (60 + hash(seed + i * 3) * 50);
    const r = (1 - k) * (5 + hash(seed + i * 7) * 5);
    const cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d;
    g.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.95)" : "rgba(236, 170, 255, 0.95)";
    g.beginPath();
    if (i % 2) g.arc(cx, cy, r, 0, Math.PI * 2);
    else {
      for (let j = 0; j < 8; j++) { const rr = j % 2 ? r * 0.35 : r * 1.6; const an = (j / 8) * Math.PI * 2 + k * 3; g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
      g.closePath();
    }
    g.fill();
  }
  g.restore();
}

const frameCache = new Map();
async function siteFrame(file) {
  if (frameCache.has(file)) return frameCache.get(file);
  const img = await loadImage(`site/${file}`);
  await img.decode();
  if (frameCache.size > 12) frameCache.delete(frameCache.keys().next().value);
  frameCache.set(file, img);
  return img;
}

function drawPanel(panel, img, entry, opts) {
  const g = panel.canvas.getContext("2d");
  const W = panel.canvas.width, H = panel.canvas.height, s = PANEL_PX;
  g.clearRect(0, 0, W, H);
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, opts.radius * s);
  g.clip();
  const bar = g.createLinearGradient(0, 0, 0, BAR_H * s);
  bar.addColorStop(0, "#221830");
  bar.addColorStop(1, "#17101f");
  g.fillStyle = bar;
  g.fillRect(0, 0, W, BAR_H * s);
  g.beginPath();
  g.roundRect(70 * s, 7 * s, (SITE_W - 140) * s, 26 * s, 13 * s);
  g.fillStyle = "#0d0913";
  g.fill();
  g.fillStyle = "#e2d4f5";
  g.font = `600 ${15 * s}px Blinker, sans-serif`;
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillText("🔒 " + (entry ? entry.url : "dose.wiki"), (SITE_W / 2) * s, (BAR_H / 2 + 1) * s);
  if (img) g.drawImage(img, 0, BAR_H * s, SITE_W * s, SITE_H * s);
  if (opts.loading > 0 && opts.loading < 1) {
    g.fillStyle = "rgba(231, 168, 251, 0.95)";
    g.shadowColor = "rgba(231, 168, 251, 0.9)";
    g.shadowBlur = 12;
    g.fillRect(0, (BAR_H - 3) * s, W * easeOut(opts.loading), 3 * s);
    g.shadowBlur = 0;
  }
  for (const b of opts.bursts) drawBurst(g, b.x * s, (b.y + BAR_H) * s, b.k, b.seed);
  if (entry) drawCursor(g, entry.cursor.x * s, (entry.cursor.y + BAR_H) * s, entry.pressed);
  if (opts.glint > 0 && opts.glint < 1) {
    const x = lerp(-0.4, 1.4, opts.glint) * W;
    const gr = g.createLinearGradient(x - 240, 0, x + 240, H * 0.35);
    gr.addColorStop(0, "rgba(255,255,255,0)");
    gr.addColorStop(0.5, "rgba(255,240,255,0.2)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.globalCompositeOperation = "lighter";
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "source-over";
  }
  g.restore();
  if (opts.radius > 0.5) {
    g.lineWidth = 3 * s;
    g.strokeStyle = "rgba(214, 160, 255, 0.65)";
    g.beginPath();
    g.roundRect(1.5 * s, 1.5 * s, W - 3 * s, H - 3 * s, opts.radius * s);
    g.stroke();
  }
  panel.tex.needsUpdate = true;
}

const cavern = buildCavern();
scene.add(cavern.group);

const [headParts, timeline] = await Promise.all([
  buildHead(),
  fetch("site/timeline.json").then((r) => r.json()),
]);
await document.fonts.load("600 40px Blinker");
await document.fonts.load("400 16px Blinker");

const { head, face } = headParts;
const rig = buildBody(headParts);
const robot = new THREE.Group();
const bob = new THREE.Group();
robot.add(bob);
const HEAD_Y = rig.body.userData.headY;
head.position.set(0, HEAD_Y, 0.12);
bob.add(head, rig.body);
scene.add(robot);

const orbit = new THREE.Group();
scene.add(orbit);
const ORBIT_R = 2.75;
const ringPts = [];
for (let i = 0; i <= 128; i++) { const a = (i / 128) * Math.PI * 2; ringPts.push(v3(Math.cos(a) * ORBIT_R, Math.sin(a) * ORBIT_R, 0)); }
const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), new THREE.LineDashedMaterial({ color: "#b892f0", dashSize: 0.14, gapSize: 0.12, transparent: true, opacity: 0.8 }));
ring.computeLineDistances();
orbit.add(ring);
const flags = buildOrbitMolecules().map((m) => { orbit.add(m); return m; });
const ghostSlots = [0, 1].map(() => {
  const pts = [];
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; pts.push(v3(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0)); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: "#b892f0", dashSize: 0.07, gapSize: 0.06, transparent: true, opacity: 0.8 }));
  l.computeLineDistances();
  orbit.add(l);
  return l;
});

const panel = buildPanel();
scene.add(panel.group);

const fileSpecs = [
  { icon: "{ }", name: "SubstanceIndex.json", count: "267", unit: "substances · 20,877 refs", badge: "+309 coming soon" },
  { icon: "{ }", name: "EffectIndex.json", count: "233", unit: "subjective effects" },
  { icon: "{ }", name: "TripReports.json", count: "274", unit: "reports · 430k+ words" },
  { icon: "{ }", name: "Glossary.json", count: "2,085", unit: "terms · 6 languages" },
  { icon: "⬡", name: "dosewiki-molecules.zip", count: "267", unit: "molecules as SVG" },
];
const cards = fileSpecs.map((f) => { const c = makeCard(f.icon, f.name, f.count, f.unit, f.badge); scene.add(c); return c; });
const sprite = (color, size) => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: DOT, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.scale.setScalar(size);
  m.visible = false;
  scene.add(m);
  return m;
};
const cardTrails = cards.map(() => Array.from({ length: 12 }, (_, i) => sprite(i % 3 ? "#e8b5ff" : "#ffffff", 0.22)));
const cometTrail = Array.from({ length: 26 }, (_, i) => sprite(i % 4 ? "#c98bff" : "#ffffff", 0.3));

const shockRings = Array.from({ length: 6 }, () => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 96), new THREE.MeshBasicMaterial({ color: "#eac2ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.visible = false;
  scene.add(m);
  return m;
});

const CONFETTI = 160;
const confetti = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.018, 6), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2, emissive: "#7a3fb8", emissiveIntensity: 0.6 }), CONFETTI);
const confettiColors = ["#f0abfc", "#c9a2f5", "#ffffff", "#ff9be6", "#a98bff"];
for (let i = 0; i < CONFETTI; i++) confetti.setColorAt(i, new THREE.Color(confettiColors[i % confettiColors.length]));
confetti.frustumCulled = false;
scene.add(confetti);
const confettiSeeds = Array.from({ length: CONFETTI }, () => ({ a: rand() * Math.PI * 2, e: rand(), sp: 3 + rand() * 4, spin: v3(rand() * 8, rand() * 8, rand() * 8), x: (rand() - 0.5) * 9, d: rand() * 0.6, w: rand() * 6.28 }));

if (timeline.fps !== FPS) throw new Error(`site/timeline.json was captured at ${timeline.fps} fps; the stage renders at ${FPS} fps`);
const siteFrames = timeline.frames;
const events = timeline.events;
const evFrame = (type, label) => (events.find((e) => e.type === type && (!label || e.label === label)) || { frame: 1e9 }).frame;
const downloadEvents = events.filter((e) => e.type === "download");
const downloadFrames = downloadEvents.map((e) => e.frame);
const downloadCards = downloadEvents.map((e) => {
  const i = fileSpecs.findIndex((f) => f.name === e.label);
  if (i < 0) throw new Error(`No file card matches the download "${e.label}"`);
  return i;
});
const clickFrames = events.filter((e) => e.type === "click" || e.type === "download").map((e) => e.frame);
const F = {
  about: evFrame("click", "about"),
  firstDownload: downloadFrames[0],
  openJson: evFrame("click", "open-json"),
  jump: evFrame("jump"),
  dosage: evFrame("section", "dosage"),
  interactions: evFrame("section", "interactions"),
  legality: evFrame("section", "legality"),
};

const WM_T = 2.0;
const WM_DUR = 0.95;
const WM_POP = WM_T + WM_DUR;
const T_INTRO_END = 3.4;
const T_SITE_START = T_INTRO_END + 0.65;
const T_SITE_END = T_SITE_START + siteFrames.length / FPS;
const T_STATS_END = T_SITE_END;
const T_TOTAL = T_STATS_END + 11.0;
const T_DIVE = T_TOTAL - 0.95;
const loopW = (f) => (2 * Math.PI * Math.max(1, Math.round((f * T_TOTAL) / (2 * Math.PI)))) / T_TOTAL;
const siteTime = (frame) => T_SITE_START + frame / FPS;
const catchTime = (frame) => siteTime(frame) + 0.04 + 0.86 * 0.92;

const PANEL_Z = -1.6;
const CAM_INTRO = v3(0, 0.0, 11.5);
const CAM_SITE = v3(0, 0, 9.8);

const ROBOT_INTRO = { p: v3(0, -0.95, 0), s: 0.74 };
const LOOP_PAD = 0.45;
const HIDE_Y = -3.9;
const ROBOT_SITE = { p: v3(2.02, -1.78, 1.5), s: 0.34 };
const ROBOT_OUTRO = { p: v3(0, 0.95, 0), s: 0.82 };
const LEGS = [
  [T_INTRO_END - 0.15, T_SITE_START + 0.35, ROBOT_SITE],
  [T_STATS_END - 0.3, T_STATS_END + 0.95, ROBOT_OUTRO],
  [T_DIVE - 0.3, T_TOTAL - LOOP_PAD, { p: ROBOT_INTRO.p.clone().add(v3(0, HIDE_Y, 0)), s: ROBOT_INTRO.s }, "in"],
];

function robotPose(t) {
  const p = ROBOT_INTRO.p.clone();
  p.y += HIDE_Y * (1 - springOut(clamp01((t - LOOP_PAD) / 1.15)));
  let s = ROBOT_INTRO.s;
  for (const [a, b, to, mode] of LEGS) {
    const dir = to.p.clone().sub(p);
    p.addScaledVector(dir.clone().normalize(), -0.14 * pulse(t, a - 0.32, 0.4));
    const k = clamp01((t - a) / (b - a));
    const e = k <= 0 ? 0 : mode === "in" ? k * k * k : springOut(easeInOut(Math.min(1, k * 1.08)) * 0.75 + k * 0.25);
    p.addScaledVector(dir, e);
    s = lerp(s, to.s, easeInOut(k));
  }
  return { p, s };
}

function cursorAt(t, lag = 0.12) {
  let x = 0, y = 0;
  for (let d = 0; d <= 6; d++) {
    const i = clamp(Math.floor((t - lag - T_SITE_START) * FPS) - d, 0, siteFrames.length - 1);
    x += siteFrames[i].cursor.x;
    y += siteFrames[i].cursor.y;
  }
  return { x: x / 7, y: y / 7 };
}

function panelPointToWorld(px, py) {
  return panel.mesh.localToWorld(v3(px / SITE_W - 0.5, 0.5 - (py + BAR_H) / (SITE_H + BAR_H), 0.01));
}

const blinkTimes = [];
for (let t = 2.6; t < 90; t += 2.3 + ((t * 7.13) % 1.4)) blinkTimes.push(t);
const blinkAmount = (t) => { let b = 0; for (const bt of blinkTimes) b = Math.max(b, pulse(t, bt, 0.2)); return b; };

const els = {
  tagline: document.getElementById("tagline"),
  wordmark: document.getElementById("wordmark"),
  wmText: document.getElementById("wm-text"),
  caret: document.querySelector("#wordmark .caret"),
  caption: document.getElementById("caption"),
  pill: document.querySelector("#caption .pill"),
  outro: document.getElementById("outro"),
  url: document.querySelector("#outro .url"),
  api: document.querySelector("#outro .url.api"),
  toasts: document.getElementById("toasts"),
};
const flareEls = Array.from({ length: 22 }, () => { const d = document.createElement("div"); d.className = "flare"; document.getElementById("flares").appendChild(d); return d; });
const toastEls = downloadEvents.map((e) => {
  const d = document.createElement("div");
  d.className = "toast";
  d.textContent = "+ " + e.label;
  els.toasts.appendChild(d);
  return d;
});

function setLayer(el, opacity, dy = 0, scale = 1) {
  el.style.opacity = String(opacity);
  el.style.transform = `translateY(${dy}px) scale(${scale})`;
  el.style.visibility = opacity <= 0.001 ? "hidden" : "visible";
}
const GLOW = (g, base = 0) => {
  const a = Math.min(1, base + g);
  return a <= 0.01 ? "" : `0 0 ${6 + 10 * a}px rgba(240,190,255,${0.75 * a}), 0 0 ${18 + 26 * a}px rgba(200,120,255,${0.55 * a})`;
};
function glowSweep(root, t, t0, stagger = 0.06, dur = 0.55, base = 0, sel = ".w") {
  root.querySelectorAll(sel).forEach((w, i) => {
    const g = pulse(t, t0 + i * stagger, dur);
    const b = typeof base === "function" ? base(w, i) : base;
    const shadow = GLOW(g, b);
    w.style.textShadow = shadow || "";
  });
}
function revealWords(root, t, t0, stagger = 0.07, dur = 0.42) {
  root.querySelectorAll(".w").forEach((w, i) => {
    const k = clamp01((t - t0 - i * stagger) / dur);
    w.style.opacity = String(smooth(0, 0.7, k));
    w.style.transform = `translateY(${(1 - easeOutBack(k)) * 26}px) scale(${0.9 + 0.1 * easeOutBack(k)})`;
    w.style.filter = k >= 1 ? "none" : `blur(${(1 - k) * 8}px)`;
  });
}

const CAPTIONS = [
  [0, [["Start at ", 0], ["dose.wiki", 1]]],
  [F.about + 4, [["Open the ", 0], ["About", 1], [" page", 0]]],
  [F.firstDownload - 24, [["Every dataset, ", 0], ["one click each", 1]]],
  [F.openJson, [["267 ", 1], ["substances, ", 0], ["+309 coming soon", 1]]],
  [F.jump, [["Search any substance: ", 0], ["LSD", 1]]],
  [F.dosage, [["413 ", 1], ["dose routes", 0]]],
  [F.interactions, [["2,022 ", 1], ["interaction warnings", 0]]],
  [F.legality, [["4,050 ", 1], ["legal statuses", 0]]],
  [evFrame("click", "tab:EffectIndex"), [["233 ", 1], ["subjective effects", 0]]],
  [evFrame("click", "tab:TripReports"), [["274 ", 1], ["trip reports, ", 0], ["430k+ words", 1]]],
  [evFrame("click", "tab:Glossary"), [["2,085 terms, ", 0], ["6 languages", 1]]],
  [evFrame("click", "tab:molecules.zip"), [["267 molecules, ", 0], ["as SVG", 1]]],
];
let captionKey = -1;
function updateCaption(t, frameIdx, on) {
  let idx = 0;
  for (let i = 0; i < CAPTIONS.length; i++) if (frameIdx >= CAPTIONS[i][0]) idx = i;
  if (idx !== captionKey) {
    captionKey = idx;
    els.pill.innerHTML = CAPTIONS[idx][1].map(([text, bold]) => text.split(/(?<= )/).map((w) => (bold ? `<b class="w">${w}</b>` : `<span class="w">${w}</span>`)).join("")).join("");
  }
  const t0 = idx === 0 ? T_SITE_START : siteTime(CAPTIONS[idx][0]);
  revealWords(els.pill, t, t0, 0.05, 0.34);
  els.pill.querySelectorAll("b.w").forEach((w, i) => {
    w.style.textShadow = GLOW(pulse(t, t0 + 0.25 + i * 0.06, 0.7) * 0.9, 0.35 + 0.1 * Math.sin(t * 3));
  });
  els.pill.style.borderColor = `rgba(214,160,255,${0.6 + 0.4 * pulse(t, t0, 0.5)})`;
  els.pill.style.boxShadow = `0 10px 40px rgba(0,0,0,0.6), 0 0 ${28 + 30 * pulse(t, t0, 0.6)}px rgba(190,120,255,${0.22 + 0.35 * pulse(t, t0, 0.6)})`;
  els.pill.style.setProperty("--sh", `${lerp(120, -20, clamp01((t - t0 - 0.2) / 0.7))}%`);
  setLayer(els.caption, on, 0, 1 + pulse(t, t0, 0.3) * 0.05);
}

function faceState(t, ctx) {
  const f = { open: 1, happy: 0, wow: 0, love: 0, gx: 0, gy: 0, smile: 0.5, grin: 0, blush: 0, sparkle: 0, squash: 0, bob: Math.sin(t * 2.1), scan: Math.floor(t * 20), time: t, boot: Math.min(clamp01((t - LOOP_PAD - 0.2) / 0.8), clamp01((T_TOTAL - LOOP_PAD - 0.15 - t) / 0.5)), flicker: false };
  f.flicker = f.boot > 0.55 && f.boot < 0.9 && hash(Math.floor(t * 30)) > 0.6;
  f.gx = Math.sin((t - 1.1) * 4.4) * 0.85 * smooth(1.1, 1.25, t) * (1 - smooth(1.7, 1.85, t));
  const wave = smooth(1.9, 2.1, t) * (1 - smooth(3.0, 3.3, t));
  f.happy = wave;
  f.blush = wave;
  f.smile = 0.5 + wave * 0.5;
  if (ctx.siteK > 0) {
    f.gx = lerp(f.gx, ctx.gaze.x, ctx.siteK);
    f.gy = lerp(f.gy, ctx.gaze.y, ctx.siteK);
  }
  if (ctx.reading > 0) {
    f.gy = lerp(f.gy, 0.3, ctx.reading);
    f.gx = lerp(f.gx, -0.7 + ((t * 0.8) % 1) * 1.4, ctx.reading * 0.6);
  }
  f.wow = ctx.catchWow;
  f.happy = Math.max(f.happy, ctx.catchHappy * (1 - f.wow), ctx.celebrate);
  f.grin = ctx.celebrate;
  f.love = ctx.love;
  f.blush = Math.max(f.blush, ctx.catchHappy * 0.8, ctx.celebrate);
  f.sparkle = Math.max(ctx.celebrate, ctx.catchHappy * 0.7);
  f.smile = Math.max(f.smile, ctx.catchHappy);
  f.open = 1 - blinkAmount(t) * (1 - f.wow);
  f.squash = ctx.squash;
  return f;
}

const tmp = new THREE.Vector3();
function project(p) {
  tmp.copy(p).project(camera);
  return { x: (tmp.x + 1) * 0.5 * SIZE, y: (1 - tmp.y) * 0.5 * SIZE };
}

function cardPath(frame, k) {
  const src = panelPointToWorld(siteFrames[frame].cursor.x, siteFrames[frame].cursor.y);
  src.z += 0.2;
  const dst = v3(0, -1.9, 0.5).applyMatrix4(rig.body.matrixWorld);
  const mid = src.clone().lerp(dst, 0.5).add(v3(-0.4, 0.2, 3.0));
  const e = easeInOut(clamp01(k));
  const a = src.clone().lerp(mid, e), b = mid.clone().lerp(dst, e);
  return a.lerp(b, e);
}

const m4 = new THREE.Matrix4();
const q4 = new THREE.Quaternion();
const e3 = new THREE.Euler();
const scl = v3(1, 1, 1);

async function renderAt(t) {
  const siteK = easeInOut(smooth(T_INTRO_END, T_SITE_START, t));
  const siteOut = easeInOut(smooth(T_SITE_END - 0.35, T_SITE_END + 0.7, t));
  const inSite = siteK * (1 - siteOut);
  const siteF = (t - T_SITE_START) * FPS;
  const siteFrameIdx = clamp(Math.floor(siteF), 0, siteFrames.length - 1);
  const entry = siteFrames[siteFrameIdx];

  const shockEvents = [{ t0: 0.55, size: 1.6 }];
  for (const [, b] of LEGS.slice(0, -1)) shockEvents.push({ t0: b - 0.25, size: 1.9 });
  for (const f of downloadFrames) shockEvents.push({ t0: catchTime(f), size: 1.4 });
  shockEvents.push({ t0: T_STATS_END + 0.9, size: 3.4 });
  let shake = 0;
  for (const e of shockEvents) shake = Math.max(shake, decay(t, e.t0, 7) * (e.size > 2 ? 1 : 0.5));

  const camPos = CAM_INTRO.clone().lerp(CAM_SITE, siteK).lerp(CAM_INTRO, siteOut);
  const sway = 1 - inSite;
  camPos.x += Math.sin(t * loopW(0.35)) * 0.18 * sway;
  camPos.y += Math.sin(t * loopW(0.27)) * 0.08 * sway;
  camPos.z -= smooth(0, 3.4, t) * 0.5 * (1 - siteK) + pulse(t, T_STATS_END - 0.2, 2.4) * 0.3;
  const shakeAmt = shake * 0.06 * (1 - inSite * 0.85);
  camPos.x += Math.sin(t * 61) * shakeAmt;
  camPos.y += Math.cos(t * 53) * shakeAmt;
  camera.position.copy(camPos);
  camera.lookAt(camPos.x * inSite, camPos.y * inSite, PANEL_Z * inSite);
  camera.rotateZ(Math.sin(t * loopW(0.21)) * 0.01 * sway);

  cavern.group.visible = inSite < 0.985;
  cavern.update(t);

  const panelIn = easeInOut(smooth(T_INTRO_END - 0.1, T_SITE_START, t));
  const fullSize = 2 * (camera.position.z - PANEL_Z) * FOV_TAN * 1.012;
  panel.group.visible = panelIn > 0.001 && siteOut < 0.999;
  panel.group.scale.setScalar(fullSize * lerp(0.4, 1, springOut(panelIn)) * lerp(1, 0.5, siteOut));
  panel.group.position.set(camera.position.x * inSite, lerp(-4.5, camera.position.y, panelIn) + siteOut * 3.2, PANEL_Z - siteOut * 2.5);
  panel.group.rotation.set(lerp(0.6, 0, panelIn) - siteOut * 0.35, lerp(-0.25, 0, panelIn), lerp(-0.1, 0, panelIn));
  panel.mesh.material.opacity = Math.min(smooth(T_INTRO_END - 0.1, T_INTRO_END + 0.25, t), 1 - siteOut);
  panel.halo.material.opacity = 0.6 * (Math.min(panelIn, 1 - panelIn) * 2 + pulse(t, T_SITE_END - 0.35, 1.0));
  panel.group.updateMatrixWorld(true);
  if (panel.group.visible) {
    const img = await siteFrame(entry.file);
    const bursts = [];
    for (const f of clickFrames) {
      const k = (siteF - f) / 14;
      if (k >= 0 && k < 1) bursts.push({ x: siteFrames[f].cursor.x, y: siteFrames[f].cursor.y, k, seed: f });
    }
    let loading = 0;
    for (const f of [F.about, F.openJson, ...events.filter((e) => /^tab:/.test(e.label)).map((e) => e.frame)]) if (siteF >= f && siteF < f + 10) loading = (siteF - f) / 10;
    let glintK = 0;
    if (t < T_SITE_START + 0.7) glintK = clamp01((t - T_SITE_START + 0.2) / 0.9);
    if (siteF >= F.openJson + 2 && siteF < F.openJson + 26) glintK = (siteF - F.openJson - 2) / 24;
    drawPanel(panel, img, t >= T_SITE_START - 0.25 ? entry : null, { radius: lerp(28, 0, panelIn) + siteOut * 28, bursts, loading, glint: glintK });
  }

  const pose = robotPose(t);
  const dt = 1 / 60;
  const vel = robotPose(t + dt).p.sub(robotPose(t - dt).p).divideScalar(2 * dt);
  const speed = vel.length();

  let catchWow = 0, catchHappy = 0, catchPulse = 0;
  for (const frame of downloadFrames) {
    const arrive = catchTime(frame);
    catchWow = Math.max(catchWow, pulse(t, arrive - 0.1, 0.5));
    catchHappy = Math.max(catchHappy, pulse(t, arrive + 0.15, 0.7));
    catchPulse = Math.max(catchPulse, decay(t, arrive, 6));
  }
  const celebrate = smooth(T_SITE_END + 0.5, T_SITE_END + 1.0, t);
  const love = smooth(T_STATS_END + 1.0, T_STATS_END + 1.3, t) * (1 - smooth(T_DIVE - 0.6, T_DIVE - 0.3, t));
  const reading = smooth(siteTime(F.jump) - 0.2, siteTime(F.jump) + 0.3, t) * (1 - siteOut);
  let landing = 0;
  for (const [, b] of LEGS) landing = Math.max(landing, t > b - 0.3 ? decay(t, b - 0.3, 5) : 0);
  const squash = Math.sin(clamp01((t - 0.75) / 0.6) * Math.PI * 2) * decay(t, 0.75, 4) + landing * Math.sin((t % 10) * 18) * 0.5;

  robot.position.copy(pose.p);
  const sScale = pose.s * (1 + catchPulse * 0.07);
  robot.scale.set(sScale * (1 + squash * 0.04), sScale * (1 - squash * 0.05), sScale * (1 + squash * 0.04));
  robot.rotation.z = clamp(-vel.x * 0.07, -0.3, 0.3) + Math.sin(t * 1.3) * 0.03;
  robot.rotation.x = clamp(vel.y * -0.05 + vel.z * 0.04, -0.25, 0.25);
  robot.rotation.y = Math.sin(t * 0.8) * 0.14 * (1 - inSite) + clamp(vel.x * 0.05, -0.35, 0.35) - inSite * 0.22;
  bob.position.y = Math.sin(t * 2.1) * 0.08;

  let clickNod = 0;
  for (const f of clickFrames) clickNod = Math.max(clickNod, pulse(t, siteTime(f) - 0.05, 0.3));

  robot.updateMatrixWorld(true);
  const lookWorld = camera.position.clone();
  let gaze = { x: 0, y: 0 };
  if (inSite > 0.001) {
    const c = cursorAt(t);
    const cw = panelPointToWorld(c.x, c.y);
    lookWorld.lerp(v3(cw.x, cw.y, camera.position.z * 0.25), inSite * 0.9);
    const headWorld = head.getWorldPosition(v3(0, 0, 0));
    gaze = { x: clamp((cw.x - headWorld.x) / 2.2, -1, 1), y: clamp(-(cw.y - headWorld.y) / 2.2, -1, 1) };
  }
  lookWorld.x += Math.sin((t - 1.1) * 4.4) * 5 * smooth(1.1, 1.25, t) * (1 - smooth(1.7, 1.85, t));
  const headLocal = bob.worldToLocal(lookWorld.clone()).sub(head.position).normalize();
  head.rotation.y = clamp(Math.atan2(headLocal.x, headLocal.z) * 0.55 + clamp(-vel.x * 0.03, -0.12, 0.12), -0.4, 0.4);
  head.rotation.x = clamp(-Math.asin(clamp(headLocal.y, -1, 1)) * 0.4 + clickNod * 0.12 + Math.sin(t * 2.1 - 0.6) * 0.03 - catchPulse * 0.1, -0.16, 0.16);
  head.rotation.z = clamp(Math.sin(t * 1.1) * 0.04 - vel.x * 0.015 + Math.sin(t * 9) * 0.05 * celebrate, -0.08, 0.08);
  head.position.y = HEAD_Y;

  const ARM_MIN = 0.16, ARM_MAX = 2.3;
  const drag = clamp(speed * 0.12, 0, 0.7);
  let thR = 0.3 + Math.sin(t * 1.6) * 0.08 + drag;
  let thL = 0.3 + Math.sin(t * 1.6 + 1.1) * 0.08 + drag;
  const wave = smooth(1.6, 1.85, t) * (1 - smooth(2.8, 3.15, t));
  thR = lerp(thR, 1.95 + Math.sin(t * 12) * 0.3, wave);
  thL = lerp(thL, 1.25, inSite * smooth(0, 0.3, Math.max(clickNod, catchHappy)));
  const cheer = smooth(T_STATS_END + 0.6, T_STATS_END + 1.0, t);
  thL = lerp(thL, 2.05 + Math.sin(t * 9) * 0.2, cheer);
  thR = lerp(thR, 2.05 + Math.sin(t * 9 + 1.3) * 0.2, cheer);
  rig.armR.rotation.z = clamp(thR, ARM_MIN, ARM_MAX);
  rig.armL.rotation.z = -clamp(thL, ARM_MIN, ARM_MAX);
  rig.armR.rotation.x = Math.sin(t * 1.7) * 0.12;
  rig.armL.rotation.x = Math.sin(t * 1.7 + 2) * 0.12;
  for (const [arm, th, ph] of [[rig.armR, thR, 0], [rig.armL, thL, 1.1]]) {
    const el = arm.userData.elbow;
    if (!el) continue;
    const raised = smooth(0.8, 1.9, th);
    el.rotation.z = arm.userData.side * (0.45 + Math.sin(t * 1.6 + ph) * 0.12 - raised * 0.2 + wave * (arm === rig.armR ? Math.sin(t * 12 + 0.8) * 0.35 : 0));
  }

  const ignite = smooth(LOOP_PAD, LOOP_PAD + 0.5, t) * (1 - smooth(T_TOTAL - LOOP_PAD - 0.45, T_TOTAL - LOOP_PAD, t));
  const flashBoost = catchPulse * 2.6 + cheer * 0.8 + clamp(speed * 0.15, 0, 0.8) + decay(t, 0.55, 4) * 3;
  rig.crystalMat.emissiveIntensity = (1.4 + Math.sin(t * 4) * 0.25 + flashBoost) * ignite;
  rig.crystalLight.intensity = (6 + flashBoost * 7) * ignite * (rig.body.userData.lightK ?? 1);
  rig.crystalPivot.rotation.y = t * 1.4;
  rig.bars.forEach((b, i) => { b.material.emissiveIntensity = (1.1 + Math.sin(t * 3 - i * 0.9) * 0.4 + catchPulse * 1.6) * smooth(0.5 + i * 0.12, 0.8 + i * 0.12, t); });
  const lift = ignite * (0.75 + clamp(speed * 0.2, 0, 0.9) + catchPulse * 0.7);
  const wavePhase = t * 0.85 + clamp(speed * 0.04, 0, 0.3) * t;
  rig.fieldRings.forEach((spin, i) => {
    const life = (wavePhase + i / rig.fieldRings.length) % 1;
    spin.position.y = -life * 1.05;
    spin.scale.setScalar(0.55 + life * 1.5 + catchPulse * 0.25);
    spin.rotation.y = t * 0.7 + i * 0.5 + life * 1.2;
    spin.children[0].material.opacity = Math.sin(Math.PI * Math.min(1, life * 1.4)) * (1 - life) * 1.1 * lift;
  });
  const hum = 0.5 + 0.5 * Math.sin(t * 7.3);
  rig.fieldDisc.material.opacity = (0.42 + hum * 0.12) * lift;
  rig.fieldDisc.rotation.z = -t * 0.9;
  rig.fieldDisc.scale.setScalar(1 + hum * 0.05 + catchPulse * 0.25);
  rig.fieldBeam.material.opacity = (0.16 + hum * 0.05) * lift;
  rig.fieldBeam.rotation.y = t * 0.5;
  rig.beamTex.offset.y = t * 0.55;
  for (const sp of rig.sparks) {
    const life = (t * sp.userData.speed * 0.6 + sp.userData.phase) % 1;
    const ang = sp.userData.phase * Math.PI * 2 + life * 3.4;
    const rad = 0.75 * (1 - life) + 0.06;
    sp.position.set(Math.cos(ang) * rad, -2.55 + rig.body.userData.sparkShift + life * 1.05, Math.sin(ang) * rad);
    sp.scale.setScalar(Math.max(0.001, Math.sin(Math.PI * life) * (0.8 + catchPulse) * ignite));
    sp.material.opacity = Math.sin(Math.PI * life) * 0.85;
  }
  cometTrail.forEach((m, i) => {
    const lag = (i + 1) * 0.028;
    const pp = robotPose(t - lag);
    const pv = robotPose(t - lag + dt).p.sub(robotPose(t - lag - dt).p).length() / (2 * dt);
    const a = clamp01((pv - 1.2) / 4) * (1 - i / cometTrail.length) * (t > 1.4 ? 1 : 0);
    m.visible = a > 0.01;
    m.position.copy(pp.p).add(v3(Math.sin(i * 1.7 + t * 9) * 0.04, -1.55 * pp.s, 0));
    m.scale.setScalar((0.3 - i * 0.008) * pp.s * 1.8);
    m.material.opacity = a * 0.55;
  });

  face.draw(faceState(t, { siteK: inSite, gaze, reading, catchWow, catchHappy, celebrate, love, squash: Math.max(squash, catchPulse) }));

  const g1 = clamp01((t - 1.9) / 0.7), g2 = clamp01((t - T_STATS_END - 1.4) / 0.7);
  glint.position.set(t < 2.9 ? lerp(-3, 3, g1) : lerp(-3, 3, g2), robot.position.y + 1.0 * robot.scale.y, robot.position.z + 1.6);
  glint.intensity = 9 * (pulse(t, 1.9, 0.7) + pulse(t, T_STATS_END + 1.4, 0.7));

  robot.updateMatrixWorld(true);
  downloadFrames.forEach((frame, i) => {
    const card = cards[downloadCards[i]];
    const trail = cardTrails[downloadCards[i]];
    if (t >= T_STATS_END - 0.3) { trail.forEach((s) => (s.visible = false)); return; }
    const k = (t - siteTime(frame) - 0.04) / 0.86;
    if (k < 0 || k > 1) { card.visible = false; trail.forEach((s) => (s.visible = false)); return; }
    card.position.copy(cardPath(frame, k));
    card.scale.setScalar(Math.max(0.001, easeOutBack(clamp01(k * 3)) * (1 - smooth(0.55, 0.92, k)) * 0.55));
    card.rotation.set(Math.sin(k * 6) * 0.2, -0.3 + k * 1.0, Math.sin(k * 4) * 0.15);
    card.visible = true;
    trail.forEach((s, j) => {
      const kk = k - (j + 1) * 0.022;
      s.visible = kk > 0;
      if (kk > 0) {
        s.position.copy(cardPath(frame, kk)).add(v3(Math.sin(j * 2.3 + t * 7) * 0.05, Math.cos(j * 1.9 + t * 6) * 0.05, 0));
        s.material.opacity = (1 - j / trail.length) * 0.9 * (1 - smooth(0.6, 0.95, k));
        s.scale.setScalar(0.22 * (1 - j / trail.length) + 0.05);
      }
    });
  });
  const orbitK = smooth(T_STATS_END + 0.3, T_STATS_END + 1.3, t);
  if (t >= T_STATS_END - 0.3) {
    const center = head.getWorldPosition(v3(0, 0, 0)).add(v3(0, -0.55, 0));
    cards.forEach((card, i) => {
      const a = (i / cards.length) * Math.PI * 2 + (t - T_STATS_END) * 0.5 + 0.4;
      const r = 0.85 + 0.15 * easeOutBack(orbitK);
      card.position.set(center.x + Math.cos(a) * 2.95 * r, center.y - Math.sin(a) * 0.75 * r + Math.sin(t * 2 + i) * 0.06, center.z + Math.sin(a) * 2.0 * r);
      const home = smooth(T_DIVE - 0.75 + i * 0.05, T_DIVE - 0.2 + i * 0.05, t);
      card.position.lerp(v3(0, -2.1, 0.7).applyMatrix4(rig.body.matrixWorld), easeInOut(home));
      card.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((orbitK - i * 0.06) / 0.7)) * 1.15 * Math.pow(1 - home, 2)));
      card.rotation.set(0, -Math.cos(a) * 0.35, Math.sin(t * 0.9 + i) * 0.06);
      card.visible = orbitK > 0.001;
    });
  }

  let ringIdx = 0;
  shockRings.forEach((r) => (r.visible = false));
  for (const e of shockEvents) {
    const k = (t - e.t0) / 0.75;
    if (k < 0 || k > 1 || ringIdx >= shockRings.length) continue;
    const r = shockRings[ringIdx++];
    r.position.copy(rig.crystalPivot.localToWorld(v3(0, -1.1, 0)));
    r.quaternion.copy(camera.quaternion);
    r.scale.setScalar(Math.max(0.001, easeOut(k) * e.size * robot.scale.x * 1.6));
    r.material.opacity = (1 - k) * (1 - k) * 0.7;
    r.visible = true;
  }

  const confettiStarts = [T_STATS_END + 0.6, T_STATS_END + 0.9];
  let anyConfetti = false;
  for (let i = 0; i < CONFETTI; i++) {
    const sd = confettiSeeds[i];
    const which = i % 2;
    const tau = t - confettiStarts[which] - sd.d * 0.3;
    if (tau < 0 || tau > 3.2) { m4.makeScale(0, 0, 0); confetti.setMatrixAt(i, m4); continue; }
    let p;
    if (which === 0) {
      p = v3(sd.x + Math.sin(tau * 2 + sd.w) * 0.35, 4.4 - tau * (0.9 + sd.e * 0.8), -0.5 - sd.e * 2.5);
    } else {
      const dir = v3(Math.cos(sd.a), Math.sin(sd.a) * 0.8 + 0.6, (sd.e - 0.5) * 0.8).normalize();
      p = robot.position.clone().addScaledVector(dir, 1.7 + sd.sp * (1 - Math.exp(-2.2 * tau)) / 2.2);
      p.y -= 0.6 * tau * tau;
    }
    anyConfetti = true;
    e3.set(sd.spin.x * tau, sd.spin.y * tau, sd.spin.z * tau);
    q4.setFromEuler(e3);
    scl.setScalar(1 - smooth(2.4, 3.2, tau));
    m4.compose(p, q4, scl);
    confetti.setMatrixAt(i, m4);
  }
  confetti.visible = anyConfetti;
  confetti.instanceMatrix.needsUpdate = true;

  const orbitOut = smooth(T_INTRO_END - 0.4, T_INTRO_END + 0.45, t);
  orbit.visible = orbitOut < 1;
  orbit.position.set(robot.position.x, ROBOT_INTRO.p.y + 0.62, -1.4);
  orbit.scale.setScalar(0.72 * (1 + orbitOut * 1.4));
  orbit.rotation.z = -orbitOut * 0.6;
  ring.material.opacity = 0.8 * (1 - orbitOut) * smooth(0.9, 1.4, t);
  const slotOrder = [0, 1, 2, 4, 5, 6];
  const ghostOrder = [3, 7];
  const spin = t * 0.22;
  flags.forEach((m, i) => {
    const a = Math.PI / 2 - (slotOrder[i] / 8) * Math.PI * 2 - spin;
    m.position.set(Math.cos(a) * ORBIT_R, Math.sin(a) * ORBIT_R, Math.sin(t * 1.5 + i) * 0.1);
    m.rotation.set(t * 0.55 + i * 1.7, t * 0.9 + i, Math.sin(t * 0.7 + i) * 0.4);
    m.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((t - 1.0 - i * 0.1) / 0.5)) * (1 - orbitOut)));
  });
  ghostSlots.forEach((l, i) => {
    const a = Math.PI / 2 - (ghostOrder[i] / 8) * Math.PI * 2 - spin;
    l.position.set(Math.cos(a) * ORBIT_R, Math.sin(a) * ORBIT_R, 0);
    l.material.opacity = 0.8 * (1 - orbitOut) * smooth(1.6, 2.0, t);
    l.rotation.z = t * 0.8;
  });

  const introOut = 1 - smooth(T_INTRO_END - 0.1, T_INTRO_END + 0.35, t);
  setLayer(els.tagline, introOut * smooth(0.75, 0.8, t), (1 - introOut) * -20);
  revealWords(els.tagline, t, 0.8, 0.07, 0.45);
  glowSweep(els.tagline, t, 1.1, 0.07, 0.6, (w) => (w.tagName === "EM" ? 0.45 : 0));
  els.tagline.querySelector(".t1").style.filter = `drop-shadow(0 0 ${4 + 18 * (pulse(t, 0.8, 0.9) + 0.25 * pulse(t, WM_POP, 0.6))}px rgba(220,150,255,0.65))`;
  const wmChars = "Please download & reuse our data!";
  const typeK = clamp01((t - WM_T) / WM_DUR);
  els.wmText.textContent = wmChars.slice(0, Math.floor(typeK * wmChars.length));
  els.caret.style.opacity = String(typeK < 1 || Math.floor(t * 3) % 2 ? 1 : 0);
  setLayer(els.wordmark, smooth(WM_T - 0.15, WM_T, t) * introOut, 0, 1 + pulse(t, WM_POP, 0.35) * 0.06);
  els.wordmark.style.textShadow = GLOW(pulse(t, WM_POP, 0.8) + 0.25 * (typeK > 0 && typeK < 1 ? 1 : 0), 0.3);
  flareEls.forEach((f, i) => {
    const life = (t - WM_POP - i * 0.015) / 0.7;
    if (life < 0 || life > 1) { f.style.visibility = "hidden"; return; }
    const a = (i / flareEls.length) * Math.PI * 2 + hash(i) * 0.6;
    const r = 30 + easeOut(life) * (140 + hash(i + 9) * 260);
    f.style.visibility = "visible";
    f.style.left = `${540 + Math.cos(a) * r * 1.6}px`;
    f.style.top = `${990 + Math.sin(a) * r * 0.35}px`;
    f.style.opacity = String((1 - life) * introOut);
    f.style.transform = `scale(${(1 - life) * (1 + hash(i + 3) * 1.5)})`;
  });

  updateCaption(t, siteFrameIdx, smooth(T_SITE_START - 0.05, T_SITE_START + 0.3, t) * (1 - smooth(T_SITE_END - 0.5, T_SITE_END - 0.15, t)));

  downloadFrames.forEach((frame, i) => {
    const el = toastEls[i];
    const k = (t - catchTime(frame)) / 0.85;
    if (k < 0 || k > 1) { el.style.visibility = "hidden"; return; }
    const hp = project(head.getWorldPosition(v3(0, 0, 0)));
    const w = el.offsetWidth || 260;
    el.style.visibility = "visible";
    el.style.opacity = String(smooth(0, 0.12, k) * (1 - smooth(0.7, 1, k)));
    el.style.transform = `translate(${Math.min(SIZE - w - 20, hp.x - w / 2)}px, ${hp.y - 110 - easeOut(k) * 110}px) scale(${0.7 + 0.3 * easeOutBack(clamp01(k * 4))})`;
  });

  const outroOut = smooth(T_DIVE - 0.55, T_DIVE - 0.1, t);
  setLayer(els.outro, smooth(T_STATS_END + 0.9, T_STATS_END + 1.3, t) * (1 - outroOut), outroOut * 24, 1 - outroOut * 0.05);
  revealWords(els.outro.querySelector("h1"), t, T_STATS_END + 0.95, 0.08, 0.45);
  glowSweep(els.outro.querySelector("h1"), t, T_STATS_END + 1.3, 0.08, 0.7, (w) => (w.tagName === "EM" ? 0.5 + 0.15 * Math.sin(t * 3) : 0));
  revealWords(els.outro.querySelector("p"), t, T_STATS_END + 1.6, 0.1, 0.45);
  glowSweep(els.outro.querySelector("p"), t, T_STATS_END + 2.1, 0.1, 0.7, (w) => (w.tagName === "B" ? 0.3 : 0));
  els.outro.querySelector("p").style.opacity = String(smooth(T_STATS_END + 1.6, T_STATS_END + 2.0, t));
  const urlK = clamp01((t - T_STATS_END - 2.0) / 0.5);
  els.url.style.opacity = String(smooth(0, 0.3, urlK));
  els.url.style.transform = `scale(${(0.6 + 0.4 * easeOutBack(urlK)) * (1 + Math.max(0, Math.sin((t - T_STATS_END) * 4)) * 0.03 * urlK)})`;
  els.url.style.setProperty("--glow", `${40 + Math.sin(t * 4) * 16}px`);
  els.url.style.setProperty("--sh", `${lerp(120, -20, (((t - T_STATS_END - 2.4) % 1.8) + 1.8) % 1.8 / 0.9)}%`);
  const apiK = clamp01((t - T_STATS_END - 2.25) / 0.5);
  els.api.style.opacity = String(smooth(0, 0.3, apiK));
  els.api.style.transform = `scale(${0.6 + 0.4 * easeOutBack(apiK)})`;
  els.api.style.setProperty("--glow", "0px");
  els.api.style.setProperty("--sh", `${lerp(120, -20, (((t - T_STATS_END - 2.85) % 1.8) + 1.8) % 1.8 / 0.9)}%`);

  const transitionCA = pulse(t, T_INTRO_END - 0.1, 1.0) + pulse(t, T_SITE_END - 0.3, 1.0);
  grade.uniforms.uTime.value = t;
  grade.uniforms.uCA.value = 0.0012 + transitionCA * 0.006 + catchPulse * 0.004 + shake * 0.004;
  grade.uniforms.uVig.value = lerp(0.85, 0.22, inSite);
  grade.uniforms.uGrain.value = lerp(0.022, 0.012, inSite);
  grade.uniforms.uFlash.value = decay(t, 0.55, 9) * 0.18 + decay(t, T_STATS_END + 0.9, 7) * 0.22;
  grade.uniforms.uFade.value = 0;
  bloom.strength = 0.5 + catchPulse * 0.25 + decay(t, 0.55, 3) * 0.6 + cheer * 0.15;

  composer.render();
}

scene.traverse((o) => { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(ps1Snap); });
function buildCues() {
  const c = [];
  const at = (t, id, gain = 1, rate = 1, max = 0.35) => c.push({ t: Math.max(0, t), id, gain, rate, max });
  const pick = (base, n, i) => `${base}-${(i % n) + 1}`;
  at(LOOP_PAD - 0.05, "sfx/pack-rise", 0.55, 0.8);
  at(LOOP_PAD + 0.2, "fc/neon-tv-1", 0.45);
  at(LOOP_PAD + 0.5, "sfx/pack-woom", 0.9, 1, 0.5);
  at(LOOP_PAD + 0.5, "fc/celestial-star-1", 0.6);
  at(LOOP_PAD + 0.5, "fc/thud-1", 0.5, 0.7);
  at(LOOP_PAD + 0.73, "fc/neon-blip-1", 0.35, 1.2);
  at(0.92, "fc/ui-swoosh-1", 0.45);
  for (let i = 0; i < 10; i++) at(1.0 + i * 0.07, pick("fc/ui-tick", 4, i), 0.12, 1 + i * 0.03);
  at(1.6, "fc/celestial-beads-1", 0.4);
  at(1.6, "fc/npc-chirp-1", 0.55, 1.15);
  at(1.9, "fc/lib-shimmer-1", 0.4);
  const wm = "Please download & reuse our data!";
  for (let i = 0; i < wm.length; i++) if (wm[i] !== " ") at(WM_T + (i / wm.length) * WM_DUR, pick("fc/printing-type", 3, i), 0.28, 0.95 + (i % 3) * 0.05, 0.1);
  at(WM_POP, "sfx/pack-sparkle", 0.6);
  for (const [a, b] of LEGS.slice(0, -1)) {
    at(a - 0.05, pick("fc/wheel-swoosh", 2, Math.round(a)), 0.45);
    at(b - 0.25, "fc/npc-boing-1", 0.28, 1.25);
  }
  at(T_INTRO_END - 0.05, "sfx/pack-window-open", 0.55);
  events.forEach((e, n) => {
    const et = siteTime(e.frame);
    if (e.type === "click" || e.type === "download") at(et, pick("fc/ui-click", 6, n), 0.5);
    if (e.type === "click" && (e.label === "about" || e.label === "open-json")) at(et + 0.03, "sfx/pack-woop", 0.4, 1.1);
    if (e.type === "click" && /^tab:/.test(e.label)) at(et + 0.02, pick("fc/ui-tab", 4, n), 0.45);
    if (e.type === "scroll") at(et, e.label === "grid" ? "fc/ui-on-2" : pick("fc/ui-scroll", 4, n), e.label === "grid" ? 0.4 : 0.3);
    if (e.type === "type") at(et, pick("fc/neon-click", 4, n), 0.45);
    if (e.type === "hover") at(et + 0.4, "fc/ui-tick-2", 0.35);
    if (e.type === "jump") at(et, "sfx/pack-positive", 0.5);
    if (e.type === "section") at(et, pick("fc/ui-page", 3, n), 0.45);
  });
  downloadFrames.forEach((f, i) => {
    at(catchTime(f), `fc/ui-merit-${Math.min(5, i + 1)}`, 0.6);
    at(catchTime(f) + 0.02, "fc/thud-2", 0.22, 1.3);
    at(siteTime(f + 12), "sfx/pack-blip", 0.22, 1 + i * 0.06);
  });
  at(siteTime(F.openJson) + 0.05, "fc/celestial-rise-1", 0.4);
  at(T_SITE_END - 0.35, "fc/ui-swoosh-2", 0.5);
  at(T_STATS_END + 0.9, "sfx/pack-woom", 0.9, 1, 0.5);
  at(T_STATS_END + 0.9, "fc/thud-1", 0.6, 0.6);
  at(T_STATS_END + 0.95, "sfx/pack-sparkle", 0.55);
  for (let i = 0; i < cards.length; i++) at(T_STATS_END + 0.4 + i * 0.09, "sfx/pack-blip", 0.3, 1 + i * 0.1);
  for (let i = 0; i < 6; i++) at(T_STATS_END + 0.95 + i * 0.08, pick("fc/ui-tick", 4, i), 0.1, 1 + i * 0.04);
  at(T_STATS_END + 2.0, "fc/ui-bell-1", 0.5);
  at(T_STATS_END + 2.25, "sfx/pack-blip", 0.3, 1.3);
  for (let i = 0; i < cards.length; i++) at(T_DIVE - 0.3 + i * 0.05, "sfx/pack-blip", 0.2, 1.5 - i * 0.08);
  at(T_DIVE - 0.4, "fc/ui-win-close-1", 0.45);
  at(T_DIVE - 0.05, "fc/wheel-swoosh-1", 0.5, 0.85);
  at(T_TOTAL - LOOP_PAD - 0.75, "sfx/pack-sub-descend", 0.55, 1, 0.5);
  at(T_TOTAL - LOOP_PAD - 0.4, "fc/neon-tv-2", 0.35, 0.8);
  return c.sort((a, b) => a.t - b.t);
}

window.__stage = { renderAt, duration: T_TOTAL, fps: FPS, cues: buildCues(), segments: { siteStart: T_SITE_START, siteEnd: T_SITE_END, introEnd: T_INTRO_END }, marks: { T_INTRO_END, T_SITE_START, T_SITE_END, T_STATS_END, T_TOTAL } };
window.__debug = { head, rig, bob, robot, cards, THREE };
window.__ready = true;

if (params.has("t")) {
  await renderAt(Number(params.get("t")));
} else if (params.has("preview")) {
  const t0 = performance.now();
  const loop = async () => { await renderAt(((performance.now() - t0) / 1000) % T_TOTAL); requestAnimationFrame(loop); };
  loop();
}
