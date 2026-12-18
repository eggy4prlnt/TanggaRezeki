// sfx.js — efek suara & musik latar, semuanya disintesis dengan WebAudio (tanpa berkas audio)
let ctx = null, master = null, sfxBus = null, musicBus = null;
let sfxOn = true, musicOn = true, musicTimer = null, sfxVol = 0.8, musicVol = 0.6;

function ac(){
  if (!ctx){
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol * 1.1; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = musicVol * 0.55; musicBus.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlock(){ ac(); }

function tone({ f = 440, f2 = null, type = 'sine', t = 0, dur = 0.15, vol = 0.3, bus = null, attack = 0.005 }){
  const c = ac(), o = c.createOscillator(), g = c.createGain(), at = c.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f, at);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  o.connect(g); g.connect(bus || sfxBus);
  o.start(at); o.stop(at + dur + 0.05);
}
function noise({ t = 0, dur = 0.1, vol = 0.3, freq = 2000, q = 1, type = 'bandpass', bus = null, f2 = null }){
  const c = ac(), len = Math.ceil(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), at = c.currentTime + t;
  s.buffer = buf; fl.type = type; fl.frequency.setValueAtTime(freq, at); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
  s.connect(fl); fl.connect(g); g.connect(bus || sfxBus);
  s.start(at); s.stop(at + dur + 0.02);
}

const SFX = {
  dice(){ for (let i = 0; i < 7; i++) noise({ t: i * 0.06 + Math.random() * 0.02, dur: 0.05, vol: 0.35, freq: 1800 + Math.random() * 1500, q: 4 }); },
  diceLand(){ noise({ dur: 0.12, vol: 0.5, freq: 900, q: 2 }); tone({ f: 180, f2: 90, type: 'triangle', dur: 0.12, vol: 0.3 }); },
  hop(){ tone({ f: 520 + Math.random() * 60, f2: 780, type: 'square', dur: 0.07, vol: 0.06 }); },
  ladder(){ [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ f, type: 'triangle', t: i * 0.08, dur: 0.18, vol: 0.18 })); },
  snake(){ tone({ f: 1200, f2: 140, type: 'sawtooth', dur: 0.9, vol: 0.09 }); noise({ dur: 0.9, vol: 0.12, freq: 4000, f2: 600, q: 0.7 }); },
  santet(){ tone({ f: 110, f2: 40, type: 'sawtooth', dur: 0.7, vol: 0.25 }); noise({ dur: 0.6, vol: 0.35, freq: 400, type: 'lowpass' });
    [0, 0.1, 0.2].forEach((t, i) => tone({ f: 600 - i * 120, f2: 300 - i * 60, type: 'sine', t: 0.25 + t, dur: 0.4, vol: 0.08 })); },
  siren(){ for (let i = 0; i < 3; i++){ tone({ f: 700, f2: 1000, type: 'square', t: i * 0.36, dur: 0.18, vol: 0.06 }); tone({ f: 1000, f2: 700, type: 'square', t: i * 0.36 + 0.18, dur: 0.18, vol: 0.06 }); } },
  whoosh(){ noise({ dur: 0.35, vol: 0.3, freq: 600, f2: 3500, q: 1.5 }); },
  card(){ noise({ dur: 0.18, vol: 0.25, freq: 3000, f2: 1200, q: 1 }); tone({ f: 880, type: 'triangle', t: 0.12, dur: 0.15, vol: 0.12 }); tone({ f: 1320, type: 'triangle', t: 0.2, dur: 0.2, vol: 0.1 }); },
  good(){ [784, 988, 1175].forEach((f, i) => tone({ f, type: 'triangle', t: i * 0.07, dur: 0.2, vol: 0.14 })); },
  bad(){ [392, 330, 262].forEach((f, i) => tone({ f, type: 'square', t: i * 0.13, dur: 0.22, vol: 0.07 })); },
  shield(){ tone({ f: 1500, f2: 2200, type: 'sine', dur: 0.4, vol: 0.15 }); tone({ f: 2250, type: 'sine', t: 0.05, dur: 0.5, vol: 0.08 }); },
  bump(){ noise({ dur: 0.1, vol: 0.4, freq: 300, type: 'lowpass' }); tone({ f: 200, f2: 80, type: 'triangle', dur: 0.15, vol: 0.3 }); },
  trap(){ tone({ f: 1318, type: 'square', dur: 0.08, vol: 0.08 }); tone({ f: 1318, type: 'square', t: 0.12, dur: 0.08, vol: 0.08 }); this.bad(); },
  pop(){ tone({ f: 600, f2: 1100, type: 'sine', dur: 0.08, vol: 0.12 }); },
  turn(){ tone({ f: 660, type: 'sine', dur: 0.12, vol: 0.12 }); tone({ f: 990, type: 'sine', t: 0.1, dur: 0.18, vol: 0.12 }); },
  tick(){ tone({ f: 1500, type: 'square', dur: 0.03, vol: 0.04 }); },
  win(){ [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone({ f, type: 'triangle', t: i * 0.12, dur: 0.3, vol: 0.16 })); },
};
export function play(name){ if (!sfxOn) return; try { SFX[name] && SFX[name](); } catch(e){} }
export function setSfx(on){ sfxOn = on; }

