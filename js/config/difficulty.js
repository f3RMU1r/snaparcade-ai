/* SnapArcade AI — config/difficulty.js (v1.9.0)
 * Tüm oyunların seviye atlama ve zorluk eğrisi TEK yerde. Oyunlar parametrelerini buradan okur; testler ve
 * denge raporu aynı fonksiyonları (yeni) ve LEGACY tablosunu (v1.8.0 değerleri) karşılaştırır.
 *
 * İlerleme eğrisi: doğrusal artış yerine kademeli üstel büyüme. Temel adım GROW = x1.30 (her 5 seviyede bir kat;
 * seviye başına ≈ x1.054). Tek bir oyun içindeki "seviye atlama" eşikleri (Hayatta Kalma XP'si, kahraman XP'si)
 * seviye başına doğrudan x1.28–x1.30 büyür. Üst seviyelerde sınırlar (cap) imkânsız duvar oluşmasını engeller.
 * Kural: yeni değer her seviyede eski değerden daha zorlayıcıdır (testle doğrulanır), ama ulaşılabilirlik/geçilebilirlik
 * fiziksel menzil hesaplarıyla korunur (platformerEnvelope, SKY_MIN_GAP, Sapan çözücüsü).
 */
export const GROW = 1.3;
const clampL = (L) => Math.max(1, Math.min(50, Math.floor(Number(L) || 1)));
/** Kademeli üstel çarpan: 1.3^((L-1)/every). */
export const grow = (L, every = 5, rate = GROW) => Math.pow(rate, (clampL(L) - 1) / every);

/* ---------------- Genel ilerleme ---------------- */
/** Seviye tamamlama altını (altın çarpanından geçer). Boss bölümleri x2. */
export function levelGold(L, boss = false) {
  return Math.round(12 * grow(L, 5)) * (boss ? 2 : 1);
}
/** Kahraman kartı seviye atlama XP'si: eski lvl*100 (doğrusal) -> 185 * 1.3^(lvl-1), Sv.10 sonrası +400/seviye. */
export function heroXpNeed(lvl) {
  const n = Math.max(1, Math.floor(Number(lvl) || 1));
  if (n <= 10) return Math.round(185 * Math.pow(1.3, n - 1));
  return Math.round(185 * Math.pow(1.3, 9)) + (n - 10) * 400;
}
export const legacyHeroXpNeed = (lvl) => Math.max(1, Math.floor(Number(lvl) || 1)) * 100;

/* ---------------- Fotoğraf Parkuru ---------------- */
// Oyuncu fiziği (platformer.js ile aynı sabitler): zıplama hızları, yerçekimi, koşu
export const PLAT_PHYS = { G: 1250, JUMP1: 520, JUMP2: 460, RUN: 290, TRAMP_V: 780, PW: 38,
  MAX_UP: 115, MAX_UP_TRAMP: 220, MAX_GAP_UP: 165, MAX_GAP_DOWN: 240 };
/**
 * Fiziksel zıplama zarfı: çift zıplama (ikincisi birincinin tepesinde) ile ulaşılan en yüksek nokta ve
 * dy yüksekliğindeki bir platforma inerken kat edilebilen en geniş yatay boşluk (koşu hızı x havada kalma süresi).
 */
