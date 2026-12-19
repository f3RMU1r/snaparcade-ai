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
  { id: 'engine', icon: '{i:gi-engine}', name: 'Motor', per: '+%12 tork, +%6 azami hız' },
  { id: 'susp', icon: '{i:gi-spring}', name: 'Süspansiyon', per: '+%10 yay/amortisör, +%6 havada kontrol' },
  { id: 'tires', icon: '{i:gi-wheel}', name: 'Lastikler', per: '+%9 tutunma' },
  { id: 'fuel', icon: '{i:fuel-pump}', name: 'Yakıt Deposu', per: '+%18 depo' },
  // v1.7.0: tekerlek yarıçapı tek kaynaktan büyür (fizik + çizim). Lv.5 = %35 daha büyük lastik.
  { id: 'tireSize', icon: '{i:gi-tyre}', name: 'Lastik Ebatı', per: '+%7 lastik çapı: yerden yükseklik, tümsek geçişi, tutuş' },
  // v2.3.0: Lv.0 kapalı. Takla Kafesi = kırılabilir kask kalkanı (şarj); Nitro = elle turbo (depo + itiş)
  { id: 'rollCage', icon: '{i:gi-cage}', name: 'Takla Kafesi', per: 'kask darbesini emen kırılabilir kalkan (Lv.1–5: 1/1/2/2/3 şarj, artan kurtarma)' },
  { id: 'nitro', icon: '{i:gi-turbo}', name: 'Nitro', per: 'elle turbo: depo 1.2→3.0 sn, itiş artar; takla / yakıt ile dolar' }
];
/** v2.3.0 Takla Kafesi: seviye -> şarj, dokunulmazlık (sn), kurtarma itişi (px/sn) */
export const CAGE_CHARGES = [0, 1, 1, 2, 2, 3];
export const cageImmune = (lv) => (lv > 0 ? 1.0 + 0.1 * lv : 0);
export const cagePush = (lv) => (lv > 0 ? 40 + 14 * lv : 0);
/** v2.3.0 Nitro: seviye -> depo (sn), tork çarpanı, ileri itiş ivmesi (px/sn²). Süper Başlangıç / Süper Yakıt ile
 *  çarpılmaz: tork çarpanı = en büyük (tavan NITRO_PUSH_CAP), ileri itiş toplamı tavanlı (NITRO_ACCEL_CAP). */
export const NITRO_CAP = [0, 1.2, 1.6, 2.0, 2.5, 3.0];
export const nitroTorque = (lv) => (lv > 0 ? 1.22 + 0.05 * lv : 1);
export const nitroAccel = (lv) => (lv > 0 ? 120 + 30 * lv : 0);
export const NITRO_PUSH_CAP = 1.6;
export const NITRO_ACCEL_CAP = 300;
export const NITRO_REFILL = { flip: 0.25, can: 0.35 };
export const UPG_IDS = APEX_UPGRADES.map((u) => u.id);
export const TIRE_SIZE_STEP = 0.07;

/* v2.2.0 Etaplar: 8 biyom x 5 etap = 40 etap. Biyom teması (renk/dekor/hava/yüzey) + mekanik; etap zorluğu, uzunluğu
   ve altını config/difficulty.js apexStageDiff'ten. Her biyomda 1->5 saat/hava tonu koyulaşır; 5. etap Biyom Finali.
   mech: 'bridges' (dekoratif ahşap köprü), 'sand' (yumuşak kum direnci), 'ice' (buz yamaları), 'mud' (çamur havuzları),
         'collapse' (esneyen/çöken köprü + zıplama rampası), 'basalt' (sarp yokuş, sıkı yakıt), 'cave' (tavanlı tünel),
         'lowgrav' (düşük yerçekimi, krater, hız rampası). */
