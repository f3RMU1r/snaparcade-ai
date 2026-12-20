/* SnapArcade — core/state.js (v2.8.0)
 * Durum: state nesnesi, localStorage kaydı (snaparcade_ai_32_state), 3.0 kaydı taşıma, seviye/yıldız alanları ve görev ilerlemesi.
 */
import { heroXpNeed } from '../config/difficulty.js';
import { sanitizeAudioPrefs } from '../config/audio-prefs.js';
import { sanitizeGfxPrefs } from '../config/gfx-quality.js';
import { LEVEL_MODES, MAX_LEVEL, clampLevel } from '../config/worlds.js';
import { ImageStore, idbReady, imgSyncChain, isQuotaError, makePlaceholderImg, persistedImgs, setIdbReady, syncImagesToIdb, warnStorage } from './storage.js';
import { STARTER_SPRITES, drawStarterSprite, starterSpriteIfReady } from '../studio/studio.js';
import { showToast, updateTopHud } from '../ui/ui.js';
import { sanitizeApex } from '../config/apex.js';
import { sanitizeHighway } from '../config/highway.js';
import { sanitizeCosmetics } from '../config/cosmetics.js';
import { sanitizeRewards } from './rewards.js';


export const STORAGE_KEY = 'snaparcade_ai_32_state';
// Kayıt şeması: 1 = v1.0.x (alan yok), 2 = v1.1 (seviye/yıldız), 3 = v1.2.0 (seviye rekorları + güvenli varsayılan katmanı),
// 4 = v1.3.0 (ekonomi: kalıcı yükseltmeler, temalar, Ödül Yolu, unvanlar, kart Güç seviyesi, Füzyon Çekirdeği),
// 5 = v1.4.0 (reklam: günlük kapsül günü + geçiş reklamı sıklık sayaçları),
// 6 = v1.5.0 (Apex Climb: araçlar, garaj yükseltmeleri, mesafe rekorları),
// 7 = v1.6.0 (ödüllü reklam bonusları: kupon, 2x altın süresi; oyun skinleri, araç boyaları),
// 8 = v1.6.1 (garanti sayaç, reklamsız süre, İzle & Tamamla hakkı, Şans Çarkı günlük hakları),
// 9 = v1.7.0 (Apex: 5 etap ilerlemesi + yıldızlar, 5. yükseltme Lastik Ebatı)
export const SCHEMA_VERSION = 9;
export const BACKUP_KEY = STORAGE_KEY + '_backup';
export const DEFAULT_QUESTS = [
  { id: 'q_play_plat', title: 'Parkur Koşucusu', desc: 'Fotoğraf Parkuru modunu 1 kez oyna', target: 1, prog: 0, gold: 40, xp: 30, claimed: false },
  { id: 'q_survivor', title: 'Otoyol Makasçısı', desc: "Turbo Otoyol'da 25 makas at veya engel kır", target: 25, prog: 0, gold: 60, xp: 50, claimed: false },
  { id: 'q_sky_300', title: 'Gökyüzü Pilotu', desc: 'Gökyüzü Hücumu modunda 300+ skor yap', target: 300, prog: 0, gold: 70, xp: 55, claimed: false },
  { id: 'q_smash', title: 'Yıkım Ekibi', desc: 'Fizik Yıkım modunda 1 TNT patlat', target: 1, prog: 0, gold: 50, xp: 40, claimed: false },
  { id: 'q_fusion', title: 'Genetik Bilimci', desc: "Füzyon Laboratuvarı'nda 1 yeni karakter üret", target: 1, prog: 0, gold: 80, xp: 60, claimed: false },
  { id: 'q_studio', title: 'Stüdyo Sanatçısı', desc: 'Stüdyodan 1 özel kart oluştur', target: 1, prog: 0, gold: 50, xp: 40, claimed: false }
];
export function buildStarterCards() {
  return [
    {
      id: 'starter_cat', role: 'hero', name: 'Süper Kedi', rarity: 'EFSANEVİ', element: '{i:high-voltage} Siber',
      atk: 84, def: 72, spd: 92, lvl: 1, xp: 0, img: starterSpriteIfReady('cat') || '',
      special: 'Lazer Miyavlama', quote: 'Mama kabı boşsa arena yanar!', custom: false
    },
    {
      id: 'starter_coffee', role: 'hero', name: 'Sert Kahve', rarity: 'EPİK', element: '{i:fire} Alev',
      atk: 88, def: 66, spd: 80, lvl: 1, xp: 0, img: starterSpriteIfReady('coffee') || '',
      special: 'Espresso Patlaması', quote: 'Pazartesi sabahı benden sorulur!', custom: false
    },
    {
      id: 'starter_slipper', role: 'hero', name: 'Güdümlü Terlik', rarity: 'EFSANEVİ', element: '{i:tornado} Fırtına',
      atk: 95, def: 68, spd: 86, lvl: 1, xp: 0, img: starterSpriteIfReady('slipper') || '',
      special: 'Isı Güdümlü Fırlatma', quote: 'Kaçabilirsin ama saklanamazsın!', custom: false
    },
    {
      id: 'starter_map', role: 'map', name: 'Neon Oda', rarity: 'NADİR', element: '{i:night-with-stars} Harita',
      atk: 0, def: 0, spd: 0, lvl: 1, xp: 0, img: starterSpriteIfReady('map') || '',
      special: 'Yüksek Platformlar', quote: 'Kendi odanda siber parkur!', custom: false
    },
    {
      id: 'starter_weapon', role: 'weapon', name: 'Plazma Lazer', rarity: 'EPİK', element: '{i:high-voltage} Silah',
      atk: 24, def: 0, spd: 12, lvl: 1, xp: 0, img: starterSpriteIfReady('laser') || '',
      special: 'Hızlı Plazma Atışı', quote: 'Işık hızında darbe!', custom: false
    }
  ];
}
export let state = {
  currentTab: 'console',
  gold: 150,
  rankXp: 0,
  fusionsDone: 0,
  cards: buildStarterCards(),
  activeHeroId: 'starter_cat',
  activeMapId: 'starter_map',
  activeWeaponId: 'starter_weapon',
  colFilter: 'all',
  highScores: { platformer: 0, arena: 0, sky: 0, smash: 0, survivor: 0, apex: 0 },
  levelProgress: { platformer: 1, arena: 1, sky: 1, smash: 1 }, // açık en yüksek seviye (1..50)
  selectedLevel: { platformer: 1, arena: 1, sky: 1, smash: 1 }, // oynanacak seviye
  levelStars: { platformer: {}, arena: {}, sky: {}, smash: {} }, // seviye -> 1..3 yıldız
  champions: {},
  quests: JSON.parse(JSON.stringify(DEFAULT_QUESTS)),
  bestByLevel: { platformer: {}, arena: {}, sky: {}, smash: {} }, // seviye -> en iyi skor (rekor hedefi)
  lastMode: 'platformer',
  lastOpts: {},
  // v1.3.0 ekonomi
  upgrades: { powerDur: 0, comboWin: 0, feverDur: 0, goldMul: 0 }, // kalıcı yükseltmeler (Lv.0-5)
  themesOwned: ['neon'],
  theme: 'neon',
  roadClaimed: [],   // alınan Ödül Yolu basamakları (yıldız eşikleri)
  titles: [],        // açılan unvanlar
  title: '',         // kuşanılan unvan
  fusionCores: 0,    // Füzyon Çekirdeği (kapsülden)
  capsulesOpened: 0,
  // v1.4.0 reklam (yalnızca sayaçlar; reklam kimliği/kişisel veri tutulmaz)
  ads: { dailyCapsuleDay: '', totalGames: 0, gamesSinceInterstitial: 0, lastInterstitialAt: 0 },
  // v1.5.0 Apex Climb (araç, sahip olunanlar, araç başına 4 yükseltme, mesafe rekorları)
  apex: null, // loadState -> sanitizeApex ile doldurulur (modül döngüsünde üst düzey çağrı yok)
  highway: null, // v2.7.0 Turbo Otoyol garajı & yükseltmeleri (loadState -> sanitizeHighway)
  // v1.6.0 bonus ödüller + görünümler
  // {i:admission-tickets} kupon, {i:high-voltage} 2x altın bitiş zamanı (ms); v1.6.1: {i:bullseye} garanti sayaç, {i:bell-with-slash} reklamsız süre, İzle&Tamamla, {i:ferris-wheel} çark
  rewards: { coupons: 0, goldBoostUntil: 0, bonusesGot: 0, pity: 0, pityCycles: 0, adFreeUntil: 0, topupDay: '', topupCount: 0, wheelDay: '', wheelFreeUsed: false, wheelAds: 0, wheelSpins: 0 },
  skins: { platformer: 'default', arena: 'default', sky: 'default', smash: 'default' }, // kuşanılan model
  skinsOwned: [], // 'oyun:skin' anahtarları
  schemaVersion: SCHEMA_VERSION
};
// Eski kayıtlarla geriye dönük uyum: eksik/bozuk alanlar varsayılanla tamamlanır, diğer veriler korunur
export function ensureLevelState() {
  const lp = (state.levelProgress && typeof state.levelProgress === 'object') ? state.levelProgress : {};
  const sl = (state.selectedLevel && typeof state.selectedLevel === 'object') ? state.selectedLevel : {};
  const ls = (state.levelStars && typeof state.levelStars === 'object') ? state.levelStars : {};
  state.levelProgress = {}; state.selectedLevel = {}; state.levelStars = {};
  LEVEL_MODES.forEach((m) => {
    state.levelProgress[m] = clampLevel(lp[m]);
    state.selectedLevel[m] = clampLevel(sl[m], state.levelProgress[m]);
    const stars = {};
    const src = (ls[m] && typeof ls[m] === 'object') ? ls[m] : {};
    Object.keys(src).forEach((k) => {
      const lv = Number(k), st = Math.floor(Number(src[k]));
      if (lv >= 1 && lv <= MAX_LEVEL && st >= 1) stars[lv] = Math.min(3, st);
    });
    state.levelStars[m] = stars;
  });
  if (!state.champions || typeof state.champions !== 'object') state.champions = {};
  if (!state.highScores || typeof state.highScores !== 'object') state.highScores = {};
  LEVEL_MODES.concat('survivor').forEach((m) => { state.highScores[m] = Number(state.highScores[m]) || 0; });
}
/* ---- Güvenli varsayılan katmanı ----
   Eski sürümden (veya yarım yazılmış/bozuk) gelen kayıt alan alan doğrulanır: geçersiz değer varsayılana döner,
   geçerli ilerleme (altın, kartlar, seviyeler, yıldızlar, skorlar) her zaman korunur. */
