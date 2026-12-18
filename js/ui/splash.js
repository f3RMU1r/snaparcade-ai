/* SnapArcade AI — ui/splash.js (v2.4.0)
 * ~2 sn açılış (index.html'deki #splash; v2.4.1: yalnız SnapArcade ismi + ışık geçişi + ince ilerleme çizgisi;
 * animasyon tamamen CSS: transform / opacity). Bu modül yalnızca
 * zamanlamayı yönetir: 1.7 sn'de menü tıklanabilir (pointer-events kapalı), 2.0 sn'de katman gizlenir ve DOM'dan
 * çıkarılır, tüm zamanlayıcılar temizlenir. Dokun / tıkla / tuş -> anında atla. Yalnız soğuk açılışta: sayfa
 * yüklenişinde bir kez (oyundan menüye dönüş ya da arka plandan öne gelme sayfayı yeniden yüklemez; aynı oturumda
 * yeniden yükleme de index.html'deki sessionStorage bayrağıyla atlanır). Ses çalmaz.
 */
export const SPLASH_MS = 2000, SPLASH_CLICK_MS = 1700, SPLASH_RM_MS = 1200;
const st = { shown: false, done: false, skipped: false, t0: 0, end: 0, timers: [], waiters: [] };
let el = null;
function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
function clearTimers() { for (const id of st.timers) clearTimeout(id); st.timers.length = 0; }
function onKey() { skipSplash(); }
function finish() {
  if (st.done) return;
  st.done = true; st.end = performance.now(); clearTimers();
  if (el) {
    el.removeEventListener('pointerdown', skipSplash);
    el.remove(); el = null;
  }
  window.removeEventListener('keydown', onKey);
  const w = st.waiters.splice(0); for (const fn of w) { try { fn(); } catch (e) { /* yut */ } }
}
/** Katman görünüyorsa anında kapat (dokunma / tuş). Menü hemen tıklanabilir. */
export function skipSplash() {
  if (st.done || !el) return;
  st.skipped = true; clearTimers();
  el.classList.add('sp-skip');
  st.timers.push(setTimeout(finish, 200));
}
/** Fragman bitince (ya da hiç gösterilmediyse hemen) çalışır. */
export function afterSplash(fn) { if (st.done) fn(); else st.waiters.push(fn); }
export function splashState() { return { shown: st.shown, done: st.done, skipped: st.skipped, timers: st.timers.length, inDom: !!document.getElementById('splash'), endMs: Math.round(st.end) }; }
export function initSplash() {
  el = document.getElementById('splash');
  if (!el || document.documentElement.classList.contains('no-splash')) { if (el) el.remove(); el = null; finish(); return; }
  st.shown = true;
  // CSS animasyonu ilk boyamada başladı: geçen süreyi animasyonun kendisinden oku (yoksa yükleme anından)
  const total = reduced() ? SPLASH_RM_MS : SPLASH_MS, click = reduced() ? SPLASH_RM_MS - 300 : SPLASH_CLICK_MS;
  let ct = 0;
  try { const a = el.getAnimations ? el.getAnimations()[0] : null; ct = a && a.currentTime != null ? Number(a.currentTime) : performance.now(); } catch (e) { ct = performance.now(); }
  ct = Math.max(0, Math.min(total, ct));
  el.addEventListener('pointerdown', skipSplash);
  window.addEventListener('keydown', onKey);
  st.timers.push(setTimeout(() => { if (el) el.classList.add('sp-click'); }, Math.max(0, click - ct)));
  st.timers.push(setTimeout(finish, Math.max(0, total - ct) + 40));
}
