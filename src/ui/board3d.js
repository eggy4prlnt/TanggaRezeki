// board3d.js — papan 3D isometrik (Three.js): petak, ular, tangga, bidak, jebakan, properti, kamera.
// Papan cols × rows berpusat di titik asal, 1 unit per petak. init() sekali; buildBoard(board) boleh dipanggil ulang.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { buildWorld, camAzimuth } from './decor.js';
import { phaseOf, tileCoord } from '../core/boards.js';
import { mergeStatic } from './merge3d.js';
import { makeFrameGate } from './framegate.js';

const INK = 0x1d2340;
const CAM_DIST_100 = new THREE.Vector3(12.5, 15, 12.5).length();   // jarak kamera preview (batas terdekat)
// arah kamera: ketinggian sama dengan preview; papan lebar dilihat lebih dari depan (lihat camAzimuth)
function camDir(b){
  const a = camAzimuth(b), h = Math.hypot(12.5, 12.5);
  return new THREE.Vector3(Math.sin(a) * h, 15, Math.cos(a) * h).normalize();
}
const TOP = 0.26;                       // tinggi permukaan papan

let renderer, scene, camera, controls;
let board = null;                       // data papan aktif (getBoard)
let boardGroup = null;                  // semua objek yang bergantung pada papan
let ghost = null;                       // hiasan asli yang sudah digabung (merge3d): di luar scene, hanya untuk raycast
let camHome = new THREE.Vector3(12.5, 15, 12.5);
const pawns = [];                       // { group, gen }
const trapMeshes = {};                  // tile -> mesh
const ownerMeshes = {};                 // tile -> bangunan kecil pemilik
let snakeCurves = [];                   // indeks ular -> CatmullRomCurve3 (kepala → ekor)
let follow = true, locked = false, followTarget = null, userMoving = false;
const labelEls = [];
let onFrame = () => {};
let worldUpdate = () => {};
let shakeAmt = 0, sun = null, world = null, SPEED = 1, shakeOn = true, fxOn = true;
// render saat perlu (grafis Rendah): semua perubahan memanggil poke(); level lain tetap render tiap frame
const gate = makeFrameGate();
let frozen = false;                     // grafis Rendah: hiasan bergerak (awan, bendera, lidah ular…) dibekukan
const poke = (holdMs = 0) => { if (probe) probe.pokes.push((new Error().stack.split('\n')[2] || '').trim()); gate.invalidate(performance.now(), holdMs); };

// ── koordinat petak ──
export function tileXZ(n){
  const { col, row } = tileCoord(board, n);
  return new THREE.Vector3(col - (board.cols - 1) / 2, TOP, -(row - (board.rows - 1) / 2));
}
// petak dari titik (x, z) di permukaan papan; null kalau di luar
function tileAt(x, z){
  const c = Math.floor(x + board.cols / 2), r = Math.floor(board.rows / 2 - z);
  if (c < 0 || c >= board.cols || r < 0 || r >= board.rows) return null;
  return r * board.cols + (r % 2 ? board.cols - 1 - c : c) + 1;
}

function toon(color){ return new THREE.MeshLambertMaterial({ color }); }
function outline(mesh, s = 1.08){
  const o = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
  Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); mesh.add(o); return mesh;
}

