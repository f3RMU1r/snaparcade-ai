/* SnapArcade AI — games/apex-art.js (v1.8.0)
 * Apex Climb için ÖNBELLEKLİ çizim varlıkları. Hepsi oyun başında (veya boyut/DPR değişince) BİR KEZ offscreen çizilir;
 * karede yalnızca drawImage + dönüşüm kullanılır. Degrade/desen yalnızca burada, kurulumda üretilir. shadowBlur yok.
 *  - buildCar(V): araç başına iki katman: "back" (takla kafesi arka direkleri, koltuk, kabin içi) ve "front"
 *    (metalik degrade kaporta, boya deseni, cam + yansıma, far, stop lambası yuvası, tampon, egzoz borusu).
 *    Sürücü bu iki katmanın arasına çizilir (cam/kaporta sürücünün önünde kalır).
 *  - buildWheel(V): Lastik Ebatı dahil GERÇEK yarıçapta (V.r) dişli lastik, jant kolları, bijon somunları, delikli fren diski.
 *  - buildPedal(kind, w, h): fırçalanmış metal yarış pedalı + kaymaz kauçuk kanallar (FREN / GAZ).
 *  - buildGaugeFace(kind, R): RPM / km/h kadranı (çentikler, kırmızı bölge, yazılar).
 *  - buildRoad(STAGE): etap temalı yol desen karoları (üst şerit, toprak, kaya katmanı).
 */
import { getLang } from '../core/i18n.js';
const TAU = Math.PI * 2;

/** Sprite çözünürlüğü: DPR (≤ 2) x kamera yakınlaşma payı — bulanıklık olmadan, bellek sınırlı.
 *  v2.1.0: dpr verilirse TUVALİN etkin DPR'ı esas alınır (cihaz 2.75x ama tuval 1.5x ise sprite 2.8x değil ~1.8x:
 *  her karede aşırı küçültme / mipmap örneklemesi yok). Verilmezse eski davranış (cihaz DPR'ı). */
export function spriteScale(dpr) {
  const d = Math.min(2, Math.max(1, dpr || window.devicePixelRatio || 1));
  return Math.min(3, Math.max(1.5, d * (dpr ? 1.2 : 1.4)));
}
/** Bir karonun ortalama rengi (kurulumda bir kez): desen yerine tek renk dolgu için. */
export function avgColor(cv) {
  try {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    const h = (v) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  } catch (e) { return '#555555'; }
}
function mk(w, h, k, paint) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * k)); c.height = Math.max(1, Math.ceil(h * k));
  const g = c.getContext('2d');
  g.scale(k, k);
  paint(g, w, h);
  c._k = k;
  return c;
}
// ---- renk yardımcıları (yalnız kurulumda) ----
function rgb(hex) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, k) {
  const A = rgb(a), B = rgb(b);
  const c = (i) => Math.round(A[i] + (B[i] - A[i]) * k).toString(16).padStart(2, '0');
  return `#${c(0)}${c(1)}${c(2)}`;
}
const lighten = (c, k) => mix(c, '#ffffff', k);
const darken = (c, k) => mix(c, '#000000', k);
/** Metalik kaporta degradesi (dikey): üstte parlak şerit, ortada renk, altta koyu. */
function metal(g, y0, y1, col) {
  const q = g.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, lighten(col, 0.5));
  q.addColorStop(0.16, lighten(col, 0.18));
  q.addColorStop(0.42, col);
  q.addColorStop(0.78, darken(col, 0.28));
  q.addColorStop(1, darken(col, 0.5));
  return q;
}
function chrome(g, y0, y1) {
  const q = g.createLinearGradient(0, y0, 0, y1);
  q.addColorStop(0, '#f8fafc'); q.addColorStop(0.35, '#94a3b8'); q.addColorStop(0.55, '#e2e8f0'); q.addColorStop(1, '#475569');
  return q;
}
function tube(g, pts, col, w) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.strokeStyle = col; g.lineWidth = w; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = Math.max(0.8, w * 0.28);
  g.save(); g.translate(-w * 0.18, -w * 0.18); g.stroke(); g.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }

/** Boya deseni (kaporta yoluna kırpılmış): camo / stripe (neon) / shine (altın) / fabrika ince çizgi. */
function paintPattern(g, V, x0, y0, w, h) {
  const { col } = V;
  const pat = V.paint || 'stock';
  if (pat === 'camo') {
    for (let i = 0; i < 16; i++) {
      const px = x0 + ((i * 37) % 97) / 97 * w, py = y0 + ((i * 53) % 89) / 89 * h;
      g.fillStyle = i % 3 === 0 ? 'rgba(214,211,168,0.38)' : i % 3 === 1 ? 'rgba(63,58,30,0.55)' : 'rgba(101,93,52,0.5)';
      g.beginPath(); g.ellipse(px, py, 6 + (i % 4) * 2, 3 + (i % 3), i * 0.7, 0, TAU); g.fill();
    }
  } else if (pat === 'neon') {
    g.strokeStyle = col.trim; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 + h * 0.55); g.lineTo(x0 + w, y0 + h * 0.55); g.stroke();
    g.strokeStyle = col.cage; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y0 + h * 0.7); g.lineTo(x0 + w, y0 + h * 0.7); g.stroke();
    g.strokeStyle = 'rgba(34,211,238,0.25)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x0, y0 + h * 0.55); g.lineTo(x0 + w, y0 + h * 0.55); g.stroke();
  } else if (pat === 'gold') {
    g.fillStyle = 'rgba(255,255,255,0.42)';
    for (let i = 0; i < 2; i++) {
      const sx = x0 + w * (0.25 + i * 0.4);
      g.beginPath(); g.moveTo(sx, y0); g.lineTo(sx + 9 - i * 4, y0); g.lineTo(sx - 6 - i * 4, y0 + h); g.lineTo(sx - 15, y0 + h); g.closePath(); g.fill();
    }
  } else {
    g.strokeStyle = col.trim; g.globalAlpha = 0.85; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(x0, y0 + h * 0.6); g.lineTo(x0 + w, y0 + h * 0.6); g.stroke();
    g.globalAlpha = 1;
  }
}

/**
 * Araç sprite'ları. Dönen geo (gövde yerel koordinat):
 *  lamp: ön far merkezi, tail: stop lambası merkezi, pipe: egzoz ucu, hand: direksiyon tutma noktası,
 *  hip/knee/foot: sürücü iskeleti dayanakları, roofY: görsel tavan.
 */
