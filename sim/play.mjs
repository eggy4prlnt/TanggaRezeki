// play.mjs — memainkan satu game penuh dengan semua kursi bot. Dipakai simulator dan tes bot.
import { createGame } from '../src/core/state.js';
import { PRESETS } from '../src/core/settings.js';
import { apply } from '../src/core/engine.js';
import { chooseAction } from '../src/core/bot.js';

export const COLORS = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe'];

// Mengembalikan { state, actions, turns, events: {type: count} }. `onStep(state, action, events)` dipanggil
// setelah tiap aksi (untuk cek invarian). Berhenti dengan error bila melewati `maxActions`.
export function playGame({ preset = 'normal', players = 10, rand, settings = {}, maxActions = 5000, onStep } = {}) {
  const seats = Array.from({ length: players }, (_, i) => ({ id: 'b' + i, name: 'Bot ' + (i + 1), bot: true, color: COLORS[i], avatar: '🤖' }));
  let state = createGame({ ...PRESETS[preset], ...settings, seats: players }, seats, rand);
  const counts = {};
  let actions = 0, turns = 1; // giliran pertama tidak punya event 'turn'
  while (!state.over) {
    if (++actions > maxActions) throw new Error(`game tidak selesai dalam ${maxActions} aksi`);
    const action = chooseAction(state, state.pending.p, rand);
    const r = apply(state, action, rand);
    for (const e of r.events) {
      counts[e.type] = (counts[e.type] || 0) + 1;
      if (e.type === 'turn') turns++;
    }
    onStep?.(r.state, action, r.events);
    state = r.state;
  }
  return { state, actions, turns, rounds: state.round, events: counts };
}
