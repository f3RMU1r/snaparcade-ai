/* SnapArcade AI — games/apex-terrain.js (v2.2.0)
 * Apex Climb arazisi: önceden örneklenmiş YÜKSEKLİK ALANI (8 px adım) + Catmull-Rom (C1 sürekli eğim) okuma.
 *  - Sonlu etap: Float32Array (2.700 m etapta ~11 bin örnek, ~44 KB) — gürültü bir kez hesaplanır, karede okunur.
 *  - Eğim kelepçesi: ardışık örnek farkı tan(maxDeg) x adım ile sınırlı -> 40 etabın tamamında en dik yokuş matematiksel
 *    olarak maxDeg (50° / 52°) altında (phase15 tarar). Özellikler (rampa, krater, köprü çukuru, tünel tabanı) kendi
 *    tasarım eğimleriyle (<= 42°) eklenir, ardından kelepçe tekrar uygulanır.
 *  - Yüzey kodu (Uint8Array, örnek başına): 0 normal, 1 buz, 2 çamur, 3 yumuşak kum.
 *  - Köprüler (Şantiye): çukur üstünde tahta güverte; tahtalar araç geçtikten SONRA arkadan düşer. Çukurun tabanı
 *    kurtarılabilir (çıkış duvarı <= 36°) -> yavaşlayan / geri giden araç sonsuz boşlukta kalmaz.
 *  - Tüneller (Antik Mağara): tavan = taban - açıklık; açıklık en yüksek araç + Lv.5 lastik + süspansiyon esnemesi
 *    + gelecekteki araç payı (x1.25) + sıçrama payından hesaplanır; girişte/çıkışta tavan yumuşak huni.
 *  - Sonsuz Mod: halka tampon (sabit 1.024 m pencere, büyümez); her ~500 m'de biyom, 60 m'lik yumuşak geçiş.
 */
export const HF_STEP = 8;
const S = HF_STEP;
export const SURF_NORMAL = 0;
export const SURF_ICE = 1;
export const SURF_MUD = 2;
export const SURF_SAND = 3;

