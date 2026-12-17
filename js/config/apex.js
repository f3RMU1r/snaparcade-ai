/* SnapArcade AI — config/apex.js
 * Apex Climb (Hill Climb tarzı arazi yarışı): araçlar, garaj yükseltmeleri ve garaj mantığı.
 * Birimler: dünya pikseli (y aşağı), 32 px = 1 m. Kütleler göreli (gövde ~1).
 * Araç verisi saf veridir; fizik js/games/apex.js'te, arayüz js/ui/garage.js'te.
 */
import { state } from '../core/state.js';
import { APEX_DIFF } from './difficulty.js';

export const PX_PER_M = 32;
export const APEX_UPG_MAX = 5;
export const APEX_UPG_BASE = [120, 280, 560, 950, 1500]; // Lv.n -> Lv.n+1 (araç çarpanıyla)

export const APEX_UPGRADES = [
  { id: 'engine', icon: '⚙️', name: 'Motor', per: '+%12 tork, +%6 azami hız' },
  { id: 'susp', icon: '🌀', name: 'Süspansiyon', per: '+%10 yay/amortisör, +%6 havada kontrol' },
  { id: 'tires', icon: '🛞', name: 'Lastikler', per: '+%9 tutunma' },
  { id: 'fuel', icon: '⛽', name: 'Yakıt Deposu', per: '+%18 depo' },
  // v1.7.0: tekerlek yarıçapı tek kaynaktan büyür (fizik + çizim). Lv.5 = %35 daha büyük lastik.
  { id: 'tireSize', icon: '⭕', name: 'Lastik Ebatı', per: '+%7 lastik çapı: yerden yükseklik, tümsek geçişi, tutuş' }
];
export const UPG_IDS = APEX_UPGRADES.map((u) => u.id);
export const TIRE_SIZE_STEP = 0.07;

/* v1.7.0 Etaplar: uzunluk (m), arazi genliği, zemin tutuşu ve yerçekimi çarpanı, tema renkleri, dekor ve hava.
   v1.9.0 zorluk (config/difficulty.js APEX_DIFF): yokuş genliği, ardışık çukur/tümsek ritmi (rhythm), kayganlık, yakıt
   tüketimi (burn) ve bitirme altını etaptan etaba belirgin artar. */
