/* SnapArcade — main.js (v2.8.0)
 * Giriş noktası: modülleri yükler, data-action olay delegasyonunu kurar ve sayfa yüklenince durumu başlatır.
 */
import './core/polyfills.js'; // en önce: eski Safari roundRect yedeği
import { afterSplash, initSplash } from './ui/splash.js';
import { closeWhatsNew, openWhatsNew, rateApp, rateLater, rateNever, sendFeedback } from './ui/support.js';
import { hideHint, initWalkthrough, nextWalkthrough, skipWalkthrough } from './ui/walkthrough.js';
import { ICON_IDS, installDomIcons, preloadIcons } from './ui/icons.js';
import { closeAudioMixer } from './core/audio.js';
import { AudioManager, selectJukeboxTrack, setEngineVolume, setMusicVolume, setSfxVolume, toggleAudioMixer, toggleMusicPlay, toggleReverbFx, toggleSfxPlay } from './core/audio-manager.js';
import { initAudioUI, previewAudioLevel, setAudioLevel, setGameMusicMode, toggleAudioMute } from './ui/audio-ui.js';
import { initGfxUI, setGfxQuality, setShowFps } from './ui/gfx-ui.js';
import { initI18n, setLang } from './core/i18n.js';
import { shareApp, shareCard, shareScore } from './core/share.js';
import { exitActiveGame, launchGame, pauseGame, restartGame, resumeGame } from './core/engine.js';
import { loadState, state, warmStarterSprites } from './core/state.js';
import { cardArtIcons } from './core/economy.js';
import { initBackButton } from './core/android.js';
import { applyTheme } from './core/economy.js';
import { initAds } from './core/ads.js';
import { initFullscreen } from './ui/fullscreen.js';
import { acceptContinue, claimDailyCapsule, declineContinue, doubleGold, initAdUI, openPrivacyPrefs, quickRestart, superStartTap } from './ui/adui.js';
import { buyCapsule, buyTheme, buyUpgrade, claimRoad, closeCapsule, closeRoad, closeShop, equipRevealed, equipTheme, equipTitle, goCollection, openRoad, openShop, shopTab, upgradeCard } from './ui/shop.js';
import { closeGarage, garageCoupon, garageDrive, garagePaint, garageSelect, garageTestDrive, garageUnlock, garageUpgrade, garageView, openGarage, playApexDaily, playApexEndless, playApexStage, selectApexBiome, selectApexStage } from './ui/garage.js';
import { closeHwGarage, hwGarageAdUnlock, hwGarageAdUpgrade, hwGarageDrive, hwGarageEndless, hwGarageSelect, hwGarageTestDrive, hwGarageUnlock, hwGarageUpgrade, hwGarageView, openHwGarage } from './ui/highway-garage.js';
import { buyPaintLook, buySkin, closePity, equipPaintLook, equipSkin, topUp, wheelSpin } from './ui/rewardui.js';
import { getCardImage } from './core/storage.js';
import { analyzeAndCreateCard, exportCardPNG, flipCamera, generateQuickPreset, handleStudioFile, runFusion, setAccessory, setBrushMode, setStudioFilter, setStudioRole, smartRemoveBackground, startCamera, stopCamera, toggleCamTimer, triggerCapture, undoStudioMask, updateFusionPreview } from './studio/studio.js';
import { renderConsoleLoadout, renderCollection, changeLevel, claimQuest, closeApiModal, closeLevelMap, closeRewardToConsole, deleteCard, openApiModal, openHowToPlay, openLastLevelMap, openLevelMap, pickLevelFromMap, playNextGame, renderGameCards, replayGame, rewardMainAction, selectCard, setColFilter, switchGameQuick, switchTab } from './ui/ui.js';

/* =========================================================================
   14. BOOTSTRAP ON LOAD
   ========================================================================= */
