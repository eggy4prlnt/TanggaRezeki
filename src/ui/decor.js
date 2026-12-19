// decor.js — dunia di sekitar papan: pulau rumput, jalan, bangunan per fase hidup, kampung, awan,
// dan hiasan 3D di petak khusus (Jurus, Nasib, gapura PENSIUN)
import * as THREE from 'three';

const INK = 0x1d2340;
const lam = c => new THREE.MeshLambertMaterial({ color: c });
const basic = c => new THREE.MeshBasicMaterial({ color: c });
function ol(mesh, s = 1.06){
  const o = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
  Array.isArray(s) ? o.scale.set(...s) : o.scale.setScalar(s); mesh.add(o); return mesh;
}
function box(w, h, d, c, outline = true){ const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lam(c)); return outline ? ol(m, [1 + 0.06 / w, 1 + 0.06 / h, 1 + 0.06 / d]) : m; }
function cyl(rt, rb, h, c, seg = 10){ return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), lam(c)); }
function roof(w, d, h, c){                         // atap limas 4 sisi
  // putaran 45° dimasukkan ke geometri dulu, baru diregangkan: alas tetap persegi panjang (tidak jajar genjang/mencong)
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4); geo.rotateY(Math.PI / 4);
  const m = ol(new THREE.Mesh(geo, lam(c)), [1.05, 1.08, 1.05]);
  m.scale.set(w, h, d); return m;
}
// jalur kotak bersudut bulat mengelilingi papan (setengah-lebar hx/hz terpisah): posisi + arah di jarak s sepanjang jalur
function rrPath(hx, hz, rc){
  const cx = hx - rc, cz = hz - rc, ar = Math.PI / 2 * rc;
  const seg = [ // [titik awal lurus, arah lurus, panjang lurus, pusat busur, sudut awal busur]
    [[hx, -cz], [0, 1], 2 * cz, [cx, cz], 0], [[cx, hz], [-1, 0], 2 * cx, [-cx, cz], Math.PI / 2],
    [[-hx, cz], [0, -1], 2 * cz, [-cx, -cz], Math.PI], [[-cx, -hz], [1, 0], 2 * cx, [cx, -cz], Math.PI * 1.5]];
  const L = seg.reduce((a, s) => a + s[2] + ar, 0);
  return { L, at(s){
    s = ((s % L) + L) % L;
    let k = 0; while (k < 3 && s >= seg[k][2] + ar){ s -= seg[k][2] + ar; k++; }
    const [p, dir, st, cc, a0] = seg[k];
    if (s < st) return { x: p[0] + dir[0] * s, z: p[1] + dir[1] * s, tx: dir[0], tz: dir[1] };
    const ph = a0 + Math.min(Math.PI / 2, (s - st) / rc);
    return { x: cc[0] + rc * Math.cos(ph), z: cc[1] + rc * Math.sin(ph), tx: -Math.sin(ph), tz: Math.cos(ph) };
  } };
}
function rrShape(hx, hz, rc, hole){
  const s = hole ? new THREE.Path() : new THREE.Shape(), cx = hx - rc, cz = hz - rc;
  s.moveTo(-cx, -hz); s.lineTo(cx, -hz); s.absarc(cx, -cz, rc, -Math.PI / 2, 0, false);
  s.lineTo(hx, cz); s.absarc(cx, cz, rc, 0, Math.PI / 2, false);
  s.lineTo(-cx, hz); s.absarc(-cx, cz, rc, Math.PI / 2, Math.PI, false);
  s.lineTo(-hx, -cz); s.absarc(-cx, -cz, rc, Math.PI, Math.PI * 1.5, false);
  return s;
}
function at(obj, x, y, z, ry = 0){ obj.position.set(x, y, z); obj.rotation.y += ry; return obj; }
function shadows(g){ g.traverse(o => { if (o.isMesh && !o.material.side) { o.castShadow = true; o.receiveShadow = true; } }); return g; }

function sign(text, bg = '#ffffff', fg = '#1d2340', w = 1.6){
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#1d2340'; g.beginPath(); g.roundRect(4, 10, 504, 112, 28); g.fill();
  g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, 504, 108, 28); g.fill();
  g.lineWidth = 8; g.strokeStyle = '#1d2340'; g.stroke();
  g.fillStyle = fg; g.font = '900 60px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 60);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set(w, w / 4, 1);
  return s;
}

