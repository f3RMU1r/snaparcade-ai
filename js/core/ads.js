/* SnapArcade AI — core/ads.js
 * AdMob katmanı (@capacitor-community/admob, Capacitor köprüsü: window.Capacitor.Plugins.AdMob).
 * Paketleyici yok: eklentinin JS'i içe aktarılmaz; yerel köprü vekili kullanılır.
 *
 * Güvenlik ilkeleri:
 *  - Banner YOK. Yalnızca ödüllü (rewarded) ve geçiş (interstitial).
 *  - Tarayıcıda, çevrimdışıyken, eklenti yoksa ya da reklam yüklenemediyse: her şey sessizce devre dışı,
 *    ödüllü butonlar gizli, oyun akışı ASLA beklemez (tüm çağrılar try/catch + zaman aşımı).
 *  - Reklam açılırken oyun duraklar ve ses anında susar; kapanınca/hata olunca ses tercihi aynen geri gelir.
 *  - Ödül YALNIZCA "rewarded" olayı gelince verilir (reklam erken kapatılırsa ödül yok).
 *  - UMP/GDPR: açılışta onboarding'i bloklamadan onay bilgisi istenir; gerekiyorsa form gösterilir;
 *    canRequestAds false ise hiçbir reklam istenmez.
 */
import { AudioManager } from './audio-manager.js';
import { currentGame, isPaused, pauseGame } from './engine.js';
import { state } from './state.js';

/* ---------------- Yapılandırma (tek blok) ---------------- */
export const AD_CONFIG = {
  // Kapalı test güvenliği: true iken Google'ın resmi TEST birimleri kullanılır (isTesting: true).
  // Üretime geçerken false yap.
  USE_TEST_ADS: true,
  APP_ID: 'ca-app-pub-6832110583035636~1807552321',
  PROD_REWARDED_ID: 'ca-app-pub-6832110583035636/7854085921',
  PROD_INTERSTITIAL_ID: 'ca-app-pub-6832110583035636/8808074949',
  TEST_REWARDED_ID: 'ca-app-pub-3940256099942544/5224354917',
  TEST_INTERSTITIAL_ID: 'ca-app-pub-3940256099942544/1033173712',
  // Geçiş reklamı sıklığı
  INTERSTITIAL_MIN_SESSION_MS: 10 * 60 * 1000, // oturumun ilk 10 dakikasında asla
  INTERSTITIAL_MIN_TOTAL_GAMES: 3,             // oyuncunun ilk 3 oyununda asla
  INTERSTITIAL_EVERY_GAMES: 3,                 // en az 3 oyunda bir
  INTERSTITIAL_MIN_GAP_MS: 180 * 1000,         // son geçiş reklamından en az 180 sn sonra
  SHOW_TIMEOUT_MS: 90 * 1000,                  // olay gelmezse oyun kilitlenmesin
  LOAD_TIMEOUT_MS: 15 * 1000
};
const rewardedId = () => (AD_CONFIG.USE_TEST_ADS ? AD_CONFIG.TEST_REWARDED_ID : AD_CONFIG.PROD_REWARDED_ID);
const interstitialId = () => (AD_CONFIG.USE_TEST_ADS ? AD_CONFIG.TEST_INTERSTITIAL_ID : AD_CONFIG.PROD_INTERSTITIAL_ID);

/* Eklenti olay adları (eklentinin enum değerleri) */
const EV = {
  R_LOADED: 'onRewardedVideoAdLoaded', R_FAIL_LOAD: 'onRewardedVideoAdFailedToLoad', R_SHOWED: 'onRewardedVideoAdShowed',
  R_FAIL_SHOW: 'onRewardedVideoAdFailedToShow', R_DISMISSED: 'onRewardedVideoAdDismissed', R_REWARD: 'onRewardedVideoAdReward',
  I_LOADED: 'interstitialAdLoaded', I_FAIL_LOAD: 'interstitialAdFailedToLoad', I_SHOWED: 'interstitialAdShowed',
  I_FAIL_SHOW: 'interstitialAdFailedToShow', I_DISMISSED: 'interstitialAdDismissed'
};

const SESSION_START = Date.now();
let sessionShift = 0;
export const sessionElapsed = () => Date.now() - SESSION_START + sessionShift;
const st = {
  status: 'idle',        // idle | unavailable | consent | ready | error
  reason: '',
  canRequestAds: false,
  privacyRequired: false,
  consentStatus: 'UNKNOWN',
  rewardedReady: false,
  lastShowFailed: false, // son gösterim denemesi hata verdi (FailedToShow / söz reddedildi)
  notReadyTaps: 0,
  interstitialReady: false,
  showing: false,
  roundRewarded: false,  // bu turda ödüllü izlendi -> geçiş reklamı yok
  loadingR: false, loadingI: false,
  retryR: 0, retryI: 0,
  stats: { rewardedShown: 0, rewardedEarned: 0, interstitialShown: 0, failures: 0 }
};
let listeners = [];
let initPromise = null;
const changeSubs = new Set();
const earnedSubs = new Set(); // v1.6.1: ödül kazanılınca (garanti sayaç + reklamsız süre)