/** v2.4.2 Parkur adillik: tek zıplama güvenli payı (erişimin %78'i) ve bu payla tasarlanan ilk bölümler. */
export const PLAT_SAFE = 0.78;
export const PLAT_EASY_L = 10;
export function platformerEnvelope(gravMul = 1) {
  const G = PLAT_PHYS.G * gravMul, { JUMP1: v1, JUMP2: v2, RUN } = PLAT_PHYS;
  const h1 = (v1 * v1) / (2 * G), h2 = (v2 * v2) / (2 * G), t1 = v1 / G;
  const maxH = h1 + h2;
  /** dy yukarıdaki kenara inişte yatay menzil (px). */
  const gapAt = (dy) => {
    if (dy > maxH) return -1;
    // ikinci zıplama tepeden: t1 sonra h1'de, v2 ile; y(t)=h1+v2*t-G t²/2 = dy (iniş kökü)
    const a = G / 2, b = -v2, c = dy - h1;
    const disc = b * b - 4 * a * c;
    const tDown = (-b + Math.sqrt(Math.max(0, disc))) / (2 * a);
    return RUN * (t1 + tDown);
  };
  /** v2.4.2 tek zıplama: dy yüksekliğindeki kenara inişte yatay menzil (px); dy > h1 ise -1. */
  const singleAt = (dy) => {
    if (dy > h1) return -1;
    return RUN * ((v1 + Math.sqrt(Math.max(0, v1 * v1 - 2 * G * Math.max(0, dy)))) / G);
  };
  return { maxH, h1, h2, gapAt, singleAt, tramp: (PLAT_PHYS.TRAMP_V ** 2) / (2 * G) };
}
export function platformerParams(L, tempo = 1) {
  L = clampL(L);
  const keyNeed = Math.ceil(2 * grow(L, 5));                 // portal için gereken yıldız: 2, 3, 4 ... (x1.3 / 5 sv.)
  return {
    keyStars: keyNeed,
    // v2.4.2 kat aralığı: tek zıplama tepesi ~108 px. Sv.1-10 rahat tek zıplama (82 px = %76), sonra yavaşça artar
    // (çift zıplama gerektiren katlar; en fazla 96 px = çift zıplama zarfının %50'si). Eski: 108 -> 92 px (ilk bölümler en zoru).
    tierStep: L <= PLAT_EASY_L ? 82 : Math.min(96, 86 + (L - PLAT_EASY_L) * 0.25),
    widthK: Math.max(0.72, 1 - (L - 1) * 0.006),              // dar platformlar
    enemies: Math.min(6, (L >= 2 ? 2 : 1) + Math.floor((L + 2) / 9)),
    enemySpeed: Math.min(215, (90 + L * 2.7) * tempo),
    spikes: Math.min(5, 1 + Math.floor(L / 8)),
    fragile: L >= 9 ? Math.min(4, 1 + Math.floor((L - 9) / 8)) : 0,
    lasers: L >= 13 ? Math.min(4, 1 + Math.floor((L - 13) / 9)) : 0,
    laserPeriod: (3.4 - Math.min(0.8, Math.max(0, L - 13) * 0.02)) / tempo,
    movers: L >= 6 ? (L >= 28 ? 3 : L >= 12 ? 2 : 1) : 0,
    moverSpeed: Math.min(140, (60 + L * 1.5) * tempo),
    stormBase: Math.min((18.5 + L * 0.72) * tempo, 40)
  };
}

/* ---------------- Siber Hayatta Kalma ---------------- */
export function arenaParams(L) {
  L = clampL(L);
  return {
    killGoal: Math.min(240, Math.round(46 * grow(L, 6))),
    waveTime: 34 + Math.round(((L - 1) / 49) * 24),
    hpScale: 1.05 + (L - 1) * 0.055,
    spdMul: 1 + Math.min(0.32, L * 0.0065),
    dmgMul: 1 + L * 0.01,
    spawnBase: 0.94 - L * 0.0068, spawnMin: 0.26, spawnProg: 0.32,
    groupP: 0.18 + L * 0.007,
    eliteP: L >= 4 ? Math.min(0.12, 0.03 + L * 0.0018) : 0,
    // her 3 seviyede bir Elit Muhafız (mini-boss); Sv.27+ iki tane
    elites: L >= 3 && L % 3 === 0 ? (L >= 27 ? 2 : 1) : 0,
    eliteHp: 190 + L * 32,
    eliteGold: 10 + L * 2,
    bossHp: 280 + L * 46
  };
}
/** Hayatta Kalma oyun içi seviye atlama XP'si: eski 5+4n (doğrusal) -> 11 * 1.28^(n-1). */
export const arenaXpNeed = (plvl) => Math.round(11 * Math.pow(1.28, Math.max(1, plvl) - 1));
export const legacyArenaXpNeed = (plvl) => 5 + Math.max(1, plvl) * 4;