export const APEX_BIOMES = [
  { key: 'valley', name: 'Yeşil Vadi', icon: '{i:deciduous-tree}', mech: 'bridges', surf: 'grass', mechTxt: 'Ahşap köprüler, başlangıç dostu',
    sky: ['#0ea5e9', '#7dd3fc', '#fde68a'], far: ['#64748b', '#475569'], caps: '#f1f5f9', mid: 'trees', midCol: ['#14532d', '#166534', '#15803d'],
    dirt: ['#7c4a21', '#5b3412', '#8b5a2b', '#a16207'], top: ['#16a34a', '#4ade80'], deco: 'tree', weather: null, night: false },
  { key: 'canyon', name: 'Çöl Kanyonu', icon: '{i:cactus}', mech: 'sand', surf: 'sand', mechTxt: 'Kum tepeleri, yumuşak kum direnci',
    sky: ['#f59e0b', '#fcd34d', '#fef3c7'], far: ['#c2410c', '#9a3412'], caps: null, mid: 'mesa', midCol: ['#b45309', '#d97706', '#92400e'],
    dirt: ['#c08446', '#a86b34', '#d6a266', '#8f5a2a'], top: ['#e9b872', '#fcd9a5'], deco: 'cactus', weather: null, night: false },
  { key: 'snow', name: 'Karlı Dağ', icon: '{i:snow-capped-mountain}', mech: 'ice', surf: 'snow', mechTxt: 'Kaygan buz yamaları, düşük tutuş',
    sky: ['#64748b', '#cbd5e1', '#f1f5f9'], far: ['#94a3b8', '#64748b'], caps: '#ffffff', mid: 'pines', midCol: ['#1e3a2f', '#14532d', '#e2e8f0'],
    dirt: ['#64748b', '#475569', '#94a3b8', '#7dd3fc'], top: ['#e2e8f0', '#ffffff'], deco: 'pine', weather: 'snow', night: false },
  { key: 'swamp', name: 'Bataklık & Orman', icon: '{i:frog}', mech: 'mud', surf: 'mud', mechTxt: 'Çamur havuzları (büyük lastik + güçlü motor avantajlı)',
    sky: ['#3f4f2a', '#8a9a5b', '#dfe6c4'], far: ['#4d5b33', '#3a4626'], caps: null, mid: 'swamp', midCol: ['#1a2e05', '#365314', '#4d7c0f'],
    dirt: ['#4a3b22', '#3b2f1a', '#6b5532', '#365314'], top: ['#4d7c0f', '#84cc16'], deco: 'reed', weather: null, night: false },
  { key: 'site', name: 'Şantiye / Kırık Yol', icon: '{i:construction}', mech: 'collapse', surf: 'gravel', mechTxt: 'Esneyen / çöken köprüler, zıplama rampaları',
    sky: ['#475569', '#94a3b8', '#fde68a'], far: ['#64748b', '#475569'], caps: null, mid: 'cranes', midCol: ['#334155', '#475569', '#f59e0b'],
    dirt: ['#78716c', '#57534e', '#a8a29e', '#44403c'], top: ['#52525b', '#a1a1aa'], deco: 'cone', weather: null, night: false },
  { key: 'volcano', name: 'Volkanik Geçit', icon: '{i:volcano}', mech: 'basalt', surf: 'ash', mechTxt: 'Sarp bazalt yokuşlar, sıkı yakıt',
    sky: ['#1c0a0a', '#7f1d1d', '#f97316'], far: ['#292524', '#1c1917'], caps: '#f97316', mid: 'spires', midCol: ['#0c0a09', '#292524', '#ea580c'],
    dirt: ['#292524', '#1c1917', '#44403c', '#7f1d1d'], top: ['#b91c1c', '#fb923c'], deco: 'rock', weather: 'embers', night: true },
  { key: 'cave', name: 'Antik Mağara / Harabe', icon: '{i:classical-building}', mech: 'cave', surf: 'rubble', mechTxt: 'Alçak kaya tavanlı tüneller',
    sky: ['#1c1917', '#57534e', '#d6d3d1'], far: ['#292524', '#1c1917'], caps: null, mid: 'ruins', midCol: ['#292524', '#44403c', '#a16207'],
    dirt: ['#57534e', '#3f3a36', '#78716c', '#1c1917'], top: ['#a8a29e', '#d6d3d1'], deco: 'column', weather: null, night: true },
  { key: 'moon', name: 'Ay & Gece Otoyolu', icon: '{i:crescent-moon}', mech: 'lowgrav', surf: 'dust', mechTxt: 'Düşük yerçekimi, dev kraterler, hız rampaları',
    sky: ['#020617', '#1e1b4b', '#312e81'], far: ['#334155', '#1e293b'], caps: null, mid: 'city', midCol: ['#0f172a', '#1e1b4b', '#f0abfc'],
    dirt: ['#4b5563', '#374151', '#6b7280', '#1f2937'], top: ['#6366f1', '#a5b4fc'], deco: 'lamp', weather: 'stars', night: true }
];
export const BIOME_COUNT = APEX_BIOMES.length;
export const STAGES_PER_BIOME = 5;
/** Renk karışımı (#rrggbb): kurulumda bir kez. */
export function mixHex(a, b, k) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
// Saat / hava tonu: gündüz biyomları 5. etapta gün batımına, gece biyomları daha koyu geceye kayar
const DUSK = ['#1e1b4b', '#9a3412', '#fb923c'], DEEP = ['#000000', '#0b1023', '#1e1b4b'];
function toneSky(B, k) {
  const tgt = B.night ? DEEP : DUSK, w = (k - 1) * (B.night ? 0.07 : 0.11);
  return B.sky.map((c, i) => (w > 0 ? mixHex(c, tgt[i], w) : c));
}
export const biomeOf = (id) => Math.max(0, Math.min(BIOME_COUNT - 1, Math.floor((Number(id) - 1) / STAGES_PER_BIOME)));
export const stageK = (id) => ((Number(id) - 1) % STAGES_PER_BIOME) + 1;
export const APEX_STAGES = Array.from({ length: BIOME_COUNT * STAGES_PER_BIOME }, (_, i) => {
  const id = i + 1, b = biomeOf(id), k = stageK(id), B = APEX_BIOMES[b], D = APEX_DIFF[id];
  return {
    id, biome: b, k, final: D.final, key: B.key, name: D.final ? `${B.name} Finali` : `${B.name} ${k}`, biomeName: B.name, icon: B.icon,
    short: `${B.name.split(/[ /&]/)[0]} ${D.final ? 'Finali' : k}`,
    mech: B.mech, surf: B.surf, len: D.len, amp: D.amp, rhythm: D.rhythm, burn: D.burn, mu: D.mu, grav: D.grav, gold: D.gold, maxDeg: D.maxDeg,
    sky: toneSky(B, k), far: B.far, caps: B.caps, mid: B.mid, midCol: B.midCol, dirt: B.dirt, top: B.top, deco: B.deco, weather: B.weather, tod: k
  };
});
export const STAGE_COUNT = APEX_STAGES.length;
export const getStage = (id) => APEX_STAGES[Math.max(1, Math.min(STAGE_COUNT, Math.floor(Number(id)) || 1)) - 1];
/** Eski (v1.7–v2.1) 5 etap -> yeni biyom giriş etapları: 1 Yeşil Vadi, 2 Çöl, 3 Kar, 4 Volkan, 5 Ay. */
export const LEGACY_STAGE_MAP = Object.freeze({ 1: 1, 2: 6, 3: 11, 4: 26, 5: 36 });
/** Biyom geçiş eşiği (alternatif yol): önceki biyomun finali bitmediyse toplam yıldız >= 9 x biyom sırası (~%60). */
export const BIOME_STAR_REQ = APEX_BIOMES.map((_, b) => b * 9);
/** {i:star}2 hedef süresi (sn): ortalama ~14 m/sn */
export const stagePar = (st) => Math.round(st.len / 14);
export const STAR_FUEL = 0.4; // {i:star}2: bitişte depo >= %40 (veya hedef süre)

