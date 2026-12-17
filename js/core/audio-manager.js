/* SnapArcade AI — core/audio-manager.js
 * Merkezi AudioManager: ana menü ve tüm oyunlar sesi YALNIZCA buradan çalar.
 *  - Tek arka plan müziği: playMusic() önceki parçayı kesin durdurur, yenisini baştan başlatır
 *  - Müzik ve Efekt (SFX) için iki ayrı aç/kapa tercihi (localStorage: snaparcade_audio_prefs)
 *  - Uygulama arka plana atılınca / ekran kilitlenince tüm ses durur, dönünce kaldığı yerden devam eder
 * Ses üretimi core/audio.js içindeki prosedürel SoundEngine'dedir.
 */
import { SoundEngine, isAudioMixerOpen, setAudioMixerOpen } from './audio.js';

const PREFS_KEY = 'snaparcade_audio_prefs';

let adHeld = false;
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
    return { music: p.music !== false, sfx: p.sfx !== false };
  } catch (e) {
    return { music: true, sfx: true };
  }
}
function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* kota / gizli mod: tercih oturumda kalır */ }
}

const prefs = loadPrefs();
// Tercihler ses motoruna ilk kullanımda uygulanır (modül yükleme sırasından bağımsız; döngüsel import güvenli)
let configured = false;
function ensureConfigured() {
  if (configured) return;
  configured = true;
  SoundEngine.configure({ music: prefs.music, sfx: prefs.sfx });
}

export const AudioManager = {
  /** İlk kullanıcı dokunuşunda ses bağlamını açar (tarayıcı otomatik oynatma kuralı). */
  unlock() { ensureConfigured(); SoundEngine.init(); },
  /** Arka plan müziğini değiştir: 'lobby' | 'platformer' | 'arena' | 'sky' | 'smash'. Aynı anda tek müzik çalar. */
  playMusic(track) { ensureConfigured(); SoundEngine.setTrack(track); },
  /** Mini oyuna giriş: menü müziği 0 gecikmeyle kesilir, oyun müziği kısık seviyede baştan başlar. */
  enterGame(mode) { ensureConfigured(); SoundEngine.enterContext('game', mode); },
  /** Menüye dönüş: oyun müziği kesilir, menü müziği normal seviyede başlar. */
  enterMenu() { ensureConfigured(); SoundEngine.enterContext('menu', 'lobby'); },
  /** Kısa ses efekti; Efektler kapalıysa hiçbir şey çalmaz. opts.pitch: kombo için ton çarpanı. */
  sfx(name, opts) { ensureConfigured(); if (prefs.sfx) SoundEngine.sfx(name, opts); },
  /** v1.8.0: prosedürel sürekli sesler için efekt veri yolu (Efektler kapalı / reklam / arka plan: null). */
  sfxBus() { ensureConfigured(); return prefs.sfx && !adHeld && !document.hidden ? SoundEngine.bus() : null; },
  /** Boss / Fever anında müziğin yoğunluğu. */
  setIntensity(v) { SoundEngine.setIntensity(v); },

  isMusicOn() { return prefs.music; },
  isSfxOn() { return prefs.sfx; },
  setMusicOn(on) {
    ensureConfigured();
    prefs.music = !!on;
    savePrefs();
    SoundEngine.toggleMusic(prefs.music);
  },
  setSfxOn(on) {
    ensureConfigured();
    prefs.sfx = !!on;
    savePrefs();
    SoundEngine.configure({ sfx: prefs.sfx });
  },
  toggleMusic() { this.setMusicOn(!prefs.music); },
  toggleSfx() { this.setSfxOn(!prefs.sfx); },

  /** Arka plan / kilit: tüm sesleri dondur. */
  pauseAll() { SoundEngine.suspendAll(); },
  /** Reklam: anında sustur (true) / tercihleri aynen koruyarak geri aç (false). Reklam açıkken yaşam döngüsü sesi açamaz. */
  adHold(on) {
    adHeld = !!on;
    if (adHeld) SoundEngine.suspendAll();
    else if (!document.hidden) SoundEngine.resumeAll();
  },
  isAdHeld() { return adHeld; },
  /** Ön plana dönüş: kaldığı yerden devam. */
  resumeAll() { if (!document.hidden && !adHeld) SoundEngine.resumeAll(); },
  refreshUI() { ensureConfigured(); SoundEngine.updateAudioUI(); },
  debugState() { ensureConfigured(); return { ...SoundEngine.getState(), prefs: { ...prefs }, adHeld }; }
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
export function setMusicVolume(v) {
  document.getElementById('musicVolVal').textContent = `${v}%`;
  SoundEngine.setMusicVol(v / 100);
}
export function setSfxVolume(v) {
  document.getElementById('sfxVolVal').textContent = `${v}%`;
  SoundEngine.setSfxVol(v / 100);
}
export function selectJukeboxTrack(mode) {
  AudioManager.unlock();
  SoundEngine.setJukebox(mode);
  if (!AudioManager.isMusicOn()) AudioManager.setMusicOn(true); // parça seçmek müziği açar (tercih kaydedilir)
  AudioManager.sfx('click');
}
