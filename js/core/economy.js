/* SnapArcade AI — core/economy.js
 * Çevrimdışı ekonomi: Altın ({i:coin}) harcama noktaları ve Yıldız ({i:star}) Ödül Yolu.
 *  - Kalıcı Yükseltmeler (Lv.0-5): güçlendirme süresi, kombo penceresi, ateş dalgası süresi, altın çarpanı
 *    -> loadout.js üzerinden run.js'e GERÇEK etki eder
 *  - Kapsüller: Standart / Nadir -> rastgele ekipman kartı veya Füzyon Çekirdeği
 *  - Kart Güç yükseltmesi (Güç 1 -> 5): kartın oyun içi pasif bonusu güçlenir
 *  - Temalar: CSS değişkenleri + juice.js renk paleti (çalışma anında 0 maliyet)
 *  - Ödül Yolu: toplam yıldıza göre 8 basamak (altın, unvan, kart, kapsül, özel tema)
 * Tüm fiyatlar oyunun gerçek kazancına göre: bir galibiyet ~60-120 {i:coin}, başlangıç 150 {i:coin}.
 */
import { LEVEL_MODES } from '../config/worlds.js';
import { Juice } from './juice.js';
import { state } from './state.js';
import { drawIcon, iconIdsIn } from '../ui/icons.js';

/* ---------------- Kalıcı yükseltmeler ---------------- */
export const UPG_MAX = 5;
export const UPG_COST = [180, 420, 850, 1500, 2400]; // Lv.n -> Lv.n+1
export const UPGRADES = [
  { id: 'powerDur', icon: '{i:stopwatch}', name: 'Güçlendirme Süresi', per: '+%15 güç süresi', fx: (lv) => `+%${lv * 15} süre` },
  { id: 'comboWin', icon: '{i:link}', name: 'Kombo Koruma Penceresi', per: '+0.35 sn kombo süresi', fx: (lv) => `+${(lv * 0.35).toFixed(2)} sn` },
  { id: 'feverDur', icon: '{i:fire}', name: 'Ateş Dalgası Süresi', per: '+1 sn ateş dalgası', fx: (lv) => `${6 + lv} sn` },
  { id: 'goldMul', icon: '{i:coin}', name: 'Altın Çarpanı', per: '+%12 altın', fx: (lv) => `x${(1 + lv * 0.12).toFixed(2)}` }
];
export const upgradeLevel = (id) => Math.max(0, Math.min(UPG_MAX, Math.floor(Number(state.upgrades?.[id]) || 0)));
export const upgradeCost = (id) => { const lv = upgradeLevel(id); return lv >= UPG_MAX ? null : UPG_COST[lv]; };
/** Kalıcı yükseltmelerin oyun içi etkileri (loadout.js -> run.js). */
export function upgradeEffects() {
  return {
    powerDurMul: +(1 + upgradeLevel('powerDur') * 0.15).toFixed(2),
    comboBonus: +(upgradeLevel('comboWin') * 0.35).toFixed(2),
    feverBonus: upgradeLevel('feverDur'),
    goldMul: +(1 + upgradeLevel('goldMul') * 0.12).toFixed(2)
  };
}
export function buyUpgradeCore(id) {
  if (!UPGRADES.some((u) => u.id === id)) return { ok: false, reason: 'yok' };
  const cost = upgradeCost(id);
  if (cost == null) return { ok: false, reason: 'maks' };
  if (state.gold < cost) return { ok: false, reason: 'altin', need: cost - state.gold };
  state.gold -= cost;
  state.upgrades[id] = upgradeLevel(id) + 1;
  return { ok: true, level: state.upgrades[id], cost };
}

