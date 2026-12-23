// describe.js — teks tampilan (murni, tanpa DOM): event → toast + baris riwayat, ringkasan pemain untuk HUD,
// format waktu/koin. Tidak ada aturan main di sini; semua angka dibaca dari event, state, atau konstanta inti.
import { JURUS, NASIB, effectValues, cardDesc } from '../core/cards.js';
import { BAL } from '../core/balance.js';
import { phaseOf } from '../core/boards.js';
import { boardOf } from '../core/state.js';
import { finishGoal } from '../core/rules/retire.js';
import { numLabel, colorOf, betText } from '../core/roulette.js';
import { gameById } from '../core/audit/index.js';

// Penanda '(kamu)' di samping nama sendiri — dilewati bila namanya memang 'Kamu' (hindari 'Kamu (kamu)').
export const meTag = name => (String(name).trim().toLowerCase() === 'kamu' ? '' : ' (kamu)');
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 75000 → "01:15"; jam ditampilkan bila ≥ 1 jam.
export function fmtClock(ms) {
  const s = Math.max(0, Math.floor((ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export const fmtDelta = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

export const CARD_REASON = {
  hiburan: 'Hiburan habis kena ular', jurus: 'Dapat dari petak Jurus', nasib: 'Hadiah dari kartu Nasib', beli: 'Beli kartu',
};
export const COIN_REASON = {
  gaji: 'gajian', tangga: 'bonus naik tangga', pensiun: 'Dana Pensiun', serabutan: 'kerja serabutan', kartu: 'beli kartu', properti: 'beli properti', sogok: 'sogok', sewa: 'sewa',
  nasib: 'Nasib', cicilan: 'cicilan pinjol', kasino: 'Kasino',
};
export const MISSING = { nikah: 'nikah', tabungan: `tabungan ${BAL.savingsMin} koin` };

const list = a => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' dan ' + a[a.length - 1]);

// Konteks: { state (state tampilan yang sedang diputar), me (kursi saya, boleh null), board, pos(p)?, trapOwner(tile)? }.
// Hasil: { title, msg, kind, log } — title null = tanpa toast (hanya riwayat). kind: '' | 'good' | 'bad' | 'jur'.
export function describe(ev, ctx) {
  const st = ctx.state, board = ctx.board;
  const nm = i => (i === ctx.me ? 'Kamu' : st.players[i]?.name ?? `Kursi ${i + 1}`);
  const name = nm(ev.p), J = ev.card ? JURUS[ev.card] : null;
  const out = (title, msg, kind = '', log = null) => ({ title, msg, kind, log: log ?? msg });
  switch (ev.type) {
    case 'turn': return out(null, ev.p === ctx.me ? 'Giliranmu.' : `Giliran ${name}.`);
    case 'skip': return out(`🚓 ${name} kehilangan giliran`, 'Lagi ngurus surat tilang…', 'bad', `${name} melewatkan giliran.`);
    case 'dice': return out(null, `${name} melempar ${ev.n}.`);
    case 'move': return out(null, null);
    case 'bounce': {
      const pos = ctx.pos ? ctx.pos(ev.p) : st.players[ev.p]?.pos;
      return out('Kebablasan!', `${name} kelebihan langkah, mantul ke ${pos}.`);
    }
    case 'ladder': {
      const l = board.ladders.find(x => x.from === ev.from) ?? { title: 'Tangga', text: '' };
      return out(`🪜 ${l.title.toUpperCase()}!`, `${l.text} ${name} naik ke ${ev.to}.`.trim(), 'good',
        `${name} naik tangga "${l.title}" (${ev.from}→${ev.to}).`);
    }
    case 'snake': {
      const s = board.snakes.find(x => x.from === ev.from) ?? { title: 'Ular', text: '' };
      return out(`🐍 ${s.title.toUpperCase()}!`, `${s.text} ${name} turun ke ${ev.to}.`.trim(), 'bad',
        `${name} kena ular "${s.title}" (${ev.from}→${ev.to}).`);
    }
    case 'sogok': {
      const s = board.snakes.find(x => x.from === ev.tile);
      return out('💸 SOGOKAN DITERIMA!', `${name} bayar ${ev.cost} koin, lolos dari ular${s ? ` "${s.title}"` : ''}.`, 'good');
    }
    case 'senggol':
      return out('💥 SENGGOLAN!', `${nm(ev.by)} nyerobot tempat. ${name} terdorong ke ${ev.to}.`);
    case 'card_gain': {
      const who = ev.p === ctx.me ? 'Kamu dapat' : `${name} dapat`;
      const why = CARD_REASON[ev.reason] ?? 'Dapat kartu';
      return J
        ? out(`🃏 ${who} Jurus`, `${J.icon} ${J.name}: ${cardDesc(ev.card, ctx.state?.settings?.intensity)}`, 'jur', `${who} kartu ${J.name} (${why.toLowerCase()}).`)
        : out(`🃏 ${who} Jurus`, `${why}. (kartunya rahasia)`, 'jur', `${who} kartu Jurus (${why.toLowerCase()}).`);
    }
    case 'card_play': {
      if (!J) return out(null, `${name} memainkan kartu.`);
      if (ev.card === 'DADU') return out(`${J.icon} ${name} pakai ${J.name}!`, 'Lemparan berikutnya dadu pilihan.', 'jur', `${name} pakai ${J.name}.`);
      if (J.kind === 'self') return out(`${J.icon} ${name} pakai ${J.name}!`, 'Lemparan berikutnya otomatis ambil arah paling untung.', 'jur', `${name} pakai ${J.name}.`);
      return out(`${J.icon} ${name} pakai ${J.name}!`, `Sasarannya: ${nm(ev.target)}`, 'jur', `${name} pakai ${J.name} ke ${nm(ev.target)}.`);
    }
    case 'defend':
      return ev.result === 'reflect'
        ? out('📿 DIPANTULKAN!', `${name} di-ruqyah. Serangannya balik ke pengirim!`, 'good', `${name} memantulkan serangan pakai Ruqyah.`)
        : out('🤝 DITANGKIS ORANG DALAM!', `${name} kenal orangnya. Serangan batal.`, 'good', `${name} menangkis pakai Orang Dalam.`);
    case 'effect': return describeEffect(ev, ctx, nm, name);
    case 'trap': {
      const owner = ctx.trapOwner ? ctx.trapOwner(ev.tile) : null;
      const debt = st.settings?.rezeki ? ` Utang pinjol +${BAL.pinjolDebt} koin.` : '';
      return out('📱 KENA JEBAKAN PINJOL!', `${owner != null ? `Jebakan dari ${nm(owner)}. ` : ''}${name} mundur ke ${ev.to}.${debt}`, 'bad');
    }
    case 'nasib': {
      const card = NASIB.find(c => c.title === ev.title);
      return out(`❓ ${ev.title}: 🎲${ev.roll}`, `${name}: ${ev.text}`, 'jur',
        `${name} — Nasib "${ev.title}"${card ? ` (${card.text})` : ''}: dadu ${ev.roll}, ${ev.text}`);
    }
    case 'coins': {
      const why = COIN_REASON[ev.reason] ?? ev.reason;
      const log = `${name} ${fmtDelta(ev.delta)} koin (${why}).`;
      if (ev.reason === 'cicilan') return out('📉 Cicilan pinjol', `${name} bayar ${Math.abs(ev.delta)} koin.`, 'bad', log);
      return out(null, log);
    }
    case 'buy': {
      if (ev.what === 'card') return out('🛒 Beli kartu', `${name} beli kartu Jurus seharga ${ev.price} koin.`, 'jur');
      const prop = board.properties?.find(x => x.tile === ev.tile);
      return out('🏪 PROPERTI BARU!', `${name} beli ${prop?.name ?? 'properti'} (petak ${ev.tile}) seharga ${ev.price} koin.`, 'good');
    }
    case 'rent': {
      const prop = board.properties?.find(x => x.tile === ev.tile);
      return out('🏪 Bayar sewa', `${name} bayar sewa ${prop?.name ?? 'properti'} ${ev.amount} koin ke ${nm(ev.owner)}.`, 'bad');
    }
    case 'married': return out('💍 MENIKAH!', `${name} resmi berkeluarga.`, 'good', `${name} menikah.`);
    case 'retire_reject': {
      const miss = list((ev.missing ?? []).map(m => MISSING[m] ?? m));
      if (ev.wage) return out('🚫 BELUM BISA PENSIUN!', `Kurang ${miss || 'syarat'}. ${name} mundur ke petak ${ev.to}, kerja serabutan +${ev.wage} koin.`, 'bad');
      return out('🚫 BELUM BISA PENSIUN!', `Kurang ${miss || 'syarat'}. ${name} balik kerja ke petak ${ev.to}.`, 'bad');
    }
    case 'retire': {
      if (!ev.place) return out('🏖️ PENSIUN!', `${name} pensiun di generasi ${ev.gen} (skor ${ev.score}).`, 'good');
      const goal = st.players ? finishGoal(st) : 3, left = goal - ev.place;
      const more = left > 0 ? ` Game lanjut sampai ${goal} pemain pensiun (kurang ${left}).` : '';
      return out(`🏖️ PENSIUN! JUARA ${ev.place}`, `${name} finis ke-${ev.place}.${more}`, 'good',
        `${name} pensiun, finis ke-${ev.place} (skor ${ev.score}).`);
    }
    case 'gamble': return out(null, `🎰 ${name} buka meja Kasino.`);   // Ruling R50: tombol JUDI
    case 'roulette': {
      const c = { red: 'merah', black: 'hitam', green: 'hijau' }[colorOf(ev.n)];
      const res = ev.win ? `menang +${ev.net}${ev.capped ? ' (maks)' : ''} koin` : `kalah ${ev.stake} koin`;   // R52
      return out(`🎰 ${numLabel(ev.n)} ${c.toUpperCase()}! ${ev.win ? 'MENANG' : 'KALAH'}`, `${name} pasang ${ev.stake} di ${betText(ev.bet)}, ${res}.`,
        ev.win ? 'good' : 'bad', `🎰 Kasino: ${name} pasang ${ev.stake} koin di ${betText(ev.bet)} → keluar ${numLabel(ev.n)} ${c}, ${res}.`);
    }
    case 'audit': {
      const g = gameById(ev.game);
      return out(`🧾 AUDIT: ${g?.name ?? 'minigame'}!`, `${nm(ev.by)} mengaudit ${name}.`, 'jur', `🧾 ${nm(ev.by)} mengaudit ${name}: minigame "${g?.name ?? ev.game}".`);
    }
    case 'audit_result': {
      const g = gameById(ev.game), back = ev.from - ev.to;
      if (ev.ok) return out('✅ LOLOS AUDIT!', `${name} menjawab benar, aman.`, 'good', `🧾 ${name} lolos audit (${g?.name ?? ev.game}).`);
      const why = ev.timeout ? 'kehabisan waktu' : 'salah jawab';
      return out(`❌ GAGAL AUDIT!`, `${name} ${why}, mundur ${back} petak.`, 'bad', `🧾 ${name} gagal audit (${g?.name ?? ev.game}, ${why}), mundur ke ${ev.to}.`);
    }
    case 'newgen': return out(`👶 GENERASI ${ev.gen}!`, `Anak ${ev.p === ctx.me ? 'kamu' : name} mulai dari petak 1 dengan warisan ${ev.coins} koin.`, 'good');
    case 'over': {
      const top = ev.ranking?.[0];
      const win = st.result?.winner ?? top?.p;
      const msg = ev.reason === 'time' ? `Waktu habis! ${win != null ? `${nm(win)} memimpin.` : ''}` : `${win != null ? `${nm(win)} menang!` : 'Selesai.'}`;
      return out('🏁 PERMAINAN SELESAI', msg.trim(), 'good', `Permainan selesai. ${msg.trim()}`);
    }
    default: return null;
  }
}

function describeEffect(ev, ctx, nm, name) {
  const by = nm(ev.by), out = (title, msg, kind = '', log = null) => ({ title, msg, kind, log: log ?? msg });
  switch (ev.kind) {
    case 'santet': return out('🪆 KENA SANTET!', `${name} mundur ke ${ev.to}.`, 'bad', `${name} kena santet ${by}, mundur ke ${ev.to}.`);
    case 'tilang': return out('🚓 DITILANG!', `${name} kehilangan giliran berikutnya.`, 'bad', `${name} ditilang ${by}.`);
    case 'swap': return out('🔄 TUKAR NASIB!', `${by} pindah ke ${ev.from}, ${name} pindah ke ${ev.to}.`, 'jur',
      `Tukar nasib: ${by} pindah ke ${ev.from}, ${name} pindah ke ${ev.to}.`);
    case 'begal': {
      const J = ev.card ? JURUS[ev.card] : null;
      const tail = J ? ` Kartunya: ${J.icon} ${J.name}.` : '';
      return out('🏍️ DIBEGAL!', `${by} merampas 1 kartu dari ${name}.${tail}`, 'bad');
    }
    case 'trap_set': {
      const n = effectValues(ctx.state.settings?.intensity).pinjol;
      return out('📱 JEBAKAN PINJOL DIPASANG!', `Di petak ${ev.tile}, di depan ${name}. Yang mendarat mundur ${n}.`, 'jur',
        `${by} pasang jebakan Pinjol di petak ${ev.tile}.`);
    }
    case 'smart': return out(null, `${name} siap putar balik.`);
    case 'parity': return out(null, `${name} pilih dadu ${ev.choice}.`);
    case 'parity_go': return out(null, `${name} lempar dadu ${ev.choice}.`);
    case 'smart_go': return ev.back
      ? out('↩️ PUTAR BALIK!', `${name} pilih jalan mundur, lebih untung!`, 'jur', `${name} putar balik: jalan mundur.`)
      : out(null, `${name} tetap jalan maju${ev.wasReverse ? ' (Salah Jalan ditangkal)' : ''}.`, '', `${name} putar balik: tetap maju${ev.wasReverse ? ', Salah Jalan ditangkal' : ''}.`);
    case 'reverse':
      if (ev.by === ev.p) return out(null, `${name} siap putar balik.`);
      return out('🗺️ SALAH JALAN!', `Ikut Google Maps, ${name} bakal jalan mundur di lemparan berikutnya.`, 'bad',
        `${by} bikin ${name} salah jalan.`);
    default: return null;
  }
}


// Ringkasan satu pemain untuk daftar pemain di HUD. `online` (dari STATE) boleh tidak ada.
// Hasil: { phase, cards, flags: [{icon,label}], coins|null, debt|null, reqs: [{key,icon,label,ok,have?,need?}], gen|null }
export function playerInfo(state, i, online) {
  const pl = state.players[i], s = state.settings, board = boardOf(state);
  const cards = Array.isArray(pl.cards) ? pl.cards.length : pl.cards?.count ?? 0;
  const flags = [];
  if (pl.skip) flags.push({ icon: '🚓', label: 'ditilang' });
  if (pl.reverse) flags.push({ icon: '🗺️', label: 'jalan mundur' });
  if (pl.smart) flags.push({ icon: '↩️', label: 'putar balik siap' });
  if (pl.parity) flags.push({ icon: '🎲', label: `dadu ${pl.parity}` });
  if (!pl.bot && pl.autopilot) flags.push({ icon: '🤖', label: 'autopilot' });
  if (online && online[i] === false) flags.push({ icon: '📴', label: 'putus' });
  const reqs = [];
  if (s.retire && s.retire !== 'mati') {
    reqs.push({ key: 'nikah', icon: '💍', label: 'nikah', ok: !!pl.married });
    if (s.retire === 'lengkap') {
      reqs.push({ key: 'tabungan', icon: '💰', label: `tabungan ≥ ${BAL.savingsMin}`, ok: pl.coins >= BAL.savingsMin,
        have: pl.coins, need: BAL.savingsMin });
    }
  }
  const place = (state.finishers ?? []).indexOf(i);   // Ruling R45: sudah finis → tidak dapat giliran lagi
  return {
    phase: place >= 0 ? `🏖️ Finis ke-${place + 1}` : phaseOf(board, pl.pos).name,
    place: place >= 0 ? place + 1 : null,
    cards, flags, reqs,
    coins: s.rezeki ? pl.coins : null,
    debt: s.rezeki && pl.debt > 0 ? pl.debt : null,
    gen: s.generations > 1 ? `G${pl.gen}/${s.generations}` : null,
  };
}

// Kalimat bendera status untuk popover detail pemain (label pendek dari playerInfo → kalimat).
const FLAG_TEXT = { '🚓': pl => `Ditilang ${pl.skip} giliran`, '🗺️': () => 'Lemparan berikutnya mundur', '↩️': () => 'Putar Balik siap (arah paling untung)',
  '🤖': () => 'Autopilot (dimainkan otomatis)', '📴': () => 'Terputus' };
const STAT_ROWS = [['attacksSent', '🗡️', 'Serangan dikirim'], ['attacksTaken', '🎯', 'Serangan diterima'], ['blocks', '🛡️', 'Serangan ditangkis'],
  ['snakes', '🐍', 'Kena ular'], ['ladders', '🪜', 'Naik tangga'], ['pinjol', '📱', 'Kena pinjol'],
  ['judi', '🎰', 'Hasil Kasino (koin)'], ['auditLolos', '🧾', 'Lolos audit'], ['auditGagal', '🧾', 'Gagal audit']];

// Detail satu pemain untuk popover klik di daftar pemain. Hanya data publik dari state tampilan: kartu lawan
// hanya jumlahnya. Hasil: { name, avatar, color, me, status|null, gen|null, phase, pos, size, cards, flags:[teks],
// coins|null, debt|null, props:[{tile,name,rent}], reqs (dari playerInfo), stats:[{icon,label,n}] }
export function playerDetail(state, i, me, online) {
  const pl = state.players[i], info = playerInfo(state, i, online), board = boardOf(state);
  const status = pl.bot ? 'Bot' : online && online[i] === false ? 'Terputus' : pl.autopilot ? 'Autopilot' : null;
  const flags = info.flags.filter(f => f.icon !== '🤖' && f.icon !== '📴')   // keduanya sudah tampil sebagai status
    .map(f => (FLAG_TEXT[f.icon] ? FLAG_TEXT[f.icon](pl) : f.label));
  const props = state.settings.rezeki ? (board.properties ?? []).filter(x => state.owners?.[x.tile] === i)
    .map(x => ({ tile: x.tile, name: x.name, rent: x.rent ?? null })) : [];
  const stats = pl.stats ? STAT_ROWS.filter(([k]) => typeof pl.stats[k] === 'number' && (k !== 'pinjol' || state.settings.rezeki)
      && (k !== 'judi' || (state.settings.rezeki && pl.stats.judiMain > 0)) && (!k.startsWith('audit') || pl.stats[k] > 0))
    .map(([k, icon, label]) => ({ icon, label, n: k === 'judi' ? fmtDelta(pl.stats[k]) : pl.stats[k] })) : [];
  return {
    name: pl.name, avatar: pl.avatar, color: pl.color, me: i === me, status,
    gen: state.settings.generations > 1 ? `${pl.gen}/${state.settings.generations}` : null, phase: info.phase, pos: pl.pos, size: state.size, cards: info.cards, flags,
    coins: info.coins, debt: info.debt, props, reqs: info.reqs, stats,
  };
}

// Isi modal keputusan beli/sogok untuk pending milik saya: harga dan saldo selalu terlihat.
// Hasil: { title, body, saldo, yes, no } (HTML aman: nama dari papan/state di-escape).
export function decisionInfo(state, pend, me) {
  const board = boardOf(state), pl = state.players[me], coins = pl?.coins ?? 0;
  const cost = pend.kind === 'sogok' ? pend.cost : pend.price;
  const left = coins - cost;
  const saldo = `Saldo kamu ${coins} koin → sisa ${left} koin kalau bayar.`;
  switch (pend.kind) {
    case 'buy_card':
      return { title: '🃏 Beli kartu Jurus?', body: `Petak Jurus: satu kartu acak seharga <b>${cost} koin</b>.`, saldo,
        yes: `BELI (${cost} koin)`, no: 'Nggak usah' };
    case 'buy_prop': {
      const prop = board.properties?.find(x => x.tile === pend.tile);
      return { title: `🏪 Beli ${esc(prop?.name ?? 'properti')}?`,
        body: `Petak ${pend.tile}. Harga <b>${cost} koin</b>; pemain lain yang mendarat bayar sewa ${prop?.rent ?? '?'} koin ke kamu.`,
        saldo, yes: `BELI (${cost} koin)`, no: 'Lewat saja' };
    }
    case 'sogok': {
      const sn = board.snakes.find(x => x.from === pend.tile);
      return { title: '🐍 Sogok ularnya?',
        body: `Kamu di kepala ular <b>${esc(sn?.title ?? 'Ular')}</b>${sn ? ` (turun ke petak ${sn.to})` : ''}. Bayar <b>${cost} koin</b> biar lolos?`,
        saldo, yes: `SOGOK (${cost} koin)`, no: 'Terima turun' };
    }
    default: return { title: 'Keputusan', body: '', saldo, yes: 'Ya', no: 'Tidak' };
  }
}

// State tersaring berisi { count } untuk tangan lawan; aturan inti (validTargets) membaca `.length`.
// Salinan dangkal dengan tangan lawan diganti larik sepanjang jumlahnya (isi tetap tidak diketahui: null).
export function viewForTargets(view) {
  return { ...view, players: view.players.map(q => (Array.isArray(q.cards) ? q : { ...q, cards: Array(q.cards?.count ?? 0).fill(null) })) };
}