const plugin = () => {
  const C = window.Capacitor;
  try {
    if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null;
    return (C.Plugins && C.Plugins.AdMob) || null;
  } catch (e) { return null; }
};
const online = () => (typeof navigator === 'undefined' || navigator.onLine !== false);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const notify = () => { changeSubs.forEach((fn) => { try { fn(); } catch (e) { /* abone hatası akışı bozmaz */ } }); };

async function listen(ev, fn) {
  const P = plugin();
  if (!P || !P.addListener) return;
  try {
    const h = await P.addListener(ev, fn);
    if (h) listeners.push(h);
  } catch (e) { /* olay desteklenmiyor: yok say */ }
}

/* ---------------- Ses + oyun koruması ---------------- */
let wasPausedBefore = true;
function enterAd() {
  st.showing = true;
  wasPausedBefore = !currentGame || isPaused();
  if (currentGame && !isPaused()) pauseGame();
  AudioManager.adHold(true); // anında sessiz (tercihler değişmez)
}
function leaveAd() {
  st.showing = false;
  AudioManager.adHold(false); // tercihler neyse o (müzik kapalıysa kapalı kalır)
}

/* ---------------- Yükleme ---------------- */
async function loadRewarded() {
  const P = plugin();
  if (!P || !st.canRequestAds || st.rewardedReady || st.loadingR || !online()) return;
  st.loadingR = true;
  try {
    await withTimeout(P.prepareRewardVideoAd({ adId: rewardedId(), isTesting: AD_CONFIG.USE_TEST_ADS }), AD_CONFIG.LOAD_TIMEOUT_MS);
    st.rewardedReady = true; st.retryR = 0;
  } catch (e) {
    st.rewardedReady = false; st.stats.failures++;
    scheduleRetry('R');
  } finally { st.loadingR = false; notify(); }
}
async function loadInterstitial() {
  const P = plugin();
  if (!P || !st.canRequestAds || st.interstitialReady || st.loadingI || !online()) return;
  st.loadingI = true;
  try {
    await withTimeout(P.prepareInterstitial({ adId: interstitialId(), isTesting: AD_CONFIG.USE_TEST_ADS }), AD_CONFIG.LOAD_TIMEOUT_MS);
    st.interstitialReady = true; st.retryI = 0;
  } catch (e) {
    st.interstitialReady = false; st.stats.failures++;
    scheduleRetry('I');
  } finally { st.loadingI = false; notify(); }
}
const retryTimers = { R: null, I: null };
function scheduleRetry(kind) {
  clearTimeout(retryTimers[kind]);
  const n = kind === 'R' ? ++st.retryR : ++st.retryI;
  if (n > 6) return; // çok deneme: bir sonraki 'online' olayına / oyun sonuna kadar bekle
  const ms = Math.min(5 * 60 * 1000, 20000 * 2 ** (n - 1));
  retryTimers[kind] = setTimeout(() => (kind === 'R' ? loadRewarded() : loadInterstitial()), ms);
}

/* ---------------- Başlatma + UMP onayı ---------------- */
export function initAds() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const P = plugin();
    if (!P) { st.status = 'unavailable'; st.reason = 'web'; notify(); return st.status; }
    st.status = 'consent';
    try {
      let info = await withTimeout(P.requestConsentInfo({}), 12000);
      if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') {
        try { info = await P.showConsentForm(); } catch (e) { /* form açılamadı: mevcut bilgiyle devam */ }
      }
      applyConsent(info);
    } catch (e) {
      // UMP erişilemedi (çevrimdışı vb.): reklam istenmez, oyun etkilenmez; çevrimiçi olunca tekrar denenir
      st.canRequestAds = false; st.reason = 'consent-error';
    }
    if (!st.canRequestAds) { st.status = 'error'; notify(); return st.status; }
    try {
      await withTimeout(P.initialize({ initializeForTesting: AD_CONFIG.USE_TEST_ADS }), 12000);
    } catch (e) { st.status = 'error'; st.reason = 'init'; notify(); return st.status; }
    await listen(EV.R_FAIL_LOAD, () => { st.rewardedReady = false; notify(); });
    await listen(EV.I_FAIL_LOAD, () => { st.interstitialReady = false; notify(); });
    st.status = 'ready';
    loadRewarded(); loadInterstitial();
    notify();
    return st.status;
  })();
  return initPromise;
}
function applyConsent(info) {
  if (!info) return;
  st.consentStatus = info.status || 'UNKNOWN';
  st.canRequestAds = !!info.canRequestAds;
  st.privacyRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
}
// Bağlantı gelince yüklemeyi dene (tek dinleyici, uygulama ömrü boyunca)
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (st.status === 'error' && st.reason === 'consent-error') { initPromise = null; st.status = 'idle'; initAds(); return; }
    st.retryR = st.retryI = 0; loadRewarded(); loadInterstitial();
  });
  window.addEventListener('offline', () => notify());
}