// ── bangunan per fase ──
function house(w, d, h, wall, roofC){
  const g = new THREE.Group();
  g.add(at(box(w, h, d, wall), 0, h / 2, 0));
  g.add(at(roof(w * 1.15, d * 1.15, h * 0.7, roofC), 0, h + h * 0.35, 0));
  g.add(at(box(w * 0.18, h * 0.55, 0.04, 0x6b4226, false), 0, h * 0.275, d / 2 + 0.02));
  [-1, 1].forEach(m => g.add(at(box(w * 0.16, h * 0.22, 0.04, 0x9ad7ff, false), m * w * 0.3, h * 0.55, d / 2 + 0.02)));
  return g;
}
function flagPole(h = 1.6){
  const g = new THREE.Group();
  g.add(at(cyl(0.025, 0.03, h, 0xdddddd), 0, h / 2, 0));
  const flag = new THREE.Group();
  flag.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.17), new THREE.MeshLambertMaterial({ color: 0xe8263c, side: THREE.DoubleSide })), 0.25, 0.085, 0));
  flag.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.17), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })), 0.25, -0.085, 0));
  flag.position.y = h - 0.18; flag.userData.flag = true;
  g.add(flag);
  return g;
}
function posyandu(){
  const g = house(1.6, 1.2, 0.8, 0xfff8ee, 0x3bbf7a);
  const cross = new THREE.Group();
  cross.add(box(0.36, 0.1, 0.03, 0xe8263c, false), box(0.1, 0.36, 0.03, 0xe8263c, false));
  g.add(at(cross, 0, 1.15, 0.5));
  return g;
}
function sekolah(){
  const g = house(2.6, 1.1, 0.85, 0xffffff, 0xd9483b);
  g.add(at(box(2.6, 0.12, 0.05, 0xd9483b, false), 0, 0.12, 0.57));
  g.add(at(flagPole(1.9), 1.7, 0, 0.6));
  return g;
}
function kampus(){
  const g = new THREE.Group();
  g.add(at(box(2.4, 1.2, 1.3, 0xf3ead8), 0, 0.6, 0));
  g.add(at(box(2.6, 0.14, 1.5, 0xc8b99a), 0, 1.27, 0));
  for (let i = 0; i < 5; i++) g.add(at(ol(cyl(0.07, 0.08, 1.0, 0xffffff), 1.2), -1 + i * 0.5, 0.55, 0.8));
  const ped = ol(new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.5, 3), lam(0xf3ead8)), 1.05);
  ped.scale.set(1, 1, 0.25); ped.rotation.y = Math.PI; g.add(at(ped, 0, 1.58, 0.65));
  const dome = ol(new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x2f6fd6)), 1.06);
  g.add(at(dome, 0, 1.34, -0.2));
  return g;
}
function kantor(){
  const g = new THREE.Group();
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const c = cv.getContext('2d'); c.fillStyle = '#5aa6e8'; c.fillRect(0, 0, 64, 256);
  for (let y = 6; y < 256; y += 22) for (let x = 6; x < 64; x += 20){ c.fillStyle = Math.random() < 0.3 ? '#fff4b0' : '#cfe9ff'; c.fillRect(x, y, 13, 14); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const t = ol(new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.8, 1.2), new THREE.MeshLambertMaterial({ map: tex })), [1.05, 1.01, 1.05]);
  g.add(at(t, 0, 1.9, 0));
  g.add(at(box(1.3, 0.2, 1.3, 0x2b3a67), 0, 3.9, 0));
  const t2 = ol(new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.9), new THREE.MeshLambertMaterial({ map: tex })), [1.06, 1.01, 1.06]);
  g.add(at(t2, 1.15, 1.2, 0.3));
  g.add(at(cyl(0.02, 0.02, 0.7, 0xdddddd), 0.3, 4.3, 0.3));
  return g;
}
function tendaKondangan(){
  const g = new THREE.Group();
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(at(cyl(0.04, 0.04, 1, 0xd8c48a), a * 0.9, 0.5, b * 0.6)));
  g.add(at(roof(2.2, 1.6, 0.6, 0xfff3c4), 0, 1.3, 0));
  g.add(at(box(1.2, 0.35, 0.5, 0xffffff), 0, 0.18, -0.1));                         // meja prasmanan
  g.add(at(box(1.0, 0.08, 0.4, 0xd9483b, false), 0, 0.4, -0.1));
  // janur kuning melengkung
  [-1, 1].forEach(m => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(m * 1.2, 0, 0.9), new THREE.Vector3(m * 1.25, 1.8, 0.9), new THREE.Vector3(m * 0.7, 1.6, 1.05));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.04, 6), lam(0xf2c21b)));
    g.add(at(ol(new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 6), lam(0xf2c21b)), 1.1), m * 0.7, 1.45, 1.05));
  });
  return g;
}
function posRonda(){
  const g = new THREE.Group();
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(at(cyl(0.05, 0.05, 1.0, 0x8a5a2b), a * 0.5, 0.5, b * 0.4)));
  g.add(at(box(1.15, 0.08, 0.95, 0xb07a3d), 0, 0.4, 0));
  g.add(at(roof(1.5, 1.2, 0.5, 0x9b6b33), 0, 1.25, 0));
  const k = ol(cyl(0.08, 0.08, 0.45, 0x6b4226), 1.15); k.rotation.z = 0.1;
  g.add(at(k, 0.45, 0.72, 0.5));                                                  // kentongan
  // kursi goyang
  const ch = new THREE.Group();
  ch.add(at(box(0.45, 0.06, 0.4, 0x8a5a2b), 0, 0.3, 0), at(box(0.45, 0.45, 0.06, 0x8a5a2b), 0, 0.55, -0.18));
  [-1, 1].forEach(m => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.025, 6, 16, 1.2), lam(0x6b4226)); r.rotation.set(0, Math.PI / 2, Math.PI + 0.95); r.position.set(m * 0.2, 0.42, 0.02); ch.add(r); });
  ch.userData.rock = true;
  g.add(at(ch, 1.25, 0, 0.3));
  return g;
}

