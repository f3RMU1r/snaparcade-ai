/* SnapArcade AI — config/apex.js
 * Apex Climb (Hill Climb tarzı arazi yarışı): araçlar, garaj yükseltmeleri ve garaj mantığı.
 * Birimler: dünya pikseli (y aşağı), 32 px = 1 m. Kütleler göreli (gövde ~1).
 * Araç verisi saf veridir; fizik js/games/apex.js'te, arayüz js/ui/garage.js'te.
 */
import { state } from '../core/state.js';

export const PX_PER_M = 32;
export const APEX_UPG_MAX = 5;
export const APEX_UPG_BASE = [120, 280, 560, 950, 1500]; // Lv.n -> Lv.n+1 (araç çarpanıyla)

export const APEX_UPGRADES = [
  { id: 'engine', icon: '⚙️', name: 'Motor', per: '+%12 tork, +%6 azami hız' },
  { id: 'susp', icon: '🌀', name: 'Süspansiyon', per: '+%10 yay/amortisör, +%6 havada kontrol' },
  { id: 'tires', icon: '🛞', name: 'Lastikler', per: '+%9 tutunma' },
  { id: 'fuel', icon: '⛽', name: 'Yakıt Deposu', per: '+%18 depo' }
];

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
    head: { x: -4, y: -36 }, exhaust: { x: -46, y: -2 },
    col: { body: '#f97316', dark: '#9a3412', trim: '#fde68a', cage: '#1f2937', rim: '#e5e7eb', helmet: '#ef4444' }
  },
  {
    id: 'monster', name: 'Monster Truck', emoji: '🛻', cost: 1500, costMul: 1.4,
    desc: 'Dev tekerlek, uzun süspansiyon: kayaları ezer geçer.',
    wb: 90, cw: 104, ch: 28, r: 26, M: 1.5, m: 0.3, k: 44, c: 7.2, rest: 32, up: 15, down: 12,
    torque: 19500, top: 650, mu: 1.32, fuel: 52, air: 4.6, grav: 1,
    head: { x: 2, y: -44 }, exhaust: { x: -52, y: -10 },
    col: { body: '#22c55e', dark: '#14532d', trim: '#bbf7d0', cage: '#111827', rim: '#facc15', helmet: '#3b82f6' }
  },
  {
    id: 'rally', name: 'Ralli Arabası', emoji: '🚗', cost: 3000, costMul: 1.7,
    desc: 'Alçak gövde, yüksek hız. Düzlükte rakipsiz.',
    wb: 82, cw: 100, ch: 18, r: 16, M: 1.1, m: 0.15, k: 42, c: 5.2, rest: 18, up: 8, down: 8,
    torque: 12800, top: 1000, mu: 1.06, fuel: 46, air: 6, grav: 1,
    head: { x: 0, y: -30 }, exhaust: { x: -52, y: 4 },
    col: { body: '#3b82f6', dark: '#1e3a8a', trim: '#f8fafc', cage: '#0f172a', rim: '#cbd5e1', helmet: '#f59e0b' }
  },
  {
    id: 'space', name: 'Uzay Aracı', emoji: '🛸', cost: 6000, costMul: 2.2,
    desc: 'Düşük yerçekimi tahriği + havada itici. Taklaların ustası.',
    wb: 78, cw: 92, ch: 22, r: 18, M: 1.0, m: 0.16, k: 36, c: 4.8, rest: 24, up: 11, down: 10,
    torque: 11200, top: 900, mu: 1.2, fuel: 60, air: 9.5, grav: 0.8, thrust: 260,
    head: { x: 0, y: -38 }, exhaust: { x: -48, y: 0 },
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
    upg: Object.fromEntries(VEHICLE_IDS.map((id) => [id, { engine: 0, susp: 0, tires: 0, fuel: 0 }])),
    bestDist: 0, bestByVehicle: {}, totalDist: 0, runs: 0, flips: 0,
    paint: 'stock', paints: ['stock'] // v1.6.0 araç boyaları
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
    for (const k of ['engine', 'susp', 'tires', 'fuel']) d.upg[id][k] = Math.floor(num(u[k], 0, APEX_UPG_MAX));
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
  const e = L('engine'), s = L('susp'), t = L('tires'), f = L('fuel');
  return {
    ...v,
    torque: v.torque * (1 + 0.12 * e),
    top: v.top * (1 + 0.06 * e),
    k: v.k * (1 + 0.1 * s),
    c: v.c * (1 + 0.1 * s),
    up: v.up + s * 0.8,
    air: v.air * (1 + 0.06 * s),
    mu: v.mu * (1 + 0.09 * t),
    fuel: v.fuel * (1 + 0.18 * f),
    // Boya: renkleri değiştirir (fizik aynı)
    col: getPaint(apexState().paint).col ? { ...v.col, ...getPaint(apexState().paint).col } : v.col,
    paint: apexState().paint,
    levels: { engine: e, susp: s, tires: t, fuel: f }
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
