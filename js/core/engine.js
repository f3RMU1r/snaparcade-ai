/* SnapArcade AI — core/engine.js
 * Oyun motoru: ParticlePool, klavye + çoklu dokunma girdisi, gameCanvas HiDPI (dpr <= 2.5) ve letterbox ölçekleme,
 * sabit adımlı ana döngü (mainLoop), launchGame / exitActiveGame ve Gfx çizim yardımcıları.
 */
import { MAX_LEVEL, clampLevel, getBlueprint, isBossLevel } from '../config/worlds.js';
import { isAudioMixerOpen } from './audio.js';
import { AudioManager } from './audio-manager.js';
import { Juice, tint } from './juice.js';
import { AUTO_DPR_STEPS, GFX_PROFILES, HIGH_DPR_STEPS, HIGH_HOLD_S, HIGH_MOBILE, HIGH_SLOW_MS, MOBILE_AUTO_STEPS, MOBILE_BALANCED, MOBILE_BUDGET, MOBILE_HIGH_STEPS, PIXEL_BUDGET_HIGH_GAMES, SLOW_FRAME_MS, SLOW_HOLD_S, budgetDpr, budgetDprFine, gfxPrefs } from '../config/gfx-quality.js';
import { Run } from './run.js';
import { newRound } from './ads.js';
import { hideLoadoutBadge, showLoadoutBadge, startLoadout } from './loadout.js';
import { ensureStarterSprites, getActiveMap, state } from './state.js';
import { getCardImage, whenImageReady } from './storage.js';
import { GAMES, isLevelRun } from '../games/registry.js';
import { hideChapterCard, renderPauseGamePicker, showChapterCard, switchTab } from '../ui/ui.js';
import { hasIcons, iconImg, iconSegments, iconsReady, preloadIcons, setIconStampScale } from '../ui/icons.js';
import { getLang, translateStr } from './i18n.js';

/* =========================================================================
   3. O(1) PRE-ALLOCATED 140-PARTICLE POOL (ZERO GC SPIKES)
   ========================================================================= */
export const ParticlePool = (() => {
  const MAX = 140;
  const pool = Array.from({ length: MAX }, () => ({
    active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 4, col: '#00f5d4', grav: 0
  }));
  let cursor = 0;
  function spawn(x, y, vx, vy, col, size = 4, life = 0.45, grav = 0) {
    const p = pool[cursor];
    cursor = (cursor + 1) % MAX;
    p.active = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.col = col; p.size = size; p.life = life; p.maxLife = life; p.grav = grav;
  }
  function burst(x, y, col, count = 12, speed = 220, grav = 280) {
    col = tint(col); // tema paleti
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      spawn(x, y, Math.cos(a) * sp, Math.sin(a) * sp, col, 3 + Math.random() * 4, 0.3 + Math.random() * 0.35, grav);
    }
  }
  function update(dt) {
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }
  function draw(g) {
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (!p.active) continue;
      g.globalAlpha = Math.max(0, p.life / p.maxLife);
      g.fillStyle = p.col;
      g.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    g.globalAlpha = 1;
  }
  function clear() { for (let i = 0; i < MAX; i++) pool[i].active = false; }
  return { spawn, burst, update, draw, clear };
})();
/* =========================================================================
   9. FIXED-TIMESTEP 60/120FPS GAME ENGINE & INPUT MANAGER
   ========================================================================= */
export const keys = {};
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && state.currentTab === 'game') {
    e.preventDefault();
  }
  // ESC veya P: duraklat / devam (Ses Mikseri açıksa ESC onu kapatır)
  if ((e.code === 'Escape' || e.code === 'KeyP') && state.currentTab === 'game' && currentGame && !isAudioMixerOpen() && !e.repeat) {
    e.preventDefault();
    if (paused) resumeGame(); else pauseGame();
    return;
  }
  if (paused) return;
  keys[e.code] = true;
  if (state.currentTab === 'game' && currentGame?.onKeyDown) currentGame.onKeyDown(e.code, e.repeat);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
/* ---- Doğrudan ekran (tuval) dokunma kontrolleri ----
   Alt buton şeritleri yok: her parmak pointerId ile ayrı takip edilir, böylece sol el yürürken
   sağ el zıplayabilir. Konumlar oyun dünyası koordinatındadır (letterbox'tan bağımsız). */
export const activePointers = new Map(); // pointerId -> { sx, sy, x, y, t0, role, ... }
let nativeTouchBlocked = false;
function blockNativeTouch(cv) {
  if (nativeTouchBlocked) return;
  nativeTouchBlocked = true;
  // { passive: false } + preventDefault: 300 ms tıklama gecikmesi, çift dokunma yakınlaştırma ve uzun basma menüsü yok.
  // Pointer olayları etkilenmez (oyun girdisi pointerdown/up ile anında gelir). Uygulama ömründe bir kez kurulur.
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  cv.addEventListener('touchstart', stop, { passive: false });
  cv.addEventListener('touchmove', stop, { passive: false });
  cv.addEventListener('touchend', stop, { passive: false });
  cv.addEventListener('contextmenu', stop);
}
export function bindCanvasTouch(h) {
  const cv = document.getElementById('gameCanvas');
  blockNativeTouch(cv);
  cv.onpointerdown = (e) => {
    if (state.currentTab !== 'game' || !currentGame) return;
    e.preventDefault();
    const p = canvasToWorld(e);
    const ptr = { id: e.pointerId, sx: p.x, sy: p.y, x: p.x, y: p.y, t0: performance.now(), role: null };
    activePointers.set(e.pointerId, ptr);
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (h.down) h.down(ptr, e);
  };
  cv.onpointermove = (e) => {
    const ptr = activePointers.get(e.pointerId);
    if (!ptr) return;
    const p = canvasToWorld(e);
    ptr.x = p.x; ptr.y = p.y;
    if (h.move) h.move(ptr, e);
  };
  const end = (e) => {
    const ptr = activePointers.get(e.pointerId);
    if (!ptr) return;
    activePointers.delete(e.pointerId);
    if (h.up) h.up(ptr, e);
  };
  cv.onpointerup = end;
  cv.onpointercancel = end;
}
// Yüzen joystick: parmak başlangıç noktasından fazla uzaklaşırsa merkez onu takip eder (yön değişimi anında)
/* Ekrana oranlı hassasiyet: mesafeler sabit piksel değil, ekran genişliğinin (window.innerWidth) oranıdır.
   360 px referans telefonda değerler eskisiyle aynıdır; büyük ekranda orantılı büyür (en fazla 1.6x), küçükte
   küçülür (en az 0.85x). Dönen değer oyun dünyası birimindedir (letterbox ölçeği dahil). */
