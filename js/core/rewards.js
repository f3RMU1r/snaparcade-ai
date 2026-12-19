/* SnapArcade AI — core/rewards.js (v1.6.0)
 * Ödüllü reklamları değerli kılan bonus ödüller:
 *  - {i:money-bag} Yüksek altın paketi
 *  - {i:admission-tickets} Ücretsiz Araç Yükseltme Kuponu (Garaj'da altın yerine harcanır)
 *  - {i:high-voltage} 15 dk 2x Altın Çarpanı (gerçek saatle; üst üste eklenir, en fazla 2 saat)
 *  - {i:artist-palette} Özel görünüm: oyun skini (Altın Efsane), Altın Kaplama araç boyası, Prizma teması (yalnızca ödül)
 * Kaynaklar: Dükkân > Günlük Kapsül ('daily') ve tur sonu 2x reklam ödülü ('round').
 * Saf mantık; çizim ui/rewardui.js'te.
 */
import { state } from './state.js';
import { SKINS, SKIN_GAMES, SKIN_GAME_IDS, grantSkin, skinOwned } from '../config/cosmetics.js';
import { APEX_PAINTS, grantPaint, paintOwned } from '../config/apex.js';
import { THEMES, themeOwned } from './economy.js';

export const BOOST_MIN = 15;
const BOOST_MAX_MS = 2 * 60 * 60 * 1000;

/* v1.6.1 sabitleri */
export const PITY_COUPON_AT = 3;     // 3. ödüllü reklam: garanti {i:admission-tickets} kupon
export const PITY_CHEST_AT = 5;      // 5. ödüllü reklam: {i:trophy} Süper Sandık, sayaç başa döner
export const AD_FREE_MIN = 30;       // ödüllü izleyince geçiş reklamı kapalı süresi
export const AD_FREE_MAX_MS = 2 * 60 * 60 * 1000;
export const TOPUP_MAX_GAP = 500;    // "İzle & Tamamla": en fazla 500 altın eksik
export const TOPUP_DAILY = 3;        // günde en fazla 3 kez
export const WHEEL_AD_DAILY = 3;     // Şans Çarkı: 1 ücretsiz + reklamla en fazla 3 ekstra
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DEFAULT_RW = () => ({ coupons: 0, goldBoostUntil: 0, bonusesGot: 0, pity: 0, pityCycles: 0, adFreeUntil: 0,
  topupDay: '', topupCount: 0, wheelDay: '', wheelFreeUsed: false, wheelAds: 0, wheelSpins: 0 });
export function rewardsState() {
  if (!state.rewards || typeof state.rewards !== 'object') state.rewards = DEFAULT_RW();
  return state.rewards;
}
export function sanitizeRewards(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = (v, max) => { const x = Number(v); return Number.isFinite(x) ? Math.max(0, Math.min(max, Math.floor(x))) : 0; };
  const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const now = Date.now();
  let until = n(r.goldBoostUntil, 1e15);
  if (until > now + BOOST_MAX_MS) until = now + BOOST_MAX_MS; // saat oynamasına karşı tavan
  let af = n(r.adFreeUntil, 1e15);
  if (af > now + AD_FREE_MAX_MS) af = now + AD_FREE_MAX_MS;
  return { coupons: n(r.coupons, 999), goldBoostUntil: until, bonusesGot: n(r.bonusesGot, 1e9),
    pity: n(r.pity, PITY_CHEST_AT - 1), pityCycles: n(r.pityCycles, 1e9), adFreeUntil: af,
    topupDay: day(r.topupDay), topupCount: n(r.topupCount, TOPUP_DAILY),
    wheelDay: day(r.wheelDay), wheelFreeUsed: r.wheelFreeUsed === true, wheelAds: n(r.wheelAds, WHEEL_AD_DAILY), wheelSpins: n(r.wheelSpins, 1e9) };
}

/* ---- {i:bell-with-slash} Geçiş reklamı kapalı süresi (her ödüllü reklamla +30 dk, en fazla 2 saat) ---- */
export const adFreeLeftMs = (now = Date.now()) => Math.max(0, (rewardsState().adFreeUntil || 0) - now);
export const adFreeActive = (now = Date.now()) => adFreeLeftMs(now) > 0;
export function addAdFree(min = AD_FREE_MIN, now = Date.now()) {
  const r = rewardsState();
  r.adFreeUntil = Math.min(now + AD_FREE_MAX_MS, Math.max(now, r.adFreeUntil || 0) + min * 60000);
  return r.adFreeUntil;
}

