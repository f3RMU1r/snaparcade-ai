/* SnapArcade AI — core/android.js
 * Android donanım "Geri" tuşu: Capacitor App eklentisinin backButton olayı; yoksa tarayıcı geçmişi (popstate) yedeği.
 * Öncelik sırası:
 *   1) Açık panel/modal (Ses Mikseri, API anahtarı, seviye haritası, ödül ekranı) -> kapat
 *   2) Oyun içinde -> Duraklat (duraklatılmışsa devam et); yükseltme seçimi açıkken yok sayılır
 *   3) Ana menü dışındaki sekme -> ana menüye dön
 *   4) Ana menü -> "Çıkmak için tekrar bas" (2 sn içinde ikinci basış uygulamadan çıkar)
 * Dinleyiciler uygulama ömründe yalnızca BİR kez kurulur (initBackButton idempotent).
 */
import { closeAudioMixer, isAudioMixerOpen } from './audio.js';
import { currentGame, isPaused, pauseGame, resumeGame } from './engine.js';
import { state } from './state.js';
import { closeApiModal, closeLevelMap, closeRewardToConsole, showToast, switchTab } from '../ui/ui.js';
import { closeCapsule, closeRoad, closeShop, isCapsuleOpen } from '../ui/shop.js';
import { closeGarage } from '../ui/garage.js';
import { declineContinue, isContinueOpen } from '../ui/adui.js';
import { closeWhatsNew, isWhatsNewOpen } from '../ui/support.js';
import { backWalkthrough, isWalkthroughOpen } from '../ui/walkthrough.js';

const EXIT_WINDOW_MS = 2000;
let installed = false;
let lastBackAt = 0;
let mode = 'none';
const stats = { presses: 0, exits: 0 };

const isOpen = (id) => { const el = document.getElementById(id); return !!el && !el.classList.contains('hidden'); };
const capApp = () => {
  const C = window.Capacitor;
  return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.App ? C.Plugins.App : null;
};

/** Geri tuşunu işler. Dönen değer: yapılan eylemin adı (test ve hata ayıklama için). */
export function handleBack() {
  stats.presses++;
  if (isWhatsNewOpen()) { closeWhatsNew(); return 'closeWhatsNew'; }
  if (isWalkthroughOpen()) { backWalkthrough(); return 'walkthrough'; }
  if (isAudioMixerOpen()) { closeAudioMixer(); return 'closeMixer'; }
  if (isContinueOpen()) { declineContinue(); return 'declineContinue'; }
  if (isCapsuleOpen()) { closeCapsule(); return 'closeCapsule'; }
  if (isOpen('shopModal')) { closeShop(); return 'closeShop'; }
  if (isOpen('garageModal')) { closeGarage(); return 'closeGarage'; }
  if (isOpen('roadModal')) { closeRoad(); return 'closeRoad'; }
  if (isOpen('apiModal')) { closeApiModal(); return 'closeApi'; }
  if (isOpen('levelMapModal')) { closeLevelMap(); return 'closeMap'; }
  if (isOpen('rewardModal')) { closeRewardToConsole(); return 'closeReward'; }
  if (isOpen('scanOverlay')) return 'busy'; // yapay zekâ analizi sürüyor: yarıda kesilmez
  if (state.currentTab === 'game') {
    if (isOpen('upgradeOverlay')) return 'upgradeChoice';
    if (currentGame) {
      if (isPaused()) { resumeGame(); return 'resume'; }
      pauseGame(); return 'pause';
    }
    switchTab('console'); return 'home';
  }
  if (state.currentTab !== 'console') { switchTab('console'); return 'home'; }
  const now = Date.now();
  if (now - lastBackAt < EXIT_WINDOW_MS) {
    lastBackAt = 0; stats.exits++;
    exitApp();
    return 'exit';
  }
  lastBackAt = now;
  showToast('{i:right-arrow-curving-left} Çıkmak için tekrar geri tuşuna bas');
  return 'confirmExit';
}

function exitApp() {
  const App = capApp();
  if (App && App.exitApp) { App.exitApp(); return; }
  // Tarayıcı / eklentisiz WebView: tuzak geçmiş kaydını bırakıp gerçekten geri git
  if (mode === 'history') { window.removeEventListener('popstate', onPop); mode = 'left'; history.go(-2); }
}

function onPop() {
  const action = handleBack();
  if (action !== 'exit') history.pushState({ snapTrap: 1 }, ''); // tuzak kaydını geri koy
}

export function initBackButton() {
  if (installed) return mode;
  installed = true;
  const App = capApp();
  if (App && App.addListener) {
    App.addListener('backButton', () => { handleBack(); });
    mode = 'capacitor';
  } else {
    // Yedek: geçmişe bir tuzak kaydı ekle; geri tuşu/hareketi popstate üretir
    try {
      history.replaceState({ snapBase: 1 }, '');
      history.pushState({ snapTrap: 1 }, '');
      window.addEventListener('popstate', onPop);
      mode = 'history';
    } catch (e) { mode = 'none'; }
  }
  return mode;
}
export function backButtonDebug() { return { mode, installed, ...stats }; }
