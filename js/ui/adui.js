/* SnapArcade AI — ui/adui.js
 * Reklam yerleşimlerinin arayüzü (core/ads.js üstünde):
 *  1) Oyun sonu "🎬 2x Altın" (o turda altın kazanıldıysa, bir kez)
 *  2) Can bitince "🎬 Reklam İzle ve Devam Et" (oyun başına en fazla 1 kez; kısa dokunulmazlık + kalkan)
 *  3) Dükkan > Kapsül: günde 1 "Ücretsiz Günlük Kapsül"
 *  4) Geçiş reklamı: oyun sonu "Tekrar Oyna" / "Menü" (sıklık kuralları core/ads.js)
 *  + Ayarlar: "Gizlilik ve Reklam Tercihleri"
 * Android uygulamasında ödüllü butonlar reklam yüklenmemiş olsa da görünür kalır (kapalı testte No Fill sık olur):
 * dokunuşta reklam hazır değilse kısa bir uyarı gösterilir ve arka planda yeniden yükleme başlar.
 * Tarayıcı/web sürümünde reklam eklentisi yok: butonlar gizli. Hiçbir durumda akış beklemez.
 */
import { AudioManager } from '../core/audio-manager.js';
import { dailyCapsuleUsed, ensureRewarded, lastRewardedFailed, maybeInterstitial, onAdsChange, openPrivacyOptions, rewardedPlacementVisible, showRewarded, todayKey } from '../core/ads.js';
import { openCapsuleCore } from '../core/economy.js';
import { currentGame, holdGame, isHeld, releaseGame } from '../core/engine.js';
import { Run } from '../core/run.js';
import { saveState, state } from '../core/state.js';
import { showCapsuleReveal, renderShop } from './shop.js';
import { grantBonus, rollBonus } from '../core/rewards.js';
import { refreshBoostChip, resetRoundBonus, showRoundBonus } from './rewardui.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const CONTINUE_SECONDS = 8;
export const NOT_READY_MSG = 'Reklam şu an hazır değil, biraz sonra tekrar dene';
/** Reklam hazır değil / gösterilemedi: kısa uyarı (çevrimdışıysa ipucu eklenir). Yeniden yükleme ensureRewarded'da başladı. */
function warnNotReady() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  showToast(`🎬 ${NOT_READY_MSG}${offline ? ' (internet bağlantını kontrol et)' : ''}`);
}

/* ---------------- 2) Reklamla devam ---------------- */
let pendingFinish = null, contTimer = null, contBusy = false;
/** finishGame(false, ...) çağrılınca: teklif edilebiliyorsa oyunu dondurur ve true döner (bitiş ertelenir). */
export function offerContinue(finishFn) {
  const g = currentGame;
  if (!g || typeof g.revive !== 'function' || g.__continued || !rewardedPlacementVisible()) return false;
  pendingFinish = finishFn;
  holdGame();
  // Oyun kendi başlığını verebilir (Apex Climb: ⛽ "Yakıtın bitti!" / 🪖 "Sürücü düştü!")
  const tt = $('contTitle'), ti = $('contIcon');
  if (tt) tt.textContent = g.continueTitle || 'Canın bitti!';
  if (ti) ti.textContent = g.continueIcon || '💔';
  const fuelGame = g.continueIcon === '⛽' || g.continueIcon === '🪖'; // Apex Climb: depo
  const pf = $('contPerkFull'), pt = $('contPerkFullTxt');
  if (pf) pf.textContent = fuelGame ? '⛽' : '❤️';
  if (pt) pt.textContent = fuelGame ? 'Tam depo' : 'Tam can';
  $('continueOverlay').classList.remove('hidden');
  startContinueCountdown(); // geri sayım çubuğu: transform scaleX 1 -> 0 (CSS geçişi)
  ensureRewarded(); // hazır değilse karar verilirken arka planda yüklenmeye başlasın
  AudioManager.sfx('hit');
  return true;
}
export function isContinueOpen() { const ov = $('continueOverlay'); return !!ov && !ov.classList.contains('hidden'); }
function startContinueCountdown() {
  const ov = $('continueOverlay');
  ov.classList.remove('counting');
  void ov.offsetWidth;
  ov.classList.add('counting');
  clearTimeout(contTimer);
  contTimer = setTimeout(() => declineContinue(), CONTINUE_SECONDS * 1000);
}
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
  // Reklam hazır değil: uyarı + arka planda yeniden yükleme; teklif ekranı ve geri sayım sürer
  if (!ensureRewarded()) { warnNotReady(); return; }
  contBusy = true;
  clearTimeout(contTimer); contTimer = null;
  $('continueOverlay').classList.remove('counting');
  const g = currentGame;
  const earned = await showRewarded('devam');
  contBusy = false;
  if (!earned && lastRewardedFailed() && g && g === currentGame && isHeld()) {
    // Gösterim hatası (ör. No Fill / süresi dolmuş reklam): tur bitmez, uyarı + yeni geri sayım
    ensureRewarded(); warnNotReady(); startContinueCountdown();
    return;
  }
  if (earned && g && g === currentGame && isHeld()) {
    pendingFinish = null;
    closeContinueUI();
    g.__continued = true;
    try { g.revive(); } catch (e) { console.warn('revive', e); } // her oyunda tam can / tam yakıt
    Run.power('shield', CONT_SHIELD_S, null, null, { exact: true }); // 3 sn dokunulmazlık kalkanı
    Run.power('magnet', CONT_MAGNET_S);                               // aktif mıknatıs
    releaseGame();
    showToast(`🎬 Devam! ${g.continueIcon === '⛽' || g.continueIcon === '🪖' ? '⛽ Depo dolu' : '❤️ Can dolu'} + 🛡️ ${CONT_SHIELD_S} sn kalkan + 🧲 mıknatıs`);
    return;
  }
  // Reklam izlenmedi / yarıda kapatıldı / hata: ödül yok, normal bitiş
  if (!earned) showToast('Reklam tamamlanmadı — tur sona erdi.');
  declineContinue();
}

