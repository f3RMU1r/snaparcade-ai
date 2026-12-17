/* SnapArcade AI — core/audio-manager.js
 * Merkezi AudioManager: ana menü ve tüm oyunlar sesi YALNIZCA buradan çalar.
 *  - Tek arka plan müziği: playMusic() önceki parçayı kesin durdurur, yenisini baştan başlatır
 *  - v2.0.0: Müzik / Motor / Efektler (SFX) için ayrı seviye (0–100) + hızlı sessize alma + "Oyun İçi Müzik"
 *    (Kapalı / Kısık / Normal). Varsayılan: Müzik %15, Motor %35, Efekt %55, oyun içi müzik Kısık.
 *    Tercihler localStorage (snaparcade_audio_prefs) + kayıt şemasında state.audio olarak saklanır (en yenisi geçerli).
 *  - Uygulama arka plana atılınca / ekran kilitlenince / reklamda tüm ses yumuşakça susar, dönünce kaldığı yerden devam
 *  - Oyun duraklatılınca müzik yumuşakça susar (pauseMusic / resumeMusic)
 * Ses üretimi core/audio.js (SoundEngine) + core/music.js (müzik oynatma katmanı) içindedir.
 */
import { SoundEngine, isAudioMixerOpen, setAudioMixerOpen } from './audio.js';
import { saveState, state } from './state.js';
import { AUDIO_DEFAULTS, GAME_MUSIC_MODES, sanitizeAudioPrefs } from '../config/audio-prefs.js';
export { AUDIO_DEFAULTS, sanitizeAudioPrefs };

const PREFS_KEY = 'snaparcade_audio_prefs';
let adHeld = false;
let stateReady = false;   // kayıt yüklenmeden diske yazılmaz (varsayılan durum gerçek kaydın üstüne yazılmasın)
function loadPrefs() {
  try { return sanitizeAudioPrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch (e) { return sanitizeAudioPrefs({}); }
}
let saveT = null;
function savePrefs() {
  prefs.at = Date.now();
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* kota / gizli mod: tercih oturumda kalır */ }
  // kayıt şemasına da yaz (kaydırıcı sürüklenirken diske yazmayı seyrelt)
  if (!stateReady) return;
  try { state.audio = { ...prefs }; } catch (e) { /* state henüz yok */ }
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { saveState(); } catch (e) { /* yut */ } }, 400);
}

const prefs = loadPrefs();
let configured = false;
function apply() {
  SoundEngine.configure({ music: prefs.music, sfx: prefs.sfx, engine: prefs.engine, musicVol: prefs.musicVol, sfxVol: prefs.sfxVol, engineVol: prefs.engineVol, gameMusic: prefs.gameMusic });
}
function ensureConfigured() {
  if (configured) return;
  configured = true;
  apply();
}
const uiHooks = new Set();
const notify = () => { uiHooks.forEach((f) => { try { f(); } catch (e) { /* yut */ } }); };

