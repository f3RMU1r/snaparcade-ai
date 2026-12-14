/* SnapArcade AI — core/state.js
 * Durum: state nesnesi, localStorage kaydı (snaparcade_ai_32_state), 3.0 kaydı taşıma, seviye/yıldız alanları ve görev ilerlemesi.
 */
import { LEVEL_MODES, MAX_LEVEL, clampLevel } from '../config/worlds.js';
import { ImageStore, idbReady, imgSyncChain, isQuotaError, makePlaceholderImg, persistedImgs, setIdbReady, syncImagesToIdb, warnStorage } from './storage.js';
import { STARTER_SPRITES, drawStarterSprite } from '../studio/studio.js';
import { showToast, updateTopHud } from '../ui/ui.js';

export const STORAGE_KEY = 'snaparcade_ai_32_state';
export const DEFAULT_QUESTS = [
  { id: 'q_play_plat', title: 'Parkur Koşucusu', desc: 'Fotoğraf Parkuru modunu 1 kez oyna', target: 1, prog: 0, gold: 40, xp: 30, claimed: false },
  { id: 'q_survivor', title: 'Siber Avcı', desc: "Siber Hayatta Kalma'da 25 düşman yok et", target: 25, prog: 0, gold: 60, xp: 50, claimed: false },
  { id: 'q_sky_300', title: 'Gökyüzü Pilotu', desc: 'Gökyüzü Hücumu modunda 300+ skor yap', target: 300, prog: 0, gold: 70, xp: 55, claimed: false },
  { id: 'q_smash', title: 'Yıkım Ekibi', desc: 'Fizik Yıkım modunda 1 TNT patlat', target: 1, prog: 0, gold: 50, xp: 40, claimed: false },
  { id: 'q_fusion', title: 'Genetik Bilimci', desc: 'AI Füzyon Lab’da 1 yeni karakter üret', target: 1, prog: 0, gold: 80, xp: 60, claimed: false },
  { id: 'q_studio', title: 'Stüdyo Sanatçısı', desc: 'Stüdyodan 1 özel kart oluştur', target: 1, prog: 0, gold: 50, xp: 40, claimed: false }
];
export function buildStarterCards() {
  return [
    {
      id: 'starter_cat', role: 'hero', name: 'Süper Kedi', rarity: 'EFSANEVİ', element: '⚡ Siber',
      atk: 84, def: 72, spd: 92, lvl: 1, xp: 0, img: drawStarterSprite('cat'),
      special: 'Lazer Miyavlama', quote: 'Mama kabı boşsa arena yanar!', custom: false
    },
    {
      id: 'starter_coffee', role: 'hero', name: 'Sert Kahve', rarity: 'EPİK', element: '🔥 Alev',
      atk: 88, def: 66, spd: 80, lvl: 1, xp: 0, img: drawStarterSprite('coffee'),
      special: 'Espresso Patlaması', quote: 'Pazartesi sabahı benden sorulur!', custom: false
    },
    {
      id: 'starter_slipper', role: 'hero', name: 'Güdümlü Terlik', rarity: 'EFSANEVİ', element: '🌪️ Fırtına',
      atk: 95, def: 68, spd: 86, lvl: 1, xp: 0, img: drawStarterSprite('slipper'),
      special: 'Isı Güdümlü Fırlatma', quote: 'Kaçabilirsin ama saklanamazsın!', custom: false
    },
    {
      id: 'starter_map', role: 'map', name: 'Neon Oda', rarity: 'NADİR', element: '🌃 Harita',
      atk: 0, def: 0, spd: 0, lvl: 1, xp: 0, img: drawStarterSprite('map'),
      special: 'Yüksek Platformlar', quote: 'Kendi odanda siber parkur!', custom: false
    },
    {
      id: 'starter_weapon', role: 'weapon', name: 'Plazma Lazer', rarity: 'EPİK', element: '⚡ Silah',
      atk: 24, def: 0, spd: 12, lvl: 1, xp: 0, img: drawStarterSprite('laser'),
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
  highScores: { platformer: 0, arena: 0, sky: 0, smash: 0, survivor: 0 },
  levelProgress: { platformer: 1, arena: 1, sky: 1, smash: 1 }, // açık en yüksek seviye (1..50)
  selectedLevel: { platformer: 1, arena: 1, sky: 1, smash: 1 }, // oynanacak seviye
  levelStars: { platformer: {}, arena: {}, sky: {}, smash: {} }, // seviye -> 1..3 yıldız
  champions: {},
  quests: JSON.parse(JSON.stringify(DEFAULT_QUESTS)),
  lastMode: 'platformer',
  lastOpts: {}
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
  const elemEmoji = { 'Şimşek': '⚡', 'Ateş': '🔥', 'Buz': '❄️', 'Kozmik': '🌌', 'Zehir': '☠️', 'Su': '💧', 'Toprak': '🪨', 'Rüzgar': '🌪️', 'Fırtına': '🌪️' };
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
    element: `${elemEmoji[el] || '✨'} ${el}`,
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
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.cards) && parsed.cards.length >= 3) {
      state = { ...state, ...parsed, currentTab: 'console' };
    } else {
      migratedCount = migrateFromV30();
    }
  } catch (e) { /* bozuk kayıt: varsayılanlarla devam */ }

  // Başlangıç kartlarının görselleri her açılışta yeniden çizilir; kaydetmeye gerek yok
  state.cards.forEach((c) => {
    if (STARTER_SPRITES[c.id] && !c.custom) c.img = drawStarterSprite(STARTER_SPRITES[c.id]);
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
  ensureLevelState(); // seviye alanları eski kayıtlarda yoksa varsayılanla tamamlanır
  normalizeQuests();  // eski görevler (ör. q_parry) güncel listeye taşınır, ilerleme id ile korunur

  const needsImgSync = idbReady && state.cards.some((c) => !(STARTER_SPRITES[c.id] && !c.custom) && persistedImgs.get(c.id) !== c.img);
  if (migratedCount === false && needsImgSync) saveState(); // eski satır içi (inline) görselleri IndexedDB'ye taşı
  if (migratedCount !== false) {
    const ok = saveState();
    await imgSyncChain;
    // Eski anahtar yalnızca her şey yeni yere güvenle yazıldıysa silinir (5 MB kotayı boşaltır)
    if (ok && idbReady && !state._imgSyncFailed) localStorage.removeItem(LEGACY_V30_KEY);
    setTimeout(() => showToast(`📦 3.0 kaydın taşındı: ${migratedCount} kart, altın ve skorlar aktarıldı!`), 400);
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
      ? '⚠️ Tarayıcı depolaması dolu (5 MB)! İlerleme kaydedilemedi. Eski kartları sil veya PNG olarak indir.'
      : '⚠️ İlerleme kaydedilemedi (tarayıcı depolamaya izin vermiyor).');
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
