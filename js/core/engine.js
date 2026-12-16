/* SnapArcade AI — core/engine.js
 * Oyun motoru: ParticlePool, klavye + çoklu dokunma girdisi, gameCanvas HiDPI (dpr <= 2.5) ve letterbox ölçekleme,
 * sabit adımlı ana döngü (mainLoop), launchGame / exitActiveGame ve Gfx çizim yardımcıları.
 */
import { MAX_LEVEL, clampLevel, getBlueprint, isBossLevel } from '../config/worlds.js';
import { isAudioMixerOpen } from './audio.js';
import { AudioManager } from './audio-manager.js';
import { Juice, tint } from './juice.js';
import { Run } from './run.js';
import { newRound } from './ads.js';
import { hideLoadoutBadge, showLoadoutBadge, startLoadout } from './loadout.js';
import { getActiveMap, state } from './state.js';
import { getCardImage, whenImageReady } from './storage.js';
import { GAMES, isLevelRun } from '../games/registry.js';
import { hideChapterCard, renderPauseGamePicker, showChapterCard, switchTab } from '../ui/ui.js';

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
  if (state.currentTab === 'game' && currentGame?.onKeyDown) currentGame.onKeyDown(e.code);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
/* ---- Doğrudan ekran (tuval) dokunma kontrolleri ----
   Alt buton şeritleri yok: her parmak pointerId ile ayrı takip edilir, böylece sol el yürürken
   sağ el zıplayabilir. Konumlar oyun dünyası koordinatındadır (letterbox'tan bağımsız). */
