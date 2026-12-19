/* SnapArcade AI — ui/shop.js
 * "{i:shopping-cart} Dükkan & Yükseltme" (üst bardaki {i:coin}) ve "{i:star} Ödül Yolu" (üst bardaki {i:star}) pencereleri.
 * Mantık core/economy.js'te; burası yalnızca çizim + data-action işleyicileri.
 * Animasyonlar yalnızca transform/opacity (css/styles.css: .cap-pod / .cap-reveal). Oyun sırasında açılmaz.
 */
import { AudioManager } from '../core/audio-manager.js';
import {
  CAPSULES, ROAD, THEMES, UPGRADES, UPG_MAX, buyThemeCore, buyUpgradeCore, cardBonusText, cardUpg, cardUpgradeCost, claimRoadCore,
  equipThemeCore, nextRoadStep, openCapsuleCore, roadClaimableCount, roadClaimed, roadReady, shopHasAffordable, themeOwned, totalStars,
  upgradeCost, upgradeLevel, upgradeCardCore,
  cardArtIcons
} from '../core/economy.js';
import { saveState, state } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { renderCollection, renderConsoleLoadout, renderHoloCardHTML, showToast, updateTopHud } from './ui.js';
import { dailyCapsuleHTML } from './adui.js';
import { bonusCardHTML, isWheelSpinning, refreshPityBars, renderLooks, renderWheel } from './rewardui.js';
import { preloadIcons } from './icons.js';

let shopTabId = 'upg';
const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('tr-TR');

function noGold(need) {
  AudioManager.sfx('hit');
  showToast(`{i:coin} ${fmt(need)} altın daha gerekiyor — oyna, kazan!`);
}
function afterChange() {
  saveState();
  updateTopHud();
}

/* ======================= Dükkan ======================= */
export function openShop(tab) {
  preloadIcons(cardArtIcons()); // v2.5.0 kapsül kart sanatı ikonları hazır olsun
  if (state.currentTab === 'game') return;
  if (typeof tab === 'string') shopTabId = tab;
  AudioManager.sfx('click');
  $('shopModal').classList.remove('hidden');
  renderShop();
}
export function closeShop() { $('shopModal')?.classList.add('hidden'); closeCapsule(); }
export function shopTab(t) { shopTabId = t; AudioManager.sfx('click'); renderShop(); }

