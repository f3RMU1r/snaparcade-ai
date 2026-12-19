/* SnapArcade AI — ui/audio-ui.js (v2.0.0)
 * Sade ses kontrolleri: Müzik / Motor / Efektler (SFX) için 0–100 kaydırıcı + hızlı sessize alma düğmesi ve
 * "Oyun İçi Müzik: Kapalı / Kısık / Normal" seçimi. Aynı kontroller Ayarlar ekranında (#settingsAudio) ve oyun içi
 * duraklatma menüsünde (#pauseAudio) çizilir; Ses Mikseri kaydırıcıları da aynı tercihi gösterir. Tek kaynak: AudioManager.
 */
import { AudioManager } from '../core/audio-manager.js';

const KINDS = [
  { kind: 'music', label: 'Müzik', on: '{i:gi-music}', hint: 'Arka plan müziği' },
  { kind: 'engine', label: 'Motor', on: '{i:racing-car}', hint: 'Apex Climb motor sesi' },
  { kind: 'sfx', label: 'Efektler', on: '{i:gi-speaker}', hint: 'Toplama, vuruş, düğme sesleri' }
];
const GM = [['off', 'Kapalı'], ['low', 'Kısık'], ['normal', 'Normal']];

function controlsHTML(compact) {
  const rows = KINDS.map((k) => `
    <div class="aud-row" data-kind="${k.kind}">
      <button type="button" class="aud-mute" data-action="toggleAudioMute" data-args='["${k.kind}"]' aria-pressed="true" aria-label="${k.label}: sessize al / aç" title="${k.hint}">${k.on}</button>
      <div class="aud-main">
        <div class="aud-top"><span>${k.label}</span><b class="aud-val">0%</b></div>
        <input type="range" min="0" max="100" step="1" value="0" class="aud-range" data-kind="${k.kind}"
          data-input="setAudioLevel" data-change="previewAudioLevel" data-pass="event" aria-label="${k.label} seviyesi">
      </div>
    </div>`).join('');
  const gm = `
    <div class="aud-gm">
      <span>{i:video-game} Oyun İçi Müzik</span>
      <div class="aud-seg" role="group" aria-label="Oyun içi müzik">
        ${GM.map(([m, t]) => `<button type="button" data-action="setGameMusicMode" data-args='["${m}"]' data-gm="${m}" aria-pressed="false">${t}</button>`).join('')}
      </div>
    </div>`;
  return `<div class="aud-ctl${compact ? ' aud-compact' : ''}">${rows}${gm}</div>`;
}

const pct = (v) => Math.round(v * 100);
export function syncAudioUI() {
  const P = AudioManager.getPrefs();
  document.querySelectorAll('.aud-row').forEach((row) => {
    const kind = row.dataset.kind, on = AudioManager.isOn(kind), lvl = pct(AudioManager.getLevel(kind));
    const k = KINDS.find((x) => x.kind === kind);
    const btn = row.querySelector('.aud-mute');
    btn.textContent = on ? k.on : '{i:gi-speaker-off}';
    btn.setAttribute('aria-pressed', String(on));
    row.classList.toggle('is-muted', !on);
    const r = row.querySelector('.aud-range');
    if (document.activeElement !== r) r.value = String(lvl);
    row.querySelector('.aud-val').textContent = on ? `${lvl}%` : 'Kapalı';
  });
  document.querySelectorAll('.aud-seg [data-gm]').forEach((b) => {
    const a = b.dataset.gm === P.gameMusic;
    b.classList.toggle('is-on', a); b.setAttribute('aria-pressed', String(a));
  });
  // Ses Mikseri kaydırıcıları
  for (const [id, lab, kind] of [['musicVolSlider', 'musicVolVal', 'music'], ['sfxVolSlider', 'sfxVolVal', 'sfx'], ['engineVolSlider', 'engineVolVal', 'engine']]) {
    const s = document.getElementById(id), l = document.getElementById(lab);
    if (s && document.activeElement !== s) s.value = String(pct(AudioManager.getLevel(kind)));
    if (l) l.textContent = `${pct(AudioManager.getLevel(kind))}%`;
  }
}
export function initAudioUI() {
  for (const [id, compact] of [['settingsAudio', false], ['pauseAudio', true]]) {
    const el = document.getElementById(id);
    if (el && !el.querySelector('.aud-ctl')) el.innerHTML = controlsHTML(compact);
  }
  AudioManager.onChange(syncAudioUI);
  syncAudioUI();
}
// ---- data-action / data-input eylemleri ----
export function toggleAudioMute(kind) {
  AudioManager.unlock();
  AudioManager.toggleMute(kind);
  if (kind === 'sfx' && AudioManager.isSfxOn()) AudioManager.sfx('click');
}
export function setAudioLevel(e) {
  const el = e.target, kind = el.dataset.kind, v = Number(el.value) / 100;
  AudioManager.unlock();
  // kaydırıcıyı oynatmak kanalı açar (sessizdeyse)
  if (v > 0 && !AudioManager.isOn(kind)) AudioManager.toggleMute(kind);
  AudioManager.setLevel(kind, v);
  const row = el.closest('.aud-row');
  if (row) row.querySelector('.aud-val').textContent = `${Math.round(v * 100)}%`;
}
export function previewAudioLevel(e) {
  if (e.target.dataset.kind === 'sfx') AudioManager.sfx('coin');
}
export function setGameMusicMode(mode) {
  AudioManager.unlock();
  AudioManager.setGameMusic(mode);
  AudioManager.sfx('click');
}
