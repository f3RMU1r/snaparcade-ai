/* SnapArcade AI — ui/rewardui.js (v1.6.0)
 * Bonus ödül kartları (Günlük Kapsül + tur sonu), "{i:high-voltage} 2x Altın" sayacı ve Dükkân > {i:performing-arts} Görünüm sekmesi.
 * Sayaç: yalnızca çarpan aktifken tek bir 1 sn'lik zamanlayıcı çalışır, süre bitince kendini durdurur.
 */
import { AudioManager } from '../core/audio-manager.js';
import { saveState, state } from '../core/state.js';
import {
  PITY_CHEST_AT, PITY_COUPON_AT, TOPUP_DAILY, WHEEL_AD_DAILY, WHEEL_SLICES, adFreeActive, adFreeLeftMs, applyTopup, bonusInfo,
  coupons, fmtLeft, goldBoostActive, goldBoostLeftMs, pityCount, spinWheel, topupLeft, topupNeed, wheelStatus
} from '../core/rewards.js';
import { rewardedPlacementVisible } from '../core/ads.js';
import { currentGame } from '../core/engine.js';
import { SKINS, SKIN_GAMES, buySkinCore, equipSkinCore, equippedSkin, skinOwned } from '../config/cosmetics.js';
import { APEX_PAINTS, apexState, buyPaint, equipPaint, paintOwned } from '../config/apex.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('tr-TR');

/** Bonus ödül kartı (kapsül açılışı ve tur sonu ekranında). */
export function bonusCardHTML(b, label = '{i:wrapped-gift} BONUS ÖDÜL') {
  const i = bonusInfo(b);
  return `<div class="bonus-card" data-bonus="${b.type}${b.kind ? ':' + b.kind : ''}">
    <div class="bonus-icon">${i.icon}</div>
    <div class="min-w-0 text-left">
      <div class="text-[9px] font-black tracking-wider text-amber-300">${label}</div>
      <div class="text-[13px] font-black text-white leading-tight">${i.title}</div>
      <div class="text-[10px] text-slate-300 leading-snug">${i.sub}</div>
    </div>
  </div>`;
}

/* ---- Tur sonu bonusu (2x reklam ödülüyle birlikte) ---- */
export function resetRoundBonus() {
  const st = $('rewStage');
  if (st) { st.innerHTML = ''; st.classList.add('hidden'); }
  const el = $('rewBonus');
  if (el) { el.innerHTML = ''; el.classList.add('hidden'); }
  const bl = $('rewBoostNote');
  if (bl) bl.classList.add('hidden');
}
export function showRoundBonus(b) {
  const el = $('rewBonus');
  if (!el || !b) return;
  el.innerHTML = bonusCardHTML(b, '{i:wrapped-gift} REKLAM BONUSU');
  el.classList.remove('hidden');
}
/** Tur sonunda 2x Altın Çarpanı uygulandıysa küçük not. */
export function showBoostNote(on) {
  const bl = $('rewBoostNote');
  if (!bl) return;
  bl.classList.toggle('hidden', !on);
  if (on) bl.innerHTML = `{i:high-voltage} 2x Altın Çarpanı uygulandı • kalan <b data-boost-left>${fmtLeft(goldBoostLeftMs())}</b>`;
}

/* ---- {i:high-voltage} 2x Altın + {i:bell-with-slash} reklamsız süre sayaçları (tek zamanlayıcı, yalnızca biri aktifken) ---- */
let boostTimer = null;
export function refreshBoostChip() {
  const on = goldBoostActive(), af = adFreeActive();
  $('boostChip')?.classList.toggle('hidden', !on);
  document.querySelectorAll('[data-boost-left]').forEach((e) => { e.textContent = on ? fmtLeft(goldBoostLeftMs()) : '0:00'; });
  $('adFreeChip')?.classList.toggle('hidden', !af);
  document.querySelectorAll('[data-adfree-left]').forEach((e) => { e.textContent = af ? fmtLeft(adFreeLeftMs()) : '0:00'; });
  $('rewAdFree')?.classList.toggle('hidden', !af);
  if ((on || af) && !boostTimer) boostTimer = setInterval(refreshBoostChip, 1000);
  else if (!on && !af && boostTimer) { clearInterval(boostTimer); boostTimer = null; }
}
export const boostTimerRunning = () => !!boostTimer;