/* ---------------- Gösterim ---------------- */
/** Ödüllü reklam şu an gösterilebilir mi? (yüklü + çevrimiçi + başka reklam açık değil) */
export function rewardedAvailable() { return !!plugin() && st.status === 'ready' && st.rewardedReady && !st.showing && online(); }
/** Android uygulamasında mı (AdMob eklentisi var)? Ödüllü butonlar burada reklam hazır olmasa da GÖRÜNÜR kalır;
 *  tarayıcı/web sürümünde reklam yok, butonlar gizli. */
export function adsNative() { return !!plugin(); }
export const rewardedPlacementVisible = adsNative;
/** Dokunuşta: reklam hazırsa true. Değilse (yüklenmedi / No Fill / çevrimdışı / onay hatası) arka planda hemen
 *  yeniden yüklemeyi başlatır ve false döner; arayüz kısa bir uyarı gösterir. */
export function ensureRewarded() {
  if (rewardedAvailable()) return true;
  if (!plugin() || st.showing) return false;
  st.notReadyTaps++;
  clearTimeout(retryTimers.R); st.retryR = 0;
  if (st.status === 'error' || st.status === 'idle') { initPromise = null; st.status = 'idle'; initAds(); }
  else if (st.status === 'ready') loadRewarded();
  return false;
}

/** Ödüllü reklam gösterir. true: ödül kazanıldı (rewarded olayı geldi). Asla reddetmez/asılı kalmaz. */
export async function showRewarded(placement = 'genel') {
  const P = plugin();
  if (!rewardedAvailable()) return false;
  let earned = false;
  const handles = [];
  st.lastShowFailed = false;
  enterAd();
  st.stats.rewardedShown++;
  st.rewardedReady = false;
  try {
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const add = async (ev, fn) => { try { const h = await P.addListener(ev, fn); if (h) handles.push(h); } catch (e) { /* yok */ } };
      Promise.all([
        add(EV.R_REWARD, () => { earned = true; }),
        add(EV.R_DISMISSED, finish),
        add(EV.R_FAIL_SHOW, () => { st.lastShowFailed = true; finish(); })
      ]).then(() => {
        // Söz ödül kazanılınca çözülür (ödül işareti); bitiş HER ZAMAN kapanma/hata olayıyla (reklam ekrandayken ses açılmaz)
        P.showRewardVideoAd().then((item) => { if (item && (item.amount != null || item.type != null)) earned = true; },
          () => { if (!earned) st.lastShowFailed = true; finish(); });
      });
      setTimeout(finish, AD_CONFIG.SHOW_TIMEOUT_MS);
    });
  } catch (e) { st.stats.failures++; st.lastShowFailed = true; }
  handles.forEach((h) => { try { h.remove(); } catch (e) { /* zaten kaldırıldı */ } });
  leaveAd();
  if (earned) st.lastShowFailed = false;
  if (st.lastShowFailed) st.stats.failures++;
  if (earned) { st.stats.rewardedEarned++; st.roundRewarded = true; }
  st.lastPlacement = placement;
  if (earned) earnedSubs.forEach((fn) => { try { fn(placement); } catch (e) { console.warn('rewarded hook', e); } });
  loadRewarded(); // bir sonrakini hazırla
  notify();
  return earned;
}

/* Geçiş reklamı sıklık kuralı (saf; test edilebilir) */
export function interstitialDecision(now = Date.now()) {
  const a = state.ads || {};
  if (!plugin() || st.status !== 'ready') return { show: false, why: 'kullanılamaz' };
  if (!st.interstitialReady) return { show: false, why: 'hazır değil' };
  if (!online()) return { show: false, why: 'çevrimdışı' };
  if (st.roundRewarded) return { show: false, why: 'turda ödüllü izlendi' };
  if ((Number(state.rewards?.adFreeUntil) || 0) > now) return { show: false, why: 'reklamsız süre' }; // v1.6.1: ödüllü izleyince 30 dk
  if (sessionElapsed() < AD_CONFIG.INTERSTITIAL_MIN_SESSION_MS) return { show: false, why: 'ilk 10 dakika' };
  if ((a.totalGames || 0) <= AD_CONFIG.INTERSTITIAL_MIN_TOTAL_GAMES) return { show: false, why: 'ilk 3 oyun' };
  if ((a.gamesSinceInterstitial || 0) < AD_CONFIG.INTERSTITIAL_EVERY_GAMES) return { show: false, why: '3 oyun dolmadı' };
  if (now - (a.lastInterstitialAt || 0) < AD_CONFIG.INTERSTITIAL_MIN_GAP_MS) return { show: false, why: '180 sn dolmadı' };
  return { show: true, why: 'uygun' };
}