/** Reklamla devam ödülü: tam can/yakıt (oyunun revive'ı) + kalkan + mıknatıs */
export const CONT_SHIELD_S = 3;
export const CONT_MAGNET_S = 10;

/* ---------------- 1) Oyun sonu 2x altın ---------------- */
let roundGold = 0, doubled = false;
export function onRoundRewardShown(goldEarned) {
  roundGold = Math.max(0, Math.round(goldEarned || 0));
  doubled = false;
  resetRoundBonus();
  if (roundGold > 0) ensureRewarded(); // 2x butonu görünür; reklam hazır değilse şimdiden yüklensin
  refreshAdButtons();
}
export async function doubleGold() {
  if (doubled || roundGold <= 0) return;
  if (!ensureRewarded()) { warnNotReady(); return; }
  const btn = $('rew2xBtn');
  btn.disabled = true;
  const earned = await showRewarded('2x-altin');
  btn.disabled = false;
  if (!earned && lastRewardedFailed()) { ensureRewarded(); warnNotReady(); refreshAdButtons(); return; }
  if (!earned || doubled) { refreshAdButtons(); return; }
  doubled = true;
  state.gold += roundGold;
  $('rewGold').textContent = `+${roundGold * 2} (2x)`;
  // v1.6.0: 2x altına ek sürpriz bonus (altın paketi / kupon / 15 dk 2x altın / özel görünüm)
  const bonus = grantBonus(rollBonus('round'));
  showRoundBonus(bonus);
  AudioManager.sfx('record');
  showToast(`🪙 +${roundGold} ek altın + 🎁 bonus ödül!`);
  saveState(); updateTopHud(); refreshBoostChip();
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
  if (dailyCapsuleUsed()) return;
  if (!ensureRewarded()) { warnNotReady(); return; }
  const earned = await showRewarded('gunluk-kapsul');
  if (!earned && lastRewardedFailed()) { ensureRewarded(); warnNotReady(); renderShop(); return; }
  if (!earned) { showToast('Reklam tamamlanmadı — kapsül açılmadı.'); renderShop(); return; }
  state.ads.dailyCapsuleDay = todayKey();
  const res = openCapsuleCore('std', { free: true });
  const bonus = grantBonus(rollBonus('daily')); // v1.6.0: kapsüle ek bonus ödül
  saveState(); updateTopHud(); renderShop(); refreshBoostChip();
  if (res.ok) showCapsuleReveal('std', res, bonus);
}
/** Dükkan > Kapsül sekmesindeki günlük satır (reklam yoksa hiç görünmez). */
export function dailyCapsuleHTML() {
  if (!rewardedPlacementVisible() && !dailyCapsuleUsed()) return ''; // yalnızca web sürümünde gizli
  const used = dailyCapsuleUsed();
  return `<div class="shop-row daily-cap" data-cap="daily">
    <div class="cap-icon">🎁</div>
    <div class="min-w-0 flex-1">
      <div class="text-[13px] font-black text-white">Ücretsiz Günlük Kapsül</div>
      <div class="text-[10px] text-slate-400 leading-snug">Reklam izle: Standart Kapsül + 🎁 bonus (💰 altın paketi / 🎟️ yükseltme kuponu / ⚡ 15 dk 2x altın / 👑 özel görünüm) • günde 1</div>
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
  // Android'de reklam yüklenmemiş olsa da görünür (dokununca uyarı + yeniden yükleme); web'de gizli
  if (b) b.classList.toggle('hidden', !(roundGold > 0 && !doubled && rewardedPlacementVisible()));
  const c = $('contAdBtn');
  if (c) c.disabled = contBusy;
  if (!$('shopModal')?.classList.contains('hidden')) renderShop();
}
let uiInit = false;
/** main.js açılışta bir kez çağırır (modül döngüsünde üst düzey çağrı yapılmaz). */
export function initAdUI() { if (uiInit) return; uiInit = true; onAdsChange(refreshAdButtons); }
