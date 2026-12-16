/* SnapArcade AI — ui/adui.js
 * Reklam yerleşimlerinin arayüzü (core/ads.js üstünde):
 *  1) Oyun sonu "🎬 2x Altın" (o turda altın kazanıldıysa, bir kez)
 *  2) Can bitince "🎬 Reklam İzle ve Devam Et" (oyun başına en fazla 1 kez; kısa dokunulmazlık + kalkan)
 *  3) Dükkan > Kapsül: günde 1 "Ücretsiz Günlük Kapsül"
 *  4) Geçiş reklamı: oyun sonu "Tekrar Oyna" / "Menü" (sıklık kuralları core/ads.js)
 *  + Ayarlar: "Gizlilik ve Reklam Tercihleri"
 * Reklam hazır değilse (tarayıcı / çevrimdışı / yüklenemedi) butonlar gizli; akış hiç beklemez.
 */
import { AudioManager } from '../core/audio-manager.js';
import { dailyCapsuleUsed, maybeInterstitial, onAdsChange, openPrivacyOptions, rewardedAvailable, showRewarded, todayKey } from '../core/ads.js';
import { openCapsuleCore } from '../core/economy.js';
import { currentGame, holdGame, isHeld, releaseGame } from '../core/engine.js';
import { Run } from '../core/run.js';
import { saveState, state } from '../core/state.js';
import { showCapsuleReveal, renderShop } from './shop.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const CONTINUE_SECONDS = 8;

/* ---------------- 2) Reklamla devam ---------------- */
let pendingFinish = null, contTimer = null, contBusy = false;
/** finishGame(false, ...) çağrılınca: teklif edilebiliyorsa oyunu dondurur ve true döner (bitiş ertelenir). */
export function offerContinue(finishFn) {
  const g = currentGame;
  if (!g || typeof g.revive !== 'function' || g.__continued || !rewardedAvailable()) return false;
  pendingFinish = finishFn;
  holdGame();
  const ov = $('continueOverlay');
  ov.classList.remove('hidden', 'counting');
  void ov.offsetWidth;
  ov.classList.add('counting'); // geri sayım çubuğu: transform scaleX 1 -> 0 (CSS geçişi)
  clearTimeout(contTimer);
  contTimer = setTimeout(() => declineContinue(), CONTINUE_SECONDS * 1000);
  AudioManager.sfx('hit');
  return true;
}
export function isContinueOpen() { const ov = $('continueOverlay'); return !!ov && !ov.classList.contains('hidden'); }
function closeContinueUI() {
  clearTimeout(contTimer); contTimer = null;
  $('continueOverlay')?.classList.add('hidden');
}
export function declineContinue() {
  if (contBusy || !pendingFinish) { closeContinueUI(); return; }
  const fn = pendingFinish; pendingFinish = null;
  closeContinueUI();
  fn(); // asıl bitiş (ödül ekranı)
}
export async function acceptContinue() {
  if (contBusy || !pendingFinish) return;
  contBusy = true;
  clearTimeout(contTimer); contTimer = null;
  $('continueOverlay').classList.remove('counting');
  const g = currentGame;
  const earned = await showRewarded('devam');
  contBusy = false;
  if (earned && g && g === currentGame && isHeld()) {
    pendingFinish = null;
    closeContinueUI();
    g.__continued = true;
    try { g.revive(); } catch (e) { console.warn('revive', e); }
    Run.power('shield', 3);
    releaseGame();
    showToast('🎬 Devam! Kısa süre dokunulmazsın.');
    return;
  }
  // Reklam izlenmedi / yarıda kapatıldı / hata: ödül yok, normal bitiş
  if (!earned) showToast('Reklam tamamlanmadı — tur sona erdi.');
  declineContinue();
}

/* ---------------- 1) Oyun sonu 2x altın ---------------- */
let roundGold = 0, doubled = false;
export function onRoundRewardShown(goldEarned) {
  roundGold = Math.max(0, Math.round(goldEarned || 0));
  doubled = false;
  refreshAdButtons();
}
export async function doubleGold() {
  if (doubled || roundGold <= 0 || !rewardedAvailable()) return;
  const btn = $('rew2xBtn');
  btn.disabled = true;
  const earned = await showRewarded('2x-altin');
  btn.disabled = false;
  if (!earned || doubled) { refreshAdButtons(); return; }
  doubled = true;
  state.gold += roundGold;
  $('rewGold').textContent = `+${roundGold * 2} (2x)`;
  AudioManager.sfx('coin');
  showToast(`🪙 +${roundGold} ek altın!`);
  saveState(); updateTopHud();
  refreshAdButtons();
}

/* ---------------- 4) Geçiş reklamı kapısı ---------------- */
let transitioning = false;
/** Oyun sonu butonları: önce (uygunsa) geçiş reklamı, sonra eylem. Çift dokunuş korumalı. */
export async function afterRound(action) {
  if (transitioning) return;
  transitioning = true;
  try { await maybeInterstitial(); } catch (e) { /* reklam hatası akışı bozmaz */ }
  transitioning = false;
  action();
}

/* ---------------- 3) Günlük ücretsiz kapsül ---------------- */
export async function claimDailyCapsule() {
  if (dailyCapsuleUsed() || !rewardedAvailable()) return;
  const earned = await showRewarded('gunluk-kapsul');
  if (!earned) { showToast('Reklam tamamlanmadı — kapsül açılmadı.'); renderShop(); return; }
  state.ads.dailyCapsuleDay = todayKey();
  const res = openCapsuleCore('std', { free: true });
  saveState(); updateTopHud(); renderShop();
  if (res.ok) showCapsuleReveal('std', res);
}
/** Dükkan > Kapsül sekmesindeki günlük satır (reklam yoksa hiç görünmez). */
export function dailyCapsuleHTML() {
  if (!rewardedAvailable() && !dailyCapsuleUsed()) return '';
  const used = dailyCapsuleUsed();
  return `<div class="shop-row daily-cap" data-cap="daily">
    <div class="cap-icon">🎁</div>
    <div class="min-w-0 flex-1">
      <div class="text-[13px] font-black text-white">Ücretsiz Günlük Kapsül</div>
      <div class="text-[10px] text-slate-400 leading-snug">Kısa bir reklam izle, Standart Kapsül bedava açılsın • günde 1</div>
    </div>
    ${used ? '<span class="shop-max on">✓ Yarın tekrar</span>'
      : '<button data-action="claimDailyCapsule" class="arcade-btn btn-3d shop-buy">🎬 İzle &amp; Aç</button>'}
  </div>`;
}

/* ---------------- Ayarlar: gizlilik ---------------- */
export async function openPrivacyPrefs() {
  const btn = $('privacyBtn');
  if (btn) btn.disabled = true;
  const r = await openPrivacyOptions();
  if (btn) btn.disabled = false;
  if (r.message) showToast(`🔒 ${r.message}`);
}

/* ---------------- Görünürlük ---------------- */
export function refreshAdButtons() {
  const b = $('rew2xBtn');
  if (b) b.classList.toggle('hidden', !(roundGold > 0 && !doubled && rewardedAvailable()));
  const c = $('contAdBtn');
  if (c) c.disabled = !rewardedAvailable() && !contBusy;
  if (!$('shopModal')?.classList.contains('hidden')) renderShop();
}
let uiInit = false;
/** main.js açılışta bir kez çağırır (modül döngüsünde üst düzey çağrı yapılmaz). */
export function initAdUI() { if (uiInit) return; uiInit = true; onAdsChange(refreshAdButtons); }
