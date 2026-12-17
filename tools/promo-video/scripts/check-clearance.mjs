import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
  res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
await page.goto(`http://127.0.0.1:${server.address().port}/stage/index.html?pr=0.25`);
await page.waitForFunction(() => window.__ready === true);
const result = await page.evaluate(async () => {
  const { head, rig, bob, robot, cards, THREE } = window.__debug;
  const { renderAt, duration, fps } = window.__stage;
  const headMesh = head.children[0];
  const hp = headMesh.geometry.attributes.position;
  const step = 7;
  const v = new THREE.Vector3();
  const worst = { armHead: Infinity, armHeadT: 0, armBody: Infinity, armBodyT: 0, cardRobot: Infinity, cardRobotT: 0 };
  const ring = rig.body.children[0];
  const rp = ring.geometry.attributes.position;
  const handOf = (arm) => arm.userData.elbow.children[arm.userData.elbow.children.length - 1];
  const handR = 0.17;
  for (let f = 0; f < Math.round(duration * fps); f += 2) {
    const t = f / fps;
    await renderAt(t);
    robot.updateMatrixWorld(true);
    const headPts = [], ringPts = [];
    for (let i = 0; i < hp.count; i += step) headPts.push(headMesh.localToWorld(v.fromBufferAttribute(hp, i).clone()));
    for (let i = 0; i < rp.count; i += step) ringPts.push(ring.localToWorld(v.fromBufferAttribute(rp, i).clone()));
    const rs = robot.scale.x;
    for (const arm of [rig.armL, rig.armR]) {
      const hand = handOf(arm).getWorldPosition(new THREE.Vector3());
      const elbow = arm.userData.elbow.getWorldPosition(new THREE.Vector3());
      for (const [pw, r] of [[hand, handR], [elbow, 0.1]]) {
        let dh = Infinity, db = Infinity;
        for (const q of headPts) dh = Math.min(dh, q.distanceTo(pw));
        for (const q of ringPts) db = Math.min(db, q.distanceTo(pw));
        dh = dh / rs - r; db = db / rs - r;
        if (dh < worst.armHead) { worst.armHead = dh; worst.armHeadT = t; }
        if (pw === hand && db < worst.armBody) { worst.armBody = db; worst.armBodyT = t; }
      }
    }
    for (const c of cards) {
      if (!c.visible || c.scale.x < 0.2) continue;
      const cp = c.position.clone();
      const hw = head.getWorldPosition(new THREE.Vector3());
      const rs = robot.scale.x;
      const d = Math.min(cp.distanceTo(hw) - 1.15 * rs, cp.distanceTo(rig.body.getWorldPosition(new THREE.Vector3())) - 0.75 * rs) - 0.55 * c.scale.x;
      if (d < worst.cardRobot) { worst.cardRobot = d; worst.cardRobotT = t; }
    }
  }
  return worst;
});
console.log(JSON.stringify(result, null, 1));
await browser.close();
server.close();
