// game.js — alur permainan Tangga Rezeki (preview lokal: 1 manusia + bot)
import * as B from './board3d.js';
import * as SFX from './sfx.js';
import * as SET from './settings.js';
import * as GL from './glossary.js';
import { COLORS, AVATARS, BOT_NAMES, phaseOf, LADDERS, SNAKES, JURUS_TILES, NASIB_TILES,
         JURUS, DECK, MAX_HAND, NASIB } from './data.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms * SET.speed()));
const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const die = () => rnd(6) + 1;
const pick = arr => arr[rnd(arr.length)];
const TURN_SEC = 30;

let S = null;                // state permainan
let bots = 5;
let actionResolve = null;    // menunggu aksi pemain manusia
let turnTimer = null;
let timedOut = false;

// ───────────────────────── Menu ─────────────────────────
$('#botMinus').onclick = () => { bots = Math.max(1, bots - 1); $('#botCount').textContent = bots; };
$('#botPlus').onclick = () => { bots = Math.min(9, bots + 1); $('#botCount').textContent = bots; };
$('#btnStart').onclick = start;

B.init($('#scene'));

function start(){
  SFX.unlock(); SET.apply(); if (SET.cfg.music) SFX.startMusic();
  const names = [...BOT_NAMES].sort(() => rnd(3) - 1);
  const human = ($('#inName').value || 'Kamu').trim().slice(0, 14);
  const players = [{ name: human, bot: false }];
  for (let i = 0; i < bots; i++) players.push({ name: 'Bot ' + names[i], bot: true });
  S = {
    players: players.map((p, i) => ({ ...p, idx: i, color: COLORS[i], avatar: AVATARS[i], pos: 1, cards: [], skip: 0,
      st: { snakes: 0, ladders: 0, attacks: 0, attacked: 0, nasib: 0, fell: 0 } })),
    cur: rnd(players.length), traps: {}, over: false, t0: Date.now(), log: [],
  };
  S.players.forEach(p => p.cards.push(drawCard()));        // tiap pemain mulai dengan 1 Jurus
  $('#menu').classList.add('hidden'); $('#hud').classList.remove('hidden');
  B.setupPawns(S.players, $('#labels'));
  B.layout(S.players); B.resetCam();
  setTimeout(() => $('#camtip').style.opacity = 0, 7000);
  renderAll();
  log(`Permainan dimulai! ${S.players[S.cur].name} jalan duluan.`);
  loop();
}

// ───────────────────────── Loop giliran ─────────────────────────
async function loop(){
  while (!S.over){
    const p = S.players[S.cur];
    renderAll();
    B.focus(S.cur);
    if (!p.bot) SFX.play('turn');
    if (p.skip > 0){
      p.skip--;
      toast(`${p.name} kehilangan giliran`, 'Lagi ngurus surat tilang…', 'bad'); SFX.play('siren');
      log(`${p.name} melewatkan giliran.`);
      await sleep(1400);
    } else {
      await takeTurn(p);
    }
    if (S.over) break;
    S.cur = (S.cur + 1) % S.players.length;
  }
}

async function takeTurn(p){
  let usedCard = false;
  if (p.bot){
    await sleep(700);
    const plan = botPlan(p);
    if (plan){ await useCard(p, plan.card, plan.target); usedCard = true; await sleep(500); }
    await sleep(300);
    return roll(p);
  }
  // manusia: boleh pakai 1 Jurus, lalu lempar dadu
  timedOut = false;
  startTimer();
  while (true){
    if (timedOut){ setHumanControls(false); return roll(p); }
    setHumanControls(true, usedCard);
    const a = await new Promise(r => actionResolve = r);
    actionResolve = null;
    if (a.type === 'roll'){ setHumanControls(false); stopTimer(); return roll(p); }
    if (a.type === 'card' && !usedCard){
      const c = p.cards[a.idx];
      const target = await chooseTarget(p, c);
      if (target == null) continue;
      setHumanControls(false);
      p.cards.splice(a.idx, 1);
      await useCard(p, c, target, true);
      usedCard = true;
      if (S.over) return;
    }
  }
}

