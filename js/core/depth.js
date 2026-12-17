/* SnapArcade AI — core/depth.js (v1.6.0)
 * İlk 4 oyun için çok katmanlı arka plan derinliği + dinamik gölgeler.
 *  - createDepth(style, pal): 3 parallax katmanı (uzak siluet, orta siluet + ışıklar, yakın sis/toz) bir kez
 *    Gfx.layer ile (dpr x letterbox ölçeğinde) çizilir; her karede yalnızca drawImage (karo) yapılır.
 *    Stiller: city (gökdelen), peaks (karlı dağ), spires (volkanik iğne), forest (ağaç), clouds (yüzen ada + bulut denizi),
 *    top (yukarıdan bakış: yıldız/nebula + yüzen panel katmanı, iki eksende karo).
 *  - Light: yavaşça dönen güneş -> gölge ofseti zamanla kayar ("dinamik gölge"); castShadow yükseklikle küçülür/soluklaşır.
 * Kare başına degrade/nesne üretimi yok, shadowBlur yok.
 */
import { Gfx } from './engine.js';

/* ---------------- Işık ve gölge ---------------- */
export const Light = {
  /** Gölgenin yatay kayma katsayısı (yükseklik başına). ~ -0.55 .. +0.55, ~50 sn'lik döngü. */
  dx(t) { return Math.sin(t * 0.125) * 0.55; },
  /** Yukarıdan bakışta gölge yönü (birim vektör ölçekli). */
  dir(t) { const a = 0.6 + Math.sin(t * 0.11) * 0.7; return [Math.cos(a), Math.sin(a) * 0.6 + 0.4]; }
};
/** Zemine düşen gölge: height = nesnenin zeminden yüksekliği (px). Yükseldikçe kayar, küçülür, solar. */
export function castShadow(g, x, groundY, rx, height, t, alpha = 0.34) {
  const h = Math.max(0, height);
  const k = Math.max(0.25, 1 - h / 260);
  Gfx.shadow(g, x + Light.dx(t) * Math.min(h, 220) + Light.dx(t) * 10, groundY + 1, rx * (0.65 + 0.35 * k) * (1 + Math.abs(Light.dx(t)) * 0.35), Math.max(1.5, rx * 0.22 * k), alpha * k);
}
/** Yukarıdan bakış gölgesi: nesnenin altına, ışığın ters yönüne kaymış elips. */
export function castShadowTop(g, x, y, r, lift, t, alpha = 0.36) {
  const [dx, dy] = Light.dir(t);
  Gfx.shadow(g, x + dx * lift, y + dy * lift + r * 0.35, r * 1.02, r * 0.42, alpha);
}

/* ---------------- Siluet üreticileri (katman çiziminde bir kez) ---------------- */
function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function silhouette(b, w, h, style, base, top, col, r, lights) {
  b.fillStyle = col;
  b.beginPath(); b.moveTo(0, h);
  if (style === 'city') {
    let x = 0;
    while (x < w) {
      const bw = 18 + r() * 34, bh = base + r() * (top - base);
      b.lineTo(x, h - bh); b.lineTo(x + bw, h - bh);
      if (r() > 0.7) { b.lineTo(x + bw * 0.5, h - bh - 12 - r() * 16); b.lineTo(x + bw * 0.5 + 2, h - bh); } // anten
      x += bw;
    }
    b.lineTo(w, h);
  } else if (style === 'peaks' || style === 'spires') {
    const n = style === 'peaks' ? 7 : 13;
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w, y = h - (base + r() * (top - base));
      b.lineTo(x - w / n * 0.5, h - base * 0.6); b.lineTo(x, y);
    }
    b.lineTo(w, h - base * 0.6); b.lineTo(w, h);
  } else if (style === 'forest') {
    for (let x = 0; x <= w + 20; x += 14 + r() * 10) {
      const th = base + r() * (top - base);
      b.lineTo(x, h - base * 0.7); b.lineTo(x + 7, h - th); b.lineTo(x + 14, h - base * 0.7);
    }
    b.lineTo(w, h);
  } else { // clouds: yüzen adalar
    b.lineTo(0, h - base * 0.4);
    for (let x = 0; x <= w; x += 30) b.lineTo(x, h - base * 0.4 - Math.sin(x / 50 + r()) * 6);
    b.lineTo(w, h);
    b.closePath(); b.fill();
    for (let i = 0; i < 3; i++) { // yüzen adalar: düz çimenli üst, sivrilen kaya alt
      const ix = (i + 0.2 + r() * 0.6) * w / 3, iy = h - base - r() * (top - base) * 0.55, iw = 26 + r() * 30;
      b.beginPath(); b.moveTo(ix - iw / 2, iy); b.lineTo(ix + iw / 2, iy); b.lineTo(ix + iw * 0.12, iy + iw * 0.5); b.lineTo(ix - iw * 0.16, iy + iw * 0.4); b.closePath(); b.fill();
      b.fillStyle = 'rgba(134,239,172,0.35)'; b.fillRect(ix - iw / 2, iy - 2, iw, 3);
      b.fillStyle = col;
    }
    return;
  }
  b.closePath(); b.fill();
  if (lights) { // pencere / kristal ışıkları
    b.fillStyle = lights;
    for (let i = 0; i < w / 9; i++) {
      const x = r() * w, y = h - base * 0.15 - r() * (top - base * 0.15) * 0.8;
      b.fillRect(x, y, 2, 2);
    }
  }
}