// ── tekstur papan (satu kanvas untuk semua petak) ──
// Kanvas meliputi (cols + 2·M) × (rows + 2·M) unit; petak tepat 1 unit supaya sejajar dengan tileXZ.
const TEX_M = 0.1;                      // tepi krem di sekeliling petak (unit)
function boardTexture(opts){
  const { cols, rows, size } = board, T = 200, M = TEX_M * T;
  const cv = document.createElement('canvas');
  cv.width = Math.round((cols + 2 * TEX_M) * T); cv.height = Math.round((rows + 2 * TEX_M) * T);
  const g = cv.getContext('2d');
  const label = n => board.jurus.includes(n) ? 'JURUS' : board.nasib.includes(n) ? 'NASIB'
    : opts.props && board.properties.some(p => p.tile === n) ? 'PROPERTI' : opts.kpr && board.kpr.includes(n) ? 'KPR'
    : opts.kasino && board.kasino?.includes(n) ? 'KASINO' : '';
  // angka petak lebih besar di papan lebar (kamera lebih jauh); 3 digit 56 px masih muat di petak 184 px
  const numPx = cols >= 20 ? 56 : cols >= 15 ? 50 : 44;
  const draw = () => {
  g.textAlign = 'left';
  g.fillStyle = '#f1e2bf'; g.fillRect(0, 0, cv.width, cv.height);
  for (let n = 1; n <= size; n++){
    const { col: c, row: r } = tileCoord(board, n);
    const x = M + c * T + 8, y = M + (rows - 1 - r) * T + 8, w = T - 16;
    g.fillStyle = '#1d2340';
    round(g, x, y + 7, w, w, 22); g.fill();               // bayangan bawah
    g.fillStyle = phaseOf(board, n).color;
    round(g, x, y, w, w, 22); g.fill();
    g.lineWidth = 7; g.strokeStyle = '#1d2340'; g.stroke();
    g.fillStyle = '#1d2340'; g.font = `900 ${numPx}px Nunito, sans-serif`; g.textBaseline = 'top';
    g.fillText(String(n), x + 14, y + 10);
    const icon = board.icons[n] ?? (opts.kasino && board.kasino?.includes(n) ? '🎰' : null);   // Ruling R48
    if (icon){ g.font = '78px "Segoe UI Emoji","Apple Color Emoji",sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillText(icon, x + w / 2 + 14, y + w / 2 + 16); g.textAlign = 'left'; }
    const lb = label(n);
    if (lb){
      g.font = '900 24px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
      g.fillText(lb, x + w / 2, y + w - 8); g.textAlign = 'left';
    }
  }
  };
  draw();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // gambar ulang setelah font Nunito selesai dimuat (kalau belum, angka petak sempat memakai font cadangan)
  document.fonts && document.fonts.load('900 44px Nunito').then(() => { draw(); tex.needsUpdate = true; }).catch(() => {});
  return tex;
}
function round(g, x, y, w, h, r){ g.beginPath(); g.roundRect(x, y, w, h, r); }

// ── ular ──
// Tabung yang mengecil ke ekor dan agak pipih (ular rebahan di papan), dengan belang dari warna vertex.
function taperedTube(curve, radius, segs, stripe){
  const geo = new THREE.TubeGeometry(curve, segs, 1, 12, false);
  const pos = geo.attributes.position, R = 13, c = new THREE.Vector3(), v = new THREE.Vector3();
  const cols = stripe ? new Float32Array(pos.count * 3) : null;
  const base = stripe && new THREE.Color(stripe[0]), band = stripe && new THREE.Color(stripe[1]);
  for (let i = 0; i <= segs; i++){
    const t = i / segs;
    curve.getPointAt(t, c);
    const taper = radius * (t < 0.06 ? 0.85 + t * 2.5 : 1 - Math.pow(t, 1.6) * 0.82);   // leher sedikit lebih kecil, ekor runcing
    for (let j = 0; j < R; j++){
      const k = i * R + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(taper);
      v.y *= 0.62;                                         // pipih
      v.add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
      if (cols){ const col = (Math.floor(t * 14) % 2) ? band : base; cols.set([col.r, col.g, col.b], k * 3); }
    }
  }
  if (cols) geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildSnake(s, color, idx){
  const a = tileXZ(s.from), b = tileXZ(s.to);
  const dir = b.clone().sub(a), len = dir.length();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  const pts = [], N = 12, amp = Math.min(0.32, 0.12 + len * 0.05);
  for (let i = 0; i <= N; i++){
    const t = i / N, p = a.clone().lerp(b, 0.04 + t * 0.9);    // kepala sedikit masuk petak, ekor berhenti sebelum tengah petak tujuan
    p.addScaledVector(side, Math.sin(t * Math.PI * 3) * amp * (0.4 + 0.6 * Math.sin(t * Math.PI)));
    p.y = TOP + 0.09;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  curve.curveType = 'centripetal';
  snakeCurves[idx] = curve;

  const col = new THREE.Color(color), dark = col.clone().multiplyScalar(0.72);
  const segs = 90;
  const body = new THREE.Mesh(taperedTube(curve, 0.18, segs, [col, dark]), new THREE.MeshLambertMaterial({ vertexColors: true }));
  const ol = new THREE.Mesh(taperedTube(curve, 0.225, segs), new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));

  // kepala: oval pipih menghadap keluar dari badan
  const head = new THREE.Group();
  const skull = outline(new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 14), toon(color)), 1.16);
  skull.scale.set(1, 0.62, 1.3);
  head.add(skull);
  const eyeG = new THREE.SphereGeometry(0.075, 12, 10), pupG = new THREE.SphereGeometry(0.042, 10, 8);
  [-1, 1].forEach(m => {
    const e = outline(new THREE.Mesh(eyeG, new THREE.MeshBasicMaterial({ color: 0xffffff })), 1.25);
    e.position.set(m * 0.1, 0.12, 0.1);
    const p = new THREE.Mesh(pupG, new THREE.MeshBasicMaterial({ color: INK }));
    p.position.set(0, 0.02, 0.045); e.add(p);
    head.add(e);
  });
  const tongue = new THREE.Group();
  const tMat = new THREE.MeshBasicMaterial({ color: 0xe0233f });
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.16), tMat); stem.position.z = 0.08;
  tongue.add(stem);
  [-1, 1].forEach(m => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, 0.08), tMat);
    f.position.set(m * 0.025, 0, 0.18); f.rotation.y = m * 0.5; tongue.add(f); });
  tongue.position.set(0, -0.02, 0.26);
  tongue.userData.anim = true;
  head.add(tongue);
  head.userData.tongue = tongue;

  const fwd = pts[0].clone().sub(pts[1]).setY(0).normalize();
  head.position.copy(pts[0]).addScaledVector(fwd, 0.08);
  head.position.y = TOP + 0.13;
  head.lookAt(head.position.clone().add(fwd));
  snakeHeads.push(head);

  const grp = new THREE.Group(); grp.add(ol, body, head);
  grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  grp.userData.tile = s.from;
  boardGroup.add(grp);
}
let snakeHeads = [];

// ── tangga ──
function buildLadder(l){
  const a = tileXZ(l.from), b = tileXZ(l.to);
  a.y = b.y = TOP + 0.12;
  const dir = b.clone().sub(a), len = dir.length();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.2);
  const grp = new THREE.Group();
  const wood = toon(0xc0864a), dark = toon(0x9a6532);
  const rail = (o) => {
    const m = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len + 0.25, 8), wood), [1.4, 1.01, 1.4]);
    m.position.copy(a.clone().add(b).multiplyScalar(0.5)).add(o);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    grp.add(m);
  };
  rail(side); rail(side.clone().negate());
  const steps = Math.floor(len / 0.34);
  for (let i = 1; i < steps; i++){
    const p = a.clone().lerp(b, i / steps);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.4, 6), dark);
    r.position.copy(p);
    r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), side.clone().normalize());
    grp.add(r);
  }
  grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  grp.userData.tile = l.from;
  boardGroup.add(grp);
}

