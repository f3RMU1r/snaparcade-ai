/* SnapArcade AI — core/rewards.js (v1.6.0)
 * Ödüllü reklamları değerli kılan bonus ödüller:
 *  - 💰 Yüksek altın paketi
 *  - 🎟️ Ücretsiz Araç Yükseltme Kuponu (Garaj'da altın yerine harcanır)
 *  - ⚡ 15 dk 2x Altın Çarpanı (gerçek saatle; üst üste eklenir, en fazla 2 saat)
 *  - 🎨 Özel görünüm: oyun skini (Altın Efsane), Altın Kaplama araç boyası, Prizma teması (yalnızca ödül)
 * Kaynaklar: Dükkân > Günlük Kapsül ('daily') ve tur sonu 2x reklam ödülü ('round').
 * Saf mantık; çizim ui/rewardui.js'te.
 */
import { state } from './state.js';
import { SKINS, SKIN_GAMES, SKIN_GAME_IDS, grantSkin, skinOwned } from '../config/cosmetics.js';
import { APEX_PAINTS, grantPaint, paintOwned } from '../config/apex.js';
import { THEMES, themeOwned } from './economy.js';

export const BOOST_MIN = 15;
const BOOST_MAX_MS = 2 * 60 * 60 * 1000;

export function rewardsState() {
  if (!state.rewards || typeof state.rewards !== 'object') state.rewards = { coupons: 0, goldBoostUntil: 0, bonusesGot: 0 };
  return state.rewards;
}
export function sanitizeRewards(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = (v, max) => { const x = Number(v); return Number.isFinite(x) ? Math.max(0, Math.min(max, Math.floor(x))) : 0; };
  const now = Date.now();
  let until = n(r.goldBoostUntil, 1e15);
  if (until > now + BOOST_MAX_MS) until = now + BOOST_MAX_MS; // saat oynamasına karşı tavan
  return { coupons: n(r.coupons, 999), goldBoostUntil: until, bonusesGot: n(r.bonusesGot, 1e9) };
}

/* ---- 2x Altın Çarpanı ---- */
export const goldBoostLeftMs = (now = Date.now()) => Math.max(0, (rewardsState().goldBoostUntil || 0) - now);
export const goldBoostActive = (now = Date.now()) => goldBoostLeftMs(now) > 0;
export const goldBoostMul = (now = Date.now()) => (goldBoostActive(now) ? 2 : 1);
export function addGoldBoost(min = BOOST_MIN, now = Date.now()) {
  const r = rewardsState();
  r.goldBoostUntil = Math.min(now + BOOST_MAX_MS, Math.max(now, r.goldBoostUntil || 0) + min * 60000);
  return r.goldBoostUntil;
}
export function fmtLeft(ms) {
  const s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/* ---- Kupon ---- */
export const coupons = () => rewardsState().coupons || 0;

/* ---- Özel görünüm havuzu (yalnızca ödülle açılanlar, sahip olunmayanlar) ---- */
export function cosmeticPool() {
  const pool = [];
  for (const g of SKIN_GAME_IDS) for (const s of SKINS[g]) if (s.reward && !skinOwned(g, s.id)) pool.push({ kind: 'skin', game: g, id: s.id });
  for (const p of APEX_PAINTS) if (p.reward && !paintOwned(p.id)) pool.push({ kind: 'paint', id: p.id });
  for (const t of Object.values(THEMES)) if (t.reward && !themeOwned(t.id)) pool.push({ kind: 'theme', id: t.id });
  return pool;
}

const TABLE = {
  daily: { w: [['gold', 30], ['coupon', 25], ['boost', 25], ['cosmetic', 20]], gold: [600, 1500] },
  round: { w: [['gold', 40], ['coupon', 22], ['boost', 22], ['cosmetic', 16]], gold: [300, 900] }
};
/** Bonus ödül çeker (henüz vermez). r: 0..1 rastgele üreteç (test için). */
export function rollBonus(source = 'round', r = Math.random) {
  const T = TABLE[source] || TABLE.round;
  const total = T.w.reduce((a, [, w]) => a + w, 0);
  let x = r() * total, type = T.w[0][0];
  for (const [k, w] of T.w) { if (x < w) { type = k; break; } x -= w; }
  const goldPack = (mul = 1) => ({ type: 'gold', n: Math.round((T.gold[0] + r() * (T.gold[1] - T.gold[0])) * mul / 50) * 50 });
  if (type === 'gold') return goldPack();
  if (type === 'coupon') return { type: 'coupon', n: 1 };
  if (type === 'boost') return { type: 'boost', min: BOOST_MIN };
  const pool = cosmeticPool();
  if (!pool.length) return goldPack(1.6); // hepsi açıksa büyük altın paketi
  return { type: 'cosmetic', ...pool[Math.floor(r() * pool.length)] };
}
/** Bonusu hesaba işler. Sonuç: aynı nesne (+ ok). */
export function grantBonus(b) {
  const rs = rewardsState();
  if (!b) return null;
  if (b.type === 'gold') state.gold += b.n;
  else if (b.type === 'coupon') rs.coupons = (rs.coupons || 0) + (b.n || 1);
  else if (b.type === 'boost') addGoldBoost(b.min || BOOST_MIN);
  else if (b.type === 'cosmetic') {
    if (b.kind === 'skin') grantSkin(b.game, b.id);
    else if (b.kind === 'paint') grantPaint(b.id);
    else if (b.kind === 'theme' && THEMES[b.id] && !themeOwned(b.id)) state.themesOwned.push(b.id);
  }
  rs.bonusesGot = (rs.bonusesGot || 0) + 1;
  b.ok = true;
  return b;
}
/** Görüntü metni: { icon, title, sub } */
export function bonusInfo(b) {
  if (!b) return { icon: '🎁', title: '', sub: '' };
  if (b.type === 'gold') return { icon: '💰', title: `+${b.n.toLocaleString('tr-TR')} Altın Paketi`, sub: 'Bakiyene eklendi' };
  if (b.type === 'coupon') return { icon: '🎟️', title: 'Ücretsiz Araç Yükseltme Kuponu', sub: `Garaj'da bir yükseltmeyi bedava yap • Kuponların: ${coupons()}` };
  if (b.type === 'boost') return { icon: '⚡', title: `${b.min || BOOST_MIN} Dk 2x Altın Çarpanı`, sub: 'Tüm oyunlarda tur altını iki katı' };
  if (b.kind === 'skin') {
    const g = SKIN_GAMES.find((q) => q.id === b.game);
    const s = SKINS[b.game].find((q) => q.id === b.id);
    return { icon: s.icon, title: `Özel Görünüm: ${s.name}`, sub: `${g.icon} ${g.name} • Dükkân > 🎭 Görünüm'den kuşan` };
  }
  if (b.kind === 'paint') { const p = APEX_PAINTS.find((q) => q.id === b.id); return { icon: p.icon, title: `Özel Araç Boyası: ${p.name}`, sub: '🏔️ Apex Climb • Garaj veya 🎭 Görünüm' }; }
  const t = THEMES[b.id];
  return { icon: '🎨', title: `Özel Tema: ${t.name}`, sub: 'Dükkân > 🎨 Tema sekmesinden kuşan' };
}