/* ---------------- Derinlik nesnesi ---------------- */
/**
 * @param style 'city' | 'peaks' | 'spires' | 'forest' | 'clouds' | 'top'
 * @param pal   { a, b, bg0, bg1 } dünya paleti
 */
export function createDepth(style, pal, seed = 7) {
  let L = null, lw = 0, lh = 0;
  const col = (c, a) => Gfx.withAlpha(c, a);
  function build(w, h) {
    lw = w; lh = h;
    const tw = Math.round(w * 1.5);
    if (style === 'top') {
      const T = Math.round(Math.max(w, h));
      return [
        { f: 0.25, tile: T, c: Gfx.layer(T, T, (b, W, H) => {
          const r = rnd(seed);
          for (let i = 0; i < 5; i++) { // nebula bulutları (bir kez degrade)
            const x = r() * W, y = r() * H, rad = 60 + r() * 120;
            const q = b.createRadialGradient(x, y, 4, x, y, rad);
            q.addColorStop(0, col(i % 2 ? pal.a : pal.b, 0.13)); q.addColorStop(1, col(pal.bg0, 0));
            b.fillStyle = q; b.fillRect(x - rad, y - rad, rad * 2, rad * 2);
          }
          for (let i = 0; i < 90; i++) { b.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; const s = r() < 0.15 ? 2 : 1; b.fillRect(r() * W, r() * H, s, s); }
        }) },
        { f: 0.55, tile: T, c: Gfx.layer(T, T, (b, W, H) => {
          const r = rnd(seed * 3 + 1);
          for (let i = 0; i < 7; i++) { // yüzen altıgen paneller (aşağıdaki boşlukta)
            const x = r() * W, y = r() * H, s = 14 + r() * 22;
            b.beginPath();
            for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; b.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); }
            b.closePath(); b.fillStyle = col(pal.bg1, 0.55); b.fill();
            b.lineWidth = 1.2; b.strokeStyle = col(pal.a, 0.22); b.stroke();
          }
        }) }
      ];
    }
    const sil = style === 'clouds' ? 'clouds' : style;
    // v1.7.0 FPS: yan görünüm katmanları yalnızca içeriğin olduğu ALT bantta çizilir (tam ekran tuvalde
    // her karede ~2 tam ekran karışımı daha az). Bant yüksekliği: uzak %46, orta %30, yakın sis %30.
    const band = (frac) => Math.max(8, Math.round(h * frac));
    const b1 = band(0.46), b2 = band(0.3), b3 = band(0.3);
    return [
      { f: 0.06, drift: 3, bh: b1, c: Gfx.layer(tw, b1, (b, W, H) => {
        silhouette(b, W, H, sil, h * 0.18, h * 0.42, col(pal.bg1, 0.55), rnd(seed), null);
      }) },
      { f: 0.16, drift: 8, bh: b2, c: Gfx.layer(tw, b2, (b, W, H) => {
        silhouette(b, W, H, sil, h * 0.08, h * 0.27, col(pal.bg0, 0.72), rnd(seed * 5 + 2), col(pal.a, 0.45));
      }) },
      { f: 0.34, drift: 18, bh: b3, c: Gfx.layer(tw, b3, (b, W, H) => {
        // yakın sis bandı + toz zerreleri
        const q = b.createLinearGradient(0, H * 0.07, 0, H);
        q.addColorStop(0, col(pal.b, 0)); q.addColorStop(1, col(pal.b, 0.16));
        b.fillStyle = q; b.fillRect(0, H * 0.07, W, H * 0.93);
        const r = rnd(seed * 11 + 5);
        for (let i = 0; i < 28; i++) { b.fillStyle = col(i % 3 ? '#ffffff' : pal.a, 0.12 + r() * 0.25); const s = 1 + r() * 2.2; b.fillRect(r() * W, r() * H, s, s); }
      }) }
    ];
  }
  return {
    style,
    get layers() { return L ? L.length : 0; },
    /** camX/camY: kamera (dünya) konumu; t: oyun saati. Dünya çiziminden ÖNCE, ekran koordinatında çağrılır. */
    draw(g, w, h, camX = 0, camY = 0, t = 0) {
      if (!L || Gfx.layerStale(L[0].c) || lw !== w || lh !== h) L = build(w, h);
      for (const ly of L) {
        if (ly.tile) { // iki eksende karo (yukarıdan bakış)
          const T = ly.tile;
          const ox = -(((camX * ly.f) % T) + T) % T, oy = -(((camY * ly.f) % T) + T) % T;
          for (let x = ox; x < w; x += T) for (let y = oy; y < h; y += T) g.drawImage(ly.c, x, y, T, T);
          continue;
        }
        const W = ly.c.width / ly.c._k;
        const off = camX * ly.f + t * ly.drift;
        let x = -(((off % W) + W) % W);
        const y = h - ly.bh + (camY * ly.f * 0.3);
        for (; x < w; x += W) g.drawImage(ly.c, x, y, W, ly.bh);
      }
    }
  };
}
/** Dünya etkisinden (fx) yan görünüm stili seçer. */
export function styleForWorld(fx, fallback = 'city') {
  if (fx === 'snow') return 'peaks';
  if (fx === 'ember') return 'spires';
  if (fx === 'spore') return 'forest';
  return fallback;
}
