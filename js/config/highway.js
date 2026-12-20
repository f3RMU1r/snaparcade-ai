/* SnapArcade AI — config/highway.js (v2.7.0)
 * Turbo Otoyol veri ve kalıcı ilerleme modülü:
 *  - 6 sürülebilir araç (Yarış Kırmızısı GT, Drift Coupe, Polis Interceptor, Zırhlı SWAT SUV, 6x4 Kargo, TİTAN Tır)
 *  - Her araç için 4 yükseltme (Motor, Zırh, Silah, Turbo; Lv. 0–5)
 *  - Her 5 seviyede bir tema değişimi (Güneşli -> Alacakaranlık -> Tozlu Çöl -> Yağmurlu Gece -> Karlı & Buzlu)
 *  - Reklam ilerleme sayaçları (0/3 Polis, 0/5 TİTAN), günlük ücretsiz +1 yükseltme ve tek turluk test sürüşü
 */
import { state } from '../core/state.js';

export const HW_UPG_MAX = 5;
export const HW_UPG_COSTS = [160, 340, 620, 1050, 1650];

export const HW_UPGRADES = [
  { id: 'engine', name: 'Motor',  icon: '{i:gi-engine}', desc: 'Normal seyir (75–100 km/s) ve Turbo üst hızını artırır' },
  { id: 'armor',  name: 'Zırh',   icon: '{i:shield}',    desc: 'Azami araç dayanıklılığını artırır' },
  { id: 'weapon', name: 'Silah',  icon: '{i:high-voltage}', desc: 'Hasar & cephane artar; Lv.3+ üçlü atış açar' },
  { id: 'turbo',  name: 'Turbo',  icon: '{i:fire}',      desc: 'Turbo Overdrive süresi ve dolum hızını artırır' }
];
export const HW_UPG_IDS = HW_UPGRADES.map((u) => u.id);

/* Her 5 seviyede bir değişen 5 otoyol teması (kolaydan zora) */
export const HW_THEMES = [
  {
    id: 'sunny', name: 'Güneşli Gündüz', badge: 'GÜNEŞLİ', icon: '{i:sun}',
    bg: '#1c3a2a', shoulder: '#264d36', roadA: '#2a303c', roadB: '#232833',
    rail: '#94a3b8', edge: '#f8fafc', dash: 'rgba(248,250,252,0.72)',
    lamp: 'rgba(255,255,255,0.04)', lampBulb: '#fef9c3', wet: false, weather: 'sun', slip: 0,
    signBg: '#047857', signRim: '#f8fafc', tint: 'rgba(254,243,199,0.05)', headlights: false
  },
  {
    id: 'dusk', name: 'Alacakaranlık Kanyon', badge: 'ALACAKARANLIK', icon: '{i:sunrise}',
    bg: '#23100d', shoulder: '#381a13', roadA: '#1d171c', roadB: '#161116',
    rail: '#78350f', edge: '#fb923c', dash: 'rgba(254,215,170,0.62)',
    lamp: 'rgba(251,146,60,0.11)', lampBulb: '#fdba74', wet: false, weather: 'ember', slip: 0,
    signBg: '#9a3412', signRim: '#fed7aa', tint: 'rgba(251,146,60,0.06)', headlights: true
  },
  {
    id: 'desert', name: 'Tozlu Çöl Fırtınası', badge: 'TOZLU ÇÖL', icon: '{i:cactus}',
    bg: '#382511', shoulder: '#523719', roadA: '#26201a', roadB: '#1f1914',
    rail: '#92400e', edge: '#fbbf24', dash: 'rgba(253,230,138,0.62)',
    lamp: 'rgba(245,158,11,0.09)', lampBulb: '#fde68a', wet: false, weather: 'dust', slip: 0.08,
    signBg: '#854d0e', signRim: '#fef3c7', tint: 'rgba(217,119,6,0.09)', headlights: false
  },
  {
    id: 'rain', name: 'Yağmurlu Gece', badge: 'YAĞMURLU GECE', icon: '{i:droplet}',
    bg: '#060913', shoulder: '#0b1120', roadA: '#121826', roadB: '#0e131f',
    rail: '#334155', edge: '#f59e0b', dash: 'rgba(226,232,240,0.52)',
    lamp: 'rgba(253,224,71,0.10)', lampBulb: '#fde68a', wet: true, weather: 'rain', slip: 0.14,
    signBg: '#064e3b', signRim: '#e2e8f0', tint: 'rgba(56,189,248,0.06)', headlights: true
  },
  {
    id: 'snow', name: 'Karlı & Buzlu Geçit', badge: 'KARLI & BUZLU', icon: '{i:snowflake}',
    bg: '#16283d', shoulder: '#243f5c', roadA: '#1c2b3c', roadB: '#162333',
    rail: '#94a3b8', edge: '#38bdf8', dash: 'rgba(224,242,254,0.70)',
    lamp: 'rgba(186,230,253,0.10)', lampBulb: '#e0f2fe', wet: true, weather: 'snow', slip: 0.58,
    signBg: '#075985', signRim: '#e0f2fe', tint: 'rgba(186,230,253,0.08)', headlights: true
  }
];