function startTimer(){
  let left = TURN_SEC;
  $('#turnTime').textContent = left + 's';
  stopTimer();
  turnTimer = setInterval(() => {
    left--; $('#turnTime').textContent = left + 's'; if (left <= 5 && left > 0) SFX.play('tick');
    if (left <= 0){ timedOut = true; stopTimer(); closeModal(null); actionResolve && actionResolve({ type: 'roll' }); }
  }, 1000);
}
function stopTimer(){ clearInterval(turnTimer); turnTimer = null; $('#turnTime').textContent = ''; }

// ───────────────────────── Dadu & langkah ─────────────────────────
async function roll(p){
  const n = await showDice();
  log(`${p.name} melempar ${n}.`);
  if (p.reverse){
    p.reverse = false;
    toast('↩️ JALAN MUNDUR!', `${p.name} mundur ${n} petak.`, '');
    await moveBack(p, n);
  } else await moveBy(p, n);
  await resolveTile(p);
  if (p.pos === 100) return win(p);
}

async function moveBy(p, n){
  const path = [];
  let pos = p.pos, dir = 1;
  for (let i = 0; i < n; i++){
    if (pos === 100) dir = -1;
    pos += dir; path.push(pos);
  }
  p.moving = true;
  await B.hopPath(p.idx, path, () => SFX.play('hop'));
  p.moving = false;
  if (dir === -1){ toast('Kebablasan!', `${p.name} kelebihan langkah, mantul ke ${pos}.`, ''); SFX.play('bump'); }
  p.pos = pos;
  B.layout(S.players);
  renderAll();
}

async function moveBack(p, n){
  const path = [];
  for (let pos = p.pos, i = 0; i < n && pos > 1; i++) path.push(--pos);
  if (!path.length) return;
  p.moving = true;
  await B.hopPath(p.idx, path, () => SFX.play('hop'));
  p.moving = false;
  p.pos = path[path.length - 1];
  B.layout(S.players);
  renderAll();
}

async function resolveTile(p, depth = 0){
  if (depth > 4 || p.pos === 100) return;
  // jebakan pinjol
  const trap = S.traps[p.pos];
  if (trap != null && trap !== p.idx){
    delete S.traps[p.pos]; B.setTrap(p.pos, false);
    const to = Math.max(1, p.pos - 10);
    toast('📱 KENA JEBAKAN PINJOL!', `Jebakan dari ${S.players[trap].name}. ${p.name} mundur ke ${to}.`, 'bad');
    log(`${p.name} kena jebakan pinjol ${S.players[trap].name}.`);
    p.st.fell++;
    SFX.play('trap'); B.camShake(0.3);
    chatter(p, 'down', 'laugh');
    await knockTo(p, to);
    B.squash(p.idx);
    return resolveTile(p, depth + 1);
  }
  const lad = LADDERS.find(l => l.from === p.pos);
  if (lad){
    toast('🪜 ' + lad.title.toUpperCase() + '!', `${lad.text} ${p.name} naik ke ${lad.to}.`, 'good');
    log(`${p.name} naik tangga: ${lad.title} (${lad.from}→${lad.to}).`);
    p.st.ladders++;
    SFX.play('ladder');
    p.moving = true; await B.climb(p.idx, lad.from, lad.to); p.moving = false;
    p.pos = lad.to; B.layout(S.players); renderAll();
    SFX.play('good'); B.sparkle(p.idx); miniConfetti(p.idx);
    chatter(p, 'up', 'envy');
    await sleep(250); await B.celebrate(p.idx);
    return resolveTile(p, depth + 1);
  }
  const sn = SNAKES.find(s => s.from === p.pos);
  if (sn){
    toast('🐍 ' + sn.title.toUpperCase() + '!', `${sn.text} ${p.name} turun ke ${sn.to}.`, 'bad');
    log(`${p.name} kena ular: ${sn.title} (${sn.from}→${sn.to}).`);
    p.st.snakes++;
    SFX.play('snake');
    p.moving = true; await B.slide(p.idx, sn.from); p.moving = false;
    p.pos = sn.to; B.layout(S.players); renderAll();
    B.camShake(0.25); SFX.play('bad');
    chatter(p, 'down', 'laugh');
    await B.squash(p.idx);
    await sleep(500);
    giveCard(p, 'Hiburan habis kena ular');                  // modal balas dendam
    return resolveTile(p, depth + 1);
  }
  if (JURUS_TILES.includes(p.pos)){ await sleep(300); giveCard(p, 'Petak Jurus'); await sleep(900); }
  if (NASIB_TILES.includes(p.pos)){ await sleep(300); await nasib(p); if (p.pos !== 100) return resolveTile(p, depth + 1); return; }
  await senggol(p);
}

