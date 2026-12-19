// Tampilan Ingat Stempel: 4 dokumen dengan stempel, ditutup setelah waktu hafalan; lalu ketuk yang tadi LUNAS.
import { esc } from '../describe.js';
import { pickControls } from './common.js';

export function render(root, q, api) {
  root.innerHTML = '<div class="au-docs"></div>';
  const box = root.firstChild;
  const els = q.docs.map((d, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'stick au-opt au-doc'; b.dataset.i = i; b.disabled = true;
    b.style.setProperty('--bg', d.color);
    b.innerHTML = `<span class="au-docic">📄</span><b>${esc(d.title)}</b><span class="au-stamp${d.stamp === 'LUNAS' ? ' ok' : ''}">${esc(d.stamp)}</span>
      <span class="au-cover">❓</span>`;
    b.onclick = () => { if (!b.disabled) api.pick(i); };
    box.appendChild(b);
    return b;
  });
  const base = pickControls(els, api);
  return {
    ...base,
    cover() { box.classList.add('covered'); },
    reveal(given, ans) { box.classList.remove('covered'); base.reveal(given, ans); },
  };
}
