// Tampilan Kuitansi Palsu: 6 kuitansi (angka, terbilang, stempel); ketuk yang palsu.
import { rp } from '../../core/audit/rng.js';
import { esc } from '../describe.js';
import { pickControls } from './common.js';

export function render(root, q, api) {
  root.innerHTML = '<div class="au-grid6"></div>';
  const box = root.firstChild;
  const els = q.receipts.map((r, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'stick au-opt au-paper'; b.dataset.i = i; b.disabled = !api.interactive;
    b.innerHTML = `<small>${esc(r.name)}</small><b>${rp(r.amt)}</b><em>${esc(r.words)}</em><span class="au-stamp">${esc(r.stamp)}</span>`;
    b.onclick = () => { if (!b.disabled) api.pick(i); };
    box.appendChild(b);
    return b;
  });
  return pickControls(els, api);
}