// senggolan: mendarat di petak yang sudah ditempati → yang lama terdorong mundur 2
async function senggol(p){
  if (p.pos <= 1) return;
  const others = S.players.filter(q => q !== p && q.pos === p.pos);
  if (!others.length) return;
  const to = Math.max(1, p.pos - 2);
  toast('💥 SENGGOLAN!', `${p.name} nyerobot tempat. ${others.map(q => q.name).join(', ')} terdorong ke ${to}.`, '');
  log(`${p.name} menyenggol ${others.map(q => q.name).join(', ')}.`);
  SFX.play('bump'); B.camShake(0.15);
  if (others[0].bot && rnd(2)) say(others[0].idx, pick(LINES.bumped));
  await Promise.all(others.map(q => knockTo(q, to)));
}

async function knockTo(p, to){
  p.moving = true; await B.knock(p.idx, to); p.moving = false;
  p.pos = to; B.layout(S.players); renderAll();
}

// ───────────────────────── Kartu Nasib ─────────────────────────
async function nasib(p){
  const c = pick(NASIB);
  p.st.nasib++;
  SFX.play('card');
  if (!p.bot){
    await modal(`<h3>❓ ${c.title}</h3><p>${c.text}</p><p>Lempar dadu untuk menentukan nasibmu.</p>`, [{ label: '🎲 LEMPAR', value: 1 }]);
  } else {
    toast('❓ NASIB: ' + c.title, c.text, 'jur'); await sleep(1100);
  }
  const n = await showDice();
  const row = c.rows.find(r => n >= r[0] && n <= r[1]);
  const [, , txt, fx] = row;
  const kind = fx.move > 0 || fx.card ? 'good' : (fx.move < 0 || fx.skip) ? 'bad' : '';
  let detail = txt;
  if (fx.move) detail += fx.move > 0 ? ` Maju ${fx.move}.` : ` Mundur ${-fx.move}.`;
  if (fx.skip) detail += ' Kehilangan 1 giliran.';
  toast(`${c.title}: ${n}`, `${p.name}: ${detail}`, kind);
  SFX.play(kind === 'good' ? 'good' : kind === 'bad' ? 'bad' : 'pop');
  log(`${p.name} — ${c.title}: ${txt}`);
  await sleep(900);
  if (fx.card) giveCard(p, c.title);
  if (fx.skip) p.skip += fx.skip;
  if (fx.move > 0) await moveBy(p, fx.move);
  if (fx.move < 0) await knockTo(p, Math.max(1, p.pos + fx.move));
  if (p.pos === 100) await win(p);
}

// ───────────────────────── Kartu Jurus ─────────────────────────
function drawCard(){ return pick(DECK); }
function giveCard(p, why){
  if (p.cards.length >= MAX_HAND){ toast('Tangan penuh', `${p.name} sudah pegang ${MAX_HAND} Jurus.`, ''); return; }
  const c = drawCard();
  p.cards.push(c);
  const J = JURUS[c];
  SFX.play('card');
  if (!p.bot) cardFx(c, 'Kartu baru!');
  toast(`🃏 ${p.name} dapat Jurus`, p.bot ? `${why}. (kartunya rahasia)` : `${J.icon} ${J.name}: ${J.desc}`, 'jur');
  log(`${p.name} dapat kartu Jurus (${why}).`);
  renderAll();
}

function validTargets(p, c){
  return S.players.filter(q => q !== p && q.pos < 100 && (c !== 'BEGAL' || q.cards.length) && (c !== 'TUKAR' || q.pos !== p.pos) && (c !== 'SALAH' || (!q.reverse && q.pos > 1)));
}