/* Araçlar. Alanlar:
   wb: dingil mesafesi (px) • cw/ch: gövde ölçüsü • r: tekerlek yarıçapı • M/m: gövde/tekerlek kütlesi
   k/c: yay/amortisör (birim kütle başına) • rest: yay boşta boyu • up/down: sıkışma/uzama payı
   torque: motor torku • top: azami hız (px/s) • mu: tutunma • fuel: depo (sn gaz) • air: havada açısal ivme
   grav: yerçekimi çarpanı • head: sürücü kafa noktası (gövde yerel) • exhaust: egzoz noktası */
/* v2.3.0 araç özellikleri (isteğe bağlı): kind (çizim türü), iceGrip (buzda tutuş oranı; varsayılan 0.42), snowK (Karlı Dağ
   tutuş çarpanı), mudK (çamur/kum direnci çarpanı), stab (zemindeyken doğrultma; devrilme direnci), downforce (hız² ile
   yere bastırma), axles (görsel aks sayısı), sled/tracks (kayak / palet çizimi; temas yüzeyi fizik yarıçapında). */
export const VEHICLES = [
  {
    id: 'buggy', name: 'Arazi Buggy', emoji: '{i:racing-car}', cost: 0, costMul: 1,
    desc: 'Hafif, dengeli, affedici. İlk tırmanış için ideal.',
    wb: 74, cw: 86, ch: 20, r: 17, M: 1, m: 0.16, k: 34, c: 4.4, rest: 24, up: 11, down: 9,
    torque: 9800, top: 760, mu: 1.18, fuel: 40, air: 6.5, grav: 1,
    head: { x: -4, y: -36 }, exhaust: { x: -46, y: -2 }, roof: 30,
    col: { body: '#f97316', dark: '#9a3412', trim: '#fde68a', cage: '#1f2937', rim: '#e5e7eb', helmet: '#ef4444' }
  },
  {
    id: 'moto', name: 'Moto Kros', emoji: '{i:motorcycle}', cost: 1200, costMul: 1.25, kind: 'moto',
    desc: 'Hafif ve çevik: hızlı ivmelenir, havada seri takla atar. Sürücü açıkta — denge ister.',
    wb: 70, cw: 64, ch: 14, r: 18, M: 0.72, m: 0.12, k: 30, c: 3.9, rest: 22, up: 12, down: 10,
    torque: 8800, top: 840, mu: 1.16, fuel: 38, air: 10.5, grav: 1,
    head: { x: 4, y: -44 }, exhaust: { x: -30, y: 2 }, roof: 0,
    col: { body: '#ef4444', dark: '#7f1d1d', trim: '#f8fafc', cage: '#111827', rim: '#d1d5db', helmet: '#facc15' }
  },
  {
    id: 'monster', name: 'Monster Truck', emoji: '{i:pickup-truck}', cost: 1500, costMul: 1.4,
    desc: 'Dev tekerlek, uzun süspansiyon: kayaları ezer geçer.',
    wb: 90, cw: 104, ch: 28, r: 26, M: 1.5, m: 0.3, k: 44, c: 7.2, rest: 32, up: 15, down: 12,
    torque: 19500, top: 650, mu: 1.32, fuel: 52, air: 4.6, grav: 1,
    head: { x: 2, y: -44 }, exhaust: { x: -52, y: -10 }, roof: 22,
    col: { body: '#22c55e', dark: '#14532d', trim: '#bbf7d0', cage: '#111827', rim: '#facc15', helmet: '#3b82f6' }
  },
  {
    id: 'pickup', name: 'Çöl Kamyoneti', emoji: '{i:sport-utility-vehicle}', cost: 2200, costMul: 1.55, kind: 'pickup',
    desc: 'Uzun yollu yumuşak süspansiyon: çukur ve tümsekleri yutar. Dengeli orta sınıf.',
    wb: 88, cw: 110, ch: 24, r: 21, M: 1.3, m: 0.22, k: 30, c: 6.4, rest: 32, up: 17, down: 14,
    torque: 15200, top: 770, mu: 1.2, fuel: 56, air: 5, grav: 1,
    head: { x: 6, y: -38 }, exhaust: { x: -56, y: 4 }, roof: 18,
    col: { body: '#d97706', dark: '#78350f', trim: '#fef3c7', cage: '#1c1917', rim: '#e7e5e4', helmet: '#0ea5e9' }
  },
  {
    id: 'rally', name: 'Ralli Arabası', emoji: '{i:automobile}', cost: 3000, costMul: 1.7,
    desc: 'Alçak gövde, yüksek hız. Düzlükte rakipsiz.',
    wb: 82, cw: 100, ch: 18, r: 16, M: 1.1, m: 0.15, k: 42, c: 5.2, rest: 18, up: 8, down: 8,
    torque: 12800, top: 1000, mu: 1.06, fuel: 46, air: 6, grav: 1,
    head: { x: 0, y: -30 }, exhaust: { x: -52, y: 4 }, roof: 22,
    col: { body: '#3b82f6', dark: '#1e3a8a', trim: '#f8fafc', cage: '#0f172a', rim: '#cbd5e1', helmet: '#f59e0b' }
  },
  {
    id: 'sled', name: 'Kar Kızağı', emoji: '{i:sled}', cost: 4200, costMul: 1.9, kind: 'sled', sled: true, iceGrip: 0.95, snowK: 1.18,
    desc: 'Ön kayak + arka palet: Karlı Dağ ve buz yamalarında rakipsiz tutuş.',
    wb: 80, cw: 96, ch: 18, r: 17, M: 1.0, m: 0.18, k: 36, c: 5, rest: 22, up: 10, down: 9,
    torque: 12000, top: 820, mu: 1.15, fuel: 50, air: 6.5, grav: 1,
    head: { x: 0, y: -36 }, exhaust: { x: -48, y: 0 }, roof: 14,
    col: { body: '#06b6d4', dark: '#164e63', trim: '#f0f9ff', cage: '#0f172a', rim: '#cbd5e1', helmet: '#f43f5e' }
  },
  {
    id: 'space', name: 'Uzay Aracı', emoji: '{i:flying-saucer}', cost: 6000, costMul: 2.2,
    desc: 'Düşük yerçekimi tahriği + havada itici. Taklaların ustası.',
    wb: 78, cw: 92, ch: 22, r: 18, M: 1.0, m: 0.16, k: 36, c: 4.8, rest: 24, up: 11, down: 10,
    torque: 11200, top: 900, mu: 1.2, fuel: 60, air: 9.5, grav: 0.8, thrust: 260,
    head: { x: 0, y: -38 }, exhaust: { x: -48, y: 0 }, roof: 18,
    col: { body: '#a855f7', dark: '#4c1d95', trim: '#67e8f9', cage: '#1e1b4b', rim: '#a5f3fc', helmet: '#e5e7eb' }
  },
  {
    id: 'truck6', name: '6x6 Ağır Kamyon', emoji: '{i:articulated-lorry}', cost: 7500, costMul: 2.4, kind: 'truck6', axles: 3, mudK: 0.4, stab: 1.0,
    desc: 'Çift arka aks, ağır ve devrilmeye dirençli: Bataklık ve Şantiye uzmanı.',
    wb: 104, cw: 124, ch: 30, r: 23, M: 1.9, m: 0.32, k: 46, c: 7.6, rest: 30, up: 14, down: 11,
    torque: 26000, top: 640, mu: 1.36, fuel: 64, air: 3.8, grav: 1,
    head: { x: 26, y: -44 }, exhaust: { x: -60, y: -14 }, roof: 20,
    col: { body: '#65a30d', dark: '#365314', trim: '#ecfccb', cage: '#1a2e05', rim: '#a3a3a3', helmet: '#f97316' }
  },
  {
    id: 'formula', name: 'Formül Hill Climber', emoji: '{i:chequered-flag}', cost: 11500, costMul: 2.8, kind: 'formula', downforce: 0.0011,
    desc: 'Yüksek hız + yere bastırma kuvveti: sert yokuş, gece otoyolu ve ay rampalarında güçlü.',
    wb: 92, cw: 112, ch: 14, r: 17, M: 1.05, m: 0.15, k: 52, c: 6, rest: 17, up: 7, down: 7,
    torque: 16500, top: 1180, mu: 1.2, fuel: 52, air: 6.2, grav: 1,
    head: { x: -2, y: -28 }, exhaust: { x: -58, y: -2 }, roof: 10,
    col: { body: '#e11d48', dark: '#4c0519', trim: '#f8fafc', cage: '#0f172a', rim: '#94a3b8', helmet: '#22d3ee' }
  },
  {
    id: 'tank', name: 'Zırhlı Tank', emoji: '{i:military-helmet}', cost: 17000, costMul: 3.2, kind: 'tank', tracks: true, mudK: 0.35, iceGrip: 0.7, stab: 1.4,
    desc: 'Paletli ağır tırmanıcı: en yüksek tutuş ve devrilme direnci. Geç etapların zirve aracı.',
    wb: 96, cw: 122, ch: 30, r: 20, M: 2.2, m: 0.36, k: 52, c: 8.4, rest: 22, up: 10, down: 8,
    torque: 31000, top: 600, mu: 1.55, fuel: 72, air: 3.2, grav: 1,
    head: { x: -4, y: -46 }, exhaust: { x: -62, y: -16 }, roof: 22,
    col: { body: '#4d7c0f', dark: '#1a2e05', trim: '#d9f99d', cage: '#111827', rim: '#57534e', helmet: '#a3a3a3' }
  }
];
export const VEHICLE_IDS = VEHICLES.map((v) => v.id);
/** v2.2.0 Aracın dik duruşta zeminden en üst noktası (px): Lv.5 Lastik Ebatı + tam uzamış süspansiyon + tavan/kask. */
export function vehicleTopHeight(v, lv = 5) {
  const r = v.r * (1 + 0.07 * lv), rest = v.rest + (r - v.r);
  return r + rest + v.down + v.ch * 0.32 + Math.max(v.ch / 2 + v.roof, -v.head.y + 9 + 6);
}
/** Mağara tünel açıklığı: en yüksek araç (Lv.5 lastik) x 1.25 (ileride gelecek daha yüksek araçlara pay) + 60 px sıçrama payı. */
export const CAVE_FUTURE_K = 1.25;
export const CAVE_BOUNCE = 60;
export const CAVE_CLEARANCE = Math.ceil(Math.max(...VEHICLES.map((v) => vehicleTopHeight(v))) * CAVE_FUTURE_K + CAVE_BOUNCE);

