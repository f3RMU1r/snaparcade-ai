/* SnapArcade AI — main.js
 * Giriş noktası: modülleri yükler, data-action olay delegasyonunu kurar ve sayfa yüklenince durumu başlatır.
 */
import './core/polyfills.js'; // en önce: eski Safari roundRect yedeği
import { closeAudioMixer } from './core/audio.js';
import { AudioManager, selectJukeboxTrack, setMusicVolume, setSfxVolume, toggleAudioMixer, toggleMusicPlay, toggleReverbFx, toggleSfxPlay } from './core/audio-manager.js';
import { exitActiveGame, launchGame } from './core/engine.js';
import { loadState, state } from './core/state.js';
import { getCardImage } from './core/storage.js';
import { analyzeAndCreateCard, exportCardPNG, flipCamera, generateQuickPreset, handleStudioFile, runFusion, setAccessory, setBrushMode, setStudioFilter, setStudioRole, smartRemoveBackground, startCamera, stopCamera, toggleCamTimer, triggerCapture, undoStudioMask, updateFusionPreview } from './studio/studio.js';
import { changeLevel, claimQuest, clearApiKey, closeApiModal, closeLevelMap, closeRewardToConsole, deleteCard, openApiModal, openLevelMap, pickLevelFromMap, replayGame, rewardMainAction, saveApiKey, selectCard, setColFilter, switchTab } from './ui/ui.js';

/* =========================================================================
   14. BOOTSTRAP ON LOAD
   ========================================================================= */
window.onload = async function () {
  await loadState();
  state.cards.forEach((c) => getCardImage(c));
  switchTab('console');
  AudioManager.refreshUI();
};
/* =========================================================================
   OLAY DELEGASYONU: ES Modules global kapsamı izole ettiği için HTML'de satır içi
   onclick/onchange/oninput yok. Öğeler data-action / data-change / data-input taşır:
     data-args='[...]'  -> JSON argümanlar      data-pass="value" -> öğenin değeri
     data-pass="event"  -> olay nesnesi         data-self-only    -> yalnız öğenin kendisine tıklanınca
   Satır içi işleyiciler gibi, olay hedefinden yukarı doğru tüm eşleşen öğeler sırayla çalışır.
   ========================================================================= */
const ACTIONS = {
  analyzeAndCreateCard,
  changeLevel,
  claimQuest,
  clearApiKey,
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
  saveApiKey,
  selectCard,
  selectJukeboxTrack,
  setAccessory,
  setBrushMode,
  setColFilter,
  setMusicVolume,
  setSfxVolume,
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
document.addEventListener('click', (e) => runDelegated(e, 'action'));
document.addEventListener('change', (e) => runDelegated(e, 'change'));
document.addEventListener('input', (e) => runDelegated(e, 'input'));
