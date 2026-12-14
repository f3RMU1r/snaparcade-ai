/* SnapArcade AI — games/registry.js
 * Oyun kayıt defteri: tüm oyunlar tek bir GAMES nesnesinden tanıtılır.
 */
import { createPlatformerGame } from './platformer.js';
import { createSkyGame } from './sky.js';
import { createSmashGame } from './smash.js';
import { createSurvivorGame } from './survivor.js';

/* =========================================================================
   OYUN KAYIT DEFTERİ: her oyun tek bir kayıtla tanıtılır.
   Yeni bir oyun eklemek için: js/games/<oyun>.js dosyasını yaz, buraya bir kayıt ekle
   (create, başlıklar, kontrol ipucu, başlatma seçenekleri, seviyeli mi) ve LEVEL_MODES'a ekle.
   İç anahtar 'arena' = Siber Hayatta Kalma (eski kayıtlarla uyum için değişmedi).
   ========================================================================= */
export const GAMES = {
  platformer: {
    create: createPlatformerGame,
    mapTitle: '🏃 Fotoğraf Parkuru',
    hudTitle: () => '🏃 Fotoğraf Parkuru',
    launchOpts: {},
    isLevelRun: () => true,
    hints: ['Sol: Kaydır Yürü • Sağ: Dokun Zıpla / Kaydır Dash', '←/→ veya A/D: Yürü • Space: Zıpla • Shift: Dash']
  },
  arena: {
    create: createSurvivorGame,
    mapTitle: '🧟 Siber Hayatta Kalma',
    hudTitle: (levelRun) => (levelRun ? '🧟 Siber Hayatta Kalma' : '♾️ Sonsuz Hayatta Kalma'),
    launchOpts: { tower: true },
    isLevelRun: (opts) => !!opts.tower || (!opts.endless && !opts.quick && !opts.tournament),
    hints: ['Sürükle: Her Yöne Hareket • Silah Otomatik Ateş Eder', 'WASD / Oklar: Hareket • Silah Otomatik Ateş Eder']
  },
  sky: {
    create: createSkyGame,
    mapTitle: '🚀 Gökyüzü Seferi',
    hudTitle: (levelRun) => (levelRun ? '🚀 Gökyüzü Seferi' : '♾️ Sonsuz Mod'),
    launchOpts: { campaign: true },
    isLevelRun: (opts) => !!opts.campaign,
    hints: ['Basılı Tut: Yüksel • Sağa Kaydır / Çift Dokun: Turbo Dash', 'Space basılı: Yüksel • Shift: Turbo Dash']
  },
  smash: {
    create: createSmashGame,
    mapTitle: '💥 Fizik Yıkım',
    hudTitle: () => '💥 Fizik Yıkım — Sapan Arenası',
    launchOpts: {},
    isLevelRun: () => true,
    hints: ["Sapanı Çek-Bırak • Havadayken Dokun: 3'lü Bölünme", "Fareyle Çek-Bırak • Space: 3'lü Bölünme"]
  }
};
export const GAME_IDS = Object.keys(GAMES);
export function getGame(mode) { return GAMES[mode] || null; }
// Hangi oyun başlatma seçenekleri seviyeli oynanıştır
export function isLevelRun(mode, opts = {}) {
  const g = GAMES[mode];
  return g ? g.isLevelRun(opts) : false;
}
// Bölüm haritası başlıkları ve haritadan başlatma seçenekleri (kayıt defterinden türetilir)
export const MODE_TITLES = Object.fromEntries(GAME_IDS.map((id) => [id, GAMES[id].mapTitle]));
export const MODE_LAUNCH_OPTS = Object.fromEntries(GAME_IDS.map((id) => [id, GAMES[id].launchOpts]));