async function chooseTarget(p, c){
  const J = JURUS[c];
  if (J.kind === 'self'){
    if (p.reverse){ await modal(`<h3>${J.icon} ${J.name}</h3><p>Lemparanmu berikutnya memang sudah mundur.</p>`, [{ label: 'OKE', value: 1 }]); return null; }
    return modal(`<h3>${J.icon} ${J.name}</h3><p>${J.desc} Berguna untuk kabur dari ular di depan, atau mundur ke kaki tangga di belakang.</p>`,
      [{ label: 'PAKAI', value: p.idx }, { label: 'Batal', value: null }]);
  }
  if (J.kind !== 'attack'){ await modal(`<h3>${J.icon} ${J.name}</h3><p>Kartu tangkisan dipakai otomatis saat kamu diserang.</p>`, [{ label: 'OKE', value: 1 }]); return null; }
  const ts = validTargets(p, c);
  if (!ts.length){ await modal(`<h3>${J.icon} ${J.name}</h3><p>Tidak ada lawan yang bisa jadi sasaran.</p>`, [{ label: 'OKE', value: 1 }]); return null; }
  return modal(`<h3>${J.icon} ${J.name}</h3><p>${J.desc} Pilih korbannya:</p>`,
    ts.sort((a, b) => b.pos - a.pos).map(q => ({ label: `<span class="sw" style="background:${q.color}"></span>${q.name}<em>petak ${q.pos} · 🃏${q.cards.length}</em>`, value: q.idx }))
      .concat([{ label: 'Batal', value: null }]));
}

async function useCard(p, c, targetIdx, alreadyRemoved){
  if (!alreadyRemoved){ const k = p.cards.indexOf(c); if (k >= 0) p.cards.splice(k, 1); }
  let tgt = S.players[targetIdx], src = p;
  const J = JURUS[c];
  if (J.kind === 'self'){
    p.reverse = true;
    renderAll();
    SFX.play('whoosh');
    cardFx(c, `${p.name} siap putar balik`);
    toast(`${J.icon} ${p.name} pakai ${J.name}!`, 'Lemparan dadu berikutnya jalan mundur.', 'jur');
    log(`${p.name} pakai ${J.name}.`);
    if (p.bot && rnd(2)) say(p.idx, pick(['Mundur selangkah, maju seribu langkah 😎', 'Taktik, bos', 'Ular? Ogah!']));
    await sleep(1400);
    return;
  }
  p.st.attacks++;
  renderAll();
  SFX.play('whoosh');
  if (p.bot && rnd(100) < 70) say(p.idx, pick(LINES.attack));
  cardFx(c, `${p.name} → ${tgt.name}`);
  toast(`${J.icon} ${p.name} pakai ${J.name}!`, `Sasarannya: ${tgt.name}`, 'jur');
  log(`${p.name} pakai ${J.name} ke ${tgt.name}.`);
  await sleep(1500);

  // tangkisan
  const def = await defend(tgt, src, c);
  if (def === 'ORDAL'){
    toast('🤝 DITANGKIS ORANG DALAM!', `${tgt.name} kenal orangnya. Serangan batal.`, 'good');
    log(`${tgt.name} menangkis pakai Orang Dalam.`);
    SFX.play('shield'); B.sparkle(tgt.idx, 0x24B988); if (tgt.bot) say(tgt.idx, pick(LINES.defend));
    await B.shake(tgt.idx); await sleep(800); return;
  }
  if (def === 'RUQYAH'){
    toast('📿 DIPANTULKAN!', `${tgt.name} di-ruqyah. ${J.name} balik ke ${src.name}!`, 'good');
    log(`${tgt.name} memantulkan ${J.name} ke ${src.name}.`);
    SFX.play('shield'); B.sparkle(tgt.idx, 0x14B8C4); if (tgt.bot) say(tgt.idx, pick(LINES.defend));
    [src, tgt] = [tgt, src];
    await sleep(900);
  }
  tgt.st.attacked++;
  await applyAttack(src, tgt, c);
  if (tgt.bot && rnd(100) < 75) say(tgt.idx, pick(LINES.attacked));
  renderAll();
}

