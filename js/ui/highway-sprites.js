/* SnapArcade AI — ui/highway-sprites.js (v2.7.0)
 * Turbo Otoyol ortak 2x gerçekçi sprite üreticisi:
 *  - Oyun (js/games/highway.js) ve Otoyol Garajı (js/ui/highway-garage.js) aynı 2x çizimleri paylaşır
 *  - 6 sürülebilir araç (Yarış Kırmızısı GT, Drift Coupe, Polis Interceptor, BearCat 4x4 SWAT SUV, 6x4 Kargo, TİTAN Tır)
 *  - 10 trafik / olay nesnesi (Sedan, Coupe, SUV, İstanbul Sarı Taksi, Van, Tır, Polis, Zırhlı Para Aracı, Barikat, Rampa)
 *  - 3 Boss (TİTAN Zırhlı Tır, 6x6 BearCat XL SWAT Müdahale Aracı, Saldırı Helikopteri + ayrı döner pervane)
 *  - Tek parça önbellekli 240 px otoyol karo katmanı (titremesiz 60/90/120 Hz akış, bulanıklık filtresi yok)
 */
const TAU = Math.PI * 2;
const LANES = 4;

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

function makeCanvas(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  fn(g, w, h);
  return c;
}

export const GT_SKIN_PAINTS = {
  default: { bodyA: '#ef4444', bodyB: '#b91c1c', bodyC: '#7f1d1d', stripe: '#f8fafc', under: 'rgba(239,68,68,0.24)' },
  mech:    { bodyA: '#334155', bodyB: '#1e293b', bodyC: '#0f172a', stripe: '#ef4444', under: 'rgba(239,68,68,0.26)' },
  phantom: { bodyA: '#2563eb', bodyB: '#1d4ed8', bodyC: '#172554', stripe: '#38bdf8', under: 'rgba(56,189,248,0.28)' },
  gold:    { bodyA: '#fde047', bodyB: '#f59e0b', bodyC: '#92400e', stripe: '#0f172a', under: 'rgba(251,191,36,0.32)' }
};

export const TRAFFIC_SPECS = {
  sedan:     { w: 42, h: 78, spd: 0.56, hp: 1, pts: 45, cols: [['#cbd5e1', '#64748b'], ['#334155', '#0f172a'], ['#1e3a8a', '#172554'], ['#e2e8f0', '#94a3b8']] },
  coupe:     { w: 41, h: 76, spd: 0.66, hp: 1, pts: 55, cols: [['#f59e0b', '#b45309'], ['#10b981', '#047857'], ['#3b82f6', '#1d4ed8'], ['#e11d48', '#881337']] },
  suv:       { w: 46, h: 86, spd: 0.52, hp: 2, pts: 60, cols: [['#475569', '#1e293b'], ['#3f6212', '#1a2e05'], ['#78716c', '#292524'], ['#1e293b', '#020617']] },
  taxi:      { w: 42, h: 80, spd: 0.58, hp: 1, pts: 65, cols: [['#facc15', '#ca8a04']] },
  van:       { w: 46, h: 92, spd: 0.48, hp: 2, pts: 60, cols: [['#f1f5f9', '#94a3b8'], ['#94a3b8', '#475569']] },
  truck:     { w: 50, h: 132, spd: 0.38, hp: 3, pts: 95, cols: [['#dc2626', '#475569'], ['#2563eb', '#334155'], ['#059669', '#334155']] },
  police:    { w: 43, h: 82, spd: 0.72, hp: 2, pts: 90, cols: [['#0f172a', '#f8fafc']] },
  cashvan:   { w: 48, h: 94, spd: 0.45, hp: 4, pts: 180, cols: [['#eab308', '#1e293b']] },
  barricade: { w: 54, h: 28, spd: 0.0,  hp: 1, pts: 80, cols: [['#f59e0b', '#111827']] },
  ramp:      { w: 54, h: 66, spd: 0.0,  hp: 99, pts: 100, cols: [['#38bdf8', '#0f172a']] }
};

function drawTires(g, coords, tw, th) {
  g.fillStyle = '#090b10';
  for (let i = 0; i < coords.length; i++) {
    const [x, y] = coords[i];
    rrect(g, x - tw / 2, y - th / 2, tw, th, 2.5);
    g.fill();
    g.fillStyle = '#1e293b';
    g.fillRect(x - tw / 2 + 1, y - th / 2 + 3, tw - 2, 1.4);
    g.fillRect(x - tw / 2 + 1, y + th / 2 - 4.4, tw - 2, 1.4);
    g.fillStyle = '#090b10';
  }
}

function drawWindshield(g, x, y, w, h, r) {
  const gl = g.createLinearGradient(x, y, x + w, y + h);
  gl.addColorStop(0, '#090d16');
  gl.addColorStop(0.45, '#1e293b');
  gl.addColorStop(0.56, '#475569');
  gl.addColorStop(1, '#0b101d');
  g.fillStyle = gl;
  rrect(g, x, y, w, h, r);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath();
  g.moveTo(x + 3, y + 1); g.lineTo(x + w * 0.38, y + 1);
  g.lineTo(x + w * 0.20, y + h - 1); g.lineTo(x + 1, y + h - 1);
  g.closePath(); g.fill();
}

const playerSprCache = new Map();
const previewUrlCache = new Map();

