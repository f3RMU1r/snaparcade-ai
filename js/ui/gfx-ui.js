/* SnapArcade AI — ui/gfx-ui.js (v2.1.0)
 * Ayarlar ekranı: "Grafik Kalitesi: Otomatik / Düşük / Dengeli / Yüksek" + "FPS Göster" anahtarı.
 * Tercih state.gfx'te saklanır (şema 9 korunur; eski kayıtta alan yoksa Otomatik + FPS kapalı).
 * FPS rozeti: tam ekran dahil köşede tek satır, pointer-events:none (dokunmayı engellemez); FPS, kare süresi (ms),
 * tuval tamponu (genişlik x yükseklik) ve DPR — saniyede 2 kez güncellenir (engine.mainLoop sayaçları).
 */
import { GFX_LABELS, GFX_MODES, gfxPrefs, sanitizeGfxPrefs } from '../config/gfx-quality.js';
import { applyGfxQuality } from '../core/engine.js';
import { saveState, state } from '../core/state.js';

const HINT = {
  auto: 'Cihaza göre ayarlanır; Apex Climb yavaşlarsa çözünürlük bir sonraki etapta kendiliğinden düşer (sürüşte donma yok).',
  low: 'En akıcı: düşük çözünürlük, az parçacık, ekstra ışık/dekor yok.',
  balanced: 'Akıcılık ve netlik dengesi.',
  high: 'En zengin görüntü: tüm efektler + detaylı arazi. Telefonda en fazla 1.35x çözünürlük; kasarsa yalnız çözünürlük (sonraki etapta) düşer, efektler kalır.'
};
function html() {
  return `<div class="gfx-ctl">
    <div class="gfx-row"><span>{i:framed-picture} Grafik Kalitesi</span>
      <div class="aud-seg gfx-seg" role="group" aria-label="Grafik kalitesi">
        ${GFX_MODES.map((m) => `<button type="button" data-action="setGfxQuality" data-args='["${m}"]' data-gfx="${m}" aria-pressed="false">${GFX_LABELS[m]}</button>`).join('')}
      </div>
    </div>
    <p class="gfx-hint" id="gfxHint"></p>
    <label class="gfx-row gfx-fps"><span>{i:chart-increasing} FPS Göster</span>
      <input type="checkbox" id="showFpsToggle" data-change="setShowFps" data-pass="event" aria-label="FPS göster">
    </label>
  </div>`;
}
export function syncGfxUI() {
  document.querySelectorAll('.gfx-seg [data-gfx]').forEach((b) => {
    const on = b.dataset.gfx === gfxPrefs.quality;
    b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on));
  });
  const h = document.getElementById('gfxHint'); if (h) h.textContent = HINT[gfxPrefs.quality];
  const t = document.getElementById('showFpsToggle'); if (t) t.checked = gfxPrefs.showFps;
  const badge = document.getElementById('fpsBadge');
  if (badge) badge.classList.toggle('hidden', !gfxPrefs.showFps);
}
function persist() {
  state.gfx = { quality: gfxPrefs.quality, showFps: gfxPrefs.showFps };
  try { saveState(); } catch (e) { /* kayıt hatası oyunu durdurmaz */ }
}
/** Kayıttan (state.gfx) canlı tercihe; eksik / bozuk alan güvenli varsayılana döner. */
export function syncGfxFromState() {
  Object.assign(gfxPrefs, sanitizeGfxPrefs(state.gfx));
}
export function setGfxQuality(mode) {
  if (!GFX_MODES.includes(mode) || mode === gfxPrefs.quality) { syncGfxUI(); return; }
  gfxPrefs.quality = mode;
  persist();
  applyGfxQuality(); // oyun sürüyorsa tuval yeni DPR ile yeniden boyutlanır (yeniden yükleme yok)
  syncGfxUI();
}
export function setShowFps(e) {
  gfxPrefs.showFps = !!(e && e.target ? e.target.checked : e);
  persist();
  syncGfxUI();
}
export function initGfxUI() {
  syncGfxFromState();
  const host = document.getElementById('settingsGfx');
  if (host && !host.firstElementChild) host.innerHTML = html();
  if (!document.getElementById('fpsBadge')) {
    const b = document.createElement('div');
    b.id = 'fpsBadge'; b.className = 'fps-badge hidden'; b.setAttribute('aria-hidden', 'true');
    b.textContent = '-- FPS';
    document.body.appendChild(b);
  }
  syncGfxUI();
}