initSplash(); // v2.4.0: fragman zamanlaması (animasyon CSS'te; modül yüklenir yüklenmez)
/** v2.4.0: boşta çalıştır (yoksa kısa gecikme). */
const whenIdle = (fn, timeout = 1200) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout }) : setTimeout(fn, 200));
window.onload = async function () {
  performance.mark('sa-boot-start');
  installDomIcons(document.body); // v2.5.0: dinamik metinlerdeki ikon belirteçleri -> yerel ikon görselleri
  renderGameCards();   // vitrin kartları (skor/seviye öğeleri updateTopHud'dan önce var olmalı)
  await loadState();
  AudioManager.syncFromState(); // v2.0.0: ses tercihleri kayıt şemasıyla (state.audio) eşitlenir
  initAudioUI();                // Ayarlar + duraklatma menüsü ses kontrolleri
  initGfxUI();                  // v2.1.0: Grafik Kalitesi + FPS Göster (state.gfx)
  initI18n();                   // v2.8.0: Otomatik + Ayarlar TR/EN dil desteği
  try { localStorage.removeItem('snaparcade_gemini_key'); } catch (e) { /* v2.8.1: eski test sürümlerinden kalan anahtar temizliği */ }
  applyTheme(); // kuşanılan tema (CSS değişkenleri + oyun içi palet)
  state.cards.forEach((c) => getCardImage(c));
  switchTab('console', { boot: true }); // sessiz: ses grafiği ilk dokunuşta kurulur
  AudioManager.refreshUI();
  initBackButton(); // Android geri tuşu (Capacitor App eklentisi veya geçmiş yedeği)
  initAdUI();
  initFullscreen(); // v1.7.0: 5 oyun tam ekran
  initWalkthrough(); // v2.8.2: ilk açılış rehberi (bir kez) + tek seferlik ipuçları
  performance.mark('sa-menu-ready');
  // v2.4.0 ertelenen işler: menünün ilk karesi boyandıktan SONRA, boşta.
  //  1) başlangıç kart görselleri (eskiden açılışta 10+ kez çizim + PNG kodlama: ana iş parçacığında ~1 sn takılma)
  //  2) reklam + UMP onayı (akış aynı; yalnızca zamanı: ilk kare + boşta, en erken fragman bitince)
  requestAnimationFrame(() => requestAnimationFrame(() => {
    performance.mark('sa-menu-frame');
    warmStarterSprites(() => {
      performance.mark('sa-starters-ready');
      // v2.5.0 tüm ikonlar (~400 KB, yerel) boşta belleğe: kapsül kart sanatı eşzamanlı çizilir, oyun / modal ikonları hazır
      whenIdle(() => preloadIcons(cardArtIcons()).then(() => whenIdle(() => preloadIcons(ICON_IDS.slice()))));
      renderConsoleLoadout();
      if (state.currentTab === 'collection') renderCollection();
    });
    afterSplash(() => whenIdle(() => { performance.mark('sa-ads-init'); initAds().catch(() => {}); }, 1500));
  }));
};
/* =========================================================================
   OLAY DELEGASYONU: ES Modules global kapsamı izole ettiği için HTML'de satır içi
   onclick/onchange/oninput yok. Öğeler data-action / data-change / data-input taşır:
     data-args='[...]'  -> JSON argümanlar      data-pass="value" -> öğenin değeri
     data-pass="event"  -> olay nesnesi         data-self-only    -> yalnız öğenin kendisine tıklanınca
   Satır içi işleyiciler gibi, olay hedefinden yukarı doğru tüm eşleşen öğeler sırayla çalışır.
   ========================================================================= */