/* ---- {i:bullseye} Garanti ilerleme (pity) sayacı: toplam, günlük değil ---- */
export const pityCount = () => rewardsState().pity || 0;
/** Süper Sandık: yüksek altın + (açılmamış görünüm varsa %50 şans) ; hepsi açıksa ek büyük altın paketi. */
export function rollSuperChest(r = Math.random) {
  const gold = Math.round((1500 + r() * 1000) / 50) * 50;
  const pool = cosmeticPool();
  if (!pool.length) return { type: 'chest', gold, extraGold: 2000 };
  if (r() < 0.5) return { type: 'chest', gold, cosmetic: pool[Math.floor(r() * pool.length)] };
  return { type: 'chest', gold };
}
/** Her tamamlanan ödüllü reklamda çağrılır. Dönen: garanti ödül (verildi) ya da null. */
export function notePityAd(r = Math.random) {
  const rs = rewardsState();
  rs.pity = (rs.pity || 0) + 1;
  let out = null;
  if (rs.pity === PITY_COUPON_AT) out = grantBonus({ type: 'coupon', n: 1, pity: PITY_COUPON_AT });
  else if (rs.pity >= PITY_CHEST_AT) { out = grantBonus({ ...rollSuperChest(r), pity: PITY_CHEST_AT }); rs.pity = 0; rs.pityCycles = (rs.pityCycles || 0) + 1; }
  return out;
}

/* ---- {i:clapper-board} İzle & Tamamla (eksik altın <= 500, günde 3) ---- */
function topupDayFix(now = new Date()) {
  const rs = rewardsState(), k = dayKey(now);
  if (rs.topupDay !== k) { rs.topupDay = k; rs.topupCount = 0; }
  return rs;
}
export const topupLeft = () => Math.max(0, TOPUP_DAILY - topupDayFix().topupCount);
/** Eksik miktar (tamamlanabiliyorsa) yoksa 0. */
export function topupNeed(cost) {
  const need = Math.ceil(Number(cost) - state.gold);
  return need > 0 && need <= TOPUP_MAX_GAP && topupLeft() > 0 ? need : 0;
}
/** Reklam izlendi: eksik altını ekler ve hakkı düşer. */
export function applyTopup(need) {
  const rs = topupDayFix();
  if (need <= 0 || need > TOPUP_MAX_GAP || rs.topupCount >= TOPUP_DAILY) return false;
  rs.topupCount++;
  state.gold += need;
  return true;
}

