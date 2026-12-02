// TFT-specific data: the champion/trait roster for the current set, loaded from a static
// file we build ourselves (see data/tft/set-current.json) rather than fetched live, since the
// full CommunityDragon TFT dump is ~25MB and covers every past set. Re-run the extraction
// script each time a new TFT set drops.
export const MAX_UNITS = 9;
// Two staggered rows so the board reads as a compact honeycomb cluster rather than a mostly
// empty 28-slot board — this widget is for showing off a favorite comp, not exact tile placement.
export const BOARD_ROWS = [5, 4];

let _cache = null;
export async function loadTftSet() {
  if (!_cache) {
    _cache = fetch('/data/tft/set-current.json').then((r) => r.json());
  }
  return _cache;
}

export function traitSummary(set, unitIds) {
  const counts = new Map();
  for (const id of unitIds) {
    const champ = set.champions.find((c) => c.id === id);
    for (const traitId of champ?.traits || []) counts.set(traitId, (counts.get(traitId) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => ({ ...set.traits.find((t) => t.id === id), count }))
    .filter((t) => t.count >= 2 && t.id)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}
