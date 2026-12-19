/* SnapArcade AI — core/skinfx.js (v1.6.0)
 * Kahraman görsel modelleri (Dükkân > {i:performing-arts} Görünüm). Kart görseli korunur; model arkasına ve önüne çizilen
 * katmanlardır. Durumsuz: hareket izi hız vektöründen türetilir (geçmiş dizisi yok, tahsis yok).
 * drawSkin(g, id, 'back' | 'front', x, y, r, t, face, vx, vy)  — (x,y) kahraman merkezi, r yarı boy.
 * Yalnızca düz renkler (kare başına degrade yok), shadowBlur yok.
 */
import { Gfx } from './engine.js';
import { equippedSkin } from '../config/cosmetics.js';

const TAU = Math.PI * 2;
/** Oyunun kuşanılmış modeli (oyun açılışında bir kez okunur). */
export const skinFor = (game) => equippedSkin(game);

function ribbon(g, x0, y0, dx, dy, len, wave, t, col, wdt) {
  g.strokeStyle = col; g.lineWidth = wdt; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x0, y0);
  for (let i = 1; i <= 4; i++) {
    const k = i / 4;
    g.lineTo(x0 + dx * len * k - dy * Math.sin(t * 12 + i) * wave * k, y0 + dy * len * k + dx * Math.sin(t * 12 + i) * wave * k);
  }
  g.stroke(); g.lineCap = 'butt';
}
function flame(g, x, y, dx, dy, len, wid, t) {
  const fl = len * (0.8 + 0.25 * Math.sin(t * 40));
  const px = -dy, py = dx;
  const tri = (L, W, col) => {
    g.fillStyle = col; g.beginPath();
    g.moveTo(x + px * W, y + py * W); g.lineTo(x + dx * L, y + dy * L); g.lineTo(x - px * W, y - py * W); g.closePath(); g.fill();
  };
  tri(fl, wid, 'rgba(239,68,68,0.75)'); tri(fl * 0.72, wid * 0.7, 'rgba(251,146,60,0.9)'); tri(fl * 0.42, wid * 0.42, 'rgba(254,240,138,0.95)');
}
// Hız yönünün tersi (iz yönü); durgunken face'e göre geri
function backDir(vx, vy, face) {
  const sp = Math.hypot(vx, vy);
  if (sp < 30) return [-face, 0.15, 0];
  return [-vx / sp, -vy / sp, Math.min(1, sp / 500)];
}

