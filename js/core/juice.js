/* SnapArcade AI — core/juice.js
 * Ortak "game juice" katmanı (60 FPS dostu): tüm mini oyunlar aynı modülü kullanır.
 *  - hitstop: kritik vuruşta 30-45 ms anlık donma (oyun güncellemesi durur, çizim sürer)
 *  - shake: mikro ekran sarsıntısı (prefers-reduced-motion açıksa kapalı)
 *  - burst: sabit havuzlu (64) hafif geometrik parçacıklar (kare / üçgen / çizgi)
 *  - text: sabit havuzlu (24) yükselen kısa yazılar (+50, x3 KOMBO, YAKIN GEÇİŞ, REKOR!)
 *  - comboSfx: kombo yükseldikçe tonu artan efekt (AudioManager üzerinden)
 * Bellek sıçraması yok: havuzlar bir kez ayrılır, nesneler yeniden kullanılır. ctx.shadowBlur kullanılmaz.
 */
import { AudioManager } from './audio-manager.js';
import { drawText } from '../ui/icons.js';
import { getLang, translateTokens } from './i18n.js';
const JFONT = [];
const juiceFont = (px) => JFONT[px] || (JFONT[px] = `900 ${px}px Outfit, sans-serif`);

const MAX_PARTS = 64;
const MAX_TEXTS = 24;
const HITSTOP_MAX = 0.045;
const SHAKE_MAX = 7;

const reducedMQ = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const reducedMotion = () => !!(reducedMQ && reducedMQ.matches);
export const prefersReducedMotion = reducedMotion;

// Tema paleti: oyunların kullandığı kanonik vurgu renkleri temaya göre eşlenir (Map araması; kare başına maliyet yok)
const CANON = ['#00f5d4', '#ff2e93', '#ffd166'];
const tintMap = new Map();
export function tint(col) { return tintMap.get(col) || col; }