/* v1.6.0 Araç boyaları (tüm araçlara uygulanır). reward: yalnızca ödül (Günlük Kapsül / tur sonu bonusu) ile açılır. */
export const APEX_PAINTS = [
  { id: 'stock', name: 'Fabrika Boyası', icon: '{i:artist-palette}', cost: 0 },
  { id: 'camo', name: 'Çöl Kamuflajı', icon: '{i:military-helmet}', cost: 900, col: { body: '#a3a36b', dark: '#57532e', trim: '#d6d3a8', cage: '#2b2a1a', rim: '#78716c', helmet: '#65a30d' }, pattern: 'camo' },
  { id: 'neon', name: 'Neon Gece', icon: '{i:night-with-stars}', cost: 1600, col: { body: '#0f172a', dark: '#020617', trim: '#22d3ee', cage: '#f0abfc', rim: '#22d3ee', helmet: '#e879f9' }, pattern: 'stripe' },
  { id: 'gold', name: 'Altın Kaplama', icon: '{i:crown}', cost: null, reward: true, col: { body: '#facc15', dark: '#a16207', trim: '#fff7cc', cage: '#713f12', rim: '#fde68a', helmet: '#fbbf24' }, pattern: 'shine' }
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
    stage: 1, stageMax: 1, stageStars: {}, stageBest: {}, stageClears: {},
    // v2.2.0: 40 etap düzeni (stageVer 2), açılmış biyomlar (eski kayıttan gelen / yıldızla açılan), Günün Etabı, Sonsuz Mod
    stageVer: 2, biomesOpen: [0],
    daily: { date: '', trialUsed: false, cleared: false, stage: 0, vehicle: '' },
    endless: { best: 0, runs: 0, totalKm: 0 }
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
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  if (a.stageVer === 2) {
    // v2.2.0 düzeni: 40 etap
    for (const st of APEX_STAGES) {
      const k = String(st.id);
      if (obj(a.stageStars)[k] != null) d.stageStars[k] = Math.floor(num(a.stageStars[k], 0, 7));
      if (obj(a.stageBest)[k] != null) d.stageBest[k] = Math.floor(num(a.stageBest[k], 0, st.len));
      if (obj(a.stageClears)[k] != null) d.stageClears[k] = Math.floor(num(a.stageClears[k], 0, 1e6));
    }
    d.stageMax = Math.max(1, Math.min(STAGE_COUNT, Math.floor(num(a.stageMax, 1, STAGE_COUNT)) || 1));
    const bo = Array.isArray(a.biomesOpen) ? a.biomesOpen.map((v) => Math.floor(Number(v))).filter((v) => v >= 0 && v < BIOME_COUNT) : [];
    d.biomesOpen = [...new Set([0, ...bo])].sort((x, y) => x - y);
    d.stage = Math.max(1, Math.min(STAGE_COUNT, Math.floor(num(a.stage, 1, STAGE_COUNT)) || 1));
  } else {
    // Eski 5 etaplı kayıt (v1.7.0–v2.1.0): 1 Vadi, 2 Çöl, 3 Kar, 4 Volkan, 5 Ay -> yeni biyom giriş etapları (1, 6, 11, 26, 36).
    // Yıldız / en iyi / bitirme birebir taşınır (toplam çift sayılmaz); eski açık etaplar o biyomları açık tutar.
    const oldMax = Math.max(1, Math.min(5, Math.floor(num(a.stageMax, 1, 5)) || 1));
    for (let o = 1; o <= 5; o++) {
      const n = LEGACY_STAGE_MAP[o], st = getStage(n), k = String(o), nk = String(n);
      if (obj(a.stageStars)[k] != null) d.stageStars[nk] = Math.floor(num(a.stageStars[k], 0, 7));
      if (obj(a.stageBest)[k] != null) d.stageBest[nk] = Math.floor(num(a.stageBest[k], 0, st.len));
      if (obj(a.stageClears)[k] != null) d.stageClears[nk] = Math.floor(num(a.stageClears[k], 0, 1e6));
    }
    d.biomesOpen = [...new Set(Array.from({ length: oldMax }, (_, i) => biomeOf(LEGACY_STAGE_MAP[i + 1])))].sort((x, y) => x - y);
    d.stageMax = d.stageClears['1'] > 0 ? 2 : 1;      // Yeşil Vadi içinde doğrusal ilerleme
    const os = Math.max(1, Math.min(oldMax, Math.floor(num(a.stage, 1, 5)) || 1));
    d.stage = LEGACY_STAGE_MAP[os];
  }
  if (!stageOpenIn(d, d.stage)) d.stage = 1;
  const dl = obj(a.daily), dOk = /^\d{4}-\d{2}-\d{2}$/.test(String(dl.date || ''));
  d.daily = { date: dOk ? String(dl.date) : '', trialUsed: dOk && dl.trialUsed === true, cleared: dOk && dl.cleared === true,
    stage: dOk && Number(dl.stage) >= 1 && Number(dl.stage) <= STAGE_COUNT ? Math.floor(Number(dl.stage)) : 0,
    vehicle: dOk && VEHICLE_IDS.includes(dl.vehicle) ? dl.vehicle : '' };
  const en = obj(a.endless);
  d.endless = { best: Math.floor(num(en.best, 0, 1e6)), runs: Math.floor(num(en.runs, 0, 1e9)), totalKm: Math.floor(num(en.totalKm, 0, 1e9)) };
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
/* ---- v1.6.1 {i:clapper-board} Kilitli araç test sürüşü (1 tur; kayıtlı araç değişmez) ---- */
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
    levels: { engine: e, susp: s, tires: t, fuel: f, tireSize: z, rollCage: L('rollCage'), nitro: L('nitro') }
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

/* ---------------- v1.7.0 / v2.2.0 Etap mantığı ---------------- */
const clearedIn = (a, id) => (Number(a.stageClears?.[String(id)]) || 0) > 0;
const totalStarsIn = (a) => Object.values(a.stageStars || {}).reduce((s, m) => s + starCount(Number(m) || 0), 0);
/** Biyom açık mı: ilk biyom / önceki biyom finali bitti / kayıttan (eski düzen) açık / önceki biyom açık + toplam yıldız eşiği. */
function biomeOpenIn(a, b) {
  if (b <= 0) return true;
  if (b >= BIOME_COUNT) return false;
  if ((a.biomesOpen || []).includes(b)) return true;
  if (clearedIn(a, b * STAGES_PER_BIOME)) return true;        // önceki biyomun 5. etabı (Biyom Finali)
  if (a.stageMax >= b * STAGES_PER_BIOME + 1) return true;     // doğrusal ilerleme
  return biomeOpenIn(a, b - 1) && totalStarsIn(a) >= BIOME_STAR_REQ[b];
}
function stageOpenIn(a, id) {
  id = Number(id);
  if (!(id >= 1 && id <= STAGE_COUNT)) return false;
  if (id <= a.stageMax) return true;
  const b = biomeOf(id);
  if (!biomeOpenIn(a, b)) return false;
  return stageK(id) === 1 || clearedIn(a, id - 1);
}
export const biomeUnlocked = (b) => biomeOpenIn(apexState(), b);
export const stageUnlocked = (id) => stageOpenIn(apexState(), id);
export const totalStars = () => totalStarsIn(apexState());
/** Biyom ilerlemesi: { open, cleared (0..5), stars (0..15), need (yıldız eşiği) } */
export function biomeProgress(b) {
  const a = apexState();
  let cleared = 0, stars = 0;
  for (let k = 1; k <= STAGES_PER_BIOME; k++) { const id = b * STAGES_PER_BIOME + k; if (clearedIn(a, id)) cleared++; stars += starCount(Number(a.stageStars[String(id)]) || 0); }
  return { open: biomeOpenIn(a, b), cleared, stars, need: BIOME_STAR_REQ[b] };
}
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
  if (st.id === a.stageMax && st.id < STAGE_COUNT) a.stageMax = st.id + 1;
  if (st.id < STAGE_COUNT && first && stageOpenIn(a, st.id + 1)) unlocked = getStage(st.id + 1); // ilk bitirişte sıradaki etap
  if (unlocked) { a.stage = unlocked.id; const bo = Array.isArray(a.biomesOpen) ? a.biomesOpen : [0]; if (unlocked.k === 1 && !bo.includes(unlocked.biome)) a.biomesOpen = [...bo, unlocked.biome].sort((x, y) => x - y); }
  const gold = (first ? st.gold : Math.round(st.gold * 0.25 / 10) * 10) + newStars * 50;
  return { mask, stars: starCount(mask), newStars, first, gold, unlocked };
}
/** Yakıt bidonu temel aralığı (m): araç deposu ve etaba göre ~145–195 m. */
export function fuelGapM(fuelCap, stageId) {
  // v1.9.0: ileri etaplarda bidonlar daha seyrek (yakıt gerilimi), bant aynı: 145–195 m
  // v2.2.0: 40 etaba yayıldı (etap başına ~1.28 m)
  return Math.max(145, Math.min(195, 145 + (fuelCap - 40) * 1.3 + ((Number(stageId) - 1) * 50) / 39));
}