const MODELS = {
  ninja: {
    back(g, x, y, r, t, face, vx, vy) {
      const [bx, by, sp] = backDir(vx, vy, face);
      // bandana kuyrukları: hızla uzar, rüzgârda dalgalanır
      ribbon(g, x - face * r * 0.55, y - r * 0.55, bx, by * 0.4 + 0.12, r * (0.9 + sp * 0.9), 4, t, '#dc2626', 3.2);
      ribbon(g, x - face * r * 0.55, y - r * 0.5, bx, by * 0.4 + 0.32, r * (0.7 + sp * 0.7), 5, t + 1.3, '#991b1b', 2.4);
      // atkı
      ribbon(g, x - face * r * 0.3, y + r * 0.15, bx, by * 0.3 + 0.2, r * (0.6 + sp * 0.8), 3, t + 2, '#1f2937', 4);
    },
    front(g, x, y, r) {
      g.fillStyle = '#111827'; g.fillRect(x - r * 1.02, y - r * 0.72, r * 2.04, r * 0.26);
      g.fillStyle = '#dc2626'; g.fillRect(x - r * 1.02, y - r * 0.5, r * 2.04, r * 0.06);
      g.fillStyle = '#e5e7eb'; g.beginPath(); g.arc(x, y - r * 0.6, r * 0.09, 0, TAU); g.fill(); // alın plakası
    }
  },
  mech: {
    back(g, x, y, r, t, face, vx, vy) {
      g.fillStyle = '#475569';
      Gfx.rrect(g, x - r * 1.25, y - r * 0.55, r * 0.42, r * 0.7, 4); g.fill(); // omuz zırhları
      Gfx.rrect(g, x + r * 0.83, y - r * 0.55, r * 0.42, r * 0.7, 4); g.fill();
      g.fillStyle = '#94a3b8'; g.fillRect(x - r * 1.18, y - r * 0.5, r * 0.28, 2); g.fillRect(x + r * 0.9, y - r * 0.5, r * 0.28, 2);
      if (vy < -40 || Math.abs(vx) > 160) { // jet botlar
        flame(g, x - r * 0.45, y + r * 1.02, 0, 1, r * 0.55, r * 0.16, t);
        flame(g, x + r * 0.45, y + r * 1.02, 0, 1, r * 0.55, r * 0.16, t + 0.5);
      }
    },
    front(g, x, y, r, t) {
      g.lineWidth = 3; g.strokeStyle = '#64748b';
      Gfx.rrect(g, x - r * 1.04, y - r * 1.04, r * 2.08, r * 2.08, r * 0.3); g.stroke();
      g.fillStyle = '#cbd5e1';
      for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(x + px * r * 0.86, y + py * r * 0.86, 2, 0, TAU); g.fill(); }
      g.fillStyle = `rgba(34,211,238,${0.55 + 0.3 * Math.sin(t * 6)})`; // parlayan vizör
      g.fillRect(x - r * 0.8, y - r * 0.38, r * 1.6, r * 0.14);
    }
  },
  phantom: {
    back(g, x, y, r, t, face, vx, vy) {
      const [bx, by] = backDir(vx, vy, face);
      for (let i = 3; i >= 1; i--) { // sisli iz
        g.fillStyle = `rgba(196,181,253,${0.1 + 0.06 * (3 - i)})`;
        g.beginPath(); g.arc(x + bx * r * i * 0.55, y + by * r * i * 0.55, r * (1 - i * 0.18), 0, TAU); g.fill();
      }
      g.lineWidth = 2; g.strokeStyle = 'rgba(167,139,250,0.75)';
      g.beginPath(); g.arc(x, y, r * 1.28, t * 2.5, t * 2.5 + 1.7); g.stroke();
      g.beginPath(); g.arc(x, y, r * 1.28, t * 2.5 + Math.PI, t * 2.5 + Math.PI + 1.7); g.stroke();
    },
    front(g, x, y, r, t) {
      g.lineWidth = 1.5; g.strokeStyle = 'rgba(237,233,254,0.55)';
      g.beginPath(); g.arc(x, y, r * 1.12, -t * 3, -t * 3 + 1.2); g.stroke();
      g.fillStyle = 'rgba(221,214,254,0.85)';
      for (let i = 0; i < 3; i++) { const a = t * 1.8 + i * 2.1; g.beginPath(); g.arc(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, 2.2, 0, TAU); g.fill(); }
    }
  },
  jet: {
    back(g, x, y, r, t, face, vx, vy) {
      const bx = x - face * r * 0.95;
      g.fillStyle = '#334155'; Gfx.rrect(g, bx - r * 0.3, y - r * 0.55, r * 0.6, r * 1.1, 5); g.fill();
      g.fillStyle = '#f97316'; g.fillRect(bx - r * 0.3, y - r * 0.12, r * 0.6, 3);
      g.fillStyle = '#94a3b8'; Gfx.rrect(g, bx - r * 0.22, y + r * 0.5, r * 0.44, r * 0.18, 2); g.fill();
      // alev + buhar izi
      flame(g, bx, y + r * 0.7, -face * 0.55, 0.85, r * (0.7 + Math.min(1, Math.abs(vy) / 400) * 0.5), r * 0.2, t);
      g.fillStyle = 'rgba(241,245,249,0.22)';
      for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(bx - face * r * i * 0.7, y + r * (0.9 + i * 0.12), r * 0.16 * (1 + i * 0.4), 0, TAU); g.fill(); }
    },
    front(g, x, y, r, t, face) {
      g.strokeStyle = '#475569'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - face * r * 0.9, y - r * 0.5); g.lineTo(x + face * r * 0.2, y + r * 0.1); g.stroke(); // askı
    }
  },
  dragon: {
    back(g, x, y, r, t, face) {
      const flap = Math.sin(t * 9) * 0.6;
      for (const side of [-1, 1]) {
        const sx = x + side * r * 0.35, sy = y - r * 0.2;
        const tipX = sx + side * r * 1.9, tipY = sy - r * (0.9 + flap * 0.9);
        g.fillStyle = side === face ? '#7f1d1d' : '#991b1b';
        g.beginPath(); g.moveTo(sx, sy);
        g.lineTo(tipX, tipY);
        g.lineTo(sx + side * r * 1.6, sy + r * (0.15 - flap * 0.3));
        g.lineTo(sx + side * r * 1.05, sy + r * (0.25 - flap * 0.2));
        g.lineTo(sx + side * r * 0.6, sy + r * 0.45);
        g.closePath(); g.fill();
        g.strokeStyle = '#fca5a5'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(sx, sy); g.lineTo(tipX, tipY); g.stroke();
      }
    },
    front(g, x, y, r) {
      g.fillStyle = '#fde68a';
      for (const side of [-1, 1]) { g.beginPath(); g.moveTo(x + side * r * 0.45, y - r * 0.85); g.lineTo(x + side * r * 0.62, y - r * 1.35); g.lineTo(x + side * r * 0.25, y - r * 0.92); g.closePath(); g.fill(); }
    }
  },
  meteor: {
    back(g, x, y, r, t, face, vx, vy) {
      const [bx, by, sp] = backDir(vx, vy, face);
      if (sp > 0.05) flame(g, x + bx * r * 0.6, y + by * r * 0.6, bx, by, r * (1.4 + sp * 2.2), r * 0.95, t);
    },
    front(g, x, y, r, t) {
      g.lineWidth = Math.max(2, r * 0.22); g.strokeStyle = '#57340f';
      g.beginPath(); g.arc(x, y, r * 0.95, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(251,146,60,0.9)'; g.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + t * 0.5; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); g.lineTo(x + Math.cos(a + 0.25) * r * 0.55, y + Math.sin(a + 0.25) * r * 0.55); g.stroke(); }
    }
  },
  plasma: {
    back(g, x, y, r, t) {
      g.fillStyle = 'rgba(56,189,248,0.16)'; g.beginPath(); g.arc(x, y, r * 1.55, 0, TAU); g.fill();
      g.fillStyle = 'rgba(56,189,248,0.22)'; g.beginPath(); g.arc(x, y, r * 1.25, 0, TAU); g.fill();
    },
    front(g, x, y, r, t) {
      g.strokeStyle = '#e0f2fe'; g.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const a0 = t * 4 + i * 2.1;
        g.beginPath();
        for (let k = 0; k <= 5; k++) {
          const a = a0 + k * 0.22, rr = r * (1.08 + ((k + i + Math.floor(t * 20)) % 2) * 0.22);
          const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
          if (k) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.stroke();
      }
      g.lineWidth = 2; g.strokeStyle = `rgba(125,211,252,${0.6 + 0.3 * Math.sin(t * 9)})`;
      g.beginPath(); g.arc(x, y, r * 1.02, 0, TAU); g.stroke();
    }
  },
  gold: {
    back(g, x, y, r, t) {
      g.lineWidth = 3; g.strokeStyle = 'rgba(250,204,21,0.55)';
      g.beginPath(); g.arc(x, y, r * 1.35, t * 1.6, t * 1.6 + Math.PI * 1.3); g.stroke();
      g.fillStyle = '#fde68a';
      for (let i = 0; i < 4; i++) { // dönen parıltılar
        const a = -t * 1.4 + i * Math.PI / 2, px = x + Math.cos(a) * r * 1.45, py = y + Math.sin(a) * r * 1.45, s = 2 + 1.5 * Math.abs(Math.sin(t * 5 + i));
        g.fillRect(px - s, py - 0.8, s * 2, 1.6); g.fillRect(px - 0.8, py - s, 1.6, s * 2);
      }
    },
    front(g, x, y, r) {
      g.lineWidth = 2.5; g.strokeStyle = '#facc15';
      Gfx.rrect(g, x - r * 1.02, y - r * 1.02, r * 2.04, r * 2.04, r * 0.32); g.stroke();
      // taç
      const cy = y - r * 1.02, cw = r * 1.1;
      g.fillStyle = '#facc15'; g.beginPath();
      g.moveTo(x - cw / 2, cy); g.lineTo(x - cw / 2, cy - r * 0.42); g.lineTo(x - cw / 4, cy - r * 0.2); g.lineTo(x, cy - r * 0.5);
      g.lineTo(x + cw / 4, cy - r * 0.2); g.lineTo(x + cw / 2, cy - r * 0.42); g.lineTo(x + cw / 2, cy); g.closePath(); g.fill();
      g.strokeStyle = '#a16207'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#ef4444'; g.beginPath(); g.arc(x, cy - r * 0.16, r * 0.08, 0, TAU); g.fill();
    }
  }
};
export const SKIN_MODEL_IDS = Object.keys(MODELS);
/** layer: 'back' (kahramandan önce) | 'front' (sonra). 'default' veya bilinmeyen id: hiçbir şey çizmez. */
export function drawSkin(g, id, layer, x, y, r, t, face = 1, vx = 0, vy = 0) {
  const m = MODELS[id];
  if (!m || !m[layer]) return;
  m[layer](g, x, y, r, t, face, vx, vy);
}
