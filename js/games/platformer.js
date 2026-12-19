/* SnapArcade AI — games/platformer.js
 * Oyun: Fotoğraf Parkuru (fotoğraftan platformlar + 8 yerleşim, 50 seviye).
 */
import { clampLevel, getBlueprint, levelRng, rngShuffle } from '../config/worlds.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, activePointers, bindCanvasTouch, keys, setHudText, stickVector, touchDist } from '../core/engine.js';
import { Juice } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, getActiveMap, progressQuest } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { extractSobelPlatforms } from '../studio/studio.js';
import { finishGame, showToast } from '../ui/ui.js';
import { castShadow, createDepth, Light, styleForWorld } from '../core/depth.js';
import { drawSkin, skinFor } from '../core/skinfx.js';
import { PLAT_EASY_L, PLAT_PHYS, PLAT_SAFE, platformerEnvelope, platformerParams } from '../config/difficulty.js';
import { drawText } from '../ui/icons.js';

// Fotoğraf segmentlerini oynanabilir bir parkura çevirir; yeterli kenar yoksa null döner (yedek düzene düşülür)
export function buildPhotoLayout(segs, W, H, iw = W, ih = H) {
  const MIN_W = 70, MAX_STEP_Y = 120, MAX_GAP_X = 190;
  const MERGE_Y = Math.max(56, H * 0.08); // aynı nesnenin üst/alt kenarı bu mesafeden yakınsa tek platform say
  // Aynı nesne: dikeyde yakın VE yatayda en az %50 örtüşüyor (yan yana duran farklı rafları birleştirme)
  const sameObj = (a, b) => Math.abs(a.y - b.y) < MERGE_Y &&
    (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) >= 0.5 * Math.min(a.w, b.w);
  const top = Math.max(80, H * 0.14), bottom = H - 70;
  const neon = (rgb) => {
    const [r, g, b] = rgb; const mx = Math.max(r, g, b, 1);
    const k = 255 / mx; // fotoğraftaki rengi koru ama neon parlaklığa çek
    return `rgb(${Math.round(r * k * 0.85 + 30)}, ${Math.round(g * k * 0.85 + 30)}, ${Math.round(b * k * 0.85 + 30)})`;
  };
  // Harita arka planda oranı korunarak (cover) çizilir; segmentler de aynı dönüşümle ekrana taşınır,
  // böylece platformlar görünen rafların üstüne oturur. Kırpılan kısımdaki kenarlar elenir.
  const cs = Math.max(W / iw, H / ih);
  const offX = (W - iw * cs) / 2, offY = (H - ih * cs) / 2;
  let cands = segs.map((s) => {
    const sx0 = offX + s.x0 * iw * cs, sx1 = offX + s.x1 * iw * cs;
    const vx0 = Math.max(0, sx0), vx1 = Math.min(W, sx1); // ekranda görünen kısmı
    const w = Math.min(W * 0.6, (vx1 - vx0) + 16); // görünen rafın tamamını kaplasın
    return { x: Math.max(0, Math.min(W - w, vx0 - 8)), y: offY + s.y * ih * cs, w, h: 14, col: neon(s.rgb), fromPhoto: true, vis: vx1 - vx0 };
  }).filter((p) => p.vis > 20 && p.w >= MIN_W && p.y > -20 && p.y < H);

  // Aynı kenarın komşu satırlardan gelen kopyalarını ele: geniş olanı tut
  cands.sort((a, b) => b.w - a.w);
  const picked = [];
  for (const c of cands) {
    const i = picked.findIndex((p) => sameObj(p, c));
    if (i === -1) { if (picked.length < 14) picked.push(c); }
    // Bir nesnenin hem üst hem alt kenarı bulunur: karakter üstte durmalı, yukarıdakini tercih et
    else if (c.y < picked[i].y && c.w >= picked[i].w * 0.7) picked[i] = c;
  }
  // Değiştirmeler sonrası kalan çakışmaları son bir geçişte temizle (üstteki kalır)
  picked.sort((a, b) => a.y - b.y);
  for (let i = picked.length - 1; i > 0; i--) {
    const c = picked[i];
    if (picked.slice(0, i).some((p) => sameObj(p, c))) picked.splice(i, 1);
  }
  // Güvenli alan en son uygulanır: üst kenarı ekranın tepesinde kalan bir rafın alt kenarı
  // yanlışlıkla platform olmasın (raf bütünüyle elenir)
  const kept = picked.filter((p) => p.y >= top && p.y <= bottom);
  kept.sort((a, b) => b.w - a.w);
  picked.length = 0; picked.push(...kept.slice(0, 8));
  if (picked.length < 3) return null;

  // Ulaşılabilirlik: alttan üste sırala, zıplama menzilini aşan boşluklara basamak ekle
  picked.sort((a, b) => b.y - a.y);
  const ground = { x: 0, y: H - 24, w: W, h: 28, col: '#00f5d4' };
  const chain = [ground];
  let fillers = 0;
  for (const p of picked) {
    let prev = chain[chain.length - 1];
    let guard = 0;
    while (guard++ < 6) {
      const dy = prev.y - p.y;
      const gapX = Math.max(0, p.x - (prev.x + prev.w), prev.x - (p.x + p.w));
      if (dy <= MAX_STEP_Y && gapX <= MAX_GAP_X) break;
      const fw = 100;
      const pcx = prev === ground ? p.x + p.w / 2 : prev.x + prev.w / 2;
      const fx = Math.max(0, Math.min(W - fw, (pcx + p.x + p.w / 2) / 2 - fw / 2));
      const fy = dy > MAX_STEP_Y ? prev.y - Math.min(MAX_STEP_Y, dy / 2 + 10) : (prev.y + p.y) / 2;
      const filler = { x: fx, y: fy, w: fw, h: 12, col: 'rgba(148, 163, 184, 0.9)', filler: true };
      chain.push(filler); fillers++;
      prev = filler;
    }
    chain.push(p);
  }
  const plats = chain.slice(1);
  const highest = plats.reduce((a, b) => (b.y < a.y ? b : a));
  // Devriye düşmanları: en yüksek olmayan, yeterince geniş fotoğraf platformlarına
  const enemyPlats = plats.filter((p) => p !== highest && p.fromPhoto && p.w >= 100).slice(0, 2);
  return { platforms: [ground, ...plats], enemyPlats, portalPlat: highest, photoCount: picked.length, fillers };
}
export function buildFallbackLayout(W, H) {
  const platforms = [
    { x: 0, y: H - 24, w: W, h: 28, col: '#00f5d4' },
    { x: W * 0.08, y: H * 0.78, w: W * 0.24, h: 14, col: '#00f5d4' },
    { x: W * 0.38, y: H * 0.65, w: W * 0.24, h: 14, col: '#ff2e93' },
    { x: W * 0.68, y: H * 0.52, w: W * 0.24, h: 14, col: '#ffd166' },
    { x: W * 0.34, y: H * 0.38, w: W * 0.25, h: 14, col: '#38bdf8' },
    { x: W * 0.08, y: H * 0.26, w: W * 0.22, h: 14, col: '#a855f7' },
    { x: W * 0.66, y: H * 0.20, w: W * 0.26, h: 14, col: '#00f5d4' }
  ];
  return { platforms, enemyPlats: [platforms[2], platforms[4]], portalPlat: platforms[6], photoCount: 0, fillers: 0 };
}
export function createPlatformerGame(W, H, opts = {}) {
  progressQuest('q_play_plat', 1);
  const stormToggle = document.getElementById('stormToggle'); // her karede DOM araması yok
  const L = clampLevel(opts.level || 1);
  const bp = getBlueprint('platformer', L);
  const world = bp.world, pal = world.pal;
  const rng = levelRng('platformer', L);
  const has = (m) => bp.mechanics.includes(m);
  const hero = getActiveHero();
  const heroImg = getCardImage(hero);
  const mapCard = getActiveMap();
  const mapImg = getCardImage(mapCard);
  // v1.6.0 görsel: 3 katman parallax derinlik + kuşanılmış kahraman modeli
  const depth = createDepth(styleForWorld(world.fx, 'city'), pal, L * 7 + 3);
  const skin = skinFor('platformer');

  // ---- Fizik sabitleri (dünya etkileri) ----
  const GRAV = PLAT_PHYS.G * world.phys.gravity, RUN = PLAT_PHYS.RUN, TRAMP_V = PLAT_PHYS.TRAMP_V;
  let superT = 0;
  const tempo = world.phys.tempo, slip = world.phys.slip;
  // v1.9.0 zorluk eğrisi (config/difficulty.js): portal anahtar yıldızı, kat sayısı, dar platform, düşman/tuzak yoğunluğu
  const D = platformerParams(L, tempo);
  // Ulaşılabilirlik sınırları (karakter menzilinin güvenli altı): çift zıplama ~190px, dash +100px.
  // platformerEnvelope() bu sınırların fiziksel zıplama zarfının içinde kaldığını hesaplar (test: phase12).
  const { MAX_UP, MAX_UP_TRAMP, MAX_GAP_UP, MAX_GAP_DOWN } = PLAT_PHYS;
  const ENV = platformerEnvelope(world.phys.gravity), EASY = L <= PLAT_EASY_L;
  const groundY = H - 24, top = Math.max(90, H * 0.15);
  const clampX = (x, w) => Math.max(0, Math.min(W - w, x));

  // ---- 1) Fotoğraf platformları (extractSobelPlatforms tabanı) ----
  let photo = [];
  let photoPalette = [];
  try {
    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      const lay = buildPhotoLayout(extractSobelPlatforms(mapImg), W, H, mapImg.naturalWidth, mapImg.naturalHeight);
      if (lay) { photo = lay.platforms.filter((p) => p.fromPhoto).map((p) => ({ x: p.x, y: p.y, w: p.w, h: 14, col: p.col, fromPhoto: true })); photoPalette = photo.map((p) => p.col); }
    }
  } catch (e) { photo = []; }
  const palette = photoPalette.length ? photoPalette : [pal.a, pal.b, pal.c];
  const col = (i) => palette[i % palette.length];

  // ---- 2) Bölüm düzeni omurgası (8 şablon) ----
  const n = Math.max(2, Math.ceil((groundY - top) / D.tierStep));
  const dyStep = (groundY - top) / n;
  const S = Math.min(W * 0.3, 165);
  const spine = [];
  // dar platformlar: genişlik seviyeyle daralır (en az 60 px = oyuncu genişliği + %58 pay)
  const P = (cx, y, w0, extra = {}) => { const w = Math.max(60, Math.round(w0 * D.widthK)); spine.push({ x: clampX(cx - w / 2, w), y: Math.max(top, y), w, h: 14, col: col(spine.length), ...extra }); };
  const tierY = (i) => groundY - i * dyStep;
  const layout = bp.layout;
  if (layout === 'zigzag' || layout === 'boss') {
    for (let i = 1; i <= n; i++) P(W / 2 + (i % 2 ? -S : S), tierY(i), Math.max(96, Math.min(200, W * 0.3)));
    if (layout === 'boss') for (let i = 1; i < n; i++) P(W / 2 + (i % 2 ? S : -S) * 0.2, tierY(i) - dyStep * 0.5, 80);
  } else if (layout === 'twin') {
    for (let i = 1; i <= n; i++) { P(W / 2 - S, tierY(i) + (i % 2 ? 0 : 18), 90); P(W / 2 + S, tierY(i) + (i % 2 ? 18 : 0), 90); }
  } else if (layout === 'stairs') {
    const m = Math.max(50, W * 0.12), dx = Math.min(150, (W - 2 * m) / n);
    for (let i = 1; i <= n; i++) P(m + dx * i - dx / 2, tierY(i), Math.max(90, Math.min(150, dx + 20)));
  } else if (layout === 'islands') {
    for (let i = 1; i <= n; i++) {
      const k = Math.max(2, Math.min(4, Math.floor(W / 170)));
      for (let j = 0; j < k; j++) P((W / (k + 1)) * (j + 1) + (i % 2 ? 22 : -22), tierY(i), 74);
    }
  } else if (layout === 'elevator') {
    for (let i = 1; i <= n; i++) { P(W * 0.13, tierY(i), Math.min(130, W * 0.26)); if (i % 2 === 0 || i === n) P(W * 0.87, tierY(i), Math.min(130, W * 0.26)); }
  } else if (layout === 'chimney') {
    const cw = Math.min(W, 280);
    for (let i = 1; i <= n; i++) { P(W / 2 + (i % 2 ? -1 : 1) * cw * 0.22, tierY(i), 74); P(W / 2 + (i % 2 ? 1 : -1) * cw * 0.3, tierY(i) - dyStep * 0.5, 64); }
  } else if (layout === 'bridge') {
    const mid = Math.min(n - 1, Math.max(1, Math.round(n / 2)));
    for (let i = 1; i < mid; i++) P(W * 0.15, tierY(i), 100);
    const segs = Math.max(3, Math.min(6, Math.floor(W / 110))), segW = (W * 0.9) / segs - 46;
    for (let j = 0; j < segs; j++) P(W * 0.05 + (segW + 46) * j + segW / 2, tierY(mid), Math.max(60, segW));
    for (let i = mid + 1; i <= n; i++) P(W * 0.85 - (i - mid - 1) * 40, tierY(i), 110);
  }

  // ---- 3) Birleştir: omurga + (çakışmayan) fotoğraf platformları ----
  const plats = spine.slice();
  for (const ph of photo) {
    if (plats.some((q) => Math.abs(q.y - ph.y) < 40 && ph.x < q.x + q.w + 10 && ph.x + ph.w > q.x - 10)) continue;
    plats.push(ph);
  }
  // Yatay aynalama (arka plan fotoğrafı da aynalanır; raflar hizalı kalır)
  const mirror = bp.mirror;
  if (mirror) plats.forEach((p) => { p.x = W - p.x - p.w; });
  const ground = { x: 0, y: groundY, w: W, h: 28, col: pal.a, ground: true };
  const platforms = [ground, ...plats];

  // ---- 4) Trambolinler (Sv. 4+) — ulaşılabilirlik hesabından önce, çünkü menzili büyütürler ----
  const tramps = [];
  if (has('trampoline')) {
    const count = L >= 24 ? 2 : 1;
    const cands = rngShuffle(rng, platforms.filter((p) => p.w >= 90 && !p.ground)).slice(0, count - 1);
    [ground, ...cands].slice(0, count).forEach((p) => {
      const tx = p.ground ? (mirror ? W * 0.25 : W * 0.75) - 17 : p.x + (p.w - 34) * (rng() < 0.5 ? 0.15 : 0.85);
      tramps.push({ x: tx, y: p.y, w: 34, plat: p, squash: 0 });
      p.tramp = true;
    });
  }

  // ---- 5) Fizik doğrulama: her platform yerden ulaşılabilir olmalı (yoksa basamak eklenir) ----
  const canGo = (A, B) => {
    const up = A.y - B.y;
    const gap = Math.max(0, B.x - (A.x + A.w), A.x - (B.x + B.w));
    if (up > (A.tramp ? MAX_UP_TRAMP : MAX_UP)) return false;
    // v2.4.2 ilk bölümler: her zorunlu atlayış tek zıplamayla güvenli payda (yükseklik ve yatay erişimin %78'i);
    // değilse doğrulama ara basamak ekler. Sonraki bölümler: çift zıplama zarfı (eski sınırlar, zarfın ~%60'ı).
    if (EASY && !A.tramp) return up <= ENV.h1 * PLAT_SAFE && gap <= ENV.singleAt(Math.max(0, up)) * PLAT_SAFE;
    return up > 0 ? gap <= MAX_GAP_UP : gap <= MAX_GAP_DOWN;
  };
  const reachable = (list) => {
    const R = new Set([list[0]]), q = [list[0]];
    while (q.length) { const a = q.shift(); for (const b of list) if (!R.has(b) && canGo(a, b)) { R.add(b); q.push(b); } }
    return R;
  };
  let fillers = 0;
  for (let guard = 0; guard < 60; guard++) {
    const R = reachable(platforms);
    const un = platforms.filter((p) => !R.has(p)).sort((a, b) => b.y - a.y)[0];
    if (!un) break;
    let best = null, bestCost = Infinity;
    for (const a of R) {
      const gap = Math.max(0, un.x - (a.x + a.w), a.x - (un.x + un.w));
      const cost = Math.max(0, (a.y - un.y) - 100) + gap;
      if (cost < bestCost) { bestCost = cost; best = a; }
    }
    const up = best.y - un.y;
    const fy = up > MAX_UP ? best.y - Math.min(100, up / 2 + 8) : (best.y + un.y) / 2;
    const acx = best.ground ? un.x + un.w / 2 : best.x + best.w / 2;
    const fw = 96;
    platforms.push({ x: clampX((acx + un.x + un.w / 2) / 2 - fw / 2, fw), y: Math.max(top, fy), w: fw, h: 12, col: 'rgba(148,163,184,0.9)', filler: true });
    fillers++;
  }

  // ---- 6) Portal (en yüksek platform; konumu bölüme göre değişir) ----
  const statics = platforms.slice(1);
  const pp = statics.reduce((a, b) => (b.y < a.y ? b : a));
  const portalAlt = (L % 3 === 0) !== mirror;
  const portal = { x: Math.max(26, Math.min(W - 26, pp.x + pp.w * (portalAlt ? 0.3 : 0.7))), y: pp.y - 34, r: 24, locked: true };
  const startX = mirror ? W - 84 : 46;

  // ---- 7) Mekanikler (açılış takvimine göre) ----
  const usable = (p) => !p.ground && p !== pp && !p.fragile && !p.tramp;
  // Dikenler (Sv. 2+): platform kenarında, ortası güvenli iniş alanı
  const spikes = [];
  // Zemindeki güvenli serbest nokta: başlangıç, trambolin ve ışınlanma noktalarından uzak
  const groundSpot = (frac) => mirror ? W * (1 - frac) : W * frac;
  if (has('spikes')) {
    const count = D.spikes;
    rngShuffle(rng, statics.filter((p) => usable(p) && p.w >= 64)).slice(0, count).forEach((p) => {
      const sw = Math.min(30, p.w * 0.28), left = rng() < 0.5;
      spikes.push({ x: left ? p.x : p.x + p.w - sw, y: p.y, w: sw, plat: p });
      p.spiked = true;
    });
    // Yedek: uygun platform yoksa zeminde üzerinden zıplanabilen kısa bir diken şeridi
    if (!spikes.length) spikes.push({ x: groundSpot(0.45) - 15, y: groundY, w: 30, plat: ground });
  }
  // Devriye düşmanları (Sv. 2+ fazladan bir tane)
  const enemyCount = D.enemies;
  const enemySpeed = D.enemySpeed;
  // Dar telefon ekranında (~330 px) platformlar 100 px'e ulaşmayabilir: eşik ekrana göre ölçeklenir (en az 80 px)
  // v1.9.0: daralan platformlarda eşik de ölçeklenir (en az 72 px: devriye + iniş payı)
  const enemyPlats = rngShuffle(rng, statics.filter((p) => usable(p) && p.w >= Math.max(72, Math.min(100, Math.max(80, W * 0.24)) * D.widthK))).slice(0, enemyCount);
  const enemies = enemyPlats.map((p) => ({ x: p.x + 10 + rng() * Math.max(0, p.w - 46), y: p.y - 24, vx: (rng() < 0.5 ? -1 : 1) * enemySpeed, minX: p.x, maxX: p.x + p.w - 26, alive: true }));
  // Yeterli platform yoksa kalanlar zeminde, başlangıçtan uzakta devriye gezer (üstünden zıplanabilir)
  for (let i = enemies.length, j = 0; i < enemyCount && j < 3; i++, j++) {
    const cx = groundSpot(0.5 + j * 0.16), half = Math.min(70, W * 0.12);
    enemies.push({ x: cx - 13, y: groundY - 24, vx: (j % 2 ? -1 : 1) * enemySpeed, minX: Math.max(0, cx - half), maxX: Math.min(W - 26, cx + half), alive: true, ground: true });
  }
  // Kırılgan platformlar (Sv. 9+): 1.0 sn titrer, kaybolur, 2.5 sn sonra döner
  if (has('fragile')) {
    const count = D.fragile;
    let fc = rngShuffle(rng, statics.filter((p) => usable(p) && !enemyPlats.includes(p) && !p.spiked));
    if (!fc.length) fc = rngShuffle(rng, statics.filter((p) => p !== pp && !p.tramp)); // yedek
    fc.slice(0, count).forEach((p) => { p.fragile = true; p.fstate = 'idle'; p.ftimer = 0; });
  }
  // Lazer bariyerleri (Sv. 13+): uyarır, açılır, kapanır (kalıcı engel değil)
  const lasers = [];
  if (has('lasers')) {
    const count = D.lasers;
    rngShuffle(rng, statics.filter((p) => usable(p) && p.w >= 60 && !p.fragile)).slice(0, count).forEach((p, i) => {
      lasers.push({ x: p.x + p.w * (rng() < 0.5 ? 0.32 : 0.68), y0: p.y - 72, y1: p.y, phase: i * 1.1 + rng(), period: D.laserPeriod, state: 'off' });
    });
    // Yedek: zeminde, açık/kapalı zamanlamayla geçilen bir lazer
    if (!lasers.length) lasers.push({ x: groundSpot(0.6), y0: groundY - 72, y1: groundY, phase: rng(), period: D.laserPeriod, state: 'off' });
  }
  // Hareketli platformlar (Sv. 6+): yatay + dikey (ek platform: zorunlu yolu bozmaz)
  const movers = [];
  if (has('moving') || layout === 'elevator') {
    const hWant = has('moving') ? D.movers : 0;
    const overlaps = (y, x0, x1, gapY = 34) => platforms.concat(movers).some((q) => !q.ground && Math.abs(q.y - y) < gapY && q.x < x1 && q.x + q.w > x0);
    // Yatay: farklı yükseklik/genişlik/genlik seçeneklerini sırayla dene
    const anchors = rngShuffle(rng, statics.filter((p) => p.y - 40 > top));
    let hPlaced = 0;
    for (const a of anchors) {
      if (hPlaced >= hWant) break;
      let done = false;
      for (const off of [64, 52, 78, 40, 90]) {
        if (done) break;
        const my = a.y - off;
        if (my < top) continue;
        for (const mw of [92, 72]) {
          if (done) break;
          for (const amp of [40 + rng() * 50, 36, 22]) {
            const cx = Math.max(mw / 2 + amp, Math.min(W - mw / 2 - amp, a.x + a.w / 2));
            const s0 = cx - mw / 2 - amp, s1 = cx + mw / 2 + amp;
            if (overlaps(my, s0, s1)) continue;
            movers.push({ x: cx - mw / 2, y: my, w: mw, h: 12, col: pal.c, moving: 'h', minX: s0, maxX: s1 - mw, vx: (rng() < 0.5 ? -1 : 1) * D.moverSpeed, dx: 0, dy: 0 });
            hPlaced++; done = true; break;
          }
        }
      }
    }
    // Dikey asansör: Merkezi Asansör'de ortada; diğerlerinde boş bir dikey şerit bulunursa
    const y0 = groundY - 70, y1 = Math.max(top + 10, pp.y + 30);
    const colClear = (cx, mw) => !platforms.concat(movers).some((q) => !q.ground && q.x < cx + mw / 2 + 8 && q.x + q.w > cx - mw / 2 - 8 && q.y > y1 - 20 && q.y < y0 + 20);
    let vx = null;
    if (layout === 'elevator') vx = W / 2;
    else if (has('moving') && y0 - y1 > 80) {
      const order = rngShuffle(rng, Array.from({ length: 9 }, (_, i) => W * (0.1 + i * 0.1)));
      vx = order.find((cx) => colClear(cx, 72)) ?? null;
    }
    if (vx !== null) movers.push({ x: Math.max(0, Math.min(W - 72, vx - 36)), y: y0, w: 72, h: 12, col: pal.b, moving: 'v', minY: y1, maxY: y0, vy: -Math.min(95, (60 + L) * tempo), dx: 0, dy: 0 });
    // Garanti: Sv. 6+ her bölümde en az bir hareketli platform
    if (has('moving') && movers.length === 0) {
      const my = Math.max(top, (groundY + pp.y) / 2), mw = 64, amp = Math.min(60, (W - mw) / 2 - 4);
      movers.push({ x: W / 2 - mw / 2, y: my, w: mw, h: 12, col: pal.c, moving: 'h', minX: W / 2 - mw / 2 - amp, maxX: W / 2 - mw / 2 + amp, vx: D.moverSpeed, dx: 0, dy: 0 });
    }
  }
  platforms.push(...movers);
  // Işınlanma portalları (Sv. 18+): mavi zeminde, turuncu yüksekte; çift yönlü kısayol
  const teleports = [];
  if (has('teleport')) {
    let high = statics.filter((p) => p !== pp && !p.fragile && p.y < groundY - (groundY - top) * 0.45 && p.w >= 60);
    if (!high.length) high = statics.filter((p) => p !== pp && !p.fragile).sort((a, b) => a.y - b.y).slice(0, 1); // yedek: en yüksek diğer platform
    if (!high.length) high = [pp];
    const tgt = high[Math.floor(rng() * high.length)];
    if (tgt) {
      teleports.push({ x: mirror ? W * 0.12 : W * 0.88, y: groundY - 22, col: '#38bdf8' });
      teleports.push({ x: tgt.x + tgt.w / 2, y: tgt.y - 22, col: '#fb923c' });
    }
  }

  // ---- 8) Yıldızlar: sabit platformlarda (en fazla 8, portal platformu dahil) ----
  const starPlats = [pp, ...rngShuffle(rng, statics.filter((p) => p !== pp))].slice(0, 8);
  const stars = starPlats.map((p) => {
    let sx = p.x + p.w * 0.5;
    if (lasers.some((lz) => Math.abs(lz.x - sx) < 20)) sx = p.x + p.w * 0.18;
    return { x: sx, y: p.y - 26, got: false };
  });

  // ---- 9) Fırtına: seviye/dünya ile hızlanır, tavanlı; tırmanmaya yeterli süre bırakır ----
  // Portal anahtarı: bölüm başına gereken yıldız kademeli artar (Boss bölümünde hepsi)
  const keyNeed = bp.boss ? stars.length : Math.min(stars.length, D.keyStars);
  portal.locked = keyNeed > 0;
  const climb = (H + 40) - portal.y;
  const minClimbTime = 14 + statics.length * 0.5 + (bp.boss ? 10 : keyNeed * 1.4) + lasers.length * 2;
  const stormSpeed = Math.min(D.stormBase, climb / minClimbTime);

  const pl = { x: startX, y: groundY - 40, w: 38, h: 38, vx: 0, vy: 0, jumps: 0, onGround: false, dashCd: 0, dashTimer: 0, facing: mirror ? -1 : 1, squash: 1, standOn: null, hp: 3, inv: 0, tpCd: 0, coyote: 0, jumpBuf: 0, cutJump: false, jumpY0: 0, minY: 0 };
  let stormY = H + 40, score = 0, t = 0, lockHintT = 0;
  let bgLayer = null;
  // Faz 3: güçlendirmeler sabit platformların üstünde belirir (aynı anda en fazla 1)
  const PL_POWERS = ['shield', 'magnet', 'x2'];
  let powerT = 6, powerIdx = Math.floor(rng() * PL_POWERS.length);
  const powerPlats = statics.filter((p) => !p.fragile && p.w >= 50);
  Run.onFever = () => { showToast('{i:fire} Ateş dalgası: fırtına durdu, skor x2!'); };

  function hurt(reason) {
    if (pl.inv > 0) return false;
    // Kalkan (ekipman veya güçlendirme) hasarı emer; kombo koruması yoksa kombo bozulur
    if (Run.absorb(pl.x + pl.w / 2, pl.y)) { pl.inv = 1.0; pl.vy = -260; return false; }
    Run.breakCombo(true);
    Juice.shake(4, 0.18);
    pl.hp--; pl.inv = 1.2; pl.vy = -320;
    AudioManager.sfx('hit');
    ParticlePool.burst(pl.x + pl.w / 2, pl.y + pl.h / 2, '#ef4444', 14, 200, 200);
    if (pl.hp <= 0) { finishGame(false, score, 'Fotoğraf Parkuru', reason); return true; }
    return false;
  }
  /* Affedici zıplama:
     - Coyote Time: platformdan ayrıldıktan sonraki 110 ms içinde basış hâlâ YER zıplaması sayılır (çift zıplama hakkı kalır).
       Süre dolunca yer zıplaması düşer; havada yalnızca ikinci (hava) zıplaması kalır.
     - Jump Buffering: zıplama hakkı yokken basılırsa 130 ms bellekte tutulur, yere değdiği karede otomatik zıplar.
     - Değişken yükseklik: yer zıplamasında parmak/tuş erken bırakılırsa yükselirken ek yerçekimi (x1.6) uygulanır;
       hız yumuşakça kesilir (anlık sıfırlama yok). Hava zıplaması ve trambolin kesilmez (ulaşılabilirlik korunur). */
  const COYOTE = 0.11, JUMP_BUFFER = 0.13, JUMP_CUT = 0.6;
  const jumpHeld = () => {
    if (keys['Space'] || keys['ArrowUp'] || keys['KeyW']) return true;
    for (const p of activePointers.values()) if (p.role === 'act') return true;
    return false;
  };
  function doJump() {
    if (pl.jumps === 0 && (pl.onGround || pl.coyote > 0)) {
      pl.vy = -520; pl.jumps = 1; pl.cutJump = true;
    } else if (pl.jumps < 2 && !pl.onGround) {
      pl.vy = -460; pl.jumps = 2; pl.cutJump = false;
    } else {
      pl.jumpBuf = JUMP_BUFFER; // hak yok: yere değince otomatik zıpla
      return false;
    }
    pl.coyote = 0; pl.jumpBuf = 0;
    pl.jumpY0 = pl.y; pl.minY = pl.y; // test/ayar: zıplama tepe yüksekliği
    pl.onGround = false;
    pl.squash = 1.32;
    AudioManager.sfx(pl.jumps === 1 ? 'jump' : 'doubleJump');
    ParticlePool.burst(pl.x + pl.w / 2, pl.y + pl.h, pal.a, 8, 120, 200);
    return true;
  }
  function doDash() {
    if (pl.dashCd > 0) return;
    pl.dashTimer = 0.16; pl.dashCd = 0.75; pl.vy = 0; pl.vx = pl.facing * 640;
    AudioManager.sfx('dash');
    ParticlePool.burst(pl.x + pl.w / 2, pl.y + pl.h / 2, pal.b, 10, 180, 0);
  }
  // Sol yarı: yüzen joystick (yürü) • Sağ yarı: dokun = zıpla, 35px+ hızlı yatay kaydırma = Air-Dash
  bindCanvasTouch({
    down(p) {
      if (p.x < W / 2) p.role = 'move';
      else { p.role = 'act'; doJump(); }
    },
    move(p) {
      if (p.role !== 'act' || p.dashed) return;
      const dx = p.x - p.sx;
      if (Math.abs(dx) >= touchDist(35) && Math.abs(dx) > Math.abs(p.y - p.sy) && performance.now() - p.t0 < 320) {
        p.dashed = true; pl.facing = Math.sign(dx); doDash();
      }
    }
  });
  const touchMove = () => {
    for (const p of activePointers.values()) {
      if (p.role !== 'move') continue;
      const v = stickVector(p);
      if (Math.abs(v.x) > 0.18) return Math.sign(v.x);
    }
    return 0;
  };

  const starRating = () => {
    const got = stars.filter((s) => s.got).length, frac = stars.length ? got / stars.length : 1;
    const base = frac >= 1 ? 3 : frac >= 0.6 ? 2 : 1;
    return pl.hp >= 3 ? base : Math.max(1, base - (3 - pl.hp > 1 ? 1 : 0));
  };
  showToast(`${photo.length ? `{i:world-map} ${mapCard.name}: fotoğraftan ${photo.length} platform + ${bp.title}` : `{i:world-map} ${bp.title}`} • {i:locked} portal için ${keyNeed} {i:star}`);
  // v2.4.2: Sv.1-10 tek zıplamayla rahat; çift zıplama gerektiren katların başladığı bölümde açık ipucu
  let dblHint = L > PLAT_EASY_L && L <= PLAT_EASY_L + 2 ? 2.6 : 0; // update içinde (zamanlayıcı yok)

  return {
    debug() {
      const R = reachable(platforms.filter((p) => !p.moving));
      const st = platforms.filter((p) => !p.moving);
      return {
        level: L, world: world.id, layout, title: bp.title, mirrored: mirror, platforms: st.length, photo: photo.length, fillers,
        enemies: enemies.length, spikes: spikes.length, tramps: tramps.length, movingH: movers.filter((m) => m.moving === 'h').length,
        movingV: movers.filter((m) => m.moving === 'v').length, fragile: st.filter((p) => p.fragile).length, lasers: lasers.length,
        teleports: teleports.length / 2, locked: portal.locked, keyNeed, keyStars: D.keyStars, tiers: n, envelope: { maxH: +ENV.maxH.toFixed(1), gapAtMaxUp: +ENV.gapAt(MAX_UP).toFixed(1) },
        minPlatW: Math.min(...platforms.filter((p) => !p.ground).map((p) => p.w)), diff: D, stars: stars.length, startX: Math.round(pl.x), portal: { x: Math.round(portal.x), y: Math.round(portal.y) },
        stormSpeed: +stormSpeed.toFixed(1), gravity: GRAV, enemySpeed: Math.round(enemySpeed),
        allReachable: st.every((p) => R.has(p)),
        inBounds: platforms.every((p) => p.x >= -0.5 && p.x + p.w <= W + 0.5 && p.y >= 40 && (p.moving === 'h' ? p.minX >= -0.5 && p.maxX + p.w <= W + 0.5 : true))
          && portal.x - portal.r >= 0 && portal.x + portal.r <= W && portal.y - portal.r >= 0
      };
    },
    __player() { return { x: pl.x, y: pl.y, vx: pl.vx, vy: pl.vy, jumps: pl.jumps, dashTimer: pl.dashTimer, dashCd: pl.dashCd, onGround: pl.onGround, coyote: pl.coyote, jumpBuf: pl.jumpBuf, cutJump: pl.cutJump }; },
    /** v2.4.2 test kancası: statik platformlar + trambolin + fizik (boşluk taraması). */
    __plats() { return { W, H, G: GRAV, RUN, PW: pl.w, layout, fillers, tierStep: D.tierStep, dyStep, plats: platforms.map((p) => ({ x: p.x, y: p.y, w: p.w, ground: !!p.ground, tramp: !!p.tramp, filler: !!p.filler, photo: !!p.fromPhoto, fragile: !!p.fragile })), portal: { x: portal.x, y: portal.y } }; },
    __jump() { return doJump(); },
    __apex() { return pl.jumpY0 - pl.minY; },
    __setPlayer(o) { Object.assign(pl, o); },
    __jumpConsts() { return { COYOTE, JUMP_BUFFER, JUMP_CUT, GRAV }; },
    __testWin() { stars.forEach((s) => { s.got = true; }); pl.x = portal.x - pl.w / 2; pl.y = portal.y - pl.h / 2; pl.vy = 0; },
    // Reklamla devam: 2 can, 2.5 sn dokunulmazlık, fırtına oyuncunun altına geri çekilir
    /** v1.6.1 {i:clapper-board} Süper Başlangıç: 6 sn %35 hızlı koşu (kalkan adui'den) */
    superStart() { superT = 6; ParticlePool.burst(pl.x + pl.w / 2, pl.y + pl.h / 2, '#38bdf8', 14, 220, 0); return true; },
    __superT() { return superT; },
    revive() {
      pl.hp = 3; pl.inv = 3; pl.vy = -200; // reklamla devam: tam can (3/3) + 3 sn dokunulmazlık
      stormY = Math.max(stormY, pl.y + pl.h + 220);
    },
    __hp() { return pl.hp; },
    __visual() { return { skin, depth: depth.layers, style: depth.style }; },
    // Faz 3 test kancaları
    __hurt() { return hurt('test'); },
    __score() { return score; },
    __star() { const s = stars.filter((q) => !q.got).sort((a, b) => Math.hypot(b.x - portal.x, b.y - portal.y) - Math.hypot(a.x - portal.x, a.y - portal.y))[0]; if (!s) return false; pl.x = s.x - pl.w / 2; pl.y = s.y - pl.h / 2; pl.vy = 0; return true; },
    __spawnEnemy() { const p = statics.filter((q) => !q.moving).sort((a, b) => b.w - a.w)[0]; enemies.push({ x: p.x + 4, y: p.y - 24, vx: 0, minX: p.x, maxX: p.x + p.w - 26, alive: true }); return enemies.length; },
    __stomp() { const e = enemies.find((q) => q.alive); if (!e) return false; pl.x = e.x - 6; pl.y = e.y - 30; pl.vy = 200; return true; },
    __spawnPower(kind) { return !!Run.spawnPickup(pl.x + pl.w / 2 + 4, pl.y + pl.h / 2, kind); },
    onKeyDown(code, repeat) {
      if ((code === 'Space' || code === 'ArrowUp' || code === 'KeyW') && !repeat) doJump();
      if (code === 'ShiftLeft' || code === 'ShiftRight') doDash();
    },
    update(dt) {
      if (dblHint > 0 && (dblHint -= dt) <= 0) showToast('{i:light-bulb} İpucu: havadayken bir kez daha zıpla = ÇİFT ZIPLAMA (yüksek katlar için)');
      t += dt;
      if (superT > 0) superT -= dt;
      if (lockHintT > 0) lockHintT -= dt;
      if (pl.inv > 0) pl.inv -= dt;
      if (pl.tpCd > 0) pl.tpCd -= dt;
      // Hareketli platformlar (yatay/dikey) ve üstündeki oyuncu
      for (const p of movers) {
        const ox = p.x, oy = p.y;
        if (p.moving === 'h') {
          p.x += p.vx * dt;
          if (p.x < p.minX) { p.x = p.minX; p.vx = Math.abs(p.vx); }
          if (p.x > p.maxX) { p.x = p.maxX; p.vx = -Math.abs(p.vx); }
        } else {
          p.y += p.vy * dt;
          if (p.y < p.minY) { p.y = p.minY; p.vy = Math.abs(p.vy); }
          if (p.y > p.maxY) { p.y = p.maxY; p.vy = -Math.abs(p.vy); }
        }
        p.dx = p.x - ox; p.dy = p.y - oy;
      }
      if (pl.standOn && pl.standOn.moving && pl.onGround) { pl.x += pl.standOn.dx; pl.y += pl.standOn.dy; }
      // Kırılgan platformlar
      for (const p of platforms) {
        if (!p.fragile || p.fstate === 'idle') continue;
        p.ftimer -= dt;
        if (p.ftimer <= 0) {
          if (p.fstate === 'shaking') { p.fstate = 'gone'; p.ftimer = 2.5; ParticlePool.burst(p.x + p.w / 2, p.y + 6, '#94a3b8', 10, 140, 300); }
          else { p.fstate = 'idle'; p.ftimer = 0; }
        }
      }
      // Lazer döngüsü: kapalı -> uyarı -> açık
      for (const lz of lasers) {
        const c = ((t + lz.phase) % lz.period) / lz.period;
        lz.state = c < 0.41 ? 'off' : c < 0.59 ? 'warn' : 'on';
      }
      if (pl.dashCd > 0) pl.dashCd -= dt;
      pl.squash += (1 - pl.squash) * Math.min(1, dt * 10);

      if (pl.dashTimer > 0) {
        pl.dashTimer -= dt;
      } else {
        const move = Math.max(-1, Math.min(1, (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0) - (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0) + touchMove()));
        if (move !== 0) pl.facing = move;
        const target = move * RUN * (superT > 0 ? 1.35 : 1); // v1.6.1 Süper Başlangıç: hızlı koşu
        // Buzul: zeminde kayma (ivmeli hız); havada normal kontrol
        if (slip && pl.onGround) pl.vx += (target - pl.vx) * Math.min(1, dt * 4.5);
        else pl.vx = target;
        pl.vy += GRAV * dt;
        // Değişken zıplama: yer zıplamasında erken bırakıldıysa yükselişi yumuşakça kısalt
        if (pl.cutJump) {
          if (pl.vy >= 0) pl.cutJump = false;
          else if (!jumpHeld()) pl.vy += GRAV * JUMP_CUT * dt;
        }
      }
      if (pl.jumpBuf > 0) pl.jumpBuf = Math.max(0, pl.jumpBuf - dt);
      pl.x += pl.vx * dt;
      pl.y += pl.vy * dt;
      if (pl.y < pl.minY) pl.minY = pl.y;
      if (pl.x < 0) { pl.x = 0; if (!pl.onGround && pl.jumps >= 2) pl.jumps = 1; }
      if (pl.x + pl.w > W) { pl.x = W - pl.w; if (!pl.onGround && pl.jumps >= 2) pl.jumps = 1; }

      const wasOnGround = pl.onGround;
      pl.onGround = false;
      pl.standOn = null;
      for (const p of platforms) {
        if (p.fragile && p.fstate === 'gone') continue;
        const prevFeet = pl.y + pl.h - pl.vy * dt - (p.dy || 0);
        if (pl.vy >= 0 && pl.x + pl.w > p.x + 4 && pl.x < p.x + p.w - 4 && pl.y + pl.h >= p.y && prevFeet <= p.y + 14) {
          pl.y = p.y - pl.h;
          if (!wasOnGround && pl.vy > 720) { // sert iniş: hafif sarsıntı + toz
            Juice.shake(Math.min(2.4, pl.vy / 520), 0.1);
            ParticlePool.burst(pl.x + pl.w / 2, p.y, 'rgba(226,232,240,0.8)', 8, 120, 200);
          }
          pl.vy = 0;
          if (!wasOnGround && !pl.onGround) pl.squash = 0.78;
          pl.onGround = true;
          pl.jumps = 0;
          pl.standOn = p;
          if (p.fragile && p.fstate === 'idle') { p.fstate = 'shaking'; p.ftimer = 1.0; }
        }
      }
      // Trambolin: üstüne inince yüksek zıplama
      if (pl.onGround) {
        for (const tr of tramps) {
          if (pl.standOn === tr.plat && pl.x + pl.w > tr.x + 4 && pl.x < tr.x + tr.w - 4) {
            pl.vy = -TRAMP_V; pl.onGround = false; pl.jumps = 1; pl.squash = 1.4; tr.squash = 1; pl.cutJump = false; pl.jumpBuf = 0;
            AudioManager.sfx('launch');
            ParticlePool.burst(tr.x + tr.w / 2, tr.y, '#22c55e', 12, 180, 200);
          }
        }
      }
      for (const tr of tramps) tr.squash = Math.max(0, tr.squash - dt * 4);
      // Coyote: yerdeyken pencere dolu; kenardan düşünce 110 ms sayar, bitince yer zıplaması hakkı düşer
      if (pl.onGround) { pl.coyote = COYOTE; if (pl.jumpBuf > 0) doJump(); } // bellekteki zıplama: yere değdiği karede
      else if (pl.coyote > 0) { pl.coyote = Math.max(0, pl.coyote - dt); if (pl.coyote === 0 && pl.jumps === 0) pl.jumps = 1; }
      // Dikenler
      for (const sp of spikes) {
        if (sp.plat.fstate === 'gone') continue;
        if (pl.x + pl.w > sp.x + 3 && pl.x < sp.x + sp.w - 3 && pl.y + pl.h > sp.y - 12 && pl.y + pl.h <= sp.y + 4) {
          if (hurt('Kırmızı dikenlere bastın!')) return;
        }
      }
      // Lazerler (açıkken)
      for (const lz of lasers) {
        if (lz.state === 'on' && pl.x + pl.w > lz.x - 4 && pl.x < lz.x + 4 && pl.y + pl.h > lz.y0 && pl.y < lz.y1) {
          if (hurt('Lazer bariyerine yakalandın!')) return;
        }
      }
      // Işınlanma portalları (çift yönlü)
      if (teleports.length === 2 && pl.tpCd <= 0) {
        for (let i = 0; i < 2; i++) {
          const a = teleports[i], b = teleports[1 - i];
          if (Math.hypot(pl.x + pl.w / 2 - a.x, pl.y + pl.h / 2 - a.y) < 24) {
            pl.x = clampX(b.x - pl.w / 2, pl.w); pl.y = b.y + 22 - pl.h - 1; pl.vy = 0; pl.tpCd = 1.0;
            AudioManager.sfx('parry');
            ParticlePool.burst(b.x, b.y, b.col, 16, 200, 0);
            break;
          }
        }
      }
      // Yıldızlar
      const pcx = pl.x + pl.w / 2, pcy = pl.y + pl.h / 2;
      const grabR = 30 * Run.loadout.magnetMul;            // harita kartı: daha geniş toplama
      const pullR = Run.has('magnet') ? 150 * Run.loadout.magnetMul : 0; // mıknatıs: yıldızlar oyuncuya uçar
      for (const s of stars) {
        if (s.got) continue;
        const d = Math.hypot(pcx - s.x, pcy - s.y);
        if (pullR && d < pullR) { const k = Math.min(1, dt * 6); s.x += (pcx - s.x) * k; s.y += (pcy - s.y) * k; }
        if (d < grabR) {
          s.got = true;
          Run.hit(s.x, s.y);
          score += Run.award(120, s.x, s.y - 10);
          AudioManager.sfx('coin');
          ParticlePool.burst(s.x, s.y, '#ffd166', 12, 160, 150);
          Juice.ring(s.x, s.y, '#ffd166', 30, 0.3, 2.5);
        }
      }
      // Güçlendirmeler: yoksa belirli aralıkla yeni biri belirir
      powerT -= dt;
      if (powerT <= 0 && Run.activePickups() === 0 && powerPlats.length) {
        const pp2 = powerPlats[Math.floor(rng() * powerPlats.length)];
        Run.spawnPickup(pp2.x + pp2.w / 2, pp2.y - 24, PL_POWERS[powerIdx++ % PL_POWERS.length], 14);
        powerT = 12;
      }
      Run.collectPickups(pcx, pcy, 16, dt);
      // Düşmanlar: üstten basınca yenilir, yandan temas can götürür
      for (const e of enemies) {
        if (!e.alive) continue;
        e.x += e.vx * dt * Math.min(1.25, Run.tempo); // tempo eğrisi: devriyeler zamanla hızlanır
        if (e.x < e.minX || e.x > e.maxX) { e.vx *= -1; e.x = Math.max(e.minX, Math.min(e.maxX, e.x)); }
        if (Math.abs(pl.x + 19 - (e.x + 13)) < 28 && Math.abs(pl.y + 19 - (e.y + 12)) < 26) {
          if (pl.vy > 40) {
            e.alive = false; pl.vy = -380;
            Run.hit(e.x + 13, e.y);
            score += Run.award(200, e.x + 13, e.y - 6);
            Juice.hitstop(38); Juice.shake(3, 0.14);
            Juice.burst(e.x + 13, e.y + 12, pal.a, 10, 200);
            Juice.ring(e.x + 13, e.y + 12, pal.b, 42, 0.32, 3);
            AudioManager.sfx('hit');
            ParticlePool.burst(e.x + 13, e.y + 12, pal.b, 16, 220, 260);
          } else if (hurt('Devriye düşmana çarptın!')) return;
        }
      }
      // Yükselen fırtına
      if (stormToggle.checked && !Run.fever) { // ateş dalgasında fırtına durur
        stormY -= stormSpeed * Math.min(1.15, Run.tempo) * dt;
        if (pl.y + pl.h > stormY + 12) { finishGame(false, score, 'Fotoğraf Parkuru', 'Neon Piksel Fırtınasına yakalandın!'); return; }
      }
      // Kilitli portal
      let gotN = 0; for (let i = 0; i < stars.length; i++) if (stars[i].got) gotN++; // filter() dizisi yok
      if (portal.locked && gotN >= keyNeed) {
        portal.locked = false;
        AudioManager.sfx('parry');
        ParticlePool.burst(portal.x, portal.y, pal.a, 20, 220, 0);
        showToast('{i:unlocked} Portal açıldı!');
      }
      if (Math.hypot(pl.x + pl.w / 2 - portal.x, pl.y + pl.h / 2 - portal.y) < 36) {
        if (portal.locked) {
          if (lockHintT <= 0) { showToast(`{i:locked} Portal kilitli: ${keyNeed - gotN} {i:star} daha topla!`); lockHintT = 2.5; }
        } else {
          score += Run.award(450 + L * 20 + pl.hp * 50, portal.x, portal.y - 30);
          Juice.hitstop(42);
          finishGame(true, score, 'Fotoğraf Parkuru', 'Çıkış portalına ulaştın!', { stars: starRating() });
          return;
        }
      }
      setHudText('hudStat1', `${'{i:red-heart}'.repeat(Math.max(0, pl.hp))} ${score}`);
      Run.setScore(score);
      // Sonraki hedefe ne kaldı: portal kilitliyken "{i:locked} 2 {i:star} daha", açılınca {i:unlocked}
      const lockTxt = portal.locked ? ` • {i:locked} ${keyNeed - gotN} daha` : ' {i:unlocked}';
      setHudText('hudStat2', `{i:star} ${gotN}/${stars.length}${lockTxt}`);
    },
    draw(g, w, h) {
      // Arka plan: harita (cover, gerekirse aynalı) + dünya rengi + vinyet; bir kez hazırlanır
      if (Gfx.layerStale(bgLayer) || (!bgLayer?._hasMap && mapImg && mapImg.complete && mapImg.naturalWidth)) {
        bgLayer = Gfx.layer(w, h, (b, lw, lh) => {
          const bgG = b.createLinearGradient(0, 0, 0, lh);
          bgG.addColorStop(0, pal.bg0); bgG.addColorStop(1, pal.bg1);
          b.fillStyle = bgG; b.fillRect(0, 0, lw, lh);
          if (mapImg && mapImg.complete && mapImg.naturalWidth) {
            b.save();
            if (mirror) { b.translate(lw, 0); b.scale(-1, 1); }
            b.globalAlpha = 0.5; Gfx.drawCover(b, mapImg, 0, 0, lw, lh); b.globalAlpha = 1;
            b.restore();
          }
          b.fillStyle = 'rgba(7, 9, 20, 0.28)'; b.fillRect(0, 0, lw, lh);
          const tint = b.createLinearGradient(0, 0, 0, lh);
          tint.addColorStop(0, pal.tint0); tint.addColorStop(1, pal.tint1);
          b.fillStyle = tint; b.fillRect(0, 0, lw, lh);
          Gfx.vignette(b, lw, lh, 0.82);
        });
        bgLayer._hasMap = !!(mapImg && mapImg.complete && mapImg.naturalWidth);
      }
      g.drawImage(bgLayer, 0, 0, w, h);
      depth.draw(g, w, h, (pl.x - w / 2) * 0.6, 0, t); // uzak siluet / orta ışıklar / yakın sis (parallax)
      Gfx.ambient(g, w, h, world.fx, t);

      // Dinamik gölgeler: platformlar ışık yönüne göre kayan düşük gölge bırakır
      const ldx = Light.dx(t) * 9;
      g.fillStyle = 'rgba(0,0,0,0.2)';
      for (const p of platforms) {
        if (p.fragile && p.fstate === 'gone') continue;
        Gfx.rrect(g, p.x + ldx + 2, p.y + 7, p.w, p.h, Math.min(7, p.h / 2)); g.fill();
      }
      // Platformlar
      for (const p of platforms) {
        const r = Math.min(7, p.h / 2);
        if (p.fragile) {
          if (p.fstate === 'gone') {
            g.setLineDash([5, 5]); Gfx.rrect(g, p.x, p.y, p.w, p.h, r);
            g.lineWidth = 1.2; g.strokeStyle = 'rgba(226,232,240,0.28)'; g.stroke(); g.setLineDash([]);
            continue;
          }
          const shake = p.fstate === 'shaking' ? Math.sin(t * 70) * 1.8 : 0;
          g.save(); g.translate(shake, 0);
          if (p.fstate === 'shaking') g.globalAlpha = 0.55 + 0.45 * Math.max(0, p.ftimer / 1.0);
          Gfx.slab(g, p.x, p.y, p.w, p.h, r, '#f59e0b', { top: 'rgba(253, 230, 138, 0.95)', bottom: 'rgba(180, 83, 9, 0.6)', edge: '#fde68a', edgeW: 1.2 });
          g.strokeStyle = 'rgba(120, 53, 15, 0.8)'; g.lineWidth = 1.2; g.beginPath();
          for (let cx = p.x + 14; cx < p.x + p.w - 8; cx += 26) { g.moveTo(cx, p.y + 1); g.lineTo(cx + 5, p.y + p.h * 0.55); g.lineTo(cx - 2, p.y + p.h - 1); }
          g.stroke(); g.restore(); g.globalAlpha = 1;
          continue;
        }
        if (p.filler) Gfx.slab(g, p.x, p.y, p.w, p.h, r, '#94a3b8', { top: 'rgba(148,163,184,0.85)', bottom: 'rgba(71,85,105,0.6)', edge: 'rgba(226,232,240,0.7)', edgeW: 1 });
        else Gfx.slab(g, p.x, p.y, p.w, p.h, r, p.col);
        if (p.moving) {
          g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = '900 10px Outfit'; g.textAlign = 'center'; g.textBaseline = 'middle';
          drawText(g, p.moving === 'h' ? '‹ ›' : '▲▼', p.x + p.w / 2, p.y + p.h / 2 + 0.5); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        }
      }
      // Dikenler
      for (const sp of spikes) {
        if (sp.plat.fstate === 'gone') continue;
        const nT = Math.max(2, Math.floor(sp.w / 8)), tw = sp.w / nT;
        g.beginPath();
        for (let i = 0; i < nT; i++) { g.moveTo(sp.x + i * tw, sp.y); g.lineTo(sp.x + i * tw + tw / 2, sp.y - 10); g.lineTo(sp.x + (i + 1) * tw, sp.y); }
        g.closePath(); g.fillStyle = '#ef4444'; g.fill();
        g.lineWidth = 1; g.strokeStyle = '#fecaca'; g.stroke();
      }
      // Trambolinler
      for (const tr of tramps) {
        const sq = 1 - tr.squash * 0.4;
        Gfx.rrect(g, tr.x, tr.y - 6 * sq - 4, tr.w, 5, 2.5); g.fillStyle = '#22c55e'; g.fill();
        g.lineWidth = 1.2; g.strokeStyle = '#bbf7d0'; g.stroke();
        g.strokeStyle = '#86efac'; g.lineWidth = 1.5; g.beginPath();
        for (let i = 0; i < 4; i++) { const x = tr.x + 5 + i * 8; g.moveTo(x, tr.y); g.lineTo(x + 4, tr.y - 6 * sq + 1); }
        g.stroke();
      }
      // Lazerler
      for (const lz of lasers) {
        Gfx.rrect(g, lz.x - 5, lz.y0 - 6, 10, 6, 2); g.fillStyle = '#334155'; g.fill();
        if (lz.state === 'off') continue;
        if (lz.state === 'warn') {
          g.setLineDash([4, 4]); g.lineWidth = 1.5; g.strokeStyle = (Math.floor(t * 12) % 2) ? 'rgba(239,68,68,0.9)' : 'rgba(239,68,68,0.3)';
          g.beginPath(); g.moveTo(lz.x, lz.y0); g.lineTo(lz.x, lz.y1); g.stroke(); g.setLineDash([]);
        } else {
          g.fillStyle = 'rgba(239,68,68,0.35)'; g.fillRect(lz.x - 4, lz.y0, 8, lz.y1 - lz.y0);
          g.fillStyle = '#fecaca'; g.fillRect(lz.x - 1, lz.y0, 2, lz.y1 - lz.y0);
        }
      }
      // Işınlanma portalları
      for (const tp of teleports) {
        g.lineWidth = 3; g.strokeStyle = tp.col;
        g.beginPath(); g.ellipse(tp.x, tp.y, 13, 19, 0, 0, Gfx.TAU); g.stroke();
        g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.beginPath(); g.ellipse(tp.x, tp.y, 8, 13, 0, t * 3, t * 3 + Math.PI); g.stroke();
      }
      // Yıldızlar
      for (const s of stars) {
        if (s.got) continue;
        const by = s.y + Math.sin(t * 5 + s.x) * 4;
        g.beginPath(); g.arc(s.x, by, 13, 0, Gfx.TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(255, 209, 102, 0.35)'; g.stroke();
        g.fillStyle = Gfx.grad(g, 'star', (c) => { const q = c.createLinearGradient(0, -10, 0, 10); q.addColorStop(0, '#fff3c4'); q.addColorStop(1, '#f59e0b'); return q; });
        g.translate(s.x, by); g.beginPath(); g.arc(0, 0, 10, 0, Gfx.TAU); g.fill();
        g.lineWidth = 1.5; g.strokeStyle = '#b45309'; g.stroke(); g.translate(-s.x, -by);
        g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(s.x - 3.5, by - 3.5, 2.6, 0, Gfx.TAU); g.fill();
      }
      Run.drawPickups(g);
      // Düşmanlar
      for (const e of enemies) {
        if (!e.alive) continue;
        castShadow(g, e.x + 13, e.y + 24, 13, 0, t);
        Gfx.slab(g, e.x, e.y, 26, 24, 8, pal.b, { top: Gfx.withAlpha(pal.b, 1), bottom: 'rgba(30,10,40,0.9)', edge: '#ffffffaa', edgeW: 1.2 });
        const look = pl.x > e.x ? 1.5 : -1.5;
        g.fillStyle = '#ffffff';
        Gfx.rrect(g, e.x + 5, e.y + 6, 6, 7, 2.5); g.fill(); Gfx.rrect(g, e.x + 15, e.y + 6, 6, 7, 2.5); g.fill();
        g.fillStyle = '#0f172a';
        g.beginPath(); g.arc(e.x + 8 + look, e.y + 10, 1.8, 0, Gfx.TAU); g.fill();
        g.beginPath(); g.arc(e.x + 18 + look, e.y + 10, 1.8, 0, Gfx.TAU); g.fill();
      }
      // Çıkış portalı
      const pr = portal.r + Math.sin(t * 6) * 2.5;
      // Portal degradesi bir kez (yerel koordinat); nabız atışı ölçekle verilir
      const pg = Gfx.grad(g, `portal|${pal.a}|${pal.b}|${portal.r}`, (c) => {
        const q = c.createRadialGradient(0, 0, 2, 0, 0, portal.r);
        q.addColorStop(0, 'rgba(255,255,255,0.75)'); q.addColorStop(0.45, Gfx.withAlpha(pal.a, 0.45)); q.addColorStop(1, Gfx.withAlpha(pal.b, 0.15)); return q;
      });
      const pk = pr / portal.r;
      g.save(); g.translate(portal.x, portal.y); g.scale(pk, pk);
      g.beginPath(); g.arc(0, 0, portal.r, 0, Gfx.TAU); g.fillStyle = portal.locked ? 'rgba(71, 85, 105, 0.55)' : pg; g.fill();
      g.restore();
      g.beginPath(); g.arc(portal.x, portal.y, pr, 0, Gfx.TAU);
      g.lineWidth = 3; g.strokeStyle = portal.locked ? '#94a3b8' : pal.a; g.stroke();
      if (portal.locked) {
        g.font = '900 18px Outfit'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#ffffff'; drawText(g, '{i:locked}', portal.x, portal.y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      }
      g.lineWidth = 2; g.strokeStyle = pal.b;
      g.beginPath(); g.arc(portal.x, portal.y, pr + 5, t * 2.4, t * 2.4 + Math.PI * 0.6); g.stroke();
      g.beginPath(); g.arc(portal.x, portal.y, pr + 5, t * 2.4 + Math.PI, t * 2.4 + Math.PI * 1.6); g.stroke();

      // Kahraman gölgesi + kahraman (hasar sonrası yanıp söner)
      const cx = pl.x + pl.w / 2, feet = pl.y + pl.h;
      let gy = null;
      for (const p of platforms) {
        if (p.fragile && p.fstate === 'gone') continue;
        if (cx > p.x && cx < p.x + p.w && p.y >= feet - 1 && (gy === null || p.y < gy)) gy = p.y;
      }
      if (gy !== null) castShadow(g, cx, gy, pl.w * 0.5 * (2 - pl.squash), gy - feet, t, 0.42); // yüksekliğe ve ışığa göre
      if (Run.has('shield')) { // süreli kalkan halkası (gölgesiz, tek çizgi)
        g.lineWidth = 2.5; g.strokeStyle = `rgba(56,189,248,${0.55 + Math.sin(t * 10) * 0.25})`;
        g.beginPath(); g.arc(pl.x + pl.w / 2, pl.y + pl.h / 2, pl.w * 0.78, 0, Gfx.TAU); g.stroke();
      }
      const blink = pl.inv > 0 && Math.floor(t * 14) % 2;
      if (!blink) drawSkin(g, skin, 'back', cx, pl.y + pl.h / 2, pl.w / 2, t, pl.facing, pl.vx, pl.vy);
      if (!blink) {
        g.save();
        g.translate(pl.x + pl.w / 2, pl.y + pl.h);
        g.scale(pl.facing * (2 - pl.squash), pl.squash);
        if (heroImg && heroImg.complete) g.drawImage(heroImg, -pl.w / 2, -pl.h, pl.w, pl.h);
        else Gfx.slab(g, -pl.w / 2, -pl.h, pl.w, pl.h, 8, pal.a);
        g.restore();
        drawSkin(g, skin, 'front', cx, pl.y + pl.h / 2, pl.w / 2, t, pl.facing, pl.vx, pl.vy);
      }
      // Yükselen fırtına (dünya renginde)
      if (stormToggle.checked && stormY < h) {
        // Birim degrade (0..1) bir kez; fırtına yüksekliği ölçekle uygulanır
        g.fillStyle = Gfx.grad(g, `storm|${pal.b}|${pal.bg1}`, (c) => {
          const q = c.createLinearGradient(0, 0, 0, 1); q.addColorStop(0, Gfx.withAlpha(pal.b, 0.55)); q.addColorStop(1, Gfx.withAlpha(pal.bg1, 0.6)); return q;
        });
        g.save(); g.translate(0, stormY); g.scale(1, h - stormY); g.fillRect(0, 0, w, 1); g.restore();
        g.fillStyle = pal.b; g.fillRect(0, stormY, w, 3);
        g.fillStyle = 'rgba(255, 255, 255, 0.7)'; g.fillRect(0, stormY, w, 1);
      }
    }
  };
}
