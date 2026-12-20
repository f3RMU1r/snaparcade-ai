/* SnapArcade AI — config/worlds.js
 * 5 Dünya x 10 Bölüm: dünya temaları, seviye şablon sabitleri (LEVEL_BLUEPRINTS), getBlueprint ve deterministik Mulberry32 PRNG.
 */
import { arenaParams } from './difficulty.js';
/* ---- SEVİYE SİSTEMİ (4 mod x 50 seviye) ---- */
export const LEVEL_MODES = ['platformer', 'arena', 'sky', 'smash'];
export const MAX_LEVEL = 50;
// Mulberry32: küçük, hızlı, tohumlanabilir PRNG. Aynı tohum => aynı sayı dizisi.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Deterministik üreteç: seed = modeHash + level * 9973 (aynı seviye hep aynı, ardışık seviyeler belirgin farklı)
export function modeHash(mode) {
  let h = 2166136261;
  for (const ch of String(mode)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function levelRng(mode, level, salt = 0) {
  return mulberry32((modeHash(mode) + level * 9973 + salt * 7919) >>> 0);
}
export function rngShuffle(rng, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/* =========================================================================
   5 DÜNYA x 10 BÖLÜM: tema ve bölüm planları (düzenlemesi kolay veri tabloları)
   ========================================================================= */
export const WORLDS = [
  { id: 1, name: 'Neon Şehir', emoji: '{i:night-with-stars}', from: 1, to: 10, fx: null,
    rule: 'Standart fizik',
    pal: { bg0: '#070914', bg1: '#1b1446', ground0: '#0e7490', ground1: '#082f49', a: '#00f5d4', b: '#ff2e93', c: '#38bdf8', tint0: 'rgba(139,92,246,0.14)', tint1: 'rgba(0,245,212,0.06)', head: 'from-cyan-500 to-fuchsia-600' },
    phys: { gravity: 1, tempo: 1, slip: 0 } },
  { id: 2, name: 'Kızıl Volkan', emoji: '{i:volcano}', from: 11, to: 20, fx: 'ember',
    rule: 'Hızlı tempo, ısı ve alev tuzakları',
    pal: { bg0: '#140303', bg1: '#4a0d0d', ground0: '#7c2d12', ground1: '#2a0a04', a: '#ff6b1a', b: '#ef4444', c: '#ffd166', tint0: 'rgba(239,68,68,0.16)', tint1: 'rgba(255,107,26,0.10)', head: 'from-red-600 to-orange-500' },
    phys: { gravity: 1, tempo: 1.15, slip: 0 } },
  { id: 3, name: 'Buzul Laboratuvarı', emoji: '{i:ice}', from: 21, to: 30, fx: 'snow',
    rule: 'Buzda hafif kayma, kırılgan bloklar',
    pal: { bg0: '#06121f', bg1: '#1e3a5f', ground0: '#bae6fd', ground1: '#38bdf8', a: '#7dd3fc', b: '#e0f2fe', c: '#a5f3fc', tint0: 'rgba(186,230,253,0.12)', tint1: 'rgba(56,189,248,0.08)', head: 'from-sky-400 to-cyan-200' },
    phys: { gravity: 1, tempo: 1.05, slip: 0.9 } },
  { id: 4, name: 'Zehirli Orman', emoji: '{i:mushroom}', from: 31, to: 40, fx: 'spore',
    rule: 'Rüzgâr, hareketli engeller, dinamik kalkanlar',
    pal: { bg0: '#03120a', bg1: '#2a0f3d', ground0: '#047857', ground1: '#1e0b2b', a: '#10b981', b: '#a855f7', c: '#84cc16', tint0: 'rgba(168,85,247,0.16)', tint1: 'rgba(16,185,129,0.10)', head: 'from-emerald-500 to-purple-600' },
    phys: { gravity: 1, tempo: 1.1, slip: 0 } },
  { id: 5, name: 'Kozmik Çekirdek', emoji: '{i:milky-way}', from: 41, to: 50, fx: 'stars',
    rule: 'Düşük yerçekimi, portallar, hibrit zorluk',
    pal: { bg0: '#02030a', bg1: '#2e1065', ground0: '#6d28d9', ground1: '#1e1b4b', a: '#ffd166', b: '#a855f7', c: '#f472b6', tint0: 'rgba(168,85,247,0.18)', tint1: 'rgba(255,209,102,0.08)', head: 'from-amber-400 to-purple-600' },
    phys: { gravity: 0.82, tempo: 1.15, slip: 0 } }
];
export const worldOf = (level) => WORLDS[Math.min(4, Math.floor((clampLevel(level) - 1) / 10))];
export const LEVEL_BLUEPRINTS = {
  platformer: {
    layouts: { zigzag: 'ZİKZAK KULE', twin: 'İKİZ SÜTUN', stairs: 'MERDİVEN KOŞUSU', islands: 'ADA ATLAMA', elevator: 'MERKEZİ ASANSÖR', chimney: 'DAR BACA', bridge: 'KÖPRÜ GEÇİDİ', boss: 'BOSS TIRMANIŞI' },
    unlocks: { spikes: 2, trampoline: 4, moving: 6, fragile: 9, lasers: 13, teleport: 18 },
    names: { spikes: 'Kırmızı diken tuzakları', trampoline: 'Yeşil trambolinler', moving: 'Hareketli neon platformlar', fragile: 'Kaybolan kırılgan platformlar', lasers: 'Açılıp kapanan lazer bariyerleri', teleport: 'Işınlanma portalları (mavi {i:left-right-arrow} turuncu)' },
    intro: { 2: 'DİKEN TARLASI', 4: 'YAY SIÇRAYIŞI', 6: 'HAREKETLİ RAYLAR', 9: 'KIRILGAN ZEMİN', 13: 'LAZER GEÇİDİ', 18: 'IŞINLANMA AĞI' }
  },
  smash: {
    templates: { tower: 'TEK KULE', pyramid: 'PİRAMİT', twin: 'İKİZ HİSAR', bridge: 'ASMA KÖPRÜ', bunker: 'ZIRHLI SIĞINAK', stairs: 'MERDİVEN KALE', roofhouse: 'ÇATI KALKANLI EV', tntdepot: 'TNT ZİNCİR DEPOSU', pillars: 'YÜKSEK SÜTUNLAR', maze: 'LABİRENT DUVAR', floating: 'UÇAN PLATFORM KALESİ', bosscastle: 'DEV BOSS ŞATOSU' },
    unlocks: { stone: 5, steel: 11, bumper: 16, ice: 21, shield: 25 },
    names: { stone: 'Taş bloklar (4 HP)', steel: 'Kırılmaz çelik kirişler: üstten aşırt', bumper: 'Sekme tamponları', ice: 'Buz blokları: kırılınca kayıp hasar verir', shield: 'Kalenin önünde gezen kalkan' },
    intro: { 5: 'TAŞ DUVARLAR', 11: 'ÇELİK KİRİŞLER', 16: 'SEKME TAMPONU', 21: 'BUZ KALESİ', 25: 'HAREKETLİ KALKAN' }
  },
  arena: {
    enemies: {
      grunt: { name: 'Trafik', unlock: 1, rule: '4 şeritli otoyolda makas at, Turbo doldur ve TİTAN TIR\'ı devir' },
      runner: { name: 'Barikat', unlock: 2, rule: 'YENİ: Kırılabilir Yol Barikatları (Silah veya Turbo ile dağıt)' },
      tank: { name: 'Polis', unlock: 3, rule: 'YENİ: Hızlı Çakarlı Polis Araçları' },
      shooter: { name: 'Konvoy', unlock: 7, rule: 'YENİ: Yoğun Tır & Taksi Konvoyları' },
      bomber: { name: 'Aşırı Hız', unlock: 12, rule: 'YENİ: Aşırı Hızlı Şerit Değiştiren Trafik' }
    },
    bosses: ['TİTAN Zırhlı Tır', '6x6 SWAT Müdahale', 'Saldırı Helikopteri', 'Zırhlı TİTAN Konvoyu', 'SWAT & Hava Desteği'],
    titles: ['GÜNEŞLİ OTOBAN', 'ALACAKARANLIK', 'TOZLU ÇÖL', 'YAĞMURLU GECE', 'KARLI GEÇİT'],
    intro: { 2: 'BARİKAT HATTI', 3: 'POLİS TAKİBİ', 7: 'AĞIR KONVOY', 12: 'TURBO FIRTINA' }
  },
  sky: {
    patterns: ['Enerji küreleri + kavisli halka dizileri', 'Devriye dronları + alev sütunları', 'Dar lazer kapıları', 'Meteor yağmuru + rüzgâr bölgeleri', 'Uyarılı lazer ışınları + karışık dalgalar'],
    bosses: ['Tekli atış', "3'lü yelpaze", 'Çift lazer', 'Kalkanlı çekirdek', 'Mermi yağmuru'],
    titles: ['NEON HALKALAR', 'ALEV KORİDORU', 'LAZER KAPILARI', 'METEOR FIRTINASI', 'KOZMİK IŞINLAR']
  }
};
// Bir modun bir seviyesi için bölüm planı: dünya, başlık, şablon ve kural özeti
export function getBlueprint(mode, level) {
  const L = clampLevel(level);
  const world = worldOf(L);
  const chapter = ((L - 1) % 10) + 1;
  const boss = L % 5 === 0;
  const bp = LEVEL_BLUEPRINTS[mode];
  const wr = levelRng(mode + ':world', world.id); // dünya içi sıralama
  const fresh = (unlocks) => Object.keys(unlocks).filter((k) => unlocks[k] === L);
  const active = (unlocks) => Object.keys(unlocks).filter((k) => L >= unlocks[k]);
  const out = { mode, level: L, world, chapter, boss, rules: [] };
  if (mode === 'platformer') {
    const pool = ['zigzag', 'twin', 'stairs', 'islands', 'bridge', 'chimney'].concat(L >= 6 ? ['elevator'] : []);
    const order = rngShuffle(wr, pool);
    out.layout = boss ? 'boss' : order[(chapter - 1) % order.length];
    out.mirror = L % 2 === 0;
    out.mechanics = active(bp.unlocks);
    out.title = bp.intro[L] || bp.layouts[out.layout];
    out.rules = fresh(bp.unlocks).map((k) => `YENİ: ${bp.names[k]}`);
    if (boss) out.rules.push('{i:locked} Tüm yıldızları topla, portal açılsın');
    if (out.rules.length < 2) out.rules.push(world.rule);
  } else if (mode === 'smash') {
    const pool = ['tower', 'pyramid', 'twin', 'bridge', 'bunker', 'stairs', 'roofhouse', 'tntdepot', 'pillars', 'maze', 'floating'];
    const order = rngShuffle(wr, pool);
    out.template = boss ? 'bosscastle' : order[(chapter - 1 - Math.floor(chapter / 5)) % order.length];
    out.materials = active(bp.unlocks);
    out.title = bp.intro[L] || bp.templates[out.template];
    out.rules = fresh(bp.unlocks).map((k) => `YENİ: ${bp.names[k]}`);
    if (boss) out.rules.push('{i:crown} Merkezde 2 HP Boss hedef: ekstra ödül');
    if (out.rules.length < 2) out.rules.push(world.rule);
  } else if (mode === 'arena') {
    const E = bp.enemies;
    out.enemies = Object.keys(E).filter((k) => L >= E[k].unlock);
    out.waveTime = arenaParams(L).waveTime;                 // v1.9.0: 34..58 sn dalga
    out.elites = arenaParams(L).elites;                      // her 3 seviyede Elit Muhafız
    out.bossPattern = world.id - 1;
    out.mega = boss;
    out.pillars = (L * 7 + world.id * 3) % 5;              // 0..4 sütun engeli
    out.title = bp.intro[L] || (boss ? `MEGA BOSS — ${bp.bosses[world.id - 1].toLocaleUpperCase('tr')}` : `${bp.titles[world.id - 1]} ${chapter}`);
    const fresh = Object.keys(E).filter((k) => E[k].unlock === L);
    out.rules = [fresh.length ? E[fresh[0]].rule : `Makas at, Turbo doldur ve hedef mesafeye ulaş`, `${boss ? '{i:crown} Mega ' : ''}Boss: ${bp.bosses[world.id - 1]}`];
    if (out.elites) out.rules.push(`{i:high-voltage} Yakın geçişlerle Turbo ve cephane doldur`);
  } else if (mode === 'sky') {
    out.pattern = world.id - 1;
    out.title = bp.titles[world.id - 1];
    out.rules = [bp.patterns[world.id - 1], `Boss: ${bp.bosses[world.id - 1]}`];
  }
  return out;
}
export const clampLevel = (n, max = MAX_LEVEL) => Math.max(1, Math.min(max, Math.floor(Number(n) || 1)));
export const isBossLevel = (lv) => lv % 5 === 0;