export const REF_WIDTH = 360;
export const DEADZONE_PX = 4.5; // mikro kaymalar yok sayılır (ekran pikseli)
export function screenScale() { return Math.max(0.85, Math.min(1.6, (window.innerWidth || REF_WIDTH) / REF_WIDTH)); }
export function touchDist(refPx) { return (refPx * screenScale()) / (gameView.s || 1); }
export const STICK_R = 56; // referans (360 px) joystick yarıçapı
export function stickRadius() { return touchDist(STICK_R); }
export function stickVector(ptr) {
  const R = stickRadius();
  let dx = ptr.x - ptr.sx, dy = ptr.y - ptr.sy;
  const d = Math.hypot(dx, dy);
  if (d > R) { ptr.sx = ptr.x - (dx / d) * R; ptr.sy = ptr.y - (dy / d) * R; dx = ptr.x - ptr.sx; dy = ptr.y - ptr.sy; }
  const dd = Math.hypot(dx, dy);
  const dz = DEADZONE_PX / (gameView.s || 1);
  if (dd < dz) return { x: 0, y: 0, m: 0 };
  // Ölü bölge sonrası yeniden ölçek: eşiği geçer geçmez 0'dan yumuşak başlar (ani sıçrama yok)
  const m = Math.min(1, (dd - dz) / (R - dz));
  return { x: (dx / dd) * m, y: (dy / dd) * m, m };
}
// Parmak altındaki çok hafif joystick halkası (dünya koordinatında, oyunun üstüne çizilir)
export function drawTouchRings(g) {
  for (const p of activePointers.values()) {
    if (p.role !== 'move' && p.role !== 'stick') continue;
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.22)';
    const R = stickRadius() * 0.72;
    g.beginPath(); g.arc(p.sx, p.sy, R, 0, Math.PI * 2); g.stroke();
    const dx = p.x - p.sx, dy = p.y - p.sy, d = Math.hypot(dx, dy), k = d > R ? R / d : 1;
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.arc(p.sx + dx * k, p.sy + dy * k, 16, 0, Math.PI * 2); g.fill();
  }
}
// Oyun başında 2.5 sn görünen kontrol ipucu (dokunmatik / klavye cihazına göre; metinler oyun kayıt defterinde)
export let ctrlHintTimer = null;
export function showCtrlHint(mode, delaySec = 0) {
  const el = document.getElementById('ctrlHint');
  if (!el) return;
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  el.textContent = (GAMES[mode]?.hints || ['', ''])[touch ? 0 : 1];
  el.classList.remove('opacity-0');
  if (ctrlHintTimer) clearTimeout(ctrlHintTimer);
  ctrlHintTimer = setTimeout(() => el.classList.add('opacity-0'), (delaySec + 2.5) * 1000);
}
export function hideCtrlHint() {
  if (ctrlHintTimer) clearTimeout(ctrlHintTimer);
  document.getElementById('ctrlHint')?.classList.add('opacity-0');
}
export let rafId = null;
export let currentGame = null;
export let lastTime = 0;
export let accumulator = 0;
export const FIXED_STEP = 1 / 60;     // en büyük fizik alt adımı
export const MAX_FRAME_DT = 0.05;      // deltaTime üst sınırı (20 FPS adımı)
let gameCanvasEl = null, gameCtx = null; // her kare DOM sorgusu / getContext çağrısı yok
export let simSteps = 0;
export let fpsFrames = 0, fpsTimer = 0, lastFrameMs = 16.6;
let badgeFrames = 0, badgeTime = 0, badgeLast = 0;
export let fpsBadgeText = '', badgeUpdates = 0; // v2.1.0 FPS rozeti (test)
// Basılı kalmış tuşları ve dokunmatik butonların 'active' görünümünü sıfırla
export function resetInputs() {
  Object.keys(keys).forEach((k) => { keys[k] = false; });
  activePointers.clear();
}
export function clearCanvasListeners() {
  const cv = document.getElementById('gameCanvas');
  if (!cv) return;
  cv.onpointerdown = cv.onpointermove = cv.onpointerup = cv.onpointercancel = cv.onpointerleave = null;
}
/* v1.6.1: oyun başlangıç/bitiş kancaları (ör. "{i:clapper-board} Süper Başlangıç" teklifi) — modül döngüsü olmadan */
const launchSubs = new Set(), stopSubs = new Set(), startSubs = new Set();
/** v1.7.0: launchGame'in EN BAŞINDA (eşzamanlı, kullanıcı dokunuşu içinde) — tam ekran isteği için. */
export function onGameStart(fn) { startSubs.add(fn); return () => startSubs.delete(fn); }
export function onGameLaunch(fn) { launchSubs.add(fn); return () => launchSubs.delete(fn); }
export function onGameStop(fn) { stopSubs.add(fn); return () => stopSubs.delete(fn); }
export function stopGameLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  stopSubs.forEach((fn) => { try { fn(currentGame); } catch (e) { console.warn('stop hook', e); } });
  // Eski oyunun kendi temizliği (varsa) + duraklatma menüsü kapanır
  try { currentGame?.destroy?.(); } catch (e) { console.warn('Oyun temizliği:', e); }
  paused = false;
  document.getElementById('pauseOverlay')?.classList.add('hidden');
  if (typeof hideChapterCard === 'function') hideChapterCard();
  hideCtrlHint();
  document.getElementById('upgradeOverlay')?.classList.add('hidden');
  ParticlePool.clear();
  holdContinue = false;
  Juice.reset();
  hideLoadoutBadge();
  resetInputs();
  clearCanvasListeners(); // Sapan/Gökyüzü dinleyicileri erken çıkışta kalmasın
}
// Pencere odağı kaybolunca (bildirim, uygulama değiştirme) tuşlar "basılı" takılı kalmasın
window.addEventListener('blur', () => { resetInputs(); currentGame?.onBlur?.(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetInputs(); currentGame?.onBlur?.();
    // Uygulama arka plana gidince oyun otomatik duraklar; dönünce oyuncu "Devam"a basar
    if (currentGame && state.currentTab === 'game') pauseGame();
  }
});
document.addEventListener('pause', () => { if (currentGame && state.currentTab === 'game') pauseGame(); }); // Capacitor (Android)
export function resizeGameCanvas() {
  const stage = document.getElementById('canvasStage');
  const cv = document.getElementById('gameCanvas');
  if (!stage || !cv) return;
  // HiDPI: mantıksal (CSS) boyut oyun fiziği içindir; piksel tamponu dpr katıdır, böylece Retina'da net çizer.
  // Boyut tuvalin kendi kutusundan alınır (sahnenin kenarlığı hariç); aksi halde görüntü ~%1 yeniden
  // ölçeklenip bulanıklaşır.
  const cssW = Math.max(320, Math.round(cv.clientWidth || stage.clientWidth));
  const cssH = Math.max(320, Math.round(cv.clientHeight || stage.clientHeight));
  const dpr = currentDpr(cssW, cssH);
  canvasCss = { w: cssW, h: cssH, dpr };
  cv.width = Math.round(cssW * dpr);
  cv.height = Math.round(cssH * dpr);
  updateGameView();
  measureInsets(cv);
  if (currentGame?.onResize) currentGame.onResize(canvasCss.w, canvasCss.h);
}
/* Güvenli ekran sınırı: her oyunun dünyası başladığı andaki boyutta sabit kalır (worldW/H).
   Ekran döner veya küçülürse çizim yeni tuvale oranı korunarak ölçeklenir ve ortalanır,
   böylece hiçbir mod (Parkur, Arena, Gökyüzü, Sapan) ekran dışına taşmaz. */