/* ---- {i:ferris-wheel} Günlük Şans Çarkı ---- */
export const WHEEL_SLICES = [
  { id: 'g150', icon: '{i:money-bag}', label: '150', col: '#f59e0b', w: 22, b: { type: 'gold', n: 150 } },
  { id: 'coupon', icon: '{i:admission-tickets}', label: 'Kupon', col: '#a78bfa', w: 12, b: { type: 'coupon', n: 1 } },
  { id: 'g300', icon: '{i:money-bag}', label: '300', col: '#fb923c', w: 17, b: { type: 'gold', n: 300 } },
  { id: 'boost', icon: '{i:high-voltage}', label: '2x 15dk', col: '#facc15', w: 12, b: { type: 'boost', min: BOOST_MIN } },
  { id: 'g600', icon: '{i:money-bag}', label: '600', col: '#f97316', w: 10, b: { type: 'gold', n: 600 } },
  { id: 'rare', icon: '{i:crown}', label: 'Nadir', col: '#ec4899', w: 3, b: { type: 'cosmetic' } },
  { id: 'g1000', icon: '{i:money-bag}', label: '1000', col: '#ef4444', w: 5, b: { type: 'gold', n: 1000 } },
  { id: 'g250', icon: '{i:money-bag}', label: '250', col: '#eab308', w: 19, b: { type: 'gold', n: 250 } }
];
function wheelDayFix(now = new Date()) {
  const rs = rewardsState(), k = dayKey(now);
  if (rs.wheelDay !== k) { rs.wheelDay = k; rs.wheelFreeUsed = false; rs.wheelAds = 0; }
  return rs;
}
export function wheelStatus() {
  const rs = wheelDayFix();
  return { free: !rs.wheelFreeUsed, adsLeft: Math.max(0, WHEEL_AD_DAILY - rs.wheelAds), spins: rs.wheelSpins || 0 };
}
/** mode: 'free' | 'ad'. Dilim seçer, ödülü verir. Dönen: { ok, index, bonus } */
export function spinWheel(mode = 'free', r = Math.random) {
  const rs = wheelDayFix();
  if (mode === 'free' ? rs.wheelFreeUsed : rs.wheelAds >= WHEEL_AD_DAILY) return { ok: false, reason: mode === 'free' ? 'kullanildi' : 'sinir' };
  if (mode === 'free') rs.wheelFreeUsed = true; else rs.wheelAds++;
  rs.wheelSpins = (rs.wheelSpins || 0) + 1;
  const total = WHEEL_SLICES.reduce((a, s) => a + s.w, 0);
  let x = r() * total, index = 0;
  for (let i = 0; i < WHEEL_SLICES.length; i++) { if (x < WHEEL_SLICES[i].w) { index = i; break; } x -= WHEEL_SLICES[i].w; }
  let b = { ...WHEEL_SLICES[index].b };
  if (b.type === 'cosmetic') {
    const pool = cosmeticPool();
    b = pool.length ? { type: 'cosmetic', ...pool[Math.floor(r() * pool.length)] } : { type: 'gold', n: 1500 }; // hepsi açıksa yüksek altın
  }
  return { ok: true, index, bonus: grantBonus(b) };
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
  else if (b.type === 'chest') {
    state.gold += (b.gold || 0) + (b.extraGold || 0);
    const c = b.cosmetic;
    if (c) { if (c.kind === 'skin') grantSkin(c.game, c.id); else if (c.kind === 'paint') grantPaint(c.id); else if (c.kind === 'theme' && THEMES[c.id] && !themeOwned(c.id)) state.themesOwned.push(c.id); }
  }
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
  if (!b) return { icon: '{i:wrapped-gift}', title: '', sub: '' };
  if (b.type === 'gold') return { icon: '{i:money-bag}', title: `+${b.n.toLocaleString('tr-TR')} Altın Paketi`, sub: 'Bakiyene eklendi' };
  if (b.type === 'coupon') return { icon: '{i:admission-tickets}', title: 'Ücretsiz Araç Yükseltme Kuponu', sub: `Garaj'da bir yükseltmeyi bedava yap • Kuponların: ${coupons()}` };
  if (b.type === 'boost') return { icon: '{i:high-voltage}', title: `${b.min || BOOST_MIN} Dk 2x Altın Çarpanı`, sub: 'Tüm oyunlarda tur altını iki katı' };
  if (b.type === 'chest') {
    const g = ((b.gold || 0) + (b.extraGold || 0)).toLocaleString('tr-TR');
    const extra = b.cosmetic ? ` + ${bonusInfo({ type: 'cosmetic', ...b.cosmetic }).title}` : b.extraGold ? ' (tüm görünümler açık: büyük altın paketi)' : '';
    return { icon: '{i:trophy}', title: `Süper Sandık: +${g} Altın`, sub: `Garanti ödül${extra}` };
  }
  if (b.kind === 'skin') {
    const g = SKIN_GAMES.find((q) => q.id === b.game);
    const s = SKINS[b.game].find((q) => q.id === b.id);
    return { icon: s.icon, title: `Özel Görünüm: ${s.name}`, sub: `${g.icon} ${g.name} • Dükkân > {i:performing-arts} Görünüm'den kuşan` };
  }
  if (b.kind === 'paint') { const p = APEX_PAINTS.find((q) => q.id === b.id); return { icon: p.icon, title: `Özel Araç Boyası: ${p.name}`, sub: '{i:snow-capped-mountain} Apex Climb • Garaj veya {i:performing-arts} Görünüm' }; }
  const t = THEMES[b.id];
  return { icon: '{i:artist-palette}', title: `Özel Tema: ${t.name}`, sub: 'Dükkân > {i:artist-palette} Tema sekmesinden kuşan' };
}