// ── Musik latar: groove koplo-ish (kendang dhut/tak + bas + melodi pentatonik), dijadwalkan per birama ──
const BPM = 118, STEP = 60 / BPM / 4;              // 16-an
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];         // pentatonik mayor
const ROOT = 220;                                    // A3
const PROG = [0, 0, -5, -3];                         // I I IV(bawah) V-ish dalam semitone
const kendang = (t, low) => {
  const c = ac(), o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(low ? 150 : 420, t); o.frequency.exponentialRampToValueAtTime(low ? 55 : 260, t + (low ? 0.18 : 0.06));
  g.gain.setValueAtTime(low ? 0.55 : 0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + (low ? 0.22 : 0.08));
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + 0.25);
};
const hat = t => {
  const c = ac(), len = Math.ceil(c.sampleRate * 0.03), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = 'highpass'; f.frequency.value = 7000; g.gain.value = 0.08;
  s.connect(f); f.connect(g); g.connect(musicBus); s.start(t);
};
const note = (t, freq, dur, type, vol) => {
  const c = ac(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(musicBus); o.start(t); o.stop(t + dur + 0.02);
};
const hz = semi => ROOT * Math.pow(2, semi / 12);
let bar = 0, nextBarAt = 0, melody = [];
function newMelody(){
  melody = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 && Math.random() < 0.7) || Math.random() < 0.25 ? SCALE[Math.floor(Math.random() * SCALE.length)] : null);
}
function scheduleBar(t0){
  const chord = PROG[bar % 4];
  if (bar % 8 === 0) newMelody();
  // kendang: pola koplo "dhut . tak dhut | . dhut tak ."
  const K = ['D', '', 'T', 'D', '', 'D', 'T', '', 'D', '', 'T', 'D', 'T', 'D', 'T', 'T'];
  K.forEach((k, i) => { if (k) kendang(t0 + i * STEP, k === 'D'); });
  for (let i = 0; i < 16; i += 2) hat(t0 + i * STEP + STEP);
  // bas
  [0, 3, 6, 8, 11, 14].forEach((i, k) => note(t0 + i * STEP, hz(chord - 12 + (k % 3 === 2 ? 7 : 0)), STEP * 2.2, 'triangle', 0.32));
  // melodi (suling-ish)
  melody.forEach((m, i) => { if (m != null) note(t0 + i * STEP, hz(chord + 12 + m), STEP * 1.8, 'sine', 0.11); });
  bar++;
}
function pump(){
  const c = ac();
  while (nextBarAt < c.currentTime + 0.6){ scheduleBar(Math.max(nextBarAt, c.currentTime + 0.05)); nextBarAt = Math.max(nextBarAt, c.currentTime + 0.05) + STEP * 16; }
}
let started = false;
export function startMusic(){
  started = true;
  if (!musicOn || musicTimer) return;
  ac(); nextBarAt = ctx.currentTime + 0.1; bar = 0;
  musicTimer = setInterval(pump, 200); pump();
}
export function stopMusic(){ clearInterval(musicTimer); musicTimer = null; }
export function setMusic(on){ musicOn = on; if (!on) stopMusic(); else if (started) startMusic(); }

export function setSfxVol(v){ sfxVol = v; if (sfxBus) sfxBus.gain.value = v * 1.1; }
export function setMusicVol(v){ musicVol = v; if (musicBus) musicBus.gain.value = v * 0.55; }
export function isMusicWanted(){ return musicOn; }