export const APEX_STAGES = [
  { id: 1, key: 'valley', name: 'Yeşil Vadi', icon: '🌳', len: 650, amp: APEX_DIFF[1].amp, rhythm: APEX_DIFF[1].rhythm, burn: APEX_DIFF[1].burn, mu: APEX_DIFF[1].mu, grav: 1, gold: APEX_DIFF[1].gold,
    sky: ['#0ea5e9', '#7dd3fc', '#fde68a'], far: ['#64748b', '#475569'], caps: '#f1f5f9', mid: 'trees', midCol: ['#14532d', '#166534', '#15803d'],
    dirt: ['#7c4a21', '#5b3412', '#8b5a2b', '#a16207'], top: ['#16a34a', '#4ade80'], deco: 'tree', weather: null },
  { id: 2, key: 'canyon', name: 'Çöl Kanyonu', icon: '🌵', len: 850, amp: APEX_DIFF[2].amp, rhythm: APEX_DIFF[2].rhythm, burn: APEX_DIFF[2].burn, mu: APEX_DIFF[2].mu, grav: 1, gold: APEX_DIFF[2].gold,
    sky: ['#f59e0b', '#fcd34d', '#fef3c7'], far: ['#c2410c', '#9a3412'], caps: null, mid: 'mesa', midCol: ['#b45309', '#d97706', '#92400e'],
    dirt: ['#c08446', '#a86b34', '#d6a266', '#8f5a2a'], top: ['#e9b872', '#fcd9a5'], deco: 'cactus', weather: null },
  { id: 3, key: 'snow', name: 'Karlı Dağ', icon: '🏔️', len: 1050, amp: APEX_DIFF[3].amp, rhythm: APEX_DIFF[3].rhythm, burn: APEX_DIFF[3].burn, mu: APEX_DIFF[3].mu, grav: 1, gold: APEX_DIFF[3].gold,
    sky: ['#64748b', '#cbd5e1', '#f1f5f9'], far: ['#94a3b8', '#64748b'], caps: '#ffffff', mid: 'pines', midCol: ['#1e3a2f', '#14532d', '#e2e8f0'],
    dirt: ['#64748b', '#475569', '#94a3b8', '#7dd3fc'], top: ['#e2e8f0', '#ffffff'], deco: 'pine', weather: 'snow' },
  { id: 4, key: 'volcano', name: 'Volkanik Geçit', icon: '🌋', len: 1250, amp: APEX_DIFF[4].amp, rhythm: APEX_DIFF[4].rhythm, burn: APEX_DIFF[4].burn, mu: APEX_DIFF[4].mu, grav: 1, gold: APEX_DIFF[4].gold,
    sky: ['#1c0a0a', '#7f1d1d', '#f97316'], far: ['#292524', '#1c1917'], caps: '#f97316', mid: 'spires', midCol: ['#0c0a09', '#292524', '#ea580c'],
    dirt: ['#292524', '#1c1917', '#44403c', '#7f1d1d'], top: ['#b91c1c', '#fb923c'], deco: 'rock', weather: 'embers' },
  { id: 5, key: 'moon', name: 'Gece Otoyolu / Ay', icon: '🌙', len: 1500, amp: APEX_DIFF[5].amp, rhythm: APEX_DIFF[5].rhythm, burn: APEX_DIFF[5].burn, mu: APEX_DIFF[5].mu, grav: 0.72, gold: APEX_DIFF[5].gold,
    sky: ['#020617', '#1e1b4b', '#312e81'], far: ['#334155', '#1e293b'], caps: null, mid: 'city', midCol: ['#0f172a', '#1e1b4b', '#f0abfc'],
    dirt: ['#4b5563', '#374151', '#6b7280', '#1f2937'], top: ['#6366f1', '#a5b4fc'], deco: 'lamp', weather: 'stars' }
];
export const STAGE_COUNT = APEX_STAGES.length;
export const getStage = (id) => APEX_STAGES.find((s) => s.id === Number(id)) || APEX_STAGES[0];
/** ★2 hedef süresi (sn): ortalama ~14 m/sn */
export const stagePar = (st) => Math.round(st.len / 14);
export const STAR_FUEL = 0.4; // ★2: bitişte depo >= %40 (veya hedef süre)

/* Araçlar. Alanlar:
   wb: dingil mesafesi (px) • cw/ch: gövde ölçüsü • r: tekerlek yarıçapı • M/m: gövde/tekerlek kütlesi
   k/c: yay/amortisör (birim kütle başına) • rest: yay boşta boyu • up/down: sıkışma/uzama payı
   torque: motor torku • top: azami hız (px/s) • mu: tutunma • fuel: depo (sn gaz) • air: havada açısal ivme
   grav: yerçekimi çarpanı • head: sürücü kafa noktası (gövde yerel) • exhaust: egzoz noktası */
