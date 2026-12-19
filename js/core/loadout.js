/* SnapArcade AI — core/loadout.js
 * Ekipman pasif bonusları: Kahraman / Silah / Harita yuvaları + Füzyon kartı oyunda GERÇEK etki yapar.
 *  - Kahraman  -> başlangıç kalkanı (def >= 85 ise +1)            [shields]
 *  - Silah     -> skor çarpanı (atk ve nadirliğe göre)            [scoreMul]
 *  - Harita    -> mıknatıs / toplama yarıçapı + altın çarpanı      [magnetMul, coinMul]
 *  - Füzyon    -> kombo koruması (kombo bir kez bozulmaz)          [comboGuard]
 * Oyun başında etkin bonuslar 1.5 sn'lik bir rozetle gösterilir (yalnızca transform/opacity animasyonu).
 */
import { getActiveHero, getActiveMap, getActiveWeapon } from './state.js';
import { cardUpg, upgradeEffects } from './economy.js';

const RARITY_TIER = { 'NADİR': 1, 'EPİK': 2, 'EFSANEVİ': 3, 'MİTİK': 4 };
const tierOf = (c) => (c && RARITY_TIER[c.rarity]) || 0;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isFusion = (c) => !!c && (String(c.id || '').startsWith('fus_') || c.rarity === 'MİTİK');

let last = null;

/** Etkin ekipmandan bonusları hesaplar (saf fonksiyon; kart verisi bozuksa güvenli varsayılanlar). */
export function computeLoadout(hero = getActiveHero(), weapon = getActiveWeapon(), map = getActiveMap()) {
  // Kart Güç seviyesi (1-5, Dükkan/Koleksiyon'dan altınla yükseltilir) bonusları büyütür
  const hu = cardUpg(hero), wu = cardUpg(weapon), mu = cardUpg(map);
  const up = upgradeEffects(); // kalıcı yükseltmeler
  const shields = hero ? 1 + (num(hero.def) >= 85 ? 1 : 0) + (hu >= 4 ? 1 : 0) : 0;
  const scoreMul = weapon ? +(1 + Math.min(200, Math.max(0, num(weapon.atk))) / 400 + tierOf(weapon) * 0.03 + (wu - 1) * 0.04).toFixed(2) : 1;
  const magnetMul = map ? +(1.15 + tierOf(map) * 0.1 + (mu - 1) * 0.06).toFixed(2) : 1;
  const coinMul = +((map ? 1 + tierOf(map) * 0.05 + (mu - 1) * 0.03 : 1) * up.goldMul).toFixed(2);
  const comboGuard = [hero, weapon, map].some(isFusion) ? 1 : 0;
  return { shields, scoreMul, magnetMul, coinMul, comboGuard, powerDurMul: up.powerDurMul, comboBonus: up.comboBonus, feverBonus: up.feverBonus,
    heroName: hero?.name || '', weaponName: weapon?.name || '', mapName: map?.name || '' };
}

/** Oyun başlarken çağrılır; son hesap finishGame (altın çarpanı) için saklanır. */
export function startLoadout() { last = computeLoadout(); return last; }
export function getLoadout() { return last || computeLoadout(); }

export function loadoutBadgeItems(lo, mode) {
  const items = [];
  if (lo.shields > 0) items.push(mode === 'smash' ? `{i:shield} +${lo.shields} atış` : `{i:shield} Kalkan x${lo.shields}`);
  if (lo.scoreMul > 1) items.push(`{i:crossed-swords} Skor x${lo.scoreMul}`);
  if (lo.magnetMul > 1) items.push(`{i:magnet} Mıknatıs +${Math.round((lo.magnetMul - 1) * 100)}%`);
  if (lo.coinMul > 1) items.push(`{i:coin} Altın x${lo.coinMul}`);
  if (lo.comboGuard) items.push('{i:dna} Kombo koruması');
  if (lo.powerDurMul > 1) items.push(`{i:stopwatch} Güç +%${Math.round((lo.powerDurMul - 1) * 100)}`);
  if (lo.comboBonus > 0) items.push(`{i:link} Kombo +${lo.comboBonus} sn`);
  if (lo.feverBonus > 0) items.push(`{i:fire} Ateş +${lo.feverBonus} sn`);
  return items;
}

let badgeTimer = null;
/** 1.5 sn'lik etkin bonus rozeti (oyun alanının altında; dokunmayı engellemez). */
export function showLoadoutBadge(lo, mode) {
  const el = document.getElementById('loadoutBadge');
  if (!el) return;
  const items = loadoutBadgeItems(lo, mode);
  if (!items.length) { el.classList.remove('show'); return; }
  el.textContent = items.join('  •  ');
  el.classList.remove('show');
  void el.offsetWidth; // animasyonu baştan başlat
  el.classList.add('show');
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => el.classList.remove('show'), 1500);
}
export function hideLoadoutBadge() {
  clearTimeout(badgeTimer); badgeTimer = null;
  document.getElementById('loadoutBadge')?.classList.remove('show');
}