const ROLES = ['hero', 'map', 'weapon'];
const finiteNum = (v, d = 0, min = -Infinity, max = Infinity) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
export function sanitizeState() {
  // v2.0.0 ses tercihleri (isteğe bağlı alan; şema 9 korunur): bozuk değerler güvenli aralığa çekilir
  state.audio = state.audio && typeof state.audio === 'object' ? sanitizeAudioPrefs(state.audio) : null;
  // v2.1.0 grafik tercihleri (isteğe bağlı alan; şema 9 korunur): eski kayıtta yoksa Otomatik + FPS kapalı
  state.gfx = sanitizeGfxPrefs(state.gfx);
  state.gold = Math.floor(finiteNum(state.gold, 150, 0, 1e9));
  state.rankXp = Math.floor(finiteNum(state.rankXp, 0, 0, 1e9));
  state.fusionsDone = Math.floor(finiteNum(state.fusionsDone, 0, 0, 1e6));
  // Kartlar: id + rol zorunlu; sayısal değerler sınırlanır; her rolden en az bir kart bulunur
  const seen = new Set();
  const cards = (Array.isArray(state.cards) ? state.cards : []).filter((c) => {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !ROLES.includes(c.role) || seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  cards.forEach((c) => {
    c.name = typeof c.name === 'string' && c.name ? c.name : 'Kart';
    c.rarity = typeof c.rarity === 'string' ? c.rarity : 'NADİR';
    ['atk', 'def', 'spd'].forEach((k) => { c[k] = Math.round(finiteNum(c[k], 50, 0, 999)); });
    c.lvl = Math.floor(finiteNum(c.lvl, 1, 1, 200));
    // v1.9.0: kahraman XP'si yeni seviye eşiğinin altında tutulur (bozuk/aşırı değer tek turda çoklu seviye atlatmaz)
    c.xp = Math.floor(finiteNum(c.xp, 0, 0, Math.max(0, heroXpNeed(c.lvl) - 1)));
    c.upg = Math.floor(finiteNum(c.upg, 1, 1, 5)); // kart Güç seviyesi (v1.3.0)
    if (typeof c.img !== 'string') c.img = '';
  });
  const starters = buildStarterCards();
  ROLES.forEach((r) => { if (!cards.some((c) => c.role === r)) cards.push(starters.find((c) => c.role === r)); });
  state.cards = cards;
  const pick = (id, role) => (cards.some((c) => c.id === id && c.role === role) ? id : cards.find((c) => c.role === role).id);
  state.activeHeroId = pick(state.activeHeroId, 'hero');
  state.activeMapId = pick(state.activeMapId, 'map');
  state.activeWeaponId = pick(state.activeWeaponId, 'weapon');
  if (typeof state.colFilter !== 'string') state.colFilter = 'all';
  if (!LEVEL_MODES.includes(state.lastMode)) state.lastMode = 'platformer';
  if (!state.lastOpts || typeof state.lastOpts !== 'object') state.lastOpts = {};
  // Seviye rekorları
  const bb = (state.bestByLevel && typeof state.bestByLevel === 'object') ? state.bestByLevel : {};
  state.bestByLevel = {};
  LEVEL_MODES.forEach((m) => {
    const out = {}, src = (bb[m] && typeof bb[m] === 'object') ? bb[m] : {};
    Object.keys(src).forEach((k) => {
      const lv = Number(k), sc = Math.floor(finiteNum(src[k], 0, 0, 1e9));
      if (lv >= 1 && lv <= MAX_LEVEL && sc > 0) out[lv] = sc;
    });
    state.bestByLevel[m] = out;
  });
  // v1.3.0 ekonomi alanları (eski kayıtta yok -> güvenli varsayılan; altın/yıldız/kartlar korunur)
  const upg = (state.upgrades && typeof state.upgrades === 'object') ? state.upgrades : {};
  state.upgrades = {};
  ['powerDur', 'comboWin', 'feverDur', 'goldMul'].forEach((k) => { state.upgrades[k] = Math.floor(finiteNum(upg[k], 0, 0, 5)); });
  const THEME_IDS = ['neon', 'gold', 'emerald', 'crimson', 'aurora', 'prism'];
  state.themesOwned = [...new Set(['neon', ...(Array.isArray(state.themesOwned) ? state.themesOwned : []).filter((t) => THEME_IDS.includes(t))])];
  if (!state.themesOwned.includes(state.theme)) state.theme = 'neon';
  state.roadClaimed = [...new Set((Array.isArray(state.roadClaimed) ? state.roadClaimed : []).map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  state.titles = [...new Set((Array.isArray(state.titles) ? state.titles : []).filter((t) => typeof t === 'string' && t && t.length <= 40))];
  if (typeof state.title !== 'string' || (state.title && !state.titles.includes(state.title))) state.title = '';
  state.fusionCores = Math.floor(finiteNum(state.fusionCores, 0, 0, 9999));
  state.capsulesOpened = Math.floor(finiteNum(state.capsulesOpened, 0, 0, 1e7));
  // v1.4.0 reklam sayaçları (eski kayıtta yok -> 0; geçiş reklamı yeni oyuncu gibi ilk 3 oyunda gösterilmez)
  const ad = (state.ads && typeof state.ads === 'object') ? state.ads : {};
  state.ads = {
    dailyCapsuleDay: typeof ad.dailyCapsuleDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ad.dailyCapsuleDay) ? ad.dailyCapsuleDay : '',
    totalGames: Math.floor(finiteNum(ad.totalGames, 0, 0, 1e9)),
    gamesSinceInterstitial: Math.floor(finiteNum(ad.gamesSinceInterstitial, 0, 0, 1e9)),
    lastInterstitialAt: Math.floor(finiteNum(ad.lastInterstitialAt, 0, 0, 1e15))
  };
  // v1.5.0 Apex Climb: eski kayıtta yok -> Arazi Buggy + 0 yükseltme; bozuk değerler sınırlanır
  state.apex = sanitizeApex(state.apex);
  state.highway = sanitizeHighway(state.highway);
  if (!state.highScores || typeof state.highScores !== 'object') state.highScores = {};
  state.highScores.apex = Math.floor(finiteNum(state.highScores.apex, 0, 0, 1e9));
  // v1.6.0: bonus ödüller (kupon, 2x altın süresi) ve görünümler (skin, boya)
  state.rewards = sanitizeRewards(state.rewards);
  sanitizeCosmetics(state);
  ensureLevelState();
  normalizeQuests();
  state.schemaVersion = SCHEMA_VERSION;
}
// Ham kaydı yedekler (bozuk / tanınmayan kayıt üzerine yazılmadan önce). Kota dolarsa sessizce vazgeçer.
function backupRaw(raw, why) {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), why, raw })); } catch (e) { /* kota: yedek atlanır */ }
}
export function normalizeQuests() {
  const saved = Array.isArray(state.quests) ? state.quests : [];
  state.quests = DEFAULT_QUESTS.map((dq) => {
    const q = JSON.parse(JSON.stringify(dq));
    const old = saved.find((x) => x && x.id === dq.id);
    if (old) { q.prog = Math.min(q.target, Math.max(0, Number(old.prog) || 0)); q.claimed = !!old.claimed; }
    return q;
  });
}
export function levelStarTotal(mode) {
  return Object.values(state.levelStars[mode] || {}).reduce((a, b) => a + b, 0);
}
/* ---- KALICI KAYIT: hafif durum localStorage'da, kart görselleri IndexedDB'de ----
   localStorage ~5 MB ile sınırlı; base64 kart görselleri onu hızla doldurur. Görseller
   IndexedDB'de (çok daha büyük kota) kart id'siyle saklanır, localStorage'a görselsiz JSON yazılır.
   IndexedDB yoksa (bazı gizli modlar) eski yönteme döner ve kota dolunca kullanıcı uyarılır. */