/* ---------------- Kart Güç yükseltmesi (Güç 1 -> 5) ---------------- */
export const CARD_UPG_MAX = 5;
const CARD_UPG_BASE = [0, 0, 160, 380, 750, 1300]; // hedef seviye -> taban fiyat
const RARITY_MUL = { 'NADİR': 1, 'EPİK': 1.2, 'EFSANEVİ': 1.45, 'MİTİK': 1.7 };
export const cardUpg = (c) => Math.max(1, Math.min(CARD_UPG_MAX, Math.floor(Number(c?.upg) || 1)));
export function cardUpgradeCost(c) {
  const lv = cardUpg(c);
  if (!c || lv >= CARD_UPG_MAX) return null;
  return Math.round(CARD_UPG_BASE[lv + 1] * (RARITY_MUL[c.rarity] || 1) / 10) * 10;
}
/** Kartın Güç seviyesinin oyundaki etkisi (kısa metin). */
export function cardBonusText(c, lv = cardUpg(c)) {
  if (!c) return '';
  if (c.role === 'weapon') return `Skor +%${(lv - 1) * 4}`;
  if (c.role === 'map') return `Mıknatıs +%${(lv - 1) * 6} • Altın +%${(lv - 1) * 3}`;
  return lv >= 4 ? 'Ek kalkan +1 • istatistik +' + (lv - 1) * 2 : `İstatistik +${(lv - 1) * 2}` + (lv < 4 ? ' (Güç 4: ek kalkan)' : '');
}
export function upgradeCardCore(id) {
  const c = state.cards.find((x) => x.id === id);
  if (!c) return { ok: false, reason: 'yok' };
  const cost = cardUpgradeCost(c);
  if (cost == null) return { ok: false, reason: 'maks' };
  if (state.gold < cost) return { ok: false, reason: 'altin', need: cost - state.gold };
  state.gold -= cost;
  c.upg = cardUpg(c) + 1;
  if (c.role === 'hero') { c.atk = Math.min(99, c.atk + 2); c.def = Math.min(99, c.def + 2); c.spd = Math.min(99, c.spd + 2); }
  return { ok: true, card: c, level: c.upg, cost };
}

/* ---------------- Kapsüller ---------------- */
export const CAPSULES = {
  std: { id: 'std', icon: '{i:blue-square}', name: 'Standart Kapsül', cost: 300, odds: [['NADİR', 0.65], ['EPİK', 0.3], ['EFSANEVİ', 0.05]], core: 0.25, cores: 1,
    desc: 'Nadir/Epik kart, şanslıysan Efsanevi • %25 Füzyon Çekirdeği' },
  rare: { id: 'rare', icon: '{i:purple-square}', name: 'Nadir Kapsül', cost: 1200, odds: [['EPİK', 0.55], ['EFSANEVİ', 0.37], ['MİTİK', 0.08]], core: 0.2, cores: 2,
    desc: 'Epik ve üstü garanti • %8 Mitik • %20 2x Füzyon Çekirdeği' }
};
const HEROES = [
  ['Robo Tilki', '{i:fox}', '{i:high-voltage} Siber', 'Kuyruk Lazeri'], ['Pikselli Ejder', '{i:dragon}', '{i:fire} Alev', '8-Bit Nefes'], ['Kuantum Baykuş', '{i:owl}', '{i:milky-way} Kozmik', 'Gece Görüşü'],
  ['Turbo Ahtapot', '{i:octopus}', '{i:droplet} Su', 'Sekiz Kol Kombosu'], ['Neon Ninja', '{i:ninja}', '{i:tornado} Fırtına', 'Gölge Adımı'], ['Lav Golemi', '{i:moai}', '{i:fire} Alev', 'Magma Kalkanı'],
  ['Holo Kurt', '{i:wolf}', '{i:snowflake} Buz', 'Buz Ulumasi'], ['Mega Robot', '{i:robot}', '{i:high-voltage} Siber', 'Roket Yumruk']
];
const WEAPONS = [
  ['Plazma Kılıç', '{i:dagger}', 'Işın Kesiği'], ['Foton Tabanca', '{i:water-pistol}', 'Çift Atış'], ['Bumerang X', '{i:boomerang}', 'Geri Dönüş'],
  ['Şok Çekici', '{i:hammer}', 'Yer Sarsıntısı'], ['Yıldız Asası', '{i:magic-wand}', 'Yıldız Yağmuru'], ['Neon Yay', '{i:bow-and-arrow}', 'Delici Ok']
];
const MAPS = [
  ['Lav Mağarası', '{i:volcano}', ['#2a0a0a', '#7c2d12'], '#fb923c'], ['Kristal Kule', '{i:cityscape}', ['#0c1a3a', '#1e3a8a'], '#7dd3fc'],
  ['Uzay İstasyonu', '{i:flying-saucer}', ['#0b0620', '#3b0764'], '#c084fc'], ['Tropik Ada', '{i:desert-island}', ['#062a2a', '#115e59'], '#5eead4']
];
const RARITY_COL = { 'NADİR': ['#0e7490', '#1d4ed8'], 'EPİK': ['#a21caf', '#6d28d9'], 'EFSANEVİ': ['#d97706', '#ea580c'], 'MİTİK': ['#0d9488', '#db2777'] };
const HERO_RANGE = { 'NADİR': [70, 80], 'EPİK': [78, 88], 'EFSANEVİ': [85, 94], 'MİTİK': [91, 99] };
const WEAPON_ATK = { 'NADİR': [20, 34], 'EPİK': [34, 55], 'EFSANEVİ': [55, 80], 'MİTİK': [80, 110] };