async function defend(tgt, src, c){
  const has = tgt.cards.filter(k => JURUS[k].kind === 'defense');
  if (!has.length) return null;
  let use = null;
  if (tgt.bot){
    if (rnd(100) < 75) use = has.includes('RUQYAH') && rnd(2) ? 'RUQYAH' : has[0];
  } else {
    const J = JURUS[c];
    use = await modal(`<h3>⚠️ Kamu diserang!</h3><p>${src.name} pakai <b>${J.icon} ${J.name}</b> ke kamu. Mau tangkis?</p>`,
      [...new Set(has)].map(k => ({ label: `${JURUS[k].icon} ${JURUS[k].name}<em>${JURUS[k].desc}</em>`, value: k }))
        .concat([{ label: 'Terima nasib', value: null }]), 8000);
  }
  if (use){ tgt.cards.splice(tgt.cards.indexOf(use), 1); renderAll(); }
  return use;
}

async function applyAttack(src, tgt, c){
  if (c === 'SANTET'){
    const to = Math.max(1, tgt.pos - 6);
    toast('🪆 KENA SANTET!', `${tgt.name} mundur ke ${to}.`, 'bad');
    SFX.play('santet'); B.smoke(tgt.idx); B.camShake(0.35);
    await B.tremble(tgt.idx);
    await knockTo(tgt, to);
    B.smoke(tgt.idx);
  } else if (c === 'TILANG'){
    tgt.skip++;
    toast('🚓 DITILANG!', `${tgt.name} kehilangan giliran berikutnya.`, 'bad');
    SFX.play('siren'); await B.tremble(tgt.idx, 0x2563EB);
  } else if (c === 'TUKAR'){
    toast('🔄 TUKAR NASIB!', `${src.name} (${src.pos}) ⇄ ${tgt.name} (${tgt.pos})`, 'jur');
    src.moving = tgt.moving = true;
    SFX.play('whoosh');
    await B.swap(src.idx, tgt.idx);
    src.moving = tgt.moving = false;
    [src.pos, tgt.pos] = [tgt.pos, src.pos];
    B.layout(S.players);
    if (src.pos === 100) return win(src);
  } else if (c === 'BEGAL'){
    if (!tgt.cards.length){ toast('🏍️ Begal gagal', `${tgt.name} tidak punya kartu.`, ''); return; }
    const k = rnd(tgt.cards.length), got = tgt.cards.splice(k, 1)[0];
    if (src.cards.length < MAX_HAND) src.cards.push(got);
    toast('🏍️ DIBEGAL!', `${src.name} merampas 1 kartu dari ${tgt.name}.`, 'bad');
    SFX.play('bad'); await B.tremble(tgt.idx, 0x5B5F73);
  } else if (c === 'SALAH'){
    tgt.reverse = true;
    toast('🗺️ SALAH JALAN!', `Ikut Google Maps, ${tgt.name} bakal jalan mundur di lemparan berikutnya.`, 'bad');
    SFX.play('bad'); await B.tremble(tgt.idx, 0xB5179E);
  } else if (c === 'PINJOL'){
    let tile = Math.min(99, tgt.pos + 2 + rnd(5));
    while ((S.traps[tile] != null || SNAKES.some(s => s.from === tile) || LADDERS.some(l => l.from === tile)) && tile < 99) tile++;
    S.traps[tile] = src.idx; B.setTrap(tile, true); SFX.play('pop');
    toast('📱 JEBAKAN PINJOL DIPASANG!', `Di petak ${tile}, di depan ${tgt.name}. Siapa pun yang mendarat mundur 10.`, 'jur');
  }
  await sleep(700);
}

// ───────────────────────── Bot ─────────────────────────
function botPlan(p){
  if (p.cards.includes('PUTAR') && !p.reverse){
    const snakeAhead = SNAKES.some(s => s.from > p.pos && s.from <= p.pos + 6);
    const ladderBehind = LADDERS.some(l => l.from < p.pos && l.from >= p.pos - 6);
    if ((snakeAhead || ladderBehind) && rnd(100) < 70) return { card: 'PUTAR', target: p.idx };
  }
  const attacks = p.cards.filter(c => JURUS[c].kind === 'attack');
  if (!attacks.length || rnd(100) > 55) return null;
  const c = pick(attacks);
  let ts = validTargets(p, c);
  if (c === 'TUKAR') ts = ts.filter(q => q.pos >= p.pos + 8);
  if (!ts.length) return null;
  ts.sort((a, b) => b.pos - a.pos);
  const target = rnd(100) < 70 ? ts[0] : pick(ts);          // kebanyakan menyerang yang memimpin
  return { card: c, target: target.idx };
}