/** Oyun sonu "Tekrar Oyna" / "Menü": kurallar uygunsa geçiş reklamı, sonra devam. Asla beklemede kalmaz. */
export async function maybeInterstitial() {
  const d = interstitialDecision();
  st.roundRewarded = false; // yeni tur başlıyor
  if (!d.show) return false;
  const P = plugin();
  const handles = [];
  enterAd();
  st.interstitialReady = false;
  let shown = false;
  try {
    await new Promise((resolve) => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      const add = async (ev, fn) => { try { const h = await P.addListener(ev, fn); if (h) handles.push(h); } catch (e) { /* yok */ } };
      Promise.all([
        add(EV.I_SHOWED, () => { shown = true; }),
        add(EV.I_DISMISSED, finish),
        add(EV.I_FAIL_SHOW, finish)
      ]).then(() => { P.showInterstitial().then(() => { shown = true; }, finish); });
      setTimeout(finish, AD_CONFIG.SHOW_TIMEOUT_MS);
    });
  } catch (e) { st.stats.failures++; }
  handles.forEach((h) => { try { h.remove(); } catch (e) { /* zaten kaldırıldı */ } });
  leaveAd();
  if (shown) {
    st.stats.interstitialShown++;
    state.ads.gamesSinceInterstitial = 0;
    state.ads.lastInterstitialAt = Date.now();
  }
  loadInterstitial();
  notify();
  return shown;
}

/** Tur bitti (ödül ekranı açıldı): sayaçlar. */
export function noteRoundEnd() {
  if (!state.ads) return;
  state.ads.totalGames = (state.ads.totalGames || 0) + 1;
  state.ads.gamesSinceInterstitial = (state.ads.gamesSinceInterstitial || 0) + 1;
  if (!st.rewardedReady) loadRewarded();
  if (!st.interstitialReady) loadInterstitial();
}
export function newRound() { st.roundRewarded = false; }

/* ---------------- Gizlilik formu (Ayarlar) ---------------- */
/** Dönen: { shown: bool, message } — çağıran bilgi mesajını gösterir. */
export async function openPrivacyOptions() {
  const P = plugin();
  if (!P) return { shown: false, message: 'Reklamlar ve gizlilik formu yalnızca Android uygulamasında çalışır; tarayıcı sürümünde reklam yok.' };
  try {
    const info = await withTimeout(P.requestConsentInfo({}), 12000);
    applyConsent(info);
    if (st.privacyRequired) {
      await P.showPrivacyOptionsForm();
      const info2 = await withTimeout(P.requestConsentInfo({}), 12000).catch(() => null);
      applyConsent(info2);
      notify();
      return { shown: true, message: 'Gizlilik tercihlerin güncellendi.' };
    }
    if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') {
      applyConsent(await P.showConsentForm());
      notify();
      return { shown: true, message: 'Gizlilik tercihlerin kaydedildi.' };
    }
    return { shown: false, message: 'Bölgende ek gizlilik onayı gerekmiyor. Reklamlar yalnızca isteğe bağlı ödüllü ve oyunlar arası kısa geçiş reklamlarıdır.' };
  } catch (e) {
    return { shown: false, message: 'Gizlilik formu şu an açılamadı (internet bağlantını kontrol et).' };
  }
}

/* ---------------- Günlük ücretsiz kapsül ---------------- */
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dailyCapsuleUsed = () => (state.ads?.dailyCapsuleDay || '') === todayKey();

/** Son ödüllü gösterim hata mı verdi (izlenip erken kapatılmaktan farklı)? */
export const lastRewardedFailed = () => st.lastShowFailed;
export function onAdsChange(fn) { changeSubs.add(fn); return () => changeSubs.delete(fn); }
/** Ödüllü reklam tamamlanınca (ödül kazanıldı) çağrılır: fn(placement). */
export function onRewardEarned(fn) { earnedSubs.add(fn); return () => earnedSubs.delete(fn); }
export function adsDebug() {
  return { ...st, stats: { ...st.stats }, native: !!plugin(), online: online(), sessionMs: sessionElapsed(),
    decision: interstitialDecision(), test: AD_CONFIG.USE_TEST_ADS, rewardedId: rewardedId(), interstitialId: interstitialId(), listeners: listeners.length };
}
/** Test kancası: oturum süresini ileri al (10 dk kuralını doğrulamak için) */
export function __shiftSession(ms) { sessionShift += ms; }