export const LEGACY_V30_KEY = 'snaparcade_v3_ultimate';
// 3.0 kart şeması (imageDataUrl, stats{}, level, skills[], battleCry) -> 3.2 şeması
export function convertV30Card(c) {
  const rarityMap = { 'Efsanevi': 'EFSANEVİ', 'Epik': 'EPİK', 'Nadir': 'NADİR', 'MİTİK': 'MİTİK' };
  const elemEmoji = { 'Şimşek': '{i:high-voltage}', 'Ateş': '{i:fire}', 'Buz': '{i:snowflake}', 'Kozmik': '{i:milky-way}', 'Zehir': '{i:skull-and-crossbones}', 'Su': '{i:droplet}', 'Toprak': '{i:rock}', 'Rüzgar': '{i:tornado}', 'Fırtına': '{i:tornado}' };
  const st = c.stats || {};
  const skills = Array.isArray(c.skills) ? c.skills : [];
  const special = (skills.find((s) => s.type === 'ozel') || skills.find((s) => s.type === 'ulti') || skills[0] || {}).name;
  const role = ['hero', 'map', 'weapon'].includes(c.role) ? c.role : 'hero';
  const el = c.element || 'Siber';
  return {
    id: String(c.id || 'v30_' + Math.random().toString(36).slice(2)),
    role,
    name: c.name || 'Eski Kart',
    rarity: rarityMap[c.rarity] || 'NADİR',
    element: `${elemEmoji[el] || '{i:sparkles}'} ${el}`,
    atk: role === 'map' ? 0 : Math.min(99, Number(st.atk) || 75),
    def: role === 'map' ? 0 : Math.min(99, Number(st.def) || 70),
    spd: role === 'map' ? 0 : Math.min(99, Number(st.spd) || 75),
    lvl: Number(c.level) || 1,
    xp: Number(c.xp) || 0,
    img: c.imageDataUrl || c.img || '',
    special: special || c.title || 'Gizli Güç',
    quote: c.battleCry || c.lore || '3.0 sürümünden taşındı!',
    custom: true
  };
}
export function migrateFromV30() {
  const raw = localStorage.getItem(LEGACY_V30_KEY);
  if (!raw) return false;
  try {
    const old = JSON.parse(raw);
    if (!old || !Array.isArray(old.cards)) return false;
    const starterNames = new Set(state.cards.map((c) => c.name));
    const migrated = old.cards.filter((c) => c && !starterNames.has(c.name)).map(convertV30Card);
    state.cards = [...migrated, ...state.cards];
    const has = (id, role) => id && state.cards.some((c) => c.id === id && c.role === role);
    if (has(old.activeHeroId, 'hero')) state.activeHeroId = old.activeHeroId;
    if (has(old.activeMapId, 'map')) state.activeMapId = old.activeMapId;
    if (has(old.activeWeaponId, 'weapon')) state.activeWeaponId = old.activeWeaponId;
    state.gold = Math.max(state.gold, Number(old.gold) || 0);
    state.rankXp = Math.max(state.rankXp, Number(old.rankXp) || 0);
    if (old.highScores) {
      for (const k of Object.keys(state.highScores)) {
        state.highScores[k] = Math.max(state.highScores[k] || 0, Number(old.highScores[k]) || 0);
      }
    }
    // Aynı id'ye sahip görevler (parry, füzyon) ilerlemesini/ödül durumunu korur
    if (Array.isArray(old.quests)) {
      old.quests.forEach((oq) => {
        const q = state.quests.find((x) => x.id === oq.id);
        if (!q) return;
        q.prog = Math.min(q.target, Math.max(q.prog, Number(oq.cur ?? oq.prog) || 0));
        q.claimed = q.claimed || !!oq.claimed;
      });
    }
    state.migratedFromV30 = true;
    return migrated.length;
  } catch (e) {
    console.warn('3.0 kaydı taşınamadı:', e);
    return false;
  }
}
export async function loadState() {
  let migratedCount = false;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    let parsed = null;
    if (raw) {
      try { parsed = JSON.parse(raw); } catch (e) { backupRaw(raw, 'parse'); console.warn('Kayıt okunamadı, yedeklendi:', e); }
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.cards) && parsed.cards.length >= 1) {
      const from = Number(parsed.schemaVersion) || 1;
      if (from !== SCHEMA_VERSION) backupRaw(raw, `schema ${from}->${SCHEMA_VERSION}`); // güncelleme öncesi güvenlik kopyası
      state = { ...state, ...parsed, currentTab: 'console' };
    } else {
      if (parsed) backupRaw(raw, 'shape');
      migratedCount = migrateFromV30();
    }
  } catch (e) { console.warn('Kayıt yüklenemedi, varsayılanlarla devam:', e); }
  try { sanitizeState(); } catch (e) { console.warn('Kayıt doğrulanamadı:', e); }

  // Başlangıç kartlarının görselleri kaydedilmez, yeniden çizilir. v2.4.0: açılışı bloklamamak için burada ÇİZİLMEZ
  // (hazırsa önbellekten); ilk menü karesinden sonra warmStarterSprites() boşta tek tek çizer, oyun açılırken
  // ensureStarterSprites() eksikleri tamamlar. O ana kadar hafif yer tutucu görünür (açılış fragmanının altında).
  state.cards.forEach((c) => {
    if (STARTER_SPRITES[c.id] && !c.custom) c.img = starterSpriteIfReady(STARTER_SPRITES[c.id]) || '';
  });

  try {
    const stored = await ImageStore.getAll();
    stored.forEach((img, id) => persistedImgs.set(id, img));
    state.cards.forEach((c) => { if (stored.has(c.id)) c.img = stored.get(c.id); });
    setIdbReady(true);
  } catch (e) {
    setIdbReady(false);
    console.warn('IndexedDB kullanılamıyor, görseller localStorage\'da tutulacak:', e);
  }

  state.cards.forEach((c) => { if (!c.img) c.img = makePlaceholderImg(); });
  sanitizeState(); // şema + seviye alanları + görevler (ör. q_parry) doğrulanır; eksik/bozuk alanlar güvenli varsayılana döner

  const needsImgSync = idbReady && state.cards.some((c) => !(STARTER_SPRITES[c.id] && !c.custom) && persistedImgs.get(c.id) !== c.img);
  if (migratedCount === false && needsImgSync) saveState(); // eski satır içi (inline) görselleri IndexedDB'ye taşı
  if (migratedCount !== false) {
    const ok = saveState();
    await imgSyncChain;
    // Eski anahtar yalnızca her şey yeni yere güvenle yazıldıysa silinir (5 MB kotayı boşaltır)
    if (ok && idbReady && !state._imgSyncFailed) localStorage.removeItem(LEGACY_V30_KEY);
    setTimeout(() => showToast(`{i:package} 3.0 kaydın taşındı: ${migratedCount} kart, altın ve skorlar aktarıldı!`), 400);
  }
}
export function saveState() {
  // Görselleri JSON'dan çıkar: IndexedDB varken hepsi, yokken sadece yeniden çizilebilen başlangıç kartları
  const lite = {
    ...state,
    _imgSyncFailed: undefined,
    cards: state.cards.map((c) => {
      const regenerable = STARTER_SPRITES[c.id] && !c.custom;
      return (idbReady || regenerable) ? { ...c, img: '' } : c;
    })
  };
  let ok = true;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lite));
  } catch (e) {
    ok = false;
    warnStorage(isQuotaError(e)
      ? '{i:warning} Tarayıcı depolaması dolu (5 MB)! İlerleme kaydedilemedi. Eski kartları sil veya PNG olarak indir.'
      : '{i:warning} İlerleme kaydedilemedi (tarayıcı depolamaya izin vermiyor).');
  }
  if (idbReady) syncImagesToIdb();
  return ok;
}
export function getActiveHero() { return state.cards.find((c) => c.id === state.activeHeroId) || state.cards.find((c) => c.role === 'hero'); }
export function getActiveMap() { return state.cards.find((c) => c.id === state.activeMapId) || state.cards.find((c) => c.role === 'map'); }
export function getActiveWeapon() { return state.cards.find((c) => c.id === state.activeWeaponId) || state.cards.find((c) => c.role === 'weapon'); }
export function progressQuest(id, val, mode = 'add') {
  const q = state.quests.find((x) => x.id === id);
  if (!q || q.claimed) return;
  q.prog = mode === 'max' ? Math.max(q.prog, val) : q.prog + val;
  if (q.prog > q.target) q.prog = q.target;
  saveState();
  updateTopHud();
}

