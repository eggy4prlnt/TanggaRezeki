// Tampilan Tanda Tangan Asli: contoh di atas, 4 pilihan; garis halus (Catmull-Rom → kurva Bézier) dari titik soal.
import { SIG } from '../../core/audit/tanda-tangan.js';
import { pickControls } from './common.js';

export function sigPath(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d;
}
const svg = (pts, cls = '') => `<svg class="au-sig ${cls}" viewBox="0 0 ${SIG.w} ${SIG.h}" aria-hidden="true">
  <line x1="10" x2="${SIG.w - 10}" y1="${SIG.h - 10}" y2="${SIG.h - 10}" stroke="#c9cede" stroke-width="2" stroke-dasharray="6 5"/>
  <path d="${sigPath(pts)}" fill="none" stroke="#2741a8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function render(root, q, api) {
  root.innerHTML = `<div class="au-sample stick"><small>Contoh asli</small>${svg(q.sample)}</div><div class="au-opts au-sigs"></div>`;
  const box = root.querySelector('.au-sigs');
  const els = q.options.map((pts, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'stick au-opt au-sigopt'; b.dataset.i = i; b.disabled = !api.interactive;
    b.innerHTML = `<span class="au-letter">${'ABCD'[i]}</span>${svg(pts)}`;
    b.setAttribute('aria-label', `Tanda tangan ${'ABCD'[i]}`);
    b.onclick = () => { if (!b.disabled) api.pick(i); };
    box.appendChild(b);
    return b;
  });
  return pickControls(els, api);
}