export const themeIndexForLevel = (level) => Math.floor(Math.max(0, (Number(level) || 1) - 1) / 5) % HW_THEMES.length;
export const themeForLevel = (level) => HW_THEMES[themeIndexForLevel(level)];

/* 6 Sürülebilir Araç — gerçekçi 2x çizim + dengeli statlar + reklam kilit seçenekleri */
export const HW_VEHICLES = [
  {
    id: 'gt', name: 'GT Süper Araç', cls: 'Spor GT', cost: 0, adUnlock: 0, testDrive: false,
    desc: 'Yarış Kırmızısı dengeli süper araç — keskin direksiyon ve yüksek turbo ivmesi.',
    perk: 'Dengeli performans • Dükkan boyaları uyumlu',
    w: 44, h: 86, baseSpd: 84, maxSpd: 96, turboSpd: 146, hp: 110, steer: 365, grip: 1.0, dmgMul: 1.0, ammo: 6, ram: 0, siren: false
  },
  {
    id: 'drift', name: 'Drift Coupe', cls: 'Sokak Drift', cost: 1800, adUnlock: 0, testDrive: true,
    desc: 'Ultra çevik şerit geçişi — karlı ve yağmurlu yolda en yüksek yol tutuşu.',
    perk: 'Karda %55 daha az kayma • Hızlı şerit geçişi',
    w: 43, h: 82, baseSpd: 86, maxSpd: 98, turboSpd: 152, hp: 105, steer: 415, grip: 1.45, dmgMul: 1.0, ammo: 6, ram: 0, siren: false
  },
  {
    id: 'police_car', name: 'Polis Interceptor', cls: 'Devriye', cost: 3200, adUnlock: 3, testDrive: true,
    desc: 'Çakar ve sireniyle önündeki sivil trafiği otomatik kenara açar.',
    perk: 'Aktif Siren: Ön şeritteki araçlar sinyal verip çekilir',
    w: 45, h: 86, baseSpd: 88, maxSpd: 99, turboSpd: 156, hp: 130, steer: 390, grip: 1.15, dmgMul: 1.1, ammo: 7, ram: 0.2, siren: true
  },
  {
    id: 'swat', name: 'Zırhlı SWAT SUV', cls: 'Taktik 4x4', cost: 4800, adUnlock: 0, testDrive: true,
    desc: 'BearCat 4x4 balistik gövde — yol barikatlarını ve konileri hasarsız ezer.',
    perk: 'Barikat Ezici: Barikatlara çarpınca zırh hasarı almaz',
    w: 48, h: 90, baseSpd: 82, maxSpd: 94, turboSpd: 140, hp: 175, steer: 345, grip: 1.1, dmgMul: 1.25, ammo: 8, ram: 0.65, siren: true
  },
  {
    id: 'cargo', name: '6x4 Kargo Kamyonu', cls: 'Ağır Nakliye', cost: 6500, adUnlock: 0, testDrive: true,
    desc: 'Ağır çelik şasi — temas ettiği sivil araçları daha az hasarla savurur.',
    perk: 'Ağır Tampon: Çarpışma hasarı %40 düşük + güçlü savurma',
    w: 50, h: 106, baseSpd: 79, maxSpd: 92, turboSpd: 136, hp: 215, steer: 315, grip: 0.95, dmgMul: 1.3, ammo: 8, ram: 0.85, siren: false
  },
  {
    id: 'titan', name: 'TİTAN Çekici Tır', cls: 'Zırhlı Dev', cost: 9000, adUnlock: 5, testDrive: true,
    desc: 'Çift ağır namlulu zırhlı çekici — en yüksek zırh ve yıkıcı ateş gücü.',
    perk: 'Çift Ağır Taret: +%45 silah hasarı + azami zırh',
    w: 52, h: 112, baseSpd: 80, maxSpd: 94, turboSpd: 142, hp: 250, steer: 310, grip: 1.0, dmgMul: 1.45, ammo: 10, ram: 1.0, siren: false
  }
];
export const HW_VEHICLE_IDS = HW_VEHICLES.map((v) => v.id);
export const getHwVehicle = (id) => HW_VEHICLES.find((v) => v.id === id) || HW_VEHICLES[0];

const todayKeyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function defaultHighwayState() {
  const upg = {};
  for (const id of HW_VEHICLE_IDS) upg[id] = { engine: 0, armor: 0, weapon: 0, turbo: 0 };
  return {
    vehicle: 'gt',
    owned: ['gt'],
    upg,
    adProg: {},
    freeUpgDay: '',
    bestDist: 0
  };
}

export function sanitizeHighway(raw) {
  const d = defaultHighwayState();
  if (!raw || typeof raw !== 'object') return d;
  const owned = Array.isArray(raw.owned) ? raw.owned.filter((id) => HW_VEHICLE_IDS.includes(id)) : [];
  if (!owned.includes('gt')) owned.unshift('gt');
  const vehicle = HW_VEHICLE_IDS.includes(raw.vehicle) && owned.includes(raw.vehicle) ? raw.vehicle : 'gt';
  const upg = {};
  for (const vid of HW_VEHICLE_IDS) {
    const src = raw.upg && typeof raw.upg[vid] === 'object' ? raw.upg[vid] : {};
    upg[vid] = {};
    for (const uid of HW_UPG_IDS) {
      const n = Math.floor(Number(src[uid]) || 0);
      upg[vid][uid] = Math.max(0, Math.min(HW_UPG_MAX, n));
    }
  }
  const adProg = {};
  if (raw.adProg && typeof raw.adProg === 'object') {
    for (const vid of HW_VEHICLE_IDS) {
      const v = getHwVehicle(vid);
      if (v.adUnlock > 0) {
        const n = Math.floor(Number(raw.adProg[vid]) || 0);
        if (n > 0) adProg[vid] = Math.min(v.adUnlock, n);
      }
    }
  }
  const freeUpgDay = typeof raw.freeUpgDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.freeUpgDay) ? raw.freeUpgDay : '';
  const bestDist = Math.max(0, Math.min(1e7, Math.floor(Number(raw.bestDist) || 0)));
  return { vehicle, owned: [...new Set(owned)], upg, adProg, freeUpgDay, bestDist };
}

export function hwState() {
  if (!state.highway || typeof state.highway !== 'object') state.highway = defaultHighwayState();
  return state.highway;
}

export const hwUpgLevel = (vid, uid) => Math.max(0, Math.min(HW_UPG_MAX, Math.floor(Number(hwState().upg?.[vid]?.[uid]) || 0)));
export function hwUpgCost(vid, uid) {
  const lv = hwUpgLevel(vid, uid);
  if (lv >= HW_UPG_MAX) return 0;
  const idx = HW_VEHICLE_IDS.indexOf(vid);
  const mult = 1 + Math.max(0, idx) * 0.22;
  return Math.round((HW_UPG_COSTS[lv] * mult) / 10) * 10;
}

