// Wild Rift shares its champion roster, splash art, and ranked tier system with PC League of
// Legends, so this reuses the same Data Dragon feed the LoL card already fetches live, instead
// of maintaining a separate static snapshot the way the TFT card has to.
import { DDRAGON } from './data.js';

export const MAX_CHAMPS = 5;

export const champSquareUrl = (version, id) => `${DDRAGON}/cdn/${version}/img/champion/${id}.png`;
export const splashUrl = (id) => `${DDRAGON}/cdn/img/champion/splash/${id}_0.jpg`;

// Wild Rift's own names for the 5 lanes (Riot renamed Top/Bot for the mobile game).
export const WR_ROLES = [
  { id: 'baron', label: 'バロンレーン' },
  { id: 'jungle', label: 'ジャングル' },
  { id: 'mid', label: 'ミッドレーン' },
  { id: 'dragon', label: 'ドラゴンレーン' },
  { id: 'support', label: 'サポート' },
];

let _cache = null;
export async function loadChampions() {
  if (!_cache) {
    _cache = (async () => {
      const versions = await fetch(`${DDRAGON}/api/versions.json`).then((r) => r.json());
      const version = versions[0];
      const json = await fetch(`${DDRAGON}/cdn/${version}/data/ja_JP/champion.json`).then((r) => r.json());
      const champions = Object.values(json.data)
        .map((c) => ({ id: c.id, name: c.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ja'));
      return { version, champions };
    })();
  }
  return _cache;
}