// ── bidak ──
function buildPawn(color){
  const g = new THREE.Group();
  const mat = toon(color);
  const base = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.1, 18), mat), [1.12, 1.3, 1.12]);
  base.position.y = 0.05;
  const body = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.15, 0.34, 18), mat), 1.12);
  body.position.y = 0.26;
  const head = outline(new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), mat), 1.12);
  head.position.y = 0.5;
  g.add(base, body, head);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  return g;
}

// tanda generasi: mahkota kecil + "G2" melayang di atas kepala bidak
function genBadge(gen){
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  const draw = () => {
    g.clearRect(0, 0, 128, 128);
    g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#1d2340'; g.fillStyle = '#ffd54a';
    g.beginPath();                                                     // mahkota
    g.moveTo(18, 62); g.lineTo(26, 18); g.lineTo(46, 42); g.lineTo(64, 12); g.lineTo(82, 42); g.lineTo(102, 18); g.lineTo(110, 62); g.closePath();
    g.stroke(); g.fill();
    g.fillStyle = '#1d2340'; g.beginPath(); g.roundRect(14, 64, 100, 54, 18); g.fill();
    g.fillStyle = '#fffaf0'; g.font = '900 44px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('G' + gen, 64, 93);
    tex.needsUpdate = true;
  };
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  draw();
  document.fonts && document.fonts.load('900 44px Nunito').then(draw).catch(() => {});
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(0.44, 0.44, 1); s.position.y = 0.9;
  s.userData.genMark = true;
  return s;
}
export function setGenMark(i, gen){
  const p = pawns[i]; if (!p) return;
  poke();
  const old = p.group.children.find(o => o.userData.genMark);
  if (old){ p.group.remove(old); old.material.map.dispose(); old.material.dispose(); }
  p.gen = gen;
  if (gen >= 2) p.group.add(genBadge(gen));
}

// bangunan kecil (rumah/warung) di sudut belakang-kanan petak, berwarna pemilik
function ownerHouse(color){
  const g = new THREE.Group(), col = new THREE.Color(color);
  const wall = outline(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.22), toon(0xfff8ee)), [1.12, 1.14, 1.14]);
  wall.position.y = 0.085;
  const rgeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4); rgeo.rotateY(Math.PI / 4);
  const roof = outline(new THREE.Mesh(rgeo, toon(col)), [1.1, 1.12, 1.1]);
  roof.scale.set(0.34, 0.14, 0.3); roof.position.y = 0.17 + 0.07;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.1), new THREE.MeshBasicMaterial({ color: col }));
  door.position.set(0, 0.05, 0.111);
  const awn = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.07), toon(col));     // tenda warung
  awn.position.set(0, 0.15, 0.14); awn.rotation.x = 0.35;
  g.add(wall, roof, door, awn);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
export function setOwner(tile, color){
  poke();
  if (ownerMeshes[tile]){ boardGroup.remove(ownerMeshes[tile]); disposeTree(ownerMeshes[tile]); delete ownerMeshes[tile]; }
  if (color == null || !boardGroup) return;
  const h = ownerHouse(color), c = tileXZ(tile);
  h.position.set(c.x + 0.29, TOP + 0.005, c.z - 0.29);
  h.rotation.y = camAzimuth(board);                                    // menghadap kamera
  h.userData.tile = tile;
  boardGroup.add(h); ownerMeshes[tile] = h;
}

// ── init ──
// Batas frame per detik untuk render (0 = tanpa batas). Hanya dipakai uji dev (?fps=) supaya beberapa browser
// headless (swiftshader) tidak menghabiskan CPU.
let minFrameMs = 0;
export function setMaxFps(n){ minFrameMs = n > 0 ? 1000 / n : 0; }

