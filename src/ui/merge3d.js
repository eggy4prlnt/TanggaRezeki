// merge3d.js — gabungkan hiasan statis jadi sedikit draw call (semua level grafis, R30).
// Mesh statis di bawah `root` dikelompokkan per (material, bayangan, detail) lalu digabung jadi satu mesh per kelompok.
// Yang tidak digabung: objek bertanda userData.anim (dan turunannya), material bertekstur/array/transparan, sprite,
// dan mesh yang induknya punya turunan tak tergabung. Mesh asli disembunyikan; anak langsung `root` yang seluruhnya
// tergabung dipindah ke grup "hantu" di luar scene, hanya untuk raycast keterangan (userData.tile / tip tetap bekerja).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const matKey = m => [m.type, m.color?.getHex(), m.emissive?.getHex() ?? '', m.side, m.vertexColors ? 1 : 0].join('|');
const simpleMat = m => !Array.isArray(m) && !m.map && !m.transparent && (m.isMeshLambertMaterial || m.isMeshBasicMaterial);

// detailSet: objek "detail" (disembunyikan di grafis Rendah); hasil gabungannya dikembalikan di `detail`.
export function mergeStatic(root, detailSet = new Set()){
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  const full = new Map();                          // objek → seluruh subpohonnya bisa digabung?
  const walk = (o, blocked) => {
    blocked = blocked || !!o.userData.anim || !o.visible;
    let ok = !blocked;
    if (o.isSprite || o.isPoints || o.isLine) ok = false;
    if (o.isMesh){
      ok = ok && simpleMat(o.material) && !!o.geometry.attributes.normal && (!o.material.vertexColors || !!o.geometry.attributes.color);
      if (ok){ m.multiplyMatrices(inv, o.matrixWorld); ok = m.determinant() > 0; }
    }
    for (const c of o.children) ok = walk(c, blocked) && ok;
    full.set(o, ok);
    return ok;
  };
  const isDetail = o => { for (let p = o; p && p !== root; p = p.parent) if (detailSet.has(p)) return true; return false; };
  root.children.forEach(c => walk(c, false));

  const buckets = new Map(), tops = new Set();
  const collect = (o, detail) => o.traverse(x => {
    if (!x.isMesh) return;
    const k = matKey(x.material) + '|' + (x.castShadow ? 1 : 0) + (x.receiveShadow ? 1 : 0) + '|' + (detail ? 1 : 0);
    let b = buckets.get(k);
    if (!b) buckets.set(k, b = { mat: x.material, cast: x.castShadow, recv: x.receiveShadow, detail, geos: [] });
    const src = x.geometry.index ? x.geometry.toNonIndexed() : x.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position.clone());
    g.setAttribute('normal', src.attributes.normal.clone());
    if (x.material.vertexColors) g.setAttribute('color', src.attributes.color.clone());
    g.applyMatrix4(m.multiplyMatrices(inv, x.matrixWorld));
    b.geos.push(g);
    if (src !== x.geometry) src.dispose();
  });
  // mesh tergabung teratas: mesh dengan subpohon penuh yang induknya bukan mesh tergabung
  root.traverse(o => {
    if (o.isMesh && full.get(o) && !(o.parent?.isMesh && full.get(o.parent))){ collect(o, isDetail(o)); tops.add(o); }
  });

  const meshes = [], detail = [];
  for (const b of buckets.values()){
    // vertexColors: hanya geometri yang memang punya warna (semua dalam kelompok ini)
    const geo = mergeGeometries(b.geos, false);
    b.geos.forEach(g => g.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
    mesh.raycast = () => {};                        // keterangan memakai objek asli di grup hantu
    mesh.userData.merged = true;
    root.add(mesh); meshes.push(mesh);
    if (b.detail) detail.push(mesh);
  }
  tops.forEach(o => { o.visible = false; });
  const ghost = new THREE.Group(), moved = new Set();
  [...root.children].forEach(c => { if (full.get(c)){ moved.add(c); ghost.add(c); } });   // root di titik asal: posisi dunia sama
  ghost.updateMatrixWorld(true);
  // objek yang sudah tergabung (asli) — pemanggil membuangnya dari daftar visibilitas sendiri
  const merged = o => tops.has(o) || moved.has(o);
  return { ghost, meshes, detail, merged };
}