/** v2.4.0 teşhis: araç sprite'ı üretim sayısı (açılışta 0 olmalı: oyun açılınca üretilir). */
export const artStats = { cars: 0 };
export function buildCar(V, k = spriteScale()) {
  artStats.cars++;
  const { cw, ch, col } = V;
  const H = V.head;
  const top = -ch / 2, bot = ch / 2;
  const roofY = Math.min(top - V.roof, H.y - 13);
  const x0 = -cw / 2 - 30, x1 = cw / 2 + 24, y0 = roofY - 16, y1 = bot + 12;
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  const geo = {
    lamp: { x: cw / 2 - 5, y: top + 6 }, tail: { x: -cw / 2 + 2, y: top + 7 }, pipe: { x: V.exhaust.x, y: V.exhaust.y },
    hand: { x: H.x + 16, y: H.y + 21 }, hip: { x: H.x - 5, y: H.y + 31 }, foot: { x: H.x + 25, y: H.y + 34 }, roofY
  };
  let bodyPath = null, winPath = null;
  if (V.id === 'buggy') {
    geo.lamp = { x: cw / 2 - 5, y: top + 6 }; geo.tail = { x: -cw / 2 + 2, y: top + 6 };
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2 + 3, bot - 1); g.lineTo(-cw / 2, top + 7); g.quadraticCurveTo(-cw / 2 + 1, top, -cw / 2 + 9, top);
      g.lineTo(H.x - 12, top); g.lineTo(H.x - 8, top + 4); g.lineTo(H.x + 18, top + 4); g.lineTo(cw / 2 - 20, top);
      g.lineTo(cw / 2 - 2, top + 7); g.lineTo(cw / 2, bot - 6); g.quadraticCurveTo(cw / 2 - 1, bot, cw / 2 - 7, bot);
      g.closePath();
    };
  } else if (V.id === 'monster') {
    geo.lamp = { x: cw / 2 - 3, y: top + 7 }; geo.tail = { x: -cw / 2 + 2, y: top + 6 };
    const cx0 = -8, wsx = cw / 2 - 30;
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, bot - 4); g.lineTo(-cw / 2, top + 1); g.lineTo(cx0 - 2, top + 1); g.lineTo(cx0 - 2, roofY + 5);
      g.quadraticCurveTo(cx0 - 2, roofY, cx0 + 4, roofY); g.lineTo(wsx, roofY); g.lineTo(cw / 2 - 14, top);
      g.lineTo(cw / 2 - 2, top + 3); g.lineTo(cw / 2, top + 8); g.lineTo(cw / 2, bot - 4); g.quadraticCurveTo(cw / 2, bot, cw / 2 - 4, bot);
      g.lineTo(-cw / 2 + 4, bot); g.closePath();
    };
    winPath = (g) => { g.moveTo(cx0 + 3, roofY + 5); g.lineTo(wsx - 2, roofY + 5); g.lineTo(cw / 2 - 19, top - 1); g.lineTo(cx0 + 3, top - 1); g.closePath(); };
  } else if (V.id === 'rally') {
    geo.lamp = { x: cw / 2 - 4, y: top + 7 }; geo.tail = { x: -cw / 2 + 2, y: top + 5 };
    const cpx = -cw / 2 + 16, wsx = cw / 2 - 40;
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, bot - 2); g.lineTo(-cw / 2, top + 2); g.lineTo(cpx - 4, top - 1);
      g.quadraticCurveTo(cpx + 2, roofY + 2, cpx + 12, roofY); g.lineTo(wsx, roofY); g.quadraticCurveTo(wsx + 8, roofY + 3, cw / 2 - 22, top - 1);
      g.lineTo(cw / 2 - 4, top + 3); g.quadraticCurveTo(cw / 2 + 1, top + 5, cw / 2, bot - 3); g.quadraticCurveTo(cw / 2, bot, cw / 2 - 4, bot);
      g.lineTo(-cw / 2 + 3, bot); g.closePath();
    };
    winPath = (g) => { g.moveTo(cpx + 6, roofY + 4); g.lineTo(wsx - 1, roofY + 4); g.lineTo(cw / 2 - 26, top - 2); g.lineTo(cpx + 1, top - 2); g.closePath(); };
  } else if (V.id === 'moto') {
    // Moto Kros: yakıt deposu + sele + ön maske (gövde ince; sürücü açıkta, sele üstünde)
    geo.lamp = { x: cw / 2 - 2, y: top - 2 }; geo.tail = { x: -cw / 2 + 2, y: top - 4 };
    geo.hand = { x: H.x + 18, y: H.y + 20 }; geo.hip = { x: H.x - 8, y: H.y + 30 }; geo.foot = { x: H.x + 2, y: bot + 4 };
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, top - 4); g.lineTo(-cw / 2 + 4, top - 7); g.lineTo(-4, top - 6);           // arka çamurluk + sele
      g.quadraticCurveTo(6, top - 14, 18, top - 9); g.lineTo(cw / 2 - 2, top - 6);                  // depo
      g.lineTo(cw / 2 + 2, top + 2); g.lineTo(cw / 2 - 8, top + 4); g.lineTo(10, bot - 2);           // ön maske + motor altı
      g.lineTo(-10, bot - 2); g.lineTo(-cw / 2 + 6, top + 2); g.closePath();
    };
  } else if (V.id === 'pickup') {
    geo.lamp = { x: cw / 2 - 3, y: top + 7 }; geo.tail = { x: -cw / 2 + 2, y: top + 5 };
    const cx0 = -10, wsx = cw / 2 - 34;
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, bot - 3); g.lineTo(-cw / 2, top + 1); g.lineTo(cx0 - 3, top + 1); g.lineTo(cx0 - 3, roofY + 4);
      g.quadraticCurveTo(cx0 - 3, roofY, cx0 + 3, roofY); g.lineTo(wsx, roofY); g.lineTo(cw / 2 - 18, top + 1);
      g.lineTo(cw / 2 - 3, top + 4); g.quadraticCurveTo(cw / 2 + 1, top + 6, cw / 2, bot - 4); g.quadraticCurveTo(cw / 2, bot, cw / 2 - 4, bot);
      g.lineTo(-cw / 2 + 4, bot); g.closePath();
    };
    winPath = (g) => { g.moveTo(cx0 + 2, roofY + 4); g.lineTo(wsx - 2, roofY + 4); g.lineTo(cw / 2 - 22, top); g.lineTo(cx0 + 2, top); g.closePath(); };
  } else if (V.id === 'sled') {
    // Kar Kızağı: sivri burun kaporta + rüzgârlık; altta kayak/palet (karede çizilir)
    geo.lamp = { x: cw / 2 - 8, y: top + 4 }; geo.tail = { x: -cw / 2 + 3, y: top + 4 };
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, bot - 2); g.lineTo(-cw / 2, top + 2); g.lineTo(H.x - 14, top + 2); g.lineTo(H.x - 10, top - 3);
      g.lineTo(H.x + 12, top - 3); g.lineTo(H.x + 20, top - 10); g.lineTo(cw / 2 - 18, top - 2);
      g.quadraticCurveTo(cw / 2 + 4, top + 2, cw / 2, bot - 4); g.lineTo(cw / 2 - 10, bot); g.lineTo(-cw / 2 + 4, bot); g.closePath();
    };
  } else if (V.id === 'truck6') {
    // 6x6: yüksek kabin önde, uzun kasa arkada (çift arka aks karede çizilir)
    geo.lamp = { x: cw / 2 - 3, y: top + 8 }; geo.tail = { x: -cw / 2 + 2, y: top + 8 };
    const cx0 = 10, wsx = cw / 2 - 16;
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2, bot - 2); g.lineTo(-cw / 2, top - 2); g.lineTo(cx0 - 6, top - 2); g.lineTo(cx0 - 6, top + 2);
      g.lineTo(cx0, top + 2); g.lineTo(cx0, roofY + 3); g.quadraticCurveTo(cx0, roofY, cx0 + 4, roofY); g.lineTo(wsx, roofY);
      g.lineTo(cw / 2 - 4, top + 2); g.lineTo(cw / 2, top + 6); g.lineTo(cw / 2, bot - 3); g.quadraticCurveTo(cw / 2, bot, cw / 2 - 3, bot);
      g.lineTo(-cw / 2 + 3, bot); g.closePath();
    };
    winPath = (g) => { g.moveTo(cx0 + 4, roofY + 4); g.lineTo(wsx - 3, roofY + 4); g.lineTo(cw / 2 - 8, top + 2); g.lineTo(cx0 + 4, top + 2); g.closePath(); };
  } else if (V.id === 'formula') {
    // Formül: alçak ince gövde, ön/arka kanat, açık kokpit
    geo.lamp = { x: cw / 2 - 4, y: top + 7 }; geo.tail = { x: -cw / 2 + 6, y: top + 2 };
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2 + 4, bot); g.lineTo(-cw / 2 + 2, top + 2); g.lineTo(H.x - 16, top - 2); g.lineTo(H.x - 8, top + 1);
      g.lineTo(H.x + 14, top + 1); g.lineTo(H.x + 22, top - 1); g.quadraticCurveTo(cw / 2 - 10, top + 2, cw / 2, bot - 2);
      g.lineTo(cw / 2 - 2, bot); g.closePath();
    };
  } else if (V.id === 'tank') {
    // Zırhlı Tank: eğimli zırh gövde + taret (paletler karede, tekerlek merkezlerinden fizik yarıçapında)
    geo.lamp = { x: cw / 2 - 6, y: top + 6 }; geo.tail = { x: -cw / 2 + 3, y: top + 6 };
    bodyPath = (g) => {
      g.beginPath();
      g.moveTo(-cw / 2 + 6, bot); g.lineTo(-cw / 2, top + 6); g.lineTo(-cw / 2 + 10, top); g.lineTo(H.x - 18, top);
      const tt = top - 20; // taret üstü (komutan kaskı kapaktan dışarıda)
      g.lineTo(H.x - 14, tt + 6); g.quadraticCurveTo(H.x - 12, tt, H.x - 4, tt); g.lineTo(H.x + 20, tt);
      g.quadraticCurveTo(H.x + 28, tt + 2, H.x + 30, top); g.lineTo(cw / 2 - 10, top); g.lineTo(cw / 2, top + 10); g.lineTo(cw / 2 - 8, bot); g.closePath();
    };
  } else { // space
    geo.lamp = { x: cw / 2 - 3, y: 1 }; geo.tail = { x: -cw / 2 + 4, y: -3 };
    bodyPath = (g) => { g.beginPath(); g.ellipse(0, 0, cw / 2, ch / 2 + 2, 0, 0, TAU); };
  }
  geo.bodyPath = bodyPath;
  const canopy = { cx: H.x + 2, cy: top + 3, rx: 25, ry: top + 3 - (H.y - 13) };

  // ---------- ARKA KATMAN: kafes arka direkleri, koltuk, kabin içi ----------
  const back = mk(box.w, box.h, k, (g) => {
    g.translate(-x0, -y0);
    if (V.id === 'moto' || V.id === 'formula' || V.id === 'sled' || V.id === 'tank') {
      // açık kokpitli araçlar: koltuk sırtı (+ tank: taret kapağı iç kısmı, formül: güvenlik çemberi)
      g.fillStyle = darken(col.dark, 0.3);
      if (V.id === 'moto') { rr(g, H.x - 16, top - 12, 14, 5, 2); g.fill(); }
      else { rr(g, H.x - 14, H.y + 3, 7, top - H.y - 1, 3); g.fill(); }
      if (V.id === 'formula') tube(g, [H.x - 12, top, H.x - 10, H.y - 4, H.x - 2, H.y - 6], col.cage, 3);
      if (V.id === 'tank') { g.fillStyle = '#111827'; rr(g, H.x - 10, top - 24, 18, 6, 2); g.fill(); }
    } else if (V.id === 'space') {
      g.fillStyle = 'rgba(15,23,42,0.78)'; g.beginPath(); g.ellipse(canopy.cx, canopy.cy, canopy.rx, canopy.ry, 0, Math.PI, TAU); g.fill();
      g.fillStyle = darken(col.dark, 0.3); rr(g, H.x - 13, H.y + 4, 7, 26, 3); g.fill(); // koltuk sırtı
    } else if (winPath) {
      g.fillStyle = '#0b1220'; g.beginPath(); winPath(g); g.fill();
      g.fillStyle = darken(col.dark, 0.35); rr(g, H.x - 14, H.y + 2, 7, top - H.y - 1, 3); g.fill();
      if (V.id === 'monster') tube(g, [-cw / 2 + 8, top + 1, -cw / 2 + 12, top - 16, -14, top - 16, -12, top + 1], col.cage, 3); // kasada takla demiri
    } else {
      // buggy: arka takla çemberi + çapraz destek + yarış koltuğu
      tube(g, [-cw / 2 + 11, top + 2, -cw / 2 + 17, roofY, H.x - 2, roofY], col.cage, 3.6);
      tube(g, [-cw / 2 + 17, roofY, -cw / 2 + 30, top + 2], col.cage, 2.6);
      g.fillStyle = darken(col.dark, 0.3); rr(g, H.x - 15, H.y + 1, 8, top - H.y + 3, 3); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; rr(g, H.x - 14, H.y + 3, 2, top - H.y - 3, 1); g.fill();
    }
  });

  // ---------- ÖN KATMAN: kaporta, cam, far, tampon, egzoz ----------
  const front = mk(box.w, box.h, k, (g) => {
    g.translate(-x0, -y0);
    // şasi rayı (gövdenin altında koyu çelik)
    if (V.id !== 'moto') { g.fillStyle = '#1f2937'; rr(g, -V.wb / 2 - 4, bot - 3, V.wb + 8, 5, 2); g.fill(); }
    // egzoz borusu (krom) — uç noktası fizikteki egzozla aynı
    const px = V.exhaust.x, py = V.exhaust.y;
    if (V.id === 'space') {
      g.fillStyle = chrome(g, py - 6, py + 6);
      g.beginPath(); g.moveTo(-cw / 2 + 6, py - 6); g.lineTo(px - 2, py - 7); g.lineTo(px - 2, py + 7); g.lineTo(-cw / 2 + 6, py + 6); g.closePath(); g.fill();
      g.fillStyle = '#0f172a'; g.beginPath(); g.ellipse(px - 2, py, 2.5, 6, 0, 0, TAU); g.fill();
      g.fillStyle = col.trim; g.beginPath(); g.ellipse(px - 1, py, 1.2, 4, 0, 0, TAU); g.fill();
    } else {
      g.fillStyle = chrome(g, py - 2.5, py + 2.5);
      rr(g, px, py - 2.5, -cw / 2 + 14 - px, 5, 2); g.fill();
      g.fillStyle = '#334155'; g.beginPath(); g.ellipse(px, py, 1.6, 3, 0, 0, TAU); g.fill();
      g.fillStyle = '#0b0f19'; g.beginPath(); g.ellipse(px - 0.4, py, 0.9, 2, 0, 0, TAU); g.fill();
    }
    // kaporta
    bodyPath(g);
    if (winPath) winPath(g);
    g.fillStyle = metal(g, (V.id === 'buggy' || V.id === 'space' || V.id === 'moto' || V.id === 'sled' || V.id === 'formula') ? top - 14 : roofY, bot, col.body);
    g.fill('evenodd');
    // boya deseni (gövdeye kırpılmış)
    g.save(); bodyPath(g); if (winPath) winPath(g); g.clip('evenodd');
    paintPattern(g, V, -cw / 2, top, cw, ch);
    // alt kenar koyu şerit (marşpiyel)
    g.fillStyle = darken(col.dark, 0.15); g.fillRect(-cw / 2 - 2, bot - 4, cw + 4, 5);
    g.restore();
    // kenar çizgisi + üst parlama
    bodyPath(g); g.lineWidth = 1.2; g.strokeStyle = darken(col.dark, 0.35); g.stroke();
    g.save(); bodyPath(g); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-cw / 2 + 6, top + 1.6); g.lineTo(cw / 2 - 18, top + 1.6); g.stroke();
    g.restore();
    // cam + yansıma
    if (winPath) {
      g.save(); g.beginPath(); winPath(g); g.clip();
      g.fillStyle = 'rgba(186,230,253,0.26)'; g.fillRect(x0, y0, box.w, box.h);
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.moveTo(H.x + 4, roofY); g.lineTo(H.x + 10, roofY); g.lineTo(H.x - 2, top); g.lineTo(H.x - 8, top); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.beginPath(); g.moveTo(H.x + 14, roofY); g.lineTo(H.x + 16, roofY); g.lineTo(H.x + 5, top); g.lineTo(H.x + 3, top); g.closePath(); g.fill();
      g.restore();
      g.beginPath(); winPath(g); g.strokeStyle = darken(col.dark, 0.4); g.lineWidth = 1.6; g.stroke();
      if (V.id === 'rally') { g.fillStyle = darken(col.dark, 0.2); g.fillRect(H.x - 18, roofY + 4, 3, top - roofY - 5); } // B direği
    }
    if (V.id === 'space') {
      // fütüristik cam kubbe + kanatçık + ışık halkası
      g.fillStyle = darken(col.dark, 0.1);
      g.beginPath(); g.moveTo(-cw / 2 - 8, top - 12); g.lineTo(-cw / 2 + 16, top + 3); g.lineTo(-cw / 2 + 4, top + 4); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-cw / 2 - 6, bot + 10); g.lineTo(-cw / 2 + 16, bot - 3); g.lineTo(-cw / 2 + 4, bot - 4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(103,232,249,0.2)'; g.beginPath(); g.ellipse(canopy.cx, canopy.cy, canopy.rx, canopy.ry, 0, Math.PI, TAU); g.fill();
      g.strokeStyle = col.trim; g.lineWidth = 1.8; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2.2;
      g.beginPath(); g.ellipse(canopy.cx, canopy.cy, canopy.rx - 5, canopy.ry - 5, 0, Math.PI * 1.15, Math.PI * 1.42); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.arc(canopy.cx + 9, canopy.cy - canopy.ry * 0.7, 2.2, 0, TAU); g.fill();
      for (let i = -2; i <= 2; i++) { g.fillStyle = col.trim; g.beginPath(); g.arc(i * 13, 5, 2.2, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(i * 13 - 0.6, 4.4, 0.8, 0, TAU); g.fill(); }
      g.strokeStyle = '#94a3b8'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(canopy.cx - 14, canopy.cy - canopy.ry + 6); g.lineTo(canopy.cx - 20, canopy.cy - canopy.ry - 6); g.stroke();
      g.fillStyle = '#f472b6'; g.beginPath(); g.arc(canopy.cx - 20, canopy.cy - canopy.ry - 6, 1.8, 0, TAU); g.fill();
    }
    if (V.id === 'buggy') {
      // açık motor bloğu + soğutma kanatçıkları, ön kafes direği (sürücünün önünde ince boru)
      g.fillStyle = '#374151'; rr(g, -cw / 2 + 5, top - 9, 16, 10, 2); g.fill();
      g.strokeStyle = '#9ca3af'; g.lineWidth = 1; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-cw / 2 + 7 + i * 4, top - 8); g.lineTo(-cw / 2 + 7 + i * 4, top - 1); g.stroke(); }
      g.fillStyle = '#ef4444'; rr(g, -cw / 2 + 8, top - 12, 9, 3, 1); g.fill();
      tube(g, [cw / 2 - 16, top + 1, H.x + 24, roofY, H.x - 2, roofY], col.cage, 3);
      // numara plakası
      g.fillStyle = '#f8fafc'; g.beginPath(); g.ellipse(6, 1.5, 7, 5, 0, 0, TAU); g.fill();
      g.fillStyle = col.dark; g.font = '900 8px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('21', 6, 2);
      // kapı/panel perçinleri
      g.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(-cw / 2 + 24 + i * 12, bot - 6, 0.9, 0, TAU); g.fill(); }
    } else if (V.id === 'monster') {
      // kasa çizgileri, ızgara, tavan ışık barı, çamurluk kabartması
      g.strokeStyle = darken(col.dark, 0.25); g.lineWidth = 1;
      g.beginPath(); g.moveTo(-cw / 2 + 4, top + 6); g.lineTo(-12, top + 6); g.moveTo(-14, top + 2); g.lineTo(-14, bot - 5); g.stroke();
      g.fillStyle = '#111827'; rr(g, cw / 2 - 6, top + 10, 5, 9, 1); g.fill();
      g.strokeStyle = '#6b7280'; g.lineWidth = 0.8; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(cw / 2 - 5.5, top + 12 + i * 2.5); g.lineTo(cw / 2 - 1.5, top + 12 + i * 2.5); g.stroke(); }
      g.fillStyle = '#1f2937'; rr(g, 2, roofY - 4, 22, 4, 1.5); g.fill();
      for (let i = 0; i < 3; i++) { g.fillStyle = '#fef9c3'; g.beginPath(); g.arc(6 + i * 7, roofY - 2, 1.6, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-cw / 2 + 6, bot - 9, cw - 12, 2);
      g.fillStyle = col.trim; g.font = '900 7px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('4X4', -cw / 4, top + 12);
    } else if (V.id === 'rally') {
      // arka kanat (spoiler), ralli sis lambaları, numara yuvarlağı, sponsor şeridi
      g.fillStyle = darken(col.dark, 0.1);
      g.fillRect(-cw / 2 + 4, top - 8, 2, 8); g.fillRect(-cw / 2 + 12, top - 8, 2, 7);
      g.fillStyle = metal(g, top - 13, top - 8, col.dark); rr(g, -cw / 2 - 6, top - 13, 24, 5, 2); g.fill();
      g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(-cw / 2 + 30, 2, 6, 0, TAU); g.fill();
      g.fillStyle = col.dark; g.font = '900 9px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('7', -cw / 2 + 30, 2.5);
      g.fillStyle = '#facc15'; for (let i = 0; i < 2; i++) { g.beginPath(); g.arc(cw / 2 - 14 + i * 6, top + 1, 2.2, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(cw / 2 - 18, top - 1, 12, 1);
    }
    if (V.id === 'moto') {
      // motor bloğu + gidon + numara plakası + egzoz susturucu
      g.fillStyle = '#374151'; rr(g, -8, top + 1, 18, ch - 3, 3); g.fill();
      g.strokeStyle = '#9ca3af'; g.lineWidth = 1; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-5 + i * 5, top + 3); g.lineTo(-5 + i * 5, bot - 4); g.stroke(); }
      tube(g, [cw / 2 - 8, top - 6, H.x + 20, H.y + 16, H.x + 14, H.y + 14], '#111827', 2.4);
      g.fillStyle = '#f8fafc'; rr(g, cw / 2 - 6, top - 4, 8, 8, 2); g.fill();
      g.fillStyle = col.dark; g.font = '900 6px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('47', cw / 2 - 2, top + 0.5);
    } else if (V.id === 'pickup') {
      // kasa kapağı çizgisi, kasa demiri, yan ayna, ızgara
      g.strokeStyle = darken(col.dark, 0.25); g.lineWidth = 1;
      g.beginPath(); g.moveTo(-cw / 2 + 4, top + 7); g.lineTo(-14, top + 7); g.moveTo(-13, top + 2); g.lineTo(-13, bot - 4); g.stroke();
      tube(g, [-cw / 2 + 6, top + 1, -cw / 2 + 10, top - 10, -18, top - 10, -16, top + 1], col.cage, 2.4);
      g.fillStyle = '#111827'; rr(g, cw / 2 - 5, top + 9, 4, 8, 1); g.fill();
      g.fillStyle = col.trim; g.font = '900 6px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DESERT', -cw / 4, top + 12);
    } else if (V.id === 'sled') {
      // rüzgârlık + gidon + yan şerit
      g.fillStyle = 'rgba(186,230,253,0.55)'; g.beginPath(); g.moveTo(H.x + 12, top - 3); g.lineTo(H.x + 22, top - 18); g.lineTo(H.x + 26, top - 16); g.lineTo(H.x + 20, top - 3); g.closePath(); g.fill();
      tube(g, [H.x + 14, top - 2, H.x + 16, H.y + 18], '#111827', 2.2);
      g.fillStyle = col.trim; g.globalAlpha = 0.8; g.fillRect(-cw / 2 + 4, top + 7, cw - 20, 2); g.globalAlpha = 1;
    } else if (V.id === 'truck6') {
      // kasa nervürleri, egzoz bacası, tavan lambaları, kapı kolu
      g.strokeStyle = darken(col.dark, 0.2); g.lineWidth = 1;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-cw / 2 + 8 + i * 13, top); g.lineTo(-cw / 2 + 8 + i * 13, bot - 4); g.stroke(); }
      g.fillStyle = chrome(g, roofY - 4, top); rr(g, 3, roofY - 4, 4, top - roofY + 6, 1.5); g.fill();
      for (let i = 0; i < 3; i++) { g.fillStyle = '#fbbf24'; g.beginPath(); g.arc(20 + i * 8, roofY - 1, 1.6, 0, TAU); g.fill(); }
      g.fillStyle = col.trim; g.font = '900 7px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('6X6', -cw / 4, top + 10);
    } else if (V.id === 'formula') {
      // ön kanat, arka kanat + destek, yan hava girişi, numara
      g.fillStyle = darken(col.dark, 0.1); rr(g, cw / 2 - 18, bot - 3, 22, 4, 1.5); g.fill();
      g.fillStyle = col.dark; g.fillRect(-cw / 2 + 4, top - 12, 3, 12);
      g.fillStyle = metal(g, top - 16, top - 10, col.dark); rr(g, -cw / 2 - 4, top - 16, 22, 6, 2); g.fill();
      g.fillStyle = '#0b1220'; rr(g, H.x + 22, top + 2, 12, 5, 2); g.fill();
      g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(cw / 2 - 24, 2, 4.5, 0, TAU); g.fill();
      g.fillStyle = col.dark; g.font = '900 7px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('1', cw / 2 - 24, 2.5);
    } else if (V.id === 'tank') {
      // namlu + zırh plakası perçinleri + kamuflaj kapağı
      g.fillStyle = metal(g, top - 13, top - 7, col.dark); rr(g, H.x + 26, top - 13, 40, 6, 2); g.fill();
      g.fillStyle = '#111827'; rr(g, H.x + 62, top - 15, 6, 10, 2); g.fill();
      g.fillStyle = '#111827'; rr(g, H.x - 12, top - 22, 22, 3, 1.5); g.fill(); // kapak
      g.fillStyle = 'rgba(255,255,255,0.4)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(-cw / 2 + 12 + i * 15, top + 4, 1, 0, TAU); g.fill(); }
      g.strokeStyle = darken(col.dark, 0.3); g.lineWidth = 1; g.beginPath(); g.moveTo(-cw / 2 + 2, top + 10); g.lineTo(cw / 2 - 6, top + 10); g.stroke();
    }
    // ön / arka tampon (krom + koyu)
    if (V.id !== 'space' && V.id !== 'moto' && V.id !== 'tank' && V.id !== 'formula') {
      g.fillStyle = '#1f2937'; rr(g, cw / 2 - 3, bot - 8, 8, 7, 2); g.fill();
      g.fillStyle = chrome(g, bot - 8, bot - 1); rr(g, cw / 2 - 1, bot - 7.5, 5, 3, 1.5); g.fill();
      g.fillStyle = '#1f2937'; rr(g, -cw / 2 - 5, bot - 8, 8, 7, 2); g.fill();
      g.fillStyle = chrome(g, bot - 8, bot - 1); rr(g, -cw / 2 - 4, bot - 7.5, 5, 3, 1.5); g.fill();
    }
    // far yuvası + lens (ışık huzmesi karede dinamik)
    const L = geo.lamp;
    g.fillStyle = '#111827'; g.beginPath(); g.arc(L.x, L.y, 3.6, 0, TAU); g.fill();
    g.fillStyle = V.id === 'space' ? '#cffafe' : '#fef9c3'; g.beginPath(); g.arc(L.x + 0.4, L.y, 2.5, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(L.x - 0.4, L.y - 0.8, 0.9, 0, TAU); g.fill();
    // stop lambası yuvası (sönük); frende karede parlak çizilir
    const T = geo.tail;
    g.fillStyle = '#1f0a0a'; rr(g, T.x - 2.2, T.y - 3.2, 4.4, 6.4, 1.4); g.fill();
    g.fillStyle = '#7f1d1d'; rr(g, T.x - 1.4, T.y - 2.4, 2.8, 4.8, 1); g.fill();
  });
  return { back, front, box, geo, canopy };
}