// bangunan tambahan untuk papan 150/200 (gaya mainan yang sama)
function warnet(){
  const g = house(1.7, 1.1, 0.8, 0xe9f7fb, 0x14889a);
  g.add(at(box(1.2, 0.36, 0.04, 0x9ad7ff, false), 0, 0.42, 0.57));                  // kaca etalase lebar
  g.add(at(box(1.1, 0.2, 0.06, 0x1d2340, false), 0, 0.72, 0.58));                   // papan "online"
  [0, 1, 2].forEach(i => g.add(at(box(0.18, 0.1, 0.02, [0xff4b59, 0x24b988, 0xf6b51e][i], false), -0.3 + i * 0.3, 0.72, 0.62)));
  const dish = ol(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), lam(0xffffff)), 1.1);
  dish.rotation.x = -0.9; g.add(at(dish, 0.55, 1.32, -0.15));
  g.add(at(cyl(0.02, 0.02, 0.5, 0x9aa0ad), -0.5, 1.25, 0));                       // antena
  return g;
}
function terminal(){
  const g = new THREE.Group();
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => g.add(at(cyl(0.05, 0.05, 1.0, 0x9aa0ad), a * 1.05, 0.5, b * 0.45)));
  g.add(at(box(2.5, 0.1, 1.2, 0x2f6fd6), 0, 1.05, 0));                              // atap halte
  g.add(at(box(2.0, 0.08, 0.35, 0xb07a3d), 0, 0.32, -0.25));                        // bangku tunggu
  // bus antarkota
  const bus = new THREE.Group();
  bus.add(at(box(1.9, 0.62, 0.62, 0xe8263c), 0, 0.46, 0));
  bus.add(at(box(1.9, 0.18, 0.64, 0xffffff, false), 0, 0.62, 0.001));
  for (let i = 0; i < 5; i++) bus.add(at(box(0.26, 0.15, 0.02, 0x9ad7ff, false), -0.72 + i * 0.34, 0.62, 0.325));
  [-1, 1].forEach(m => [-1, 1].forEach(s => { const w = ol(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), lam(0x333333)), 1.1); w.rotation.x = Math.PI / 2; bus.add(at(w, m * 0.6, 0.14, s * 0.31)); }));
  g.add(at(bus, 0.1, 0, 0.95));
  return g;
}
function ruko(){
  const g = new THREE.Group(), cols = [0xffd166, 0x9ad0f5, 0xf6a6c1];
  cols.forEach((c, i) => {
    const x = (i - 1) * 0.8;
    g.add(at(box(0.78, 1.3, 1.0, c), x, 0.65, 0));
    g.add(at(box(0.6, 0.5, 0.04, [0xd9483b, 0x2b3a67, 0x7a3b69][i], false), x, 0.27, 0.52));   // rolling door
    g.add(at(box(0.5, 0.25, 0.04, 0x9ad7ff, false), x, 0.95, 0.52));
    const aw = box(0.74, 0.04, 0.24, 0xffffff); aw.rotation.x = 0.4; g.add(at(aw, x, 0.6, 0.6));
  });
  g.add(at(box(2.5, 0.1, 1.1, 0x5a6286), 0, 1.35, 0));
  return g;
}
function taman(){
  const g = new THREE.Group();
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.06, 24), lam(0x6cc45a)); grass.scale.z = 0.75; g.add(at(grass, 0, 0.03, 0));
  const pool = ol(cyl(0.38, 0.42, 0.16, 0xd9dde6, 18), 1.06); g.add(at(pool, 0, 0.1, 0));
  g.add(at(cyl(0.3, 0.3, 0.02, 0x5ab8f0, 18), 0, 0.19, 0));
  g.add(at(ol(cyl(0.06, 0.08, 0.4, 0xd9dde6), 1.15), 0, 0.35, 0));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), lam(0x9ad7ff)), 0, 0.6, 0));
  [[-0.85, -0.25, 0x34b467], [0.85, -0.3, 0x2fae5c]].forEach(([x, z, c]) => {           // pohon bulat
    g.add(at(cyl(0.06, 0.08, 0.5, 0x8a5a2b), x, 0.25, z));
    g.add(at(ol(new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), lam(c)), 1.06), x, 0.75, z));
  });
  const bench = new THREE.Group();                                                   // bangku taman
  bench.add(at(box(0.7, 0.06, 0.22, 0xb07a3d), 0, 0.26, 0), at(box(0.7, 0.2, 0.05, 0xb07a3d), 0, 0.4, -0.1));
  [-1, 1].forEach(m => bench.add(at(box(0.05, 0.26, 0.2, 0x5a6286, false), m * 0.3, 0.13, 0)));
  g.add(at(bench, 0, 0, 0.62));
  // ayunan kecil
  [-1, 1].forEach(m => g.add(at(cyl(0.03, 0.03, 0.9, 0xe8263c), 0.55 + m * 0.3, 0.45, 0.35)));
  g.add(at(cyl(0.03, 0.03, 0.66, 0xe8263c), 0.55, 0.9, 0.35).rotateZ(Math.PI / 2));
  const sw = new THREE.Group(); sw.add(at(box(0.22, 0.04, 0.14, 0xf6b51e), 0, -0.6, 0));
  [-1, 1].forEach(m => sw.add(at(cyl(0.008, 0.008, 0.6, 0x555555), m * 0.09, -0.3, 0)));
  sw.position.set(0.55, 0.9, 0.35); sw.userData.swing = true; g.add(sw);
  return g;
}