export function getPlayerVehicleSprite(id, skin = 'default') {
  const key = id === 'gt' ? `gt:${skin}` : id;
  if (playerSprCache.has(key)) return playerSprCache.get(key);
  const c = buildPlayerVehicleSprite(id, skin);
  playerSprCache.set(key, c);
  return c;
}

export function getVehiclePreviewUrl(id, skin = 'default') {
  const key = id === 'gt' ? `gt:${skin}` : id;
  if (previewUrlCache.has(key)) return previewUrlCache.get(key);
  const spr = getPlayerVehicleSprite(id, skin);
  const url = spr.toDataURL('image/png');
  previewUrlCache.set(key, url);
  return url;
}

function buildPlayerVehicleSprite(id, skin = 'default') {
  const S = 2;
  if (id === 'gt') {
    const paint = GT_SKIN_PAINTS[skin] || GT_SKIN_PAINTS.default;
    const W = 54, H = 98, cx = W / 2;
    return makeCanvas(W * S, H * S, (g) => {
      g.scale(S, S);
      g.fillStyle = 'rgba(0,0,0,0.44)'; rrect(g, 5, 8, W - 10, H - 10, 12); g.fill();
      drawTires(g, [[5, 25], [W - 5, 25], [5, H - 24], [W - 5, H - 24]], 6, 17);
      g.fillStyle = '#0f172a';
      rrect(g, 9, 3, W - 18, 10, 4); g.fill();
      rrect(g, 10, H - 10, W - 20, 8, 3); g.fill();
      const gr = g.createLinearGradient(6, 0, W - 6, 0);
      gr.addColorStop(0, paint.bodyC); gr.addColorStop(0.24, paint.bodyA);
      gr.addColorStop(0.5, paint.bodyA); gr.addColorStop(0.76, paint.bodyB); gr.addColorStop(1, paint.bodyC);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(cx - 14, 6); g.quadraticCurveTo(cx, 2, cx + 14, 6);
      g.lineTo(W - 6, 19); g.lineTo(W - 5, H - 14);
      g.quadraticCurveTo(W - 6, H - 5, cx + 15, H - 4);
      g.lineTo(cx - 15, H - 4); g.quadraticCurveTo(6, H - 5, 5, H - 14);
      g.lineTo(6, 19); g.closePath(); g.fill();
      g.fillStyle = paint.stripe; g.globalAlpha = 0.88;
      g.fillRect(cx - 4.2, 6, 2.8, H - 13); g.fillRect(cx + 1.4, 6, 2.8, H - 13);
      g.globalAlpha = 1;
      g.fillStyle = '#0f172a'; rrect(g, cx - 7, 16, 14, 10, 3); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 0.9;
      g.beginPath(); g.moveTo(cx - 5, 19.5); g.lineTo(cx + 5, 19.5); g.moveTo(cx - 5, 22.5); g.lineTo(cx + 5, 22.5); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.34)'; g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(10, 15); g.lineTo(9, 36); g.moveTo(W - 10, 15); g.lineTo(W - 9, 36);
      g.moveTo(9, 61); g.lineTo(9, 83); g.moveTo(W - 9, 61); g.lineTo(W - 9, 83);
      g.stroke();
      drawWindshield(g, cx - 13, 30, 26, 17, 5);
      g.fillStyle = paint.bodyB; rrect(g, cx - 10, 47, 20, 17, 4); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(cx - 8, 49, 16, 3);
      g.fillStyle = '#0c111d'; rrect(g, cx - 10, 65, 20, 14, 3); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.16)';
      for (let y = 68; y <= 76; y += 3) g.fillRect(cx - 7, y, 14, 1.2);
      g.fillStyle = paint.bodyA; rrect(g, 3, 37, 5, 4, 1.5); g.fill(); rrect(g, W - 8, 37, 5, 4, 1.5); g.fill();
      g.fillStyle = '#090d16'; rrect(g, 6, H - 15, W - 12, 6, 2); g.fill();
      g.fillStyle = paint.bodyA; g.fillRect(5, H - 16, 3, 8); g.fillRect(W - 8, H - 16, 3, 8);
      g.fillStyle = '#fef9c3'; rrect(g, 9, 8, 9, 3.6, 1.5); g.fill(); rrect(g, W - 18, 8, 9, 3.6, 1.5); g.fill();
      g.fillStyle = '#ef4444'; rrect(g, 10, H - 7.5, W - 20, 3, 1.5); g.fill();
      g.fillStyle = '#fca5a5'; g.fillRect(12, H - 6.8, W - 24, 1.2);
      g.fillStyle = '#94a3b8'; g.fillRect(cx - 8, H - 4, 4, 3); g.fillRect(cx + 4, H - 4, 4, 3);
    });
  }

  if (id === 'drift') {
    const W = 54, H = 94;
    return makeCanvas(W * S, H * S, (g) => {
      g.scale(S, S);
      g.fillStyle = 'rgba(0,0,0,0.44)'; rrect(g, 5, 7, W - 10, H - 9, 10); g.fill();
      drawTires(g, [[5, 24], [W - 5, 24], [5, H - 22], [W - 5, H - 22]], 6, 16);
      const gr = g.createLinearGradient(6, 0, W - 6, 0);
      gr.addColorStop(0, '#0e7490'); gr.addColorStop(0.25, '#06b6d4'); gr.addColorStop(0.5, '#22d3ee'); gr.addColorStop(0.75, '#0891b2'); gr.addColorStop(1, '#164e63');
      g.fillStyle = gr; rrect(g, 6, 5, W - 12, H - 10, 10); g.fill();
      g.fillStyle = '#0f172a'; rrect(g, 11, 10, W - 22, 20, 4); g.fill();
      g.fillStyle = '#f59e0b'; g.fillRect(8, 12, 3, H - 24); g.fillRect(W - 11, 12, 3, H - 24);
      drawWindshield(g, 12, 31, W - 24, 15, 4);
      g.fillStyle = '#0891b2'; rrect(g, 13, 47, W - 26, 18, 4); g.fill();
      g.fillStyle = '#0f172a'; rrect(g, 13, 66, W - 26, 10, 3); g.fill();
      g.fillStyle = '#090d16'; rrect(g, 4, H - 13, W - 8, 5, 2); g.fill();
      g.fillStyle = '#f59e0b'; g.fillRect(4, H - 14, 3, 7); g.fillRect(W - 7, H - 14, 3, 7);
      g.fillStyle = '#fef08a'; rrect(g, 9, 6, 9, 3.5, 1.5); g.fill(); rrect(g, W - 18, 6, 9, 3.5, 1.5); g.fill();
      g.fillStyle = '#ef4444'; rrect(g, 9, H - 7, 11, 3, 1.2); g.fill(); rrect(g, W - 20, H - 7, 11, 3, 1.2); g.fill();
    });
  }

  if (id === 'police_car') {
    const W = 54, H = 96, cx = W / 2;
    return makeCanvas(W * S, H * S, (g) => {
      g.scale(S, S);
      g.fillStyle = 'rgba(0,0,0,0.44)'; rrect(g, 5, 7, W - 10, H - 9, 10); g.fill();
      drawTires(g, [[5, 25], [W - 5, 25], [5, H - 23], [W - 5, H - 23]], 6, 16);
      g.fillStyle = '#1e293b'; rrect(g, 10, 2, W - 20, 6, 2); g.fill();
      g.fillStyle = '#64748b'; g.fillRect(15, 2, 3, 6); g.fillRect(W - 18, 2, 3, 6);
      const gr = g.createLinearGradient(6, 0, W - 6, 0);
      gr.addColorStop(0, '#020617'); gr.addColorStop(0.5, '#1e293b'); gr.addColorStop(1, '#020617');
      g.fillStyle = gr; rrect(g, 6, 6, W - 12, H - 11, 10); g.fill();
      g.fillStyle = '#f8fafc'; g.fillRect(7, 29, W - 14, 38);
      g.fillStyle = '#3b82f6'; g.fillRect(7, 30, 3, 36); g.fillRect(W - 10, 30, 3, 36);
      drawWindshield(g, 11, 27, W - 22, 15, 4);
      g.fillStyle = '#e2e8f0'; rrect(g, 12, 43, W - 24, 23, 3); g.fill();
      g.fillStyle = '#0f172a'; rrect(g, 11, 48, W - 22, 6, 2); g.fill();
      g.fillStyle = '#ef4444'; g.fillRect(12, 49, 11, 4);
      g.fillStyle = '#f8fafc'; g.fillRect(cx - 2.5, 49, 5, 4);
      g.fillStyle = '#3b82f6'; g.fillRect(cx + 3, 49, 11, 4);
      g.fillStyle = '#0f172a'; g.font = '900 7px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('POLİS', cx, 63);
      g.fillStyle = '#0f172a'; rrect(g, 12, 67, W - 24, 11, 3); g.fill();
      g.fillStyle = '#fef9c3'; rrect(g, 9, 8, 9, 3.5, 1.2); g.fill(); rrect(g, W - 18, 8, 9, 3.5, 1.2); g.fill();
      g.fillStyle = '#ef4444'; rrect(g, 9, H - 8, 12, 3.2, 1.2); g.fill(); rrect(g, W - 21, H - 8, 12, 3.2, 1.2); g.fill();
    });
  }

  if (id === 'swat') {
    const W = 60, H = 108, cx = W / 2, cy = H / 2;
    return makeCanvas(W * S, H * S, (g) => {
      g.scale(S, S); g.translate(cx, cy);
      g.fillStyle = 'rgba(0,0,0,0.48)'; rrect(g, -25, -48, 50, 98, 8); g.fill();
      drawTires(g, [[-23.5, -28], [23.5, -28], [-23.5, 27], [23.5, 27]], 8, 18);
      g.fillStyle = '#0b0f18'; g.fillRect(-25, -14, 4, 30); g.fillRect(21, -14, 4, 30);
      g.fillStyle = '#1e2532'; g.fillRect(-26, -21, 5, 4.5); g.fillRect(21, -21, 5, 4.5);
      g.fillStyle = '#090d16'; rrect(g, -22, -50, 44, 7, 2); g.fill();
      g.fillStyle = '#475569'; g.fillRect(-15, -50, 3.5, 8); g.fillRect(11.5, -50, 3.5, 8);
      g.fillStyle = '#94a3b8'; g.fillRect(-19, -49, 2.5, 3); g.fillRect(16.5, -49, 2.5, 3);
      g.fillStyle = '#1e293b'; g.fillRect(-9, -48, 18, 4);
      const bg = g.createLinearGradient(-23, 0, 23, 0);
      bg.addColorStop(0, '#131822'); bg.addColorStop(0.22, '#242d3d'); bg.addColorStop(0.5, '#334056');
      bg.addColorStop(0.78, '#242d3d'); bg.addColorStop(1, '#131822');
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(-17, -45); g.lineTo(17, -45); g.lineTo(22.5, -37); g.lineTo(22.5, 42);
      g.lineTo(18, 46); g.lineTo(-18, 46); g.lineTo(-22.5, 42); g.lineTo(-22.5, -37);
      g.closePath(); g.fill();
      g.fillStyle = '#1b2230'; rrect(g, -16, -42, 32, 17, 3); g.fill();
      g.fillStyle = '#0b0f18';
      for (let vy = -39; vy <= -31; vy += 4) { g.fillRect(-11, vy, 8, 2); g.fillRect(3, vy, 8, 2); }
      g.strokeStyle = '#0a0e17'; g.lineWidth = 1.3; g.strokeRect(-20, -43, 40, 86);
      g.beginPath(); g.moveTo(-22, -10); g.lineTo(22, -10); g.moveTo(-22, 22); g.lineTo(22, 22); g.stroke();
      g.fillStyle = '#94a3b8';
      for (let ry = -40; ry <= 40; ry += 16) { g.fillRect(-20.5, ry, 1.8, 1.8); g.fillRect(18.7, ry, 1.8, 1.8); }
      g.fillStyle = '#0b0f18'; g.fillRect(-17.5, -25, 35, 13);
      drawWindshield(g, -16, -23.5, 14.5, 10, 2);
      drawWindshield(g, 1.5, -23.5, 14.5, 10, 2);
      g.strokeStyle = '#cbd5e1'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-13, -14.5); g.lineTo(-5, -18.5); g.moveTo(4, -14.5); g.lineTo(12, -18.5); g.stroke();
      g.fillStyle = '#1e2532'; g.fillRect(-17, -11, 34, 50);
      g.fillStyle = '#090d16'; g.fillRect(-14, -9, 28, 4.5);
      g.fillStyle = '#ef4444'; g.fillRect(-13, -8.5, 10, 3.5);
      g.fillStyle = '#e2e8f0'; g.fillRect(-3, -8.5, 6, 3.5);
      g.fillStyle = '#38bdf8'; g.fillRect(3, -8.5, 10, 3.5);
      g.fillStyle = '#f8fafc'; g.font = '900 10px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('SWAT', 0, 6);
      g.fillStyle = '#2c3648'; g.beginPath(); g.arc(0, 19, 8.5, 0, TAU); g.fill();
      g.strokeStyle = '#64748b'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#0f172a'; g.fillRect(-3, 9.5, 6, 3);
      g.strokeStyle = '#475569'; g.lineWidth = 1.2; g.strokeRect(-14, 30, 28, 8);
      g.fillStyle = '#090d16'; g.fillRect(-13, 35, 1.8, 12); g.fillRect(11.2, 35, 1.8, 12);
      g.strokeStyle = '#090d16'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 39); g.lineTo(0, 46); g.stroke();
      g.fillStyle = '#0f172a'; g.fillRect(-20, 45, 40, 3);
      g.fillStyle = '#fef9c3'; g.fillRect(-17, -44.5, 4.5, 3); g.fillRect(-11.5, -44.5, 4, 3);
      g.fillRect(7.5, -44.5, 4, 3); g.fillRect(12.5, -44.5, 4.5, 3);
      g.fillStyle = '#ef4444'; g.fillRect(-18, 43, 9, 2.8); g.fillRect(9, 43, 9, 2.8);
    });
  }

  if (id === 'cargo') {
    const W = 58, H = 118;
    return makeCanvas(W * S, H * S, (g) => {
      g.scale(S, S);
      g.fillStyle = 'rgba(0,0,0,0.46)'; rrect(g, 5, 7, W - 10, H - 9, 8); g.fill();
      drawTires(g, [[5, 22], [W - 5, 22], [5, H - 36], [W - 5, H - 36], [5, H - 18], [W - 5, H - 18]], 6.5, 15);
      const cabG = g.createLinearGradient(7, 0, W - 7, 0);
      cabG.addColorStop(0, '#9a3412'); cabG.addColorStop(0.25, '#ea580c'); cabG.addColorStop(0.75, '#f97316'); cabG.addColorStop(1, '#7c2d12');
      g.fillStyle = cabG; rrect(g, 7, 5, W - 14, 36, 7); g.fill();
      drawWindshield(g, 11, 12, W - 22, 11, 3);
      g.fillStyle = '#f8fafc'; g.fillRect(14, 26, W - 28, 10);
      g.fillStyle = '#0f172a'; g.fillRect(13, 40, W - 26, 6);
      const trG = g.createLinearGradient(5, 0, W - 5, 0);
      trG.addColorStop(0, '#475569'); trG.addColorStop(0.22, '#cbd5e1'); trG.addColorStop(0.78, '#94a3b8'); trG.addColorStop(1, '#334155');
      g.fillStyle = trG; rrect(g, 5, 45, W - 10, H - 51, 4); g.fill();
      g.strokeStyle = 'rgba(15,23,42,0.22)'; g.lineWidth = 1.2;
      for (let y = 54; y < H - 10; y += 9) { g.beginPath(); g.moveTo(7, y); g.lineTo(W - 7, y); g.stroke(); }
      g.fillStyle = '#f97316'; g.fillRect(6, 48, 4, H - 58); g.fillRect(W - 10, 48, 4, H - 58);
      g.fillStyle = '#fef9c3'; g.fillRect(10, 6, 8, 3.2); g.fillRect(W - 18, 6, 8, 3.2);
      g.fillStyle = '#ef4444'; g.fillRect(8, H - 8, 12, 3.5); g.fillRect(W - 20, H - 8, 12, 3.5);
    });
  }

  const W = 62, H = 124, cx = W / 2;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    g.fillStyle = 'rgba(0,0,0,0.52)'; rrect(g, 5, 7, W - 10, H - 9, 9); g.fill();
    drawTires(g, [[5, 24], [W - 5, 24], [5, H - 38], [W - 5, H - 38], [5, H - 18], [W - 5, H - 18]], 7, 16);
    g.fillStyle = '#475569';
    g.beginPath(); g.moveTo(10, 10); g.lineTo(cx, 2); g.lineTo(W - 10, 10); g.lineTo(W - 8, 14); g.lineTo(8, 14); g.closePath(); g.fill();
    const gr = g.createLinearGradient(6, 0, W - 6, 0);
    gr.addColorStop(0, '#111827'); gr.addColorStop(0.25, '#334155'); gr.addColorStop(0.5, '#475569'); gr.addColorStop(0.75, '#334155'); gr.addColorStop(1, '#111827');
    g.fillStyle = gr; rrect(g, 6, 10, W - 12, H - 16, 7); g.fill();
    g.fillStyle = '#dc2626'; g.fillRect(9, 14, 4, H - 24); g.fillRect(W - 13, 14, 4, H - 24);
    drawWindshield(g, 15, 18, W - 30, 10, 2.5);
    g.fillStyle = '#0f172a'; rrect(g, 16, 36, W - 32, 34, 4); g.fill();
    g.fillStyle = '#ef4444';
    for (let y = 42; y <= 62; y += 6) g.fillRect(20, y, W - 40, 2.6);
    for (const tx of [19, W - 19]) {
      g.fillStyle = '#1e293b'; g.beginPath(); g.arc(tx, 86, 8, 0, TAU); g.fill();
      g.strokeStyle = '#f59e0b'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = '#94a3b8'; g.fillRect(tx - 2, 70, 4, 14);
    }
    g.fillStyle = '#fef08a'; g.fillRect(11, 11, 7, 3); g.fillRect(W - 18, 11, 7, 3);
    g.fillStyle = '#f43f5e'; g.fillRect(11, H - 9, 14, 3.5); g.fillRect(W - 25, H - 9, 14, 3.5);
  });
}