export function renderShop() {
  const modal = $('shopModal');
  if (!modal || modal.classList.contains('hidden')) return;
  $('shopGold').textContent = fmt(state.gold);
  refreshPityBars(); // {i:bullseye} garanti ödül çubuğu
  if (shopTabId === 'wheel' && isWheelSpinning()) return; // çark dönerken yeniden çizme (animasyon kesilmesin)
  document.querySelectorAll('#shopModal .shop-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === shopTabId));
  const body = $('shopBody');
  if (shopTabId === 'upg') body.innerHTML = renderUpgrades();
  else if (shopTabId === 'cap') body.innerHTML = renderCapsules();
  else if (shopTabId === 'look') body.innerHTML = renderLooks();
  else if (shopTabId === 'wheel') body.innerHTML = renderWheel();
  else body.innerHTML = renderThemes();
}

function pips(lv, max) {
  return `<span class="upg-pips" aria-label="Seviye ${lv}/${max}">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span>`;
}
function renderUpgrades() {
  return `<p class="text-[11px] text-slate-400 mb-2">Kalıcı yetenekler her oyunda geçerli. Seviye arttıkça fiyat yükselir.</p>` + UPGRADES.map((u) => {
    const lv = upgradeLevel(u.id), cost = upgradeCost(u.id);
    const can = cost != null && state.gold >= cost;
    return `<div class="shop-row" data-upg="${u.id}">
      <div class="text-2xl leading-none">${u.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="text-[13px] font-black text-white truncate">${u.name}</div>
        <div class="text-[10px] text-slate-400">${u.per} • Şu an: <b class="text-amber-200">${lv ? u.fx(lv) : '—'}</b></div>
        <div class="mt-1 flex items-center gap-2">${pips(lv, UPG_MAX)}<span class="text-[10px] font-bold text-slate-300">Lv. ${lv}/${UPG_MAX}</span></div>
      </div>
      ${cost == null
        ? '<span class="shop-max">MAKS</span>'
        : `<button data-action="buyUpgrade" data-args='["${u.id}"]' class="arcade-btn btn-3d shop-buy ${can ? '' : 'poor'}">{i:coin} ${fmt(cost)}</button>`}
    </div>`;
  }).join('');
}
function renderCapsules() {
  const caps = Object.values(CAPSULES).map((c) => {
    const can = state.gold >= c.cost;
    return `<div class="shop-row" data-cap="${c.id}">
      <div class="cap-icon ${c.id}">${c.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="text-[13px] font-black text-white">${c.name}</div>
        <div class="text-[10px] text-slate-400 leading-snug">${c.desc}</div>
      </div>
      <button data-action="buyCapsule" data-args='["${c.id}"]' class="arcade-btn btn-3d shop-buy ${can ? '' : 'poor'}">{i:coin} ${fmt(c.cost)}</button>
    </div>`;
  }).join('');
  return `${dailyCapsuleHTML()}${caps}
    <div class="mt-3 p-3 rounded-2xl bg-slate-900/80 border border-white/10 text-[11px] text-slate-300">
      {i:dna} Füzyon Çekirdeği: <b id="shopCores" class="text-fuchsia-300">${state.fusionCores || 0}</b> — Füzyon Lab'da altın yerine harcanır ve yeni karta +5 istatistik verir.
    </div>
    <div class="mt-2 p-3 rounded-2xl bg-slate-900/80 border border-white/10 text-[11px] text-slate-300">
      {i:up-arrow} <b>Kart Güç yükseltmesi</b> Koleksiyon ekranında: her kartın altındaki <b>Güç</b> butonuyla (Güç 1 → 5).
      <button data-action="goCollection" class="arcade-btn ml-1 px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-black">{i:joker} Koleksiyona git</button>
    </div>`;
}
function renderThemes() {
  return `<p class="text-[11px] text-slate-400 mb-2">Arayüz vurgu tonu ve oyun içi parçacık/yazı renkleri değişir.</p>
  <div class="grid grid-cols-2 gap-2">` + Object.values(THEMES).map((t) => {
    const owned = themeOwned(t.id), on = state.theme === t.id;
    let btn;
    if (on) btn = '<span class="shop-max on">{i:check-mark} Kuşanıldı</span>';
    else if (owned) btn = `<button data-action="equipTheme" data-args='["${t.id}"]' class="arcade-btn btn-3d shop-buy">Kuşan</button>`;
    else if (t.road) btn = '<span class="shop-max">{i:star} Ödül Yolu</span>';
    else if (t.reward) btn = '<span class="shop-max">{i:wrapped-gift} Reklam Ödülü</span>';
    else btn = `<button data-action="buyTheme" data-args='["${t.id}"]' class="arcade-btn btn-3d shop-buy ${state.gold >= t.cost ? '' : 'poor'}">{i:coin} ${fmt(t.cost)}</button>`;
    return `<div class="theme-card ${on ? 'on' : ''}" data-theme-id="${t.id}">
      <div class="theme-swatch">${t.c.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="text-[12px] font-black text-white mt-1.5 truncate">${t.name}</div>
      <div class="mt-1.5">${btn}</div>
    </div>`;
  }).join('') + '</div>';
}

export function buyUpgrade(id) {
  const r = buyUpgradeCore(id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('powerup');
  const u = UPGRADES.find((x) => x.id === id);
  showToast(`${u.icon} ${u.name} Lv. ${r.level}! (${u.fx(r.level)})`);
  afterChange(); renderShop();
}
export function buyTheme(id) {
  const r = buyThemeCore(id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  equipThemeCore(id);
  AudioManager.sfx('record');
  showToast(`{i:artist-palette} ${THEMES[id].name} teması açıldı ve kuşanıldı!`);
  afterChange(); renderShop();
}
export function equipTheme(id) {
  if (!equipThemeCore(id)) return;
  AudioManager.sfx('click');
  showToast(`{i:artist-palette} Tema: ${THEMES[id].name}`);
  afterChange(); renderShop(); renderRoad();
}

/* ---- Kapsül açılışı (transform/opacity animasyonu) ---- */
let revealTimer = null;
export function buyCapsule(kind) {
  const res = openCapsuleCore(kind);
  if (!res.ok) { if (res.reason === 'altin') noGold(res.need); return; }
  showCapsuleReveal(kind, res);
  afterChange(); renderShop();
}
/** bonus: Günlük Kapsül'ün reklam bonus ödülü (v1.6.0), kartın altında gösterilir. */
export function showCapsuleReveal(kind, res, bonus = null) {
  const ov = $('capsuleReveal');
  if (!ov) return;
  if (res.type === 'card') getCardImage(res.card);
  const cap = CAPSULES[kind] || CAPSULES.std;
  $('capPod').textContent = cap.icon;
  $('capResult').innerHTML = res.type === 'card'
    ? `<div class="text-[11px] font-black text-amber-200 mb-1">${res.card.rarity === 'MİTİK' || res.card.rarity === 'EFSANEVİ' ? '{i:sparkles} MUHTEŞEM ÇEKİLİŞ! {i:sparkles}' : 'Yeni kart!'}</div>${renderHoloCardHTML(res.card, false)}
       <button data-action="equipRevealed" data-args='["${res.card.id}"]' class="arcade-btn btn-3d mt-2 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#00f5d4] to-cyan-500 text-slate-950 font-black text-xs">{i:check-mark-button} Hemen Kuşan</button>`
    : `<div class="text-6xl">{i:dna}</div><div class="text-base font-black text-fuchsia-200 mt-2">+${res.n} Füzyon Çekirdeği</div>
       <div class="text-[11px] text-slate-300 mt-1">Toplam: ${state.fusionCores} — Füzyon Lab'da bedava ve güçlü füzyon!</div>`;
  if (bonus) $('capResult').insertAdjacentHTML('beforeend', `<div class="mt-2">${bonusCardHTML(bonus, '{i:wrapped-gift} GÜNLÜK BONUS')}</div>`);
  ov.classList.remove('hidden', 'revealed');
  void ov.offsetWidth; // animasyonu baştan başlat
  ov.classList.add('opening');
  AudioManager.sfx('fusion');
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => {
    ov.classList.remove('opening'); ov.classList.add('revealed');
    const big = res.type === 'card' && (res.card.rarity === 'MİTİK' || res.card.rarity === 'EFSANEVİ');
    AudioManager.sfx(big ? 'record' : 'powerup');
  }, 750);
}
export function closeCapsule() {
  clearTimeout(revealTimer); revealTimer = null;
  const ov = $('capsuleReveal');
  if (ov) ov.classList.add('hidden');
}
export function isCapsuleOpen() { const ov = $('capsuleReveal'); return !!ov && !ov.classList.contains('hidden'); }
export function equipRevealed(id) {
  const c = state.cards.find((x) => x.id === id);
  if (!c) return;
  if (c.role === 'hero') state.activeHeroId = id;
  if (c.role === 'map') state.activeMapId = id;
  if (c.role === 'weapon') state.activeWeaponId = id;
  AudioManager.sfx('click');
  showToast(`{i:check-mark-button} ${c.name} kuşanıldı!`);
  afterChange(); renderConsoleLoadout(); closeCapsule();
}
export function goCollection() {
  closeShop();
  import('./ui.js').then((m) => m.switchTab('collection'));
}

/* ---- Koleksiyon: kart Güç yükseltmesi ---- */
export function upgradeCard(id) {
  const r = upgradeCardCore(id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('powerup');
  showToast(`{i:up-arrow} ${r.card.name} Güç ${r.level}! ${cardBonusText(r.card)}`);
  afterChange();
  if (state.currentTab === 'collection') renderCollection();
  renderConsoleLoadout();
}
/** Koleksiyon kartının altındaki Güç satırı. */
export function cardUpgradeHTML(c) {
  const lv = cardUpg(c), cost = cardUpgradeCost(c);
  return `<div class="card-upg">
    <div class="min-w-0"><div class="text-[11px] font-black text-amber-200">{i:up-arrow} Güç ${lv}/5</div><div class="text-[10px] text-slate-400 truncate">${cardBonusText(c)}</div></div>
    ${cost == null ? '<span class="shop-max">MAKS</span>'
      : `<button data-action="upgradeCard" data-args='["${c.id}"]' class="arcade-btn btn-3d shop-buy ${state.gold >= cost ? '' : 'poor'}">{i:coin} ${fmt(cost)}</button>`}
  </div>`;
}

/* ======================= Ödül Yolu ======================= */
export function openRoad() {
  if (state.currentTab === 'game') return;
  AudioManager.sfx('click');
  $('roadModal').classList.remove('hidden');
  renderRoad();
}
export function closeRoad() { $('roadModal')?.classList.add('hidden'); }
export function renderRoad() {
  const modal = $('roadModal');
  if (!modal || modal.classList.contains('hidden')) return;
  const stars = totalStars();
  const next = nextRoadStep(stars);
  const prevStars = [...ROAD].reverse().find((s) => s.stars <= stars)?.stars || 0;
  const pct = next ? Math.round(((stars - prevStars) / (next.stars - prevStars)) * 100) : 100;
  $('roadStars').textContent = stars;
  $('roadNext').textContent = next ? `Sonraki hedef: ${next.stars} {i:star} (${next.stars - stars} kaldı)` : 'Tüm basamaklar açıldı! {i:crown}';
  $('roadBarFill').style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100))})`;
  $('roadBody').innerHTML = ROAD.map((st, i) => {
    const got = roadClaimed(i), ready = roadReady(i, stars);
    const state3 = got ? 'got' : ready ? 'ready' : 'locked';
    return `<div class="road-step ${state3}" data-step="${i}">
      <div class="road-node">${got ? '{i:check-mark}' : st.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="text-[11px] font-black ${ready ? 'text-amber-200' : 'text-slate-300'}">${st.stars} {i:star}</div>
        <div class="text-[12px] font-bold text-white leading-snug">${st.label}</div>
      </div>
      ${got ? '<span class="shop-max on">Alındı</span>'
        : ready ? `<button data-action="claimRoad" data-args="[${i}]" class="arcade-btn btn-3d shop-buy road-claim">{i:wrapped-gift} Al</button>`
        : `<span class="shop-max">{i:locked} ${st.stars - stars}</span>`}
    </div>`;
  }).join('');
  // Unvanlar
  const tl = $('roadTitles');
  tl.innerHTML = state.titles.length
    ? state.titles.map((t) => `<button data-action="equipTitle" data-args='${JSON.stringify([t])}' class="arcade-btn title-chip ${state.title === t ? 'on' : ''}">{i:label} ${t}</button>`).join('')
      + (state.title ? '<button data-action="equipTitle" data-args=\'[""]\' class="arcade-btn title-chip">Unvanı kaldır</button>' : '')
    : '<span class="text-[11px] text-slate-400">Ödül Yolu basamaklarından unvan aç; üst barda ve skor kartında görünür.</span>';
}
export function claimRoad(i) {
  const r = claimRoadCore(Number(i));
  if (!r.ok) return;
  AudioManager.sfx('record');
  showToast(`{i:wrapped-gift} ${r.gained.join(' • ')}`);
  if (r.card) getCardImage(r.card);
  afterChange(); renderRoad();
  if (r.capsule) showCapsuleReveal('std', r.capsule);
  else if (r.card) showCapsuleReveal(r.card.rarity === 'EFSANEVİ' ? 'rare' : 'std', { type: 'card', card: r.card });
}
export function equipTitle(t) {
  if (t && !state.titles.includes(t)) return;
  state.title = t || '';
  AudioManager.sfx('click');
  afterChange(); renderRoad();
}

/* ---- Üst bar bildirim noktaları + unvan ---- */
export function refreshEconomyHud() {
  $('shopDot')?.classList.toggle('hidden', !shopHasAffordable());
  $('roadDot')?.classList.toggle('hidden', roadClaimableCount() === 0);
  const ht = $('hudTitle');
  if (ht) ht.textContent = state.title || 'Oyuncu';
  renderShop();
}
