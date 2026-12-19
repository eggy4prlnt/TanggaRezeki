// Tampilan Urutkan Nominal: ketuk 4 nominal dari terkecil; tiap ketukan diberi nomor (terlihat langsung oleh semua lewat
// LIVE). Ketukan ke-4 mengirim jawaban. "Ulang" menghapus ketukan.
import { esc } from '../describe.js';

export function render(root, q, api) {
  let picks = [];
  root.innerHTML = `<div class="au-opts au-urut"></div><div class="au-row"><span class="au-hint">Kecil → besar</span>
    <button type="button" class="stick sm au-reset">↺ Ulang</button></div>`;
  const box = root.querySelector('.au-urut'), reset = root.querySelector('.au-reset');
  const els = q.labels.map((l, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'stick au-opt'; b.dataset.i = i; b.disabled = !api.interactive;
    b.innerHTML = `<i class="au-badge"></i>${esc(l)}`;
    b.onclick = () => {
      if (b.disabled || picks.includes(i)) return;
      picks.push(i);
      draw(picks);
      api.live(picks);
      if (picks.length === q.labels.length) api.pick([...picks]);
    };
    box.appendChild(b);
    return b;
  });
  reset.hidden = !api.interactive;
  reset.onclick = () => { if (reset.disabled) return; picks = []; draw(picks); api.live(picks); };
  function draw(p) {
    els.forEach((b, i) => {
      const k = p.indexOf(i);
      b.classList.toggle('live', k >= 0);
      b.querySelector('.au-badge').textContent = k >= 0 ? String(k + 1) : '';
    });
  }
  return {
    enable(on) { els.forEach(b => { b.disabled = !on || !api.interactive; }); reset.disabled = !on; },
    showLive(p) { draw(p ?? []); },
    reveal(given, ans) {
      reset.hidden = true;
      draw(Array.isArray(given) ? given : []);
      els.forEach((b, i) => {
        b.disabled = true;
        const right = Array.isArray(given) && given.indexOf(i) === ans.indexOf(i);
        b.classList.toggle('right', !!given && right);
        b.classList.toggle('wrong', !!given && !right);
        b.title = `urutan benar: ${ans.indexOf(i) + 1}`;
        b.insertAdjacentHTML('beforeend', `<small class="au-true">#${ans.indexOf(i) + 1}</small>`);
      });
    },
  };
}