export function buildTrafficSprite(kind, colPair) {
  const sp = TRAFFIC_SPECS[kind];
  const S = 2, W = sp.w, H = sp.h, cx = W / 2;
  const [cA, cB] = colPair;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    if (kind === 'ramp') {
      g.fillStyle = 'rgba(0,0,0,0.42)'; rrect(g, 2, 4, W - 4, H - 4, 5); g.fill();
      const rg = g.createLinearGradient(0, 0, 0, H);
      rg.addColorStop(0, '#38bdf8'); rg.addColorStop(0.22, '#0284c7'); rg.addColorStop(1, '#1e293b');
      g.fillStyle = rg; rrect(g, 3, 2, W - 6, H - 5, 5); g.fill();
      g.strokeStyle = '#fde047'; g.lineWidth = 2;
      for (let y = 16; y <= 50; y += 16) {
        g.beginPath(); g.moveTo(12, y + 7); g.lineTo(cx, y - 3); g.lineTo(W - 12, y + 7); g.stroke();
      }
      g.fillStyle = '#f59e0b'; g.fillRect(4, 2, W - 8, 5);
      return;
    }
    if (kind === 'barricade') {
      g.fillStyle = 'rgba(0,0,0,0.45)'; rrect(g, 2, 6, W - 4, H - 6, 5); g.fill();
      g.fillStyle = '#111827'; rrect(g, 2, 3, W - 4, H - 7, 5); g.fill();
      g.save(); rrect(g, 4, 5, W - 8, H - 11, 3); g.clip();
      g.fillStyle = '#f59e0b';
      for (let x = -14; x < W + 14; x += 12) {
        g.beginPath(); g.moveTo(x, 4); g.lineTo(x + 6, 4); g.lineTo(x + 1, H); g.lineTo(x - 5, H); g.closePath(); g.fill();
      }
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1; rrect(g, 2.5, 3.5, W - 5, H - 8, 5); g.stroke();
      g.fillStyle = '#fde047'; g.beginPath(); g.arc(9, 6, 3, 0, TAU); g.arc(W - 9, 6, 3, 0, TAU); g.fill();
      return;
    }

    g.fillStyle = 'rgba(0,0,0,0.42)'; rrect(g, 2, 5, W - 4, H - 6, 9); g.fill();
    drawTires(g, [[3, 20], [W - 3, 20], [3, H - 20], [W - 3, H - 20]], 4.5, 14);

    if (kind === 'truck') {
      const cabG = g.createLinearGradient(5, 0, W - 5, 0);
      cabG.addColorStop(0, cA); cabG.addColorStop(0.5, cA); cabG.addColorStop(1, '#1e293b');
      g.fillStyle = cabG; rrect(g, 5, 3, W - 10, 32, 7); g.fill();
      drawWindshield(g, 9, 10, W - 18, 10, 3);
      g.fillStyle = '#0b0f19'; g.fillRect(11, 34, W - 22, 6);
      const trG = g.createLinearGradient(4, 0, W - 4, 0);
      trG.addColorStop(0, '#94a3b8'); trG.addColorStop(0.25, '#e2e8f0'); trG.addColorStop(0.75, '#cbd5e1'); trG.addColorStop(1, '#64748b');
      g.fillStyle = trG; rrect(g, 4, 39, W - 8, H - 43, 4); g.fill();
      g.strokeStyle = 'rgba(15,23,42,0.18)'; g.lineWidth = 1;
      for (let y = 46; y < H - 10; y += 8) { g.beginPath(); g.moveTo(6, y); g.lineTo(W - 6, y); g.stroke(); }
      g.fillStyle = '#ef4444'; g.fillRect(6, H - 7, 10, 3); g.fillRect(W - 16, H - 7, 10, 3);
      g.fillStyle = '#fef08a'; g.fillRect(8, 4, 7, 3); g.fillRect(W - 15, 4, 7, 3);
      return;
    }

    if (kind === 'cashvan') {
      const gr = g.createLinearGradient(4, 0, W - 4, 0);
      gr.addColorStop(0, '#1e293b'); gr.addColorStop(0.5, '#334155'); gr.addColorStop(1, '#0f172a');
      g.fillStyle = gr; rrect(g, 4, 3, W - 8, H - 6, 7); g.fill();
      g.fillStyle = '#facc15'; g.fillRect(6, 26, W - 12, 46);
      g.fillStyle = '#0f172a'; g.font = '900 10px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('BANK', cx, 53);
      drawWindshield(g, 8, 12, W - 16, 11, 3);
      g.fillStyle = '#fef08a'; g.fillRect(8, 4, 8, 3); g.fillRect(W - 16, 4, 8, 3);
      g.fillStyle = '#ef4444'; g.fillRect(7, H - 6.5, 10, 3); g.fillRect(W - 17, H - 6.5, 10, 3);
      return;
    }

    const gr = g.createLinearGradient(4, 0, W - 4, 0);
    gr.addColorStop(0, cB); gr.addColorStop(0.25, cA); gr.addColorStop(0.75, cA); gr.addColorStop(1, cB);
    g.fillStyle = gr; rrect(g, 4, 3, W - 8, H - 6, kind === 'van' ? 7 : 10); g.fill();

    if (kind === 'police') { g.fillStyle = '#f8fafc'; g.fillRect(5, 25, W - 10, 30); }
    if (kind === 'taxi') {
      for (let y = 16; y < H - 14; y += 6) {
        g.fillStyle = ((y / 6) | 0) % 2 === 0 ? '#0f172a' : '#f8fafc';
        g.fillRect(4.5, y, 2.5, 3); g.fillRect(W - 7, y, 2.5, 3);
      }
    }

    const winTop = kind === 'van' ? 14 : 21, winH = kind === 'van' ? 12 : 14;
    drawWindshield(g, 8, winTop, W - 16, winH, 4);
    const roofTop = winTop + winH + 1;
    const roofH = kind === 'van' ? H - roofTop - 12 : kind === 'suv' ? 26 : 19;
    g.fillStyle = kind === 'police' ? '#e2e8f0' : cA; rrect(g, 9, roofTop, W - 18, roofH, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(11, roofTop + 2, W - 22, 3);
    if (kind === 'taxi') {
      g.fillStyle = '#111827'; rrect(g, cx - 7, roofTop + 6, 14, 6, 2); g.fill();
      g.fillStyle = '#fef08a'; g.fillRect(cx - 5, roofTop + 7.5, 10, 3);
    }
    if (kind === 'police') {
      g.fillStyle = '#1e293b'; rrect(g, 10, roofTop + 6, W - 20, 5, 2); g.fill();
      g.fillStyle = '#ef4444'; g.fillRect(11, roofTop + 6.5, (W - 22) / 2 - 1, 4);
      g.fillStyle = '#3b82f6'; g.fillRect(cx + 1, roofTop + 6.5, (W - 22) / 2 - 1, 4);
    }
    if (kind !== 'van') { g.fillStyle = '#0f172a'; rrect(g, 9, roofTop + roofH + 1, W - 18, 9, 3); g.fill(); }
    g.fillStyle = '#fef9c3'; g.fillRect(8, 4, 7, 3); g.fillRect(W - 15, 4, 7, 3);
    g.fillStyle = '#dc2626'; g.fillRect(7, H - 6.5, 9, 3.2); g.fillRect(W - 16, H - 6.5, 9, 3.2);
  });
}