/** v2.5.0 kapsül kart sanatı ikonları (menüden sonra boşta / mağaza açılınca önyüklenir: kart üretimi eşzamanlı kalır). */
export function cardArtIcons() {
  const ids = [];
  for (const row of [...HEROES, ...WEAPONS, ...MAPS]) for (const id of iconIdsIn(row[1])) if (!ids.includes(id)) ids.push(id);
  return ids.concat(['star', 'world-map']);
}
const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const between = ([a, b], r = Math.random) => Math.round(a + r() * (b - a));
function rollRarity(odds, r = Math.random) {
  let x = r();
  for (const [name, p] of odds) { if (x < p) return name; x -= p; }
  return odds[odds.length - 1][0];
}

function drawIconSprite(emoji, rarity) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  const [a, b] = RARITY_COL[rarity] || RARITY_COL['NADİR'];
  const bg = g.createRadialGradient(128, 118, 10, 128, 128, 150);
  bg.addColorStop(0, a); bg.addColorStop(1, '#070914');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = b; g.lineWidth = 6; g.strokeRect(10, 10, 236, 236);
  // v2.5.0: emoji yazısı yerine yerel 3D ikon (CARD_ART_ICONS menü sonrası boşta önyüklenir; yüklenmediyse yıldız)
  if (!drawIcon(g, iconIdsIn(emoji)[0] || 'star', 128, 132, 168)) drawIcon(g, 'star', 128, 132, 150);
  return c.toDataURL('image/jpeg', 0.86);
}
// Harita kartı görseli: Parkur, harita fotoğrafındaki yatay kenarlardan platform çıkarır -> belirgin yatay raflar çizilir
function drawMapSprite(emoji, cols, edge, r = Math.random) {
  const c = document.createElement('canvas');
  c.width = 960; c.height = 600;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 600);
  bg.addColorStop(0, cols[0]); bg.addColorStop(1, cols[1]);
  g.fillStyle = bg; g.fillRect(0, 0, 960, 600);
  g.globalAlpha = 0.22; drawIcon(g, iconIdsIn(emoji)[0] || 'world-map', 480, 300, 300); g.globalAlpha = 1;
  for (let i = 0; i < 7; i++) {
    const w = 170 + r() * 230, x = 30 + r() * (900 - w), y = 110 + i * 64 + r() * 20;
    g.fillStyle = edge; g.fillRect(x, y, w, 16);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x, y + 16, w, 26);
  }
  g.fillStyle = edge; g.fillRect(0, 560, 960, 40);
  return c.toDataURL('image/jpeg', 0.84);
}

