// rules/property.js — properti (sewa), KPR (rumah), dan status menikah. Semua memutasi `state` milik engine.
import { BAL } from '../balance.js';
import { phaseOf } from '../boards.js';
import { boardOf } from '../state.js';
import { rezekiOn, pay, gain } from './rezeki.js';
import { pause } from './move.js';

export const NIKAH_PHASE = 'Nikah & Keluarga';

// Masuk fase "Nikah & Keluarga" (dengan cara apa pun) → menikah, sekali saja. Tidak bergantung pada Rezeki.
export function checkMarried(state, p, ev) {
  const pl = state.players[p];
  if (pl.married || phaseOf(boardOf(state), pl.pos).name !== NIKAH_PHASE) return;
  pl.married = true;
  ev.push({ type: 'married', p });
}

// Petak properti. Mengembalikan PAUSED bila menunggu keputusan beli; 'moved' bila sewa membuat bidak mundur.
export function onPropertyTile(state, p, tile, ev, then) {
  if (!state.settings.property || !rezekiOn(state)) return;
  const prop = boardOf(state).properties?.find(x => x.tile === tile);
  if (!prop) return;
  const pl = state.players[p], owner = state.owners[tile];
  if (owner == null) {
    if (pl.coins >= prop.price) return pause(state, { kind: 'buy_prop', p, tile, price: prop.price }, then);
    return;
  }
  if (owner === p) return;
  const paid = Math.min(pl.coins, prop.rent), start = pl.pos;
  ev.push({ type: 'rent', p, owner, tile, amount: prop.rent });
  pay(state, p, prop.rent, 'sewa', ev);
  gain(state, owner, paid, 'sewa', ev);
  pl.stats.rentPaid += paid;
  state.players[owner].stats.rentGot += paid;
  return pl.pos !== start ? 'moved' : undefined;
}

// Petak KPR: tawarkan rumah bila belum punya dan koin cukup.
export function onKprTile(state, p, tile, ev, then) {
  if (!rezekiOn(state) || !boardOf(state).kpr?.includes(tile)) return;
  const pl = state.players[p];
  if (pl.house || pl.coins < BAL.housePrice) return;
  return pause(state, { kind: 'buy_house', p, tile, price: BAL.housePrice }, then);
}