export const VEHICLES = [
  {
    id: 'buggy', name: 'Arazi Buggy', emoji: '🏎️', cost: 0, costMul: 1,
    desc: 'Hafif, dengeli, affedici. İlk tırmanış için ideal.',
    wb: 74, cw: 86, ch: 20, r: 17, M: 1, m: 0.16, k: 34, c: 4.4, rest: 24, up: 11, down: 9,
    torque: 9800, top: 760, mu: 1.18, fuel: 40, air: 6.5, grav: 1,
    head: { x: -4, y: -36 }, exhaust: { x: -46, y: -2 }, roof: 30,
    col: { body: '#f97316', dark: '#9a3412', trim: '#fde68a', cage: '#1f2937', rim: '#e5e7eb', helmet: '#ef4444' }
  },
  {
    id: 'monster', name: 'Monster Truck', emoji: '🛻', cost: 1500, costMul: 1.4,
    desc: 'Dev tekerlek, uzun süspansiyon: kayaları ezer geçer.',
    wb: 90, cw: 104, ch: 28, r: 26, M: 1.5, m: 0.3, k: 44, c: 7.2, rest: 32, up: 15, down: 12,
    torque: 19500, top: 650, mu: 1.32, fuel: 52, air: 4.6, grav: 1,
    head: { x: 2, y: -44 }, exhaust: { x: -52, y: -10 }, roof: 22,
    col: { body: '#22c55e', dark: '#14532d', trim: '#bbf7d0', cage: '#111827', rim: '#facc15', helmet: '#3b82f6' }
  },
  {
    id: 'rally', name: 'Ralli Arabası', emoji: '🚗', cost: 3000, costMul: 1.7,
    desc: 'Alçak gövde, yüksek hız. Düzlükte rakipsiz.',
    wb: 82, cw: 100, ch: 18, r: 16, M: 1.1, m: 0.15, k: 42, c: 5.2, rest: 18, up: 8, down: 8,
    torque: 12800, top: 1000, mu: 1.06, fuel: 46, air: 6, grav: 1,
    head: { x: 0, y: -30 }, exhaust: { x: -52, y: 4 }, roof: 22,
    col: { body: '#3b82f6', dark: '#1e3a8a', trim: '#f8fafc', cage: '#0f172a', rim: '#cbd5e1', helmet: '#f59e0b' }
  },
  {
    id: 'space', name: 'Uzay Aracı', emoji: '🛸', cost: 6000, costMul: 2.2,
    desc: 'Düşük yerçekimi tahriği + havada itici. Taklaların ustası.',
    wb: 78, cw: 92, ch: 22, r: 18, M: 1.0, m: 0.16, k: 36, c: 4.8, rest: 24, up: 11, down: 10,
    torque: 11200, top: 900, mu: 1.2, fuel: 60, air: 9.5, grav: 0.8, thrust: 260,
    head: { x: 0, y: -38 }, exhaust: { x: -48, y: 0 }, roof: 18,
    col: { body: '#a855f7', dark: '#4c1d95', trim: '#67e8f9', cage: '#1e1b4b', rim: '#a5f3fc', helmet: '#e5e7eb' }
  }
];
export const VEHICLE_IDS = VEHICLES.map((v) => v.id);

/* v1.6.0 Araç boyaları (tüm araçlara uygulanır). reward: yalnızca ödül (Günlük Kapsül / tur sonu bonusu) ile açılır. */
export const APEX_PAINTS = [
  { id: 'stock', name: 'Fabrika Boyası', icon: '🎨', cost: 0 },
  { id: 'camo', name: 'Çöl Kamuflajı', icon: '🪖', cost: 900, col: { body: '#a3a36b', dark: '#57532e', trim: '#d6d3a8', cage: '#2b2a1a', rim: '#78716c', helmet: '#65a30d' }, pattern: 'camo' },
  { id: 'neon', name: 'Neon Gece', icon: '🌃', cost: 1600, col: { body: '#0f172a', dark: '#020617', trim: '#22d3ee', cage: '#f0abfc', rim: '#22d3ee', helmet: '#e879f9' }, pattern: 'stripe' },
  { id: 'gold', name: 'Altın Kaplama', icon: '👑', cost: null, reward: true, col: { body: '#facc15', dark: '#a16207', trim: '#fff7cc', cage: '#713f12', rim: '#fde68a', helmet: '#fbbf24' }, pattern: 'shine' }
];
export const PAINT_IDS = APEX_PAINTS.map((p) => p.id);
export const getPaint = (id) => APEX_PAINTS.find((p) => p.id === id) || APEX_PAINTS[0];
export const getVehicle = (id) => VEHICLES.find((v) => v.id === id) || VEHICLES[0];

