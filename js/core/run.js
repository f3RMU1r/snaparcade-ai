/* SnapArcade AI — core/run.js
 * Oyun turu yöneticisi (Run Director): 4 mini oyunun ortak oynanış derinliği.
 *  - Dinamik tempo eğrisi: ilk 10 sn rahat (x0.82), sonra kademeli hızlanma (en fazla x1.45)
 *  - Ateş dalgası (Fever): her 30-40 sn'de 6 sn'lik bonus dalga (skor x2 + oyuna özel ödül deseni)
 *  - Kombo: kısa pencere içinde art arda başarı -> çarpan (x1 .. x4), tonu yükselen efekt
 *  - Süreli güçlendirmeler: Kalkan / Mıknatıs / 2x Skor / Yavaş Çekim / Ağır Top (kalan süre göstergeli)
 *  - Ekipman bonusları (loadout.js): başlangıç kalkanı, skor/altın çarpanı, mıknatıs yarıçapı, kombo koruması
 *  - Rekor motivasyonu: rekora yaklaşınca ve geçince hafif görsel/sesli tepki
 * Tek örnek (singleton): engine her launchGame'de start() ile sıfırlar; oyunlar Run.* çağırır.
 * Tahsis yok denecek kadar az: güçlendirme nesneleri sabit havuzdan (8) gelir. shadowBlur kullanılmaz.
 */
import { AudioManager } from './audio-manager.js';
import { Juice, tint } from './juice.js';
import { drawText } from '../ui/icons.js';
import { getLang } from './i18n.js';

export const POWERS = {
  shield: { icon: '{i:shield}', label: 'Kalkan', col: '#38bdf8', dur: 7 },
  magnet: { icon: '{i:magnet}', label: 'Mıknatıs', col: '#f472b6', dur: 8 },
  x2:     { icon: '2x', label: 'Skor', col: '#facc15', dur: 8 },
  slow:   { icon: '{i:hourglass-not-done}', label: 'Yavaş', col: '#a78bfa', dur: 5 },
  heavy:  { icon: '{i:bomb}', label: 'Ağır Top', col: '#fb923c', dur: 10 }
};
const POWER_KEYS = Object.keys(POWERS);
const MAX_PICKUPS = 8;
const COMBO_WINDOW = 2.6;