// opts.antialias: false untuk grafis Rendah (hanya bisa dipilih saat konteks WebGL dibuat → berlaku setelah muat ulang)
export function init(el, opts = {}){
  renderer = new THREE.WebGLRenderer({ antialias: opts.antialias !== false, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 200);
  camera.position.copy(camHome);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9d6f2, 1.6));
  sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-6, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, far: 60 });
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  buildDice();

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.25;
  controls.minDistance = 6; controls.maxDistance = 40;
  controls.screenSpacePanning = false;
  controls.addEventListener('change', () => poke());                  // seret/zoom; redaman: update() → true
  controls.addEventListener('start', () => { userMoving = true; });
  controls.addEventListener('end', () => { setTimeout(() => { userMoving = false; }, 2500); });

  setupHover();
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    poke();
    // jarak kamera disesuaikan dengan rasio layar baru (sudut pandang pemain tetap)
    if (board && homeFit){
      const f = fitDistance(), off = camera.position.clone().sub(controls.target).multiplyScalar(f / homeFit);
      camera.position.copy(controls.target).add(off); homeFit = f;
      camHome = camDir(board).multiplyScalar(f);
      controls.maxDistance = Math.max(40, f * 1.7);
      controls.update();
    }
  });

  const tmp = new THREE.Vector3();
  let lastFrame = 0;
  document.fonts && document.fonts.addEventListener('loadingdone', () => poke());   // tekstur kanvas digambar ulang
  renderer.setAnimationLoop(now => {
    if (probe) probe.ticks.push(now);
    if (!board) return;
    if (minFrameMs && now - lastFrame < minFrameMs) return;   // batas fps (uji dev multi-browser)
    if (!gate.tick(now)) return;                               // grafis Rendah: tidak ada yang berubah
    const dt = Math.min(100, now - lastFrame);
    lastFrame = now;
    const c0 = probe ? performance.now() : 0;
    if (follow && !locked && !userMoving && followTarget){
      tmp.copy(followTarget.position).multiplyScalar(0.55); tmp.y = 0;   // setengah jalan ke bidak: papan tetap kelihatan
      // 4 % per frame 60 fps, tidak bergantung fps (grafis Rendah ±30 fps)
      const d = tmp.clone().sub(controls.target);
      if (d.lengthSq() > 4e-4){ d.multiplyScalar(1 - Math.pow(0.96, dt / (1000 / 60))); poke(); }   // sisa < 2 cm: langsung pas, lalu diam
      controls.target.add(d); camera.position.add(d);
    }
    if (controls.update()) poke();
    if (!frozen) worldUpdate();
    const sh = new THREE.Vector3((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt);
    camera.position.add(sh);
    renderer.render(scene, camera);
    camera.position.sub(sh);
    shakeAmt *= 0.9; if (shakeAmt < 0.002) shakeAmt = 0; else poke();
    updateLabels();
    if (!frozen) onFrame();
    if (probe) probe.renders.push([now, performance.now() - c0]);
  });
}

// alat ukur (hanya lewat ?dev=1 / tools/perf-check.mjs): catat tiap putaran rAF dan biaya tiap frame yang dirender
let probe = null;
export function perfProbe(cmd){
  if (cmd === 'start'){ probe = { ticks: [], renders: [], pokes: [] }; return true; }
  const p = probe; probe = null;
  const i = renderer.info, gl = renderer.getContext();
  const pk = {}; (p ? p.pokes : []).forEach(k => pk[k] = (pk[k] || 0) + 1);
  return { ticks: p ? p.ticks : [], renders: p ? p.renders : [], pokes: pk,
    calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures,
    programs: i.programs ? i.programs.length : 0, pixelRatio: renderer.getPixelRatio(),
    buffer: [renderer.domElement.width, renderer.domElement.height],
    antialias: !!gl.getContextAttributes()?.antialias, objects: (() => { let n = 0; scene.traverse(() => n++); return n; })() };
}

// ── bangun papan untuk data `b` (getBoard). Dipanggil ulang saat ukuran berubah.
// opts.props / opts.kpr / opts.kasino: tampilkan label PROPERTI / KPR / KASINO di petak (sesuai pengaturan room).
const SNAKE_COLORS = [0xFF4B59, 0x24B988, 0x9658F7, 0xF6B51E, 0xEE6A14, 0x14B8C4, 0xFF6CB8, 0x2563EB, 0x7C8B2E,
  0xB5179E, 0x65A30D, 0x4F46E5];
// warna ular: tiap ular mendapat warna yang ular lain berwarna sama-nya paling jauh (rakus menurut jarak segmen)
function snakeColors(snakes){
  const seg = s => [tileXZ(s.from), tileXZ(s.to)];
  const ptSeg = (p, a, b) => { const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return a.clone().addScaledVector(ab, t).distanceTo(p); };
  const dist = (x, y) => { const [a, b] = seg(x), [c, d] = seg(y); return Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b)); };
  const out = [];
  snakes.forEach((s, i) => {
    let best = 0, bestD = -1;
    SNAKE_COLORS.forEach((col, k) => {
      const d = Math.min(Infinity, ...snakes.slice(0, i).filter((_, j) => out[j] === k).map(o => dist(s, o)));
      if (d > bestD + 1e-9){ best = k; bestD = d; }
    });
    out.push(best);
  });
  return out.map(k => SNAKE_COLORS[k]);
}
function disposeTree(o){
  o.traverse(m => {
    if (m.geometry) m.geometry.dispose();
    if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => { if (x.map) x.map.dispose(); x.dispose(); });
  });
}
export function buildBoard(b, opts = {}){
  opts = { props: true, kpr: true, kasino: false, ...opts };
  if (boardGroup){ scene.remove(boardGroup); disposeTree(boardGroup); }
  if (ghost){ disposeTree(ghost); ghost = null; }
  for (const k in trapMeshes) delete trapMeshes[k];
  for (const k in ownerMeshes) delete ownerMeshes[k];
  board = b; snakeCurves = []; snakeHeads = [];
  boardGroup = new THREE.Group(); scene.add(boardGroup);
  const W = b.cols, D = b.rows;

  // alas papan (bingkai navy, alas krem, permukaan bertekstur)
  const rim = new THREE.Mesh(new THREE.BoxGeometry(W + 1.5, 0.42, D + 1.5), toon(INK));
  rim.position.y = -0.16;
  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.5, D + 1), toon(0xe3cc98));
  base.receiveShadow = true;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * TEX_M, D + 2 * TEX_M), new THREE.MeshLambertMaterial({ map: boardTexture(opts) }));
  top.rotation.x = -Math.PI / 2; top.position.y = TOP + 0.001; top.receiveShadow = true;
  top.userData.board = true;
  boardGroup.add(rim, base, top);

  b.ladders.forEach(buildLadder);
  const cols = snakeColors(b.snakes);
  b.snakes.forEach((s, i) => buildSnake(s, cols[i], i));
  world = buildWorld(boardGroup, b, tileXZ);
  worldUpdate = world.update;
  worldUpdate();                                                      // posisi awal hiasan bergerak (juga saat dibekukan)
  // hiasan statis (papan, tangga, ular, bangunan, pohon…) → sedikit draw call
  const mg = mergeStatic(boardGroup, new Set(world.detail));
  ghost = mg.ghost;
  world.detail = world.detail.filter(o => !mg.merged(o)).concat(mg.detail);

  // bayangan matahari mencakup seluruh dunia
  const ext = Math.max(W, D) / 2 + 10;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, far: 60 + ext });
  sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(-6, 14, 8).multiplyScalar(Math.max(1, ext / 15));

  if (quality) setQuality(quality);
  resetCam();
}