/* Keskin tuval: çizim tamponu min(devicePixelRatio, 2) ile ölçeklenir (3x ekranda 2x: net, GPU dolum yükü
   3x'in %44'ü). Uyarlanabilir kalite: oyun sırasında kareler ~2 sn boyunca ortalama 19 ms'yi aşarsa (cihaz
   2x'te 60 FPS tutamıyorsa) bu oturum için 1.5'e iner; böylece zayıf GPU'larda Faz 1'deki akıcılık korunur.
   v2.1.0 Grafik Kalitesi (config/gfx-quality.js):
   - Düşük / Dengeli / Yüksek: tüm oyunlarda sabit DPR tavanı + piksel bütçesi.
   - Otomatik: diğer 4 oyunda yukarıdaki v2.0.0 davranışı aynen; perfAdaptive oyunda (Apex) mobilde 1.5'ten başlar,
     piksel bütçesi (~1 MP) uygulanır ve ortalama kare > 23 ms 1.5 sn sürerse 1.5 → 1.25 → 1.0 kademeli iner
     (tuval yalnızca yeniden boyutlanır: oyun yeniden yüklenmez, dokunma koordinatları CSS pikselinde kalır). */
export const MAX_DPR = 2;
export const SAFE_DPR = 1.5;
let dprCap = MAX_DPR;
let slowT = 0, frameAvg = 1 / 60;
let autoIdx = -1;          // Otomatik + perfAdaptive: AUTO_DPR_STEPS kademesi (-1 = oyun başında belirlenecek)
let dprDrops = 0;          // bu oturumdaki otomatik düşüş sayısı (teşhis / test)
let highIdx = -1;          // v2.4.0 Yüksek: HIGH_DPR_STEPS kademesi (-1 = belirlenecek; masaüstü 0, mobil 1)
let highDrops = 0;         // Yüksek güvenlik ağı düşüş sayısı
// v2.5.1 donmasız ölçek: autoIdx / highIdx = HEDEF kademe (performans koruması burayı değiştirir); *Live = tuvalde
// UYGULANAN kademe. Live yalnız oyun açılışında (sonraki etap / yeniden başlatma) hedefe eşitlenir: sürüş ortasında
// tuval yeniden boyutlanmaz, sprite / katman önbelleği yeniden üretilmez.
let autoLive = -1, highLive = -1, capPending = 0, midRunResizes = 0, pendingDrops = 0, runFrames = 0;
let perfWarm = 0;          // oyun başı ısınma süresi (sn) — bu sürede otomatik düşürme ölçümü yapılmaz
export const PERF_WARMUP_S = 1;
export function isMobileDevice() {
  try {
    if (window.Capacitor?.isNativePlatform?.()) return true;
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  } catch (e) { /* eski WebView */ }
  return /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '');
}
// v2.5.1: açılış sırasında (oyun nesnesi kurulmadan) tuval doğru DPR'la bir kez boyutlansın diye mod ipucu
let launchMode = '';
const PERF_ADAPTIVE_MODES = new Set(['apex']);
const isAdaptiveGame = () => (currentGame ? !!currentGame.perfAdaptive : PERF_ADAPTIVE_MODES.has(launchMode));
function adaptiveOn() { return gfxPrefs.quality === 'auto' && isAdaptiveGame(); }
function autoStart() { return 0; } // kademe tablosunun başı (mobil 1.15, masaüstü 2)
/** v2.5.1: Apex mobilde ayrı (düşük) kademe tabloları. */
const apexMobile = () => isMobileDevice() && isAdaptiveGame();
const autoSteps = () => (isMobileDevice() ? MOBILE_AUTO_STEPS : AUTO_DPR_STEPS);
const highSteps = () => (apexMobile() ? MOBILE_HIGH_STEPS : HIGH_DPR_STEPS);
/** Etkin grafik profili (oyunlar her kare okuyabilir; tahsis yok). fx 0/1, amb 0..1, smooth: imageSmoothingQuality. */
const LIVE_LVL = { mode: 'auto', fx: 1, amb: 1, smooth: 'high', step: 0, rich: 0 };
export function gfxLevel() {
  const q = gfxPrefs.quality;
  if (q !== 'auto') {
    const P = GFX_PROFILES[q]; LIVE_LVL.mode = q; LIVE_LVL.fx = P.fx; LIVE_LVL.amb = P.amb; LIVE_LVL.step = 0;
    // v2.4.0 Yüksek mobil: katmanlar / sprite'lar tuval çözünürlüğünde 1:1 -> 'high' (bikübik/mipmap) yumuşatma gereksiz yük
    LIVE_LVL.smooth = q === 'high' && isMobileDevice() ? HIGH_MOBILE.smooth : P.smooth;
    LIVE_LVL.rich = q === 'high' ? 1 : 0;
    return LIVE_LVL;
  }
  LIVE_LVL.mode = 'auto';
  if (adaptiveOn()) {
    const i = Math.max(0, autoLive);
    LIVE_LVL.step = i;
    if (isMobileDevice()) {
      // v2.5.1 mobil: çözünürlük düşük ama efektler açık (far huzmesi); ortam parçacığı daraltılmış (%60 / %45)
      LIVE_LVL.fx = 1; LIVE_LVL.amb = i === 0 ? 0.6 : 0.45; LIVE_LVL.smooth = 'low'; LIVE_LVL.rich = 0;
      return LIVE_LVL;
    }
    const v = AUTO_DPR_STEPS[i];
    LIVE_LVL.fx = v <= 1 ? 0 : 1;
    LIVE_LVL.amb = v >= 2 ? 1 : v >= 1.5 ? 0.8 : v > 1 ? 0.6 : 0.25;
    LIVE_LVL.smooth = isMobileDevice() ? 'low' : 'high';
    LIVE_LVL.rich = !isMobileDevice() && v >= 2 ? 1 : 0; // masaüstü Otomatik 2x: zengin arazi (eski: desenli)
    return LIVE_LVL;
  }
  LIVE_LVL.fx = 1; LIVE_LVL.amb = 1; LIVE_LVL.smooth = 'high'; LIVE_LVL.step = 0; LIVE_LVL.rich = 0;
  return LIVE_LVL;
}
export function currentDpr(cssW = canvasCss.w, cssH = canvasCss.h) {
  const dev = window.devicePixelRatio || 1;
  const q = gfxPrefs.quality;
  if (q === 'high') {
    if (highIdx < 0) highIdx = apexMobile() ? 0 : isMobileDevice() ? 1 : 0;
    if (highLive < 0) highLive = highIdx;
    const st = highSteps(), d = Math.min(dev, st[Math.min(highLive, st.length - 1)]);
    if (apexMobile()) return budgetDprFine(d, cssW, cssH, HIGH_MOBILE.budget);
    return isMobileDevice() ? budgetDpr(d, cssW, cssH, PIXEL_BUDGET_HIGH_GAMES) : d; // diğer oyunlar: v2.4.0 Yüksek (1.75x)
  }
  if (q === 'balanced' && apexMobile()) return budgetDprFine(Math.min(dev, MOBILE_BALANCED.dpr), cssW, cssH, MOBILE_BALANCED.budget);
  if (q !== 'auto') { const P = GFX_PROFILES[q]; return budgetDpr(Math.min(dev, P.dpr), cssW, cssH, P.budget); }
  if (adaptiveOn()) {
    if (autoIdx < 0) autoIdx = autoStart();
    if (autoLive < 0) autoLive = autoIdx;
    const st = autoSteps(), d = Math.min(dev, st[Math.min(autoLive, st.length - 1)]);
    return isMobileDevice() ? budgetDprFine(d, cssW, cssH, MOBILE_BUDGET) : d;
  }
  return Math.min(dev, dprCap);
}
export function dprInfo() {
  return { cap: dprCap, max: MAX_DPR, safe: SAFE_DPR, frameAvgMs: +(frameAvg * 1000).toFixed(2), slowT: +slowT.toFixed(2),
    quality: gfxPrefs.quality, adaptive: adaptiveOn(), autoStep: autoIdx, autoLive, autoDpr: autoIdx >= 0 ? autoSteps()[autoIdx] : null, drops: dprDrops,
    highStep: highIdx, highLive, highDpr: highIdx >= 0 ? highSteps()[Math.min(highIdx, highSteps().length - 1)] : null, highDrops,
    pendingDrops, midRunResizes,
    px: (gameCanvasEl ? gameCanvasEl.width * gameCanvasEl.height : 0), dpr: canvasCss.dpr };
}
export function __setDprCap(v) { dprCap = v; } // test kancası
export function __setAutoStep(i) { autoIdx = autoLive = i; slowT = 0; resizeGameCanvas(); } // test kancası (hemen uygular)
export function __setHighStep(i) { highIdx = highLive = i; slowT = 0; resizeGameCanvas(); } // test kancası (hemen uygular)
/** Grafik kalitesi değişti (Ayarlar): ölçüm sıfırlanır, tuval yeni DPR ile yeniden boyutlanır (oyun sürer). */
export function applyGfxQuality() {
  autoIdx = -1; highIdx = -1; autoLive = -1; highLive = -1; slowT = 0; frameAvg = 1 / 60;
  if (currentGame) resizeGameCanvas(); // kullanıcı Ayarlar'dan değiştirdi (duraklatma menüsü): bilinçli tek seferlik
}
/** Tek kare çizimi (ana döngü + v2.5.1 Apex ön-ısınma: ilk kareden önce bir kez -> sprite / katman / gösterge / ikon damgası). */
function renderFrame(cv) {
  const dpr = canvasCss.dpr;
  // v2.1.0: opak tuval (alpha:false) — Android WebView sayfa birleştirmesinde (compositing) saydamlık karışımı yok.
  // Tüm oyunlar her karede arka planı tam boyar; letterbox payı aşağıda koyu zeminle doldurulur.
  const g = gameCtx || (gameCtx = cv.getContext('2d', { alpha: false }));
  const ww = currentGame.worldW || canvasCss.w, wh = currentGame.worldH || canvasCss.h;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (gameView.ox > 0.5 || gameView.oy > 0.5) { g.fillStyle = '#070914'; g.fillRect(0, 0, cv.width, cv.height); }
  // dpr (Retina) x letterbox ölçeği; fizik ve koordinatlar mantıksal pikselde kalır
  g.setTransform(dpr * gameView.s, 0, 0, dpr * gameView.s, dpr * gameView.ox, dpr * gameView.oy);
  const lvl = gfxLevel();
  if (!g.imageSmoothingEnabled) g.imageSmoothingEnabled = true;
  if (g.imageSmoothingQuality !== lvl.smooth) g.imageSmoothingQuality = lvl.smooth; // mobil: 'low' (bilinear; mipmap/bikübik yok)
  g.save();
  // Kırpma yalnız letterbox varken gerekir (dünya tuvali tam dolduruyorsa tuval kenarı zaten sınırdır)
  if (gameView.ox > 0.5 || gameView.oy > 0.5) { g.beginPath(); g.rect(0, 0, ww, wh); g.clip(); }
  const sx = Juice.shakeX, sy = Juice.shakeY;
  if (sx || sy) g.translate(sx, sy); // mikro sarsıntı (azaltılmış hareket tercihinde 0)
  currentGame.draw(g, ww, wh);
  if (!currentGame.ownParticles) ParticlePool.draw(g);
  Juice.draw(g);
  if (sx || sy) g.translate(-sx, -sy);
  Run.drawHud(g, ww);
  if (activePointers.size) drawTouchRings(g);
  g.restore();
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function trackFrame(dt) {
  frameAvg += (dt - frameAvg) * 0.05; // ~20 karelik üstel ortalama
  if (adaptiveOn()) {
    // Otomatik (Apex): art arda yavaş kareler -> bir kademe düşür; tek yavaş kare (GC, bildirim) tetiklemez.
    // Isınma: açılış kartı ve ilk ~1 sn (sprite/katman üretimi, JIT) sayılmaz.
    if (autoIdx < 0) return;
    if (perfWarm > 0 || (currentGame && currentGame.introT > 0)) { perfWarm -= dt; slowT = 0; frameAvg = 1 / 60; return; }
    const AS = autoSteps();
    if (autoIdx < AS.length - 1 && autoIdx === autoLive && Math.min(window.devicePixelRatio || 1, AS[autoIdx]) > 1) {
      slowT = frameAvg * 1000 > SLOW_FRAME_MS ? slowT + dt : Math.max(0, slowT - dt * 0.5);
      if (slowT > SLOW_HOLD_S) {
        // v2.5.1: sürüşte boyutlama YOK -> hedef kademe kaydedilir, sonraki etap / yeniden başlatmada uygulanır
        autoIdx++; slowT = 0; dprDrops++; pendingDrops++; frameAvg = 1 / 60;
        console.info(`[SnapArcade] Otomatik kalite: sonraki etapta DPR ${AS[autoIdx]} (ortalama kare > ${SLOW_FRAME_MS} ms)`);
      }
    }
    return;
  }
  if (gfxPrefs.quality === 'high') {
    // v2.4.0 Yüksek güvenlik ağı: art arda yavaş kare -> yalnız çözünürlük bir kademe iner (efekt / dekor aynı kalır)
    if (highIdx < 0) return;
    if (perfWarm > 0 || (currentGame && currentGame.introT > 0)) { perfWarm -= dt; slowT = 0; frameAvg = 1 / 60; return; }
    const HS = highSteps();
    if (highIdx < HS.length - 1 && highIdx === highLive && Math.min(window.devicePixelRatio || 1, HS[highIdx]) > HS[HS.length - 1]) {
      slowT = frameAvg * 1000 > HIGH_SLOW_MS ? slowT + dt : Math.max(0, slowT - dt * 0.5);
      if (slowT > HIGH_HOLD_S) {
        highIdx++; slowT = 0; highDrops++; pendingDrops++; frameAvg = 1 / 60;
        console.info(`[SnapArcade] Yüksek kalite güvenlik ağı: sonraki etapta DPR ${HS[highIdx]} (ortalama kare > ${HIGH_SLOW_MS} ms)`);
      }
    }
    return;
  }
  if (gfxPrefs.quality !== 'auto') return; // kullanıcı sabit kalite seçti
  if (dprCap > SAFE_DPR && (window.devicePixelRatio || 1) > SAFE_DPR) {
    slowT = frameAvg > 0.019 ? slowT + dt : Math.max(0, slowT - dt);
    if (slowT > 2 && !capPending) { capPending = SAFE_DPR; slowT = 0; pendingDrops++; console.info('[SnapArcade] DPR 1.5 sonraki oyunda: cihaz 2x tamponda 60 FPS tutamadı'); }
  }
}
export let canvasCss = { w: 320, h: 320, dpr: 1 };
/** v1.7.0 tam ekran: oyun dünyası biriminde güvenli alan payları. top = yüzen DOM HUD'un alt kenarı (çentik dahil);
 *  bottom/left/right = env(safe-area-inset-*). Normal düzende hepsi 0. Yalnızca HUD ve pedallar kullanır. */
export const uiInsets = { top: 0, bottom: 0, left: 0, right: 0 };
let insetProbe = null, hudObs = null;
function measureInsets(cv) {
  uiInsets.top = uiInsets.bottom = uiInsets.left = uiInsets.right = 0;
  if (!document.body.classList.contains('game-fs')) { Run.hudTop = 0; return; }
  if (!insetProbe) {
    insetProbe = document.createElement('div');
    insetProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:var(--sat) var(--sar) var(--sab) var(--sal)';
    document.body.appendChild(insetProbe);
  }
  const cs = getComputedStyle(insetProbe);
  const s = gameView.s || 1;
  const cr = cv.getBoundingClientRect();
  const hud = document.querySelector('#viewGame > .game-hud');
  // v2.4.2: HUD satırları (can, Boss, dünya adı) oyun açıldıktan SONRA dolunca yükseklik büyür; eski ölçüm kalırsa
  // tuvaldeki üst göstergeler (Gökyüzü Boss çubuğu) HUD'un altında kalıyordu. Boyut değişince yeniden ölç.
  if (hud && !hudObs && window.ResizeObserver) {
    hudObs = new ResizeObserver(() => { if (document.body.classList.contains('game-fs')) measureInsets(cv); });
    hudObs.observe(hud);
  }
  const hb = hud ? hud.getBoundingClientRect().bottom - cr.top : parseFloat(cs.paddingTop) || 0;
  uiInsets.top = Math.max(0, hb) / s;
  uiInsets.bottom = (parseFloat(cs.paddingBottom) || 0) / s;
  uiInsets.left = (parseFloat(cs.paddingLeft) || 0) / s;
  uiInsets.right = (parseFloat(cs.paddingRight) || 0) / s;
  Run.hudTop = uiInsets.top;
  document.documentElement.style.setProperty('--hud-h', `${Math.round(Math.max(0, hb))}px`);
}
// gameView: dünya -> CSS pikseli dönüşümü (letterbox). dpr ayrıca çizimde uygulanır.
export let gameView = { s: 1, ox: 0, oy: 0 };
export function updateGameView() {
  if (!currentGame || !currentGame.worldW) { gameView = { s: 1, ox: 0, oy: 0 }; return; }
  const s = Math.min(canvasCss.w / currentGame.worldW, canvasCss.h / currentGame.worldH);
  gameView = { s, ox: (canvasCss.w - currentGame.worldW * s) / 2, oy: (canvasCss.h - currentGame.worldH * s) / 2 };
  setIconStampScale(canvasCss.dpr * s); // v2.5.1 ikon damgaları hedef cihaz pikselinde
}
// Ekrandaki bir dokunuşu oyun dünyası koordinatına çevirir. Yalnızca CSS pikseli kullanır,
// dpr'den bağımsızdır: piksel tamponu ne kadar büyük olursa olsun sapan noktası kaymaz.
export function canvasToWorld(e) {
  const cv = document.getElementById('gameCanvas');
  const r = cv.getBoundingClientRect();
  const p = e.touches ? e.touches[0] : e;
  const px = ((p.clientX - r.left) / r.width) * canvasCss.w;
  const py = ((p.clientY - r.top) / r.height) * canvasCss.h;
  return { x: (px - gameView.ox) / gameView.s, y: (py - gameView.oy) / gameView.s };
}
// Oyun alanının altı ekranın dışında kalıyorsa sayfayı kaydır: tuval ve üstündeki HUD birlikte görünsün
export function fitGameViewport() {
  const stage = document.getElementById('canvasStage');
  if (!stage || state.currentTab !== 'game') return;
  const r = stage.getBoundingClientRect();
  const over = r.bottom + 8 - window.innerHeight;
  if (Math.abs(over) > 1) window.scrollTo({ top: Math.max(0, window.scrollY + over), behavior: 'instant' });
}
// Yeniden boyutlandırma / yön değişimi / klavye-adres çubuğu (visualViewport): kare başına en fazla bir kez,
// dünya boyutu sabit kalır ve letterbox ile en-boy oranı korunarak yeniden ölçülendirilir
let resizeRaf = 0;
function scheduleResize() {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; if (state.currentTab === 'game') { resizeGameCanvas(); fitGameViewport(); } });
}
window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', () => { scheduleResize(); setTimeout(scheduleResize, 250); }); // bazı WebView'ler ölçüyü geç günceller
if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleResize);
document.addEventListener('fullscreenchange', scheduleResize); // v1.7.0 tam ekrana giriş/çıkış
export function mainLoop(now) {
  if (!currentGame || paused) return;
  // Kare süresi (deltaTime): en fazla 0.05 sn (20 FPS adımı) -> sekme/arka plan dönüşünde sıçrama yok
  const frameDt = Math.min(MAX_FRAME_DT, Math.max(0.001, (now - lastTime) / 1000));
  lastFrameMs = now - lastTime;
  lastTime = now;
  trackFrame(frameDt);
  let simDt = frameDt;
  if (currentGame.introT > 0) { currentGame.introT -= frameDt; simDt = 0; } // açılış kartı: oyun donuk
  // Hitstop (30-45 ms): dünya donar, çizim + parçacık/yazı akışı sürer
  if (Juice.step(frameDt)) simDt = 0;

  // Fizik her karede GERÇEK geçen süre kadar ilerler: 60 / 90 / 120 Hz ekranda oyun hızı aynı, kare atlaması
  // (sabit adımın 90 Hz'de 1-1-0 güncelleme deseni) yok. Kararlılık için kare, en fazla 1/60 sn'lik eşit alt
  // adımlara bölünür (20 FPS'de 3 alt adım); %10 tolerans 60 Hz'de gereksiz ikinci adımı önler.
  if (simDt > 0) {
    const n = Math.max(1, Math.ceil(simDt / (FIXED_STEP * 1.1)));
    const step = simDt / n;
    for (let i = 0; i < n; i++) {
      currentGame.update(step);
      if (!currentGame || paused) return; // tur update içinde bitti (finishGame) veya devam teklifi açıldı
      Run.update(step);
      ParticlePool.update(step);
      simSteps++;
    }
  }

  const cv = gameCanvasEl || (gameCanvasEl = document.getElementById('gameCanvas'));
  // Ekran yoğunluğu değiştiyse (tarayıcı yakınlaştırma, ekran değiştirme) tamponu yeniden boyutla
  runFrames++;
  if (Math.abs(currentDpr() - canvasCss.dpr) > 0.01) { if (runFrames > 2) midRunResizes++; resizeGameCanvas(); }
  renderFrame(cv);

  fpsFrames++;
  fpsTimer += frameDt;
  // v2.1.0 teşhis rozeti (Ayarlar > FPS Göster): ~2 Hz, tek satır, dokunmayı engellemez (pointer-events:none)
  if (gfxPrefs.showFps) {
    badgeFrames++; badgeTime += (now - badgeLast) / 1000; badgeLast = now;
    if (badgeTime >= 0.5) {
      const ms = (badgeTime * 1000) / badgeFrames;
      fpsBadgeText = `${Math.round(badgeFrames / badgeTime)} FPS • ${ms.toFixed(1)} ms • ${cv.width}×${cv.height} @${canvasCss.dpr}x`;
      setHudText('fpsBadge', fpsBadgeText);
      badgeUpdates++;
      badgeFrames = 0; badgeTime = 0;
    }
  } else badgeLast = now;
  if (fpsTimer >= 0.4) {
    const fps = Math.round(fpsFrames / fpsTimer);
    const txt = `${fps} FPS • ${lastFrameMs.toFixed(1)}ms`;
    setHudText('hudFps', txt);
    setHudText('topFpsBadge', txt);
    fpsFrames = 0; fpsTimer = 0;
  }
  rafId = requestAnimationFrame(mainLoop);
}
// HUD yazıları: öğe bir kez bulunur, DOM yalnızca değer DEĞİŞTİĞİNDE güncellenir (her karede yazım yok)
const hudEls = new Map();
/** v2.5.0 oyunların tuvalde çizdiği ikonlar (açılışta önyüklenir; geri kalanı ilk çizimde yüklenir). */
const GAME_ICONS = ['coin', 'star', 'shield', 'fire', 'high-voltage', 'magnet', 'red-heart', 'bomb', 'trophy', 'crown', 'collision', 'sparkles', 'fuel-pump', 'gi-turbo', 'gi-infinity', 'calendar', 'straight-ruler', 'chequered-flag', 'alien-monster', 'skull', 'bullseye', 'stopwatch', 'warning', 'military-helmet', 'upside-down-face', 'snowflake', 'rainbow', 'rocket', 'gi-engine', 'gi-cage', 'counterclockwise-arrows-button', 'sports-medal', 'clapper-board'];
export function setHudText(id, text) {
  let el = hudEls.get(id);
  if (!el || !el.isConnected) { el = document.getElementById(id); if (!el) return; hudEls.set(id, el); }
  const v = String(text);
  // v2.5.0: son değer ayrı tutulur (ikonlu metinde textContent belirteçleri içermez); ikonlu metin önbellekli HTML ile
  if (el.__hudV === v) return;
  el.__hudV = v;
  // v2.8.1: İngilizce modda HUD metni değiştiğinde (karede değil) bir kez çevrilir; i18n gözlemcisi oyun içinde HUD'a dokunmaz
  const en = getLang() === 'en';
  if (!hasIcons(v)) {
    // v2.5.1: tek metin düğümü yerinde güncellenir (yeni düğüm / reflow zinciri yok)
    const fc = el.firstChild, tv = en ? translateStr(v) : v;
    if (el.__hudK === '' && fc && fc.nodeType === 3 && fc === el.lastChild) fc.nodeValue = tv;
    else { el.textContent = tv; el.__hudK = ''; }
    return;
  }
  // v2.5.1: ikon dizilişi aynıysa <img>'ler yeniden yaratılmaz, yalnız metin düğümleri değişir
  const sg = iconSegments(v);
  const tn = el.__hudT;
  if (el.__hudK === sg.k && tn) {
    let j = 0;
    for (const p of sg) if (!p.i) { const n = tn[j++], t = en ? translateStr(p.t) : p.t; if (n.nodeValue !== t) n.nodeValue = t; }
    return;
  }
  el.textContent = '';
  const nodes = [];
  for (const p of sg) {
    if (p.i) el.insertAdjacentHTML('beforeend', iconImg(p.i));
    else { const n = document.createTextNode(en ? translateStr(p.t) : p.t); el.appendChild(n); nodes.push(n); }
  }
  el.__hudK = sg.k; el.__hudT = nodes;
}
/* ---- Duraklatma ----
   Döngü tamamen durur (rAF iptal: pil/ısı dostu), son kare ekranda kalır. v2.0.0: müzik yumuşakça susar (gain rampası),
   motor sesi onBlur ile kapanır; devamda müzik kaldığı yerden yumuşakça geri gelir. */