/** Rastgele (veya belirtilen nadirlik/rolde) yeni ekipman kartı üretir. */
export function makeCard(rarity, role = null, r = Math.random) {
  const rl = role || (() => { const x = r(); return x < 0.45 ? 'hero' : x < 0.8 ? 'weapon' : 'map'; })();
  const id = `cap_${Date.now().toString(36)}_${Math.floor(r() * 1e6).toString(36)}`;
  const base = { id, role: rl, rarity, lvl: 1, xp: 0, upg: 1, custom: true, capsule: true };
  if (rl === 'hero') {
    const [name, emo, el, sp] = pick(HEROES, r);
    const rg = HERO_RANGE[rarity] || HERO_RANGE['NADİR'];
    return { ...base, name, element: el, atk: between(rg, r), def: between(rg, r), spd: between(rg, r), special: sp, quote: 'Kapsülden yeni çıktım, hazırım!', img: drawIconSprite(emo, rarity) };
  }
  if (rl === 'weapon') {
    const [name, emo, sp] = pick(WEAPONS, r);
    return { ...base, name, element: '{i:high-voltage} Silah', atk: between(WEAPON_ATK[rarity] || WEAPON_ATK['NADİR'], r), def: 0, spd: between([8, 30], r), special: sp, quote: 'Kuşan ve skoru katla!', img: drawIconSprite(emo, rarity) };
  }
  const [name, emo, cols, edge] = pick(MAPS, r);
  return { ...base, name, element: '{i:world-map} Harita', atk: 0, def: 0, spd: 0, special: 'Yeni Parkur Düzeni', quote: 'Keşfedilecek yeni raflar!', img: drawMapSprite(emo, cols, edge, r) };
}

/** Kapsül açar. free=true: Ödül Yolu hediyesi (altın düşmez). Sonuç: { type:'card', card } | { type:'core', n } */
export function openCapsuleCore(kind, { free = false, r = Math.random } = {}) {
  const cap = CAPSULES[kind];
  if (!cap) return { ok: false, reason: 'yok' };
  if (!free && state.gold < cap.cost) return { ok: false, reason: 'altin', need: cap.cost - state.gold };
  if (!free) state.gold -= cap.cost;
  state.capsulesOpened = (state.capsulesOpened || 0) + 1;
  if (r() < cap.core) {
    state.fusionCores = (state.fusionCores || 0) + cap.cores;
    return { ok: true, type: 'core', n: cap.cores };
  }
  const card = makeCard(rollRarity(cap.odds, r), null, r);
  state.cards.unshift(card);
  return { ok: true, type: 'card', card };
}

/* ---------------- Temalar ---------------- */
// c: [birincil vurgu, ikincil vurgu, altın/üçüncül]
export const THEMES = {
  neon: { id: 'neon', name: 'Varsayılan Neon', cost: 0, c: ['#00f5d4', '#ff2e93', '#ffd166'] },
  gold: { id: 'gold', name: 'Altın Siber', cost: 1500, c: ['#ffd166', '#fb923c', '#fde68a'] },
  emerald: { id: 'emerald', name: 'Zümrüt Retro', cost: 1800, c: ['#34d399', '#a3e635', '#facc15'] },
  crimson: { id: 'crimson', name: 'Kızıl Plazma', cost: 2500, c: ['#ff4d6d', '#a855f7', '#ffb703'] },
  aurora: { id: 'aurora', name: 'Aurora Efsane', cost: null, road: true, c: ['#7dd3fc', '#c084fc', '#f0abfc'] },
  // v1.6.0: yalnızca ödüllü reklam bonusuyla (Günlük Kapsül / tur sonu) açılır
  prism: { id: 'prism', name: 'Prizma Efsane', cost: null, reward: true, c: ['#f472b6', '#60a5fa', '#fde047'] }
};
export const themeOwned = (id) => id === 'neon' || (state.themesOwned || []).includes(id);
/** Temayı uygular: CSS değişkenleri (arayüz vurguları) + oyun içi parçacık/yazı paleti. Kare başına maliyet yok. */
export function applyTheme(id = state.theme) {
  const t = THEMES[id] && themeOwned(id) ? THEMES[id] : THEMES.neon;
  const root = document.documentElement;
  root.style.setProperty('--neon-cyan', t.c[0]);
  root.style.setProperty('--neon-pink', t.c[1]);
  root.style.setProperty('--neon-amber', t.c[2]);
  root.dataset.theme = t.id;
  Juice.setPalette(t.c);
  return t.id;
}
export function buyThemeCore(id) {
  const t = THEMES[id];
  if (!t || t.cost == null) return { ok: false, reason: 'yok' };
  if (themeOwned(id)) return { ok: false, reason: 'sahip' };
  if (state.gold < t.cost) return { ok: false, reason: 'altin', need: t.cost - state.gold };
  state.gold -= t.cost;
  state.themesOwned.push(id);
  return { ok: true };
}
export function equipThemeCore(id) {
  if (!THEMES[id] || !themeOwned(id)) return false;
  state.theme = id;
  applyTheme(id);
  return true;
}

