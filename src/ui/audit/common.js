// common.js — potongan tampilan bersama minigame Audit: tombol pilihan dan penandaan jawaban.
// Tiap renderer mengembalikan { enable(on), showLive(picks), reveal(given, ans), uncover() } (semua opsional).
export function choiceButtons(box, labels, api, { cls = '' } = {}) {
  const btns = labels.map((html, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `stick au-opt ${cls}`; b.innerHTML = html; b.dataset.i = i;
    b.disabled = !api.interactive;
    b.onclick = () => { if (!b.disabled) api.pick(i); };
    box.appendChild(b);
    return b;
  });
  return pickControls(btns, api);
}

// Kontrol standar untuk minigame "pilih satu": tombol-tombol `els` (indeks = jawaban).
export function pickControls(els, api) {
  return {
    enable(on) { els.forEach(b => { b.disabled = !on || !api.interactive; }); },
    showLive(picks) { els.forEach((b, i) => b.classList.toggle('live', picks?.includes(i))); },
    reveal(given, ans) {
      els.forEach((b, i) => {
        b.disabled = true;
        b.classList.toggle('right', i === ans);
        b.classList.toggle('wrong', i === given && given !== ans);
        b.classList.toggle('given', i === given);
      });
    },
  };
}
