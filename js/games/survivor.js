/* SnapArcade AI — games/survivor.js (v2.6.0 uyumluluk katmanı)
 * Eski Siber Hayatta Kalma yerini Turbo Otoyol (js/games/highway.js) oyununa bıraktı.
 * Mevcut içe aktarma ve test uyumluluğu için dışa aktarımlar korunur.
 */
import { createHighwayGame } from './highway.js';

export const SURVIVOR_ENEMIES = {
  grunt:   { name: 'Sedan',   r: 16, hp: 1, spd: 120, dmg: 22, xp: 1, col: '#94a3b8', w: 5 },
  runner:  { name: 'Polis',   r: 16, hp: 2, spd: 165, dmg: 24, xp: 2, col: '#3b82f6', w: 2 },
  tank:    { name: 'Tır',     r: 24, hp: 3, spd: 85,  dmg: 32, xp: 4, col: '#ef4444', w: 1.5 },
  shooter: { name: 'Taksi',   r: 16, hp: 1, spd: 130, dmg: 22, xp: 2, col: '#facc15', w: 2 },
  bomber:  { name: 'Barikat', r: 18, hp: 1, spd: 0,   dmg: 22, xp: 2, col: '#f59e0b', w: 2 }
};
export const SURVIVOR_UPGRADES = [
  { id: 'multi',  label: '{i:high-voltage} Çift Namlu', desc: 'Özel silah ikiz atış yapar', max: 5 },
  { id: 'dmg',    label: '{i:fire} +%25 Hasar', desc: 'Barikat ve Boss hasarı artar', max: 99 },
  { id: 'rate',   label: '{i:rocket} Hızlı Dolum', desc: 'Cephane daha hızlı dolar', max: 8 },
  { id: 'speed',  label: '{i:racing-car} Turbo Motor', desc: 'Üst hız artar', max: 6 },
  { id: 'orb',    label: '{i:shield} Çelik Tampon', desc: 'Çarpışma direnci artar', max: 4 },
  { id: 'magnet', label: '{i:magnet} Altın Mıknatısı', desc: 'Yoldaki altınları uzaktan çeker', max: 5 },
  { id: 'heal',   label: '{i:red-heart} Tamir Kiti', desc: 'Araç zırhını yeniler', max: 99 }
];

export function createSurvivorGame(W, H, opts = {}) {
  return createHighwayGame(W, H, opts);
}