/* v2.4.0 ertelenmiş başlangıç sprite'ları */
const isStarter = (c) => !!(c && STARTER_SPRITES[c.id] && !c.custom);
function applyStarter(type) {
  const u = drawStarterSprite(type);
  for (const c of state.cards) if (isStarter(c) && STARTER_SPRITES[c.id] === type) c.img = u;
}
function pendingStarterTypes() {
  // önce kuşanılan kahraman / harita / silah (menü yüklemesi), sonra diğerleri
  const act = [state.activeHeroId, state.activeMapId, state.activeWeaponId];
  const out = [];
  for (const c of [...state.cards].sort((a, b) => (act.includes(b.id) ? 1 : 0) - (act.includes(a.id) ? 1 : 0))) {
    if (!isStarter(c)) continue;
    const t = STARTER_SPRITES[c.id];
    if (!starterSpriteIfReady(t) || c.img !== starterSpriteIfReady(t)) { if (!out.includes(t)) out.push(t); }
  }
  return out;
}
/** Eksik başlangıç sprite'larını hemen çizer (oyun / koleksiyon / stüdyo açılırken). Eksik yoksa maliyeti yok. */
export function ensureStarterSprites() {
  for (const t of pendingStarterTypes()) applyStarter(t);
}
export function starterSpritesPending() { return pendingStarterTypes().length; }
/** Boşta (requestIdleCallback; yoksa kısa setTimeout) her dilimde BİR sprite çizer; bitince onDone(). */
export function warmStarterSprites(onDone) {
  const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(fn, 16);
  const step = () => {
    const p = pendingStarterTypes();
    if (!p.length) { if (onDone) onDone(); return; }
    applyStarter(p[0]);
    idle(step);
  };
  idle(step);
}
