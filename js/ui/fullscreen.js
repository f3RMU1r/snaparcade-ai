/* SnapArcade AI — ui/fullscreen.js (v1.7.0)
 * 5 oyunun tamamı için tam ekran oynama:
 *  - Oyun başlarken body.game-fs: üst menü ve alt gezinme gizlenir, oyun alanı 100vw x 100dvh (viewport-fit=cover).
 *    Çentik / gezinme çubuğu payı (env(safe-area-inset-*)) yalnızca yüzen HUD'a ve tuvaldeki pedallara uygulanır
 *    (engine.uiInsets).
 *  - Destekleyen tarayıcı/WebView'de başlatma dokunuşu içinde requestFullscreen(); hata sessizce yutulur.
 *  - Capacitor'da yalnızca zaten kurulu StatusBar eklentisi varsa gizlenir (yeni paket eklenmez).
 *  - Tur bitince düzen geri gelir; menüye dönünce belge tam ekranı da kapanır.
 */
import { onGameStart, onGameStop, resizeGameCanvas } from '../core/engine.js';
import { state } from '../core/state.js';

let reqFs = false, leaveTimer = null, inited = false;
const body = () => document.body;
function statusBar(hide) {
  const sb = window.Capacitor?.Plugins?.StatusBar;
  if (!sb) return;
  try { const p = hide ? sb.hide?.() : sb.show?.(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* eklenti yok/desteklenmiyor */ }
}
export const isGameFs = () => body().classList.contains('game-fs');
/** Oyun başlatma dokunuşu içinde (eşzamanlı) çağrılır. */
export function enterGameFs() {
  clearTimeout(leaveTimer); leaveTimer = null;
  body().classList.add('game-fs');
  const el = document.documentElement;
  if (!document.fullscreenElement && typeof el.requestFullscreen === 'function' && document.fullscreenEnabled !== false) {
    try {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      reqFs = true;
      if (p && p.catch) p.catch(() => { reqFs = false; });
    } catch (e) { reqFs = false; }
  }
  statusBar(true);
}
/** Normal düzene dön. exitDoc: belge tam ekranından da çık (menüye dönüşte). */
export function leaveGameFs({ exitDoc = false } = {}) {
  clearTimeout(leaveTimer); leaveTimer = null;
  const was = isGameFs();
  body().classList.remove('game-fs');
  if (exitDoc) {
    if (document.fullscreenElement && reqFs && typeof document.exitFullscreen === 'function') {
      try { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* yut */ }
    }
    reqFs = false;
    statusBar(false);
  }
  if (was && state.currentTab === 'game') requestAnimationFrame(() => resizeGameCanvas());
}
export function initFullscreen() {
  if (inited) return; inited = true;
  onGameStart(enterGameFs);
  // Yeniden başlatmada (stop -> start aynı görevde) düzen titremesin: bırakma bir sonraki göreve ertelenir
  onGameStop(() => { clearTimeout(leaveTimer); leaveTimer = setTimeout(() => leaveGameFs({ exitDoc: state.currentTab !== 'game' }), 0); });
}