// label papan nama (phase.building) → pembuat bangunan + nama untuk keterangan
export const BUILDINGS = {
  'POSYANDU':  { name: 'Posyandu',        make: posyandu },
  'SD NEGERI': { name: 'SD Negeri',       make: sekolah, back: 0.2 },
  'WARNET':    { name: 'Warnet',          make: warnet },
  'KAMPUS':    { name: 'Kampus',          make: kampus, back: 0.3 },
  'TERMINAL':  { name: 'Terminal bus',    make: terminal, back: 0.2 },
  'KANTOR':    { name: 'Gedung kantor',   make: kantor, back: 0.2 },
  'RUKO':      { name: 'Deretan ruko',    make: ruko },
  'KONDANGAN': { name: 'Tenda kondangan', make: tendaKondangan },
  'TAMAN':     { name: 'Taman kota',      make: taman },
  'POS RONDA': { name: 'Pos ronda',       make: posRonda },
};

// ── kampung & dekorasi ──
function palm(h = 1.6){
  const g = new THREE.Group(); let p = new THREE.Vector3(), lean = (Math.random() - 0.5) * 0.25;
  for (let i = 0; i < 6; i++){
    const s = cyl(0.07 - i * 0.006, 0.08 - i * 0.006, h / 6 + 0.02, i % 2 ? 0x9b7444 : 0x8a6438, 7);
    s.position.set(p.x, p.y + h / 12, p.z); s.rotation.z = lean * i * 0.4; g.add(s);
    p.y += h / 6; p.x -= lean * 0.08 * i;
  }
  // daun: elips pipih yang melengkung ke bawah, menempel di pucuk batang
  const leafGeo = new THREE.SphereGeometry(1, 10, 6);
  for (let i = 0; i < 7; i++){
    const pivot = new THREE.Group();
    pivot.position.copy(p); pivot.rotation.y = i / 7 * Math.PI * 2 + Math.random() * 0.3;
    const tilt = new THREE.Group(); tilt.rotation.z = -0.35 - Math.random() * 0.25; pivot.add(tilt);
    const leaf = new THREE.Mesh(leafGeo, lam(i % 2 ? 0x2fae5c : 0x3cc46c));
    leaf.scale.set(0.5, 0.035, 0.13); leaf.position.x = 0.45;
    tilt.add(leaf);
    const tip = new THREE.Mesh(leafGeo, lam(i % 2 ? 0x2a9e52 : 0x34b462));
    tip.scale.set(0.22, 0.03, 0.09); tip.position.set(0.95, -0.1, 0); tip.rotation.z = -0.5;
    tilt.add(tip);
    g.add(pivot);
  }
  [0, 2, 4].forEach(k => g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), lam(0x6b4a1f)), p.x + Math.cos(k) * 0.08, p.y - 0.1, p.z + Math.sin(k) * 0.08)));
  return g;
}
function pole(){
  const g = new THREE.Group();
  g.add(at(cyl(0.04, 0.05, 2.1, 0x9aa0ad, 6), 0, 1.05, 0));
  g.add(at(box(0.6, 0.05, 0.05, 0x9aa0ad, false), 0, 1.95, 0));
  return g;
}
function wire(a, b, sag = 0.35){
  const m = a.clone().add(b).multiplyScalar(0.5); m.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, m, b);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.012, 4), basic(0x22252e));
}
function gerobakBakso(){
  const g = new THREE.Group();
  g.add(at(box(0.8, 0.45, 0.45, 0x2f6fd6), 0, 0.42, 0));
  g.add(at(box(0.8, 0.12, 0.45, 0xffffff, false), 0, 0.5, 0.005));
  [-1, 1].forEach(m => { const w = ol(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 14), lam(0x333333)), 1.1); w.rotation.x = Math.PI / 2; g.add(at(w, -0.15, 0.17, m * 0.26)); });
  g.add(at(cyl(0.015, 0.015, 0.7, 0xcccccc), 0.15, 0.95, 0));
  const um = ol(new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.25, 8), lam(0xe8263c)), 1.06);
  g.add(at(um, 0.15, 1.35, 0));
  g.add(at(cyl(0.12, 0.1, 0.18, 0xd0d0d0), 0.25, 0.75, 0));                      // panci
  return g;
}
function cloud(){
  const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555555 });
  const n = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++){
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.5 + Math.random() * 0.4, 12, 8), m);
    s.position.set(i * 0.6 - n * 0.3, Math.random() * 0.25, (Math.random() - 0.5) * 0.4); s.scale.y = 0.7; g.add(s);
  }
  return g;
}
function bush(c = 0x34b467){
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) g.add(at(ol(new THREE.Mesh(new THREE.SphereGeometry(0.22 - i * 0.03, 10, 8), lam(c)), 1.08), i * 0.2 - 0.2, 0.15, (i % 2) * 0.1));
  return g;
}