const ACTIONS = {
  // v1.4.0 reklam
  acceptContinue, declineContinue, doubleGold, claimDailyCapsule, openPrivacyPrefs,
  // v1.3.0 ekonomi
  openShop, closeShop, shopTab, buyUpgrade, buyCapsule, closeCapsule, buyTheme, equipTheme, equipRevealed, goCollection, upgradeCard,
  openRoad, closeRoad, claimRoad, equipTitle,
  // v1.5.0 Apex Climb garajı
  openGarage, closeGarage, garageView, garageSelect, garageUnlock, garageUpgrade, garageDrive,
  // v2.7.0 Turbo Otoyol garajı
  openHwGarage, closeHwGarage, hwGarageView, hwGarageSelect, hwGarageUnlock, hwGarageUpgrade, hwGarageAdUnlock, hwGarageTestDrive, hwGarageAdUpgrade, hwGarageDrive, hwGarageEndless,
  // v1.6.0 kupon, boya, görünümler
  garageCoupon, garagePaint, buySkin, equipSkin, buyPaintLook, equipPaintLook,
  // v1.6.1 test sürüşü, İzle & Tamamla, çark, garanti ödül, Süper Başlangıç
  garageTestDrive, topUp, wheelSpin, closePity, superStartTap,
  // v1.7.0 etap seçimi + hızlı yeniden başlama
  selectApexStage, playApexStage, quickRestart,
  selectApexBiome, playApexDaily, playApexEndless, // v2.2.0
  openLastLevelMap,
  pauseGame,
  playNextGame,
  restartGame,
  resumeGame,
  switchGameQuick,
  analyzeAndCreateCard,
  changeLevel,
  claimQuest,
  closeApiModal,
  closeAudioMixer,
  closeLevelMap,
  closeRewardToConsole,
  deleteCard,
  exitActiveGame,
  exportCardPNG,
  flipCamera,
  generateQuickPreset,
  handleStudioFile,
  launchGame,
  openApiModal,
  openLevelMap,
  pickLevelFromMap,
  replayGame,
  rewardMainAction,
  runFusion,
  selectCard,
  selectJukeboxTrack,
  setAccessory,
  setBrushMode,
  setColFilter,
  setMusicVolume,
  setSfxVolume,
  setEngineVolume,
  // v2.0.0 ses kontrolleri
  toggleAudioMute, setAudioLevel, previewAudioLevel, setGameMusicMode,
  // v2.1.0 grafik & v2.8.0 dil + yerel paylaşım
  setGfxQuality, setShowFps, setLang, shareCard, shareScore,
  // v2.8.2 rehber + ipuçları
  openHowToPlay, nextWalkthrough, skipWalkthrough, hideHint,
  // v2.8.2 yardım ve destek + puanlama kartı
  shareApp, rateApp, rateLater, rateNever, sendFeedback, openWhatsNew, closeWhatsNew,
  setStudioFilter,
  setStudioRole,
  smartRemoveBackground,
  startCamera,
  stopCamera,
  switchTab,
  toggleAudioMixer,
  toggleCamTimer,
  toggleMusicPlay,
  toggleReverbFx,
  toggleSfxPlay,
  triggerCapture,
  undoStudioMask,
  updateFusionPreview
};
function runDelegated(e, kind) {
  const sel = `[data-${kind}]`;
  let el = e.target instanceof Element ? e.target.closest(sel) : null;
  while (el) {
    if (!(el.hasAttribute('data-self-only') && e.target !== el)) {
      const name = el.getAttribute(`data-${kind}`);
      const fn = ACTIONS[name];
      if (!fn) { console.warn('Bilinmeyen eylem:', name); }
      else {
        const pass = el.dataset.pass;
        const args = pass === 'value' ? [el.value] : pass === 'event' ? [e] : (el.dataset.args ? JSON.parse(el.dataset.args) : []);
        fn(...args);
      }
    }
    el = el.parentElement ? el.parentElement.closest(sel) : null;
  }
}
/* Sıfır gecikmeli oyun içi kontroller: data-fast işaretli butonlar (Duraklat, Devam, Yeniden) parmak değdiği an
   (pointerdown) çalışır; ardından gelen click yutulur. Diğer arayüz butonları click ile çalışır (kaydırırken
   yanlışlıkla tetiklenmesin). touch-action: manipulation sayesinde onlarda da 300 ms gecikme yoktur. */
let fastEl = null, fastAt = 0;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const el = e.target instanceof Element ? e.target.closest('[data-fast][data-action]') : null;
  if (!el || el.disabled) return;
  if (e.cancelable) e.preventDefault();
  fastEl = el; fastAt = performance.now();
  runDelegated(e, 'action');
});
document.addEventListener('click', (e) => {
  if (fastEl && e.target instanceof Node && fastEl.contains(e.target) && performance.now() - fastAt < 800) { fastEl = null; return; }
  runDelegated(e, 'action');
});
document.addEventListener('change', (e) => runDelegated(e, 'change'));
document.addEventListener('input', (e) => runDelegated(e, 'input'));

/* Dokunuş titreşimi: destekleyen cihazlarda butona basınca kısa (15 ms) titreşim.
   Tarayıcı ilk kullanıcı etkileşiminden önce titreşime izin vermez; o durumda sessizce atlanır.
   Android paketinde VIBRATE izni gerekir (tools/build-android.ps1 ekler). */
const canVibrate = typeof navigator.vibrate === 'function';
document.addEventListener('pointerdown', (e) => {
  if (!canVibrate) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  const t = e.target instanceof Element ? e.target.closest('button:not(:disabled), .nav-btn') : null;
  if (t) { try { navigator.vibrate(15); } catch (err) { /* desteklenmiyor */ } }
}, { passive: true });
