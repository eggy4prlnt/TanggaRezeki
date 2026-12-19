// Tampilan Cek Kuitansi: daftar kuitansi + 4 pilihan total.
import { rp } from '../../core/audit/rng.js';
import { esc } from '../describe.js';
import { choiceButtons } from './common.js';

export function render(root, q, api) {
  root.innerHTML = `<div class="au-receipts">${q.items.map(it => `<div class="au-rc stick"><span>${esc(it.name)}</span><b>${rp(it.amt)}</b></div>`).join('')}
    <div class="au-sum">TOTAL = ?</div></div><div class="au-opts"></div>`;
  return choiceButtons(root.querySelector('.au-opts'), q.labels, api);
}
