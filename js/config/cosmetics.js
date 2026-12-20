/* SnapArcade AI — config/cosmetics.js (v1.6.0)
 * İlk 4 oyunun açılabilir görsel modelleri (kahraman "skin"leri). Kart görseli korunur; model onu saran
 * zırh/kanat/atkı/alev gibi katmanlardır (çizim: js/core/skinfx.js). Dükkân > {i:performing-arts} Görünüm sekmesinden alınır;
 * reward: true olanlar yalnızca Günlük Kapsül / tur sonu bonus ödülüyle açılır.
 */
import { state } from '../core/state.js';

export const SKIN_GAMES = [
  { id: 'platformer', name: 'Fotoğraf Parkuru', icon: '{i:person-running}' },
  { id: 'arena', name: 'Turbo Otoyol', icon: '{i:racing-car}' },
  { id: 'sky', name: 'Gökyüzü Hücumu', icon: '{i:rocket}' },
  { id: 'smash', name: 'Fizik Yıkım — Sapan', icon: '{i:collision}' }
];
export const SKIN_GAME_IDS = SKIN_GAMES.map((g) => g.id);

const DEF = { id: 'default', name: 'Klasik', icon: '{i:slightly-smiling-face}', cost: 0, desc: 'Yalnızca kahraman kartın' };
const GOLD = { id: 'gold', name: 'Altın Efsane', icon: '{i:crown}', cost: null, reward: true, desc: 'Altın taç, altın çerçeve ve parıltı • yalnızca ödül' };
export const SKINS = {
  platformer: [DEF,
    { id: 'ninja', name: 'Gölge Ninja', icon: '{i:ninja}', cost: 900, desc: 'Rüzgârda dalgalanan bandana ve atkı' },
    { id: 'mech', name: 'Titan Zırh', icon: '{i:robot}', cost: 1600, desc: 'Metal zırh, parlayan vizör, jet botlar' }, GOLD],
  arena: [DEF,
    { id: 'mech', name: 'Titan Karbon GT', icon: '{i:racing-car}', cost: 900, desc: 'Mat karbon gövde ve kırmızı yarış şeritleri' },
    { id: 'phantom', name: 'Kobalt GT', icon: '{i:high-voltage}', cost: 1600, desc: 'Metalik kobalt mavi gövde ve mavi alt ışık' }, GOLD],
  sky: [DEF,
    { id: 'jet', name: 'Jet Paketi', icon: '{i:astronaut}', cost: 900, desc: 'Sırt jeti, alev ve buhar izi' },
    { id: 'dragon', name: 'Ejder Kanatları', icon: '{i:dragon}', cost: 1600, desc: 'Çırpan zarlı kanatlar' }, GOLD],
  smash: [DEF,
    { id: 'meteor', name: 'Meteor Top', icon: '{i:comet}', cost: 900, desc: 'Kaya kabuğu ve alev kuyruğu' },
    { id: 'plasma', name: 'Plazma Çekirdek', icon: '{i:high-voltage}', cost: 1600, desc: 'Elektrik arkları ve enerji halkası' }, GOLD]
};
export const skinKey = (game, id) => `${game}:${id}`;
export const getSkin = (game, id) => (SKINS[game] || []).find((s) => s.id === id) || DEF;

function cos() {
  if (!state.skins || typeof state.skins !== 'object') state.skins = {};
  if (!Array.isArray(state.skinsOwned)) state.skinsOwned = [];
  return state;
}
export const skinOwned = (game, id) => id === 'default' || cos().skinsOwned.includes(skinKey(game, id));
/** Oyunun kuşanılmış skin id'si (sahip değilse 'default'). */
export function equippedSkin(game) {
  const id = cos().skins[game] || 'default';
  return skinOwned(game, id) ? id : 'default';
}
export function buySkinCore(game, id) {
  const s = getSkin(game, id);
  if (s.id !== id || !SKINS[game]) return { ok: false, reason: 'yok' };
  if (skinOwned(game, id)) return { ok: false, reason: 'sahip' };
  if (s.cost == null) return { ok: false, reason: 'odul' };
  if (state.gold < s.cost) return { ok: false, reason: 'altin', need: s.cost - state.gold };
  state.gold -= s.cost;
  cos().skinsOwned.push(skinKey(game, id));
  state.skins[game] = id;
  return { ok: true };
}
export function grantSkin(game, id) {
  if (!SKINS[game] || getSkin(game, id).id !== id || skinOwned(game, id)) return false;
  cos().skinsOwned.push(skinKey(game, id));
  return true;
}
export function equipSkinCore(game, id) {
  if (!SKINS[game] || !skinOwned(game, id)) return false;
  cos().skins[game] = id;
  return true;
}
/** Kayıt temizliği (state.js sanitizeState çağırır). */
export function sanitizeCosmetics(st) {
  const valid = new Set(SKIN_GAME_IDS.flatMap((g) => SKINS[g].map((s) => skinKey(g, s.id))));
  st.skinsOwned = [...new Set((Array.isArray(st.skinsOwned) ? st.skinsOwned : []).filter((k) => valid.has(k) && !k.endsWith(':default')))];
  const src = st.skins && typeof st.skins === 'object' ? st.skins : {};
  st.skins = {};
  for (const g of SKIN_GAME_IDS) {
    const id = typeof src[g] === 'string' ? src[g] : 'default';
    st.skins[g] = id === 'default' || st.skinsOwned.includes(skinKey(g, id)) ? id : 'default';
  }
}
