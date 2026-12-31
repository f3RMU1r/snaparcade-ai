/* SnapArcade — studio/studio.js (v2.8.0)
 * Snap Stüdyo: kamera/dosya yükleme, sürükle-bırak, fırça, filtre/aksesuar, extractSobelPlatforms, başlangıç sprite çizimleri,
 * yerel kart oluşturma, PNG indirme/paylaşım ve Füzyon Laboratuvarı.
 */
import { AudioManager } from '../core/audio-manager.js';
import { getLang, t } from '../core/i18n.js';
import { getActiveHero, progressQuest, saveState, state } from '../core/state.js';
import { getCardImage, whenImageReady } from '../core/storage.js';
import { drawText, iconIdsIn, preloadIcons } from '../ui/icons.js';
import { bindHoloTilt, renderHoloCardHTML, showToast, updateTopHud } from '../ui/ui.js';

/* =========================================================================
   4. STARTER ASSETS & PERSISTENT STATE
   ========================================================================= */
/* Başlangıç sprite'ları: 512x512 (harita 960x600). Çizim 256'lık tasarım koordinatlarında yapılır,
   tuval 2x ölçeklenir; böylece Retina ekranlarda bile keskin kalır. */
/* v2.4.0: başlangıç sprite'ı tür başına BİR KEZ çizilip PNG'ye kodlanır (eskiden modül yüklenirken + loadState + her
   sanitizeState'te yeniden: soğuk açılışta ~10-15 kodlama). Açılışta hiç çizilmez; state.warmStarterSprites boşta çizer. */