/* ---------------- Kayıt alanı (state.apex) ---------------- */
export function apexState() {
  if (!state.apex || typeof state.apex !== 'object') state.apex = defaultApexState();
  return state.apex;
}
export function defaultApexState() {
  return {
    vehicle: 'buggy', owned: ['buggy'],
    upg: Object.fromEntries(VEHICLE_IDS.map((id) => [id, Object.fromEntries(UPG_IDS.map((u) => [u, 0]))])),
    bestDist: 0, bestByVehicle: {}, totalDist: 0, runs: 0, flips: 0,
    paint: 'stock', paints: ['stock'], // v1.6.0 araç boyaları
    // v1.7.0 etaplar: seçili, açık en yüksek, yıldız bitmaskesi (1: bitir, 2: yakıt/süre, 4: takla), en iyi mesafe, bitirme sayısı
    stage: 1, stageMax: 1, stageStars: {}, stageBest: {}, stageClears: {}
  };
}
/** Eski/bozuk kaydı güvenli varsayılana tamamlar (state.js sanitizeState çağırır). */
export function sanitizeApex(raw) {
  const d = defaultApexState();
  const a = raw && typeof raw === 'object' ? raw : {};
  const num = (v, def, max) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : def; };
  const owned = Array.isArray(a.owned) ? a.owned.filter((id) => VEHICLE_IDS.includes(id)) : [];
  d.owned = [...new Set(['buggy', ...owned])];
  d.vehicle = d.owned.includes(a.vehicle) ? a.vehicle : 'buggy';
  for (const id of VEHICLE_IDS) {
    const u = a.upg && typeof a.upg[id] === 'object' ? a.upg[id] : {};
    for (const k of UPG_IDS) d.upg[id][k] = Math.floor(num(u[k], 0, APEX_UPG_MAX)); // v1.7.0: tireSize eski kayıtta 0
  }
  d.bestDist = Math.floor(num(a.bestDist, 0, 1e7));
  if (a.bestByVehicle && typeof a.bestByVehicle === 'object') {
    for (const id of VEHICLE_IDS) if (a.bestByVehicle[id] != null) d.bestByVehicle[id] = Math.floor(num(a.bestByVehicle[id], 0, 1e7));
  }
  d.totalDist = Math.floor(num(a.totalDist, 0, 1e10));
  d.runs = Math.floor(num(a.runs, 0, 1e9));
  d.flips = Math.floor(num(a.flips, 0, 1e9));
  const paints = Array.isArray(a.paints) ? a.paints.filter((id) => PAINT_IDS.includes(id)) : [];
  d.paints = [...new Set(['stock', ...paints])];
  d.paint = d.paints.includes(a.paint) ? a.paint : 'stock';
  // v1.7.0 etaplar
  d.stageMax = Math.max(1, Math.min(STAGE_COUNT, Math.floor(num(a.stageMax, 1, STAGE_COUNT)) || 1));
  d.stage = Math.max(1, Math.min(d.stageMax, Math.floor(num(a.stage, 1, STAGE_COUNT)) || 1));
  for (const st of APEX_STAGES) {
    const k = String(st.id);
    if (a.stageStars && a.stageStars[k] != null) d.stageStars[k] = Math.floor(num(a.stageStars[k], 0, 7));
    if (a.stageBest && a.stageBest[k] != null) d.stageBest[k] = Math.floor(num(a.stageBest[k], 0, st.len));
    if (a.stageClears && a.stageClears[k] != null) d.stageClears[k] = Math.floor(num(a.stageClears[k], 0, 1e6));
  }
  return d;
}