export function buildBossSprite(kind) {
  const S = 2;
  if (kind === 'swat') {
    const w = 122, h = 162;
    return makeCanvas(w * S, h * S, (g) => {
      g.scale(S, S); g.translate(w / 2, h / 2);
      g.fillStyle = 'rgba(0,0,0,0.52)'; rrect(g, -50, -72, 100, 146, 12); g.fill();
      drawTires(g, [[-48, -44], [48, -44], [-48, 8], [48, 8], [-48, 48], [48, 48]], 11, 24);
      g.fillStyle = '#475569';
      g.beginPath(); g.moveTo(-48, 62); g.lineTo(48, 62); g.lineTo(40, 76); g.lineTo(-40, 76); g.closePath(); g.fill();
      g.fillStyle = '#1e293b';
      for (let rx = -34; rx <= 34; rx += 17) g.fillRect(rx - 2, 62, 4, 14);
      const bg = g.createLinearGradient(-46, 0, 46, 0);
      bg.addColorStop(0, '#0c1220'); bg.addColorStop(0.22, '#1a2538'); bg.addColorStop(0.5, '#2b3b56');
      bg.addColorStop(0.78, '#1a2538'); bg.addColorStop(1, '#0c1220');
      g.fillStyle = bg; rrect(g, -45, -70, 90, 136, 9); g.fill();
      g.fillStyle = '#0f172a'; g.fillRect(-47, -54, 4, 108); g.fillRect(43, -54, 4, 108);
      g.fillStyle = '#38bdf8';
      for (let py = -32; py <= 26; py += 28) { g.fillRect(-46, py, 3, 7); g.fillRect(43, py, 3, 7); }
      g.strokeStyle = '#090d16'; g.lineWidth = 1.8; g.strokeRect(-40, -64, 80, 124);
      g.beginPath(); g.moveTo(-45, -24); g.lineTo(45, -24); g.moveTo(-45, 24); g.lineTo(45, 24); g.stroke();
      g.fillStyle = '#94a3b8';
      for (let ry = -58; ry <= 54; ry += 22) { g.fillRect(-42, ry, 2.2, 2.2); g.fillRect(39.8, ry, 2.2, 2.2); }
      g.fillStyle = '#090d16'; g.fillRect(-34, 34, 68, 17);
      drawWindshield(g, -31, 36, 28, 13, 2);
      drawWindshield(g, 3, 36, 28, 13, 2);
      g.fillStyle = '#1e293b'; rrect(g, -34, -56, 68, 82, 5); g.fill();
      g.fillStyle = '#090d16'; rrect(g, -30, 18, 60, 7, 2); g.fill();
      g.fillStyle = '#ef4444'; g.fillRect(-28, 19, 22, 5);
      g.fillStyle = '#f8fafc'; g.fillRect(-5, 19, 10, 5);
      g.fillStyle = '#38bdf8'; g.fillRect(6, 19, 22, 5);
      g.fillStyle = '#f8fafc'; g.font = '900 16px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('SWAT', 0, -26);
      g.fillStyle = '#0f172a'; g.beginPath(); g.arc(0, -2, 16, 0, TAU); g.fill();
      g.strokeStyle = '#64748b'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#94a3b8'; g.fillRect(-7, 2, 4, 24); g.fillRect(3, 2, 4, 24);
      g.fillStyle = '#ef4444'; g.fillRect(-7, 23, 4, 3); g.fillRect(3, 23, 4, 3);
      g.fillStyle = '#fde047'; g.fillRect(-35, 57, 12, 4); g.fillRect(23, 57, 12, 4);
    });
  }

  if (kind === 'heli') {
    const w = 128, h = 152;
    return makeCanvas(w * S, h * S, (g) => {
      g.scale(S, S); g.translate(w / 2, h / 2);
      g.fillStyle = '#1e293b';
      g.beginPath(); g.moveTo(-7, -14); g.lineTo(7, -14); g.lineTo(4, -68); g.lineTo(-4, -68); g.closePath(); g.fill();
      g.fillStyle = '#334155'; g.fillRect(-22, -64, 44, 7);
      g.fillStyle = '#ef4444'; g.fillRect(-22, -64, 6, 7); g.fillRect(16, -64, 6, 7);
      g.fillStyle = '#273449';
      g.beginPath(); g.moveTo(-54, 4); g.lineTo(54, 4); g.lineTo(46, 22); g.lineTo(-46, 22); g.closePath(); g.fill();
      for (const rx of [-44, -28, 28, 44]) {
        g.fillStyle = '#0f172a'; rrect(g, rx - 5, 2, 10, 26, 3); g.fill();
        g.fillStyle = '#f59e0b'; g.fillRect(rx - 3, 24, 6, 3);
      }
      const bg = g.createLinearGradient(-22, 0, 22, 0);
      bg.addColorStop(0, '#0f172a'); bg.addColorStop(0.5, '#334155'); bg.addColorStop(1, '#0f172a');
      g.fillStyle = bg;
      g.beginPath();
      g.moveTo(0, 62); g.quadraticCurveTo(22, 52, 20, 12); g.lineTo(14, -22);
      g.lineTo(-14, -22); g.lineTo(-20, 12); g.quadraticCurveTo(-22, 52, 0, 62);
      g.closePath(); g.fill();
      const cg = g.createLinearGradient(0, 18, 0, 54);
      cg.addColorStop(0, '#0f172a'); cg.addColorStop(0.5, '#0284c7'); cg.addColorStop(1, '#38bdf8');
      g.fillStyle = cg;
      g.beginPath(); g.moveTo(0, 56); g.quadraticCurveTo(14, 46, 12, 22); g.lineTo(-12, 22); g.quadraticCurveTo(-14, 46, 0, 56); g.closePath(); g.fill();
      g.fillStyle = '#090d16'; g.beginPath(); g.arc(0, 58, 5, 0, TAU); g.fill();
      g.fillStyle = '#ef4444'; g.beginPath(); g.arc(0, 60, 2.3, 0, TAU); g.fill();
      g.fillStyle = '#475569'; g.beginPath(); g.arc(0, 4, 8, 0, TAU); g.fill();
    });
  }

  const W = 114, H = 150, cx = W / 2;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    g.fillStyle = 'rgba(0,0,0,0.52)'; rrect(g, 4, 8, W - 8, H - 10, 12); g.fill();
    drawTires(g, [[4.5, 33], [W - 4.5, 33], [4.5, 79], [W - 4.5, 79], [4.5, 117], [W - 4.5, 117]], 7.5, 22);
    const gr = g.createLinearGradient(8, 0, W - 8, 0);
    gr.addColorStop(0, '#181e2c'); gr.addColorStop(0.25, '#334155'); gr.addColorStop(0.5, '#475569');
    gr.addColorStop(0.75, '#334155'); gr.addColorStop(1, '#181e2c');
    g.fillStyle = gr; rrect(g, 7, 8, W - 14, H - 16, 10); g.fill();
    g.strokeStyle = '#64748b'; g.lineWidth = 1.6; rrect(g, 7.8, 8.8, W - 15.6, H - 17.6, 9); g.stroke();
    g.fillStyle = '#dc2626'; g.fillRect(10, 14, 6, H - 28); g.fillRect(W - 16, 14, 6, H - 28);
    g.fillStyle = '#f59e0b';
    for (let y = 24; y < H - 24; y += 22) { g.fillRect(11, y, 4, 8); g.fillRect(W - 15, y, 4, 8); }
    g.fillStyle = '#1e293b'; rrect(g, 20, 16, W - 40, 34, 5); g.fill();
    rrect(g, 20, 56, W - 40, 46, 5); g.fill();
    rrect(g, 20, 108, W - 40, 26, 5); g.fill();
    g.fillStyle = '#450a0a'; rrect(g, cx - 18, 66, 36, 26, 4); g.fill();
    g.fillStyle = '#ef4444';
    for (let y = 70; y <= 86; y += 5) g.fillRect(cx - 14, y, 28, 2.5);
    for (const tx of [cx - 24, cx + 24]) {
      g.fillStyle = '#0f172a'; g.beginPath(); g.arc(tx, 122, 11, 0, TAU); g.fill();
      g.strokeStyle = '#ef4444'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#64748b'; g.fillRect(tx - 3, 122, 6, 18);
      g.fillStyle = '#fde047'; g.fillRect(tx - 2, 136, 4, 3);
    }
    g.fillStyle = '#0f172a'; rrect(g, 12, H - 10, W - 24, 7, 3); g.fill();
    g.fillStyle = '#f43f5e'; g.fillRect(16, H - 9, 14, 3); g.fillRect(W - 30, H - 9, 14, 3);
  });
}