// ───────────────────────── Menang ─────────────────────────
async function win(p){
  if (S.over) return;
  S.over = true; stopTimer();
  log(`🏆 ${p.name} sampai di petak 100 dan pensiun dengan tenang!`);
  toast('🏖️ PENSIUN DENGAN TENANG!', `${p.name} menang!`, 'good');
  SFX.play('win'); B.celebrate(p.idx); if (p.bot) say(p.idx, pick(LINES.win));
  try { (await import('https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm')).default({ particleCount: 200, spread: 90 }); } catch(e){}
  await sleep(1800);
  const rank = [...S.players].sort((a, b) => b.pos - a.pos);
  const top = key => [...S.players].sort((a, b) => b.st[key] - a.st[key])[0];
  const aw = [
    ['🐍 Korban Pinjol Sejati', 'Paling sering kena ular', top('snakes'), 'snakes'],
    ['🪜 Raja Orang Dalam', 'Paling sering naik tangga', top('ladders'), 'ladders'],
    ['🪆 Dukun Kampung', 'Paling sering pakai Jurus', top('attacks'), 'attacks'],
    ['🥊 Samsak Tetangga', 'Paling sering diserang', top('attacked'), 'attacked'],
  ].filter(a => a[2].st[a[3]] > 0);
  const min = Math.floor((Date.now() - S.t0) / 60000);
  await modal(`<h3>🏆 ${p.name} Pensiun Duluan!</h3><p>Durasi ${min} menit.</p>
    <div class="rank">${rank.map((q, i) => `<div>${i + 1}. <span style="color:${q.color}">●</span> ${q.name} <em style="margin-left:auto;font-style:normal">petak ${q.pos}</em></div>`).join('')}</div>
    <div class="awards">${aw.map(a => `<div class="award"><b>${a[0]}</b><span>${a[2].name} · ${a[1]} (${a[2].st[a[3]]}×)</span></div>`).join('')}</div>`,
    [{ label: '🔁 MAIN LAGI', value: 1 }]);
  location.reload();
}

// ───────────────────────── UI ─────────────────────────
function renderAll(){
  if (!S) return;
  const pl = $('#plist'); pl.innerHTML = '';
  S.players.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'pc stick' + (i === S.cur ? ' cur' : '') + (p.pos === 100 ? ' win' : '');
    d.style.setProperty('--c', p.color);
    d.innerHTML = `<div class="av">${p.avatar}</div><div class="nm">${esc(p.name)}<span class="ph">${phaseOf(p.pos).name}${p.skip ? ' · 🚓 ditilang' : ''}${p.reverse ? ' · ↩️ mundur' : ''}</span></div>
      <span class="cards" title="Kartu Jurus"><i></i>${p.cards.length}</span><span class="pos" title="Petak">${p.pos}</span>`;
    pl.appendChild(d);
  });
  const cur = S.players[S.cur];
  S.players.forEach((p, i) => B.showLabel(i, SET.cfg.names && (i === S.cur || !p.bot)));
  $('#turnName').textContent = (cur.bot ? 'Giliran ' : 'Giliranmu, ') + cur.name;
  $('#turnPill').style.background = cur.color;
  renderHand();
}
function renderHand(){
  const me = S.players.find(p => !p.bot), h = $('#hand'); h.innerHTML = '';
  me.cards.forEach((c, i) => {
    const J = JURUS[c], b = document.createElement('button');
    b.className = 'card stick' + (J.kind !== 'defense' ? ' usable' : '');
    b.innerHTML = `<div class="h" style="background:${J.color}">JURUS · ${J.tag}</div><div class="art" style="background:${J.bg}">${J.icon}</div>
      <div class="tt">${J.name}</div><div class="ds">${J.desc}</div>`;
    b.onclick = () => actionResolve && actionResolve({ type: 'card', idx: i });
    h.appendChild(b);
  });
}
function setHumanControls(on, usedCard){
  $('#btnRoll').disabled = !on;
  $('#handHint').textContent = on ? (usedCard ? 'Jurus sudah dipakai giliran ini. Lempar dadu!' : (S.players.find(p => !p.bot).cards.some(c => JURUS[c].kind !== 'defense') ? 'Klik kartu Jurus untuk ngerjain lawan, atau langsung lempar dadu.' : '')) : '';
  document.querySelectorAll('#hand .card').forEach(b => b.disabled = !on || usedCard);
}
$('#btnRoll').onclick = () => actionResolve && actionResolve({ type: 'roll' });