const starterMemo = new Map();
/** v2.5.0 başlangıç kartı amblemi: şimşek (vektör yol; emoji yazısı yerine). */
function boltPath(g, cx, cy, h) {
  const k = h / 32;
  g.beginPath();
  g.moveTo(cx + 3 * k, cy - 16 * k); g.lineTo(cx - 9 * k, cy + 2 * k); g.lineTo(cx - 1 * k, cy + 2 * k);
  g.lineTo(cx - 4 * k, cy + 16 * k); g.lineTo(cx + 9 * k, cy - 3 * k); g.lineTo(cx + 1 * k, cy - 3 * k); g.closePath();
}
export function drawStarterSprite(type) {
  let u = starterMemo.get(type);
  if (!u) { u = paintStarterSprite(type); starterMemo.set(type, u); }
  return u;
}
/** Çizilmişse veri URL'si, değilse null (çizmez). */
export function starterSpriteIfReady(type) { return starterMemo.get(type) || null; }
export function starterSpriteStats() { return { ready: [...starterMemo.keys()] }; }
function paintStarterSprite(type) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const S = 2; // 256 -> 512
  const lin = (x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
  const rad = (x, y, r0, r1, stops) => { const gr = g.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); return gr; };
  const outline = (w = 4, col = '#0b1020') => { g.lineWidth = w; g.strokeStyle = col; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); };

  if (type === 'map') {
    c.width = 960; c.height = 600;
    g.scale(2, 2);
    g.fillStyle = lin(0, 0, 0, 300, [[0, '#0f172a'], [1, '#1e1b4b']]);
    g.fillRect(0, 0, 480, 300);
    // Hafif perspektif ızgara (düşük kontrast: platform analizine kenar eklemez)
    g.strokeStyle = 'rgba(148, 163, 184, 0.06)'; g.lineWidth = 1;
    for (let x = 0; x <= 480; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 300); g.stroke(); }
    // Uzak pencere ve şehir ışıkları
    g.fillStyle = 'rgba(56, 189, 248, 0.07)'; g.beginPath(); g.roundRect(18, 18, 150, 80, 8); g.fill();
    g.fillStyle = 'rgba(255, 209, 102, 0.10)';
    [[30, 70, 10, 26], [48, 58, 12, 38], [68, 64, 9, 32], [84, 50, 14, 46], [104, 66, 10, 30], [120, 56, 12, 40], [140, 68, 9, 28]]
      .forEach(([x, y, w, h]) => g.fillRect(x, y, w, h));
    // Neon raflar (platform analizinin bulduğu kenarlar; konumlar 3.2 ile aynı)
    const shelf = (x, y, w, h, col) => {
      g.fillStyle = lin(0, y, 0, y + h, [[0, col], [1, 'rgba(15,23,42,0.85)']]);
      g.beginPath(); g.roundRect(x, y, w, h, 3); g.fill();
      g.fillStyle = col; g.fillRect(x + 2, y, w - 4, 2.5);
      // Raf üstünde birkaç kitap/eşya silüeti (rafın üstünde, düşük kontrast)
      g.fillStyle = 'rgba(226, 232, 240, 0.10)';
      for (let i = 0; i < Math.floor(w / 26); i++) g.fillRect(x + 8 + i * 26, y - 10 - (i % 3) * 3, 8, 10 + (i % 3) * 3);
    };
    shelf(40, 230, 130, 18, '#00f5d4');
    shelf(200, 180, 135, 18, '#ff2e93');
    shelf(340, 130, 115, 18, '#ffd166');
    shelf(90, 115, 140, 18, '#38bdf8');
    shelf(250, 70, 140, 16, '#a855f7');
    return c.toDataURL('image/png');
  }

  c.width = 256 * S; c.height = 256 * S;
  g.scale(S, S);

  if (type === 'cat') {
    g.fillStyle = rad(128, 128, 20, 124, [[0, 'rgba(30,41,59,0.95)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, 256, 256);
    // Pelerin
    g.beginPath(); g.moveTo(70, 130); g.quadraticCurveTo(40, 190, 35, 225); g.lineTo(221, 225); g.quadraticCurveTo(216, 190, 186, 130); g.closePath();
    g.fillStyle = lin(0, 130, 0, 225, [[0, '#ff4fa7'], [1, '#be185d']]); g.fill(); outline(4);
    // Kulaklar (iç kısım pembe)
    g.fillStyle = lin(0, 34, 0, 95, [[0, '#fdba74'], [1, '#ea580c']]);
    g.beginPath(); g.moveTo(68, 95); g.lineTo(54, 34); g.lineTo(110, 68); g.closePath(); g.fill(); outline(4);
    g.beginPath(); g.moveTo(188, 95); g.lineTo(202, 34); g.lineTo(146, 68); g.closePath(); g.fill(); outline(4);
    g.fillStyle = '#fda4af';
    g.beginPath(); g.moveTo(70, 82); g.lineTo(62, 48); g.lineTo(96, 70); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(186, 82); g.lineTo(194, 48); g.lineTo(160, 70); g.closePath(); g.fill();
    // Kafa
    g.beginPath(); g.arc(128, 128, 72, 0, Math.PI * 2);
    g.fillStyle = rad(110, 100, 10, 80, [[0, '#fdba74'], [1, '#ea580c']]); g.fill(); outline(5);
    // Siber vizör
    g.beginPath(); g.roundRect(70, 100, 116, 30, 12);
    g.fillStyle = lin(70, 0, 186, 0, [[0, '#00f5d4'], [1, '#0891b2']]); g.fill(); outline(4);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.roundRect(80, 106, 34, 6, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.roundRect(120, 106, 10, 6, 3); g.fill();
    // Yanaklar
    g.fillStyle = 'rgba(244, 63, 94, 0.35)';
    g.beginPath(); g.ellipse(88, 150, 12, 7, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(168, 150, 12, 7, 0, 0, Math.PI * 2); g.fill();
    // Burun, gülümseme, bıyıklar
    g.fillStyle = '#0f172a'; g.beginPath(); g.moveTo(121, 141); g.lineTo(135, 141); g.lineTo(128, 150); g.closePath(); g.fill();
    g.beginPath(); g.arc(128, 152, 18, 0.25, Math.PI - 0.25); outline(5, '#0f172a');
    [[-1, 146], [-1, 156], [1, 146], [1, 156]].forEach(([d, y]) => {
      g.beginPath(); g.moveTo(128 + d * 30, y); g.lineTo(128 + d * 64, y + (y === 146 ? -6 : 6)); outline(2.5, 'rgba(15,23,42,0.8)');
    });
    // Göğüs amblemi
    g.beginPath(); g.arc(128, 206, 13, 0, Math.PI * 2); g.fillStyle = '#ffd166'; g.fill(); outline(3);
    boltPath(g, 128, 207, 15); g.fillStyle = '#0f172a'; g.fill(); // v2.5.0 şimşek amblemi (vektör)
  } else if (type === 'coffee') {
    g.fillStyle = rad(128, 140, 10, 124, [[0, 'rgba(30,41,59,0.9)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, 256, 256);
    // Kulp
    g.beginPath(); g.arc(184, 140, 30, -Math.PI / 2, Math.PI / 2); g.lineWidth = 24; g.strokeStyle = '#0b1020'; g.stroke();
    g.beginPath(); g.arc(184, 140, 30, -Math.PI / 2, Math.PI / 2); g.lineWidth = 16; g.strokeStyle = '#0ea5e9'; g.stroke();
    // Fincan
    g.beginPath(); g.roundRect(62, 76, 120, 136, 24);
    g.fillStyle = lin(62, 0, 182, 0, [[0, '#7dd3fc'], [0.5, '#38bdf8'], [1, '#0369a1']]); g.fill(); outline(5);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.roundRect(72, 90, 12, 100, 6); g.fill();
    // Kahve yüzeyi
    g.beginPath(); g.ellipse(122, 82, 54, 16, 0, 0, Math.PI * 2);
    g.fillStyle = rad(122, 82, 4, 54, [[0, '#a16207'], [1, '#451a03']]); g.fill(); outline(4);
    g.fillStyle = 'rgba(253, 230, 138, 0.55)'; g.beginPath(); g.ellipse(110, 79, 14, 4, -0.2, 0, Math.PI * 2); g.fill();
    // Buhar
    g.lineCap = 'round';
    [94, 122, 150].forEach((x, i) => {
      g.beginPath(); g.moveTo(x, 58); g.bezierCurveTo(x - 14, 44, x + 12, 34, x + 2, 14 + i * 2);
      g.lineWidth = 9; g.strokeStyle = 'rgba(255, 209, 102, 0.35)'; g.stroke();
      g.lineWidth = 5; g.strokeStyle = '#ffd166'; g.stroke();
    });
    // Sert bakışlı gözler ve kaşlar
    g.fillStyle = '#0f172a';
    g.beginPath(); g.roundRect(84, 122, 28, 16, 5); g.fill();
    g.beginPath(); g.roundRect(132, 122, 28, 16, 5); g.fill();
    g.fillStyle = '#ffd166'; g.beginPath(); g.arc(101, 130, 4.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(149, 130, 4.5, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(82, 112); g.lineTo(112, 119); outline(6, '#0f172a');
    g.beginPath(); g.moveTo(162, 112); g.lineTo(132, 119); outline(6, '#0f172a');
    g.beginPath(); g.moveTo(104, 168); g.quadraticCurveTo(122, 160, 140, 168); outline(5, '#0f172a');
  } else if (type === 'slipper') {
    g.fillStyle = rad(128, 132, 10, 124, [[0, 'rgba(30,41,59,0.9)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, 256, 256);
    g.save(); g.translate(128, 132); g.rotate(-0.22);
    // Hız çizgileri
    g.lineCap = 'round';
    [[-112, -18, 40], [-118, 4, 52], [-110, 24, 36]].forEach(([x, y, l]) => {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - l, y); g.lineWidth = 5; g.strokeStyle = 'rgba(0, 245, 212, 0.55)'; g.stroke();
    });
    // Taban ve iç taban
    g.beginPath(); g.ellipse(0, 0, 94, 46, 0, 0, Math.PI * 2);
    g.fillStyle = lin(0, -46, 0, 46, [[0, '#fb7185'], [1, '#be123c']]); g.fill(); outline(5);
    g.beginPath(); g.ellipse(6, 0, 76, 32, 0, 0, Math.PI * 2);
    g.fillStyle = lin(0, -32, 0, 32, [[0, '#ffe4e6'], [1, '#fda4af']]); g.fill();
    // Dikiş izi
    g.setLineDash([6, 6]); g.beginPath(); g.ellipse(6, 0, 70, 27, 0, 0, Math.PI * 2); outline(2, 'rgba(190, 18, 60, 0.6)'); g.setLineDash([]);
    // Kayış
    g.beginPath(); g.roundRect(-24, -46, 52, 92, 16);
    g.fillStyle = lin(-24, 0, 28, 0, [[0, '#5eead4'], [1, '#0d9488']]); g.fill(); outline(4);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.roundRect(-18, -40, 8, 80, 4); g.fill();
    boltPath(g, 2, 2, 32); g.fillStyle = '#ffd166'; g.fill(); outline(2.5, '#0f172a');
    g.restore();
  } else if (type === 'laser') {
    g.fillStyle = rad(128, 128, 10, 124, [[0, 'rgba(30,41,59,0.85)'], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(0, 0, 256, 256);
    // Kabza
    g.beginPath(); g.roundRect(70, 140, 40, 64, 10);
    g.fillStyle = lin(70, 0, 110, 0, [[0, '#334155'], [1, '#0f172a']]); g.fill(); outline(4);
    // Gövde
    g.beginPath(); g.roundRect(42, 92, 168, 66, 20);
    g.fillStyle = lin(0, 92, 0, 158, [[0, '#475569'], [0.5, '#1e293b'], [1, '#0f172a']]); g.fill(); outline(5);
    // Enerji hücresi
    g.beginPath(); g.roundRect(62, 110, 120, 18, 9);
    g.fillStyle = lin(62, 0, 182, 0, [[0, '#00f5d4'], [1, '#22d3ee']]); g.fill(); outline(3);
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.roundRect(68, 113, 60, 4, 2); g.fill();
    // Namlu halkaları
    g.beginPath(); g.arc(204, 125, 26, 0, Math.PI * 2); g.fillStyle = 'rgba(255, 46, 147, 0.25)'; g.fill();
    g.beginPath(); g.arc(204, 125, 20, 0, Math.PI * 2);
    g.fillStyle = rad(198, 119, 2, 20, [[0, '#ffe4f1'], [0.4, '#ff2e93'], [1, '#9d174d']]); g.fill(); outline(4);
    g.beginPath(); g.arc(204, 125, 9, 0, Math.PI * 2); outline(2.5, 'rgba(255,255,255,0.8)');
    // Vidalar
    g.fillStyle = '#94a3b8'; [[56, 104], [56, 146], [190, 146]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); });
  }
  return c.toDataURL('image/png');
}
export const STARTER_SPRITES = { starter_cat: 'cat', starter_coffee: 'coffee', starter_slipper: 'slipper', starter_map: 'map', starter_weapon: 'laser' };
/* =========================================================================
   6. SNAP STUDIO (CAMERA, BG REMOVAL, BRUSH + UNDO, 6 FILTERS, 5 ACCESSORIES)
   ========================================================================= */
export const studio = {
  role: 'hero',
  filter: 'original',
  accessory: 'none',
  brush: 'none',
  camStream: null,
  facingMode: 'user',
  useTimer: true,
  baseCanvas: document.createElement('canvas'),
  maskCanvas: document.createElement('canvas'),
  undoStack: [],
  hasImage: false,
  drawing: false
};
export function setStudioRole(r) {
  studio.role = r;
  AudioManager.sfx('click');
  document.querySelectorAll('.role-btn').forEach((b) => {
    const a = b.dataset.role === r;
    b.className = `role-btn px-2.5 py-1 rounded-lg ${a ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'text-slate-400'}`;
  });
}
export function setStudioFilter(f) {
  studio.filter = f;
  AudioManager.sfx('click');
  document.querySelectorAll('.filter-btn').forEach((b) => {
    const a = b.dataset.filter === f;
    b.className = `filter-btn py-1 rounded-xl text-[11px] font-bold border ${a ? 'bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200' : 'bg-slate-800/80 border-white/10 text-slate-300'}`;
  });
  renderStudioCanvas();
}
export function setAccessory(acc) {
  studio.accessory = acc;
  AudioManager.sfx('click');
  document.querySelectorAll('.acc-btn').forEach((b) => {
    const a = b.dataset.acc === acc;
    b.className = `acc-btn px-2.5 py-1 rounded-xl text-[11px] font-bold border ${a ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200' : 'bg-slate-800/80 border-white/10 text-slate-300'}`;
  });
  renderStudioCanvas();
}
export function setBrushMode(m) {
  studio.brush = m;
  AudioManager.sfx('click');
  document.querySelectorAll('.brush-btn').forEach((b) => {
    const a = b.dataset.brush === m;
    b.className = `brush-btn px-2 py-1 rounded-lg text-[11px] font-bold bg-slate-800 border ${a ? 'border-cyan-400 text-cyan-200' : 'border-white/10 text-slate-300'}`;
  });
}
export function pushStudioUndo() {
  const snap = studio.maskCanvas.getContext('2d').getImageData(0, 0, studio.maskCanvas.width, studio.maskCanvas.height);
  studio.undoStack.push(snap);
  if (studio.undoStack.length > 10) studio.undoStack.shift();
}
export function undoStudioMask() {
  if (!studio.hasImage || studio.undoStack.length === 0) return;
  const snap = studio.undoStack.pop();
  studio.maskCanvas.getContext('2d').putImageData(snap, 0, 0);
  AudioManager.sfx('click');
  renderStudioCanvas();
}
export function loadImageToStudio(imgEl) {
  const W = 384, H = 384;
  studio.baseCanvas.width = W; studio.baseCanvas.height = H;
  studio.maskCanvas.width = W; studio.maskCanvas.height = H;
  const bg = studio.baseCanvas.getContext('2d');
  bg.clearRect(0, 0, W, H);
  const scale = Math.min(W / imgEl.width, H / imgEl.height);
  const dw = imgEl.width * scale, dh = imgEl.height * scale;
  bg.drawImage(imgEl, (W - dw) / 2, (H - dh) / 2, dw, dh);

  const mg = studio.maskCanvas.getContext('2d');
  mg.fillStyle = '#ffffff';
  mg.fillRect(0, 0, W, H);
  studio.undoStack = [];
  studio.hasImage = true;

  document.getElementById('studioEmpty').classList.add('hidden');
  const sc = document.getElementById('studioCanvas');
  sc.width = W; sc.height = H;
  sc.classList.remove('hidden');
  document.getElementById('analyzeBtn').disabled = false;
  renderStudioCanvas();
}
export function smartRemoveBackground() {
  if (!studio.hasImage) return;
  pushStudioUndo();
  const W = studio.baseCanvas.width, H = studio.baseCanvas.height;
  const imgData = studio.baseCanvas.getContext('2d').getImageData(0, 0, W, H).data;
  const mg = studio.maskCanvas.getContext('2d');
  const maskData = mg.getImageData(0, 0, W, H);
  const tol = Number(document.getElementById('bgTolSlider').value) || 48;

  // Sample 4 corners average color
  const corners = [0, (W - 1) * 4, ((H - 1) * W) * 4, ((H * W) - 1) * 4];
  let cr = 0, cg = 0, cb = 0;
  corners.forEach((idx) => { cr += imgData[idx]; cg += imgData[idx + 1]; cb += imgData[idx + 2]; });
  cr /= 4; cg /= 4; cb /= 4;

  for (let i = 0; i < imgData.length; i += 4) {
    const dist = Math.hypot(imgData[i] - cr, imgData[i + 1] - cg, imgData[i + 2] - cb);
    if (dist < tol * 1.65) {
      maskData.data[i + 3] = 0;
    }
  }
  mg.putImageData(maskData, 0, 0);
  AudioManager.sfx('dash');
  renderStudioCanvas();
  showToast('{i:magic-wand} Arka plan temizlendi!');
}
const scratchCv = {};
function scratch(name, w, h) {
  const c = scratchCv[name] || (scratchCv[name] = document.createElement('canvas'));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else c.getContext('2d').clearRect(0, 0, w, h);
  return c;
}
export function renderStudioCanvas() {
  if (!studio.hasImage) return;
  const sc = document.getElementById('studioCanvas');
  const g = sc.getContext('2d');
  const W = sc.width, H = sc.height;
  g.clearRect(0, 0, W, H);

  // Draw base masked (v2.8.2: ara tuvaller tek kez oluşturulur; fırça her harekette yeni tuval üretmesin)
  const temp = scratch('temp', W, H);
  const tg = temp.getContext('2d');
  tg.drawImage(studio.baseCanvas, 0, 0);
  tg.globalCompositeOperation = 'destination-in';
  tg.drawImage(studio.maskCanvas, 0, 0);
  tg.globalCompositeOperation = 'source-over';

  // Apply 6 Visual Filters
  if (studio.filter === 'pixel') {
    const p = scratch('pixel', 48, 48);
    p.getContext('2d').drawImage(temp, 0, 0, 48, 48);
    g.imageSmoothingEnabled = false;
    g.drawImage(p, 0, 0, W, H);
    g.imageSmoothingEnabled = true;
  } else {
    g.drawImage(temp, 0, 0);
    if (studio.filter !== 'original') {
      const id = g.getImageData(0, 0, W, H);
      const d = id.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 10) continue;
        let r = d[i], gr = d[i + 1], b = d[i + 2];
        if (studio.filter === 'comic') {
          d[i] = Math.round(r / 64) * 64;
          d[i + 1] = Math.round(gr / 64) * 64;
          d[i + 2] = Math.round(b / 64) * 64;
        } else if (studio.filter === 'neon') {
          d[i] = Math.min(255, r * 0.6 + 80);
          d[i + 1] = Math.min(255, gr * 1.25);
          d[i + 2] = Math.min(255, b * 1.5 + 60);
        } else if (studio.filter === 'gold') {
          const lum = 0.3 * r + 0.59 * gr + 0.11 * b;
          d[i] = Math.min(255, lum * 1.35 + 30);
          d[i + 1] = Math.min(255, lum * 1.05 + 10);
          d[i + 2] = Math.min(255, lum * 0.35);
        } else if (studio.filter === 'gameboy') {
          const lum = 0.3 * r + 0.59 * gr + 0.11 * b;
          if (lum < 64) { d[i] = 15; d[i + 1] = 56; d[i + 2] = 15; }
          else if (lum < 128) { d[i] = 48; d[i + 1] = 98; d[i + 2] = 48; }
          else if (lum < 192) { d[i] = 139; d[i + 1] = 172; d[i + 2] = 15; }
          else { d[i] = 155; d[i + 1] = 188; d[i + 2] = 15; }
        }
      }
      g.putImageData(id, 0, 0);
    }
  }

  // Draw Wearable Accessory
  if (studio.accessory === 'glasses') {
    g.fillStyle = '#0f172a';
    g.fillRect(W * 0.25, H * 0.36, W * 0.22, H * 0.1);
    g.fillRect(W * 0.53, H * 0.36, W * 0.22, H * 0.1);
    g.fillRect(W * 0.47, H * 0.39, W * 0.06, H * 0.04);
    g.fillStyle = '#00f5d4';
    g.fillRect(W * 0.28, H * 0.38, W * 0.08, H * 0.03);
    g.fillRect(W * 0.56, H * 0.38, W * 0.08, H * 0.03);
  } else if (studio.accessory === 'crown') {
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.moveTo(W * 0.30, H * 0.24); g.lineTo(W * 0.34, H * 0.08);
    g.lineTo(W * 0.44, H * 0.17); g.lineTo(W * 0.50, H * 0.05);
    g.lineTo(W * 0.56, H * 0.17); g.lineTo(W * 0.66, H * 0.08);
    g.lineTo(W * 0.70, H * 0.24); g.closePath(); g.fill();
    g.fillStyle = '#ff2e93';
    g.beginPath(); g.arc(W * 0.50, H * 0.18, 7, 0, Math.PI * 2); g.fill();
  } else if (studio.accessory === 'aura') {
    g.strokeStyle = '#ff2e93'; g.lineWidth = 10;
    g.beginPath(); g.arc(W / 2, H / 2, W * 0.44, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ffd166'; g.lineWidth = 4;
    g.beginPath(); g.arc(W / 2, H / 2, W * 0.47, 0, Math.PI * 2); g.stroke();
  } else if (studio.accessory === 'visor') {
    g.fillStyle = 'rgba(0, 245, 212, 0.85)';
    g.beginPath(); g.roundRect(W * 0.22, H * 0.34, W * 0.56, H * 0.12, 14); g.fill();
    g.fillStyle = '#ffffff'; g.fillRect(W * 0.27, H * 0.37, W * 0.16, 6);
  } else if (studio.accessory === 'wings') {
    g.fillStyle = 'rgba(248, 250, 252, 0.9)';
    g.beginPath(); g.ellipse(W * 0.14, H * 0.50, 42, 76, -0.35, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(W * 0.86, H * 0.50, 42, 76, 0.35, 0, Math.PI * 2); g.fill();
  }
}
// Stüdyo: fotoğrafı sürükle-bırak ile yükleme
(function initStudioDrop() {
  const dz = document.getElementById('dropZone');
  if (!dz) return;
  const on = () => dz.classList.add('border-cyan-400', 'bg-cyan-500/10');
  const off = () => dz.classList.remove('border-cyan-400', 'bg-cyan-500/10');
  dz.addEventListener('dragenter', (e) => { e.preventDefault(); on(); });
  dz.addEventListener('dragover', (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; on(); });
  dz.addEventListener('dragleave', (e) => { if (!dz.contains(e.relatedTarget)) off(); });
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    off();
    const file = [...(e.dataTransfer?.files || [])].find((f) => !f.type || f.type.startsWith('image/'));
    if (file) loadStudioFile(file);
    else showToast('{i:warning} Bırakılan öğe bir görsel değil.');
  });
})();
// Studio Brush Events
(function initStudioBrush() {
  const sc = document.getElementById('studioCanvas');
  const paint = (e) => {
    if (!studio.drawing || studio.brush === 'none' || !studio.hasImage) return;
    const rect = sc.getBoundingClientRect();
    const pt = e.touches ? e.touches[0] : e;
    const x = ((pt.clientX - rect.left) / rect.width) * sc.width;
    const y = ((pt.clientY - rect.top) / rect.height) * sc.height;
    const r = Number(document.getElementById('brushSizeSlider').value) || 16;
    const mg = studio.maskCanvas.getContext('2d');
    mg.save();
    mg.globalCompositeOperation = studio.brush === 'erase' ? 'destination-out' : 'source-over';
    mg.fillStyle = '#ffffff';
    mg.beginPath(); mg.arc(x, y, r, 0, Math.PI * 2); mg.fill();
    mg.restore();
    renderStudioCanvas();
  };
  sc.addEventListener('pointerdown', (e) => {
    if (studio.brush === 'none' || !studio.hasImage) return;
    pushStudioUndo();
    studio.drawing = true;
    paint(e);
  });
  window.addEventListener('pointermove', paint);
  const end = () => { studio.drawing = false; };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end); // sistem hareketi fırçayı açık bırakmasın
})();
let camReq = 0, countIv = 0;
export async function startCamera() {
  stopCamera();
  const req = camReq;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: studio.facingMode }, audio: false });
    // v2.8.2: izin beklerken stüdyodan çıkıldıysa / yeniden istendiyse geç gelen akış sahipsiz (açık) kalmasın
    if (req !== camReq) { stream.getTracks().forEach((tr) => tr.stop()); return; }
    studio.camStream = stream;
    const v = document.getElementById('cameraVideo');
    v.srcObject = stream;
    v.classList.remove('hidden');
    document.getElementById('studioCanvas').classList.add('hidden');
    document.getElementById('studioEmpty').classList.add('hidden');
    document.getElementById('camBtns').classList.remove('hidden');
  } catch (err) {
    if (req !== camReq) return;
    showToast('{i:warning} Kamera açılamadı, fotoğraf yükleyebilir veya Rastgele Üret kullanabilirsin.');
  }
}
export function stopCamera() {
  camReq++;
  if (countIv) { clearInterval(countIv); countIv = 0; document.getElementById('timerDisplay').classList.add('hidden'); }
  const v = document.getElementById('cameraVideo');
  if (studio.camStream) {
    studio.camStream.getTracks().forEach((t) => t.stop());
    studio.camStream = null;
    v.srcObject = null; // son kareyi ve akışı bellekte tutma
    document.getElementById(studio.hasImage ? 'studioCanvas' : 'studioEmpty').classList.remove('hidden');
  }
  v.classList.add('hidden');
  document.getElementById('camBtns').classList.add('hidden');
}
export function flipCamera() {
  studio.facingMode = studio.facingMode === 'user' ? 'environment' : 'user';
  startCamera();
}
export function toggleCamTimer() {
  studio.useTimer = !studio.useTimer;
  document.getElementById('timerToggleBtn').textContent = `{i:stopwatch} 3sn: ${studio.useTimer ? 'Açık' : 'Kapalı'}`;
}
export function triggerCapture() {
  if (countIv) return; // geri sayım sürüyor
  if (!studio.useTimer) { captureCameraFrame(); return; }
  const td = document.getElementById('timerDisplay');
  const sp = td.querySelector('span');
  let cnt = 3;
  td.classList.remove('hidden');
  sp.textContent = cnt;
  AudioManager.sfx('click');
  countIv = setInterval(() => {
    cnt--;
    if (cnt <= 0) {
      clearInterval(countIv); countIv = 0;
      td.classList.add('hidden');
      captureCameraFrame();
    } else {
      sp.textContent = cnt;
      AudioManager.sfx('click');
    }
  }, 750);
}
export function captureCameraFrame() {
  const v = document.getElementById('cameraVideo');
  if (!v.videoWidth) return;
  const fl = document.getElementById('cameraFlash');
  fl.classList.remove('hidden', 'flash-anim');
  void fl.offsetWidth;
  fl.classList.add('flash-anim');
  AudioManager.sfx('laser');

  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  stopCamera();
  loadImageToStudio(c);     // tuval doğrudan kullanılır (tam çözünürlüklü PNG'ye kodlayıp geri okumadan)
  c.width = c.height = 0;   // tam çözünürlüklü kareyi hemen bırak
}
export function handleStudioFile(e) {
  loadStudioFile(e.target.files?.[0]);
  e.target.value = ''; // aynı dosya tekrar seçilebilsin
}
export function loadStudioFile(file) {
  if (!file) return;
  if (file.type && !file.type.startsWith('image/')) { showToast('{i:warning} Lütfen bir görsel dosyası bırak (PNG, JPG, WEBP...).'); return; }
  stopCamera();
  const reader = new FileReader();
  reader.onload = (ev) => {
    const im = new Image();
    im.onload = () => loadImageToStudio(im);
    im.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}
export function generateQuickPreset() {
  AudioManager.sfx('coin');
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const colors = ['#00f5d4', '#ff2e93', '#ffd166', '#a855f7', '#38bdf8'];
  const col = colors[Math.floor(Math.random() * colors.length)];
  const col2 = colors[Math.floor(Math.random() * colors.length)];
  g.fillStyle = col;
  g.beginPath(); g.roundRect(54, 54, 148, 148, 36); g.fill();
  g.fillStyle = col2;
  g.fillRect(74, 92, 108, 30);
  g.fillStyle = '#070914';
  g.fillRect(88, 100, 22, 14); g.fillRect(146, 100, 22, 14);
  g.strokeStyle = '#070914'; g.lineWidth = 8;
  g.beginPath(); g.arc(128, 152, 26, 0.15, Math.PI - 0.15); g.stroke();
  const im = new Image();
  im.onload = () => loadImageToStudio(im);
  im.src = c.toDataURL('image/png');
}
export async function analyzeAndCreateCard() {
  if (!studio.hasImage) return;
  document.getElementById('scanOverlay').classList.remove('hidden');
  AudioManager.sfx('ulti');
  const dataUrl = document.getElementById('studioCanvas').toDataURL('image/png');

  await new Promise((r) => setTimeout(r, 650));

  const isEn = getLang() === 'en';
  const prefixes = isEn
    ? ['Turbo', 'Cyber', 'Cosmic', 'Mega', 'Neon', 'Bolt', 'Apex']
    : ['Turbo', 'Siber', 'Kozmik', 'Mega', 'Neon', 'Şimşek', 'Efsane'];
  const nouns = isEn
    ? (studio.role === 'map'
      ? ['Room', 'Fortress', 'City', 'Lab', 'Zone']
      : studio.role === 'weapon'
        ? ['Laser', 'Boomerang', 'Plasma', 'Blade', 'Rocket']
        : ['Striker', 'Hero', 'Ninja', 'Captain', 'Legend', 'Knight'])
    : (studio.role === 'map'
      ? ['Oda', 'Kale', 'Şehir', 'Laboratuvar', 'Boyut']
      : studio.role === 'weapon'
        ? ['Lazer', 'Bumerang', 'Plazma', 'Kılıç', 'Füze']
        : ['Savaşçı', 'Kahraman', 'Ninja', 'Kaptan', 'Efsane', 'Şövalye']);
  const elems = isEn
    ? ['{i:high-voltage} Cyber', '{i:fire} Flame', '{i:snowflake} Frost', '{i:tornado} Storm', '{i:milky-way} Cosmic']
    : ['{i:high-voltage} Siber', '{i:fire} Alev', '{i:snowflake} Buz', '{i:tornado} Fırtına', '{i:milky-way} Kozmik'];
  const specials = isEn
    ? ['Neon Supernova', 'Turbo Wave', 'Pixel Shield', 'Thunder Strike', 'Hyper Leap']
    : ['Neon Süpernova', 'Turbo Dalga', 'Piksel Kalkanı', 'Yıldırım Darbesi', 'Hiper Sıçrama'];
  const quotes = isEn
    ? [
      'I make the rules on this track!',
      'Straight out of the photo to set a new record!',
      'Blink and you will miss me!',
      'High voltage, zero hesitation!'
    ]
    : [
      'Bu pistte kuralları ben koyarım!',
      'Fotoğraftan çıktım, rekor kırmaya geldim!',
      'Göz kırparsan beni kaçırırsın!',
      'Yüksek voltaj, tam gaz!'
    ];

  const cardMeta = {
    name: `${prefixes[Math.floor(Math.random() * prefixes.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`,
    element: elems[Math.floor(Math.random() * elems.length)],
    special: specials[Math.floor(Math.random() * specials.length)],
    quote: quotes[Math.floor(Math.random() * quotes.length)],
    atk: 72 + Math.floor(Math.random() * 25),
    def: 65 + Math.floor(Math.random() * 25),
    spd: 68 + Math.floor(Math.random() * 27)
  };

  const rarities = ['NADİR', 'EPİK', 'EFSANEVİ'];
  const rarity = rarities[Math.floor(Math.random() * rarities.length)];
  const newCard = {
    id: 'card_' + Date.now(),
    role: studio.role,
    name: cardMeta.name,
    rarity,
    element: cardMeta.element,
    atk: cardMeta.atk,
    def: cardMeta.def,
    spd: cardMeta.spd,
    lvl: 1,
    xp: 0,
    img: dataUrl,
    special: cardMeta.special,
    quote: cardMeta.quote,
    custom: true
  };

  state.cards.unshift(newCard);
  getCardImage(newCard);
  if (newCard.role === 'hero') state.activeHeroId = newCard.id;
  if (newCard.role === 'map') state.activeMapId = newCard.id;
  if (newCard.role === 'weapon') state.activeWeaponId = newCard.id;

  progressQuest('q_studio', 1);
  saveState();
  document.getElementById('scanOverlay').classList.add('hidden');
  AudioManager.sfx('win');
  showToast(t(`{i:sparkles} ${newCard.name} (${newCard.rarity}) koleksiyona eklendi!`, `{i:sparkles} ${newCard.name} added to your collection!`));
  renderStudioSide();
  updateTopHud();
}
export function renderStudioSide() {
  const hero = getActiveHero();
  document.getElementById('studioActiveCardSlot').innerHTML = renderHoloCardHTML(hero, false);
  bindHoloTilt();
  const grid = document.getElementById('studioPresetGrid');
  grid.innerHTML = state.cards.slice(0, 8).map((c) => `
    <button data-action="selectCard" data-args='["${c.id}"]' class="p-1.5 rounded-xl bg-slate-900/90 border ${
      (c.id === state.activeHeroId || c.id === state.activeMapId || c.id === state.activeWeaponId) ? 'border-[#00f5d4]' : 'border-white/10'
    } hover:border-cyan-300 transition text-center">
      <img src="${c.img}" class="w-12 h-12 mx-auto object-contain rounded-lg bg-slate-950" />
      <div class="text-[10px] font-bold text-slate-200 leading-tight mt-1" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere">${c.name}</div>
    </button>`).join('');
}
export async function buildCardCanvas(c) {
  if (!c) return null;
  await whenImageReady(getCardImage(c));
  await preloadIcons([...iconIdsIn(c.element), 'high-voltage']);
  const cv = document.createElement('canvas');
  cv.width = 420; cv.height = 580;
  const g = cv.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 420, 580);
  bg.addColorStop(0, '#0a0d14'); bg.addColorStop(1, '#1a2035');
  g.fillStyle = bg; g.fillRect(0, 0, 420, 580);
  g.strokeStyle = '#f59e0b'; g.lineWidth = 8; g.strokeRect(12, 12, 396, 556);
  g.fillStyle = '#fbbf24'; g.font = 'bold 20px Outfit'; drawText(g, `${c.rarity} • ${c.element}`, 34, 54);
  const im = getCardImage(c);
  if (im && im.complete) g.drawImage(im, 60, 80, 300, 300);
  g.fillStyle = '#ffffff'; g.font = '900 30px Outfit'; drawText(g, c.name, 34, 425);
  g.fillStyle = '#38bdf8'; g.font = 'bold 18px Outfit'; drawText(g, `{i:high-voltage} ${c.special}`, 34, 460);
  g.fillStyle = '#cbd5e1'; g.font = 'bold 18px Outfit'; g.fillText(`ATK ${c.atk}   DEF ${c.def}   SPD ${c.spd}`, 34, 510);
  g.fillStyle = '#94a3b8'; g.font = '14px Outfit'; g.fillText('SnapArcade • RedCake Studio', 34, 548);
  return cv;
}
export async function exportCardPNG(id) {
  const c = state.cards.find((x) => x.id === id);
  const cv = await buildCardCanvas(c);
  if (!cv) return;
  const a = document.createElement('a');
  a.download = `${c.name.replace(/\s+/g, '_')}_SnapArcade.png`;
  a.href = cv.toDataURL('image/png');
  a.click();
  AudioManager.sfx('coin');
  showToast(t('{i:inbox-tray} Kart PNG olarak indirildi!', '{i:inbox-tray} Card downloaded as PNG!'));
}
/* =========================================================================
   8. FÜZYON LAB
   ========================================================================= */
export function renderFusionLab() {
  const heroes = state.cards.filter((c) => c.role === 'hero');
  const s1 = document.getElementById('fusSel1');
  const s2 = document.getElementById('fusSel2');
  const opts = heroes.map((h) => `<option value="${h.id}">${h.name} (${h.rarity})</option>`).join('');
  s1.innerHTML = opts; s2.innerHTML = opts;
  if (heroes.length > 1) s2.selectedIndex = 1;
  const cores = state.fusionCores || 0;
  document.getElementById('fuseBtn').textContent = cores > 0 ? `{i:high-voltage} FÜZYON ({i:dna} Çekirdek: ${cores})` : '{i:high-voltage} FÜZYONU BAŞLAT!';
  updateFusionPreview();
}
export function updateFusionPreview() {
  const h1 = state.cards.find((c) => c.id === document.getElementById('fusSel1').value);
  const h2 = state.cards.find((c) => c.id === document.getElementById('fusSel2').value);
  if (h1) document.getElementById('fusImg1').src = h1.img;
  if (h2) document.getElementById('fusImg2').src = h2.img;
}
export function runFusion() {
  const id1 = document.getElementById('fusSel1').value;
  const id2 = document.getElementById('fusSel2').value;
  if (!id1 || !id2 || id1 === id2) { showToast('{i:warning} Lütfen 2 farklı kahraman seç!'); return; }
  // Füzyon Çekirdeği (Dükkan kapsülü) varsa altın yerine harcanır ve yeni karta +5 istatistik verir
  const useCore = (state.fusionCores || 0) > 0;
  const cost = useCore || state.fusionsDone === 0 ? 0 : 50;
  if (state.gold < cost) { showToast('{i:coin} Yeterli Altın yok (50 Altın gerekli)!'); return; }
  if (useCore) state.fusionCores--;
  const coreBonus = useCore ? 5 : 0;

  const h1 = state.cards.find((c) => c.id === id1);
  const h2 = state.cards.find((c) => c.id === id2);
  state.gold -= cost;
  state.fusionsDone++;

  const vortex = document.getElementById('fusionVortex');
  vortex.classList.add('vortex-spin');
  AudioManager.sfx('fusion');

  const im1 = getCardImage(h1), im2 = getCardImage(h2);
  const imagesReady = Promise.all([whenImageReady(im1), whenImageReady(im2)]);
  setTimeout(async () => {
    await imagesReady; // görseller hazır değilse füzyon kartı yarım çizilmesin
    vortex.classList.remove('vortex-spin');
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const g = cv.getContext('2d');
    const bg = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    bg.addColorStop(0, 'rgba(0,245,212,0.55)');
    bg.addColorStop(0.6, 'rgba(255,46,147,0.45)');
    bg.addColorStop(1, 'rgba(7,9,20,0)');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    if (im1 && im1.complete) { g.save(); g.beginPath(); g.rect(0, 0, 128, 256); g.clip(); g.drawImage(im1, 16, 16, 224, 224); g.restore(); }
    if (im2 && im2.complete) { g.save(); g.beginPath(); g.rect(128, 0, 128, 256); g.clip(); g.drawImage(im2, 16, 16, 224, 224); g.restore(); }
    g.strokeStyle = '#ffd166'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(128, 18); g.lineTo(128, 238); g.stroke();

    const n1 = h1.name.split(' ')[0];
    const n2 = h2.name.split(' ').slice(-1)[0];
    const fused = {
      id: 'fus_' + Date.now(),
      role: 'hero',
      name: `${n1}-${n2} Prime`,
      rarity: 'MİTİK',
      element: '{i:milky-way} Füzyon',
      atk: Math.min(99, Math.round((h1.atk + h2.atk) / 2) + 8 + coreBonus),
      def: Math.min(99, Math.round((h1.def + h2.def) / 2) + 8 + coreBonus),
      spd: Math.min(99, Math.round((h1.spd + h2.spd) / 2) + 8 + coreBonus),
      lvl: 1, xp: 0,
      img: cv.toDataURL('image/png'),
      special: `${h1.special.split(' ')[0]} + ${h2.special.split(' ').slice(-1)[0]}`,
      quote: 'İki efsane tek bedende birleşti!',
      custom: true
    };
    state.cards.unshift(fused);
    getCardImage(fused);
    state.activeHeroId = fused.id;
    progressQuest('q_fusion', 1);
    saveState();
    updateTopHud();
    renderFusionLab();
    document.getElementById('fusionResultSlot').innerHTML = renderHoloCardHTML(fused, false);
    bindHoloTilt();
    showToast(`{i:dna} MİTİK ${fused.name} oluşturuldu!${coreBonus ? ' (Füzyon Çekirdeği: +5 istatistik)' : ''}`);
  }, 950);
}
/* =========================================================================
   10. GAME MODE 1: FOTOĞRAF PARKURU (SNAP-TO-PLATFORMER)
   ========================================================================= */
/* 3.0'dan geri getirildi: harita fotoğrafını 96x60'a küçültüp dikey Sobel gradyanıyla
   yatay kenarları (raf, masa kenarı, kitap sırtı...) bulur. Normalleştirilmiş (0..1) segment döndürür.
   Parkur başlarken yalnızca BİR kez çağrılır; 96x60 = 5760 piksel, ~1 ms sürer. */
export function extractSobelPlatforms(img) {
  const sw = 96, sh = 60, off = document.createElement('canvas');
  off.width = sw; off.height = sh;
  const g = off.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, sw, sh);
  const d = g.getImageData(0, 0, sw, sh).data;
  const lum = (x, y) => { const i = (y * sw + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const segs = [];
  for (let y = 2; y < sh - 2; y++) {
    let start = -1;
    for (let x = 1; x < sw - 1; x++) {
      const gy = Math.abs((lum(x - 1, y - 1) + 2 * lum(x, y - 1) + lum(x + 1, y - 1)) - (lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1))) / 4;
      const edge = gy > 22;
      if (edge && start === -1) start = x;
      if ((!edge || x === sw - 2) && start !== -1) {
        const end = edge ? x + 1 : x;
        if (end - start >= 7) {
          // Renk kenarın hemen altından (nesnenin içinden) örneklenir
          const mid = (Math.min(sh - 1, y + 2) * sw + Math.floor((start + end) / 2)) * 4;
          // y+1: kenar, ilk yakalandığı satırın bir altında (nesnenin üst sınırında) başlar
          segs.push({ x0: start / sw, x1: end / sw, y: (y + 1) / sh, rgb: [d[mid], d[mid + 1], d[mid + 2]] });
        }
        start = -1;
      }
    }
  }
  return segs;
}