export function hwTuned(vid = hwState().vehicle) {
  const v = getHwVehicle(vid);
  const e = hwUpgLevel(v.id, 'engine');
  const a = hwUpgLevel(v.id, 'armor');
  const w = hwUpgLevel(v.id, 'weapon');
  const tu = hwUpgLevel(v.id, 'turbo');
  const baseSpd = Math.min(92, v.baseSpd + e * 1.4);
  const maxSpd = Math.min(100, v.maxSpd + e * 1.2);
  const turboSpd = Math.min(160, v.turboSpd + e * 2.4 + tu * 1.5);
  return {
    ...v,
    baseSpd,
    maxSpd,
    turboSpd,
    hp: Math.round(v.hp * (1 + a * 0.14)),
    dmgMul: +(v.dmgMul * (1 + w * 0.16)).toFixed(2),
    ammo: v.ammo + Math.floor(w / 2),
    tripleShot: w >= 3,
    turboDur: +(2.6 + tu * 0.42).toFixed(2),
    turboGain: +(1 + tu * 0.14).toFixed(2),
    lv: { engine: e, armor: a, weapon: w, turbo: tu }
  };
}

export function hwVehicleBars(vid) {
  const t = hwTuned(vid);
  return {
    hiz: Math.min(1, Math.max(0.2, (t.turboSpd - 115) / 48)),
    zirh: Math.min(1, Math.max(0.2, t.hp / 360)),
    silah: Math.min(1, Math.max(0.2, (t.dmgMul * 0.7 + t.ammo / 16) / 2.0)),
    kontrol: Math.min(1, Math.max(0.2, (t.steer / 430) * 0.65 + (t.grip / 1.5) * 0.35))
  };
}

export function selectHwVehicle(vid) {
  const h = hwState();
  if (!h.owned.includes(vid)) return false;
  h.vehicle = vid;
  return true;
}

export function unlockHwVehicle(vid, { free = false } = {}) {
  const h = hwState();
  const v = getHwVehicle(vid);
  if (h.owned.includes(v.id)) return { ok: true, already: true };
  if (!free) {
    if (state.gold < v.cost) return { ok: false, reason: 'gold', need: v.cost - state.gold };
    state.gold -= v.cost;
  }
  h.owned.push(v.id);
  h.vehicle = v.id;
  return { ok: true, vehicle: v };
}

export function recordHwAdUnlock(vid) {
  const h = hwState();
  const v = getHwVehicle(vid);
  if (h.owned.includes(v.id)) return { ok: true, unlocked: true, count: v.adUnlock, total: v.adUnlock };
  if (!v.adUnlock) return { ok: false };
  const cur = (h.adProg[v.id] || 0) + 1;
  h.adProg[v.id] = Math.min(v.adUnlock, cur);
  if (h.adProg[v.id] >= v.adUnlock) {
    h.owned.push(v.id);
    h.vehicle = v.id;
    return { ok: true, unlocked: true, count: v.adUnlock, total: v.adUnlock };
  }
  return { ok: true, unlocked: false, count: h.adProg[v.id], total: v.adUnlock };
}

export function buyHwUpgrade(vid, uid, { free = false } = {}) {
  const h = hwState();
  if (!h.owned.includes(vid)) return { ok: false, reason: 'locked' };
  const lv = hwUpgLevel(vid, uid);
  if (lv >= HW_UPG_MAX) return { ok: false, reason: 'max' };
  const cost = hwUpgCost(vid, uid);
  if (!free) {
    if (state.gold < cost) return { ok: false, reason: 'gold', need: cost - state.gold };
    state.gold -= cost;
  }
  if (!h.upg[vid]) h.upg[vid] = { engine: 0, armor: 0, weapon: 0, turbo: 0 };
  h.upg[vid][uid] = lv + 1;
  return { ok: true, level: lv + 1, cost: free ? 0 : cost };
}

export function canUseDailyHwFreeUpg() {
  return hwState().freeUpgDay !== todayKeyLocal();
}
export function markDailyHwFreeUpgUsed() {
  hwState().freeUpgDay = todayKeyLocal();
}

let hwTestDriveVid = null;
export const getHwTestDrive = () => hwTestDriveVid;
export function setHwTestDrive(vid) { hwTestDriveVid = HW_VEHICLE_IDS.includes(vid) ? vid : null; }
export function clearHwTestDrive() { const v = hwTestDriveVid; hwTestDriveVid = null; return v; }