// ── judul: papan reklame "Tangga Rezeki by Yuyun" ──
function canvasTex(w, h, paint){
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // reset state kanvas tiap gambar ulang (textAlign dll. dari gambar sebelumnya bisa terbawa)
  const draw = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineWidth = 1; paint(g, w, h); tex.needsUpdate = true; };
  draw();
  document.fonts && document.fonts.load('900 100px Nunito').then(draw).catch(() => {});
  return tex;
}
function logoDice(g, x, y, s, rot = -0.14){
  g.save(); g.translate(x + s / 2, y + s / 2); g.rotate(rot);
  const h = s / 2, r = s * 0.2;
  g.fillStyle = '#1d2340'; g.beginPath(); g.roundRect(-h, -h + s * 0.08, s, s, r); g.fill();         // bayangan
  g.save(); g.beginPath(); g.roundRect(-h, -h, s, s, r); g.clip();
  g.fillStyle = '#e8263c'; g.fillRect(-h, -h, s, s / 2);
  g.fillStyle = '#ffffff'; g.fillRect(-h, 0, s, s / 2);
  g.restore();
  g.lineWidth = s * 0.07; g.strokeStyle = '#1d2340'; g.beginPath(); g.roundRect(-h, -h, s, s, r); g.stroke();
  g.fillStyle = '#1d2340';
  [[-0.22, -0.22], [0.22, 0.22]].forEach(([a, b]) => { g.beginPath(); g.arc(a * s, b * s, s * 0.1, 0, Math.PI * 2); g.fill(); });
  g.restore();
}
function titleBoard(){
  const W = 6.4, H = 2.5, g = new THREE.Group();
  const tex = canvasTex(1280, 500, (c, w, h) => {
    c.fillStyle = '#1d2340'; c.beginPath(); c.roundRect(0, 0, w, h, 70); c.fill();
    c.fillStyle = '#fffaf0'; c.beginPath(); c.roundRect(16, 16, w - 32, h - 32, 56); c.fill();
    // garis-garis tipis ala kertas
    c.strokeStyle = '#f1e2bf'; c.lineWidth = 4;
    for (let y = 70; y < h - 40; y += 46){ c.beginPath(); c.moveTo(60, y); c.lineTo(w - 60, y); c.stroke(); }
    logoDice(c, 70, 105, 250);
    c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const word = (txt, x, y, size, fill) => {
      c.font = `900 ${size}px Nunito, sans-serif`;
      c.lineWidth = size * 0.13; c.strokeStyle = '#1d2340'; c.strokeText(txt, x, y + size * 0.06);
      c.strokeText(txt, x, y); c.fillStyle = fill; c.fillText(txt, x, y);
    };
    word('Tangga', 380, 215, 150, '#FF4B59');
    word('Rezeki', 380, 370, 150, '#24B988');
    c.font = '900 56px Nunito, sans-serif'; c.fillStyle = '#5a6286'; c.textAlign = 'right';
    c.fillText('by Yuyun', w - 70, h - 62);
  });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.16), [
    lam(0x1d2340), lam(0x1d2340), lam(0x1d2340), lam(0x1d2340),
    new THREE.MeshBasicMaterial({ map: tex }), lam(0x2b3a67)]);
  panel.position.y = 1.9 + H / 2; panel.castShadow = true;
  g.add(panel);
  [-1, 1].forEach(m => {
    const leg = ol(cyl(0.11, 0.13, 2.0, 0x8a5a2b, 8), 1.2); leg.position.set(m * W * 0.32, 1.0, -0.05); g.add(leg);
  });
  // lampu sorot kecil di atas papan
  [-1, 0, 1].forEach(m => { const l = ol(new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), basic(0xfff1a8)), 1.3); l.position.set(m * 2, 1.9 + H + 0.1, 0.12); g.add(l); });
  return g;
}