export const activePointers = new Map(); // pointerId -> { sx, sy, x, y, t0, role, ... }
export function bindCanvasTouch(h) {
  const cv = document.getElementById('gameCanvas');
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
export const STICK_R = 56;
export function stickVector(ptr) {
  let dx = ptr.x - ptr.sx, dy = ptr.y - ptr.sy;
  const d = Math.hypot(dx, dy);
  if (d > STICK_R) { ptr.sx = ptr.x - (dx / d) * STICK_R; ptr.sy = ptr.y - (dy / d) * STICK_R; dx = ptr.x - ptr.sx; dy = ptr.y - ptr.sy; }
  const m = Math.min(1, Math.hypot(dx, dy) / STICK_R);
  return m < 0.12 ? { x: 0, y: 0, m: 0 } : { x: dx / (Math.hypot(dx, dy) || 1) * m, y: dy / (Math.hypot(dx, dy) || 1) * m, m };
}
// Parmak altındaki çok hafif joystick halkası (dünya koordinatında, oyunun üstüne çizilir)
export function drawTouchRings(g) {
  for (const p of activePointers.values()) {
    if (p.role !== 'move' && p.role !== 'stick') continue;
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.arc(p.sx, p.sy, STICK_R * 0.72, 0, Math.PI * 2); g.stroke();
    const dx = p.x - p.sx, dy = p.y - p.sy, d = Math.hypot(dx, dy), k = d > STICK_R * 0.72 ? (STICK_R * 0.72) / d : 1;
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
export const FIXED_STEP = 1 / 60;
export let fpsFrames = 0, fpsTimer = 0, lastFrameMs = 16.6;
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
export function stopGameLoop() {
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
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
  const dpr = currentDpr();
  const cssW = Math.max(320, Math.round(cv.clientWidth || stage.clientWidth));
  const cssH = Math.max(320, Math.round(cv.clientHeight || stage.clientHeight));
  canvasCss = { w: cssW, h: cssH, dpr };
  cv.width = Math.round(cssW * dpr);
  cv.height = Math.round(cssH * dpr);
  updateGameView();
  if (currentGame?.onResize) currentGame.onResize(canvasCss.w, canvasCss.h);
}
/* Güvenli ekran sınırı: her oyunun dünyası başladığı andaki boyutta sabit kalır (worldW/H).
   Ekran döner veya küçülürse çizim yeni tuvale oranı korunarak ölçeklenir ve ortalanır,
   böylece hiçbir mod (Parkur, Arena, Gökyüzü, Sapan) ekran dışına taşmaz. */
export const MAX_DPR = 1.5; // Android WebView'de 60 FPS için: 3x ekranda piksel sayısı 4 kat azalır, netlik farkı küçük
export function currentDpr() { return Math.min(window.devicePixelRatio || 1, MAX_DPR); }
export let canvasCss = { w: 320, h: 320, dpr: 1 };
// gameView: dünya -> CSS pikseli dönüşümü (letterbox). dpr ayrıca çizimde uygulanır.
export let gameView = { s: 1, ox: 0, oy: 0 };
export function updateGameView() {
  if (!currentGame || !currentGame.worldW) { gameView = { s: 1, ox: 0, oy: 0 }; return; }
  const s = Math.min(canvasCss.w / currentGame.worldW, canvasCss.h / currentGame.worldH);
  gameView = { s, ox: (canvasCss.w - currentGame.worldW * s) / 2, oy: (canvasCss.h - currentGame.worldH * s) / 2 };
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
window.addEventListener('resize', () => { if (state.currentTab === 'game') { resizeGameCanvas(); fitGameViewport(); } });
export function mainLoop(now) {
  if (!currentGame || paused) return;
  const frameDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastFrameMs = now - lastTime;
  lastTime = now;
  accumulator += frameDt;
  if (currentGame.introT > 0) { currentGame.introT -= frameDt; accumulator = 0; } // açılış kartı: oyun donuk
  // Hitstop (30-45 ms): dünya donar, çizim + parçacık/yazı akışı sürer
  if (Juice.step(frameDt)) accumulator = 0;

  while (accumulator >= FIXED_STEP) {
    currentGame.update(FIXED_STEP);
    if (!currentGame) return; // game ended inside update (finishGame)
    Run.update(FIXED_STEP);
    ParticlePool.update(FIXED_STEP);
    accumulator -= FIXED_STEP;
  }

  const cv = document.getElementById('gameCanvas');
  // Ekran yoğunluğu değiştiyse (tarayıcı yakınlaştırma, ekran değiştirme) tamponu yeniden boyutla
  if (Math.abs(currentDpr() - canvasCss.dpr) > 0.01) resizeGameCanvas();
  const dpr = canvasCss.dpr;
  const g = cv.getContext('2d');
  const ww = currentGame.worldW || canvasCss.w, wh = currentGame.worldH || canvasCss.h;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (gameView.ox > 0.5 || gameView.oy > 0.5) { g.fillStyle = '#070914'; g.fillRect(0, 0, cv.width, cv.height); }
  // dpr (Retina) x letterbox ölçeği; fizik ve koordinatlar mantıksal pikselde kalır
  g.setTransform(dpr * gameView.s, 0, 0, dpr * gameView.s, dpr * gameView.ox, dpr * gameView.oy);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.save();
  g.beginPath(); g.rect(0, 0, ww, wh); g.clip();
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

  fpsFrames++;
  fpsTimer += frameDt;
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
export function setHudText(id, text) {
  let el = hudEls.get(id);
  if (!el || !el.isConnected) { el = document.getElementById(id); if (!el) return; hudEls.set(id, el); }
  const v = String(text);
  if (el.textContent !== v) el.textContent = v;
}
/* ---- Duraklatma ----
   Döngü tamamen durur (rAF iptal: pil/ısı dostu), son kare ekranda kalır. Müzik AudioManager'da çalmaya devam eder. */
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
}
export function restartGame() {
  if (!state.lastMode) return;
  launchGame(state.lastMode, state.lastOpts);
}
export let launchToken = 0;
export async function launchGame(mode, opts = {}) {
  stopGameLoop();
  currentGame = null;
  const myToken = ++launchToken;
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
  if (levelRun) hudLevel.textContent = `Sv. ${level}/${MAX_LEVEL}${isBossLevel(level) && mode !== 'sky' ? ' 👑' : ''}`;
  AudioManager.enterGame(mode); // menü müziği anında kesilir; oyun müziği kısık seviyede
  AudioManager.setIntensity(0);

  document.getElementById('platformerExtras').classList.toggle('hidden', mode !== 'platformer');
  document.getElementById('hudModeTitle').textContent = GAMES[mode].hudTitle(levelRun);

  resizeGameCanvas();
  fitGameViewport();
  const cv = document.getElementById('gameCanvas');
  // Parkur haritası fotoğrafı henüz çözülmediyse kısa süre bekle; yoksa Sobel analizi boş görüntüye bakar
  if (mode === 'platformer') {
    await whenImageReady(getCardImage(getActiveMap()), 1500);
    // Beklerken oyuncu çıktıysa veya başka bir oyun başladıysa vazgeç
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
  updateGameView();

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
  // "#rrggbb" | "rgb(r,g,b)" | "rgba(...)" -> rgba(..., a)
  function withAlpha(col, a) {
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
  function slab(g, x, y, w, h, r, col, opts = {}) {
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, opts.top || withAlpha(col, 0.95));
    gr.addColorStop(1, opts.bottom || withAlpha(col, 0.38));
    rrect(g, x, y, w, h, r);
    g.fillStyle = gr; g.fill();
    g.lineWidth = opts.edgeW || 1.5;
    g.strokeStyle = opts.edge || withAlpha(col, 1);
    g.stroke();
    if (opts.shine !== false && w > 10 && h > 6) {
      g.fillStyle = 'rgba(255,255,255,0.38)';
      rrect(g, x + Math.min(r, w * 0.2), y + 1.5, Math.max(2, w - 2 * Math.min(r, w * 0.2)), 1.8, 1);
      g.fill();
    }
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
      const gr = g.createLinearGradient(x, 0, x + w, 0);
      gr.addColorStop(0, c1); gr.addColorStop(1, c2);
      rrect(g, x, y, Math.max(h, w * f), h, h / 2); g.fillStyle = gr; g.fill();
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
  return { TAU, rrect, withAlpha, slab, shadow, drawCover, bar, layer, layerStale, vignette, ambient };
})();
// Başka modüllerin bu değişkeni güncelleyebilmesi için (ES module importları salt okunurdur)
export function setCurrentGame(v) { currentGame = v; }
