/* SnapArcade AI — config/audio-prefs.js (v2.0.0)
 * Ses tercihleri: varsayılanlar + doğrulama (kayıt şeması state.audio ve localStorage ortak kullanır; içe aktarımı yok).
 * Varsayılan seviyeler kulak yormayacak şekilde: Müzik %15, Motor %35, Efekt %55; oyun içi müzik "Kısık" (%45 kısılır).
 */
export const AUDIO_DEFAULTS = Object.freeze({ music: true, sfx: true, engine: true, musicVol: 0.15, engineVol: 0.35, sfxVol: 0.55, gameMusic: 'low' });
export const GAME_MUSIC_MODES = ['off', 'low', 'normal'];
/** v1.9.0 öncesi sabit seviyeler (rapor/test): müzik kanalı 0.72 x 0.68, efekt 0.85 x 0.85, oyun içi müzik x0.32. */
export const LEGACY_AUDIO = Object.freeze({ musicGain: 0.49, sfxGain: 0.72, gameContext: 0.32, duck: 0.5 });
/** Bozuk / eksik alanları güvenli varsayılana çeker (eski {music, sfx} kayıtları korunur). */
export function sanitizeAudioPrefs(p) {
  const o = (p && typeof p === 'object') ? p : {};
  const vol = (v, d) => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : d);
  return {
    music: o.music !== false, sfx: o.sfx !== false, engine: o.engine !== false,
    musicVol: vol(o.musicVol, AUDIO_DEFAULTS.musicVol), engineVol: vol(o.engineVol, AUDIO_DEFAULTS.engineVol), sfxVol: vol(o.sfxVol, AUDIO_DEFAULTS.sfxVol),
    gameMusic: GAME_MUSIC_MODES.includes(o.gameMusic) ? o.gameMusic : AUDIO_DEFAULTS.gameMusic,
    at: Number.isFinite(Number(o.at)) ? Math.max(0, Number(o.at)) : 0
  };
}
