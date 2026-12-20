/* SnapArcade AI — games/highway.js (v2.6.0)
 * Oyun: Turbo Otoyol — Highway Rush (iç mod anahtarı 'arena').
 *  - 4 şeritli gece / kanyon / buzul / siber yağmur / kozmik otoyolda yüksek hızlı trafik makası
 *  - 2x önbellekli gerçekçi araç sprite'ları: Yarış Kırmızısı GT Süper Araç (varsayılan) + Dükkan görünümleri,
 *    8 trafik aracı (Sedan, Coupe, SUV, İstanbul Sarı Taksi, Panelvan, Kargo Tırı, Polis Aracı, Barikat)
 *    ve 2 şeritli TİTAN ZIRHLI TIR Boss savaşı
 *  - Islak asfalt yansımaları, yağmur/kar/kıvılcım atmosferleri, sinyal vererek şerit değiştiren akıllı trafik,
 *    rüzgâr tüneli (slipstream), yakın geçiş kombosu, Turbo Overdrive ve Özel Silah
 *  - 60 FPS kilitli: bulanıklık filtresi yok, kare içi yeni dizi/nesne tahsisi yok, core/engine-sound.js motor kanalı
 */
import { WORLDS, clampLevel, getBlueprint, levelRng, worldOf } from '../config/worlds.js';
import { arenaParams } from '../config/difficulty.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, activePointers, bindCanvasTouch, gfxLevel, keys, setHudText, uiInsets } from '../core/engine.js';
import { createEngineSound, fx as driveFx } from '../core/engine-sound.js';
import { Juice, prefersReducedMotion } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, getActiveWeapon, progressQuest } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { skinFor } from '../core/skinfx.js';
import { finishGame } from '../ui/ui.js';
import { drawText } from '../ui/icons.js';

const TAU = Math.PI * 2;
const LANES = 4;
const SIGNS_TR = ['APEX ZİRVE 2 KM', 'BOĞAZ KÖPRÜSÜ', 'KANYON ÇIKIŞI', 'HIZ SINIRI YOK', 'TURBO KORİDORU', 'GECE ETABI'];

/* 5 Dünya -> 5 Gerçekçi Otoyol Atmosferi */
const ATMOS = [
  { // 1: Yağmurlu Gece Otoyolu
    bg: '#060913', shoulder: '#0b101d', roadA: '#131826',
    rail: '#334155', edge: '#f59e0b', dash: 'rgba(226,232,240,0.48)',
    lamp: 'rgba(253,224,71,0.10)', lampBulb: '#fde68a', wet: true, weather: 'rain', slip: 0,
    signBg: '#064e3b', signRim: '#e2e8f0', tint: 'rgba(56,189,248,0.06)'
  },
  { // 2: Kızıl Kanyon Alacakaranlık
    bg: '#160807', shoulder: '#26110d', roadA: '#1b1416',
    rail: '#573026', edge: '#fb923c', dash: 'rgba(254,215,170,0.52)',
    lamp: 'rgba(251,146,60,0.12)', lampBulb: '#fdba74', wet: false, weather: 'ember', slip: 0,
    signBg: '#7c2d12', signRim: '#fed7aa', tint: 'rgba(251,146,60,0.07)'
  },
  { // 3: Buzul Geçidi
    bg: '#061322', shoulder: '#0d2238', roadA: '#152232',
    rail: '#64748b', edge: '#38bdf8', dash: 'rgba(224,242,254,0.58)',
    lamp: 'rgba(125,211,252,0.11)', lampBulb: '#e0f2fe', wet: true, weather: 'snow', slip: 0.35,
    signBg: '#0c4a6e', signRim: '#bae6fd', tint: 'rgba(125,211,252,0.07)'
  },
  { // 4: Siber Yağmur
    bg: '#080514', shoulder: '#130b24', roadA: '#121322',
    rail: '#4c1d95', edge: '#10b981', dash: 'rgba(167,243,208,0.52)',
    lamp: 'rgba(168,85,247,0.12)', lampBulb: '#e9d5ff', wet: true, weather: 'cyber', slip: 0,
    signBg: '#1e1b4b', signRim: '#34d399', tint: 'rgba(168,85,247,0.07)'
  },
  { // 5: Kozmik Otoban
    bg: '#04050e', shoulder: '#0f0d24', roadA: '#111224',
    rail: '#6d28d9', edge: '#fbbf24', dash: 'rgba(253,230,138,0.55)',
    lamp: 'rgba(251,191,36,0.11)', lampBulb: '#fef08a', wet: true, weather: 'stars', slip: 0,
    signBg: '#312e81', signRim: '#fde047', tint: 'rgba(251,191,36,0.06)'
  }
];

/* Oyuncu GT Süper Araç Boyaları (varsayılan: Yarış Kırmızısı) */
const PLAYER_PAINTS = {
  default: { bodyA: '#ef4444', bodyB: '#b91c1c', bodyC: '#7f1d1d', stripe: '#f8fafc', under: 'rgba(239,68,68,0.24)' },
  mech:    { bodyA: '#334155', bodyB: '#1e293b', bodyC: '#0f172a', stripe: '#ef4444', under: 'rgba(239,68,68,0.26)' },
  phantom: { bodyA: '#2563eb', bodyB: '#1d4ed8', bodyC: '#172554', stripe: '#38bdf8', under: 'rgba(56,189,248,0.28)' },
  gold:    { bodyA: '#fde047', bodyB: '#f59e0b', bodyC: '#92400e', stripe: '#0f172a', under: 'rgba(251,191,36,0.32)' }
};

/* Trafik araç tanımları */
const TRAFFIC_SPECS = {
  sedan:     { w: 42, h: 78, spd: 0.44, hp: 1, pts: 45, cols: [['#cbd5e1', '#64748b'], ['#334155', '#0f172a'], ['#1e3a8a', '#172554'], ['#e2e8f0', '#94a3b8']] },
  coupe:     { w: 41, h: 76, spd: 0.56, hp: 1, pts: 55, cols: [['#f59e0b', '#b45309'], ['#10b981', '#047857'], ['#3b82f6', '#1d4ed8'], ['#e11d48', '#881337']] },
  suv:       { w: 46, h: 86, spd: 0.40, hp: 2, pts: 60, cols: [['#475569', '#1e293b'], ['#3f6212', '#1a2e05'], ['#78716c', '#292524'], ['#1e293b', '#020617']] },
  taxi:      { w: 42, h: 80, spd: 0.47, hp: 1, pts: 65, cols: [['#facc15', '#ca8a04']] },
  van:       { w: 46, h: 92, spd: 0.36, hp: 2, pts: 60, cols: [['#f1f5f9', '#94a3b8'], ['#94a3b8', '#475569']] },
  truck:     { w: 50, h: 132, spd: 0.28, hp: 3, pts: 90, cols: [['#dc2626', '#475569'], ['#2563eb', '#334155'], ['#059669', '#334155']] },
  police:    { w: 43, h: 82, spd: 0.62, hp: 2, pts: 85, cols: [['#0f172a', '#f8fafc']] },
  barricade: { w: 54, h: 28, spd: 0.0,  hp: 1, pts: 80, cols: [['#f59e0b', '#111827']] }
};

/* ---- 2x Offscreen Sprite Üretici (oyun açılışında 1 kez) ---- */
function makeCanvas(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  fn(g, w, h);
  return c;
}

function buildAsphaltStrip(rw) {
  const w = Math.max(248, Math.round(rw)), h = 128;
  return makeCanvas(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    let s = 1337;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    for (let i = 0; i < 900; i++) {
      const x = (rnd() * w) | 0, y = (rnd() * h) | 0;
      g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.13)';
      g.fillRect(x, y, 1 + ((rnd() * 2) | 0), 2 + ((rnd() * 3) | 0));
    }
    // Şerit başına hafif aşınmış lastik izleri
    const lw = w / LANES;
    g.fillStyle = 'rgba(0,0,0,0.11)';
    for (let l = 0; l < LANES; l++) {
      const cx = lw * (l + 0.5);
      g.fillRect(cx - 17, 0, 7, h);
      g.fillRect(cx + 10, 0, 7, h);
    }
  });
}