export let paused = false;
export function isPaused() { return paused; }
// Reklamla devam teklifi: oyun donar (duraklatma menüsü açılmaz), karar verilene kadar ESC/geri tuşu devam ettiremez
let holdContinue = false;
export const isHeld = () => holdContinue;
export function holdGame() {
  if (!currentGame) return;
  holdContinue = true;
  paused = true;
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  resetInputs();
  currentGame.onBlur?.();
}
export function releaseGame() {
  if (!currentGame) return;
  holdContinue = false;
  paused = false;
  document.getElementById('pauseOverlay')?.classList.add('hidden');
  resetInputs();
  lastTime = performance.now();
  accumulator = 0;
  if (!rafId) rafId = requestAnimationFrame(mainLoop);
}
export function pauseGame() {
  if (!currentGame || paused) return;
  paused = true;
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  resetInputs();
  currentGame.onBlur?.();
  renderPauseGamePicker(state.lastMode);
  document.getElementById('pauseOverlay')?.classList.remove('hidden');
  AudioManager.sfx('click');
  AudioManager.pauseMusic();
}
export function resumeGame() {
  if (!currentGame || !paused || holdContinue) return;
  paused = false;
  document.getElementById('pauseOverlay')?.classList.add('hidden');
  resetInputs();
  lastTime = performance.now();
  accumulator = 0;
  if (!rafId) rafId = requestAnimationFrame(mainLoop);
  AudioManager.sfx('click');
  AudioManager.resumeMusic();
}
export function restartGame() {
  if (!state.lastMode) return;
  launchGame(state.lastMode, state.lastOpts);
}
export let launchToken = 0;
export async function launchGame(mode, opts = {}) {
  stopGameLoop();
  currentGame = null;
  startSubs.forEach((fn) => { try { fn(mode, opts); } catch (e) { console.warn('start hook', e); } });
  const myToken = ++launchToken;
  perfWarm = PERF_WARMUP_S;
  // v2.5.1 bekleyen performans kademeleri YALNIZ burada (oyun / etap açılışı) uygulanır
  // Apex mobil Yüksek kendi kademe tablosunu kullanır: uyarlanabilir <-> diğer oyun geçişinde Yüksek kademesi baştan
  if (PERF_ADAPTIVE_MODES.has(launchMode) !== PERF_ADAPTIVE_MODES.has(mode)) highIdx = -1;
  autoLive = autoIdx; highLive = highIdx; if (capPending) { dprCap = capPending; capPending = 0; }
  launchMode = mode;
  preloadIcons(GAME_ICONS); // v2.5.0 oyun içi ikon damgaları (yerel, beklemeden)
  ensureStarterSprites(); // v2.4.0: açılışta ertelenen başlangıç kart görselleri (çoğu zaman zaten hazır: maliyet 0)
  AudioManager.unlock();
  AudioManager.sfx('click');
  document.getElementById('rewardModal').classList.add('hidden');
  // Seviyeli oynanış: seviye 1..açık en yüksek seviye arasında sabitlenir
  const levelRun = isLevelRun(mode, opts);
  const level = levelRun ? clampLevel(opts.level ?? state.selectedLevel[mode], state.levelProgress[mode]) : null;
  opts = { ...opts, level };
  if (levelRun) state.selectedLevel[mode] = level;
  state.lastMode = mode;
  state.lastOpts = opts;
  switchTab('game');
  const hudLevel = document.getElementById('hudLevel');
  hudLevel.classList.toggle('hidden', !levelRun);
  if (levelRun) hudLevel.textContent = `Sv. ${level}/${MAX_LEVEL}${isBossLevel(level) && mode !== 'sky' ? ' {i:crown}' : ''}`;
  AudioManager.enterGame(mode); // menü müziği anında kesilir; oyun müziği kısık seviyede
  AudioManager.setIntensity(0);

  document.getElementById('platformerExtras').classList.toggle('hidden', mode !== 'platformer');
  document.getElementById('hudModeTitle').textContent = GAMES[mode].hudTitle(levelRun, opts);

  resizeGameCanvas();
  fitGameViewport();
  const cv = document.getElementById('gameCanvas');
  // Parkur haritası fotoğrafı henüz çözülmediyse kısa süre bekle; yoksa Sobel analizi boş görüntüye bakar
  if (mode === 'platformer') {
    await whenImageReady(getCardImage(getActiveMap()), 1500);
    // Beklerken oyuncu çıktıysa veya başka bir oyun başladıysa vazgeç
    if (myToken !== launchToken || state.currentTab !== 'game' || state.lastMode !== mode) return;
  }
  // v2.5.1 Apex: ikonlar (yerel WEBP) çözülmüş olsun ki ön-ısınma damgaları sürüşten ÖNCE üretilsin (en fazla 600 ms bekleme)
  if (PERF_ADAPTIVE_MODES.has(mode) && !iconsReady(GAME_ICONS)) {
    await Promise.race([preloadIcons(GAME_ICONS), new Promise((r) => setTimeout(r, 600))]);
    if (myToken !== launchToken || state.currentTab !== 'game' || state.lastMode !== mode) return;
  }
  // Oyunlar mantıksal (CSS) pikselde kurulur; piksel tamponu boyutu (dpr) fiziği etkilemez
  const LW = canvasCss.w, LH = canvasCss.h;
  // Ekipman bonusları + tur yöneticisi (tempo, ateş dalgası, kombo, güçlendirme, rekor) oyun kurulmadan önce hazır
  newRound(); // reklam: yeni tur (bu turda ödüllü izlenmedi)
  const loadout = startLoadout();
  Run.start(mode, { best: bestScoreFor(mode, level), loadout });
  Run.hudX = LW / 2;
  Juice.reset();
  const game = GAMES[mode].create(LW, LH, opts); // oyun kayıt defterinden (js/games/registry.js)
  game.worldW = LW;
  game.worldH = LH;
  if (levelRun) {
    const bp = getBlueprint(mode, level);
    game.blueprint = bp;
    game.introT = 1.3;
    showChapterCard(bp);
  } else hideChapterCard();
  showCtrlHint(mode, levelRun ? 1.3 : 0);
  showLoadoutBadge(loadout, mode);
  currentGame = game;
  // v2.5.1: oyunun DPR'i (Apex mobil tabloları currentGame'e bağlı) İLK kareden önce bir kez; sürüşte bir daha değişmez
  if (Math.abs(currentDpr() - canvasCss.dpr) > 0.01) resizeGameCanvas();
  runFrames = 0;
  updateGameView(); // ikon damga ölçeği (dpr x görünüm) ön-ısınmadan ÖNCE kesinleşsin
  if (game.perfAdaptive) { // Apex: sürüş başlamadan tüm önbellekler (ilk 2 sn takılma yok)
    try { if (game.prewarm) game.prewarm(); renderFrame(gameCanvasEl || (gameCanvasEl = document.getElementById('gameCanvas'))); } catch (e) { console.warn('prewarm', e); }
  }
  updateGameView();
  launchSubs.forEach((fn) => { try { fn(mode, game, opts); } catch (e) { console.warn('launch hook', e); } });

  lastTime = performance.now();
  accumulator = 0;
  rafId = requestAnimationFrame(mainLoop);
}
// Rekor hedefi: seviyeli oyunda o seviyenin en iyisi, sonsuz modda genel rekor
export function bestScoreFor(mode, level) {
  if (level) return Number(state.bestByLevel?.[mode]?.[level]) || 0;
  if (mode === 'arena') return Number(state.highScores.survivor) || 0;
  return Number(state.highScores[mode]) || 0;
}
export function exitActiveGame() {
  stopGameLoop();
  currentGame = null;
  AudioManager.setIntensity(0);
  switchTab('console');
}
/* =========================================================================
   9b. HAFİF GÖRSEL YARDIMCILAR (shadowBlur YOK: mobilde FPS dostu)
   Yuvarlatılmış kenar, sade degrade, ince neon çerçeve ve zemin gölgesi.
   ========================================================================= */
