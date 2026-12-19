// prefs.js — pengaturan pribadi pemain (bukan pengaturan room): audio, grafis, kecepatan, tampilan.
// Tersimpan di localStorage 'tr.prefs.v1'. Disalin dari preview/settings.js.
import * as B from './board3d.js';
import * as SFX from './sfx.js';

const KEY = 'tr.prefs.v1';
const DEF = {
  music: true, musicVol: 60,
  sfx: true, sfxVol: 80,
  quality: 'high',          // low | medium | high
  speed: 'normal',          // normal | fast
  names: true,              // nama di atas bidak
  chat: true,               // balon obrolan bot
  shake: true,              // guncangan kamera
};
export const cfg = { ...DEF, ...(() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch(e){ return {}; } })() };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch(e){} };

export const speed = () => cfg.speed === 'fast' ? 0.55 : 1;
let onChange = () => {};
export function onApply(f){ onChange = f; }

export function apply(){
  SFX.setMusicVol(cfg.musicVol / 100); SFX.setSfxVol(cfg.sfxVol / 100);
  SFX.setSfx(cfg.sfx); SFX.setMusic(cfg.music);
  B.setQuality(cfg.quality);
  document.body.classList.toggle('lowfx', cfg.quality === 'low');   // efek CSS berat (blur, denyut) mati
  B.setSpeed(speed());
  B.setShake(cfg.shake);
  onChange(cfg);
}

// ── panel ──
// antialias hanya bisa diubah saat halaman dimuat: pemain diberi tahu kalau perlu muat ulang
const bootAA = cfg.quality !== 'low';
const QUAL = [['low', 'Rendah', 'Paling enteng: tanpa bayangan, resolusi dikurangi, hiasan diam, gambar diperbarui seperlunya.'],
              ['medium', 'Sedang', 'Bayangan biasa, dekorasi lengkap.'],
              ['high', 'Tinggi', 'Bayangan halus, resolusi penuh.']];
const SPD = [['normal', 'Normal'], ['fast', 'Cepat']];

const root = document.createElement('div');
root.id = 'settings'; root.className = 'hidden';
document.body.appendChild(root);

function seg(name, opts, val){
  return `<div class="seg" data-k="${name}">${opts.map(([v, l]) => `<button class="${v === val ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
}
function tog(name, label, sub){
  return `<label class="tog"><span><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>
    <input type="checkbox" data-k="${name}" ${cfg[name] ? 'checked' : ''}><i></i></label>`;
}
function slider(name, on){
  return `<input type="range" min="0" max="100" step="5" value="${cfg[name]}" data-k="${name}" ${on ? '' : 'disabled'}>`;
}
function render(){
  const q = QUAL.find(x => x[0] === cfg.quality);
  root.innerHTML = `<div class="sbox stick">
    <div class="shead"><h2>⚙️ Pengaturan</h2><button class="stick sm" id="sClose" aria-label="Tutup">✕</button></div>
    <section><h3>Suara</h3>
      ${tog('music', 'Musik latar')}<div class="sl">🎵 ${slider('musicVol', cfg.music)}<em>${cfg.musicVol}%</em></div>
      ${tog('sfx', 'Efek suara')}<div class="sl">🔊 ${slider('sfxVol', cfg.sfx)}<em>${cfg.sfxVol}%</em></div>
    </section>
    <section><h3>Grafis</h3>
      ${seg('quality', QUAL, cfg.quality)}<p class="note">${q[2]}${(cfg.quality === 'low') === bootAA ? ' <b>Muat ulang halaman</b> supaya penghalusan tepi (antialias) ikut ' + (bootAA ? 'mati' : 'nyala') + '.' : ''}</p>
      ${tog('shake', 'Guncangan kamera', 'Saat kena ular, santet, dan jebakan')}
    </section>
    <section><h3>Permainan</h3>
      <div class="row2"><b>Kecepatan animasi</b>${seg('speed', SPD, cfg.speed)}</div>
      ${tog('names', 'Nama di atas bidak')}
      ${tog('chat', 'Obrolan bot', 'Balon komentar bot di atas bidak')}
    </section>
    <button class="stick reset" id="sReset">Kembalikan ke bawaan</button>
  </div>`;
  root.querySelector('#sClose').onclick = close;
  root.querySelector('#sReset').onclick = () => { Object.assign(cfg, DEF); save(); apply(); render(); };
  root.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
    cfg[b.parentElement.dataset.k] = b.dataset.v; save(); apply(); render(); SFX.play('pop');
  });
  root.querySelectorAll('.tog input').forEach(i => i.onchange = () => { cfg[i.dataset.k] = i.checked; save(); apply(); render(); SFX.play('pop'); });
  root.querySelectorAll('input[type=range]').forEach(i => {
    i.oninput = () => { cfg[i.dataset.k] = +i.value; i.nextElementSibling.textContent = i.value + '%'; save(); apply(); };
    i.onchange = () => { if (i.dataset.k === 'sfxVol') SFX.play('good'); };
  });
}
export function open(){ SFX.unlock(); render(); root.classList.remove('hidden'); }
export function close(){ root.classList.add('hidden'); }
root.addEventListener('click', e => { if (e.target === root) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !root.classList.contains('hidden')) close(); });