/* ---- Dükkân > {i:performing-arts} Görünüm ---- */
function priceBtn(action, args, cost) {
  return `<button data-action="${action}" data-args='${JSON.stringify(args)}' class="arcade-btn btn-3d shop-buy ${state.gold >= cost ? '' : 'poor'}">{i:coin} ${fmt(cost)}</button>`;
}
export function renderLooks() {
  const boost = goldBoostActive()
    ? `<div class="mb-2 p-2.5 rounded-2xl bg-amber-400/10 border border-amber-300/40 text-[11px] text-amber-100">{i:high-voltage} <b>2x Altın Çarpanı aktif</b> • kalan <b data-boost-left>${fmtLeft(goldBoostLeftMs())}</b></div>` : '';
  const games = SKIN_GAMES.map((g) => {
    const cur = equippedSkin(g.id);
    const rows = SKINS[g.id].map((s) => {
      const owned = skinOwned(g.id, s.id), on = cur === s.id;
      let btn;
      if (on) btn = '<span class="shop-max on">{i:check-mark} Kuşanıldı</span>';
      else if (owned) btn = `<button data-action="equipSkin" data-args='["${g.id}","${s.id}"]' class="arcade-btn btn-3d shop-buy">Kuşan</button>`;
      else if (s.reward) btn = '<span class="shop-max">{i:wrapped-gift} Reklam Ödülü</span>';
      else btn = `<div class="flex flex-col items-start gap-1">${priceBtn('buySkin', [g.id, s.id], s.cost)}${topupBtnHTML('skin', [g.id, s.id], s.cost)}</div>`;
      return `<div class="look-card ${on ? 'on' : ''}" data-skin="${g.id}:${s.id}">
        <div class="text-2xl leading-none">${s.icon}</div>
        <div class="text-[11px] font-black text-white mt-1 truncate">${s.name}</div>
        <div class="text-[9px] text-slate-400 leading-snug h-6 overflow-hidden">${s.desc}</div>
        <div class="mt-1">${btn}</div>
      </div>`;
    }).join('');
    return `<div class="text-[10px] font-black uppercase tracking-wider text-slate-400 mt-3 mb-1.5">${g.icon} ${g.name}</div>
      <div class="grid grid-cols-2 gap-2">${rows}</div>`;
  }).join('');
  const paint = apexState().paint;
  const paints = APEX_PAINTS.map((p) => {
    const owned = paintOwned(p.id), on = paint === p.id;
    let btn;
    if (on) btn = '<span class="shop-max on">{i:check-mark} Kuşanıldı</span>';
    else if (owned) btn = `<button data-action="equipPaintLook" data-args='["${p.id}"]' class="arcade-btn btn-3d shop-buy">Kuşan</button>`;
    else if (p.reward) btn = '<span class="shop-max">{i:wrapped-gift} Reklam Ödülü</span>';
    else btn = `<div class="flex flex-col items-start gap-1">${priceBtn('buyPaintLook', [p.id], p.cost)}${topupBtnHTML('paint', [p.id], p.cost)}</div>`;
    const sw = p.col ? [p.col.body, p.col.trim, p.col.helmet] : ['#f97316', '#fde68a', '#ef4444'];
    return `<div class="look-card ${on ? 'on' : ''}" data-paint="${p.id}">
      <div class="theme-swatch">${sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="text-[11px] font-black text-white mt-1 truncate">${p.icon} ${p.name}</div>
      <div class="mt-1">${btn}</div>
    </div>`;
  }).join('');
  return `<p class="text-[11px] text-slate-400 mb-1">Kahramanının oyundaki modeli değişir (kart görselin korunur). {i:crown} Altın modeller yalnızca reklam bonusuyla düşer.</p>
    ${boost}${games}
    <div class="text-[10px] font-black uppercase tracking-wider text-slate-400 mt-3 mb-1.5">{i:snow-capped-mountain} Apex Climb • Araç Boyası</div>
    <div class="grid grid-cols-2 gap-2">${paints}</div>
    <div class="mt-3 p-3 rounded-2xl bg-slate-900/80 border border-white/10 text-[11px] text-slate-300">{i:admission-tickets} Araç Yükseltme Kuponların: <b class="text-amber-200">${coupons()}</b> — Garaj'da altın yerine kullanılır.</div>`;
}
function rerender() {
  saveState(); updateTopHud();
  import('./shop.js').then((m) => m.renderShop());
  import('./garage.js').then((m) => m.renderGarage());
}
function noGold(need) { AudioManager.sfx('hit'); showToast(`{i:coin} ${fmt(need)} altın daha gerekiyor — oyna, kazan!`); }
export function buySkin(game, id) {
  const r = buySkinCore(game, id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('record');
  showToast(`{i:performing-arts} ${SKINS[game].find((s) => s.id === id).name} açıldı ve kuşanıldı!`);
  rerender();
}
export function equipSkin(game, id) {
  if (!equipSkinCore(game, id)) return;
  AudioManager.sfx('click');
  showToast(`{i:performing-arts} ${SKINS[game].find((s) => s.id === id).name} kuşanıldı`);
  rerender();
}
export function buyPaintLook(id) {
  const r = buyPaint(id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('record');
  showToast(`{i:artist-palette} ${APEX_PAINTS.find((p) => p.id === id).name} boyası açıldı!`);
  rerender();
}
export function equipPaintLook(id) {
  if (!equipPaint(id)) return;
  AudioManager.sfx('click');
  showToast(`{i:artist-palette} Boya: ${APEX_PAINTS.find((p) => p.id === id).name}`);
  rerender();
}

/* ================= v1.6.1 ================= */
const adsUI = () => import('./adui.js'); // döngüsel içe aktarma yerine çalışma anında

/* ---- {i:bullseye} Garanti ilerleme çubuğu (Market + ödül ekranı) ---- */
export function pityBarHTML() {
  const n = pityCount();
  const segs = Array.from({ length: PITY_CHEST_AT }, (_, i) => {
    const k = i + 1, on = k <= n;
    const mark = k === PITY_COUPON_AT ? '{i:admission-tickets}' : k === PITY_CHEST_AT ? '{i:trophy}' : '';
    return `<div class="pity-seg ${on ? 'on' : ''} ${mark ? 'mark' : ''}" data-seg="${k}"><i></i>${mark ? `<span>${mark}</span>` : ''}</div>`;
  }).join('');
  const next = n < PITY_COUPON_AT ? `${PITY_COUPON_AT - n} reklam sonra {i:admission-tickets} garanti kupon` : `${PITY_CHEST_AT - n} reklam sonra {i:trophy} Süper Sandık`;
  return `<div class="pity-box" data-pity="${n}">
    <div class="flex items-center justify-between text-[10px] font-black"><span class="text-amber-200">{i:bullseye} Garanti Ödül</span><span class="text-slate-300"><b data-pity-count>${n}</b>/${PITY_CHEST_AT} • ${next}</span></div>
    <div class="pity-track">${segs}</div>
  </div>`;
}
const pityVisible = () => rewardedPlacementVisible() || pityCount() > 0;
export function refreshPityBars() {
  for (const id of ['shopPity', 'rewPity']) {
    const el = $(id);
    if (!el) continue;
    const show = pityVisible();
    el.classList.toggle('hidden', !show);
    if (show) el.innerHTML = pityBarHTML();
  }
}

/* ---- Garanti ödül bildirimi: oyun sırasında kuyruğa alınır, menüde gösterilir ---- */
const pityQueue = [];
export function showPityReward(b) {
  if (!b) return;
  const i = bonusInfo(b);
  showToast(`{i:bullseye} Garanti ödül: ${i.icon} ${i.title}`);
  pityQueue.push(b);
  flushPity();
}
export function flushPity() {
  if (!pityQueue.length) return;
  if (currentGame && state.currentTab === 'game' && $('rewardModal')?.classList.contains('hidden')) return; // oyun sürerken bekler
  const el = $('pityModal');
  if (!el) return;
  $('pityList').innerHTML = pityQueue.splice(0).map((b) => bonusCardHTML(b, b.type === 'chest' ? '{i:trophy} SÜPER SANDIK' : '{i:bullseye} GARANTİ ÖDÜL')).join('<div class="h-2"></div>');
  el.classList.remove('hidden');
  AudioManager.sfx('record');
}
export function closePity() { $('pityModal')?.classList.add('hidden'); }
export const pendingPity = () => pityQueue.length;

/* ---- {i:clapper-board} İzle & Tamamla (eksik <= 500 altın, günde 3) ---- */
/** kind: 'apexUpg' [vid, uid] | 'vehicle' [vid] | 'paint' [id] | 'skin' [game, id] */
export function topupBtnHTML(kind, args, cost) {
  if (!rewardedPlacementVisible()) return '';
  const need = topupNeed(cost);
  if (!need) return '';
  return `<button data-action="topUp" data-args='${JSON.stringify([kind, ...args])}' data-topup="${kind}" class="arcade-btn btn-3d shop-buy topup">{i:clapper-board} İzle &amp; Tamamla (+${fmt(need)})</button>`;
}
let topupBusy = false;
export async function topUp(kind, ...args) {
  if (topupBusy) return;
  const prices = await import('../config/apex.js');
  const cos = await import('../config/cosmetics.js');
  const costOf = () => {
    if (kind === 'apexUpg') return prices.upgCost(args[0], args[1]);
    if (kind === 'vehicle') return prices.getVehicle(args[0]).cost;
    if (kind === 'paint') return prices.getPaint(args[0]).cost;
    if (kind === 'skin') return cos.getSkin(args[0], args[1]).cost;
    return null;
  };
  const cost = costOf();
  const need = cost == null ? 0 : topupNeed(cost);
  if (!need) { showToast(topupLeft() <= 0 ? `{i:clapper-board} Bugünkü ${TOPUP_DAILY} tamamlama hakkın bitti` : '{i:coin} Bu satın alım için tamamlama kullanılamıyor'); return; }
  topupBusy = true;
  const earned = await (await adsUI()).watchAd('altin-tamamla');
  topupBusy = false;
  if (!earned) return;
  applyTopup(need); // eksik altın yalnızca reklam tamamlanınca eklenir
  showToast(`{i:clapper-board} +${fmt(need)} altın eklendi — satın alım tamamlanıyor`);
  const g = await import('./garage.js');
  if (kind === 'apexUpg') g.garageUpgrade(args[0], args[1]);
  else if (kind === 'vehicle') g.garageUnlock(args[0]);
  else if (kind === 'paint') g.garagePaint(args[0]);
  else if (kind === 'skin') buySkin(args[0], args[1]);
  saveState(); updateTopHud();
}

/* ---- {i:ferris-wheel} Günlük Şans Çarkı ---- */
let wheelRot = 0, spinning = false, lastSpin = null;
export const isWheelSpinning = () => spinning;
const SEG = 360 / WHEEL_SLICES.length;
export function renderWheel() {
  const st = wheelStatus();
  const grad = WHEEL_SLICES.map((s, i) => `${s.col} ${i * SEG}deg ${(i + 1) * SEG}deg`).join(', ');
  const lbls = WHEEL_SLICES.map((s, i) => `<span class="wheel-lbl" style="transform:rotate(${i * SEG + SEG / 2}deg)"><b>${s.icon}</b>${s.label}</span>`).join('');
  let btn;
  if (st.free) btn = '<button data-action="wheelSpin" data-args=\'["free"]\' class="arcade-btn btn-3d w-full py-3 rounded-2xl bg-gradient-to-r from-[#ffd166] to-amber-500 text-slate-950 font-black text-sm">{i:ferris-wheel} Ücretsiz Çevir</button>';
  else if (st.adsLeft > 0 && rewardedPlacementVisible()) btn = `<button data-action="wheelSpin" data-args='["ad"]' class="arcade-btn btn-3d w-full py-3 rounded-2xl bg-gradient-to-r from-pink-400 to-violet-500 text-white font-black text-sm">{i:clapper-board} İzle &amp; +1 Çevirme <span class="opacity-80">(${st.adsLeft}/${WHEEL_AD_DAILY})</span></button>`;
  else btn = '<div class="text-center text-[11px] font-bold text-slate-400 py-2">{i:check-mark} Bugünlük çevirmeler bitti — yarın yine gel!</div>';
  const res = lastSpin ? `<div class="mt-2">${bonusCardHTML(lastSpin, '{i:ferris-wheel} ÇARK ÖDÜLÜ')}</div>` : '';
  return `<p class="text-[11px] text-slate-400 mb-2">Günde 1 ücretsiz çevirme • reklamla günde ${WHEEL_AD_DAILY} ekstra. Dilimler: altın paketleri, {i:admission-tickets} kupon, {i:high-voltage} 15 dk 2x altın, {i:crown} nadir görünüm.</p>
    <div class="wheel-wrap">
      <div class="wheel-pointer"></div>
      <div id="wheelDisc" class="wheel-disc" style="background:conic-gradient(${grad});transform:rotate(${wheelRot}deg)">${lbls}</div>
      <div class="wheel-hub">{i:ferris-wheel}</div>
    </div>
    <div id="wheelResult">${res}</div>
    <div class="mt-3">${btn}</div>`;
}
export async function wheelSpin(mode = 'free') {
  if (spinning) return;
  const st = wheelStatus();
  if (mode === 'free' && !st.free) return;
  if (mode === 'ad') {
    if (st.adsLeft <= 0) { showToast('{i:ferris-wheel} Bugünkü ekstra çevirmeler bitti'); return; }
    const earned = await (await adsUI()).watchAd('cark');
    if (!earned) return; // çevirme yalnızca reklam tamamlanınca
  }
  const r = spinWheel(mode);
  if (!r.ok) return;
  saveState(); updateTopHud(); refreshBoostChip();
  spinning = true;
  lastSpin = null;
  const target = r.index * SEG + SEG / 2;
  const cur = ((wheelRot % 360) + 360) % 360;
  const jitter = (Math.random() - 0.5) * SEG * 0.6;
  wheelRot += 360 * 5 + ((360 - target - cur) % 360 + 360) % 360 + jitter;
  const disc = $('wheelDisc');
  AudioManager.sfx('click');
  if (disc) { disc.classList.add('spinning'); void disc.offsetWidth; disc.style.transform = `rotate(${wheelRot}deg)`; }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  await new Promise((res) => setTimeout(res, disc && !reduce ? WHEEL_SPIN_MS + 80 : 60));
  spinning = false;
  lastSpin = r.bonus;
  AudioManager.sfx('record');
  const i = bonusInfo(r.bonus);
  showToast(`{i:ferris-wheel} ${i.icon} ${i.title}`);
  import('./shop.js').then((m) => m.renderShop());
}
export const WHEEL_SPIN_MS = 3600;
export const __wheelState = () => ({ rot: wheelRot, spinning, last: lastSpin });

/* ================= v1.7.0 Apex etap tamamlandı ekranı ================= */
const CONF_COLS = ['#f43f5e', '#facc15', '#22d3ee', '#a3e635', '#f472b6', '#ffffff'];
/** Tur sonu ekranına konfeti + 3 yıldız hedefi + tamamlama altını + yeni etap kilidi. (Yalnız transform/opacity animasyonu.) */
export function showStageClear(r) {
  const el = $('rewStage');
  if (!el || !r || !r.stage) return;
  const st = r.stage, m = r.mask || 1;
  const par = Math.round(st.len / 14);
  const goal = (ok, txt) => `<li class="${ok ? 'text-emerald-200' : 'text-slate-400'}">${ok ? '{i:star}' : '{i:star-off}'} ${txt}</li>`;
  const conf = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${CONF_COLS[i % CONF_COLS.length]};animation-delay:${(i % 9) * 0.07}s;--dx:${((i * 53) % 60) - 30}px"></i>`).join('');
  el.innerHTML = `<div class="confetti" aria-hidden="true">${conf}</div>
    <div class="stage-clear">
      <div class="text-[11px] font-black tracking-wider text-lime-300">{i:chequered-flag} ETAP ${st.id} TAMAMLANDI • ${st.icon} ${st.name}</div>
      <div class="text-3xl leading-none my-1 tracking-widest" data-stars="${r.stars}">${'{i:star}'.repeat(r.stars)}${'{i:star-off}'.repeat(3 - r.stars)}</div>
      <ul class="text-[11px] font-bold text-left inline-block space-y-0.5">
        ${goal(m & 1, 'Etabı bitir')}
        ${goal(m & 2, `Depo ≥ %40 ya da süre ≤ ${par} sn <span class="opacity-70">(${Math.round((r.fuelFrac || 0) * 100)}% • ${Math.round(r.time || 0)} sn)</span>`)}
        ${goal(m & 4, `Takla kombosu <span class="opacity-70">(${r.flips || 0} takla)</span>`)}
      </ul>
      <div class="text-[12px] font-black text-amber-200 mt-1">{i:coin} +${fmt(r.gold)} tamamlama altını${r.first ? ' (ilk kez!)' : ''}${r.newStars ? ` • +${r.newStars} yeni {i:star}` : ''}</div>
      ${r.unlocked ? `<div class="mt-1.5 text-[12px] font-black text-white">{i:unlocked} Yeni etap açıldı: ${r.unlocked.icon} ${r.unlocked.name} (${r.unlocked.len} m)</div>
        <button data-action="playApexStage" data-args='[${r.unlocked.id}]' class="arcade-btn btn-3d mt-2 w-full py-2.5 rounded-2xl bg-gradient-to-r from-lime-300 to-amber-400 text-slate-950 font-black text-sm">{i:play-button} Sonraki Etap: ${r.unlocked.icon} ${r.unlocked.name}</button>` : ''}
    </div>`;
  el.classList.remove('hidden');
}