// jarak kamera terdekat supaya seluruh papan (bingkai + sedikit tepi) masuk layar pada rasio layar sekarang,
// dengan ruang untuk HUD. Tidak pernah lebih dekat dari jarak preview.
function fitDistance(){
  const dir = camDir(board), ex = board.cols / 2 + 1.1, ez = board.rows / 2 + 1.1;
  const pts = [];
  for (const x of [-ex, ex]) for (const z of [-ez, ez]) for (const y of [0, 0.4]) pts.push(new THREE.Vector3(x, y, z));
  const cam = camera.clone();                                         // kamera bantu: kamera asli tidak ikut bergeser
  const fits = d => {
    cam.position.copy(dir).multiplyScalar(d); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    return pts.every(p => { const v = p.clone().project(cam); return Math.abs(v.x) <= 0.92 && Math.abs(v.y) <= 0.86; });
  };
  let lo = 5, hi = 200;
  for (let k = 0; k < 40; k++){ const m = (lo + hi) / 2; fits(m) ? hi = m : lo = m; }
  return Math.max(CAM_DIST_100, hi);
}

// ── label nama di atas bidak ──
function updateLabels(){
  const v = new THREE.Vector3();
  pawns.forEach((p, i) => {
    const el = labelEls[i]; if (!el) return;
    v.copy(p.group.position); v.y += p.gen >= 2 ? 1.25 : 0.85; v.project(camera);   // di atas mahkota generasi
    el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px';
    el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  });
}
export function screenPos(i){
  const v = pawns[i].group.position.clone(); v.y += 1.1; v.project(camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}

export function setupPawns(players, labelsRoot = document.getElementById('labels')){
  if (!labelsRoot){ labelsRoot = document.createElement('div'); labelsRoot.id = 'labels'; document.body.appendChild(labelsRoot); }
  pawns.forEach(p => { scene.remove(p.group); disposeTree(p.group); }); pawns.length = 0;
  labelsRoot.innerHTML = ''; labelEls.length = 0; poke();
  players.forEach((pl, i) => {
    const g = buildPawn(new THREE.Color(pl.color));
    g.position.copy(tileXZ(pl.pos || 1));
    pawns.push({ group: g, gen: 1 });
    if ((pl.gen || 1) >= 2) setGenMark(i, pl.gen);
    const el = document.createElement('div');
    el.className = 'lbl'; el.style.color = pl.color; el.textContent = pl.name;
    labelsRoot.appendChild(el); labelEls.push(el);
  });
}
export function showLabel(i, on){ if (labelEls[i]) labelEls[i].style.display = on ? '' : 'none'; }

// posisi istirahat: beberapa bidak di petak yang sama disusun melingkar
export function layout(players){
  const groups = {};
  players.forEach((p, i) => { if (!p.moving) (groups[p.pos] = groups[p.pos] || []).push(i); });
  Object.entries(groups).forEach(([pos, ids]) => {
    const c = tileXZ(+pos);
    ids.forEach((id, k) => {
      const off = ids.length === 1 ? new THREE.Vector3() :
        new THREE.Vector3(Math.cos(k / ids.length * Math.PI * 2) * 0.27, 0, Math.sin(k / ids.length * Math.PI * 2) * 0.27);
      tween(pawns[id].group.position, c.clone().add(off), 220);
    });
  });
}

function tween(vec, to, ms){
  const from = vec.clone(), t0 = performance.now();
  return new Promise(res => {
    (function f(){
      const t = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      vec.lerpVectors(from, to, e); poke();
      t < 1 ? requestAnimationFrame(f) : res();
    })();
  });
}
function anim(ms, step){
  ms *= SPEED;
  const t0 = performance.now();
  return new Promise(res => {
    (function f(){
      const t = Math.min(1, (performance.now() - t0) / ms);
      step(t); poke();
      t < 1 ? requestAnimationFrame(f) : res();
    })();
  });
}

export function focus(i){ followTarget = pawns[i] ? pawns[i].group : null; poke(); }

// lompat petak demi petak sesuai daftar petak. HOP_MS per petak di kecepatan normal (Ruling R43: 2× lebih pelan dari
// semula 190 ms supaya langkah bisa diikuti mata); tetap dikali pengaturan kecepatan animasi lewat anim().
export const HOP_MS = 380;
export async function hopPath(i, path, onStep){
  const g = pawns[i].group;
  followTarget = g;
  for (const n of path){
    const from = g.position.clone(), to = tileXZ(n);
    await anim(HOP_MS, t => {
      g.position.lerpVectors(from, to, t);
      g.position.y = TOP + Math.sin(t * Math.PI) * 0.45;
    });
    onStep && onStep(n);
  }
}
export async function climb(i, fromTile, toTile){
  const g = pawns[i].group, a = tileXZ(fromTile), b = tileXZ(toTile);
  followTarget = g;
  await anim(Math.max(700, a.distanceTo(b) * 260), t => {
    g.position.lerpVectors(a, b, t);
    g.position.y = TOP + 0.25 + Math.sin(t * Math.PI * 8) * 0.05;
  });
}
// snakeIdx = indeks di board.snakes
export async function slide(i, snakeIdx){
  const g = pawns[i].group, curve = snakeCurves[snakeIdx];
  followTarget = g;
  await anim(Math.max(900, curve.getLength() * 230), t => {
    const e = t * t * (3 - 2 * t);
    g.position.copy(curve.getPointAt(e)); g.position.y += 0.08;
    g.rotation.y = e * Math.PI * 4;
  });
  g.rotation.y = 0;
}
export async function knock(i, toTile){            // didorong / dipukul mundur (santet, senggolan)
  const g = pawns[i].group, from = g.position.clone(), to = tileXZ(toTile);
  await anim(650, t => {
    g.position.lerpVectors(from, to, t);
    g.position.y = TOP + Math.sin(t * Math.PI) * 1.2;
    g.rotation.z = t * Math.PI * 2;
  });
  g.rotation.z = 0;
}
export async function swap(i, j){
  const a = pawns[i].group, b = pawns[j].group, pa = a.position.clone(), pb = b.position.clone();
  await anim(800, t => {
    a.position.lerpVectors(pa, pb, t); a.position.y = TOP + Math.sin(t * Math.PI) * 1.5;
    b.position.lerpVectors(pb, pa, t); b.position.y = TOP + Math.sin(t * Math.PI) * 1.5;
  });
}
export function shake(i){
  const g = pawns[i].group, x0 = g.position.x;
  return anim(500, t => { g.position.x = x0 + Math.sin(t * 40) * 0.06 * (1 - t); });
}

// jebakan pinjol
export function setTrap(tile, on){
  poke();
  if (on && !trapMeshes[tile]){
    const m = outline(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.06), toon(0xFF4B59)), 1.15);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.36), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
    scr.position.z = 0.032; m.add(scr);
    m.position.copy(tileXZ(tile)); m.position.y += 0.4;
    m.castShadow = true;
    m.userData.tile = tile;
    boardGroup.add(m); trapMeshes[tile] = m;
  }
  if (!on && trapMeshes[tile]){ boardGroup.remove(trapMeshes[tile]); disposeTree(trapMeshes[tile]); delete trapMeshes[tile]; }
}
onFrame = () => {
  const t = performance.now() / 600;
  Object.values(trapMeshes).forEach(m => { m.rotation.y = t; m.position.y = TOP + 0.42 + Math.sin(t * 2) * 0.06; });
  snakeHeads.forEach((h, i) => { const k = (t * 1.3 + i * 0.77) % 3; h.userData.tongue.scale.z = k < 0.35 ? Math.sin(k / 0.35 * Math.PI) : 0.001; });
};