function drawPlayerGTSprite(paint) {
  const S = 2, W = 52, H = 96;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    const cx = W / 2;
    // Alt gölge & tekerlekler
    g.fillStyle = 'rgba(0,0,0,0.48)';
    Gfx.rrect(g, 4, 8, W - 8, H - 10, 12); g.fill();
    g.fillStyle = '#090b10';
    for (const [wx, wy] of [[2, 16], [W - 8, 16], [2, H - 30], [W - 8, H - 30]]) {
      Gfx.rrect(g, wx, wy, 6, 17, 2.5); g.fill();
    }
    // Karbon ön splitter ve arka difüzör
    g.fillStyle = '#0f172a';
    Gfx.rrect(g, 8, 2, W - 16, 10, 4); g.fill();
    Gfx.rrect(g, 9, H - 10, W - 18, 8, 3); g.fill();

    // Ana metalik GT gövde
    const gr = g.createLinearGradient(6, 0, W - 6, 0);
    gr.addColorStop(0, paint.bodyC);
    gr.addColorStop(0.24, paint.bodyA);
    gr.addColorStop(0.5, paint.bodyA);
    gr.addColorStop(0.76, paint.bodyB);
    gr.addColorStop(1, paint.bodyC);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(cx - 14, 5);
    g.quadraticCurveTo(cx, 2, cx + 14, 5);
    g.lineTo(W - 6, 18);
    g.lineTo(W - 5, H - 14);
    g.quadraticCurveTo(W - 6, H - 5, cx + 15, H - 4);
    g.lineTo(cx - 15, H - 4);
    g.quadraticCurveTo(6, H - 5, 5, H - 14);
    g.lineTo(6, 18);
    g.closePath();
    g.fill();

    // Çift yarış şeridi
    g.fillStyle = paint.stripe;
    g.globalAlpha = 0.86;
    g.fillRect(cx - 4.2, 6, 2.8, H - 13);
    g.fillRect(cx + 1.4, 6, 2.8, H - 13);
    g.globalAlpha = 1;

    // Kaput karbon hava girişi
    g.fillStyle = '#0f172a';
    Gfx.rrect(g, cx - 7, 15, 14, 10, 3); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(cx - 5, 18.5); g.lineTo(cx + 5, 18.5); g.moveTo(cx - 5, 21.5); g.lineTo(cx + 5, 21.5); g.stroke();

    // Çamurluk metalik parlama çizgileri
    g.strokeStyle = 'rgba(255,255,255,0.34)'; g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(9, 14); g.lineTo(8, 34);
    g.moveTo(W - 9, 14); g.lineTo(W - 8, 34);
    g.moveTo(8, 60); g.lineTo(8, 82);
    g.moveTo(W - 8, 60); g.lineTo(W - 8, 82);
    g.stroke();

    // Kokpit ön cam + parlama
    const glass = g.createLinearGradient(12, 28, W - 12, 54);
    glass.addColorStop(0, '#090d16');
    glass.addColorStop(0.45, '#1e293b');
    glass.addColorStop(0.55, '#475569');
    glass.addColorStop(1, '#0b101d');
    g.fillStyle = glass;
    g.beginPath();
    g.moveTo(cx - 12, 31);
    g.quadraticCurveTo(cx, 27, cx + 12, 31);
    g.lineTo(cx + 14, 48);
    g.lineTo(cx - 14, 48);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.beginPath(); g.moveTo(cx - 9, 32); g.lineTo(cx - 3, 32); g.lineTo(cx - 8, 46); g.lineTo(cx - 12, 46); g.closePath(); g.fill();

    // Tavan paneli & arka motor kapağı
    g.fillStyle = paint.bodyB;
    Gfx.rrect(g, cx - 10, 47, 20, 17, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(cx - 8, 49, 16, 3);
    g.fillStyle = '#0c111d';
    Gfx.rrect(g, cx - 10, 65, 20, 14, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.15)';
    for (let y = 68; y <= 76; y += 3) g.fillRect(cx - 7, y, 14, 1.2);

    // Yan aynalar
    g.fillStyle = paint.bodyA;
    Gfx.rrect(g, 2, 36, 5, 4, 1.5); g.fill();
    Gfx.rrect(g, W - 7, 36, 5, 4, 1.5); g.fill();

    // Karbon GT arka spoyler
    g.fillStyle = '#090d16';
    Gfx.rrect(g, 5, H - 15, W - 10, 6, 2); g.fill();
    g.fillStyle = paint.bodyA;
    g.fillRect(4, H - 16, 3, 8);
    g.fillRect(W - 7, H - 16, 3, 8);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(8, H - 14, W - 16, 1.4);

    // LED ön farlar & boydan boya LED stop barı
    g.fillStyle = '#fef9c3';
    Gfx.rrect(g, 8, 7, 9, 3.6, 1.5); g.fill();
    Gfx.rrect(g, W - 17, 7, 9, 3.6, 1.5); g.fill();
    g.fillStyle = '#ffffff';
    g.fillRect(10, 8, 5, 1.6);
    g.fillRect(W - 15, 8, 5, 1.6);
    g.fillStyle = '#ef4444';
    Gfx.rrect(g, 9, H - 7.5, W - 18, 3, 1.5); g.fill();
    g.fillStyle = '#fca5a5';
    g.fillRect(11, H - 6.8, W - 22, 1.2);

    // Çift titanyum egzoz ucu
    g.fillStyle = '#94a3b8';
    g.fillRect(cx - 8, H - 4, 4, 3);
    g.fillRect(cx + 4, H - 4, 4, 3);
  });
}

function drawTrafficSprite(kind, colPair) {
  const sp = TRAFFIC_SPECS[kind];
  const S = 2, W = sp.w, H = sp.h, cx = W / 2;
  const [cA, cB] = colPair;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    if (kind === 'barricade') {
      g.fillStyle = 'rgba(0,0,0,0.45)';
      Gfx.rrect(g, 2, 6, W - 4, H - 6, 5); g.fill();
      g.fillStyle = '#111827';
      Gfx.rrect(g, 2, 3, W - 4, H - 7, 5); g.fill();
      g.save();
      Gfx.rrect(g, 4, 5, W - 8, H - 11, 3); g.clip();
      g.fillStyle = '#f59e0b';
      for (let x = -14; x < W + 14; x += 12) {
        g.beginPath();
        g.moveTo(x, 4); g.lineTo(x + 6, 4); g.lineTo(x + 1, H); g.lineTo(x - 5, H); g.closePath();
        g.fill();
      }
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1;
      Gfx.rrect(g, 2.5, 3.5, W - 5, H - 8, 5); g.stroke();
      g.fillStyle = '#fde047';
      g.beginPath(); g.arc(9, 6, 3, 0, TAU); g.arc(W - 9, 6, 3, 0, TAU); g.fill();
      return;
    }

    g.fillStyle = 'rgba(0,0,0,0.42)';
    Gfx.rrect(g, 2, 5, W - 4, H - 6, 9); g.fill();
    g.fillStyle = '#090b10';
    g.fillRect(1, 13, 4, 14); g.fillRect(W - 5, 13, 4, 14);
    g.fillRect(1, H - 27, 4, 14); g.fillRect(W - 5, H - 27, 4, 14);

    if (kind === 'truck') {
      const cabG = g.createLinearGradient(5, 0, W - 5, 0);
      cabG.addColorStop(0, cA); cabG.addColorStop(0.5, cA); cabG.addColorStop(1, '#1e293b');
      g.fillStyle = cabG;
      Gfx.rrect(g, 5, 3, W - 10, 32, 7); g.fill();
      g.fillStyle = '#0f172a';
      Gfx.rrect(g, 9, 10, W - 18, 10, 3); g.fill();
      g.fillStyle = '#0b0f19';
      g.fillRect(11, 34, W - 22, 6);
      const trG = g.createLinearGradient(4, 0, W - 4, 0);
      trG.addColorStop(0, '#94a3b8'); trG.addColorStop(0.25, '#e2e8f0'); trG.addColorStop(0.75, '#cbd5e1'); trG.addColorStop(1, '#64748b');
      g.fillStyle = trG;
      Gfx.rrect(g, 4, 39, W - 8, H - 43, 4); g.fill();
      g.strokeStyle = 'rgba(15,23,42,0.18)'; g.lineWidth = 1;
      for (let y = 46; y < H - 10; y += 8) {
        g.beginPath(); g.moveTo(6, y); g.lineTo(W - 6, y); g.stroke();
      }
      g.fillStyle = '#ef4444';
      g.fillRect(6, H - 7, 10, 3); g.fillRect(W - 16, H - 7, 10, 3);
      g.fillStyle = '#f59e0b';
      g.fillRect(5, 41, 3, 3); g.fillRect(W - 8, 41, 3, 3);
      g.fillStyle = '#fef08a';
      g.fillRect(8, 4, 7, 3); g.fillRect(W - 15, 4, 7, 3);
      return;
    }

    const gr = g.createLinearGradient(4, 0, W - 4, 0);
    gr.addColorStop(0, cB); gr.addColorStop(0.25, cA); gr.addColorStop(0.75, cA); gr.addColorStop(1, cB);
    g.fillStyle = gr;
    Gfx.rrect(g, 4, 3, W - 8, H - 6, kind === 'van' ? 7 : 10); g.fill();

    if (kind === 'police') {
      g.fillStyle = '#f8fafc';
      g.fillRect(5, 25, W - 10, 30);
      g.fillStyle = '#0f172a';
      g.fillRect(cx - 10, 34, 20, 2);
    }
    if (kind === 'taxi') {
      for (let y = 16; y < H - 14; y += 6) {
        g.fillStyle = ((y / 6) | 0) % 2 === 0 ? '#0f172a' : '#f8fafc';
        g.fillRect(4.5, y, 2.5, 3);
        g.fillRect(W - 7, y, 2.5, 3);
      }
    }

    const winTop = kind === 'van' ? 14 : 21;
    const winH = kind === 'van' ? 12 : 14;
    g.fillStyle = '#0f172a';
    Gfx.rrect(g, 8, winTop, W - 16, winH, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(10, winTop + 2, 7, winH - 4);

    const roofTop = winTop + winH + 1;
    const roofH = kind === 'van' ? H - roofTop - 12 : kind === 'suv' ? 26 : 19;
    g.fillStyle = kind === 'police' ? '#e2e8f0' : cA;
    Gfx.rrect(g, 9, roofTop, W - 18, roofH, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(11, roofTop + 2, W - 22, 3);

    if (kind === 'suv') {
      g.fillStyle = '#1e293b';
      g.fillRect(10, roofTop + 2, 2, roofH - 4);
      g.fillRect(W - 12, roofTop + 2, 2, roofH - 4);
    }
    if (kind === 'taxi') {
      g.fillStyle = '#111827';
      Gfx.rrect(g, cx - 7, roofTop + 6, 14, 6, 2); g.fill();
      g.fillStyle = '#fef08a';
      g.fillRect(cx - 5, roofTop + 7.5, 10, 3);
    }
    if (kind === 'police') {
      g.fillStyle = '#1e293b';
      Gfx.rrect(g, 10, roofTop + 6, W - 20, 5, 2); g.fill();
      g.fillStyle = '#ef4444'; g.fillRect(11, roofTop + 6.5, (W - 22) / 2 - 1, 4);
      g.fillStyle = '#3b82f6'; g.fillRect(cx + 1, roofTop + 6.5, (W - 22) / 2 - 1, 4);
    }
    if (kind !== 'van') {
      g.fillStyle = '#0f172a';
      Gfx.rrect(g, 9, roofTop + roofH + 1, W - 18, 9, 3); g.fill();
    }

    g.fillStyle = '#fef9c3';
    g.fillRect(8, 4, 7, 3); g.fillRect(W - 15, 4, 7, 3);
    g.fillStyle = '#dc2626';
    g.fillRect(7, H - 6.5, 9, 3.2); g.fillRect(W - 16, H - 6.5, 9, 3.2);
  });
}

