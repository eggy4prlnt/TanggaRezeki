// simulate.mjs — simulasi game semua-bot untuk menyetel keseimbangan.
// Pakai: node sim/simulate.mjs --preset kilat|normal|seumur --players 10 --games 2000 [--seed 1] [--max 20000]
import { pathToFileURL } from 'node:url';
import { makeRand } from './rng.mjs';
import { playGame } from './play.mjs';
import { PRESETS } from '../src/core/settings.js';

export const SEC_PER_TURN = 8;

function args(argv) {
  const o = { preset: 'normal', players: 10, games: 2000, seed: 1, max: 20000 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, '');
    if (k in o) o[k] = k === 'preset' ? argv[++i] : Number(argv[++i]);
  }
  return o;
}

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

export function simulate({ preset, players, games, seed, max }) {
  if (!Object.hasOwn(PRESETS, preset)) throw new Error(`Preset tidak dikenal: ${preset} (pilih ${Object.keys(PRESETS).join('|')})`);
  const rounds = [], turns = [], ev = {};
  let stuck = 0, timeEnds = 0;
  for (let g = 0; g < games; g++) {
    let r;
    try { r = playGame({ preset, players, rand: makeRand(seed * 100003 + g), maxActions: max }); }
    catch (e) { if (/tidak selesai/.test(e.message)) { stuck++; continue; } throw e; }
    if (r.state.result?.reason === 'time') timeEnds++;
    rounds.push(r.rounds); turns.push(r.turns);
    for (const [k, v] of Object.entries(r.events)) ev[k] = (ev[k] || 0) + v;
  }
  const n = turns.length || 1;
  return {
    preset, players, games, finished: turns.length, stuck, timeEnds,
    rounds: { avg: avg(rounds), median: pct(rounds, 0.5), p90: pct(rounds, 0.9) },
    turns: { avg: avg(turns), median: pct(turns, 0.5), p90: pct(turns, 0.9) },
    minutes: { avg: avg(turns) * SEC_PER_TURN / 60, median: pct(turns, 0.5) * SEC_PER_TURN / 60, p90: pct(turns, 0.9) * SEC_PER_TURN / 60 },
    events: Object.fromEntries(Object.entries(ev).sort().map(([k, v]) => [k, v / n])),
  };
}

const f = x => (Number.isInteger(x) ? String(x) : x.toFixed(1));
export function report(r) {
  const lines = [
    `Preset ${r.preset} · ${r.players} pemain · ${r.games} game (selesai ${r.finished}, macet ${r.stuck}, habis waktu ${r.timeEnds})`,
    `  ronde   : rata-rata ${f(r.rounds.avg)} · median ${r.rounds.median} · p90 ${r.rounds.p90}`,
    `  giliran : rata-rata ${f(r.turns.avg)} · median ${r.turns.median} · p90 ${r.turns.p90}`,
    `  menit (${SEC_PER_TURN} dtk/giliran): rata-rata ${f(r.minutes.avg)} · median ${f(r.minutes.median)} · p90 ${f(r.minutes.p90)}`,
    `  event rata-rata per game:`,
    ...Object.entries(r.events).map(([k, v]) => `    ${k.padEnd(14)} ${v.toFixed(1)}`),
  ];
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(report(simulate(args(process.argv.slice(2)))));
}