// kamera
let homeFit = 0;                        // jarak pas terakhir (untuk penyesuaian saat ukuran jendela berubah)
export function resetCam(){
  if (!board) return;
  homeFit = fitDistance();
  camHome = camDir(board).multiplyScalar(homeFit);
  controls.maxDistance = Math.max(40, camHome.length() * 1.7);
  controls.target.set(0, 0, 0);
  camera.position.copy(camHome);
  controls.update();
  poke();
}
export function setFollow(on){ follow = on; poke(); }
export function setLocked(on){ locked = on; controls.enabled = !on; if (on) resetCam(); }

// ───────────────────────── Efek tambahan ─────────────────────────
export function camShake(amount = 0.25){ if (shakeOn){ shakeAmt = Math.max(shakeAmt, amount); poke(); } }
export function setSpeed(f){ SPEED = f; }
export function setShake(on){ shakeOn = on; if (!on) shakeAmt = 0; }
// Rendah (R30): resolusi render 75 %, tanpa bayangan/detail/efek, hiasan bergerak dibekukan, render saat perlu
// (maks. 30 fps, 1 fps saat diam). Antialias dimatikan lewat init() → berlaku setelah muat ulang.
const QUALITY = {
  low:    { ratio: Math.min(devicePixelRatio, 1) * 0.75, shadows: false, map: 1024, soft: false, detail: false, fx: false, lite: true },
  medium: { ratio: Math.min(devicePixelRatio, 1.5), shadows: true,  map: 2048, soft: false, detail: true,  fx: true },
  high:   { ratio: Math.min(devicePixelRatio, 2),   shadows: true,  map: 4096, soft: true,  detail: true,  fx: true },
};
let quality = null;
export function setQuality(level){
  quality = level;
  if (!world) return;
  const q = QUALITY[level] || QUALITY.high;
  renderer.setPixelRatio(q.ratio);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = q.shadows;
  renderer.shadowMap.type = q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  sun.castShadow = q.shadows;
  if (sun.shadow.mapSize.x !== q.map){ sun.shadow.mapSize.set(q.map, q.map); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } }
  scene.traverse(o => { if (o.material){ (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); } });
  world.detail.forEach(o => o.visible = q.detail);
  fxOn = q.fx;
  frozen = !!q.lite;
  gate.config(q.lite ? { capFps: 30, idle: 1000 } : {});
  if (frozen){ worldUpdate(); onFrame(); }                            // satu pose diam yang rapi
}

