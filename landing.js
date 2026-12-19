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
