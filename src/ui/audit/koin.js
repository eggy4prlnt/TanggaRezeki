// Tampilan Hitung Koin: tumpukan koin (SVG) selama waktu hafalan, lalu ditutup; pilih jumlahnya.
import { BOX } from '../../core/audit/koin.js';
import { choiceButtons } from './common.js';

const FACE = [['#F6B51E', '500'], ['#e0e3ea', '100'], ['#f0c75e', '1K']];

export function render(root, q, api) {
  const coins = q.coins.map(c => {
    const [fill, t] = FACE[c.t];
    return `<g transform="translate(${c.x} ${c.y})"><circle r="${BOX.r}" cy="3" fill="#1d2340"/><circle r="${BOX.r}" fill="${fill}" stroke="#1d2340" stroke-width="3"/>
      <circle r="${BOX.r - 6}" fill="none" stroke="#1d2340" stroke-opacity=".35" stroke-width="2"/><text text-anchor="middle" dominant-baseline="central" class="au-ct">${t}</text></g>`;
  }).join('');
  root.innerHTML = `<div class="au-pile"><svg viewBox="-4 -4 ${BOX.w + 8} ${BOX.h + 12}" role="img" aria-label="Tumpukan koin">${coins}</svg>
    <div class="au-pilecover">🙈 Ditutup! Berapa koinnya?</div></div><div class="au-opts au-4"></div>`;
  const pile = root.querySelector('.au-pile');
  const ctl = choiceButtons(root.querySelector('.au-opts'), q.options.map(String), api);
  ctl.enable(false);
  return { ...ctl, cover() { pile.classList.add('covered'); }, reveal(g, a) { pile.classList.remove('covered'); ctl.reveal(g, a); } };
}