// dadu 3D: sudut membulat, mata dadu cekung, dilempar ke tempat kosong di dekat bidak, mendarat lurus menghadap kamera
let dice = null;
const DICE = 0.72;
const FACE_VAL = [3, 4, 1, 6, 2, 5];                                 // urutan material BoxGeometry: +x −x +y −y +z −z
const FACE_N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(v => new THREE.Vector3(...v));
const PIP = { 1: [[.5, .5]], 2: [[.28, .28], [.72, .72]], 3: [[.26, .26], [.5, .5], [.74, .74]], 4: [[.28, .28], [.72, .28], [.28, .72], [.72, .72]],
  5: [[.26, .26], [.74, .26], [.5, .5], [.26, .74], [.74, .74]], 6: [[.29, .24], [.71, .24], [.29, .5], [.71, .5], [.29, .76], [.71, .76]] };
function buildDice(){
  const mats = FACE_VAL.map(v => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d');
    const bg = g.createRadialGradient(S * 0.4, S * 0.35, S * 0.1, S / 2, S / 2, S * 0.75);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(1, '#e9ecf5');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const r = v === 1 ? 34 : 24;
    PIP[v].forEach(([x, y]) => {
      const cx = x * S, cy = y * S;
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(cx + 2, cy + 3, r + 2, 0, Math.PI * 2); g.fill();   // tepi terang
      g.fillStyle = v === 1 ? '#e8263c' : '#1d2340'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(cx - 3, cy - 4, r * 0.75, 0, Math.PI * 2); g.fill();   // cekung
    });
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return new THREE.MeshLambertMaterial({ map: t });
  });
  const geo = new RoundedBoxGeometry(DICE, DICE, DICE, 4, 0.12);
  dice = new THREE.Mesh(geo, mats);
  const ol = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
  ol.scale.setScalar(1.07); dice.add(ol);
  dice.castShadow = true; dice.visible = false;
  scene.add(dice);
}
function freeSpot(around){
  const toCam = camera.position.clone().sub(controls.target).setY(0).normalize();
  const tries = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8];
  for (const d of [1.3, 1.8, 2.3]) for (const a of tries){
    const dir = toCam.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    const p = around.clone().addScaledVector(dir, d);
    const hx = (board.cols - 1) / 2, hz = (board.rows - 1) / 2;
    p.x = THREE.MathUtils.clamp(p.x, -hx, hx); p.z = THREE.MathUtils.clamp(p.z, -hz, hz);
    if (pawns.every(pw => pw.group.position.distanceTo(new THREE.Vector3(p.x, pw.group.position.y, p.z)) > 0.75)) return p;
  }
  return around.clone().addScaledVector(toCam, 1.3);
}
// diceGen: tiap lemparan menaikkan generasi; timer sembunyi lemparan lama (dan langkah mengecilnya) jadi no-op
// begitu ada lemparan baru, supaya dadu baru tidak ikut mengecil/hilang di tengah lemparan.
let diceGen = 0;
export async function rollDice3D(n, nearIdx){
  clearTimeout(rollDice3D.t);
  const gen = ++diceGen;
  const base = nearIdx != null && pawns[nearIdx] ? pawns[nearIdx].group.position.clone() : new THREE.Vector3();
  const land = freeSpot(base); land.y = TOP + DICE / 2;
  const toCam = camera.position.clone().sub(land).setY(0).normalize();
  const start = land.clone().addScaledVector(toCam, 3.2).add(new THREE.Vector3(0, 3.4, 0));
  // posisi akhir: angka n di atas, sisi dadu sejajar arah pandang kamera
  const fi = FACE_VAL.indexOf(n);
  const qFinal = new THREE.Quaternion().setFromUnitVectors(FACE_N[fi], new THREE.Vector3(0, 1, 0));
  const yaw = Math.atan2(toCam.x, toCam.z);
  qFinal.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
  const axis = new THREE.Vector3(Math.random() - 0.5, 0.2, Math.random() - 0.5).normalize();
  dice.visible = true; dice.scale.setScalar(1);
  const spin = new THREE.Quaternion();
  await anim(1050, t => {
    const flight = Math.min(1, t / 0.55), e = 1 - Math.pow(1 - flight, 2);
    dice.position.lerpVectors(start, land, e);
    // dua pantulan kecil setelah menyentuh papan
    if (t > 0.55){ const k = (t - 0.55) / 0.45; dice.position.y = land.y + Math.abs(Math.sin(k * Math.PI * 2)) * 0.32 * (1 - k); }
    else dice.position.y = THREE.MathUtils.lerp(start.y, land.y, flight * flight);
    const rot = Math.pow(1 - Math.min(1, t / 0.9), 2);
    spin.setFromAxisAngle(axis, rot * Math.PI * 6);
    dice.quaternion.copy(spin).multiply(qFinal);
    const sq = t > 0.55 && t < 0.62 ? 0.85 : 1; dice.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  });
  if (gen !== diceGen) return;          // lemparan yang lebih baru sudah mengambil alih dadu
  dice.scale.setScalar(1);
  camShake(0.08);
  rollDice3D.t = setTimeout(async () => {
    if (gen !== diceGen) return;
    await anim(280, t => { if (gen === diceGen) dice.scale.setScalar(1 - t); });
    if (gen === diceGen) dice.visible = false;
  }, 1700 * SPEED);
}
export function diceScreenPos(){
  const v = dice.position.clone(); v.y += 0.55; v.project(camera);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}

