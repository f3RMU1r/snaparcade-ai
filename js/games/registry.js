/* SnapArcade AI — games/registry.js
 * Oyun kayıt defteri: tüm oyunlar tek bir GAMES nesnesinden tanıtılır.
 */
import { createPlatformerGame } from './platformer.js';
import { createSkyGame } from './sky.js';
import { createSmashGame } from './smash.js';
import { createSurvivorGame } from './survivor.js';
import { createApexGame } from './apex.js';
import { apexState, getStage, getTestDrive, getVehicle } from '../config/apex.js';

/* =========================================================================
   OYUN KAYIT DEFTERİ: her oyun tek bir kayıtla tanıtılır.
   Yeni bir oyun eklemek için: js/games/<oyun>.js dosyasını yaz, buraya bir kayıt ekle
   (create, başlıklar, kontrol ipucu, başlatma seçenekleri, seviyeli mi) ve LEVEL_MODES'a ekle.
   İç anahtar 'arena' = Siber Hayatta Kalma (eski kayıtlarla uyum için değişmedi).
   ========================================================================= */
export const GAMES = {
  platformer: {
    // Vitrin kartı (oyunlar ekranı) ve hızlı oyun seçici bilgileri
    card: {
      emoji: '{i:person-running}', short: 'Parkur', title: 'Fotoğraf Parkuru', genre: 'Platform', music: 'Pixel Odyssey',
      art: 'from-cyan-400 via-sky-600 to-indigo-800', accent: 'text-[#00f5d4]', ring: 'border-cyan-400/40',
      btn: 'from-[#00f5d4] to-sky-500',
      desc: 'Fotoğrafındaki kenarlar platforma dönüşür. Çift zıpla, Air-Dash at, yükselen fırtınadan kaç!',
      playBtnId: 'platformerPlayBtn', playArgs: '["platformer"]',
      scores: [{ id: 'hsPlatformer', icon: '{i:trophy}', label: 'Rekor' }]
    },
    create: createPlatformerGame,
    mapTitle: '{i:person-running} Fotoğraf Parkuru',
    hudTitle: () => '{i:person-running} Fotoğraf Parkuru',
    launchOpts: {},
    isLevelRun: () => true,
    hints: ['Sol: Kaydır Yürü • Sağ: Dokun Zıpla / Kaydır Dash', '←/→ veya A/D: Yürü • Space: Zıpla • Shift: Dash']
  },
  arena: {
    card: {
      emoji: '{i:person-zombie}', short: 'Hayatta Kal', title: 'Siber Hayatta Kalma', genre: 'Roguelite Aksiyon', music: 'Cyber Kombat',
      art: 'from-fuchsia-500 via-rose-600 to-purple-900', accent: 'text-fuchsia-300', ring: 'border-fuchsia-400/40',
      btn: 'from-[#ff2e93] to-fuchsia-500',
      desc: 'Tek parmakla sürükle, silahın otomatik ateş etsin. Kristal topla, güç seç, Boss\'u yen!',
      playBtnId: 'arenaTowerBtn', playArgs: '["arena", { "tower": true }]',
      altArgs: '["arena", { "endless": true }]', altLabel: '{i:gi-infinity} Sonsuz',
      scores: [{ id: 'hsArena', icon: '{i:trophy}', label: 'Galibiyet' }, { id: 'hsSurvivor', icon: '{i:gi-infinity}', label: 'Rekor' }]
    },
    create: createSurvivorGame,
    mapTitle: '{i:person-zombie} Siber Hayatta Kalma',
    hudTitle: (levelRun) => (levelRun ? '{i:person-zombie} Siber Hayatta Kalma' : '{i:gi-infinity} Sonsuz Hayatta Kalma'),
    launchOpts: { tower: true },
    isLevelRun: (opts) => !!opts.tower || (!opts.endless && !opts.quick && !opts.tournament),
    hints: ['Sürükle: Her Yöne Hareket • Silah Otomatik Ateş Eder', 'WASD / Oklar: Hareket • Silah Otomatik Ateş Eder']
  },
  sky: {
    card: {
      emoji: '{i:rocket}', short: 'Gökyüzü', title: 'Gökyüzü Hücumu', genre: 'Uçuş / Koşu', music: 'Starlight Turbo',
      art: 'from-amber-300 via-orange-500 to-rose-700', accent: 'text-[#ffd166]', ring: 'border-amber-400/40',
      btn: 'from-[#ffd166] to-orange-500',
      desc: 'Basılı tut, jetpack ile süzül. Halkaları topla, FEVER aç, bölüm Boss\'unu geç!',
      playBtnId: 'skyCampaignBtn', playArgs: '["sky", { "campaign": true }]',
      altArgs: '["sky", { "endless": true }]', altLabel: '{i:gi-infinity} Sonsuz',
      scores: [{ id: 'hsSky', icon: '{i:trophy}', label: 'Rekor' }]
    },
    create: createSkyGame,
    mapTitle: '{i:rocket} Gökyüzü Seferi',
    hudTitle: (levelRun) => (levelRun ? '{i:rocket} Gökyüzü Seferi' : '{i:gi-infinity} Sonsuz Mod'),
    launchOpts: { campaign: true },
    isLevelRun: (opts) => !!opts.campaign,
    hints: ['Basılı Tut: Yüksel • Sağa Kaydır / Çift Dokun: Turbo Dash', 'Space basılı: Yüksel • Shift: Turbo Dash']
  },
  smash: {
    card: {
      emoji: '{i:collision}', short: 'Sapan', title: 'Fizik Yıkım — Sapan', genre: 'Fizik Bulmaca', music: 'Funky Demolition',
      art: 'from-emerald-300 via-teal-500 to-cyan-800', accent: 'text-emerald-300', ring: 'border-emerald-400/40',
      btn: 'from-emerald-400 to-teal-500',
      desc: 'Sapanı ger, kuleleri ve TNT sandıklarını yık. Havada dokun: 3\'lü Bölünme!',
      playBtnId: 'smashPlayBtn', playArgs: '["smash"]',
      scores: [{ id: 'hsSmash', icon: '{i:trophy}', label: 'Rekor' }]
    },
    create: createSmashGame,
    mapTitle: '{i:collision} Fizik Yıkım',
    hudTitle: () => '{i:collision} Fizik Yıkım — Sapan Arenası',
    launchOpts: {},
    isLevelRun: () => true,
    hints: ["Sapanı Çek-Bırak • Havadayken Dokun: 3'lü Bölünme", "Fareyle Çek-Bırak • Space: 3'lü Bölünme"]
  },
  // 5. oyun: seviyesiz, sonsuz mesafe yarışı; araç ve yükseltmeler Garaj'dan (js/ui/garage.js)
  apex: {
    card: {
      emoji: '{i:snow-capped-mountain}', short: 'Apex', title: 'Apex Climb', genre: 'Fizik Yarış', music: 'Dust Rally',
      art: 'from-amber-400 via-orange-500 to-orange-800', accent: 'text-[#ffd166]', ring: 'border-amber-400/40',
      btn: 'from-amber-400 to-orange-500',
      desc: 'Tepeleri tırman, havada takla at, yakıt bidonlarını kaçırma. Kask yere değerse tur biter!',
      playBtnId: 'apexPlayBtn', playArgs: '["apex"]',
      altAction: 'openGarage', altArgs: '[]', altLabel: '{i:wrench} Garaj',
      scores: [{ id: 'hsApex', icon: '{i:chequered-flag}', label: 'En uzak (m)' }],
      stageUI: true // v1.7.0 etap seçimi; v2.2.0: 8 biyom sekmesi + 5'li etap kartı + Günün Etabı + Sonsuz Mod
    },
    create: createApexGame,
    mapTitle: '{i:snow-capped-mountain} Apex Climb',
    hudTitle: (_lr, o = {}) => {
      if (o.endless) return '{i:gi-infinity} Sonsuz Mod';
      const st = getStage(o.stage ?? apexState().stage);
      if (o.daily) return `{i:calendar} ${st.icon} Etap ${st.id}${o.dailyTrial && o.vehicle ? ` • {i:wrapped-gift} ${getVehicle(o.vehicle).emoji}` : ''}`;
      return getTestDrive() ? `{i:clapper-board} Test Sürüşü • ${st.icon} Etap ${st.id} • ${getVehicle(getTestDrive()).name}` : `${st.icon} Etap ${st.id}: ${st.short}`;
    },
    launchOpts: {},
    isLevelRun: () => false,
    hints: ['Sağ yarı: GAZ • Sol yarı: FREN — Havada: Gaz arkaya, Fren öne yatırır', '→ / D: Gaz • ← / A: Fren — Havada yatırarak takla at']
  }
};
export const GAME_IDS = Object.keys(GAMES);
export function getGame(mode) { return GAMES[mode] || null; }
// Vitrin sırasına göre bir sonraki oyun (bitiş ekranındaki "Sonraki Oyun")
export function nextGameId(mode) {
  const i = GAME_IDS.indexOf(mode);
  return GAME_IDS[(i + 1) % GAME_IDS.length];
}
// Hangi oyun başlatma seçenekleri seviyeli oynanıştır
export function isLevelRun(mode, opts = {}) {
  const g = GAMES[mode];
  return g ? g.isLevelRun(opts) : false;
}
// Bölüm haritası başlıkları ve haritadan başlatma seçenekleri (kayıt defterinden türetilir)
export const MODE_TITLES = Object.fromEntries(GAME_IDS.map((id) => [id, GAMES[id].mapTitle]));
export const MODE_LAUNCH_OPTS = Object.fromEntries(GAME_IDS.map((id) => [id, GAMES[id].launchOpts]));
