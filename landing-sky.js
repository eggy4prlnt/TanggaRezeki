// landing-sky.js — latar awan 3D halaman depan (R31). Peningkatan progresif: dimuat async setelah konten (lihat
// index.html); kalau Three.js/WebGL gagal, kanvas tidak dibuat dan langit CSS tetap tampil.
// Ringan: tiap awan satu geometri gabungan, ≤ 22 awan, pixel ratio ≤ 1.5, tanpa antialias, maks. ~30 fps,
// berhenti saat tab tersembunyi. prefers-reduced-motion atau grafis Rendah: satu frame diam.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function startSky() {
  const canvas = document.createElement('canvas');
  canvas.className = 'sky3d';
  canvas.setAttribute('aria-hidden', 'true');
  // Cek WebGL dulu dengan kanvas sekali pakai: Three.js mencetak console.error bila konteks gagal dibuat.
  try {
    const probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return false;
  } catch { return false; }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'low-power' });
  } catch { return false; }
  if (!renderer.getContext()) return false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  document.body.prepend(canvas);

  // Grafis Rendah di pengaturan game (tr.prefs.v1): awan diam satu frame, resolusi 1×, sama seperti reduced-motion.
  let low = false;
  try { low = JSON.parse(localStorage.getItem('tr.prefs.v1') || '{}').quality === 'low'; } catch {}
  if (low) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
  const reduce = low || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 120);
  camera.position.set(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc4dbf3, 2.2));
  const sun = new THREE.DirectionalLight(0xfff8ea, 1.2);
  sun.position.set(-4, 7, 5);
  scene.add(sun);

  // Bilangan acak berbenih: susunan awan sama tiap kunjungan (screenshot stabil).
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const range = (a, b) => a + (b - a) * rnd();

  const TOP = new THREE.Color(0xffffff), BOTTOM = new THREE.Color(0xd6e6f8);
  function cloudGeometry() {
    const parts = [];
    const n = 5 + Math.floor(rnd() * 5);
    const len = range(2.2, 4.2);
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      const r = range(0.55, 1.0) * (1 - Math.abs(t - 0.5) * 0.9);
      const g = new THREE.IcosahedronGeometry(r, 2);
      g.translate((t - 0.5) * len, r * 0.35 + range(-0.08, 0.12), range(-0.35, 0.35));
      parts.push(g);
    }
    // Bagian bawah rata: tekan verteks di bawah 0.
    const geo = mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g)));
    const pos = geo.attributes.position, col = [];
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) { const y = Math.max(pos.getY(i), -0.05); pos.setY(i, y); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { c.copy(BOTTOM).lerp(TOP, (pos.getY(i) - minY) / (maxY - minY || 1)); col.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    // Normal bawaan tiap bola dipertahankan (bayangan lembut ala kartun, bukan kertas kusut).
    parts.forEach(g => g.dispose());
    return geo;
  }

  // Toon 3 tingkat: bayangan bertingkat seperti gaya stiker game.
  const ramp = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255, 232, 232, 232, 255, 255, 255, 255, 255]), 3, 1);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  const clouds = [];
  const COUNT = 22;
  for (let i = 0; i < COUNT; i++) {
    const mesh = new THREE.Mesh(cloudGeometry(), mat);
    const z = -range(13, 52);
    const s = range(0.8, 1.7);
    mesh.scale.set(s, s * range(0.8, 1.05), s);
    mesh.rotation.y = range(-0.4, 0.4);
    clouds.push({ mesh, z, u: rnd(), v: rnd(), speed: range(0.12, 0.35) * (i % 2 ? 1 : 0.8), par: 0.15 + 0.35 * (1 - (-z - 13) / 39) });
    scene.add(mesh);
  }

  // Dadu merah-putih kecil (seperti logo) yang melayang di dekat hero.
  const dice = new THREE.Group();
  const half = (color, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.5, 1), new THREE.MeshLambertMaterial({ color })); m.position.y = y; return m; };
  dice.add(half(0xff4b59, 0.25), half(0xffffff, -0.25));
  const pipParts = [];
  const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const FACES = [[1, new THREE.Vector3(0, 0, 1)], [6, new THREE.Vector3(0, 0, -1)], [2, new THREE.Vector3(1, 0, 0)],
    [5, new THREE.Vector3(-1, 0, 0)], [3, new THREE.Vector3(0, 1, 0)], [4, new THREE.Vector3(0, -1, 0)]];
  for (const [n, normal] of FACES) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    for (const [a, b] of PIPS[n]) {
      const g = new THREE.CircleGeometry(0.085, 12);
      g.translate(a * 0.26, b * 0.26, 0.502);
      g.applyQuaternion(q);
      pipParts.push(g);
    }
  }
  dice.add(new THREE.Mesh(mergeGeometries(pipParts), new THREE.MeshBasicMaterial({ color: 0x1d2340 })));   // semua titik: 1 draw call
  const DICE_Z = -9;
  scene.add(dice);

  // Ukuran frustum di kedalaman z (unit dunia).
  let W = 1, H = 1;
  const frustum = z => { const h = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * -z; return { h, w: h * camera.aspect }; };
  const wrap = (x, a, b) => a + ((((x - a) % (b - a)) + (b - a)) % (b - a));

  let mx = 0, my = 0, tmx = 0, tmy = 0, drift = 0;
  function place() {
    const sy = window.scrollY || 0;
    for (const c of clouds) {
      const f = frustum(c.z), wpp = f.h / H;           // unit dunia per piksel layar
      const mw = 6, mh = 3;                            // ruang keluar layar sebelum awan muncul lagi
      const x = wrap(c.u * (f.w + 2 * mw) + drift * c.speed, 0, f.w + 2 * mw) - f.w / 2 - mw;
      const y = wrap(c.v * (f.h + 2 * mh) + sy * wpp * c.par, 0, f.h + 2 * mh) - f.h / 2 - mh;
      c.mesh.position.set(x, y, c.z);
    }
    // Dadu ikut halaman (bergulir bersama hero), di sisi tengah-atas.
    const f = frustum(DICE_Z), wpp = f.h / H;
    dice.scale.setScalar(Math.min(64 * wpp, 0.6));   // ±64 px di layar, berapa pun tinggi jendelanya
    const wide = W > 980;
    dice.position.set((wide ? 0.47 : 0.86) * W * wpp - f.w / 2, f.h / 2 - (wide ? 80 : 60) * wpp + sy * wpp + Math.sin(drift * 0.6) * 0.15, DICE_Z);
    dice.visible = sy < H * 1.2 && W > 640;   // layar sempit: dadu menabrak judul
    camera.position.x += (mx * 0.6 - camera.position.x) * 0.06;
    camera.position.y += (-my * 0.4 - camera.position.y) * 0.06;
  }

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  resize();

  const render = () => { place(); renderer.render(scene, camera); };
  if (reduce) {
    dice.rotation.set(0.5, 0.7, 0.2);
    render();
    addEventListener('resize', () => { resize(); render(); });
    return true;
  }

  addEventListener('resize', resize);
  addEventListener('pointermove', e => { tmx = e.clientX / W - 0.5; tmy = e.clientY / H - 0.5; }, { passive: true });

  let last = 0, raf = 0;
  const STEP = 1000 / 30;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (t - last < STEP - 1) return;
    const dt = Math.min(0.1, (t - (last || t)) / 1000);
    last = t;
    drift += dt;
    mx += (tmx - mx) * 0.05; my += (tmy - my) * 0.05;
    dice.rotation.x += dt * 0.35; dice.rotation.y += dt * 0.5;
    render();
  }
  const run = () => { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()));
  dice.rotation.set(0.5, 0.7, 0.2);
  render();
  run();
  return true;
}