// reaksi bidak
function pawnMat(i){ let m = null; pawns[i].group.traverse(o => { if (!m && o.isMesh && o.material.color && o.material.side === THREE.FrontSide) m = o.material; }); return m; }
export async function celebrate(i){
  const g = pawns[i].group, y0 = g.position.y;
  await anim(1000, t => { const k = (t * 3) % 1; g.position.y = y0 + Math.sin(k * Math.PI) * 0.5; g.rotation.y = t * Math.PI * 4; });
  g.position.y = y0; g.rotation.y = 0;
}
export async function squash(i){
  const g = pawns[i].group;
  await anim(1300, t => { const s = t < 0.2 ? 1 - t / 0.2 * 0.55 : 0.45 + (t - 0.2) / 0.8 * 0.55; g.scale.set(1 + (1 - s) * 0.6, s, 1 + (1 - s) * 0.6); });
  g.scale.set(1, 1, 1);
}
export async function tremble(i, color = 0x7a2ff0){
  const g = pawns[i].group, m = pawnMat(i), x0 = g.position.x, z0 = g.position.z;
  if (m) m.emissive = new THREE.Color(color);
  await anim(1100, t => { g.position.x = x0 + Math.sin(t * 70) * 0.05; g.position.z = z0 + Math.cos(t * 63) * 0.05; if (m) m.emissiveIntensity = (1 - t) * 0.9; });
  g.position.x = x0; g.position.z = z0; if (m) m.emissiveIntensity = 0;
}
export function smoke(i, color = 0x8e44ff){
  if (!fxOn) return;
  const c = pawns[i].group.position.clone(), puffs = [];
  for (let k = 0; k < 14; k++){
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    p.position.copy(c).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
    p.userData.v = new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2);
    scene.add(p); puffs.push(p);
  }
  anim(1300, t => puffs.forEach(p => { p.position.addScaledVector(p.userData.v, 0.016); p.scale.setScalar(1 + t * 3); p.material.opacity = 0.8 * (1 - t); }))
    .then(() => puffs.forEach(p => { scene.remove(p); p.geometry.dispose(); p.material.dispose(); }));
}
export function sparkle(i, color = 0xffd54a){
  if (!fxOn) return;
  const c = pawns[i].group.position.clone(), bits = [];
  for (let k = 0; k < 18; k++){
    const p = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), new THREE.MeshBasicMaterial({ color: k % 3 ? color : 0xffffff, transparent: true }));
    p.position.copy(c).add(new THREE.Vector3(0, 0.6, 0));
    const a = k / 18 * Math.PI * 2; p.userData.v = new THREE.Vector3(Math.cos(a) * 1.6, 1.5 + Math.random(), Math.sin(a) * 1.6);
    scene.add(p); bits.push(p);
  }
  anim(1000, t => bits.forEach(p => { p.position.addScaledVector(p.userData.v, 0.016); p.userData.v.y -= 0.06; p.rotation.x += 0.2; p.material.opacity = 1 - t; }))
    .then(() => bits.forEach(p => scene.remove(p)));
}

// ───────────────────────── Keterangan saat disorot ─────────────────────────
// Objek dengan userData.tile (petak) atau userData.tip (teks) bisa disorot; permukaan papan → petak dari titik kena.
let tipProvider = null;
export function setTipProvider(f){ tipProvider = f; }
function setupHover(){
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const el = document.createElement('div'); el.id = 'tip3d'; el.className = 'hidden'; document.body.appendChild(el);
  let mx = 0, my = 0, pending = false, dragging = false, lastKey = '';
  const hide = () => { el.classList.add('hidden'); lastKey = ''; renderer.domElement.style.cursor = ''; };
  renderer.domElement.addEventListener('pointerdown', () => { dragging = true; hide(); });
  addEventListener('pointerup', () => { dragging = false; });
  renderer.domElement.addEventListener('pointerleave', hide);
  renderer.domElement.addEventListener('pointermove', e => {
    mx = e.clientX; my = e.clientY;
    if (dragging || pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      mouse.set(mx / innerWidth * 2 - 1, -(my / innerHeight) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      const hits = ray.intersectObjects(ghost ? [...scene.children, ghost] : scene.children, true);
      let info = null;
      for (const h of hits){
        let o = h.object;
        while (o && !o.userData.tile && !o.userData.tip && !o.userData.board) o = o.parent;
        if (!o) continue;
        if (o.userData.board){
          const t = tileAt(h.point.x, h.point.z);
          if (t) info = { tile: t };
        } else info = o.userData.tile ? { tile: o.userData.tile } : { tip: o.userData.tip };
        if (info) break;
      }
      if (!info || !tipProvider){ hide(); return; }
      const key = info.tile ? 't' + info.tile : 'x' + info.tip;
      if (key !== lastKey){ el.innerHTML = tipProvider(info); lastKey = key; }
      el.classList.remove('hidden');
      renderer.domElement.style.cursor = 'help';
      const w = el.offsetWidth, h = el.offsetHeight;
      el.style.left = Math.min(innerWidth - w - 10, mx + 18) + 'px';
      el.style.top = Math.max(10, Math.min(innerHeight - h - 10, my + 18)) + 'px';
    });
  });
}

// alat uji (hanya dipakai lewat #dev): atur kamera langsung
export function setView(px, py, pz, tx = 0, ty = 0, tz = 0){ follow = false; camera.position.set(px, py, pz); controls.target.set(tx, ty, tz); controls.update(); poke(); }
// alat uji (hanya dipakai lewat #dev): posisi layar (px) tengah petak n, untuk menyorot petak dengan mouse sungguhan
export function tileScreen(n){ const v = tileXZ(n).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