/** Tekerlek sprite'ı: yarıçap TAM V.r (Lastik Ebatı dahil); kutu 2*(r+1). */
export function buildWheel(V, k = spriteScale()) {
  const r = V.r, R = r + 1;
  const cv = mk(R * 2, R * 2, k, (g) => {
    g.translate(R, R);
    const th = Math.max(3.2, r * 0.2);                         // diş yüksekliği
    const n = Math.max(12, Math.round(r * 0.85));            // diş sayısı
    // lastik gövdesi
    g.fillStyle = '#141922'; g.beginPath(); g.arc(0, 0, r - th * 0.45, 0, TAU); g.fill();
    // kalın dişler (trapez bloklar, dış kenar tam r)
    g.fillStyle = '#1c2230';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, da = (TAU / n) * 0.28;
      const ri = r - th, ro = r;
      g.beginPath();
      g.moveTo(Math.cos(a - da) * ri, Math.sin(a - da) * ri);
      g.lineTo(Math.cos(a - da * 0.8) * ro, Math.sin(a - da * 0.8) * ro);
      g.lineTo(Math.cos(a + da * 0.8) * ro, Math.sin(a + da * 0.8) * ro);
      g.lineTo(Math.cos(a + da) * ri, Math.sin(a + da) * ri);
      g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; g.beginPath(); g.moveTo(Math.cos(a) * (r - th * 0.9), Math.sin(a) * (r - th * 0.9)); g.lineTo(Math.cos(a) * (r - 0.6), Math.sin(a) * (r - 0.6)); g.stroke(); }
    // yanak (sidewall) + yazı izi
    g.strokeStyle = '#2b3342'; g.lineWidth = Math.max(1.2, r * 0.07); g.beginPath(); g.arc(0, 0, r * 0.74, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(203,213,225,0.35)'; g.lineWidth = Math.max(0.8, r * 0.04);
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, r * 0.7, i * 2.1, i * 2.1 + 0.7); g.stroke(); }
    // jant
    const rim = r * 0.6;
    const rg = g.createRadialGradient(-rim * 0.3, -rim * 0.3, rim * 0.1, 0, 0, rim);
    rg.addColorStop(0, lighten(V.col.rim, 0.6)); rg.addColorStop(0.6, V.col.rim); rg.addColorStop(1, darken(V.col.rim, 0.45));
    g.fillStyle = rg; g.beginPath(); g.arc(0, 0, rim, 0, TAU); g.fill();
    g.strokeStyle = darken(V.col.rim, 0.55); g.lineWidth = Math.max(1, r * 0.05); g.stroke();
    // delikli fren diski (kolların arkasında)
    const disc = r * 0.44;
    g.fillStyle = '#8b95a5'; g.beginPath(); g.arc(0, 0, disc, 0, TAU); g.fill();
    g.strokeStyle = '#5b6474'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, disc * 0.62, 0, TAU); g.stroke();
    g.fillStyle = '#3f4756';
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.beginPath(); g.arc(Math.cos(a) * disc * 0.8, Math.sin(a) * disc * 0.8, Math.max(0.7, r * 0.03), 0, TAU); g.fill(); }
    // jant kolları (5) — Moto Kros: ince tel jant (24 tel)
    if (V.kind === 'moto') {
      g.strokeStyle = lighten(V.col.rim, 0.2); g.lineWidth = 0.7; g.beginPath();
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16); g.lineTo(Math.cos(a + 0.35) * rim * 0.98, Math.sin(a + 0.35) * rim * 0.98); }
      g.stroke();
    }
    const sp = V.kind === 'moto' ? 0 : 5;
    for (let i = 0; i < sp; i++) {
      const a = (i / sp) * TAU - Math.PI / 2;
      const c = Math.cos(a), s = Math.sin(a), nx = -s, ny = c;
      const w0 = r * 0.1, w1 = r * 0.055;
      g.fillStyle = lighten(V.col.rim, 0.15);
      g.beginPath();
      g.moveTo(c * r * 0.12 + nx * w0, s * r * 0.12 + ny * w0);
      g.lineTo(c * rim * 0.96 + nx * w1, s * rim * 0.96 + ny * w1);
      g.lineTo(c * rim * 0.96 - nx * w1, s * rim * 0.96 - ny * w1);
      g.lineTo(c * r * 0.12 - nx * w0, s * r * 0.12 - ny * w0);
      g.closePath(); g.fill();
      g.strokeStyle = darken(V.col.rim, 0.5); g.lineWidth = 0.7; g.stroke();
    }
    // göbek + bijon somunları
    g.fillStyle = darken(V.col.rim, 0.25); g.beginPath(); g.arc(0, 0, r * 0.2, 0, TAU); g.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.3;
      g.fillStyle = '#e5e7eb'; g.beginPath(); g.arc(Math.cos(a) * r * 0.13, Math.sin(a) * r * 0.13, Math.max(0.8, r * 0.04), 0, TAU); g.fill();
      g.strokeStyle = '#475569'; g.lineWidth = 0.5; g.stroke();
    }
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(0, 0, r * 0.055, 0, TAU); g.fill();
    // jant parlaması
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(1, r * 0.05);
    g.beginPath(); g.arc(0, 0, rim * 0.86, Math.PI * 1.1, Math.PI * 1.45); g.stroke();
  });
  cv._r = r; cv._R = R;
  return cv;
}