/* ---------------- Yıldız Ödül Yolu ---------------- */
export const ROAD = [
  { stars: 5, icon: '{i:coin}', label: '150 Altın', reward: { gold: 150 } },
  { stars: 15, icon: '{i:label}', label: '200 Altın + Unvan: Neon Çaylak', reward: { gold: 200, title: 'Neon Çaylak' } },
  { stars: 30, icon: '{i:blue-square}', label: 'Bedava Standart Kapsül', reward: { capsule: 'std' } },
  { stars: 50, icon: '{i:label}', label: '500 Altın + Unvan: Arcade Avcısı', reward: { gold: 500, title: 'Arcade Avcısı' } },
  { stars: 80, icon: '{i:joker}', label: 'EPİK ekipman kartı', reward: { card: 'EPİK' } },
  { stars: 120, icon: '{i:label}', label: '1000 Altın + Unvan: Siber Usta', reward: { gold: 1000, title: 'Siber Usta' } },
  { stars: 175, icon: '{i:joker}', label: 'EFSANEVİ kart + Unvan: Yıldız Avcısı', reward: { card: 'EFSANEVİ', title: 'Yıldız Avcısı' } },
  { stars: 250, icon: '{i:milky-way}', label: 'Aurora Efsane teması + Unvan: Arcade Efsanesi', reward: { theme: 'aurora', title: 'Arcade Efsanesi' } }
];
export function totalStars() {
  return LEVEL_MODES.reduce((sum, m) => sum + Object.values(state.levelStars?.[m] || {}).reduce((a, s) => a + (Number(s) || 0), 0), 0);
}
export const roadClaimed = (i) => (state.roadClaimed || []).includes(ROAD[i].stars);
export const roadReady = (i, stars = totalStars()) => stars >= ROAD[i].stars && !roadClaimed(i);
export const roadClaimableCount = () => { const s = totalStars(); return ROAD.filter((_, i) => roadReady(i, s)).length; };
/** Basamak ödülünü verir. Dönen: { ok, gained: [metin], card?, capsule? } */
export function claimRoadCore(i, r = Math.random) {
  const step = ROAD[i];
  if (!step) return { ok: false, reason: 'yok' };
  if (roadClaimed(i)) return { ok: false, reason: 'alindi' };
  if (totalStars() < step.stars) return { ok: false, reason: 'yildiz' };
  state.roadClaimed.push(step.stars);
  const out = { ok: true, gained: [] };
  const rw = step.reward;
  if (rw.gold) { state.gold += rw.gold; out.gained.push(`+${rw.gold} {i:coin}`); }
  if (rw.title && !state.titles.includes(rw.title)) {
    state.titles.push(rw.title);
    if (!state.title) state.title = rw.title;
    out.gained.push(`{i:label} ${rw.title}`);
  }
  if (rw.card) { const c = makeCard(rw.card, null, r); state.cards.unshift(c); out.card = c; out.gained.push(`{i:joker} ${rw.card} ${c.name}`); }
  if (rw.capsule) { const res = openCapsuleCore(rw.capsule, { free: true, r }); out.capsule = res; out.gained.push(res.type === 'card' ? `{i:blue-square} ${res.card.rarity} ${res.card.name}` : `{i:dna} +${res.n} Füzyon Çekirdeği`); }
  if (rw.theme && !state.themesOwned.includes(rw.theme)) { state.themesOwned.push(rw.theme); out.gained.push(`{i:milky-way} ${THEMES[rw.theme].name} teması`); }
  return out;
}
export function nextRoadStep(stars = totalStars()) {
  return ROAD.find((s) => s.stars > stars) || null;
}

/* ---------------- Bildirim noktaları ---------------- */
export function shopHasAffordable() {
  const g = state.gold;
  if (UPGRADES.some((u) => { const c = upgradeCost(u.id); return c != null && g >= c; })) return true;
  if (g >= CAPSULES.std.cost) return true;
  return Object.values(THEMES).some((t) => t.cost != null && !themeOwned(t.id) && g >= t.cost);
}