export const ROAD_TILE_H = 240;

export function buildRoadTile(roadW, atmo) {
  const pad = 28;
  const rw = Math.max(248, Math.round(roadW));
  const tw = rw + pad * 2;
  const th = ROAD_TILE_H;
  const lw = rw / LANES;
  return makeCanvas(tw, th, (g) => {
    g.fillStyle = atmo.shoulder;
    g.fillRect(0, 0, tw, th);

    if (atmo.id === 'sunny') {
      g.fillStyle = '#14532d';
      for (const y of [38, 158]) {
        g.beginPath(); g.arc(10, y, 9, 0, TAU); g.arc(tw - 10, y + 60, 9, 0, TAU); g.fill();
      }
    } else if (atmo.id === 'snow') {
      g.fillStyle = 'rgba(224,242,254,0.22)';
      g.fillRect(0, 0, pad - 6, th);
      g.fillRect(tw - pad + 6, 0, pad - 6, th);
    } else if (atmo.id === 'desert') {
      g.fillStyle = 'rgba(217,119,6,0.18)';
      g.fillRect(4, 24, 14, 38); g.fillRect(tw - 18, 134, 14, 44);
    }

    g.fillStyle = atmo.roadA;
    g.fillRect(pad, 0, rw, th);

    for (let l = 0; l < LANES; l++) {
      const lx = pad + l * lw;
      if (l % 2 === 1) {
        g.fillStyle = atmo.roadB;
        g.fillRect(lx, 0, lw, th);
      }
      g.fillStyle = 'rgba(0,0,0,0.08)';
      g.fillRect(lx + lw * 0.5 - 15, 0, 6, th);
      g.fillRect(lx + lw * 0.5 + 9, 0, 6, th);
    }

    if (atmo.wet) {
      g.fillStyle = atmo.tint;
      g.fillRect(pad + 8, 0, rw - 16, th);
    }

    g.fillStyle = atmo.lamp;
    g.beginPath(); g.ellipse(pad + 34, 60, 62, 34, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(pad + rw - 34, 180, 62, 34, 0, 0, TAU); g.fill();

    g.fillStyle = atmo.rail;
    g.fillRect(pad - 7, 0, 7, th);
    g.fillRect(pad + rw, 0, 7, th);
    g.fillStyle = atmo.edge;
    g.fillRect(pad + 2, 0, 3, th);
    g.fillRect(pad + rw - 5, 0, 3, th);

    g.fillStyle = atmo.lampBulb;
    for (let y = 16; y < th; y += 120) {
      g.fillRect(pad - 5, y, 3, 10);
      g.fillRect(pad + rw + 2, y + 60, 3, 10);
    }

    g.fillStyle = atmo.dash;
    for (let l = 1; l < LANES; l++) {
      const lx = Math.round(pad + l * lw - 1.5);
      g.fillRect(lx, 12, 3, 54);
      g.fillRect(lx, 132, 3, 54);
    }
  });
}