/** v1.7.0: son Apex turunun sonucu ('finish' | 'crash' | 'flip' | 'fuel') — tur sonu ekranı ("↻ Tekrar Başla") için. */
let lastOutcome = null;
export const lastApexOutcome = () => lastOutcome;
export function setLastApexOutcome(r) { lastOutcome = r; }

/* ---------------- v2.2.0 Günün Etabı ----------------
   Yerel tarih (YYYY-MM-DD) -> FNV-1a özeti. Gün içindeki ilk bakışta açık etaplar arasından etap + (kilitli araç varsa)
   1 ücretsiz deneme aracı seçilir ve o gün için kayda sabitlenir (gün içinde ilerleme değişse de seçim değişmez).
   Deneme aracı yalnız opts.vehicle olarak sürülür: kayıtlı a.vehicle / a.owned ASLA değişmez. Tamamlayınca bitirme
   altını bir kez daha verilir (2x), gün başına tek sefer (daily.cleared). */
export function localDateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function dateHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** Saf seçim (test): verilen tarih + açık etap listesi + sahip olunan araçlar. */
export function dailyChoice(date, openIds, owned) {
  const h = dateHash('apex-daily|' + date);
  const ids = openIds.length ? openIds : [1];
  const locked = VEHICLE_IDS.filter((v) => !owned.includes(v));
  const pool = locked.length ? locked : VEHICLE_IDS.filter((v) => owned.includes(v));
  const vehicle = pool[(h >>> 7) % pool.length] || 'buggy';
  return { stage: ids[h % ids.length], vehicle, trial: locked.length > 0 };
}
/** Bugünün etabı (ilk çağrıda kayda sabitlenir). */
export function dailyInfo(date = localDateKey()) {
  const a = apexState();
  if (!a.daily || typeof a.daily !== 'object') a.daily = { date: '', trialUsed: false, cleared: false, stage: 0, vehicle: '' };
  const dl = a.daily;
  if (dl.date !== date || !dl.stage || !VEHICLE_IDS.includes(dl.vehicle)) {
    const open = APEX_STAGES.filter((st) => stageOpenIn(a, st.id)).map((st) => st.id);
    const c = dailyChoice(date, open, a.owned);
    a.daily = { date, trialUsed: false, cleared: false, stage: c.stage, vehicle: c.vehicle };
  }
  const d = a.daily;
  const trial = !a.owned.includes(d.vehicle); // sahip olunca (gün içinde satın alındıysa) deneme değil, kendi aracı
  return { date: d.date, stage: getStage(d.stage), vehicle: getVehicle(d.vehicle), trial, trialUsed: d.trialUsed, cleared: d.cleared, canTrial: trial && !d.trialUsed };
}
/** Ücretsiz deneme hakkını harca (gün başına 1). Dönüş: sürülecek araç id'si veya null. */
export function useDailyTrial(date = localDateKey()) {
  const inf = dailyInfo(date);
  if (!inf.canTrial) return null;
  apexState().daily.trialUsed = true;
  return inf.vehicle.id;
}
/** Günün Etabı bitti: ilk kez ise ek altın (= bitirme altını, toplam 2x). */
export function claimDaily(stageId, gold, date = localDateKey()) {
  const inf = dailyInfo(date);
  if (inf.cleared || inf.stage.id !== Number(stageId)) return 0;
  apexState().daily.cleared = true;
  return Math.max(0, Math.round(Number(gold) || 0));
}

/* ---------------- v2.2.0 Sonsuz Mod ---------------- */
export const ENDLESS_BIOME_M = 500;        // her ~500 m'de biyom değişir
export const ENDLESS_KM_BONUS = 150;       // her 1000 m eşiğinde km x 150 altın (koşu başına eşik başına 1 kez)
export const endlessBiomeAt = (m) => Math.floor(Math.max(0, m) / ENDLESS_BIOME_M) % BIOME_COUNT;
export function recordEndless(distM) {
  const a = apexState();
  if (!a.endless || typeof a.endless !== 'object') a.endless = { best: 0, runs: 0, totalKm: 0 };
  const e = a.endless, m = Math.max(0, Math.floor(Number(distM) || 0));
  const rec = m > e.best;
  e.best = Math.max(e.best, m); e.runs++; e.totalKm += Math.floor(m / 1000);
  return { best: e.best, record: rec };
}