/* ---------------- Gökyüzü ---------------- */
export const SKY_PLAYER_R = 22;
/** En dar geçit: oyuncu çapı (44) + iki yanda 34 px reaksiyon payı. */
export const SKY_MIN_GAP = 112;
export function skyParams(L, chapter = 1, tempo = 1) {
  L = clampL(L);
  return {
    targetDist: Math.min(2100, Math.round(280 * grow(L, 8) + 18 * L)),
    bossHp: 9 + Math.floor(L * 0.95),
    bossFire: Math.max(0.52, 1.05 - L * 0.011),
    hazardSpeed: Math.min(470, (270 + Math.min(190, L * 3.8)) * tempo),
    spawnEvery: Math.max(0.44, 0.8 - chapter * 0.022 - L * 0.0042),
    gateGap: Math.max(SKY_MIN_GAP, 150 - (L - 1) * 0.8),
    movingGate: L >= 6,           // geçit boşluğu dikeyde kayar (oyuncudan yavaş)
    gateAmp: Math.min(70, 30 + L), gateW: 1.1 + Math.min(0.5, L * 0.01),
    squeeze: L >= 8,              // tavandan + tabandan baskı yapan sütun çifti
    drop: L >= 14,                // tepeden uyarılı düşen küre
    pressEvery: Math.max(3, 7 - Math.floor(L / 9))   // her N dalgada bir baskı unsuru
  };
}

/* ---------------- Fizik Yıkım (Sapan) ---------------- */
export function smashParams(L) {
  L = clampL(L);
  return {
    targetsBase: Math.min(6, 2 + Math.floor((L + 2) / 8)),
    armored: L >= 6 ? Math.min(3, 1 + Math.floor((L - 6) / 12)) : 0,    // 2 HP zırhlı hedef
    movers: L >= 12 ? Math.min(2, 1 + Math.floor((L - 12) / 20)) : 0,    // kayan hedef
    reinP: L >= 4 ? Math.min(0.3, 0.1 + L * 0.004) : 0,                  // takviyeli blok (3 HP)
    layered: L >= 8,                                                     // çift katmanlı duvar
    shieldSpeed: Math.min(150, 64 + L * 1.6)
  };
}
/** Atış hakkı: hedef canı toplamına göre sıkı (eski: hedef x0.6 + 2, en az 4); engelli bölümde +1. 3..6 arası.
 *  Her bölümün bu hakla çözülebildiği phase12'deki fizik çözücüsüyle doğrulanır. */
export function smashShots(hpSum, obstructed, L) {
  return Math.max(3, Math.min(6, Math.ceil(hpSum * 0.55) + 1 + (obstructed ? 1 : 0) + (L >= 40 ? 1 : 0)));
}

/* ---------------- Apex Climb (etap başına) ----------------
   v2.2.0: 40 etap = 8 biyom x 5 etap. Her biyomda k=1..5 ilerledikçe yokuş genliği (amp), ardışık çukur/tümsek ritmi
   (rhythm), yakıt tüketimi (burn) ve bitirme altını (gold) artar; 5. etap "Biyom Finali" (altın x1.5).
   Adillik: arazi yükseklik alanında eğim kelepçesi var (maxDeg: ilk iki biyom 50°, sonrası 52°; phase12/15 tarar).
   mu: zemin tutuşu (Karlı Dağ düşük + buz yamaları; buzda bile en az tutuş korunur). */