export const AudioManager = {
  /** İlk kullanıcı dokunuşunda ses bağlamını açar (tarayıcı otomatik oynatma kuralı). */
  unlock() { ensureConfigured(); SoundEngine.init(); },
  /** Arka plan müziğini değiştir. Aynı anda tek müzik çalar. */
  playMusic(track) { ensureConfigured(); SoundEngine.setTrack(track); },
  /** Mini oyuna giriş: menü müziği kesilir, oyun müziği "Oyun İçi Müzik" seviyesinde baştan başlar. */
  enterGame(mode) { ensureConfigured(); SoundEngine.enterContext('game', mode); },
  /** Menüye dönüş: oyun müziği kesilir, menü müziği normal seviyede başlar. */
  enterMenu() { ensureConfigured(); SoundEngine.enterContext('menu', 'lobby'); },
  /** Kısa ses efekti; Efektler kapalıysa / bekleme süresindeyse çalmaz. opts.pitch: kombo için ton çarpanı. */
  sfx(name, opts) { ensureConfigured(); return prefs.sfx ? SoundEngine.sfx(name, opts) : false; },
  /** Sürüş efektleri veri yolu (Efektler kapalı / reklam / arka plan: null). */
  sfxBus() { ensureConfigured(); return prefs.sfx && !adHeld && !document.hidden ? SoundEngine.bus() : null; },
  /** Motor sesi veri yolu (Motor kapalı / %0 / reklam / arka plan: null). */
  engineBus() { ensureConfigured(); return prefs.engine && !adHeld && !document.hidden ? SoundEngine.engineBus() : null; },
  /** Boss / Fever anında müziğin yoğunluğu. */
  setIntensity(v) { SoundEngine.setIntensity(v); },
  /** Oyun duraklatma: müzik yumuşakça susar / devamda geri gelir. */
  pauseMusic() { ensureConfigured(); SoundEngine.holdMusic('game', 0.25); },
  resumeMusic() { ensureConfigured(); SoundEngine.releaseMusic('game', 0.5); },

  isMusicOn() { return prefs.music; },
  isSfxOn() { return prefs.sfx; },
  isEngineOn() { return prefs.engine; },
  setMusicOn(on) { ensureConfigured(); prefs.music = !!on; savePrefs(); SoundEngine.toggleMusic(prefs.music); notify(); },
  setSfxOn(on) { ensureConfigured(); prefs.sfx = !!on; savePrefs(); SoundEngine.configure({ sfx: prefs.sfx }); notify(); },
  setEngineOn(on) { ensureConfigured(); prefs.engine = !!on; savePrefs(); SoundEngine.setEngineOn(prefs.engine); notify(); },
  toggleMusic() { this.setMusicOn(!prefs.music); },
  toggleSfx() { this.setSfxOn(!prefs.sfx); },
  toggleEngine() { this.setEngineOn(!prefs.engine); },
  /** kind: 'music' | 'engine' | 'sfx' — sessize al / aç. */
  toggleMute(kind) { if (kind === 'music') this.toggleMusic(); else if (kind === 'engine') this.toggleEngine(); else this.toggleSfx(); },
  isOn(kind) { return kind === 'music' ? prefs.music : kind === 'engine' ? prefs.engine : prefs.sfx; },
  /** Seviye 0..1 (kaydırıcı %). */
  getLevel(kind) { return kind === 'music' ? prefs.musicVol : kind === 'engine' ? prefs.engineVol : prefs.sfxVol; },
  setLevel(kind, v) {
    ensureConfigured();
    const x = Math.max(0, Math.min(1, Number(v) || 0));
    if (kind === 'music') { prefs.musicVol = x; SoundEngine.setMusicVol(x); }
    else if (kind === 'engine') { prefs.engineVol = x; SoundEngine.setEngineVol(x); }
    else { prefs.sfxVol = x; SoundEngine.setSfxVol(x); }
    savePrefs(); notify();
  },
  getGameMusic() { return prefs.gameMusic; },
  /** Oyun İçi Müzik: 'off' (Kapalı) | 'low' (Kısık, varsayılan) | 'normal'. */
  setGameMusic(mode) { ensureConfigured(); prefs.gameMusic = GAME_MUSIC_MODES.includes(mode) ? mode : 'low'; savePrefs(); SoundEngine.setGameMusic(prefs.gameMusic); notify(); },
  getPrefs() { return { ...prefs }; },
  /** Kayıt yüklendikten sonra: kayıttaki (state.audio) ayar daha yeniyse onu uygula, değilse kayda yaz. */
  syncFromState() {
    stateReady = true;
    const saved = state.audio ? sanitizeAudioPrefs(state.audio) : null;
    if (saved && saved.at > prefs.at) {
      Object.assign(prefs, saved);
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* yut */ }
      configured = true; apply();
      if (SoundEngine.getState().musicEnabled !== prefs.music && SoundEngine.getState().initialized) SoundEngine.toggleMusic(prefs.music);
    } else {
      state.audio = { ...prefs };
    }
    notify();
  },
  onChange(fn) { uiHooks.add(fn); return () => uiHooks.delete(fn); },

  /** Arka plan / kilit: tüm sesler yumuşakça susar. */
  pauseAll() { SoundEngine.suspendAll(); },
  /** Reklam: hızla sustur (true) / tercihleri aynen koruyarak geri aç (false). Reklam açıkken yaşam döngüsü sesi açamaz. */
  adHold(on) {
    adHeld = !!on;
    if (adHeld) SoundEngine.suspendAll();
    else if (!document.hidden) SoundEngine.resumeAll();
  },
  isAdHeld() { return adHeld; },
  /** Ön plana dönüş: kaldığı yerden devam. */
  resumeAll() { if (!document.hidden && !adHeld) SoundEngine.resumeAll(); },
  refreshUI() { ensureConfigured(); SoundEngine.updateAudioUI(); notify(); },
  debugState() { ensureConfigured(); return { ...SoundEngine.getState(), prefs: { ...prefs }, adHeld }; },
  meter(ms) { return SoundEngine.meter(ms); }
};

// İlk kullanıcı etkileşiminde ses bağlamını aç (tercihler uygulanmış olarak)
['pointerdown', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, () => AudioManager.unlock(), { once: true });
});

// ---- Uygulama yaşam döngüsü ----
// Tarayıcı/WebView: sekme gizlenince veya sayfa kapanırken
document.addEventListener('visibilitychange', () => {
  if (document.hidden) AudioManager.pauseAll();
  else AudioManager.resumeAll();
});
window.addEventListener('pagehide', () => AudioManager.pauseAll());
window.addEventListener('pageshow', () => AudioManager.resumeAll());
// Capacitor (Android): uygulama arka plana alınınca / geri gelince document üzerinde 'pause' / 'resume' olayları
document.addEventListener('pause', () => AudioManager.pauseAll());
document.addEventListener('resume', () => AudioManager.resumeAll());

// ---- Ses Mikseri paneli eylemleri (data-action) ----
export function toggleAudioMixer() {
  AudioManager.unlock();
  AudioManager.sfx('click');
  setAudioMixerOpen(!isAudioMixerOpen());
}
export function toggleMusicPlay() { AudioManager.toggleMusic(); }
export function toggleSfxPlay() { AudioManager.toggleSfx(); AudioManager.sfx('click'); }
export function toggleReverbFx() { SoundEngine.toggleReverb(); AudioManager.sfx('click'); }
export function setMusicVolume(v) { AudioManager.setLevel('music', Number(v) / 100); }
export function setSfxVolume(v) { AudioManager.setLevel('sfx', Number(v) / 100); }
export function setEngineVolume(v) { AudioManager.setLevel('engine', Number(v) / 100); }
export function selectJukeboxTrack(mode) {
  AudioManager.unlock();
  SoundEngine.setJukebox(mode);
  if (!AudioManager.isMusicOn()) AudioManager.setMusicOn(true); // parça seçmek müziği açar (tercih kaydedilir)
  AudioManager.sfx('click');
}