/* ---------------- Garaj mantığı ---------------- */
export const upgLevel = (vid, uid) => Math.floor(Number(apexState().upg?.[vid]?.[uid]) || 0);
export function upgCost(vid, uid) {
  const lv = upgLevel(vid, uid);
  if (lv >= APEX_UPG_MAX) return null;
  return Math.round(APEX_UPG_BASE[lv] * getVehicle(vid).costMul / 10) * 10;
}
/** Yükseltme satın al. coupon=true: "Ücretsiz Araç Yükseltme Kuponu" harcanır, altın düşmez. */
export function buyApexUpgrade(vid, uid, { coupon = false } = {}) {
  const a = apexState();
  if (!a.owned.includes(vid)) return { ok: false, reason: 'kilit' };
  if (!APEX_UPGRADES.some((u) => u.id === uid)) return { ok: false, reason: 'yok' };
  const cost = upgCost(vid, uid);
  if (cost == null) return { ok: false, reason: 'maks' };
  if (coupon) {
    const c = Math.floor(Number(state.rewards?.coupons) || 0);
    if (c <= 0) return { ok: false, reason: 'kupon' };
    state.rewards.coupons = c - 1;
  } else {
    if (state.gold < cost) return { ok: false, reason: 'altin', need: cost - state.gold };
    state.gold -= cost;
  }
  a.upg[vid][uid] = upgLevel(vid, uid) + 1;
  return { ok: true, level: a.upg[vid][uid], cost: coupon ? 0 : cost, coupon };
}
/* ---- v1.6.1 🎬 Kilitli araç test sürüşü (1 tur; kayıtlı araç değişmez) ---- */
let testDrive = null;
export const getTestDrive = () => testDrive;
/** Yalnızca kilitli araçlar için; reklam izlendikten sonra çağrılır. */
export function setTestDrive(vid) {
  if (!VEHICLE_IDS.includes(vid) || apexState().owned.includes(vid)) return false;
  testDrive = vid;
  return true;
}
export function clearTestDrive() { const v = testDrive; testDrive = null; return v; }

/* ---- Boyalar ---- */
export const paintOwned = (id) => apexState().paints.includes(id);
export function buyPaint(id) {
  const p = getPaint(id);
  if (p.id !== id || p.cost == null) return { ok: false, reason: p.reward ? 'odul' : 'yok' };
  if (paintOwned(id)) return { ok: false, reason: 'sahip' };
  if (state.gold < p.cost) return { ok: false, reason: 'altin', need: p.cost - state.gold };
  state.gold -= p.cost;
  apexState().paints.push(id);
  apexState().paint = id;
  return { ok: true };
}
export function grantPaint(id) {
  if (!PAINT_IDS.includes(id) || paintOwned(id)) return false;
  apexState().paints.push(id);
  return true;
}
export function equipPaint(id) {
  if (!paintOwned(id)) return false;
  apexState().paint = id;
  return true;
}
export function unlockVehicle(vid) {
  const a = apexState(), v = getVehicle(vid);
  if (v.id !== vid) return { ok: false, reason: 'yok' };
  if (a.owned.includes(vid)) return { ok: false, reason: 'sahip' };
  if (state.gold < v.cost) return { ok: false, reason: 'altin', need: v.cost - state.gold };
  state.gold -= v.cost;
  a.owned.push(vid);
  a.vehicle = vid;
  return { ok: true };
}
export function selectVehicle(vid) {
  const a = apexState();
  if (!a.owned.includes(vid)) return false;
  a.vehicle = vid;
  return true;
}
/** Aracın yükseltmeler uygulanmış fizik parametreleri. */
export function tunedVehicle(vid = apexState().vehicle) {
  const v = getVehicle(vid);
  const L = (uid) => upgLevel(v.id, uid);
  const e = L('engine'), s = L('susp'), t = L('tires'), f = L('fuel'), z = L('tireSize');
  // Lastik ebatı: yarıçap tek kaynak (fizik + çizim). Yay boyu yarıçapla aynı oranda uzar -> lastiğin
  // çamurluğa göre konumu stok araçla aynı kalır, yerden yükseklik dr kadar artar. Tork r ile ölçeklenir
  // (tekerlek itişi korunur), azami hız top/r ile aynı kalır; daha ağır lastik + geniş temas: tutuş ve denge.
  const r = v.r * (1 + TIRE_SIZE_STEP * z), dr = r - v.r;
  return {
    ...v,
    r,
    rest: v.rest + dr,
    m: v.m * (1 + 0.06 * z),
    torque: v.torque * (1 + 0.12 * e) * (r / v.r),
    top: v.top * (1 + 0.06 * e),
    k: v.k * (1 + 0.1 * s),
    c: v.c * (1 + 0.1 * s),
    up: v.up + s * 0.8,
    air: v.air * (1 + 0.06 * s),
    mu: v.mu * (1 + 0.09 * t) * (1 + 0.025 * z),
    fuel: v.fuel * (1 + 0.18 * f),
    // Boya: renkleri değiştirir (fizik aynı)
    col: getPaint(apexState().paint).col ? { ...v.col, ...getPaint(apexState().paint).col } : v.col,
    paint: apexState().paint,
    levels: { engine: e, susp: s, tires: t, fuel: f, tireSize: z }
  };
}
/** Garaj kartındaki 0-1 arası özet çubukları. */
export function vehicleBars(vid) {
  const tv = tunedVehicle(vid);
  return {
    hiz: Math.min(1, tv.top / 1150),
    guc: Math.min(1, (tv.torque / (tv.M + 2 * tv.m)) / 15000),
    tutunma: Math.min(1, tv.mu / 1.75),
    yakit: Math.min(1, tv.fuel / 110)
  };
}