export const APEX_BIOME_DIFF = [
  // amp0..amp1, rhythm0..rhythm1, mu, burn0..burn1, grav, maxDeg
  { amp: [0.58, 0.74], rhythm: [0.2, 0.42], mu: [1, 1], burn: [1, 1.1], grav: 1, maxDeg: 50 },        // Yeşil Vadi
  { amp: [0.72, 0.86], rhythm: [0.45, 0.6], mu: [0.94, 0.92], burn: [1.1, 1.2], grav: 1, maxDeg: 50 },// Çöl Kanyonu
  { amp: [0.82, 0.94], rhythm: [0.6, 0.75], mu: [0.74, 0.7], burn: [1.22, 1.3], grav: 1, maxDeg: 52 },// Karlı Dağ
  { amp: [0.8, 0.94], rhythm: [0.65, 0.8], mu: [0.9, 0.88], burn: [1.28, 1.36], grav: 1, maxDeg: 52 },// Bataklık & Orman
  { amp: [0.86, 0.98], rhythm: [0.72, 0.86], mu: [0.95, 0.93], burn: [1.32, 1.42], grav: 1, maxDeg: 52 },// Şantiye
  { amp: [0.98, 1.08], rhythm: [0.82, 0.92], mu: [0.9, 0.88], burn: [1.42, 1.55], grav: 1, maxDeg: 52 },// Volkanik Geçit
  { amp: [0.9, 1.0], rhythm: [0.8, 0.9], mu: [0.9, 0.88], burn: [1.45, 1.55], grav: 1, maxDeg: 52 },  // Antik Mağara
  { amp: [1.0, 1.1], rhythm: [0.9, 1.05], mu: [0.86, 0.84], burn: [1.48, 1.56], grav: 0.72, maxDeg: 48 } // Ay & Gece Otoyolu (düşük yerçekimi: uzun havada kalma -> yakıt biraz daha affedici)
];
const r2 = (v) => Math.round(v * 100) / 100;
const lerp = (a, k) => a[0] + (a[1] - a[0]) * k;
export const APEX_STAGE_N = 40;
/** id 1..40 -> zorluk / uzunluk / altın (deterministik). */
export function apexStageDiff(id) {
  const b = Math.floor((id - 1) / 5), k = (id - 1) % 5, f = k / 4, B = APEX_BIOME_DIFF[b];
  const final = k === 4;
  const len = Math.round((650 + ((id - 1) * 2000) / 39) / 50) * 50 + (final ? 50 : 0);   // 650 -> 2.650 (+50 finalde)
  const gold = Math.round(((260 + (id - 1) * 55) * (final ? 1.5 : 1)) / 10) * 10;          // 260 -> 2.400 (finalde x1.5)
  return { amp: r2(lerp(B.amp, f)), rhythm: r2(lerp(B.rhythm, f)), mu: r2(lerp(B.mu, f)), burn: r2(lerp(B.burn, f)),
    grav: B.grav, maxDeg: B.maxDeg, len, gold, final };
}
export const APEX_DIFF = Object.fromEntries(Array.from({ length: APEX_STAGE_N }, (_, i) => [i + 1, apexStageDiff(i + 1)]));

/* ---------------- v1.8.0 değerleri (karşılaştırma / rapor) ---------------- */
export const LEGACY = {
  platformer: (L, tempo = 1) => ({
    keyStars: 0, tierStep: 108, widthK: 1,
    enemies: Math.min(4, (L >= 2 ? 2 : 1) + Math.floor(L / 15)), enemySpeed: Math.min(190, (80 + L * 2.2) * tempo),
    spikes: Math.min(4, 1 + Math.floor(L / 12)), fragile: L >= 9 ? Math.min(3, 1 + Math.floor((L - 9) / 14)) : 0,
    lasers: L >= 13 ? Math.min(3, 1 + Math.floor((L - 13) / 14)) : 0, movers: L >= 6 ? (L >= 20 ? 2 : 1) : 0,
    moverSpeed: Math.min(120, (55 + L * 1.2) * tempo), stormBase: Math.min((16 + L * 0.6) * tempo, 34)
  }),
  arena: (L) => ({ killGoal: 35 + L * 3, waveTime: 30 + Math.round(((L - 1) / 49) * 20), hpScale: 1 + (L - 1) * 0.045,
    spdMul: 1 + Math.min(0.25, L * 0.005), elites: 0, bossHp: 260 + L * 40 }),
  sky: (L, chapter = 1, tempo = 1) => ({ targetDist: 220 + L * 25, bossHp: 8 + Math.floor(L * 0.8), bossFire: Math.max(0.6, 1.1 - L * 0.01),
    hazardSpeed: Math.min(440, (260 + Math.min(160, L * 3.2)) * tempo), spawnEvery: Math.max(0.5, 0.82 - chapter * 0.02 - L * 0.003), gateGap: 150 }),
  smash: (L) => ({ targetsBase: Math.min(6, 2 + Math.floor((L - 1) / 10)), armored: 0, movers: 0 }),
  smashShots: (targets, obstructed) => Math.max(4, Math.min(6, Math.ceil(targets * 0.6) + 2 + (obstructed ? 1 : 0))),
  apex: { 1: { amp: 0.55, mu: 1, gold: 250 }, 2: { amp: 0.7, mu: 0.97, gold: 350 }, 3: { amp: 0.85, mu: 0.78, gold: 450 }, 4: { amp: 1, mu: 1.02, gold: 600 }, 5: { amp: 0.95, mu: 1, gold: 800 } },
  levelGold: () => 0
};
