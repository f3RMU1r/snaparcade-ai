/* SnapArcade AI — ui/rewardui.js (v1.6.0)
 * Bonus ödül kartları (Günlük Kapsül + tur sonu), "⚡ 2x Altın" sayacı ve Dükkân > 🎭 Görünüm sekmesi.
 * Sayaç: yalnızca çarpan aktifken tek bir 1 sn'lik zamanlayıcı çalışır, süre bitince kendini durdurur.
 */
import { AudioManager } from '../core/audio-manager.js';
import { saveState, state } from '../core/state.js';
import { bonusInfo, coupons, fmtLeft, goldBoostActive, goldBoostLeftMs } from '../core/rewards.js';
import { SKINS, SKIN_GAMES, buySkinCore, equipSkinCore, equippedSkin, skinOwned } from '../config/cosmetics.js';
import { APEX_PAINTS, apexState, buyPaint, equipPaint, paintOwned } from '../config/apex.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('tr-TR');

/** Bonus ödül kartı (kapsül açılışı ve tur sonu ekranında). */
export function bonusCardHTML(b, label = '🎁 BONUS ÖDÜL') {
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
  const el = $('rewBonus');
  if (el) { el.innerHTML = ''; el.classList.add('hidden'); }
  const bl = $('rewBoostNote');
  if (bl) bl.classList.add('hidden');
}
export function showRoundBonus(b) {
  const el = $('rewBonus');
  if (!el || !b) return;
  el.innerHTML = bonusCardHTML(b, '🎁 REKLAM BONUSU');
  el.classList.remove('hidden');
}
/** Tur sonunda 2x Altın Çarpanı uygulandıysa küçük not. */
export function showBoostNote(on) {
  const bl = $('rewBoostNote');
  if (!bl) return;
  bl.classList.toggle('hidden', !on);
  if (on) bl.innerHTML = `⚡ 2x Altın Çarpanı uygulandı • kalan <b data-boost-left>${fmtLeft(goldBoostLeftMs())}</b>`;
}

/* ---- ⚡ 2x Altın sayacı ---- */
let boostTimer = null;
export function refreshBoostChip() {
  const on = goldBoostActive();
  $('boostChip')?.classList.toggle('hidden', !on);
  document.querySelectorAll('[data-boost-left]').forEach((e) => { e.textContent = on ? fmtLeft(goldBoostLeftMs()) : '0:00'; });
  if (on && !boostTimer) boostTimer = setInterval(refreshBoostChip, 1000);
  else if (!on && boostTimer) { clearInterval(boostTimer); boostTimer = null; }
}
export const boostTimerRunning = () => !!boostTimer;

/* ---- Dükkân > 🎭 Görünüm ---- */
function priceBtn(action, args, cost) {
  return `<button data-action="${action}" data-args='${JSON.stringify(args)}' class="arcade-btn btn-3d shop-buy ${state.gold >= cost ? '' : 'poor'}">🪙 ${fmt(cost)}</button>`;
}
export function renderLooks() {
  const boost = goldBoostActive()
    ? `<div class="mb-2 p-2.5 rounded-2xl bg-amber-400/10 border border-amber-300/40 text-[11px] text-amber-100">⚡ <b>2x Altın Çarpanı aktif</b> • kalan <b data-boost-left>${fmtLeft(goldBoostLeftMs())}</b></div>` : '';
  const games = SKIN_GAMES.map((g) => {
    const cur = equippedSkin(g.id);
    const rows = SKINS[g.id].map((s) => {
      const owned = skinOwned(g.id, s.id), on = cur === s.id;
      let btn;
      if (on) btn = '<span class="shop-max on">✓ Kuşanıldı</span>';
      else if (owned) btn = `<button data-action="equipSkin" data-args='["${g.id}","${s.id}"]' class="arcade-btn btn-3d shop-buy">Kuşan</button>`;
      else if (s.reward) btn = '<span class="shop-max">🎁 Reklam Ödülü</span>';
      else btn = priceBtn('buySkin', [g.id, s.id], s.cost);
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
    if (on) btn = '<span class="shop-max on">✓ Kuşanıldı</span>';
    else if (owned) btn = `<button data-action="equipPaintLook" data-args='["${p.id}"]' class="arcade-btn btn-3d shop-buy">Kuşan</button>`;
    else if (p.reward) btn = '<span class="shop-max">🎁 Reklam Ödülü</span>';
    else btn = priceBtn('buyPaintLook', [p.id], p.cost);
    const sw = p.col ? [p.col.body, p.col.trim, p.col.helmet] : ['#f97316', '#fde68a', '#ef4444'];
    return `<div class="look-card ${on ? 'on' : ''}" data-paint="${p.id}">
      <div class="theme-swatch">${sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
      <div class="text-[11px] font-black text-white mt-1 truncate">${p.icon} ${p.name}</div>
      <div class="mt-1">${btn}</div>
    </div>`;
  }).join('');
  return `<p class="text-[11px] text-slate-400 mb-1">Kahramanının oyundaki modeli değişir (kart görselin korunur). 👑 Altın modeller yalnızca reklam bonusuyla düşer.</p>
    ${boost}${games}
    <div class="text-[10px] font-black uppercase tracking-wider text-slate-400 mt-3 mb-1.5">🏔️ Apex Climb • Araç Boyası</div>
    <div class="grid grid-cols-2 gap-2">${paints}</div>
    <div class="mt-3 p-3 rounded-2xl bg-slate-900/80 border border-white/10 text-[11px] text-slate-300">🎟️ Araç Yükseltme Kuponların: <b class="text-amber-200">${coupons()}</b> — Garaj'da altın yerine kullanılır.</div>`;
}
function rerender() {
  saveState(); updateTopHud();
  import('./shop.js').then((m) => m.renderShop());
  import('./garage.js').then((m) => m.renderGarage());
}
function noGold(need) { AudioManager.sfx('hit'); showToast(`🪙 ${fmt(need)} altın daha gerekiyor — oyna, kazan!`); }
export function buySkin(game, id) {
  const r = buySkinCore(game, id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('record');
  showToast(`🎭 ${SKINS[game].find((s) => s.id === id).name} açıldı ve kuşanıldı!`);
  rerender();
}
export function equipSkin(game, id) {
  if (!equipSkinCore(game, id)) return;
  AudioManager.sfx('click');
  showToast(`🎭 ${SKINS[game].find((s) => s.id === id).name} kuşanıldı`);
  rerender();
}
export function buyPaintLook(id) {
  const r = buyPaint(id);
  if (!r.ok) { if (r.reason === 'altin') noGold(r.need); return; }
  AudioManager.sfx('record');
  showToast(`🎨 ${APEX_PAINTS.find((p) => p.id === id).name} boyası açıldı!`);
  rerender();
}
export function equipPaintLook(id) {
  if (!equipPaint(id)) return;
  AudioManager.sfx('click');
  showToast(`🎨 Boya: ${APEX_PAINTS.find((p) => p.id === id).name}`);
  rerender();
}