function drawBossTruckSprite() {
  const S = 2, W = 112, H = 148, cx = W / 2;
  return makeCanvas(W * S, H * S, (g) => {
    g.scale(S, S);
    g.fillStyle = 'rgba(0,0,0,0.52)';
    Gfx.rrect(g, 4, 8, W - 8, H - 10, 12); g.fill();
    g.fillStyle = '#090b10';
    for (const wy of [22, 68, 106]) {
      Gfx.rrect(g, 1, wy, 7, 22, 3); g.fill();
      Gfx.rrect(g, W - 8, wy, 7, 22, 3); g.fill();
    }
    const gr = g.createLinearGradient(8, 0, W - 8, 0);
    gr.addColorStop(0, '#181e2c'); gr.addColorStop(0.25, '#334155'); gr.addColorStop(0.5, '#475569'); gr.addColorStop(0.75, '#334155'); gr.addColorStop(1, '#181e2c');
    g.fillStyle = gr;
    Gfx.rrect(g, 7, 8, W - 14, H - 16, 10); g.fill();
    g.strokeStyle = '#64748b'; g.lineWidth = 1.6;
    Gfx.rrect(g, 7.8, 8.8, W - 15.6, H - 17.6, 9); g.stroke();

    g.fillStyle = '#dc2626';
    g.fillRect(10, 14, 6, H - 28);
    g.fillRect(W - 16, 14, 6, H - 28);
    g.fillStyle = '#f59e0b';
    for (let y = 24; y < H - 24; y += 22) {
      g.fillRect(11, y, 4, 8);
      g.fillRect(W - 15, y, 4, 8);
    }

    g.fillStyle = '#1e293b';
    Gfx.rrect(g, 20, 16, W - 40, 34, 5); g.fill();
    Gfx.rrect(g, 20, 56, W - 40, 46, 5); g.fill();
    Gfx.rrect(g, 20, 108, W - 40, 26, 5); g.fill();

    g.fillStyle = '#450a0a';
    Gfx.rrect(g, cx - 18, 66, 36, 26, 4); g.fill();
    g.fillStyle = '#ef4444';
    for (let y = 70; y <= 86; y += 5) g.fillRect(cx - 14, y, 28, 2.5);

    for (const tx of [cx - 24, cx + 24]) {
      g.fillStyle = '#0f172a';
      g.beginPath(); g.arc(tx, 122, 11, 0, TAU); g.fill();
      g.strokeStyle = '#ef4444'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#64748b';
      g.fillRect(tx - 3, 122, 6, 18);
      g.fillStyle = '#fde047';
      g.fillRect(tx - 2, 136, 4, 3);
    }

    g.fillStyle = '#0f172a';
    Gfx.rrect(g, 12, H - 10, W - 24, 7, 3); g.fill();
    g.fillStyle = '#f43f5e';
    g.fillRect(16, H - 9, 14, 3);
    g.fillRect(W - 30, H - 9, 14, 3);
  });
}

/* =========================================================================
   TURBO OTOYOL — HIGHWAY RUSH OYUN MOTORU
   ========================================================================= */