export const Juice = (() => {
  const parts = Array.from({ length: MAX_PARTS }, () => ({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 4, col: '#fff', shape: 0, rot: 0, vr: 0, grav: 0 }));
  const texts = Array.from({ length: MAX_TEXTS }, () => ({ active: false, x: 0, y: 0, vy: 0, life: 0, max: 1, str: '', col: '#fff', size: 14, scale: 1 }));
  // v1.6.0: genişleyen çarpışma halkaları (sabit havuz)
  const rings = Array.from({ length: 12 }, () => ({ active: false, x: 0, y: 0, r0: 4, r1: 36, life: 0, max: 0.35, col: '#fff', w: 3 }));
  let partCursor = 0, textCursor = 0, ringCursor = 0;
  let hitstop = 0, shakeAmp = 0, shakeT = 0, shakeX = 0, shakeY = 0, clock = 0;
  let winStart = 0, winCount = 0; // yazı yağmurunu sınırla: 0.3 sn'de en fazla 5 sıradan yazı
  const stats = { hitstops: 0, shakes: 0, bursts: 0, texts: 0, rings: 0, sparks: 0 };

  // Havuz doluysa en eski nesne yeniden kullanılır (asla yeni nesne ayrılmaz)
  function takePart() { const p = parts[partCursor]; partCursor = (partCursor + 1) % MAX_PARTS; return p; }
  function takeText() { const tx = texts[textCursor]; textCursor = (textCursor + 1) % MAX_TEXTS; return tx; }

  return {
    /** Kritik an: 30-45 ms donma. */
    hitstop(ms = 35) { hitstop = Math.max(hitstop, Math.min(HITSTOP_MAX, ms / 1000)); stats.hitstops++; },
    /** Mikro sarsıntı (px). Azaltılmış hareket tercihinde hiçbir şey yapmaz. */
    shake(amp = 3, dur = 0.16) {
      if (reducedMotion()) return;
      shakeAmp = Math.max(shakeAmp, Math.min(SHAKE_MAX, amp));
      shakeT = Math.max(shakeT, dur);
      stats.shakes++;
    },
    /** Hafif geometrik parçacık patlaması (en fazla 16 adet / çağrı). */
    burst(x, y, col = '#ffd166', n = 10, speed = 170) {
      col = tint(col);
      const count = Math.min(16, n);
      for (let i = 0; i < count; i++) {
        const p = takePart();
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.6;
        const sp = speed * (0.45 + Math.random() * 0.75);
        p.active = true; p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 40;
        p.max = p.life = 0.35 + Math.random() * 0.3; p.size = 3 + Math.random() * 4; p.col = col;
        p.shape = i % 3; p.rot = Math.random() * 6.28; p.vr = (Math.random() - 0.5) * 12; p.grav = 380;
      }
      stats.bursts++;
    },
    /** Çarpışma halkası: noktadan genişleyip solan halka (v1.6.0). */
    ring(x, y, col = '#ffffff', r1 = 36, life = 0.35, w = 3) {
      const q = rings[ringCursor]; ringCursor = (ringCursor + 1) % rings.length;
      q.active = true; q.x = x; q.y = y; q.r0 = 4; q.r1 = r1; q.life = q.max = life; q.col = tint(col); q.w = w;
      stats.rings++;
    },
    /** Puan kıvılcımı: küçük, hızlı, yukarı saçılan parıltılar (Run.award çağırır). */
    spark(x, y, col = '#ffd166', n = 5) {
      col = tint(col);
      for (let i = 0; i < n; i++) {
        const p = takePart();
        const a = -Math.PI / 2 + (i / Math.max(1, n - 1) - 0.5) * 2.2;
        const sp = 90 + Math.random() * 80;
        p.active = true; p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
        p.max = p.life = 0.28 + Math.random() * 0.18; p.size = 2 + Math.random() * 2; p.col = col;
        p.shape = 0; p.rot = Math.random() * 6.28; p.vr = 8; p.grav = 260;
      }
      stats.sparks++;
    },
    /** Yükselen kısa yazı. opts: { color, size, life } */
    text(x, y, str, opts = {}) {
      if (getLang() === 'en') str = translateTokens(str); // v2.8.1: olay anında bir kez (karede değil)
      if (!opts.force) {
        if (clock - winStart > 0.3) { winStart = clock; winCount = 0; }
        if (++winCount > 5) return;
      }
      const tx = takeText();
      tx.active = true; tx.x = x; tx.y = y; tx.vy = -(opts.rise || 46); tx.str = String(str);
      tx.col = tint(opts.color || '#ffffff'); tx.size = opts.size || 14; tx.max = tx.life = opts.life || 0.85; tx.scale = 1.35;
      stats.texts++;
    },
    /** Tema paleti: [birincil, ikincil, altın]. Varsayılan Neon'da eşleme boş kalır. */
    setPalette(cols) {
      tintMap.clear();
      CANON.forEach((c, i) => { if (cols && cols[i] && cols[i].toLowerCase() !== c) tintMap.set(c, cols[i]); });
    },
    tint,
    /** Kombo efekti: her kademede ton yükselir (üst sınırlı). */
    comboSfx(combo) { AudioManager.sfx('combo', { pitch: 1 + Math.min(14, Math.max(0, combo - 1)) * 0.07 }); },

    /** Motor her karede çağırır. true dönerse bu karede oyun güncellemesi yapılmaz (hitstop). */
    step(dt) {
      clock += dt;
      if (shakeT > 0) {
        shakeT -= dt;
        const k = Math.max(0, shakeT) / 0.16;
        shakeX = Math.sin(clock * 91) * shakeAmp * k;
        shakeY = Math.cos(clock * 77) * shakeAmp * k;
        if (shakeT <= 0) { shakeAmp = 0; shakeX = shakeY = 0; }
      }
      // Parçacık ve yazılar hitstop sırasında da akmaya devam eder (donma yalnızca oyun dünyası için)
      for (let i = 0; i < MAX_PARTS; i++) {
        const p = parts[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) { p.active = false; continue; }
        p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      }
      for (const q of rings) { if (q.active && (q.life -= dt) <= 0) q.active = false; }
      for (let i = 0; i < MAX_TEXTS; i++) {
        const tx = texts[i];
        if (!tx.active) continue;
        tx.life -= dt;
        if (tx.life <= 0) { tx.active = false; continue; }
        tx.y += tx.vy * dt; tx.vy *= 0.94; tx.scale += (1 - tx.scale) * Math.min(1, dt * 14);
      }
      if (hitstop > 0) { hitstop -= dt; return true; }
      return false;
    },
    get shakeX() { return shakeX; },
    get shakeY() { return shakeY; },
    /** Oyun çiziminin üstüne (dünya koordinatında) çizer. */
    draw(g) {
      for (const q of rings) {
        if (!q.active) continue;
        const k = 1 - q.life / q.max;
        g.globalAlpha = Math.max(0, 1 - k) * 0.9;
        g.lineWidth = q.w * (1 - k * 0.6); g.strokeStyle = q.col;
        g.beginPath(); g.arc(q.x, q.y, q.r0 + (q.r1 - q.r0) * (1 - (1 - k) * (1 - k)), 0, Math.PI * 2); g.stroke();
      }
      for (let i = 0; i < MAX_PARTS; i++) {
        const p = parts[i];
        if (!p.active) continue;
        g.globalAlpha = Math.min(1, p.life / p.max * 1.4);
        g.fillStyle = p.col; g.strokeStyle = p.col;
        if (p.shape === 0) {
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); g.restore();
        } else if (p.shape === 1) {
          g.beginPath(); g.moveTo(p.x, p.y - p.size); g.lineTo(p.x + p.size, p.y + p.size * 0.7); g.lineTo(p.x - p.size, p.y + p.size * 0.7); g.closePath(); g.fill();
        } else {
          g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); g.stroke();
        }
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < MAX_TEXTS; i++) {
        const tx = texts[i];
        if (!tx.active) continue;
        g.globalAlpha = Math.min(1, tx.life / tx.max * 2.2);
        g.font = juiceFont(Math.round(tx.size * tx.scale)); // v2.5.1 önbellekli font dizesi (karede şablon yok)
        g.lineWidth = 3; g.strokeStyle = 'rgba(7, 10, 22, 0.92)';
        g.fillStyle = tx.col; drawText(g, tx.str, tx.x, tx.y, true); // v2.5.0 ikonlu metin (kontur yalnız yazıya)
      }
      g.globalAlpha = 1;
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    },
    /** Oyun değişince her şey sıfırlanır (havuzlar korunur). */
    reset() {
      for (const p of parts) p.active = false;
      for (const tx of texts) tx.active = false;
      for (const q of rings) q.active = false;
      hitstop = 0; shakeAmp = 0; shakeT = 0; shakeX = shakeY = 0;
    },
    debug() {
      return { activeParts: parts.filter((p) => p.active).length, activeTexts: texts.filter((t) => t.active).length, activeRings: rings.filter((q) => q.active).length,
        poolParts: MAX_PARTS, poolTexts: MAX_TEXTS, hitstop: +hitstop.toFixed(3), reducedMotion: reducedMotion(), texts: texts.filter((t) => t.active).map((t) => t.str), ...stats };
    }
  };
})();