/** Metal yarış pedalı (CSS px boyutunda, tuval ölçeğinde). kind: 'brake' | 'gas'. */
export function buildPedal(kind, w, h, k) {
  return mk(w, h, k, (g) => {
    const r = Math.min(16, w * 0.18);
    // fırçalanmış metal yüz
    const q = g.createLinearGradient(0, 0, w, h);
    q.addColorStop(0, '#e5e7eb'); q.addColorStop(0.3, '#9ca3af'); q.addColorStop(0.55, '#d1d5db'); q.addColorStop(0.8, '#6b7280'); q.addColorStop(1, '#a1a1aa');
    rr(g, 0, 0, w, h, r); g.fillStyle = q; g.fill();
    g.save(); rr(g, 0, 0, w, h, r); g.clip();
    for (let i = 0; i < h; i += 1.5) {
      const a = 0.04 + ((i * 7919) % 13) / 13 * 0.09;
      g.fillStyle = i % 3 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(15,23,42,${(a * 0.8).toFixed(3)})`;
      g.fillRect(0, i, w, 0.7);
    }
    // kaymaz kauçuk kanallar
    const n = 4, cx = w * 0.14, cw = w * 0.72, top = h * 0.12, span = h * 0.58, chH = Math.max(5, h * 0.07);
    for (let i = 0; i < n; i++) {
      const y = top + (i / (n - 1)) * (span - chH);
      g.fillStyle = '#0b0f17'; rr(g, cx, y, cw, chH, chH / 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.28)'; rr(g, cx + 2, y + chH - 1.4, cw - 4, 1.2, 0.6); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.5)'; rr(g, cx + 2, y + 0.6, cw - 4, 1.2, 0.6); g.fill();
    }
    g.restore();
    // eğimli kenar (bevel)
    rr(g, 0.75, 0.75, w - 1.5, h - 1.5, r); g.strokeStyle = 'rgba(15,23,42,0.85)'; g.lineWidth = 1.5; g.stroke();
    rr(g, 2.5, 2.5, w - 5, h - 5, r - 2); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1; g.stroke();
    // montaj cıvataları
    for (const [bx, by] of [[w * 0.18, h * 0.06], [w * 0.82, h * 0.06], [w * 0.18, h * 0.9], [w * 0.82, h * 0.9]]) {
      g.fillStyle = '#4b5563'; g.beginPath(); g.arc(bx, by, 2.6, 0, TAU); g.fill();
      g.strokeStyle = '#e5e7eb'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(bx - 1.5, by); g.lineTo(bx + 1.5, by); g.stroke();
    }
    // kazınmış etiket
    const en = getLang() === 'en'; // v2.8.1 (sprite kurulumunda bir kez)
    const label = kind === 'brake' ? (en ? 'BRAKE' : 'FREN') : (en ? 'GAS' : 'GAZ');
    g.font = '900 14px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(label, w / 2 + 0.8, h * 0.82 + 0.8);
    g.fillStyle = '#111827'; g.fillText(label, w / 2, h * 0.82);
  });
}

/** Gösterge kadranı (CSS px). kind 'rpm' | 'kmh'. Yay açısı 0.75π → 2.25π (alt açık). */
export const GA0 = Math.PI * 0.75;
export const GA1 = Math.PI * 2.25;
export function buildGaugeFace(kind, R, k) {
  const S = R * 2 + 8;
  return mk(S, S, k, (g) => {
    const c = S / 2;
    g.translate(c, c);
    g.fillStyle = 'rgba(8,12,28,0.82)'; g.beginPath(); g.arc(0, 0, R + 3, 0, TAU); g.fill();
    const q = g.createLinearGradient(0, -R, 0, R);
    q.addColorStop(0, '#94a3b8'); q.addColorStop(0.5, '#334155'); q.addColorStop(1, '#cbd5e1');
    g.strokeStyle = q; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R + 2, 0, TAU); g.stroke();
    const red = kind === 'rpm' ? 0.8 : 0.85;
    g.lineWidth = 3.5;
    g.strokeStyle = '#1e293b'; g.beginPath(); g.arc(0, 0, R - 4, GA0, GA1); g.stroke();
    g.strokeStyle = kind === 'rpm' ? '#ef4444' : '#f59e0b'; g.beginPath(); g.arc(0, 0, R - 4, GA0 + (GA1 - GA0) * red, GA1); g.stroke();
    const ticks = kind === 'rpm' ? 8 : 12;
    for (let i = 0; i <= ticks; i++) {
      const a = GA0 + (GA1 - GA0) * (i / ticks), major = kind === 'rpm' || i % 2 === 0;
      const r0 = R - (major ? 9 : 7), r1 = R - 2;
      g.strokeStyle = i / ticks >= red ? '#fca5a5' : '#e2e8f0'; g.lineWidth = major ? 1.4 : 0.8;
      g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke();
      if (major && R >= 24 && (kind === 'rpm' || i % 4 === 0)) {
        const lr = R - 14, v = kind === 'rpm' ? i : i * 10;
        g.fillStyle = '#cbd5e1'; g.font = '800 6.5px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(v), Math.cos(a) * lr, Math.sin(a) * lr);
      }
    }
    g.fillStyle = '#64748b'; g.font = '800 6px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(kind === 'rpm' ? 'x1000' : 'km/h', 0, -R * 0.38);
  });
}

/** Etap temalı yol karoları (dünya birimi): üst şerit, toprak (gömülü taşlar), derin kaya katmanı. */
export function buildRoad(STAGE, hash) {
  const d = STAGE.dirt, key = STAGE.key;
  const top = mk(96, 18, 2, (g, w, h) => {
    if (key === 'valley') {
      g.fillStyle = '#3f8f2c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { g.fillStyle = i % 3 ? '#4ade80' : '#15803d'; g.fillRect(hash(i * 1.7) * w, hash(i * 2.3) * h, 1.5, 2 + hash(i) * 3); }
      for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#fde047' : '#f472b6'; g.beginPath(); g.arc(hash(i * 9.1) * w, 3 + hash(i * 4.4) * 8, 1.3, 0, TAU); g.fill(); }
    } else if (key === 'canyon') {
      g.fillStyle = '#e0a86a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(146,84,40,0.45)'; g.lineWidth = 1;
      for (let row = 0; row < 3; row++) { g.beginPath(); for (let x = 0; x <= w; x += 4) { const y = 4 + row * 5 + Math.sin((x / w) * TAU * 2 + row) * 1.6; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
      for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(255,237,213,0.6)'; g.fillRect(hash(i * 3.1) * w, hash(i * 1.9) * h, 1, 1); }
    } else if (key === 'snow') {
      g.fillStyle = '#f8fafc'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#dbeafe'; for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(hash(i * 2.7) * w, 9 + hash(i * 5.3) * 8, 5 + hash(i) * 6, 2, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#ffffff'; for (let i = 0; i < 26; i++) g.fillRect(hash(i * 7.3) * w, hash(i * 3.9) * 8, 1, 1);
    } else if (key === 'volcano') {
      g.fillStyle = '#1c1917'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#f97316'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, 9); g.lineTo(14, 6); g.lineTo(26, 11); g.lineTo(44, 7); g.lineTo(60, 12); g.lineTo(78, 8); g.lineTo(96, 9);
      g.moveTo(26, 11); g.lineTo(30, 17); g.moveTo(60, 12); g.lineTo(58, 18); g.stroke();
      g.strokeStyle = 'rgba(253,224,71,0.8)'; g.lineWidth = 0.5; g.stroke();
    } else if (key === 'swamp') { // yosunlu çamur
      g.fillStyle = '#4d7c0f'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = i % 3 ? '#365314' : '#84cc16'; g.fillRect(hash(i * 1.9) * w, hash(i * 2.7) * h, 2, 1.5 + hash(i) * 2); }
    } else if (key === 'site') { // kırık asfalt + çatlak
      g.fillStyle = '#52525b'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(24,24,27,0.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 2); g.lineTo(18, 9); g.lineTo(14, 16); g.moveTo(60, 3); g.lineTo(52, 11); g.stroke();
      g.fillStyle = '#facc15'; g.fillRect(30, 8, 18, 2);
    } else if (key === 'cave') { // döşeme taşı
      g.fillStyle = '#a8a29e'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(41,37,36,0.5)'; g.lineWidth = 1; g.beginPath(); for (let x = 0; x <= w; x += 24) { g.moveTo(x, 0); g.lineTo(x, h); } g.moveTo(0, 9); g.lineTo(w, 9); g.stroke();
    } else { // moon: asfalt + şerit
      g.fillStyle = '#2b2f3a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.4)'; g.fillRect(hash(i * 1.3) * w, hash(i * 2.1) * h, 1.2, 1.2); }
      g.fillStyle = '#facc15'; g.fillRect(8, 8, 30, 2); g.fillRect(56, 8, 30, 2);
    }
  });
  const dirt = mk(72, 72, 2, (g, w, h) => {
    g.fillStyle = d[0]; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) { g.fillStyle = d[i % 4]; g.beginPath(); g.arc(hash(i * 1.3 + 7) * w, hash(i * 2.9 + 1) * h, 0.8 + hash(i * 4.1) * 2.4, 0, TAU); g.fill(); }
    // gömülü taşlar
    for (let i = 0; i < 5; i++) {
      const x = hash(i * 7.7 + 3) * w, y = hash(i * 3.3 + 9) * h, s = 3 + hash(i * 5.5) * 4;
      g.fillStyle = key === 'snow' ? '#94a3b8' : key === 'volcano' ? '#0c0a09' : '#78716c';
      g.beginPath(); g.moveTo(x - s, y + s * 0.5); g.lineTo(x - s * 0.6, y - s * 0.6); g.lineTo(x + s * 0.5, y - s * 0.7); g.lineTo(x + s, y + s * 0.4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x - s * 0.5, y - s * 0.5, s * 0.7, 1);
    }
    if (key === 'volcano') { g.strokeStyle = 'rgba(249,115,22,0.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(6, 10); g.lineTo(20, 26); g.lineTo(14, 44); g.moveTo(40, 4); g.lineTo(52, 30); g.stroke(); }
    if (key === 'moon') { g.strokeStyle = 'rgba(15,23,42,0.5)'; g.lineWidth = 1.2; g.beginPath(); g.arc(22, 22, 7, 0, TAU); g.stroke(); g.beginPath(); g.arc(50, 50, 4, 0, TAU); g.stroke(); }
  });
  const rock = mk(80, 80, 2, (g, w, h) => {
    g.fillStyle = darken(d[0], 0.35); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = hash(i * 2.2 + 1) * w, y = hash(i * 6.1 + 2) * h, s = 5 + hash(i * 1.1) * 9;
      g.fillStyle = i % 2 ? darken(d[1], 0.25) : darken(d[2], 0.45);
      g.beginPath(); g.moveTo(x - s, y); g.lineTo(x - s * 0.3, y - s * 0.8); g.lineTo(x + s * 0.7, y - s * 0.5); g.lineTo(x + s, y + s * 0.3); g.lineTo(x, y + s * 0.6); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 0.8; g.stroke();
    }
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 30); g.lineTo(w, 34); g.moveTo(0, 62); g.lineTo(w, 58); g.stroke();
  });
  return { top, dirt, rock };
}