/* ---------------- v1.7.0 Etap mantığı ---------------- */
export const stageUnlocked = (id) => Number(id) >= 1 && Number(id) <= apexState().stageMax;
export function selectStage(id) {
  if (!stageUnlocked(id)) return false;
  apexState().stage = Number(id);
  return true;
}
export const stageStars = (id) => Math.floor(Number(apexState().stageStars[String(id)]) || 0);
export const starCount = (mask) => (mask & 1 ? 1 : 0) + (mask & 2 ? 1 : 0) + (mask & 4 ? 1 : 0);
/** Etap bitti: yıldızlar (bitmaske), ilk bitirme altını / tekrar altını, yeni etap kilidi. */
export function recordStageClear(id, { fuelFrac = 0, time = 999, flips = 0 } = {}) {
  const a = apexState(), st = getStage(id), k = String(st.id);
  const mask = 1 | (fuelFrac >= STAR_FUEL || time <= stagePar(st) ? 2 : 0) | (flips > 0 ? 4 : 0);
  const prev = stageStars(st.id);
  const newStars = starCount(mask | prev) - starCount(prev);
  const first = !(a.stageClears[k] > 0);
  a.stageStars[k] = mask | prev;
  a.stageClears[k] = (a.stageClears[k] || 0) + 1;
  a.stageBest[k] = st.len;
  let unlocked = null;
  if (st.id === a.stageMax && st.id < STAGE_COUNT) { a.stageMax = st.id + 1; unlocked = getStage(st.id + 1); }
  if (unlocked) a.stage = unlocked.id;
  const gold = (first ? st.gold : Math.round(st.gold * 0.25 / 10) * 10) + newStars * 50;
  return { mask, stars: starCount(mask), newStars, first, gold, unlocked };
}
/** Yakıt bidonu temel aralığı (m): araç deposu ve etaba göre ~145–195 m. */
export function fuelGapM(fuelCap, stageId) {
  // v1.9.0: ileri etaplarda bidonlar daha seyrek (yakıt gerilimi), bant aynı: 145–195 m
  return Math.max(145, Math.min(195, 145 + (fuelCap - 40) * 1.3 + (Number(stageId) - 1) * 11));
}

/** v1.7.0: son Apex turunun sonucu ('finish' | 'crash' | 'flip' | 'fuel') — tur sonu ekranı ("↻ Tekrar Başla") için. */
let lastOutcome = null;
export const lastApexOutcome = () => lastOutcome;
export function setLastApexOutcome(r) { lastOutcome = r; }
