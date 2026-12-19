// landing.js — form "Gabung pakai kode" di halaman depan: rapikan kode (huruf besar, hanya alfabet kode room)
// lalu buka main.html?room=KODE. Tanpa JS, form tetap terkirim biasa ke main.html?room=… (game ikut membersihkan kodenya).
(function () {
  var ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sama dengan src/net/protocol.js (tanpa I, O, 0, 1)
  var form = document.getElementById('joinForm');
  var input = document.getElementById('joinCode');
  var msg = document.getElementById('joinMsg');
  var hint = msg.textContent;
  var clean = function (t) { return String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };

  input.addEventListener('input', function () {
    var v = clean(input.value).slice(0, 6);
    if (v !== input.value) input.value = v;
    input.removeAttribute('aria-invalid');
    msg.classList.remove('bad');
    msg.textContent = hint;
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var c = clean(input.value);
    var ok = c.length === 6 && c.split('').every(function (ch) { return ALPHABET.indexOf(ch) >= 0; });
    if (!ok) {
      msg.textContent = c.length !== 6
        ? 'Kodenya 6 karakter, contoh: ABC234.'
        : 'Kode room tidak memakai huruf I, O atau angka 0, 1. Cek lagi ya.';
      msg.classList.add('bad');
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    location.href = 'main.html?room=' + c;
  });
})();

// Lightbox screenshot (R32): klik/Enter/Spasi pada gambar → tampil besar dengan keterangan; ✕, klik latar, atau Esc
// menutup; ←/→ (tombol atau keyboard) pindah gambar. Fokus masuk ke lightbox dan kembali ke gambar asal; halaman
// tidak bisa digulir selama terbuka. Tanpa JS, gambar tetap gambar biasa.
(function () {
  var figs = [].slice.call(document.querySelectorAll('figure[data-zoom]'));
  if (!figs.length) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var items = figs.map(function (fig, i) {
    var img = fig.querySelector('img');
    var cap = fig.querySelector('figcaption');
    var title = fig.getAttribute('data-title') || (cap && cap.querySelector('b') ? cap.querySelector('b').textContent : '');
    var text = fig.getAttribute('data-caption') || (cap ? cap.textContent.replace(title, '').trim() : img.alt);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'zoom';
    btn.setAttribute('aria-label', 'Perbesar gambar: ' + (title ? title + '. ' : '') + text);
    img.parentNode.insertBefore(btn, img);
    btn.appendChild(img);
    btn.addEventListener('click', function () { open(i); });
    return { btn: btn, img: img, title: title, text: text };
  });

  var box = document.createElement('div');
  box.className = 'lb';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'lbTitle');
  box.innerHTML =
    '<figure class="lb-fig">' +
      '<img class="lb-img" alt="">' +
      '<figcaption class="lb-cap"><b id="lbTitle"></b> <span></span> <small class="lb-count"></small></figcaption>' +
    '</figure>' +
    '<button type="button" class="lb-btn lb-close" aria-label="Tutup">✕</button>' +
    '<button type="button" class="lb-btn lb-prev" aria-label="Gambar sebelumnya">←</button>' +
    '<button type="button" class="lb-btn lb-next" aria-label="Gambar berikutnya">→</button>';
  document.body.appendChild(box);
  var bImg = box.querySelector('.lb-img'), bTitle = box.querySelector('#lbTitle'), bText = box.querySelector('.lb-cap span'),
    bCount = box.querySelector('.lb-count'), bFig = box.querySelector('.lb-fig'),
    bClose = box.querySelector('.lb-close'), bPrev = box.querySelector('.lb-prev'), bNext = box.querySelector('.lb-next');
  var cur = -1;

  function show(i) {
    cur = (i + items.length) % items.length;
    var it = items[cur];
    bImg.src = it.img.currentSrc || it.img.src;
    bImg.alt = it.img.alt;
    bImg.width = it.img.naturalWidth || it.img.width;
    bImg.height = it.img.naturalHeight || it.img.height;
    bTitle.textContent = it.title;
    bText.textContent = it.text;
    bCount.textContent = (cur + 1) + ' / ' + items.length;
  }
  function open(i) {
    show(i);
    box.hidden = false;
    var sw = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.add('lb-open');
    if (sw > 0) document.documentElement.style.paddingRight = sw + 'px';
    // Zoom dari posisi gambar kecil ke tengah layar (FLIP).
    if (!reduce && bFig.animate) {
      var from = items[cur].img.getBoundingClientRect(), to = bImg.getBoundingClientRect();
      if (to.width) {
        var dx = (from.left + from.width / 2) - (to.left + to.width / 2), dy = (from.top + from.height / 2) - (to.top + to.height / 2);
        var s = from.width / to.width;
        bImg.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' }, { transform: 'none' }],
          { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' });
        box.animate([{ backgroundColor: 'rgba(16,20,40,0)' }, { backgroundColor: 'rgba(16,20,40,.82)' }], { duration: 220 });
        box.querySelector('.lb-cap').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
      }
    }
    bClose.focus();
  }
  function close() {
    if (box.hidden) return;
    box.hidden = true;
    document.documentElement.classList.remove('lb-open');
    document.documentElement.style.paddingRight = '';
    items[cur].btn.focus();
  }
  bClose.addEventListener('click', close);
  bPrev.addEventListener('click', function () { show(cur - 1); });
  bNext.addEventListener('click', function () { show(cur + 1); });
  box.addEventListener('click', function (e) { if (e.target === box || e.target === bFig) close(); });
  document.addEventListener('keydown', function (e) {
    if (box.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1); }
    else if (e.key === 'Tab') {        // fokus tetap di dalam lightbox
      var f = [bClose, bPrev, bNext], k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });
})();
