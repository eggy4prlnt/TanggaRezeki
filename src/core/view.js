// view.js — penyaringan state dan event per penerima. Info tersembunyi (tangan lawan, isi tumpukan,
// password room) tidak pernah keluar dari host lewat STATE; state utuh hanya ada di server (dan simpanan SQLite-nya).

// Salinan state untuk kursi `seat` (null = penonton): tangan pemain lain jadi { count }, deck/discard jadi jumlah,
// jawaban minigame Audit dibuang.
export function viewFor(state, seat) {
  const v = structuredClone({ ...state, deck: [], discard: [] });
  v.deck = state.deck.length;
  v.discard = state.discard.length;
  v.players.forEach((pl, i) => { if (i !== seat) pl.cards = { count: pl.cards.length }; });
  v.settings.password = '';
  if (v.pending?.kind === 'audit') delete v.pending.ans;   // jawaban Audit rahasia sampai hasilnya keluar (R49)
  return v;
}

// Event untuk kursi `seat`: kartu yang didapat hanya terlihat pemiliknya; kartu hasil Begal hanya
// terlihat pencuri (by) dan korban (p).
export function eventsFor(events, seat) {
  return events.map(e => {
    if (e.type === 'card_gain' && e.p !== seat) return { ...e, card: null };
    if (e.type === 'effect' && e.kind === 'begal' && e.p !== seat && e.by !== seat) return { ...e, card: null };
    return e;
  });
}