function makeRun() {
  const timers = Object.fromEntries(POWER_KEYS.map((k) => [k, 0]));
  const timerMax = Object.fromEntries(POWER_KEYS.map((k) => [k, 1]));
  const pickups = Array.from({ length: MAX_PICKUPS }, () => ({ active: false, x: 0, y: 0, vx: 0, kind: 'shield', t: 0, life: 0 }));
  let s = null;

  function fresh(mode, opts) {
    const lo = { shields: 0, scoreMul: 1, magnetMul: 1, coinMul: 1, comboGuard: 0, powerDurMul: 1, comboBonus: 0, feverBonus: 0, ...(opts.loadout || {}) };
    for (const k of POWER_KEYS) timers[k] = 0;
    for (const p of pickups) p.active = false;
    s = {
      mode, lo, t: 0, best: Math.max(0, Math.round(opts.best || 0)), score: 0,
      shields: lo.shields || 0, comboGuard: lo.comboGuard || 0,
      combo: 0, comboT: 0, comboMax: COMBO_WINDOW, maxCombo: 0,
      fever: 0, feverMax: 6, nextFever: 30 + Math.random() * 10, feverCount: 0,
      nearShown: false, recordShown: false,
      stats: { awards: 0, powerups: 0, absorbed: 0, guardUsed: 0, nearMiss: 0 }
    };
    return s;
  }
  fresh('none', {});

  const api = {
    POWERS,
    /** Yeni tur. opts: { best, loadout } */
    start(mode, opts = {}) { fresh(mode, opts); api.onFever = null; api.viewX = 0; api.viewY = 0; return api; },
    get t() { return s.t; },
    get mode() { return s.mode; },
    get loadout() { return s.lo; },
    get combo() { return s.combo; },
    get maxCombo() { return s.maxCombo; },
    get fever() { return s.fever > 0; },
    get feverLeft() { return s.fever; },
    get shields() { return s.shields; },
    /** Tempo eğrisi: 0-10 sn rahat, 10-14 sn yumuşak geçiş, sonra dakikada ~+0.25. Yavaş çekimde x0.6. */
    get tempo() {
      const t = s.t;
      let k;
      if (t < 10) k = 0.82;
      else if (t < 14) k = 0.82 + (t - 10) / 4 * 0.18;
      else k = Math.min(1.45, 1 + (t - 14) / 240);
      return timers.slow > 0 ? k * 0.6 : k;
    },
    /** Yeni desenler için kademe: 0 (ilk 20 sn), 1 (20-50 sn), 2 (50 sn+) */
    get phase() { return s.t < 20 ? 0 : s.t < 50 ? 1 : 2; },
    get magnetMul() { return s.lo.magnetMul * (timers.magnet > 0 ? 2.6 : 1); },
    has(kind) { return timers[kind] > 0; },
    timeLeft(kind) { return timers[kind] || 0; },

    /** Sabit adım güncellemesi (engine çağırır; açılış kartında ve hitstop'ta çağrılmaz). */
    update(dt) {
      s.t += dt;
      for (const k of POWER_KEYS) if (timers[k] > 0) timers[k] = Math.max(0, timers[k] - dt);
      if (s.comboT > 0) { s.comboT -= dt; if (s.comboT <= 0 && s.combo > 0) s.combo = 0; }
      if (s.fever > 0) {
        s.fever -= dt;
        if (s.fever <= 0) { s.fever = 0; s.nextFever = s.t + 30 + Math.random() * 10; }
      } else if (s.t >= s.nextFever) {
        s.fever = s.feverMax = 6 + s.lo.feverBonus; s.feverCount++; // kalıcı yükseltme: +1 sn / seviye
        AudioManager.sfx('fever');
        Juice.text(api.hudX, 120, '{i:fire} ATEŞ DALGASI!', { color: '#fb923c', size: 18, life: 1.3, force: true });
        Juice.shake(2.5, 0.2);
        api.onFever?.(s.feverCount);
      }
      for (const p of pickups) {
        if (!p.active) continue;
        p.t += dt; p.life -= dt; p.x += p.vx * dt;
        if (p.life <= 0 || p.x < -40) p.active = false;
      }
    },
    hudX: 180,
    // Kameralı oyunlarda (Siber Hayatta Kalma) dünya -> ekran kayması; yazılar ekran koordinatında çizilir
    viewX: 0,
    viewY: 0,

    /** Skor ödülü: taban x kombo x ateş x 2x x silah çarpanı. Yükselen yazı gösterir, eklenen puanı döndürür. */
    award(base, x, y, opts = {}) {
      const comboMul = 1 + Math.min(3, Math.floor(s.combo / 3) * 0.5);
      const mul = comboMul * (s.fever > 0 ? 2 : 1) * (timers.x2 > 0 ? 2 : 1) * s.lo.scoreMul;
      const pts = Math.max(1, Math.round(base * mul));
      s.stats.awards++;
      if (x != null && opts.popup !== false) {
        Juice.text(x, y, `+${pts}`, { color: opts.color || (mul >= 2 ? '#fb923c' : '#ffd166'), size: mul >= 2 ? 16 : 13 });
        Juice.spark(x, y + 6, opts.color || '#ffd166', mul >= 2 ? 7 : 4); // v1.6.0 puan kıvılcımı
      }
      return pts;
    },
    /** Kombo artır (başarılı vuruş/toplama). Her 3 kademede ve x3+ seviyede yazı + tonu yükselen efekt. */
    hit(x, y, opts = {}) {
      s.combo++; s.comboT = s.comboMax = (opts.window || COMBO_WINDOW) + s.lo.comboBonus; // kalıcı yükseltme: daha uzun pencere
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;
      if (s.combo >= 2) {
        Juice.comboSfx(s.combo);
        if (x != null && (s.combo === 3 || s.combo % 5 === 0)) Juice.text(x, y - 18, `x${s.combo} KOMBO`, { color: '#00f5d4', size: 15, force: true });
      }
      return s.combo;
    },
    /** Kombo bozulur (hasar/ıska). Füzyon koruması bir kez (ve her ateş dalgasında bir kez daha) kurtarır. */
    breakCombo(force = false) {
      if (s.combo < 3) { s.combo = 0; return false; }
      if (!force && s.comboGuard > 0) {
        s.comboGuard--; s.stats.guardUsed++;
        Juice.text(api.hudX, 96, '{i:dna} KOMBO KORUNDU', { color: '#c4b5fd', size: 13, force: true });
        return true;
      }
      s.combo = 0;
      return false;
    },
    /** Kombo sessizce sıfırlanır (tur bazlı oyunlarda yeni atış). Koruma harcanmaz. */
    resetCombo() { s.combo = 0; s.comboT = 0; },
    /** Ekipman kalkanlarını başka bir ödüle çevirmek için alır (Sapan: ek atış). */
    takeShields() { const n = s.shields; s.shields = 0; return n; },
    /** Hasarı kalkan emerse true. Süreli kalkan önce, sonra ekipman kalkanı harcanır. */
    absorb(x, y) {
      if (timers.shield > 0) { s.stats.absorbed++; return true; }
      if (s.shields > 0) {
        s.shields--; s.stats.absorbed++;
        AudioManager.sfx('shield');
        if (x != null) { Juice.burst(x, y, '#38bdf8', 12, 190); Juice.text(x, y - 24, '{i:shield} KALKAN!', { color: '#7dd3fc', size: 14, force: true }); }
        Juice.shake(2, 0.12);
        return true;
      }
      return false;
    },
    /** Güçlendirme etkinleştir (süreler üst üste eklenmez, yenilenir). opts.exact: süre yükseltmeyle uzamaz (ör. devam kalkanı 3 sn). */
    power(kind, dur, x, y, opts = {}) {
      if (!POWERS[kind]) return;
      const d = (dur || POWERS[kind].dur) * (opts.exact ? 1 : s.lo.powerDurMul); // kalıcı yükseltme: +%15 / seviye
      timers[kind] = Math.max(timers[kind], d);
      timerMax[kind] = Math.max(timers[kind], 0.01);
      s.stats.powerups++;
      AudioManager.sfx('powerup');
      if (x != null) { Juice.burst(x, y, POWERS[kind].col, 14, 210); Juice.text(x, y - 22, `${POWERS[kind].icon} ${POWERS[kind].label.toLocaleUpperCase('tr-TR')}`, { color: POWERS[kind].col, size: 14, force: true }); }
    },
    nearMiss(x, y, base = 30) {
      s.stats.nearMiss++;
      const pts = api.award(base, null, null);
      Juice.text(x, y - 16, `YAKIN GEÇİŞ +${pts}`, { color: '#a5f3fc', size: 12 });
      api.hit(null, null);
      return pts;
    },
    /** Oyunlar HUD yazdıkları yerde güncel skoru bildirir -> rekor tepkisi. */
    setScore(score) {
      s.score = score;
      if (s.best <= 0) return;
      if (!s.nearShown && score >= s.best * 0.85 && score < s.best) {
        s.nearShown = true;
        Juice.text(api.hudX, 100, 'REKORA ÇOK YAKIN!', { color: '#fde68a', size: 14, life: 1.1, force: true });
        AudioManager.sfx('combo', { pitch: 1.6 });
      }
      if (!s.recordShown && score > s.best) {
        s.recordShown = true;
        AudioManager.sfx('record');
        Juice.text(api.hudX, 110, '{i:trophy} REKOR!', { color: '#ffd166', size: 22, life: 1.4, force: true });
        Juice.burst(api.hudX, 110, '#ffd166', 16, 240);
        Juice.shake(3, 0.2);
      }
    },
    get recordBeaten() { return s.recordShown; },

    /* ---- Dünyada toplanabilir güçlendirmeler (sabit havuz) ---- */
    spawnPickup(x, y, kind, life = 12, vx = 0) {
      const p = pickups.find((q) => !q.active);
      if (!p) return null;
      p.active = true; p.x = x; p.y = y; p.vx = vx; p.kind = kind; p.t = 0; p.life = life;
      return p;
    },
    activePickups() { return pickups.filter((p) => p.active).length; },
    /** Oyuncu (px,py) yarıçap r içindeki güçlendirmeyi alır; mıknatısla yakındakiler çekilir. */
    collectPickups(px, py, r, dt = 0, onCollect = null) {
      const pull = 70 * api.magnetMul;
      for (const p of pickups) {
        if (!p.active) continue;
        const dx = px - p.x, dy = py - p.y, d = Math.hypot(dx, dy);
        if (d < r + 14) {
          p.active = false;
          // Oyuna özel etki (ör. Sapan'da kalkan = +1 atış); true dönerse varsayılan süreli güç uygulanmaz
          if (!(onCollect && onCollect(p.kind, p.x, p.y))) api.power(p.kind, 0, p.x - api.viewX, p.y - api.viewY);
          continue;
        }
        if (dt > 0 && d < pull) { const k = Math.min(1, dt * 5); p.x += dx * k * 0.5; p.y += dy * k * 0.5; }
      }
    },
    drawPickups(g, ox = 0, oy = 0) {
      for (const p of pickups) {
        if (!p.active) continue;
        const def = POWERS[p.kind];
        const x = p.x - ox, y = p.y - oy + Math.sin(p.t * 4) * 3;
        const blink = p.life < 2.5 && Math.floor(p.t * 8) % 2;
        g.globalAlpha = blink ? 0.45 : 1;
        g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2);
        g.fillStyle = 'rgba(8, 12, 28, 0.82)'; g.fill();
        g.lineWidth = 2.5; g.strokeStyle = def.col; g.stroke();
        g.beginPath(); g.arc(x, y, 19 + Math.sin(p.t * 6) * 1.5, p.t * 3, p.t * 3 + 1.6); g.lineWidth = 1.5; g.stroke();
        g.font = '900 15px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#fff'; drawText(g, def.icon, x, y + 1);
      }
      g.globalAlpha = 1; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    },

    /** Ortak tuval HUD'u: etkin güçlendirmeler (kalan süre çubuğu), kalkan sayısı, kombo ve ateş dalgası. */
    drawHud(g, w) {
      api.hudX = w / 2;
      // v1.7.0 tam ekran: yüzen DOM HUD'un altına kayar (api.hudTop: motorun ölçtüğü üst pay)
      const off = Math.max(0, (api.hudTop || 0) + 6 - 50);
      if (off) { g.save(); g.translate(0, off); }
      let y = 50;
      const chip = (icon, txt, col, frac) => {
        g.fillStyle = 'rgba(8, 12, 28, 0.72)';
        g.beginPath(); g.roundRect(8, y, 74, 20, 10); g.fill();
        g.lineWidth = 1.2; g.strokeStyle = col; g.stroke();
        if (frac != null) { g.fillStyle = col; g.fillRect(14, y + 16, Math.max(0, 62 * frac), 2.5); }
        g.font = '800 11px Outfit, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
        g.fillStyle = '#fff'; drawText(g, `${icon} ${txt}`, 14, y + 9);
        y += 24;
      };
      const en = getLang() === 'en'; // v2.8.1
      for (const k of POWER_KEYS) {
        if (timers[k] > 0) chip(POWERS[k].icon, `${Math.ceil(timers[k])} ${en ? 's' : 'sn'}`, POWERS[k].col, timers[k] / timerMax[k]);
      }
      if (s.shields > 0) chip('{i:shield}', `x${s.shields}`, '#38bdf8', null);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      if (s.combo >= 2) {
        g.font = '900 14px Outfit, sans-serif';
        g.lineWidth = 3; g.strokeStyle = 'rgba(7,10,22,0.9)';
        const txt = `x${s.combo} ${en ? 'COMBO' : 'KOMBO'}`;
        const cc = tint('#00f5d4'); // tema vurgusu
        g.fillStyle = cc; drawText(g, txt, w / 2, 62, true);
        g.fillRect(w / 2 - 30, 72, 60 * Math.max(0, s.comboT / s.comboMax), 2);
      }
      if (s.fever > 0) {
        g.font = '900 13px Outfit, sans-serif';
        const txt = en ? `{i:fire} FEVER WAVE x2 • ${Math.ceil(s.fever)} s` : `{i:fire} ATEŞ DALGASI x2 • ${Math.ceil(s.fever)} sn`;
        g.lineWidth = 3; g.strokeStyle = 'rgba(7,10,22,0.9)';
        g.fillStyle = '#fb923c'; drawText(g, txt, w / 2, 84, true);
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      if (off) g.restore();
    },
    onFever: null,
    debug() {
      return { mode: s.mode, t: +s.t.toFixed(2), tempo: +api.tempo.toFixed(3), phase: api.phase, fever: +s.fever.toFixed(2), feverMax: s.feverMax, comboMax: +s.comboMax.toFixed(2), timerMax: { ...timerMax }, nextFever: +s.nextFever.toFixed(1),
        feverCount: s.feverCount, combo: s.combo, maxCombo: s.maxCombo, shields: s.shields, comboGuard: s.comboGuard, best: s.best, score: s.score,
        nearShown: s.nearShown, recordShown: s.recordShown, timers: { ...timers }, pickups: api.activePickups(), pickupList: pickups.filter((p) => p.active).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), kind: p.kind })), loadout: { ...s.lo }, stats: { ...s.stats } };
    },
    /** Test kancası: zamanı ileri sar (ateş dalgası / tempo doğrulaması) */
    __skip(sec) { s.t += sec; },
    __forceFever() { s.nextFever = s.t; }
  };
  return api;
}

export const Run = makeRun();