const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
/** Deterministik gürültü (etap tohumu) — v1.7–v2.1 formülüyle aynı */
export function makeNoise(seed) {
  const hash = (i) => { const s = Math.sin(i * 127.1 + seed * 0.731) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
  return { hash, vnoise };
}
/** Ham tepe yüksekliği (yukarı +). d: zorluk (0..~1.15), rhythm: ardışık tümsek ritmi. */
function hillRaw(N, x, d, rhythm) {
  const { vnoise } = N;
  return (vnoise(x / 820) - 0.5) * 2 * (105 + 165 * d)
    + (vnoise(x / 260 + 50) - 0.5) * 2 * (22 + 60 * d)
    + (vnoise(x / 70 + 90) - 0.5) * 2 * (2.5 + 6 * d)
    + (rhythm || 0) * d * 14 * Math.sin(x / 130) * (0.5 + vnoise(x / 600 + 170));
}
/** Eğrilik sınırı (yumuşak kilitlenme koruması): keskin V çukurlarda aracın burnu karşı duvara gömülüp
 *  takılmasın, keskin sırtlarda gövde altı oturmasın. Çukur dibi doldurulur / sırt tıraşlanır:
 *  h[i-1] + h[i+1] - 2 h[i] <= 2 x VALLEY_C (çukur), >= -2 x CREST_C (sırt) -> çukur eğrilik yarıçapı >= ~180 px (araç boyunun ~1.7 katı) */
export const VALLEY_C = 0.18;
export const CREST_C = 0.3;
export function relaxCurvature(h, count, passes = 600) {
  for (let p = 0; p < passes; p++) {
    let changed = 0;
    const fwd = (p & 1) === 0;
    for (let q = 1; q < count - 1; q++) {
      const i = fwd ? q : count - 1 - q;
      const m = (h[i - 1] + h[i + 1]) * 0.5;
      if (m - h[i] > VALLEY_C + 1e-4) { h[i] = m - VALLEY_C; changed++; }
      else if (h[i] - m > CREST_C + 1e-4) { h[i] = m + CREST_C; changed++; }
    }
    if (!changed) return p;
  }
  return passes;
}
/** Örnek dizisindeki en büyük ardışık eğim (tan) değişimi — test/rapor. */
export function maxBend(T, x0, x1) {
  let m = 0;
  for (let x = Math.max(16, x0); x < x1; x += 8) {
    const a = Math.atan((T.y(x) - T.y(x - 16)) / 16), b = Math.atan((T.y(x + 16) - T.y(x)) / 16);
    m = Math.max(m, Math.abs(b - a));
  }
  return (m * 180) / Math.PI;
}
/* ---- Özellik profilleri (yukarı +, x: özelliğin başından px) ---- */
// Zıplama rampası: 27° çıkış, dudak, 40° iniş, sığ hendek, 30° yumuşak toparlanma -> iniş açısı yumuşak
export function rampProfile(big) {
  const H = big ? 104 : 70, up = big ? 196 : 140, lip = 24, ditch = big ? 30 : 22;
  const down = (H + ditch) / Math.tan((40 * Math.PI) / 180), flat = 48, rise = ditch / Math.tan((30 * Math.PI) / 180);
  const L = up + lip + down + flat + rise;
  const f = (x) => {
    if (x <= 0 || x >= L) return 0;
    if (x < up) return H * smooth(x / up);
    if (x < up + lip) return H;
    if (x < up + lip + down) return H - (H + ditch) * ((x - up - lip) / down);
    if (x < up + lip + down + flat) return -ditch;
    return -ditch + ditch * smooth((x - up - lip - down - flat) / rise);
  };
  return { L, H, f, lipX: up + lip };
}
/** v2.4.2 Tepe atlaması (crest hop): ~25° tırmanış, kısa sırt, ~30° iniş, düzlüğe yumuşak dönüş. Sırt eğriliği
 *  relaxCurvature (CREST_C) sınırında kalır: hızla gelen araç kısa havalanır. Havada sürekli gaz burnu kaldırır
 *  (gaz = geri dönüş) -> kör tam gazla arkaüstü inme / devrilme riski; gaz kesmek / fren dokunuşu düz indirir. */
export function hopProfile(H) {
  // içbükey tırmanış (eğim 0 -> ~26° dudakta: araç yukarı fırlar), kısa dudak, ~34° iniş, düzlük
  const lipT = Math.tan((26 * Math.PI) / 180), up = (2 * H) / lipT, lip = 20, Hl = H + lip * lipT;
  const down = Hl / Math.tan((34 * Math.PI) / 180), out = 140;
  const L = up + lip + down + out;
  const f = (x) => {
    if (x <= 0 || x >= L) return 0;
    if (x < up) { const u = x / up; return H * u * u; }
    if (x < up + lip) return H + (x - up) * lipT;
    if (x < up + lip + down) return Hl * (1 - (x - up - lip) / down);
    return 0;
  };
  return { L, H: Hl, f, lipX: up + lip };
}
// Krater: derinlik <= genişlik x 0.21 -> duvar eğimi <= ~34°
export function craterProfile(w) {
  const D = Math.min(170, w * 0.21);
  return { L: w, D, f: (x) => (x <= 0 || x >= w ? 0 : -D * Math.sin((Math.PI * x) / w) ** 2) };
}

/**
 * Sonlu etap arazisi.
 * @param {object} st etap (amp, rhythm, maxDeg, mech, k)
 * @param {number} seed
 * @param {object} o { startX, finishX, flat, clearance }
 */
export function createStageTerrain(st, seed, o) {
  const N = makeNoise(seed);
  const { startX, finishX, flat } = o;
  const FZ0 = finishX - 560, FZ1 = finishX - 240;
  const len = finishX - startX;
  const count = Math.ceil((finishX + 2600) / S) + 4;
  const h = new Float32Array(count), surf = new Uint8Array(count);
  const rawAt = (x) => {
    if (x < flat) return 0;
    const d = st.amp * (0.35 + 0.65 * Math.min(1, (x - startX) / len));
    return Math.min(1, (x - flat) / 520) * hillRaw(N, x, d, st.rhythm);
  };
  const FLAT_H = rawAt(FZ0);
  for (let i = 0; i < count; i++) {
    const x = i * S;
    if (x < FZ0) h[i] = rawAt(x);
    else if (x >= FZ1) h[i] = FLAT_H;
    else { const u = smooth((x - FZ0) / (FZ1 - FZ0)); h[i] = rawAt(x) * (1 - u) + FLAT_H * u; }
  }
  const maxD = Math.tan(((st.maxDeg || 52) * Math.PI) / 180) * S;
  const clamp = () => { for (let i = 1; i < count; i++) { const d = h[i] - h[i - 1]; if (d > maxD) h[i] = h[i - 1] + maxD; else if (d < -maxD) h[i] = h[i - 1] - maxD; } };
  clamp();
  // önce eğim, sonra özellik; FZ0 sonrası (bitiş düzlüğü) kelepçeyle kaymış olabilir -> bitiş bölgesi yeniden düz
  const idx = (x) => Math.max(0, Math.min(count - 1, Math.round(x / S)));
  const rnd = (k) => N.hash(k * 3.17 + 0.5);
  const feat = { ramps: [], craters: [], bridges: [], tunnels: [], patches: [] };
  const zoneA = startX + 40 * 32, zoneB = FZ0 - 30 * 32;           // özellik bölgesi: başlangıçtan 40 m sonra, bitişten 30 m önce
  const lineFlatten = (x0, x1, edge, level = false) => {        // [x0,x1] düz çizgi + kenarlarda yumuşak geçiş
    const i0 = idx(x0), i1 = idx(x1), h0 = h[i0], h1 = level ? h0 : h[i1];
    const e = Math.round(edge / S);
    for (let i = i0 - e; i <= i1 + e; i++) {
      if (i < 0 || i >= count) continue;
      const lin = h0 + (h1 - h0) * Math.max(0, Math.min(1, (i - i0) / Math.max(1, i1 - i0)));
      const w = i < i0 ? smooth((i - (i0 - e)) / e) : i > i1 ? smooth(((i1 + e) - i) / e) : 1;
      h[i] = h[i] * (1 - w) + lin * w;
    }
  };
  const addProfile = (x0, prof, sign = 1) => {
    const i0 = idx(x0), i1 = idx(x0 + prof.L);
    // taban: profil boyunca düz çizgi (rampa/krater eğimli zeminde de tasarım açısını korur)
    lineFlatten(x0, x0 + prof.L, 80);
    for (let i = i0; i <= i1; i++) h[i] += sign * prof.f(i * S - x0);
  };
  // özellik yalnız görece düz zemine (ortalama eğim <= ~14°): rampa/krater/köprü tasarım açısı korunur
  const baseOk = (x0, x1) => Math.abs(h[idx(x1)] - h[idx(x0)]) / Math.max(1, x1 - x0) <= 0.25;
  const free = (x0, x1) => ![...feat.ramps, ...feat.craters, ...feat.bridges, ...feat.tunnels, ...(feat.hops || [])].some((f) => x1 + 200 > f.x0 && x0 - 200 < f.x1);
  // biyom mekaniği: adet etapla (k) artar
  const k = st.k || 1;
  const place = (n, minL, maxL, fn, key) => {
    let made = 0;
    for (let tries = 0; tries < n * 12 && made < n; tries++) {
      const L = minL + rnd(tries * 7.1 + key) * (maxL - minL);
      const x0 = zoneA + rnd(tries * 13.7 + key * 3) * Math.max(1, zoneB - zoneA - L);
      if (x0 < zoneA || x0 + L > zoneB || !free(x0, x0 + L)) continue;
      if (fn(x0, L)) made++;
    }
  };
  if (st.mech === 'collapse') {
    // çöken köprüler: çukurun güvertesi kenar yüksekliğinde; tahtalar araç geçince arkadan düşer
    place(1 + Math.floor(k / 2), 360, 430, (x0, L) => {
      if (!baseOk(x0 - 40, x0 + L + 40)) return false;
      lineFlatten(x0 - 40, x0 + L + 40, 120, true);
      const i0 = idx(x0), i1 = idx(x0 + L), rim = h[i0];
      const D = 120, dn = D / Math.tan((40 * Math.PI) / 180), up = D / Math.tan((36 * Math.PI) / 180);
      for (let i = i0; i <= i1; i++) {
        const x = i * S - x0;
        const dip = x < dn ? D * (x / dn) : x > L - up ? D * ((L - x) / up) : D;
        h[i] = rim - Math.max(0, Math.min(D, dip));
      }
      const PW = 24, n = Math.max(4, Math.round(L / PW));
      feat.bridges.push({ x0, x1: x0 + L, deckY: -rim, pw: L / n, n, state: new Uint8Array(n), fall: new Float32Array(n), vy: new Float32Array(n), done: 0 });
      return true;
    }, 11);
    place(1 + Math.floor((k + 1) / 2), 380, 420, (x0) => { const p = rampProfile(false); if (!baseOk(x0, x0 + p.L)) return false; addProfile(x0, p); feat.ramps.push({ x0, x1: x0 + p.L, lipX: x0 + p.lipX, H: p.H }); return true; }, 12);
  } else if (st.mech === 'lowgrav') {
    place(1 + Math.floor(k / 2), 380, 560, (x0, L) => { const p = craterProfile(L); if (!baseOk(x0, x0 + L)) return false; addProfile(x0, p); feat.craters.push({ x0, x1: x0 + L, D: p.D }); return true; }, 21);
    place(1 + Math.floor((k + 1) / 2), 560, 600, (x0) => { const p = rampProfile(true); if (!baseOk(x0, x0 + p.L)) return false; addProfile(x0, p); feat.ramps.push({ x0, x1: x0 + p.L, lipX: x0 + p.lipX, H: p.H, big: true }); return true; }, 22);
  } else if (st.mech === 'cave') {
    place(1 + Math.floor(k / 2), 640, 1080, (x0, L) => {
      // tünel tabanı: girişten çıkışa yumuşak çizgi (eğim <= ~18°) + çok hafif dalga; çıkıştan sonra 300 px geçiş
      const i0 = idx(x0), i1 = idx(x0 + L), h0 = h[i0];
      const h1 = h0 + Math.max(-L * 0.22, Math.min(L * 0.22, h[i1] - h0)); // smoothstep tepe eğimi 1.5 x 0.22 -> <= ~18°
      const e = Math.round(160 / S);
      for (let i = i0 - e; i <= i1; i++) {
        if (i < 0) continue;
        const t = Math.max(0, (i - i0) / Math.max(1, i1 - i0));
        const tgt = h0 + (h1 - h0) * smooth(t) + (i >= i0 ? 6 * Math.sin(t * Math.PI * 3) : 0);
        const w = i < i0 ? smooth((i - (i0 - e)) / e) : 1;
        h[i] = h[i] * (1 - w) + tgt * w;
      }
      const tail = Math.round(320 / S);
      for (let i = i1 + 1; i <= i1 + tail && i < count; i++) { const w = smooth((i - i1) / tail); h[i] = h1 * (1 - w) + h[i] * w; }
      feat.tunnels.push({ x0, x1: x0 + L });
      return true;
    }, 31);
  }
  // v2.4.2 tepe atlamaları: vadi, kanyon, bataklık, bazalt (etapla 2 -> 4)
  feat.hops = [];
  if (['bridges', 'sand', 'mud', 'basalt'].includes(st.mech)) { // kar (buz yamaları) hariç: buz tutuşu dengesi aynı kalır
    const n = 2 + Math.min(2, Math.floor((k - 1) / 2)), Hh = 40 + 5 * Math.min(4, k - 1) + (st.amp || 0.6) * 8;
    place(n, 470, 520, (x0) => {
      const pr = hopProfile(Hh);
      if (!baseOk(x0 - 60, x0 + pr.L + 60) || feat.hops.some((q) => x0 < q.x1 + 900 && x0 + pr.L > q.x0 - 900)) return false;
      addProfile(x0, pr);
      feat.hops.push({ x0, x1: x0 + pr.L, lipX: x0 + pr.lipX, H: pr.H });
      return true;
    }, 61);
  }
  clamp();
  relaxCurvature(h, count);
  clamp();
  // bitiş düzlüğü (kelepçe sonrası): FZ1'den sonrası son değer
  const iz = idx(FZ1);
  for (let i = iz + 1; i < count; i++) h[i] = h[iz];
  // yüzey yamaları (son yükseklikle eğim kontrolü)
  const slopeMax = (x0, x1) => { let m = 0; for (let i = idx(x0); i < idx(x1); i++) m = Math.max(m, Math.abs(h[i + 1] - h[i]) / S); return m; };
  const mark = (x0, x1, code) => { for (let i = idx(x0); i <= idx(x1); i++) surf[i] = code; feat.patches.push({ x0, x1, code }); };
  if (st.mech === 'ice') {
    // buz: yalnız <= 12° kesimlerde (buzda yokuş tırmanışı kilitlenmesin)
    place(2 + k, 130, 290, (x0, L) => { if (slopeMax(x0 - 40, x0 + L + 40) > Math.tan((12 * Math.PI) / 180)) return false; mark(x0, x0 + L, SURF_ICE); feat.ramps.push({ x0: x0 - 150, x1: x0 + L + 150, patch: true }); return true; }, 41);
  } else if (st.mech === 'mud') {
    // çamur havuzu: yerel çukurların dibinde (havuz), viskoz direnç (hızla orantılı: araç 0'da kilitlenmez)
    let made = 0;
    for (let i = idx(zoneA) + 40; i < idx(zoneB) - 40 && made < 2 + k; i++) {
      if (h[i] < h[i - 25] - 12 && h[i] < h[i + 25] - 12 && h[i] <= h[i - 1] && h[i] <= h[i + 1]) {
        const L = 230 + rnd(i) * 160, x0 = i * S - L / 2;
        if (free(x0, x0 + L) && !feat.patches.some((p) => x0 < p.x1 + 400 && x0 + L > p.x0 - 400)) { mark(x0, x0 + L, SURF_MUD); made++; i += 60; }
      }
    }
  } else if (st.mech === 'sand') {
    place(2 + k, 260, 520, (x0, L) => { if (slopeMax(x0, x0 + L) > Math.tan((25 * Math.PI) / 180)) return false; mark(x0, x0 + L, SURF_SAND); feat.ramps.push({ x0: x0 - 150, x1: x0 + L + 150, patch: true }); return true; }, 51);
  }
  feat.ramps = feat.ramps.filter((r) => !r.patch);
  for (const k of ['ramps', 'craters', 'bridges', 'tunnels', 'patches', 'hops']) feat[k].sort((p, q) => p.x0 - q.x0); // konuma göre sıralı
  const clear = o.clearance || 256;
  const T = {
    h, surf, count, ...feat, clearance: clear, bytes: h.byteLength + surf.byteLength,
    y(x) {
      const f = x / S; let i = Math.floor(f);
      if (i < 1) return -h[Math.max(0, Math.min(count - 1, Math.round(f)))];
      if (i >= count - 2) return -h[count - 1];
      return -catmull(h[i - 1], h[i], h[i + 1], h[i + 2], f - i);
    },
    surfAt(x) { const i = Math.round(x / S); return i < 0 || i >= count ? 0 : surf[i]; },
    /** Tünel tavanı (y, aşağı +) — tünel yoksa -Infinity. Giriş/çıkışta yumuşak huni. */
    ceilAt(x) {
      const tn = feat.tunnels;
      for (let j = 0; j < tn.length; j++) {
        const t = tn[j];
        if (x < t.x0 - 2 || x > t.x1 + 2) continue;
        const e = Math.min(x - t.x0, t.x1 - x), flare = 1 - smooth(Math.max(0, e) / 170);
        return T.y(x) - (clear + 280 * flare);
      }
      return -Infinity;
    },
    tunnelAt(x) { const tn = feat.tunnels; for (let j = 0; j < tn.length; j++) if (x >= tn[j].x0 && x <= tn[j].x1) return tn[j]; return null; },
    maxSlopeDeg(x0, x1, step = 4) {
      let m = 0;
      for (let x = Math.max(0, x0); x < x1; x += step) { const k = (T.y(x + 16) - T.y(x - 16)) / 32; m = Math.max(m, -Math.atan(k)); }
      return (m * 180) / Math.PI;
    }
  };
  return T;
}

/**
 * Sonsuz Mod arazisi: halka tampon (RN örnek = RN x 8 px pencere). ensure(x) önü üretir; pencerenin gerisindeki
 * örnekler üzerine yazılır (bellek sabit). Biyom: her ENDLESS_M (m) bir sonraki; parametreler 60 m'de yumuşak geçer.
 * biomeParams(b) -> { amp, rhythm, mech } ; zorluk mesafeyle artar.
 */
export function createEndlessTerrain(seed, o) {
  const N = makeNoise(seed);
  const RN = o.ring || 4096;                       // 4096 x 8 px = 1.024 m pencere
  const h = new Float32Array(RN), surf = new Uint8Array(RN), bio = new Uint8Array(RN);
  const { startX, flat, pxm, biomeM, biomeParams, biomeCount } = o;
  const maxD = Math.tan((50 * Math.PI) / 180) * S;
  let hi = 0;                                      // üretilen örnek sayısı (global indeks sınırı, hariç)
  const BLEND = 60 * pxm;
  const biomeAtX = (x) => Math.floor(Math.max(0, (x - startX) / pxm) / biomeM) % biomeCount;
  const paramAt = (x) => {
    const m = Math.max(0, (x - startX) / pxm);
    const seg = Math.floor(m / biomeM), into = (m - seg * biomeM) * pxm;
    const P = biomeParams(seg % biomeCount, seg);
    if (seg > 0 && into < BLEND) { const Q = biomeParams((seg - 1) % biomeCount, seg - 1), w = smooth(into / BLEND); return { amp: Q.amp + (P.amp - Q.amp) * w, rhythm: Q.rhythm + (P.rhythm - Q.rhythm) * w, mech: P.mech, seg }; }
    return { amp: P.amp, rhythm: P.rhythm, mech: P.mech, seg };
  };
  // özellikler: 64 m'lik bloklarda deterministik zar (rampa / krater / yüzey yaması), göreli profil olarak eklenir
  const feats = [];                               // sınırlı: pencere gerisindekiler budanır
  const BLK = 64 * pxm;
  let nextBlk = startX + 80 * pxm;
  const rnd = (k) => N.hash(k * 2.71 + 9.3);
  function planBlock(x0) {
    const P = paramAt(x0 + BLK / 2), r = rnd(x0 * 0.013);
    if (P.mech === 'collapse' || P.mech === 'lowgrav') {
      if (r < 0.55) { const p = rampProfile(P.mech === 'lowgrav'); feats.push({ kind: 'ramp', x0: x0 + 200, x1: x0 + 200 + p.L, f: p.f, lipX: x0 + 200 + p.lipX, H: p.H }); }
      else if (P.mech === 'lowgrav' && r < 0.85) { const p = craterProfile(420 + rnd(x0) * 120); feats.push({ kind: 'crater', x0: x0 + 300, x1: x0 + 300 + p.L, f: p.f }); }
    } else if (P.mech === 'ice' || P.mech === 'mud' || P.mech === 'sand') {
      if (r < 0.7) feats.push({ kind: 'patch', x0: x0 + 300, x1: x0 + 300 + 160 + rnd(x0 + 1) * 200, code: P.mech === 'ice' ? SURF_ICE : P.mech === 'mud' ? SURF_MUD : SURF_SAND });
    }
  }
  const offAt = (x) => { let v = 0; for (let j = 0; j < feats.length; j++) { const f = feats[j]; if (f.f && x > f.x0 && x < f.x1) v += f.f(x - f.x0); } return v; };
  const surfOf = (x) => { for (let j = 0; j < feats.length; j++) { const f = feats[j]; if (f.kind === 'patch' && x >= f.x0 && x <= f.x1) return f.code; } return 0; };
  function gen(i) {
    const x = i * S;
    while (nextBlk < x + BLK) { planBlock(nextBlk); nextBlk += BLK; }
    let v = 0;
    if (x >= flat) {
      const P = paramAt(x), m = (x - startX) / pxm;
      const d = Math.min(1.15, P.amp * (0.55 + Math.min(0.6, m / 9000)));
      v = Math.min(1, (x - flat) / 520) * hillRaw(N, x, d, P.rhythm) + offAt(x);
    }
    const prev = i > 0 ? h[(i - 1) % RN] : v;
    if (i > 0) {
      // ileri yönlü eğim değişim sınırı (sonlu etaptaki eğrilik gevşetmesinin halka tampon karşılığı)
      const pd = i > 1 ? prev - h[(i - 2) % RN] : 0;
      let dd = v - prev;
      dd = Math.max(pd - 2 * VALLEY_C, Math.min(pd + 2 * CREST_C, dd));
      dd = Math.max(-maxD, Math.min(maxD, dd));
      v = prev + dd;
    }
    // buz/çamur/kum yaması: sıkı eğimde buz yok (<= 12°)
    let sc = surfOf(x);
    if (sc === SURF_ICE && Math.abs(v - prev) > Math.tan((12 * Math.PI) / 180) * S) sc = 0;
    h[i % RN] = v; surf[i % RN] = sc; bio[i % RN] = biomeAtX(x);
  }
  const lo = () => Math.max(0, hi - RN + 4);
  const T = {
    ring: RN, h, surf, ramps: feats, bridges: [], tunnels: [], craters: [], patches: [], clearance: Infinity,
    bytes: h.byteLength + surf.byteLength + bio.byteLength,
    get lo() { return lo(); }, get hi() { return hi; },
    ensure(x) {
      const need = Math.ceil(x / S) + 3;
      while (hi < need) { gen(hi); hi++; }
      // pencere gerisindeki özellikleri buda (dizi büyümez)
      const lx = lo() * S;
      for (let j = feats.length - 1; j >= 0; j--) if (feats[j].x1 < lx) feats.splice(j, 1);
    },
    y(x) {
      const L = lo(), H = hi - 3;
      let f = x / S, i = Math.floor(f);
      if (i < L + 1) { i = L + 1; f = i; }
      if (i > H) { i = H; f = i; }
      return -catmull(h[(i - 1) % RN], h[i % RN], h[(i + 1) % RN], h[(i + 2) % RN], f - i);
    },
    surfAt(x) { const i = Math.round(x / S); return i < lo() || i >= hi ? 0 : surf[i % RN]; },
    biomeAt(x) { const i = Math.round(x / S); return i < lo() || i >= hi ? biomeAtX(x) : bio[i % RN]; },
    paramAt,
    ceilAt() { return -Infinity; },
    tunnelAt() { return null; },
    featCount() { return feats.length; }
  };
  T.ensure(startX + 2400);
  return T;
}