// Notifikasi: satu banner pada satu waktu (antrean), tidak pernah bertumpuk.
// Kalau antrean menumpuk, tiap banner tampil lebih singkat; yang terlalu lama tertinggal dibuang (tetap ada di Riwayat).
const toastQ = [];
let toastBusy = false;
function toast(title, msg, kind){
  toastQ.push({ title, msg, kind });
  if (toastQ.length > 3) toastQ.splice(0, toastQ.length - 3);
  if (!toastBusy) nextToast();
}
async function nextToast(){
  const t = toastQ.shift();
  if (!t){ toastBusy = false; return; }
  toastBusy = true;
  const el = document.createElement('div');
  el.className = 'toast stick ' + (t.kind || '');
  el.innerHTML = `<b>${esc(t.title)}</b><small>${esc(t.msg)}</small>`;
  $('#toasts').replaceChildren(el);
  await sleep(toastQ.length ? 1100 : 2400);
  el.classList.add('out');
  await sleep(220);
  el.remove();
  nextToast();
}
function log(s){
  S.log.push(s);
  const li = document.createElement('li'); li.textContent = s; $('#logList').appendChild(li);
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
function face(n){ return Array.from({ length: 9 }, (_, k) => PIPS[n].includes(k + 1) ? '<i></i>' : '<span></span>').join(''); }
async function showDice(){
  const n = die();
  SFX.play('dice');
  await B.rollDice3D(n, S ? S.cur : null);
  SFX.play('diceLand');
  const sp = B.diceScreenPos(), badge = document.createElement('div');
  badge.className = 'rollnum'; badge.textContent = n;
  badge.style.left = sp.x + 'px'; badge.style.top = sp.y + 'px';
  $('#labels').appendChild(badge); setTimeout(() => badge.remove(), 1500);
  await sleep(550);
  return n;
}

let modalResolve = null, modalTimer = null;
function modal(html, buttons, timeoutMs){
  $('#mbox').innerHTML = html + `<div class="${buttons.length > 2 || buttons.some(b => /<em>/.test(b.label)) ? 'opts' : 'row'}"></div>`;
  const wrap = $('#mbox').lastElementChild;
  buttons.forEach(b => {
    const el = document.createElement('button'); el.className = 'stick'; el.innerHTML = b.label;
    el.onclick = () => closeModal(b.value); wrap.appendChild(el);
  });
  $('#modal').classList.remove('hidden');
  clearTimeout(modalTimer);
  if (timeoutMs) modalTimer = setTimeout(() => closeModal(null), timeoutMs);
  return new Promise(r => modalResolve = r);
}
function closeModal(v){
  clearTimeout(modalTimer);
  $('#modal').classList.add('hidden');
  const r = modalResolve; modalResolve = null; r && r(v);
}

// reaksi emoji (lokal) di atas bidak sendiri
document.querySelectorAll('#rx button').forEach(b => b.onclick = () => {
  if (!S) return;
  const i = S.players.findIndex(p => !p.bot), pos = B.screenPos(i);
  const e = document.createElement('div'); e.className = 'react'; e.textContent = b.textContent;
  e.style.left = pos.x + 'px'; e.style.top = pos.y + 'px';
  $('#labels').appendChild(e); setTimeout(() => e.remove(), 1700);
});

// kamera
let follow = true, locked = false;
$('#camFollow').classList.add('on');
$('#camFollow').onclick = () => { follow = !follow; B.setFollow(follow); $('#camFollow').classList.toggle('on', follow); };
$('#camLock').onclick = () => { locked = !locked; B.setLocked(locked); $('#camLock').textContent = locked ? '🔒' : '🔓'; $('#camLock').classList.toggle('on', locked); };
$('#camReset').onclick = () => B.resetCam();
$('#btnLog').onclick = () => $('#log').classList.toggle('hidden');

// jam permainan
setInterval(() => {
  if (!S || S.over) return;
  const s = Math.floor((Date.now() - S.t0) / 1000);
  $('#clock').textContent = `⏱ ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}, 1000);

// ───────────────────────── Obrolan bot, kartu terbang, konfeti ─────────────────────────
const LINES = {
  down:     ['Yah… 😭', 'Kok gini amat hidupku', 'Sabar, sabar…', 'Astagfirullah 😩', 'Mental breakdown 🫠', 'Ya Allah cobaan apa lagi'],
  laugh:    ['Wkwkwk 🤣', 'Kasian deh lu 😜', 'Rasain!', 'Ngakak 😂', 'Turut berduka 🤭', 'Makanya jangan sombong'],
  up:       ['Rezeki anak soleh 😎', 'Gacor kang! 🔥', 'Alhamdulillah 🙏', 'Ez game', 'Jalur langit ✨', 'Minggir, orang sukses lewat'],
  envy:     ['Curang ih 😤', 'Pasti pake orang dalam', 'Hoki doang 🙄', 'Iri bilang bos', 'Nepotisme nih!'],
  attack:   ['Maaf ya 😈', 'Hehe sorry bos', 'Gak ada yang abadi 😏', 'Rasakan ini!', 'Bisnis ya bisnis', 'Sini kamu!'],
  attacked: ['Awas ya kubales! 😡', 'Dendam kesumat 😤', 'Tega kamu…', 'HEH!', 'Kuingat mukamu 👀', 'Ga ada akhlak!'],
  defend:   ['Ga mempan 😎', 'Orangku banyak 😏', 'Nice try', 'Kebal, bos', 'Wleee 😝'],
  bumped:   ['Woy antri dong!', 'Senggol bacok? 😤', 'Minggir lu!'],
  win:      ['GG semua! 🏖️', 'Pensiun duluan yaa 👋', 'Selamat tinggal kantor!'],
};
function say(i, text){
  if (!SET.cfg.chat) return;
  const el = document.createElement('div');
  el.className = 'bubble'; el.textContent = text;
  el.style.setProperty('--c', S.players[i].color);
  $('#labels').appendChild(el);
  const t0 = performance.now();
  (function f(){
    const pos = B.screenPos(i);
    el.style.left = pos.x + 'px'; el.style.top = (pos.y - 30) + 'px';
    if (performance.now() - t0 < 2800) requestAnimationFrame(f); else el.remove();
  })();
  SFX.play('pop');
}
// pelaku sendiri (self) dan/atau satu bot penonton (others) berkomentar
function chatter(p, self, others){
  if (p.bot && rnd(100) < 65) say(p.idx, pick(LINES[self]));
  const watchers = S.players.filter(q => q !== p && q.bot);
  if (watchers.length && rnd(100) < 55) setTimeout(() => say(pick(watchers).idx, pick(LINES[others])), 700);
}
function cardFx(key, caption){
  const J = JURUS[key], box = $('#cardfx');
  box.innerHTML = `<div class="fxcard stick"><div class="h" style="background:${J.color}">JURUS · ${J.tag}</div>
    <div class="art" style="background:${J.bg}">${J.icon}</div><div class="tt">${J.name}</div><div class="ds">${J.desc}</div></div>
    <div class="fxcap">${esc(caption)}</div>`;
  box.classList.remove('hidden');
  clearTimeout(cardFx.t); cardFx.t = setTimeout(() => box.classList.add('hidden'), 1600);
}
let confettiFn = null;
import('https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.3/+esm').then(m => confettiFn = m.default).catch(() => {});
function miniConfetti(i){
  if (!confettiFn) return;
  const p = B.screenPos(i);
  confettiFn({ particleCount: 40, spread: 70, startVelocity: 28, origin: { x: p.x / innerWidth, y: p.y / innerHeight }, scalar: 0.8 });
}

// tombol musik & suara
// pengaturan
$('#btnSettings').onclick = () => SET.open();
$('#btnGuide').onclick = () => GL.open();
$('#btnMenuGuide').onclick = () => GL.open();
B.setTipProvider(info => info.tile ? GL.tileTip(info.tile, S) : `<div class="tt-row"><div><b>${info.tip}</b></div></div>`);
$('#btnMenuSettings').onclick = () => SET.open();
SET.onApply(() => { if (S) renderAll(); });
SET.apply();

if (location.hash === '#dev') window.__B = B;