// ── dunia ──
// Semua jarak dihitung dari setengah-lebar papan ex = cols/2, ez = rows/2 (papan 100: 5 × 5, sama dengan preview).
// Titik preview (x, z) di luar papan digeser keluar sebesar (ex − 5, ez − 5) → `out(x, z)`.
export function buildWorld(scene, board, tileXZ){
  const upd = [], detail = [];
  const G = -0.35;                                                               // permukaan tanah
  const ex = board.cols / 2, ez = board.rows / 2;
  const out = (x, z) => [x + Math.sign(x) * (ex - 5), z + Math.sign(z) * (ez - 5)];
  const phases = board.phases;

  // pulau rumput (lonjong untuk papan lebar)
  const Rx = ex + 11, Rz = ez + 11;
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(16, 15.5, 0.8, 64), lam(0x8fd679));
  ground.scale.set(Rx / 16, 1, Rz / 16);
  ground.position.y = G - 0.4; ground.receiveShadow = true; scene.add(ground);
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(15.5, 14.5, 1.0, 64), lam(0xc49a63));
  edge.scale.set(Rx / 16, 1, Rz / 16);
  edge.position.y = G - 1.3; scene.add(edge);

  // jalan kotak bersudut bulat: tepi dalam di hx/hz (bingkai papan di ex+0,75), sudut tetap bulat dan tidak memotong bingkai
  const RW = 0.55, RC = 1.65, hx = ex + 1.35, hz = ez + 1.35;
  const LX = hx + RW, LZ = hz + RW;                                              // garis tengah jalan
  const lane = rrPath(LX, LZ, RC);
  const roadShape = rrShape(LX + RW, LZ + RW, RC + RW); roadShape.holes.push(rrShape(hx, hz, RC - RW, true));
  const road = new THREE.Mesh(new THREE.ShapeGeometry(roadShape, 24), lam(0x8e93a3));
  road.rotation.x = -Math.PI / 2; road.position.y = G + 0.01; road.receiveShadow = true; scene.add(road);
  const dashes = Math.round(lane.L / 0.63);
  for (let i = 0; i < dashes; i++){
    const q = lane.at(i / dashes * lane.L), d = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.07), basic(0xffffff));
    d.rotation.x = -Math.PI / 2; d.rotation.z = Math.atan2(-q.tz, q.tx);
    d.position.set(q.x, G + 0.02, q.z); scene.add(d);
  }

  // ── bangunan per fase, berurutan: sisi kiri (depan → belakang), sisi belakang (kiri → kanan), sisi kanan (belakang → depan).
  // Sisi depan dibiarkan kosong supaya tidak menutupi papan dari kamera.
  const N = phases.length, nL = Math.min(3, N), nR = N >= 10 ? 2 : N > nL ? 1 : 0, nB = N - nL - nR;
  const SX = ex + 4, SZ = ez + 4;                                                // garis bangunan (preview: ±9)
  const slots = [];
  [0.84, 0.18, -0.56].slice(0, nL).forEach(f => slots.push({ x: -SX, z: f * ez, ry: Math.PI / 2, side: 'L' }));
  // sisi belakang: bangunan + papan reklame judul (reklame di slot ke-ceil(2·nB/3), sedikit lebih ke belakang)
  const bbAt = Math.ceil(nB * 2 / 3), items = nB + 1;
  const xa = -ex - 0.4, xb = ex - 2.4 + (items - 3) * 0.5, step = items > 1 ? (xb - xa) / (items - 1) : 0;
  let billboardX = xb;
  for (let k = 0; k < items; k++){
    const x = xa + k * step;
    if (k === bbAt) billboardX = x; else slots.push({ x, z: -SZ, ry: 0, side: 'B' });
  }
  [-0.92, -0.2].slice(0, nR).forEach(f => slots.push({ x: SX, z: f * ez, ry: -Math.PI / 2, side: 'R' }));

  phases.forEach((ph, i) => {
    const info = BUILDINGS[ph.building] || { name: ph.building, make: () => house(1.4, 1.1, 0.8, 0xffffff, 0x5a6286) };
    const s = slots[i], g = info.make(), back = info.back || 0;
    const x = s.x + (s.side === 'L' ? -back : s.side === 'R' ? back : 0), z = s.z + (s.side === 'B' ? -back : 0);
    g.userData.tip = `${info.name} · fase ${ph.name} (petak ${ph.from}–${ph.to})`;
    at(g, x, G, z, s.ry); scene.add(shadows(g));
    const box3 = new THREE.Box3().setFromObject(g);
    const sg = sign(ph.building, ph.color); sg.position.set(x, box3.max.y + 0.45, z); scene.add(sg);
    g.traverse(o => {
      if (o.userData.flag || o.userData.rock || o.userData.swing) o.userData.anim = true;   // tidak digabung (merge3d)
      if (o.userData.flag) upd.push(t => { o.rotation.y = Math.sin(t * 2.2) * 0.25; });
      if (o.userData.rock) upd.push(t => { o.rotation.x = Math.sin(t * 1.6) * 0.15; });
      if (o.userData.swing) upd.push(t => { o.rotation.z = Math.sin(t * 1.8) * 0.35; });
    });
  });

  // pohon kelapa & semak (di luar jalan); papan lebar dapat pohon tambahan di sisi depan & belakang
  const palms = [[10.5, 3], [12.6, -6], [11.8, -9], [6, 10.5], [1, 11.6], [-4, 11], [-11.5, 7.5], [-11.8, -6.5], [-8, -11.5], [11, 8], [-12.4, 3.2]].map(([x, z]) => out(x, z));
  if (nR === 2) palms[0][1] += 3.2;                                              // beri tempat bangunan kanan kedua
  for (let x = -ex + 3; x < ex - 3; x += 5) if (Math.abs(x) > 3) palms.push([x + 1.2, ez + 6.4]);
  palms.forEach(([x, z]) => scene.add(shadows(at(palm(1.5 + Math.random() * 0.8), x, G, z))));
  for (let i = 0; i < 18 + (board.cols - 10) * 2; i++){
    const a = Math.random() * Math.PI * 2, r = 4.9 + Math.random() * 4.8;
    const bu = shadows(at(bush(), Math.cos(a) * (ex + r), G, Math.sin(a) * (ez + r))); scene.add(bu); detail.push(bu);
  }

  // rumah kampung warna-warni di depan (rendah)
  const houses = [[10.8, 0.2, 0xffd166, 0xd9483b], [9.4, 9.2, 0x9ad0f5, 0x2b3a67], [3.5, 11.2, 0xf6a6c1, 0x7a3b69], [-1.8, 12, 0xb7e4a0, 0x996633], [12.3, 5.2, 0xffffff, 0x2f6fd6]]
    .map(([x, z, w, r]) => [...out(x, z), w, r]);
  if (nR === 2) houses[0][1] += 2.8;
  houses.forEach(([x, z, w, r]) => { const h = house(1.1, 0.9, 0.6, w, r); at(h, x, G, z, Math.atan2(-x, -z)); scene.add(shadows(h)); });

  // tiang listrik + kabel kusut
  const poles = [];
  const poleLane = rrPath(LX + 1.15, LZ + 1.15, RC + 1.15), nPoles = Math.round(poleLane.L / 4.4);
  for (let i = 0; i < nPoles; i++){
    const q = poleLane.at((i + 0.5) / nPoles * poleLane.L), p = pole();
    at(p, q.x, G, q.z, Math.atan2(q.tx, q.tz)); scene.add(shadows(p)); poles.push(p);   // palang tegak lurus jalan
  }
  poles.forEach((p, i) => {
    const q = poles[(i + 1) % poles.length];
    [-0.25, 0.25, 0].forEach((o, k) => {
      const a = p.localToWorld(new THREE.Vector3(o, 1.95, 0)), b = q.localToWorld(new THREE.Vector3(o, 1.95, 0));
      const w = wire(a.setY(G + 1.95), b.setY(G + 1.95), 0.25 + k * 0.12); scene.add(w); detail.push(w);
    });
  });

  // gerobak bakso keliling di jalan
  const cart = gerobakBakso(); cart.userData.anim = true; cart.userData.tip = 'Gerobak bakso keliling. Cuma hiasan, tapi bikin lapar 🍜'; scene.add(shadows(cart));
  upd.push(t => { const q = lane.at(t * 0.5); cart.position.set(q.x + q.tz * 0.25, G, q.z - q.tx * 0.25); cart.rotation.y = Math.atan2(q.tx, q.tz); });

  // bendera merah putih di sudut depan
  [[ex + 2.6, ez + 2.6], [-ex - 2.7, ez + 2.7]].forEach(([x, z]) => {
    const f = flagPole(1.4); at(f, x, G, z); scene.add(shadows(f));
    f.traverse(o => { if (o.userData.flag) o.userData.anim = true; if (o.userData.flag) upd.push(t => { o.rotation.y = Math.sin(t * 2.5 + x) * 0.3; }); });
  });

  // awan
  const clouds = [], cw = Rx + 2;
  for (let i = 0; i < 7 + Math.round((board.cols - 10) / 2); i++){ const c = cloud(); c.position.set(-cw + i * 5, 7.5 + Math.random() * 2.5, -ez - 12 + Math.random() * 5); c.scale.setScalar(0.8 + Math.random() * 0.6); c.userData.anim = true; scene.add(c); clouds.push(c); detail.push(c); }
  upd.push((t, dt) => clouds.forEach((c, i) => { c.position.x += dt * (0.25 + i * 0.03); if (c.position.x > cw) c.position.x = -cw; }));

  // ── hiasan petak khusus ──
  const cardMat = [lam(0x9658F7), lam(0xffffff), lam(0x24B988)];
  board.jurus.forEach((n, k) => {
    const g = new THREE.Group(), c = tileXZ(n);
    g.userData.tile = n;
    for (let i = 0; i < 3; i++){ const card = ol(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.025, 0.42), cardMat[i]), [1.08, 1.6, 1.06]); card.position.y = i * 0.045; card.rotation.y = (i - 1) * 0.25; g.add(card); }
    g.position.set(c.x + 0.24, c.y + 0.02, c.z - 0.24);
    g.children[2].userData.anim = true;                               // kartu teratas naik-turun
    shadows(g); scene.add(g);
    upd.push(t => { g.children[2].position.y = 0.09 + Math.max(0, Math.sin(t * 2 + k)) * 0.06; });
  });
  const qTex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    g.font = '900 120px Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 16; g.strokeStyle = '#1d2340'; g.strokeText('?', 64, 70); g.fillStyle = '#F6B51E'; g.fillText('?', 64, 70);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  board.nasib.forEach((n, k) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: qTex })), c = tileXZ(n);
    s.userData.tile = n;
    s.scale.set(0.42, 0.42, 1); scene.add(s);
    upd.push(t => { s.position.set(c.x + 0.22, c.y + 0.55 + Math.sin(t * 2.4 + k) * 0.08, c.z - 0.22); });
  });

  // judul: papan reklame di belakang, di celah deretan bangunan belakang; sedikit lebih besar untuk papan lebar
  const tb = titleBoard();
  tb.position.set(billboardX, G, -ez - 6.4); tb.rotation.y = 0.42 * camAzimuth(board) / (Math.PI / 4); tb.scale.setScalar(0.7 * (1 + (board.cols - 10) * 0.03));
  tb.userData.tip = 'Tangga Rezeki by Yuyun'; scene.add(tb);

  // gapura PENSIUN di petak terakhir
  const cEnd = tileXZ(board.size), gap = new THREE.Group();
  [-1, 1].forEach(m => gap.add(at(box(0.14, 1.1, 0.14, 0xe8263c), m * 0.42, 0.55, 0)));
  gap.add(at(box(1.05, 0.12, 0.18, 0xffffff), 0, 1.14, 0));
  const gs = sign('PENSIUN', '#ffffff', '#e8263c', 1.0); gs.position.set(0, 1.42, 0); gap.add(gs);
  gap.position.set(cEnd.x, cEnd.y, cEnd.z - 0.05);
  gap.rotation.y = camAzimuth(board);                                  // menghadap kamera
  gap.userData.tile = board.size;
  shadows(gap); scene.add(gap);

  let last = performance.now();
  return { detail, update: () => { const now = performance.now(), t = now / 1000, dt = Math.min(0.1, (now - last) / 1000); last = now; upd.forEach(f => f(t, dt)); } };
}

// sudut kamera dari sumbu +z: papan 100 = 45° (diagonal seperti preview); papan lebar dilihat lebih dari depan
// supaya 20 × 10 tetap muat di layar 16:9. Dipakai board3d (kamera) dan reklame judul (menghadap kamera).
export function camAzimuth(board){ return Math.PI / 4 * board.rows / board.cols; }