export function createHighwayGame(W, H, opts = {}) {
  const hero = getActiveHero();
  const weapon = getActiveWeapon();
  const weaponImg = getCardImage(weapon);
  const campaign = !!opts.level;
  const L = campaign ? clampLevel(opts.level) : 1;
  const bp = campaign ? getBlueprint('arena', L) : null;
  let world = campaign ? bp.world : WORLDS[0];
  let atmo = ATMOS[(world.id - 1) % ATMOS.length];
  const rng = levelRng('arena', L, 19);
  const rnd = () => (campaign ? rng() : Math.random());

  // Dükkan görünümü (varsayılan: Yarış Kırmızısı)
  const skin = skinFor('arena');
  const paint = PLAYER_PAINTS[skin] || PLAYER_PAINTS.default;
  const playerSpr = drawPlayerGTSprite(paint);
  const bossSpr = drawBossTruckSprite();

  const trafficSpr = {};
  for (const k of Object.keys(TRAFFIC_SPECS)) {
    trafficSpr[k] = TRAFFIC_SPECS[k].cols.map((cp) => drawTrafficSprite(k, cp));
  }

  // ---- Otoyol geometrisi & yol şeridi önbelleği ----
  let viewW = W, viewH = H;
  let roadX = 0, roadW = 0, laneW = 0, playerY = 0;
  let asphaltStrip = null;
  let btnFire = { x: 0, y: 0, r: 31 }, btnTurbo = { x: 0, y: 0, r: 33 };
  function layout(nw, nh) {
    viewW = nw; viewH = nh;
    roadW = Math.max(248, Math.min(nw * 0.86, 376));
    roadX = (nw - roadW) * 0.5;
    laneW = roadW / LANES;
    const botPad = Math.max(14, uiInsets.bottom || 0);
    playerY = nh - Math.max(118, nh * 0.175) - botPad * 0.35;
    const bY = nh - 54 - botPad;
    const sidePad = Math.max(46, Math.min(62, nw * 0.14));
    btnFire = { x: sidePad, y: bY, r: 31 };
    btnTurbo = { x: nw - sidePad, y: bY, r: 33 };
    asphaltStrip = buildAsphaltStrip(roadW);
  }
  layout(W, H);
  const laneX = (idx) => roadX + laneW * (idx + 0.5);

  // ---- Zorluk & Sefer / Sonsuz Hedefleri ----
  let lvlEff = L;
  let D = arenaParams(lvlEff);
  const targetDistM = campaign ? (900 + L * 55 + (bp.mega ? 250 : 0)) : Infinity;

  // ---- Oyuncu Aracı (Kahraman kartı ATK / DEF / SPD bonusları) ----
  const atk = Math.min(120, Math.max(40, Number(hero?.atk) || 75));
  const def = Math.min(120, Math.max(40, Number(hero?.def) || 70));
  const spdStat = Math.min(120, Math.max(40, Number(hero?.spd) || 80));
  const maxHp = Math.round(100 + def * 0.65);
  const pl = {
    x: laneX(1) + laneW * 0.5,
    vx: 0,
    tilt: 0,
    w: 44, h: 86,
    hp: maxHp, maxHp,
    inv: 0,
    spd: 210,
    baseSpd: 185 + Math.min(55, (L - 1) * 1.1) + (spdStat - 70) * 0.25,
    maxSpd: 265 + Math.min(65, (L - 1) * 1.3) + (spdStat - 70) * 0.3,
    gear: 3,
    turbo: 45,
    turboT: 0,
    ammo: 6, maxAmmo: 6, ammoRegen: 0,
    fireCd: 0,
    draftT: 0
  };

  let t = 0, distM = 0, roadScroll = 0, score = 0, nearMisses = 0, smashed = 0, questProg = 0;
  let god = false, autopilot = false, won = false, superT = 0;
  let boss = null, bossBanner = 0, bossSpawned = false, nextEndlessBossM = 1400;
  let spawnCd = 0.7, coinCd = 1.6, signCd = 3.2, bridgeCd = 8.5, powerCd = 11;
  let signIdx = 0, lastWhooshT = -9, lastCoinSfxT = -9, lastGear = 3;
  let sirenPhase = 0;

  // ---- Sabit boyutlu havuzlar (0 kare içi tahsis) ----
  const MAX_CARS = 18;
  const cars = Array.from({ length: MAX_CARS }, () => ({
    active: false, kind: 'sedan', sprIdx: 0, lane: 0, targetLane: 0,
    x: 0, y: 0, w: 42, h: 78, spd: 120, hp: 1, maxHp: 1,
    nearDone: false, blinkDir: 0, blinkT: 0, braking: false, flash: 0, knocked: 0
  }));
  const MAX_BOLTS = 24;
  const bolts = Array.from({ length: MAX_BOLTS }, () => ({ active: false, x: 0, y: 0, vy: 0, dmg: 1, enemy: false }));
  const MAX_COINS = 24;
  const coins = Array.from({ length: MAX_COINS }, () => ({ active: false, x: 0, y: 0, val: 10, t: 0 }));
  const MAX_POWS = 4;
  const roadPows = Array.from({ length: MAX_POWS }, () => ({ active: false, x: 0, y: 0, kind: 'shield', t: 0 }));
  const MAX_SIGNS = 3;
  const signs = Array.from({ length: MAX_SIGNS }, () => ({ active: false, y: 0, text: '', bridge: false }));
  const MAX_WEATHER = 56;
  const weather = Array.from({ length: MAX_WEATHER }, (_, i) => ({
    x: (i * 73) % 420, y: (i * 97) % 860, len: 10 + (i % 4) * 5, sp: 520 + (i % 5) * 90
  }));

  const take = (pool) => {
    for (let i = 0; i < pool.length; i++) if (!pool[i].active) { pool[i].active = true; return pool[i]; }
    return null;
  };

  // ---- Motor Sesi (core/engine-sound.js) ----
  const eng = createEngineSound('rally');
  const engOpts = { active: true, turbo: false, skid: 0, speed: 300 };

  function flushQuest() {
    if (questProg > 0) { progressQuest('q_survivor', questProg); questProg = 0; }
  }

  // ---- Kontroller: Mobil göreceli kaydırma + şerit dokunuşu + SİLAH & TURBO butonları ----
  let dragId = null, dragLastX = 0, dragMoved = 0, targetTapX = null;
  let fireHeld = false;

  function triggerTurbo() {
    if (pl.turboT > 0 || pl.turbo < 35) return false;
    pl.turboT = 2.6 + (pl.turbo / 100) * 2.2;
    pl.turbo = Math.max(0, pl.turbo - 35);
    AudioManager.sfx('fever');
    driveFx('nitro');
    Juice.shake(4, 0.22);
    Juice.text(pl.x, playerY - 58, '{i:high-voltage} TURBO OVERDRIVE!', { color: '#38bdf8', size: 16, force: true });
    return true;
  }

  function fireWeapon() {
    if (pl.fireCd > 0 || pl.ammo <= 0) return false;
    pl.ammo--;
    pl.fireCd = 0.22;
    const dmg = Math.round((18 + atk * 0.32) * (1 + (lvlEff - 1) * 0.02));
    for (const dx of [-13, 13]) {
      const b = take(bolts);
      if (!b) break;
      b.x = pl.x + dx; b.y = playerY - 40; b.vy = -820; b.dmg = dmg; b.enemy = false;
    }
    AudioManager.sfx('laser');
    Juice.spark(pl.x, playerY - 44, '#38bdf8', 5);
    return true;
  }

  function hitBtn(px, py, btn) {
    const dx = px - btn.x, dy = py - btn.y;
    return dx * dx + dy * dy <= (btn.r + 14) * (btn.r + 14);
  }

  bindCanvasTouch({
    down(ptr) {
      if (hitBtn(ptr.x, ptr.y, btnTurbo)) {
        ptr.role = 'turbo';
        triggerTurbo();
        return;
      }
      if (hitBtn(ptr.x, ptr.y, btnFire)) {
        ptr.role = 'fire';
        fireHeld = true;
        fireWeapon();
        return;
      }
      if (dragId == null) {
        dragId = ptr.id;
        dragLastX = ptr.x;
        dragMoved = 0;
        ptr.role = 'steer';
      }
    },
    move(ptr) {
      if (ptr.id === dragId) {
        const dx = ptr.x - dragLastX;
        dragLastX = ptr.x;
        dragMoved += Math.abs(dx);
        targetTapX = null;
        pl.x += dx * 1.25;
        pl.vx = dx * 22;
      }
    },
    up(ptr) {
      if (ptr.role === 'fire') fireHeld = false;
      if (ptr.id === dragId) {
        if (dragMoved < 10 && ptr.x >= roadX - 24 && ptr.x <= roadX + roadW + 24) {
          const li = Math.max(0, Math.min(LANES - 1, Math.floor((ptr.x - roadX) / laneW)));
          targetTapX = laneX(li);
        }
        dragId = null;
      }
    }
  });

  // ---- Trafik, Altın, Güçlendirme ve Boss Üretimi ----
  function laneFree(lane, minY) {
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (!c.active) continue;
      if ((c.lane === lane || c.targetLane === lane) && c.y < minY) return false;
    }
    return true;
  }

  function pickTrafficKind() {
    const r = rnd();
    if (lvlEff >= 3 && r < 0.11) return 'police';
    if (lvlEff >= 2 && r < 0.21) return 'barricade';
    if (r < 0.34) return 'taxi';
    if (r < 0.48) return 'truck';
    if (r < 0.62) return 'suv';
    if (r < 0.75) return 'coupe';
    if (r < 0.87) return 'van';
    return 'sedan';
  }

  function spawnTraffic() {
    let blockedNearTop = 0;
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (c.active && c.y < 175) blockedNearTop++;
    }
    if (blockedNearTop >= LANES - 1) return;

    const startLane = Math.floor(rnd() * LANES);
    let lane = -1;
    for (let k = 0; k < LANES; k++) {
      const cand = (startLane + k) % LANES;
      if (laneFree(cand, 160)) { lane = cand; break; }
    }
    if (lane < 0) return;

    const kind = boss && rnd() < 0.45 ? 'barricade' : pickTrafficKind();
    const sp = TRAFFIC_SPECS[kind];
    const c = take(cars);
    if (!c) return;
    c.kind = kind;
    c.sprIdx = Math.floor(rnd() * sp.cols.length);
    c.lane = lane;
    c.targetLane = lane;
    c.x = laneX(lane);
    c.y = -sp.h * 0.75 - 20;
    c.w = sp.w;
    c.h = sp.h;
    c.spd = kind === 'barricade' ? 0 : pl.baseSpd * (sp.spd + rnd() * 0.10);
    c.hp = sp.hp;
    c.maxHp = sp.hp;
    c.nearDone = false;
    c.blinkDir = 0;
    c.blinkT = 0;
    c.braking = false;
    c.flash = 0;
    c.knocked = 0;
  }

  function spawnCoinArc() {
    const lane = Math.floor(rnd() * LANES);
    const n = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const co = take(coins);
      if (!co) break;
      co.x = laneX(lane);
      co.y = -30 - i * 44;
      co.val = 12;
      co.t = i * 0.35;
    }
  }

  function spawnRoadPower() {
    const p = take(roadPows);
    if (!p) return;
    const kinds = ['shield', 'magnet', 'x2', 'slow'];
    p.x = laneX(Math.floor(rnd() * LANES));
    p.y = -30;
    p.kind = kinds[Math.floor(rnd() * kinds.length)];
    p.t = 0;
  }

  function spawnBoss() {
    bossSpawned = true;
    bossBanner = 2.1;
    const mega = campaign && bp.mega;
    const hp = Math.round((240 + lvlEff * 26) * (mega ? 1.35 : 1));
    boss = {
      x: roadX + roadW * 0.5,
      targetX: roadX + roadW * 0.5,
      y: -110,
      w: Math.min(112, laneW * 1.65),
      h: 146,
      hp, maxHp: hp,
      mega,
      name: mega ? '{i:crown} MEGA TİTAN ZIRHLI TIR' : 'TİTAN ZIRHLI TIR',
      phase2: false,
      moveCd: 2.2,
      fireCd: 1.8,
      teleLane: -1,
      teleT: 0,
      flash: 0
    };
    AudioManager.sfx('ulti');
    driveFx('horn');
    Juice.shake(5, 0.3);
  }

  function hurtPlayer(dmg) {
    if (god || pl.inv > 0 || pl.turboT > 0 || superT > 0) return;
    if (Run.absorb(pl.x, playerY)) { pl.inv = 1.1; return; }
    pl.hp = Math.max(0, pl.hp - dmg);
    pl.inv = 1.15;
    pl.spd = Math.max(115, pl.spd * 0.62);
    pl.draftT = 0;
    Run.breakCombo();
    AudioManager.sfx('hit');
    driveFx('crash');
    Juice.shake(6, 0.24);
    Juice.hitstop(32);
    Juice.burst(pl.x, playerY, '#ef4444', 14, 240);
  }

  function smashCar(c, fromTurbo = false) {
    c.knocked = (c.x >= pl.x ? 1 : -1) * (fromTurbo ? 340 : 220);
    c.hp = 0;
    smashed++; questProg++;
    const pts = Run.award(TRAFFIC_SPECS[c.kind].pts, c.x, c.y);
    score += pts;
    Run.hit(c.x, c.y);
    pl.turbo = Math.min(100, pl.turbo + 12);
    AudioManager.sfx('tnt');
    Juice.burst(c.x, c.y, '#fb923c', 14, 260);
    Juice.burst(c.x, c.y, '#fde047', 8, 200);
    Juice.shake(3.5, 0.14);
  }

  function endRun(victory) {
    eng.stop();
    flushQuest();
    if (campaign && victory) {
      const hpFrac = Math.max(0, pl.hp) / pl.maxHp;
      const stars = hpFrac > 0.62 ? 3 : hpFrac > 0.30 ? 2 : 1;
      driveFx('horn');
      finishGame(true, score + L * 45 + Math.round(hpFrac * 300), 'Turbo Otoyol',
        `TİTAN TIR devrildi! ${nearMisses} makas • ${Math.round(distM)} m${bp.mega ? ' (2x altın)' : ''}`,
        { stars, goldMult: bp.mega ? 2 : 1 });
    } else if (campaign) {
      finishGame(false, score, 'Turbo Otoyol', `Araç hasar aldı • ${Math.round(distM)} m • ${nearMisses} makas`);
    } else {
      finishGame(false, score + Math.round(distM * 0.5), 'Sonsuz Otoyol', `${Math.round(distM)} m • ${nearMisses} makas`);
    }
  }

  /* ---- Çizim Yardımcıları ---- */
  function drawRoadAndEnv(g, w, h, gfx) {
    g.fillStyle = atmo.bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = atmo.shoulder;
    g.fillRect(Math.max(0, roadX - 28), 0, 28, h);
    g.fillRect(roadX + roadW, 0, Math.min(28, w - (roadX + roadW)), h);

    g.fillStyle = atmo.roadA;
    g.fillRect(roadX, 0, roadW, h);
    if (gfx !== 'low' && asphaltStrip) {
      const oy = (roadScroll % 128) - 128;
      for (let y = oy; y < h; y += 128) g.drawImage(asphaltStrip, roadX, y);
    }

    if (atmo.wet && gfx !== 'low') {
      g.fillStyle = atmo.tint;
      g.fillRect(roadX + 10, 0, roadW - 20, h);
    }

    // Süpürülen sokak lambası ışık havuzları
    const lampStep = 210;
    const lampOff = (roadScroll * 0.92) % lampStep;
    g.fillStyle = atmo.lamp;
    for (let y = lampOff - lampStep; y < h + lampStep; y += lampStep) {
      g.beginPath(); g.ellipse(roadX + 36, y, 72, 34, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(roadX + roadW - 36, y + lampStep * 0.5, 72, 34, 0, 0, TAU); g.fill();
    }

    // Bariyerler ve yansıtıcı kedi gözleri
    g.fillStyle = atmo.rail;
    g.fillRect(roadX - 7, 0, 7, h);
    g.fillRect(roadX + roadW, 0, 7, h);
    g.fillStyle = atmo.edge;
    g.fillRect(roadX + 2, 0, 3, h);
    g.fillRect(roadX + roadW - 5, 0, 3, h);

    const postStep = 64;
    const postOff = roadScroll % postStep;
    g.fillStyle = atmo.lampBulb;
    for (let y = postOff - postStep; y < h + postStep; y += postStep) {
      g.fillRect(roadX - 5, y, 3, 7);
      g.fillRect(roadX + roadW + 2, y, 3, 7);
    }

    // Şerit kesikli çizgileri
    g.fillStyle = atmo.dash;
    const dashStep = 76;
    const dashOff = roadScroll % dashStep;
    for (let l = 1; l < LANES; l++) {
      const lx = roadX + l * laneW - 1.5;
      for (let y = dashOff - dashStep; y < h + dashStep; y += dashStep) {
        g.fillRect(lx, y, 3, 34);
      }
    }
  }

  function drawWetReflections(g, gfx) {
    if (!atmo.wet || gfx === 'low') return;
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (!c.active || c.kind === 'barricade') continue;
      g.fillStyle = c.braking ? 'rgba(239,68,68,0.28)' : 'rgba(220,38,38,0.14)';
      g.fillRect(c.x - c.w * 0.36, c.y + c.h * 0.42, c.w * 0.72, 24);
      if (c.kind === 'police') {
        const blue = Math.floor(sirenPhase * 9) % 2 === 0;
        g.fillStyle = blue ? 'rgba(59,130,246,0.24)' : 'rgba(239,68,68,0.24)';
        g.beginPath(); g.ellipse(c.x, c.y, 44, 28, 0, 0, TAU); g.fill();
      }
    }
    g.fillStyle = paint.under;
    g.beginPath(); g.ellipse(pl.x, playerY + 18, 28, 46, 0, 0, TAU); g.fill();
  }

  function drawOverheadGantries(g) {
    for (let i = 0; i < MAX_SIGNS; i++) {
      const s = signs[i];
      if (!s.active) continue;
      if (s.bridge) {
        g.fillStyle = 'rgba(0,0,0,0.42)';
        g.fillRect(roadX - 24, s.y + 18, roadW + 48, 34);
        g.fillStyle = '#1e293b';
        g.fillRect(roadX - 28, s.y, roadW + 56, 22);
        g.fillStyle = '#334155';
        g.fillRect(roadX - 28, s.y + 3, roadW + 56, 4);
      } else {
        g.fillStyle = '#334155';
        g.fillRect(roadX - 10, s.y + 10, roadW + 20, 4);
        const bw = Math.min(200, roadW * 0.62), bx = roadX + (roadW - bw) * 0.5;
        g.fillStyle = atmo.signBg;
        Gfx.rrect(g, bx, s.y - 6, bw, 28, 5); g.fill();
        g.strokeStyle = atmo.signRim; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#ffffff';
        g.font = '800 11px Outfit, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(s.text, bx + bw * 0.5, s.y + 8);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      }
    }
  }

  function drawWeatherAndSpeed(g, w, h, gfx) {
    const n = gfx === 'low' ? 18 : gfx === 'mid' ? 34 : MAX_WEATHER;
    if (atmo.weather === 'rain' || atmo.weather === 'cyber') {
      g.strokeStyle = atmo.weather === 'cyber' ? 'rgba(52,211,153,0.22)' : 'rgba(186,230,253,0.18)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const p = weather[i];
        g.moveTo(p.x, p.y); g.lineTo(p.x - 2.5, p.y + p.len);
      }
      g.stroke();
    } else {
      g.fillStyle = atmo.weather === 'ember' ? 'rgba(251,146,60,0.45)' : atmo.weather === 'stars' ? 'rgba(253,230,138,0.40)' : 'rgba(224,242,254,0.42)';
      for (let i = 0; i < n; i++) {
        const p = weather[i];
        g.fillRect(p.x, p.y, 2.2, 2.2);
      }
    }
    if (pl.turboT > 0 && !prefersReducedMotion()) {
      g.strokeStyle = 'rgba(56,189,248,0.34)';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 14; i++) {
        const lx = i % 2 === 0 ? roadX * (0.2 + (i % 5) * 0.16) : roadX + roadW + (w - roadX - roadW) * (0.15 + (i % 5) * 0.16);
        const ly = ((t * 1400 + i * 97) % (h + 120)) - 60;
        g.moveTo(lx, ly); g.lineTo(lx, ly + 48);
      }
      g.stroke();
    }
  }

  function drawThumbControls(g) {
    const fReady = pl.ammo > 0 && pl.fireCd <= 0;
    g.fillStyle = fReady ? 'rgba(15,23,42,0.82)' : 'rgba(15,23,42,0.52)';
    g.beginPath(); g.arc(btnFire.x, btnFire.y, btnFire.r, 0, TAU); g.fill();
    g.lineWidth = 2.4; g.strokeStyle = fReady ? '#f43f5e' : 'rgba(148,163,184,0.35)'; g.stroke();
    g.fillStyle = fReady ? '#ffffff' : '#64748b';
    g.font = '900 10px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    drawText(g, '{i:high-voltage}', btnFire.x, btnFire.y - 6);
    g.fillText('SİLAH', btnFire.x, btnFire.y + 10);
    for (let i = 0; i < pl.maxAmmo; i++) {
      const a = Math.PI * 0.72 + (i / (pl.maxAmmo - 1)) * Math.PI * 0.56;
      const ax = btnFire.x + Math.cos(a) * (btnFire.r + 7);
      const ay = btnFire.y + Math.sin(a) * (btnFire.r + 7);
      g.fillStyle = i < pl.ammo ? '#fb7185' : 'rgba(148,163,184,0.28)';
      g.beginPath(); g.arc(ax, ay, 2.5, 0, TAU); g.fill();
    }

    const tReady = pl.turbo >= 35 || pl.turboT > 0;
    const tFrac = pl.turboT > 0 ? Math.min(1, pl.turboT / 3.5) : pl.turbo / 100;
    g.fillStyle = pl.turboT > 0 ? 'rgba(14,116,144,0.88)' : tReady ? 'rgba(15,23,42,0.84)' : 'rgba(15,23,42,0.55)';
    g.beginPath(); g.arc(btnTurbo.x, btnTurbo.y, btnTurbo.r, 0, TAU); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.14)'; g.stroke();
    g.lineWidth = 3.2; g.strokeStyle = pl.turboT > 0 ? '#38bdf8' : tReady ? '#f59e0b' : '#475569';
    g.beginPath(); g.arc(btnTurbo.x, btnTurbo.y, btnTurbo.r, -Math.PI / 2, -Math.PI / 2 + TAU * tFrac); g.stroke();
    g.fillStyle = tReady ? '#ffffff' : '#64748b';
    drawText(g, '{i:fire}', btnTurbo.x, btnTurbo.y - 6);
    g.fillText(pl.turboT > 0 ? 'AKTİF' : 'TURBO', btnTurbo.x, btnTurbo.y + 10);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }

  return {
    ownParticles: false,
    onResize(nw, nh) { layout(nw, nh); pl.x = Math.max(roadX + 24, Math.min(roadX + roadW - 24, pl.x)); },
    onBlur() { eng.stop(); activePointers.clear(); dragId = null; fireHeld = false; },
    destroy() { eng.stop(); flushQuest(); },
    onKeyDown(code) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') triggerTurbo();
      if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyF') fireWeapon();
    },
    revive() {
      pl.hp = pl.maxHp; pl.inv = 3; pl.turbo = Math.max(pl.turbo, 60);
      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (c.active && Math.abs(c.y - playerY) < 210) c.active = false;
      }
      for (let i = 0; i < MAX_BOLTS; i++) if (bolts[i].active && bolts[i].enemy) bolts[i].active = false;
    },
    superStart() { superT = 6; pl.turboT = Math.max(pl.turboT, 4.5); return true; },
    __superT() { return superT; },
    __testWin() { won = true; },
    __god(on = true) { god = on; },
    __hpInfo() { return [pl.hp, pl.maxHp]; },
    __visual() { return { skin, depth: 3, style: 'highway' }; },
    __autopilot(on = true) { autopilot = on; },
    __skipToBoss() { distM = targetDistM; },
    __hurt(d = 20) { const h0 = pl.hp; hurtPlayer(d); return h0 - pl.hp; },
    __killNearest() {
      const c = cars.find((q) => q.active);
      if (c) { smashCar(c, true); return true; }
      return false;
    },
    __spawnPower(kind) { return !!Run.spawnPickup(pl.x + 2, playerY, kind, 8, 0); },
    debug() {
      return {
        mode: 'highway', level: L, campaign, world: world.id, distM: Math.round(distM), targetDistM,
        spd: Math.round(pl.spd), gear: pl.gear, turbo: Math.round(pl.turbo), turboT: +pl.turboT.toFixed(2),
        ammo: pl.ammo, hp: Math.round(pl.hp), maxHp: pl.maxHp, nearMisses, smashed, score,
        boss: boss ? { hp: Math.round(boss.hp), maxHp: boss.maxHp, name: boss.name } : null,
        activeCars: cars.filter((c) => c.active).length, eng: eng.debug()
      };
    },
    update(dt) {
      if (won) { endRun(true); return; }
      t += dt;
      sirenPhase += dt;
      if (superT > 0) superT -= dt;
      if (pl.inv > 0) pl.inv -= dt;
      if (pl.fireCd > 0) pl.fireCd -= dt;
      if (bossBanner > 0) bossBanner -= dt;

      if (!campaign) {
        const wIdx = Math.floor(distM / 1200) % ATMOS.length;
        atmo = ATMOS[wIdx];
        world = WORLDS[wIdx];
        const le = Math.min(50, 1 + Math.floor(distM / 280));
        if (le !== lvlEff) { lvlEff = le; D = arenaParams(lvlEff); }
        if (!boss && distM >= nextEndlessBossM) { nextEndlessBossM += 1800; spawnBoss(); }
      } else if (!bossSpawned && distM >= targetDistM) {
        spawnBoss();
      }

      const slowMul = Run.has('slow') ? 0.65 : 1;
      let targetSpd = pl.baseSpd * (0.95 + Math.min(0.35, t * 0.008));
      if (pl.turboT > 0) {
        pl.turboT = Math.max(0, pl.turboT - dt);
        targetSpd = pl.maxSpd * 1.32;
      } else if (superT > 0) {
        targetSpd = pl.maxSpd * 1.18;
      } else if (pl.draftT > 0) {
        targetSpd = Math.min(pl.maxSpd, targetSpd * 1.14);
      }
      if (boss) targetSpd = Math.min(targetSpd, pl.baseSpd * 1.05);
      pl.spd += (targetSpd - pl.spd) * Math.min(1, dt * 3.8);
      const pxPerSec = pl.spd * 2.65 * slowMul;
      const dM = (pl.spd / 3.6) * dt * slowMul;
      distM += dM;
      roadScroll += pxPerSec * dt;

      const gNow = Math.max(1, Math.min(6, Math.floor((pl.spd - 100) / 42) + 1));
      if (gNow > lastGear && pl.spd > 150) { driveFx('pop'); }
      lastGear = pl.gear = gNow;

      // Cephane dolumu (Boss savaşında daha hızlı)
      if (pl.ammo < pl.maxAmmo) {
        pl.ammoRegen += dt;
        if (pl.ammoRegen >= (boss ? 1.15 : 2.1)) { pl.ammoRegen = 0; pl.ammo++; }
      }
      if (fireHeld || keys['KeyW'] || keys['ArrowUp'] || keys['KeyF']) fireWeapon();
      if (keys['Space'] || keys['ShiftLeft']) triggerTurbo();

      const kx = (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0) - (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0);
      const steerSpd = 350 + (spdStat - 70) * 1.6;
      const grip = atmo.slip > 0 ? 7.5 : 14;
      if (autopilot) {
        let bestLane = 1, bestClear = -1;
        for (let l = 0; l < LANES; l++) {
          let nearY = 9999;
          for (let i = 0; i < MAX_CARS; i++) {
            const c = cars[i];
            if (c.active && Math.abs(c.x - laneX(l)) < laneW * 0.55 && c.y < playerY + 40) {
              nearY = Math.min(nearY, playerY - c.y);
            }
          }
          if (nearY > bestClear) { bestClear = nearY; bestLane = l; }
        }
        const dx = laneX(bestLane) - pl.x;
        pl.vx += (Math.max(-steerSpd, Math.min(steerSpd, dx * 7)) - pl.vx) * Math.min(1, dt * grip);
        pl.x += pl.vx * dt;
        if (boss && pl.ammo > 0) fireWeapon();
      } else if (kx !== 0) {
        targetTapX = null;
        pl.vx += (kx * steerSpd - pl.vx) * Math.min(1, dt * grip);
        pl.x += pl.vx * dt;
      } else if (targetTapX != null) {
        const dx = targetTapX - pl.x;
        if (Math.abs(dx) < 4) { pl.x = targetTapX; targetTapX = null; pl.vx *= 0.4; }
        else {
          pl.vx += (Math.max(-steerSpd * 1.1, Math.min(steerSpd * 1.1, dx * 9)) - pl.vx) * Math.min(1, dt * grip);
          pl.x += pl.vx * dt;
        }
      } else if (dragId == null) {
        pl.vx *= Math.pow(0.002, dt);
      }

      const minX = roadX + pl.w * 0.5 + 8, maxX = roadX + roadW - pl.w * 0.5 - 8;
      if (pl.x < minX) { pl.x = minX; pl.vx = 0; }
      if (pl.x > maxX) { pl.x = maxX; pl.vx = 0; }
      const targetTilt = Math.max(-0.20, Math.min(0.20, pl.vx * 0.00055));
      pl.tilt += (targetTilt - pl.tilt) * Math.min(1, dt * 14);

      const rpm = Math.max(0.18, Math.min(1.08, (pl.spd - 100) / 240));
      engOpts.turbo = pl.turboT > 0;
      engOpts.skid = Math.abs(pl.vx) > 250 ? Math.abs(pl.vx) * 0.65 : 0;
      engOpts.speed = pxPerSec;
      eng.update(rpm, pl.turboT > 0 ? 1 : 0.72, engOpts);
      AudioManager.setIntensity(boss ? 1 : Math.min(0.85, pl.spd / 320));

      // Islak asfaltta hafif lastik su spreyi
      if (atmo.wet && gfxLevel() !== 'low' && Math.random() < 0.35) {
        ParticlePool.spawn(pl.x - 16, playerY + 40, -18 + Math.random() * 14, 95, 'rgba(186,230,253,0.45)', 2.4, 0.22, 0);
        ParticlePool.spawn(pl.x + 16, playerY + 40, 4 + Math.random() * 14, 95, 'rgba(186,230,253,0.45)', 2.4, 0.22, 0);
      }

      for (let i = 0; i < MAX_WEATHER; i++) {
        const p = weather[i];
        p.y += (p.sp + pxPerSec * 0.55) * dt;
        p.x -= (atmo.weather === 'rain' || atmo.weather === 'cyber' ? 55 : 18) * dt;
        if (p.y > viewH + 20) { p.y = -20; p.x = (p.x + 137 + viewW) % (viewW + 40); }
        if (p.x < -10) p.x += viewW + 20;
      }

      signCd -= dt;
      if (signCd <= 0) {
        signCd = 3.6 + rnd() * 2.4;
        const s = take(signs);
        if (s) { s.y = -40; s.bridge = false; s.text = SIGNS_TR[signIdx++ % SIGNS_TR.length]; }
      }
      bridgeCd -= dt;
      if (bridgeCd <= 0) {
        bridgeCd = 9 + rnd() * 5;
        const s = take(signs);
        if (s) { s.y = -60; s.bridge = true; s.text = ''; }
      }
      for (let i = 0; i < MAX_SIGNS; i++) {
        const s = signs[i];
        if (!s.active) continue;
        s.y += pxPerSec * dt;
        if (s.y > viewH + 80) s.active = false;
      }

      spawnCd -= dt;
      if (spawnCd <= 0) {
        const baseInt = Math.max(0.36, 0.92 - lvlEff * 0.011);
        spawnCd = (boss ? baseInt * 1.45 : baseInt) * (0.78 + rnd() * 0.45);
        spawnTraffic();
      }
      coinCd -= dt;
      if (coinCd <= 0) { coinCd = 2.4 + rnd() * 2.0; spawnCoinArc(); }
      powerCd -= dt;
      if (powerCd <= 0) { powerCd = 12 + rnd() * 6; spawnRoadPower(); }

      Run.collectPickups(pl.x, playerY, 28, dt);

      // Kayan yol güçlendirmeleri
      for (let i = 0; i < MAX_POWS; i++) {
        const p = roadPows[i];
        if (!p.active) continue;
        p.t += dt;
        p.y += pxPerSec * 0.72 * dt;
        const dx = pl.x - p.x, dy = playerY - p.y, d = Math.hypot(dx, dy) || 1;
        if (d < 78 * Run.magnetMul) { p.x += (dx / d) * 260 * dt; p.y += (dy / d) * 260 * dt; }
        if (d < 34) {
          p.active = false;
          Run.power(p.kind, 0, p.x, p.y);
        } else if (p.y > viewH + 50) p.active = false;
      }

      let drafting = false;
      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (!c.active) continue;
        if (c.flash > 0) c.flash -= dt;

        if (c.knocked !== 0) {
          c.x += c.knocked * dt;
          c.y += (pxPerSec * 0.35) * dt;
          if (c.x < -80 || c.x > viewW + 80 || c.y > viewH + 140) c.active = false;
          continue;
        }

        c.braking = false;
        if (c.kind !== 'barricade') {
          for (let j = 0; j < MAX_CARS; j++) {
            if (i === j) continue;
            const o = cars[j];
            if (!o.active || o.knocked !== 0 || o.lane !== c.lane) continue;
            const gap = c.y - o.y - (c.h + o.h) * 0.5;
            if (gap > 0 && gap < 95 && c.spd > o.spd) {
              c.spd += (o.spd - c.spd) * Math.min(1, dt * 6);
              c.braking = true;
            }
          }
          if (c.kind !== 'truck' && c.blinkDir === 0 && c.y > 40 && c.y < playerY - 210 && rnd() < 0.0022) {
            const dir = rnd() < 0.5 ? -1 : 1;
            const nl = c.lane + dir;
            if (nl >= 0 && nl < LANES) {
              let ok = true;
              for (let j = 0; j < MAX_CARS; j++) {
                const o = cars[j];
                if (o.active && j !== i && (o.lane === nl || o.targetLane === nl) && Math.abs(o.y - c.y) < 135) { ok = false; break; }
              }
              if (ok) { c.blinkDir = dir; c.blinkT = 0.85; c.targetLane = nl; }
            }
          }
          if (c.blinkDir !== 0) {
            c.blinkT -= dt;
            if (c.blinkT <= 0) {
              const tx = laneX(c.targetLane);
              const dx = tx - c.x;
              if (Math.abs(dx) < 3) { c.x = tx; c.lane = c.targetLane; c.blinkDir = 0; }
              else c.x += Math.sign(dx) * Math.min(Math.abs(dx), 145 * dt);
            }
          }
        }

        const relVy = (pl.spd - c.spd) * 2.65 * slowMul;
        c.y += relVy * dt;
        if (c.y > viewH + 160) { c.active = false; continue; }

        const dx = Math.abs(pl.x - c.x);
        const dyFront = playerY - c.y;
        if (c.kind !== 'barricade' && dx < c.w * 0.48 && dyFront > (c.h + pl.h) * 0.5 && dyFront < (c.h + pl.h) * 0.5 + 115) {
          drafting = true;
        }

        const hitW = (pl.w + c.w) * 0.42;
        const hitH = (pl.h + c.h) * 0.42;
        if (dx < hitW && Math.abs(playerY - c.y) < hitH) {
          if (pl.turboT > 0 || superT > 0) {
            smashCar(c, true);
          } else {
            hurtPlayer(c.kind === 'truck' ? 32 : c.kind === 'barricade' ? 22 : 24);
            smashCar(c, false);
          }
          continue;
        }

        if (!c.nearDone && c.y > playerY - 12 && c.y < playerY + 42 && dx < (pl.w + c.w) * 0.5 + 32) {
          c.nearDone = true;
          nearMisses++; questProg++;
          const razor = dx < (pl.w + c.w) * 0.5 + 11;
          const pts = Run.nearMiss(pl.x, playerY - 26, razor ? 75 : 40);
          score += pts;
          pl.turbo = Math.min(100, pl.turbo + (razor ? 22 : 14));
          if (razor && pl.ammo < pl.maxAmmo) pl.ammo++;
          if (t - lastWhooshT > 0.14) { lastWhooshT = t; AudioManager.sfx('dash'); }
          if (razor) Juice.text(pl.x, playerY - 46, 'SIFIR GEÇİŞ!', { color: '#fbbf24', size: 15, force: true });
        }
      }

      if (drafting) {
        pl.draftT += dt;
        pl.turbo = Math.min(100, pl.turbo + 14 * dt);
        if (pl.draftT > 0.85) score += Math.round(28 * dt);
      } else {
        pl.draftT = Math.max(0, pl.draftT - dt * 3);
      }

      const magR = 78 * Run.magnetMul;
      for (let i = 0; i < MAX_COINS; i++) {
        const co = coins[i];
        if (!co.active) continue;
        co.t += dt;
        co.y += pxPerSec * 0.78 * dt;
        const dx = pl.x - co.x, dy = playerY - co.y, d = Math.hypot(dx, dy) || 1;
        if (d < magR) { co.x += (dx / d) * 340 * dt; co.y += (dy / d) * 340 * dt; }
        if (d < 30) {
          co.active = false;
          score += Run.award(co.val, co.x, co.y, { popup: false });
          pl.turbo = Math.min(100, pl.turbo + 4);
          if (t - lastCoinSfxT > 0.07) { lastCoinSfxT = t; AudioManager.sfx('coin'); }
        } else if (co.y > viewH + 40) co.active = false;
      }

      if (boss) {
        if (boss.flash > 0) boss.flash -= dt;
        const restY = Math.max(122, (uiInsets.top || 0) + 114);
        if (boss.y < restY) boss.y += (restY - boss.y) * Math.min(1, dt * 3.2);

        boss.moveCd -= dt;
        if (boss.moveCd <= 0) {
          boss.moveCd = boss.phase2 ? 1.55 : 2.3;
          const bLane = Math.floor(rnd() * (LANES - 1));
          boss.targetX = roadX + laneW * (bLane + 1);
        }
        boss.x += (boss.targetX - boss.x) * Math.min(1, dt * (boss.phase2 ? 3.8 : 2.5));

        if (boss.teleT > 0) {
          boss.teleT -= dt;
          if (boss.teleT <= 0) {
            const bx = laneX(boss.teleLane);
            const eb = take(bolts);
            if (eb) { eb.x = bx; eb.y = boss.y + boss.h * 0.45; eb.vy = 430 + lvlEff * 4; eb.dmg = 22; eb.enemy = true; }
            AudioManager.sfx('laser');
            boss.teleLane = -1;
          }
        } else {
          boss.fireCd -= dt;
          if (boss.fireCd <= 0) {
            boss.fireCd = boss.phase2 ? 1.15 : 1.75;
            boss.teleLane = Math.max(0, Math.min(LANES - 1, Math.floor((pl.x - roadX) / laneW)));
            boss.teleT = 0.65;
          }
        }

        if (!boss.phase2 && boss.hp < boss.maxHp * 0.45) {
          boss.phase2 = true;
          Juice.text(boss.x, boss.y + 40, '{i:fire} FAZ 2 — AŞIRI YÜK!', { color: '#ef4444', size: 15, force: true });
          Juice.shake(5, 0.25);
        }

        if (boss.hp <= 0) {
          Juice.burst(boss.x, boss.y, '#fbbf24', 28, 340);
          Juice.burst(boss.x, boss.y, '#ef4444', 22, 280);
          Juice.hitstop(45);
          Juice.shake(7, 0.35);
          AudioManager.sfx('tnt');
          score += Run.award(600, boss.x, boss.y);
          boss = null;
          if (campaign) { endRun(true); return; }
        }
      }

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        b.y += b.vy * dt;
        if (b.y < -30 || b.y > viewH + 30) { b.active = false; continue; }
        if (b.enemy) {
          if (Math.abs(b.x - pl.x) < 22 && Math.abs(b.y - playerY) < 34) {
            b.active = false;
            hurtPlayer(b.dmg);
          }
        } else {
          let hit = false;
          if (boss && Math.abs(b.x - boss.x) < boss.w * 0.48 && Math.abs(b.y - boss.y) < boss.h * 0.48) {
            boss.hp -= b.dmg;
            boss.flash = 0.08;
            hit = true;
            Juice.spark(b.x, b.y, '#fde047', 5);
          }
          if (!hit) {
            for (let j = 0; j < MAX_CARS; j++) {
              const c = cars[j];
              if (!c.active || c.knocked !== 0) continue;
              if (Math.abs(b.x - c.x) < c.w * 0.52 && Math.abs(b.y - c.y) < c.h * 0.52) {
                c.hp -= 1; c.flash = 0.08; hit = true;
                if (c.hp <= 0) smashCar(c, false);
                else Juice.spark(b.x, b.y, '#fb923c', 4);
                break;
              }
            }
          }
          if (hit) b.active = false;
        }
      }

      score += Math.round(dM * 0.65);
      if (pl.hp <= 0) { endRun(false); return; }

      Run.setScore(score);
      setHudText('hudStat1', `{i:racing-car} ${Math.round(pl.spd)} km/s • ${score}`);
      setHudText('hudStat2', boss
        ? `{i:crown} TİTAN %${Math.max(0, Math.ceil((boss.hp / boss.maxHp) * 100))}`
        : campaign
          ? `{i:chequered-flag} ${Math.max(0, Math.ceil(targetDistM - distM))} m`
          : `{i:chequered-flag} ${Math.round(distM)} m`);
    },
    draw(g, w, h) {
      const gfx = gfxLevel();
      drawRoadAndEnv(g, w, h, gfx);
      drawWetReflections(g, gfx);

      if (boss && boss.teleLane >= 0 && boss.teleT > 0) {
        const tx = roadX + boss.teleLane * laneW;
        g.fillStyle = Math.floor(t * 18) % 2 === 0 ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.09)';
        g.fillRect(tx + 3, boss.y + boss.h * 0.35, laneW - 6, h - boss.y);
      }

      // Altınlar
      for (let i = 0; i < MAX_COINS; i++) {
        const co = coins[i];
        if (!co.active) continue;
        const sc = 0.72 + Math.abs(Math.cos(co.t * 5)) * 0.28;
        g.fillStyle = '#f59e0b';
        g.beginPath(); g.ellipse(co.x, co.y, 9 * sc, 9, 0, 0, TAU); g.fill();
        g.fillStyle = '#fef08a';
        g.beginPath(); g.ellipse(co.x, co.y, 5 * sc, 5, 0, 0, TAU); g.fill();
      }

      // Kayan yol güçlendirmeleri
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < MAX_POWS; i++) {
        const p = roadPows[i];
        if (!p.active) continue;
        const def = Run.POWERS[p.kind];
        if (!def) continue;
        const py = p.y + Math.sin(p.t * 5) * 3;
        g.fillStyle = 'rgba(8,12,28,0.86)';
        g.beginPath(); g.arc(p.x, py, 16, 0, TAU); g.fill();
        g.lineWidth = 2.4; g.strokeStyle = def.col; g.stroke();
        g.font = '900 15px Outfit, sans-serif'; g.fillStyle = '#ffffff';
        drawText(g, def.icon, p.x, py + 1);
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      Run.drawPickups(g);

      // Trafik araçları
      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (!c.active) continue;
        const spr = trafficSpr[c.kind][c.sprIdx];
        g.save();
        g.translate(c.x, c.y);
        if (c.knocked !== 0) g.rotate(c.knocked * 0.0022);
        else if (c.blinkDir !== 0 && c.blinkT <= 0) g.rotate(c.blinkDir * 0.09);
        g.drawImage(spr, -c.w * 0.5, -c.h * 0.5, c.w, c.h);

        if (c.blinkDir !== 0 && Math.floor(t * 12) % 2 === 0) {
          g.fillStyle = '#fbbf24';
          const sx = c.blinkDir > 0 ? c.w * 0.40 : -c.w * 0.40;
          g.beginPath(); g.arc(sx, c.h * 0.44, 3.6, 0, TAU); g.fill();
          g.beginPath(); g.arc(sx, -c.h * 0.42, 3.2, 0, TAU); g.fill();
        }
        if (c.braking && c.kind !== 'barricade') {
          g.fillStyle = '#ff2e55';
          g.fillRect(-c.w * 0.36, c.h * 0.42, c.w * 0.26, 4);
          g.fillRect(c.w * 0.10, c.h * 0.42, c.w * 0.26, 4);
        }
        if (c.kind === 'police') {
          const blue = Math.floor(sirenPhase * 10) % 2 === 0;
          g.fillStyle = blue ? '#60a5fa' : '#f87171';
          g.beginPath(); g.arc(blue ? 7 : -7, 2, 7.5, 0, TAU); g.fill();
        }
        if (c.flash > 0) {
          g.fillStyle = 'rgba(255,255,255,0.55)';
          g.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        }
        g.restore();
      }

      if (boss) {
        g.save();
        g.translate(boss.x, boss.y);
        g.drawImage(bossSpr, -boss.w * 0.5, -boss.h * 0.5, boss.w, boss.h);
        if (boss.flash > 0) {
          g.fillStyle = 'rgba(255,255,255,0.45)';
          Gfx.rrect(g, -boss.w * 0.45, -boss.h * 0.45, boss.w * 0.9, boss.h * 0.9, 8); g.fill();
        }
        if (boss.phase2 && Math.floor(t * 14) % 2 === 0) {
          g.fillStyle = 'rgba(239,68,68,0.45)';
          g.beginPath(); g.arc(0, 4, 18, 0, TAU); g.fill();
        }
        g.restore();
      }

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        if (b.enemy) {
          g.fillStyle = '#ef4444';
          Gfx.rrect(g, b.x - 4, b.y - 12, 8, 22, 4); g.fill();
          g.fillStyle = '#fde047';
          g.fillRect(b.x - 1.5, b.y - 8, 3, 14);
        } else {
          g.fillStyle = '#38bdf8';
          Gfx.rrect(g, b.x - 3, b.y - 14, 6, 26, 3); g.fill();
          g.fillStyle = '#ffffff';
          g.fillRect(b.x - 1, b.y - 10, 2, 16);
          if (weaponImg && weaponImg.complete && gfx === 'high') {
            g.globalAlpha = 0.65;
            g.drawImage(weaponImg, b.x - 7, b.y - 7, 14, 14);
            g.globalAlpha = 1;
          }
        }
      }

      // Oyuncu GT Süper Aracı (Yarış Kırmızısı)
      if (!(pl.inv > 0 && Math.floor(pl.inv * 18) % 2 === 0)) {
        g.save();
        g.translate(pl.x, playerY);
        g.rotate(pl.tilt);

        g.fillStyle = pl.turboT > 0 ? 'rgba(56,189,248,0.16)' : 'rgba(254,249,195,0.13)';
        g.beginPath();
        g.moveTo(-14, -40); g.lineTo(-42, -195); g.lineTo(-2, -195); g.lineTo(-6, -40);
        g.moveTo(6, -40); g.lineTo(2, -195); g.lineTo(42, -195); g.lineTo(14, -40);
        g.fill();

        if (pl.draftT > 0.2) {
          g.strokeStyle = 'rgba(253,224,71,0.52)'; g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(-26, -34); g.lineTo(-28, 34);
          g.moveTo(26, -34); g.lineTo(28, 34);
          g.stroke();
        }

        if (pl.turboT > 0 || superT > 0) {
          const fl = 22 + Math.sin(t * 55) * 9;
          for (const ex of [-7, 7]) {
            g.fillStyle = '#38bdf8';
            g.beginPath(); g.moveTo(ex - 4, 44); g.lineTo(ex, 44 + fl); g.lineTo(ex + 4, 44); g.closePath(); g.fill();
            g.fillStyle = '#fef08a';
            g.beginPath(); g.moveTo(ex - 2, 44); g.lineTo(ex, 44 + fl * 0.58); g.lineTo(ex + 2, 44); g.closePath(); g.fill();
          }
        }

        g.drawImage(playerSpr, -26, -48, 52, 96);

        if (Run.has('shield') || pl.turboT > 0 || superT > 0) {
          g.strokeStyle = pl.turboT > 0 ? 'rgba(56,189,248,0.68)' : 'rgba(56,189,248,0.55)';
          g.lineWidth = 2.4;
          g.beginPath(); g.ellipse(0, 0, 31, 52, 0, 0, TAU); g.stroke();
        }
        g.restore();
      }

      drawOverheadGantries(g);
      drawWeatherAndSpeed(g, w, h, gfx);

      const hudOff = uiInsets.top || 0;
      if (hudOff) { g.save(); g.translate(0, hudOff); }
      Run.hudTop = hudOff + 36;
      const bw = Math.min(148, w * 0.37);
      Gfx.bar(g, 12, 10, bw, 11, pl.hp / pl.maxHp, '#ef4444', '#fb923c');
      Gfx.bar(g, 12, 25, bw, 7, pl.turbo / 100, '#38bdf8', '#f59e0b');
      g.fillStyle = 'rgba(11,15,26,0.85)';
      Gfx.rrect(g, 18 + bw, 9, 34, 23, 7); g.fill();
      g.strokeStyle = pl.turboT > 0 ? '#38bdf8' : 'rgba(255,255,255,0.18)'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = pl.turboT > 0 ? '#38bdf8' : '#fbbf24';
      g.font = '900 12px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`G${pl.gear}`, 18 + bw + 17, 21);

      if (boss) {
        const bbw = Math.min(w - 24, 300), bx = (w - bbw) * 0.5, by = 44;
        Gfx.bar(g, bx, by, bbw, 12, boss.hp / boss.maxHp, boss.phase2 ? '#ef4444' : '#f43f5e', '#fbbf24');
        g.fillStyle = '#ffffff'; g.font = '900 11px Outfit, sans-serif';
        drawText(g, boss.name, w * 0.5, by + 24);
      } else if (campaign) {
        const frac = Math.min(1, distM / targetDistM);
        Gfx.bar(g, w - 12 - bw, 10, bw, 9, frac, '#f59e0b', '#ef4444');
        g.fillStyle = '#e2e8f0'; g.font = '800 10px Outfit, sans-serif'; g.textAlign = 'right';
        drawText(g, `{i:chequered-flag} Boss'a ${Math.max(0, Math.ceil(targetDistM - distM))} m`, w - 12, 31);
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      if (hudOff) g.restore();

      drawThumbControls(g);

      if (bossBanner > 0) {
        g.globalAlpha = Math.min(1, bossBanner * 2);
        const bh = 46, by = h * 0.36;
        g.fillStyle = 'rgba(127,29,29,0.88)'; g.fillRect(0, by, w, bh);
        g.fillStyle = '#fde047'; g.font = '900 18px Space Grotesk, Outfit, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        drawText(g, '{i:warning} TİTAN ZIRHLI TIR ÖNÜNDE!', w * 0.5, by + bh * 0.5);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
      }
    }
  };
}