export const Gfx = (() => {
  const TAU = Math.PI * 2;
  function rrect(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  }
  // Kare başına tahsis yok: renk dizgeleri ve degradeler önbellekte (sınırlı boyut, dolunca temizlenir).
  // Degradeler yerel koordinatta (0..h / 0..w) bir kez oluşturulur; çizimde translate ile yerine konur.
  const alphaCache = new Map(), gradCaches = new WeakMap(); // degrade, üretildiği bağlama (context) aittir
  const CACHE_MAX = 512;
  let gradCount = 0;
  function cachePut(m, k, v) { if (m.size >= CACHE_MAX) m.clear(); m.set(k, v); return v; }
  function cachedGrad(g, key, make) {
    let m = gradCaches.get(g);
    if (!m) { m = new Map(); gradCaches.set(g, m); }
    const hit = m.get(key);
    if (hit) return hit;
    gradCount++;
    return cachePut(m, key, make(g));
  }
  // "#rrggbb" | "rgb(r,g,b)" | "rgba(...)" -> rgba(..., a)  (sonuç önbellekte)
  function withAlpha(col, a) {
    const key = col + '|' + a;
    const hit = alphaCache.get(key);
    return hit || cachePut(alphaCache, key, withAlphaRaw(col, a));
  }
  function withAlphaRaw(col, a) {
    if (typeof col !== 'string') return `rgba(255,255,255,${a})`;
    if (col[0] === '#' && col.length === 7) {
      const n = parseInt(col.slice(1), 16);
      return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    }
    const m = col.match(/rgba?\(([^)]+)\)/);
    if (m) { const [r, gg, b] = m[1].split(',').map((v) => parseFloat(v)); return `rgba(${r}, ${gg}, ${b}, ${a})`; }
    return col;
  }
  // Degrade dolgulu, yuvarlak köşeli blok + ince parlak kenar + üst ışık çizgisi
  const NO_OPTS = {};
  function slab(g, x, y, w, h, r, col, opts = NO_OPTS) {
    const top = opts.top || withAlpha(col, 0.95), bottom = opts.bottom || withAlpha(col, 0.38);
    const gr = cachedGrad(g, 's|' + top + '|' + bottom + '|' + h, (c) => {
      const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, top); q.addColorStop(1, bottom); return q;
    });
    g.translate(x, y);
    rrect(g, 0, 0, w, h, r);
    g.fillStyle = gr; g.fill();
    g.lineWidth = opts.edgeW || 1.5;
    g.strokeStyle = opts.edge || withAlpha(col, 1);
    g.stroke();
    if (opts.shine !== false && w > 10 && h > 6) {
      g.fillStyle = 'rgba(255,255,255,0.38)';
      rrect(g, Math.min(r, w * 0.2), 1.5, Math.max(2, w - 2 * Math.min(r, w * 0.2)), 1.8, 1);
      g.fill();
    }
    g.translate(-x, -y);
  }
  function shadow(g, cx, cy, rx, ry, a = 0.32) {
    if (rx <= 0.5) return;
    g.fillStyle = `rgba(0,0,0,${a})`;
    g.beginPath(); g.ellipse(cx, cy, rx, Math.max(1, ry), 0, 0, TAU); g.fill();
  }
  // Oranı koruyarak alanı doldurur (CSS object-fit: cover gibi)
  function drawCover(g, img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    g.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }
  // Yuvarlak köşeli dolum çubuğu (HP, ulti...)
  function bar(g, x, y, w, h, frac, c1, c2, frame = 'rgba(255,255,255,0.22)') {
    rrect(g, x, y, w, h, h / 2); g.fillStyle = 'rgba(15,23,42,0.85)'; g.fill();
    const f = Math.max(0, Math.min(1, frac));
    if (f > 0) {
      const gr = cachedGrad(g, 'b|' + c1 + '|' + c2 + '|' + w, (c) => {
        const q = c.createLinearGradient(0, 0, w, 0); q.addColorStop(0, c1); q.addColorStop(1, c2); return q;
      });
      g.translate(x, 0);
      rrect(g, 0, y, Math.max(h, w * f), h, h / 2); g.fillStyle = gr; g.fill();
      g.translate(-x, 0);
      g.fillStyle = 'rgba(255,255,255,0.28)'; rrect(g, x + h / 2, y + 1.5, Math.max(1, w * f - h), Math.max(1, h * 0.22), 1); g.fill();
    }
    rrect(g, x, y, w, h, h / 2); g.lineWidth = 1.2; g.strokeStyle = frame; g.stroke();
  }
  // Tuval ölçeğinde (dpr x letterbox) önceden çizilmiş katman: arka planlar her karede tek drawImage ile basılır
  function layer(w, h, paint) {
    const k = Math.min(4, Math.max(1, canvasCss.dpr * gameView.s));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.scale(k, k);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    paint(g, w, h);
    c._k = k;
    return c;
  }
  function layerStale(c) { return !c || Math.abs(c._k - Math.min(4, Math.max(1, canvasCss.dpr * gameView.s))) > 0.05; }
  /** Ortak önbellekli degrade: key benzersiz olmalı; make(ctx) degradeyi YEREL koordinatta üretir. */
  function grad(g, key, make) { return cachedGrad(g, key, make); }
  function cacheStats() { return { alpha: alphaCache.size, gradientsCreated: gradCount }; }
  function vignette(g, w, h, strength = 0.85) {
    const v = g.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.28, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    v.addColorStop(0, 'rgba(7, 9, 20, 0)');
    v.addColorStop(1, `rgba(7, 9, 20, ${strength})`);
    g.fillStyle = v; g.fillRect(0, 0, w, h);
  }
  // Dünya atmosfer parçacıkları: durumsuz (konum = indeks + zaman), 28 nokta, shadowBlur yok
  function ambient(g, w, h, fx, t) {
    if (!fx) return;
    const N = 28;
    for (let i = 0; i < N; i++) {
      const r1 = ((i * 9301 + 49297) % 233280) / 233280, r2 = ((i * 4271 + 1013) % 99991) / 99991;
      let x, y, size, color;
      if (fx === 'ember') { x = (r1 * w + Math.sin(t * 0.8 + i) * 14) % w; y = h - ((t * (24 + r2 * 40) + r2 * h) % h); size = 1.5 + r2 * 2; color = r1 > 0.5 ? 'rgba(255,107,26,0.75)' : 'rgba(255,209,102,0.7)'; }
      else if (fx === 'snow') { x = (r1 * w + Math.sin(t * 0.6 + i) * 18 + w) % w; y = (t * (18 + r2 * 26) + r2 * h) % h; size = 1.2 + r2 * 2.2; color = 'rgba(255,255,255,0.75)'; }
      else if (fx === 'spore') { x = (r1 * w + t * (8 + r2 * 10)) % w; y = (r2 * h + Math.sin(t * 0.7 + i) * 20 + h) % h; size = 1.5 + r1 * 2; color = r2 > 0.5 ? 'rgba(168,85,247,0.55)' : 'rgba(132,204,22,0.55)'; }
      else { x = r1 * w; y = r2 * h; size = 0.8 + r2 * 1.6; color = `rgba(255,${200 + Math.floor(r1 * 55)},${150 + Math.floor(r2 * 100)},${0.35 + 0.45 * Math.abs(Math.sin(t * 1.5 + i))})`; }
      g.fillStyle = color;
      g.fillRect(x, y, size, size);
    }
  }
  return { TAU, rrect, withAlpha, slab, shadow, drawCover, bar, layer, layerStale, vignette, ambient, grad, cacheStats };
})();
// Başka modüllerin bu değişkeni güncelleyebilmesi için (ES module importları salt okunurdur)
export function setCurrentGame(v) { currentGame = v; }
