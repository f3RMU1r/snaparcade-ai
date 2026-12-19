/* SnapArcade AI — games/survivor.js
 * Oyun: Siber Hayatta Kalma (iç mod anahtarı 'arena').
 */
import { LEVEL_BLUEPRINTS, WORLDS, clampLevel, getBlueprint, levelRng, worldOf } from '../config/worlds.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, activePointers, bindCanvasTouch, keys, setHudText, stickVector, uiInsets } from '../core/engine.js';
import { Juice, prefersReducedMotion } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, getActiveWeapon, progressQuest, state } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { finishGame } from '../ui/ui.js';
import { arenaParams, arenaXpNeed } from '../config/difficulty.js';
import { castShadowTop, createDepth } from '../core/depth.js';
import { drawSkin, skinFor } from '../core/skinfx.js';
import { drawText } from '../ui/icons.js';

/* =========================================================================
   11. GAME MODE 2: {i:person-zombie} SİBER HAYATTA KALMA (CYBER SURVIVOR)
   Tek parmak: tuvalde sürükle = yüzen joystick (360°) • Silah otomatik nişan alır.
   XP kristali -> 3'lü yükseltme seçimi • Sefer: dalga sayacı + Dev/Mega Boss • Sonsuz Mod.
   Oyun dünyası ekrandan büyüktür; kamera kahramanı izler.
   ========================================================================= */
export const SURVIVOR_ENEMIES = {
  grunt: { name: 'Dron', r: 14, hp: 16, spd: 72, dmg: 10, xp: 1, col: '#ff2e93', w: 5 },
  runner: { name: 'Sürücü', r: 10, hp: 9, spd: 138, dmg: 7, xp: 1, col: '#facc15', w: 3 },
  tank: { name: 'Tank', r: 23, hp: 75, spd: 44, dmg: 18, xp: 4, col: '#f97316', w: 1.4 },
  shooter: { name: 'Nişancı', r: 13, hp: 20, spd: 62, dmg: 8, xp: 2, col: '#22c55e', w: 1.6 },
  bomber: { name: 'Patlayıcı', r: 14, hp: 14, spd: 98, dmg: 24, xp: 2, col: '#ef4444', w: 1.6 }
};
export const SURVIVOR_UPGRADES = [
  { id: 'multi', label: '{i:high-voltage} +1 Çoklu Atış', desc: 'Her atışta bir mermi daha', max: 5 },
  { id: 'dmg', label: '{i:fire} +%25 Hasar', desc: 'Tüm silah hasarı artar', max: 99 },
  { id: 'rate', label: '{i:rocket} +%20 Atış Hızı', desc: 'Silah daha sık ateş eder', max: 8 },
  { id: 'speed', label: '{i:running-shoe} +%15 Hareket Hızı', desc: 'Daha hızlı koşarsın', max: 6 },
  { id: 'orb', label: '{i:shield} Dönen Kalkan Küresi', desc: 'Etrafında dönüp düşmana çarpar', max: 4 },
  { id: 'magnet', label: '{i:magnet} Geniş Mıknatıs', desc: 'Kristalleri uzaktan çeker', max: 5 },
  { id: 'heal', label: '{i:red-heart} +35 Can', desc: 'Can yeniler, azami can +10', max: 99 }
];
export function createSurvivorGame(W, H, opts = {}) {
  const hero = getActiveHero();
  const weapon = getActiveWeapon();
  const campaign = !!opts.level;          // Sefer (Sv. 1-50) mi, Sonsuz Mod mu
  const L = campaign ? clampLevel(opts.level) : 1;
  const bp = campaign ? getBlueprint('arena', L) : null;
  let world = campaign ? bp.world : WORLDS[0];
  let pal = world.pal;
  const rng = levelRng('arena', L, 11);
  const rnd = () => (campaign ? rng() : Math.random());
  const heroImg = getCardImage(hero);
  // v1.6.0 görsel: arenanın altında iki parallax katman (yıldız/nebula + yüzen paneller) + kahraman modeli
  let depth = null, depthWorld = null;
  const skin = skinFor('arena');
  const weaponImg = getCardImage(weapon);
  const others = state.cards.filter((c) => c.role === 'hero' && c.id !== hero.id);
  const bossCard = others[Math.floor(rnd() * others.length)] || hero;
  const bossImg = getCardImage(bossCard);

  // ---- Arena (ekrandan büyük) ve sütun engelleri ----
  const AW = Math.round(Math.max(W * 2.2, 820)), AH = Math.round(Math.max(H * 1.7, 820));
  const pillars = [];
  const pillarCount = campaign ? bp.pillars : 2;
  for (let i = 0, tries = 0; i < pillarCount && tries < 60; tries++) {
    const r = 26 + rnd() * 18, x = 120 + rnd() * (AW - 240), y = 120 + rnd() * (AH - 240);
    if (Math.hypot(x - AW / 2, y - AH / 2) < 170) continue;            // başlangıç alanı boş
    if (pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + 90)) continue;
    pillars.push({ x, y, r }); i++;
  }

  // ---- Zorluk (v1.9.0: config/difficulty.js eğrisi) ----
  let lvlEff = L;                                   // Sonsuz Modda zamanla artar
  const tempoOf = () => world.phys.tempo;
  const DP = () => arenaParams(lvlEff);
  let D = DP();
  const hpScale = () => D.hpScale;
  const unlockedTypes = () => Object.keys(SURVIVOR_ENEMIES).filter((k) => lvlEff >= LEVEL_BLUEPRINTS.arena.enemies[k].unlock);
  const waveDur = campaign ? bp.waveTime : Infinity;
  const killGoal = campaign ? D.killGoal : Infinity;
  // Elit Muhafız (mini-boss): her 3 seviyede bir dalganın %45 / %75'inde; yenilince XP kristali + altın
  const eliteAt = campaign ? (D.elites >= 2 ? [0.45, 0.75] : D.elites === 1 ? [0.5] : []) : [];
  let eliteIdx = 0, eliteGold = 0, elitesKilled = 0, elitesSpawned = 0, bannerElite = false;

  // ---- Kahraman ----
  const pl = { x: AW / 2, y: AH / 2, r: 17, hp: 100 + (campaign ? L * 2 : 0), maxHp: 100 + (campaign ? L * 2 : 0), inv: 0, face: 1, vx: 0, vy: 0 };
  const up = { multi: 0, dmg: 0, rate: 0, speed: 0, orb: 0, magnet: 0, heal: 0 };
  const baseDmg = (9 + Math.round((weapon?.atk || 24) / 3)) * (1 + (L - 1) * 0.03);
  const dmgNow = () => baseDmg * Math.pow(1.25, up.dmg);
  let superT = 0; // v1.6.1 Süper Başlangıç
  const speedNow = () => 175 * (1 + 0.15 * up.speed) * (superT > 0 ? 1.4 : 1);
  const fireCd = () => Math.max(0.12, 0.6 / (1 + 0.2 * up.rate));
  const magnetR = () => 72 * (1 + 0.6 * up.magnet) * Run.magnetMul; // harita kartı + Mıknatıs güçlendirmesi
  // İleri bölümlerde sefer birkaç başlangıç gücüyle açılır (her 8 seviyede +1 seçim)
  let xp = 0, plvl = 1, pendingUps = campaign ? Math.floor((L - 1) / 8) : 0, paused = false, choices = [];
  const xpNeed = () => arenaXpNeed(plvl);   // v1.9.0: x1.28 / seviye (eski 5 + 4n)

  // ---- Sabit havuzlar (GC yok) ----
  const pool = (n) => Array.from({ length: n }, () => ({ active: false }));
  const take = (arr) => { for (let i = 0; i < arr.length; i++) if (!arr[i].active) { arr[i].active = true; return arr[i]; } return null; };
  const enemies = pool(120), bullets = pool(120), ebullets = pool(160), gems = pool(240), drops = pool(12), nums = pool(40);

  let t = 0, waveT = 0, spawnT = 0.6, fireT = 0.3, kills = 0, questKills = 0, score = 0, shake = 0, orbA = 0;
  let boss = null, bossBanner = 0, won = false, god = false, autopilot = false, nextMiniBoss = 60;
  let lastCoinT = 0, lastShotSfx = 0;
  let camX = pl.x - W / 2, camY = pl.y - H / 2;
  let bgLayer = null, bgWorld = world.id;
  const spawnedTypes = {};

  const clampArena = (o) => { o.x = Math.max(o.r, Math.min(AW - o.r, o.x)); o.y = Math.max(o.r, Math.min(AH - o.r, o.y)); };
  const pushOutPillars = (o) => {
    for (const p of pillars) {
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy), min = p.r + o.r;
      if (d < min && d > 0.001) { o.x = p.x + (dx / d) * min; o.y = p.y + (dy / d) * min; }
    }
  };
  function dmgNum(x, y, v, col = '#ffffff') {
    const n = take(nums); if (!n) return;
    n.x = x + (Math.random() - 0.5) * 10; n.y = y; n.v = Math.round(v); n.life = 0.65; n.col = col;
  }
  // Faz 3: tempo (seferde en fazla x1.2), ekran koordinatı yardımcıları, süreli güç düşüşleri
  const runK = () => (campaign ? Math.min(1.2, Run.tempo) : Run.tempo);
  const scr = (x, y) => [x - camX, y - camY];
  const SV_POWERS = ['shield', 'x2', 'slow'];
  let powerIdx = 0;
  const addShake = (v) => { if (!prefersReducedMotion()) shake = Math.max(shake, v); };
  Run.onFever = () => {
    // Bonus dalga: oyuncunun çevresinde 8 zayıf düşmanlık halka (ateş dalgasında öldürülenler x2 puan)
    const type = unlockedTypes()[0];
    for (let i = 0; i < 8; i++) {
      const e = spawnEnemy(type);
      if (!e) break;
      const a = (i / 8) * Math.PI * 2;
      e.x = Math.max(e.r, Math.min(AW - e.r, pl.x + Math.cos(a) * 230));
      e.y = Math.max(e.r, Math.min(AH - e.r, pl.y + Math.sin(a) * 230));
    }
  };
  function hurtPlayer(d) {
    if (pl.inv > 0 || god || won) return;
    if (Run.has('shield')) return;
    if (Run.absorb(...scr(pl.x, pl.y))) { pl.inv = 0.75; return; }
    Run.breakCombo();
    pl.hp -= d; pl.inv = 0.75; addShake(7);
    AudioManager.sfx('hit');
    ParticlePool.burst(pl.x, pl.y, '#ef4444', 10, 200, 0);
    dmgNum(pl.x, pl.y - 26, d, '#fca5a5');
  }
  function flushQuest() { if (questKills > 0) { progressQuest('q_survivor', questKills); questKills = 0; } }

  // ---- Düşman doğurma ----
  function pickType() {
    const types = unlockedTypes();
    let sum = 0; for (const k of types) sum += SURVIVOR_ENEMIES[k].w;
    let r = Math.random() * sum;
    for (const k of types) { r -= SURVIVOR_ENEMIES[k].w; if (r <= 0) return k; }
    return types[0];
  }
  function spawnEnemy(type) {
    const e = take(enemies); if (!e) return;
    const T = SURVIVOR_ENEMIES[type];
    let x = 0, y = 0;
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.max(W, H) * 0.62 + 40;
      x = Math.max(T.r, Math.min(AW - T.r, pl.x + Math.cos(a) * d));
      y = Math.max(T.r, Math.min(AH - T.r, pl.y + Math.sin(a) * d));
      if (Math.hypot(x - pl.x, y - pl.y) > 170) break;
    }
    // Elit varyant (Sv.4+): daha dayanıklı, iri, altın halkalı; 4x XP
    const elite = D.eliteP > 0 && Math.random() < D.eliteP;
    const hp = T.hp * hpScale() * (elite ? 2.2 : 1);
    Object.assign(e, { type, x, y, r: T.r * (elite ? 1.25 : 1), hp, maxHp: hp, spd: T.spd * tempoOf() * D.spdMul, dmg: Math.round(T.dmg * D.dmgMul * (elite ? 1.3 : 1)), xp: T.xp * (elite ? 4 : 1), col: T.col, flash: 0, shotT: 1 + Math.random() * 1.5, fuse: 0, orbCd: 0, mini: false, elite });
    if (elite) spawnedTypes.elite = (spawnedTypes.elite || 0) + 1;
    spawnedTypes[type] = (spawnedTypes[type] || 0) + 1;
    return e;
  }
  function killEnemy(e, byBomb = false) {
    e.active = false; kills++; questKills++;
    const [sx, sy] = scr(e.x, e.y);
    Run.hit(sx, sy, { window: 1.4 });
    score += Run.award(e.mini ? 300 : e.xp * 10, sx, sy - e.r, { popup: !!e.mini });
    if (e.mini) { Juice.hitstop(40); Juice.burst(sx, sy, '#ffd166', 12, 220); }
    Juice.ring(sx, sy, e.mini ? '#ffd166' : e.col, e.r + (e.mini ? 40 : 14), e.mini ? 0.4 : 0.24, e.mini ? 4 : 2);
    if (e.mini || e.type === 'tank') addShake(e.mini ? 5 : 2); // hafif kamera sarsıntısı
    if (Math.random() < 0.02 && Run.activePickups() < 2) Run.spawnPickup(e.x - 8, e.y, SV_POWERS[powerIdx++ % SV_POWERS.length], 14);
    ParticlePool.burst(e.x, e.y, e.col, e.mini ? 26 : 10, e.mini ? 300 : 200, 0);
    const g = take(gems);
    if (g) Object.assign(g, { x: e.x, y: e.y, v: e.mini ? 12 : e.xp, homing: false, sp: 0 });
    if (e.type === 'bomber' && !byBomb) explode(e.x, e.y, false);
    const r = Math.random();
    const dr = r < 0.025 ? 'heart' : r < 0.037 ? 'magnet' : r < 0.049 ? 'bomb' : null;
    if (dr || e.mini) { const d = take(drops); if (d) Object.assign(d, { x: e.x + 8, y: e.y, kind: dr || 'heart', t: 0 }); }
  }
  function damageEnemy(e, d) {
    e.hp -= d; e.flash = 0.08;
    dmgNum(e.x, e.y - e.r - 4, d);
    if (e.hp <= 0) killEnemy(e);
  }
  function explode(x, y, hurtsPlayer) {
    addShake(8);
    AudioManager.sfx('tnt');
    ParticlePool.burst(x, y, '#f97316', 22, 280, 0);
    ParticlePool.burst(x, y, '#ffd166', 12, 180, 0);
    if (hurtsPlayer && Math.hypot(pl.x - x, pl.y - y) < 78) hurtPlayer(Math.round(SURVIVOR_ENEMIES.bomber.dmg * (1 + lvlEff * 0.008)));
    for (const o of enemies) if (o.active && o.type !== 'bomber' && Math.hypot(o.x - x, o.y - y) < 78) damageEnemy(o, 30);
  }
  function fireEnemyBullet(x, y, a, spd, dmg) {
    const b = take(ebullets); if (!b) return;
    Object.assign(b, { x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 6, dmg, life: 4.5 });
  }

  // ---- Boss ----
  const BOSS_NAMES = LEVEL_BLUEPRINTS.arena.bosses;
  function spawnBoss(mini = false) {
    const mega = campaign && bp.mega && !mini;
    const pattern = campaign ? bp.bossPattern : Math.floor(t / 60) % 5;
    const hp = mini ? (campaign ? D.eliteHp : 160 + lvlEff * 25) : D.bossHp * (mega ? 1.6 : 1);
    const a = Math.random() * Math.PI * 2, d = Math.max(W, H) * 0.5;
    const b = {
      x: Math.max(60, Math.min(AW - 60, pl.x + Math.cos(a) * d)), y: Math.max(60, Math.min(AH - 60, pl.y + Math.sin(a) * d)),
      r: mega ? 50 : mini ? 32 : 40, hp, maxHp: hp, spd: 52 * tempoOf(), pattern, mega, mini, phase2: false,
      shotT: 1.6, ringT: 3.2, spinA: 0, chargeT: 3, charging: 0, tele: 0, cdx: 0, cdy: 0, flash: 0,
      name: `${mega ? '{i:crown} MEGA BOSS' : mini ? (campaign ? '{i:shield} Elit Muhafız' : '{i:high-voltage} Ara Boss') : '{i:skull} DEV BOSS'}: ${bossCard.name}`,
      dmg: Math.round(16 + lvlEff * 0.4)
    };
    if (mini) { miniBosses.push(b); } else { boss = b; bossBanner = 1.6; bannerElite = false; }
    AudioManager.sfx('ulti');
    addShake(6);
  }
  const miniBosses = [];
  function bossShots(b, dt) {
    const tempo = tempoOf() * (b.phase2 ? 1.3 : 1);
    const aim = Math.atan2(pl.y - b.y, pl.x - b.x);
    const bs = (190 + Math.min(60, lvlEff)) * tempoOf(), bd = Math.round(9 + lvlEff * 0.2);
    b.shotT -= dt * tempo;
    if (b.pattern === 4) {
      if (b.shotT <= 0) {
        b.shotT = 0.13; b.spinA += 0.42;
        fireEnemyBullet(b.x, b.y, b.spinA, bs * 0.85, bd);
        if (b.phase2 || b.mega) fireEnemyBullet(b.x, b.y, b.spinA + Math.PI, bs * 0.85, bd);
      }
    } else if (b.shotT <= 0) {
      if (b.pattern === 0) { b.shotT = 1.1; fireEnemyBullet(b.x, b.y, aim, bs * 1.1, bd); }
      else if (b.pattern === 1) { b.shotT = 1.4; for (let k = -1; k <= 1; k++) fireEnemyBullet(b.x, b.y, aim + k * 0.28, bs, bd); }
      else if (b.pattern === 2) { b.shotT = 2.2; b.spinA += 0.26; for (let k = 0; k < 12; k++) fireEnemyBullet(b.x, b.y, b.spinA + (k / 12) * Math.PI * 2, bs * 0.8, bd); }
      else { b.shotT = 1.6; fireEnemyBullet(b.x, b.y, aim, bs * 1.1, bd); }
      AudioManager.sfx('laser');
    }
    if (b.mega) {
      b.ringT -= dt * tempo;
      if (b.ringT <= 0) { b.ringT = 3.2; for (let k = 0; k < 10; k++) fireEnemyBullet(b.x, b.y, (k / 10) * Math.PI * 2 + t, bs * 0.7, bd); }
    }
    // Hücum deseni (Zehirli Orman): uyarı çizgisi -> hızlı atılma
    if (b.pattern === 3) {
      if (b.charging > 0) {
        b.charging -= dt; b.x += b.cdx * 430 * tempoOf() * dt; b.y += b.cdy * 430 * tempoOf() * dt;
      } else if (b.tele > 0) {
        b.tele -= dt;
        if (b.tele <= 0) b.charging = 0.45;
      } else {
        b.chargeT -= dt * tempo;
        if (b.chargeT <= 0) { b.chargeT = 3; b.tele = 0.6; b.cdx = Math.cos(aim); b.cdy = Math.sin(aim); }
      }
    }
  }
  function updateBoss(b, dt) {
    if (b.flash > 0) b.flash -= dt;
    if (!b.phase2 && b.hp < b.maxHp * 0.5) { b.phase2 = true; b.spd *= 1.25; addShake(5); }
    if (!(b.pattern === 3 && (b.charging > 0 || b.tele > 0))) {
      const dx = pl.x - b.x, dy = pl.y - b.y, d = Math.hypot(dx, dy) || 1;
      const want = d > 150 ? 1 : -0.4;
      b.x += (dx / d) * b.spd * want * dt; b.y += (dy / d) * b.spd * want * dt;
    }
    clampArena(b); pushOutPillars(b);
    bossShots(b, dt);
    if (Math.hypot(pl.x - b.x, pl.y - b.y) < b.r + pl.r) hurtPlayer(b.dmg);
  }
  function hitBoss(b, d) {
    b.hp -= d; b.flash = 0.07;
    dmgNum(b.x + (Math.random() - 0.5) * b.r, b.y - b.r - 6, d, '#ffd166');
  }

  // ---- Yükseltme seçimi (oyun duraklar) ----
  function openUpgrades() {
    paused = true;
    activePointers.clear();
    const avail = SURVIVOR_UPGRADES.filter((u) => up[u.id] < u.max);
    choices = [];
    while (choices.length < 3 && avail.length) choices.push(avail.splice(Math.floor(Math.random() * avail.length), 1)[0]);
    const box = document.getElementById('upgradeChoices');
    box.replaceChildren(...choices.map((u, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'arcade-btn w-full text-left px-4 py-3 rounded-2xl bg-slate-900/95 border-2 border-cyan-400/60 active:scale-95';
      const lv = up[u.id];
      b.innerHTML = `<div class="flex items-center justify-between gap-2"><span class="text-sm sm:text-base font-black text-white"></span><span class="text-[10px] font-black text-cyan-300 shrink-0"></span></div><div class="text-[11px] text-slate-300 mt-0.5"></div>`;
      const [name, lvTag] = b.querySelectorAll('span');
      name.textContent = `${i + 1}. ${u.label}`;
      lvTag.textContent = u.max < 99 ? `${lv}/${u.max}` : (lv ? `x${lv}` : 'YENİ');
      b.lastElementChild.textContent = u.desc;
      b.onclick = (e) => { e.preventDefault(); pickUpgrade(i); };
      return b;
    }));
    document.getElementById('upgradeTitle').textContent = t < 0.5 ? `{i:high-voltage} BAŞLANGIÇ GÜCÜ (${pendingUps} seçim)` : '{i:up-arrow} SEVİYE ATLADIN! Bir güç seç';
    document.getElementById('upgradeOverlay').classList.remove('hidden');
    AudioManager.sfx('win');
  }
  function pickUpgrade(i) {
    const u = choices[i];
    if (!paused || !u) return;
    up[u.id]++;
    if (u.id === 'heal') { pl.maxHp += 10; pl.hp = Math.min(pl.maxHp, pl.hp + 35); }
    AudioManager.sfx('click');
    ParticlePool.burst(pl.x, pl.y, pal.a, 16, 220, 0);
    document.getElementById('upgradeOverlay').classList.add('hidden');
    paused = false; choices = [];
    pendingUps--;
    if (pendingUps > 0) openUpgrades();
  }

  // ---- Dokunma: herhangi bir yere dokun-sürükle = yüzen joystick ----
  bindCanvasTouch({ down(p) { if (!paused) p.role = 'stick'; } });
  function stickInput() {
    let best = null;
    for (const p of activePointers.values()) if (p.role === 'stick' && (!best || p.t0 > best.t0)) best = p;
    return best ? stickVector(best) : { x: 0, y: 0, m: 0 };
  }

  function nearestTarget() {
    let best = null, bd = 380 * 380;
    const cand = (o) => { const d = (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2; if (d < bd) { bd = d; best = o; } };
    for (const e of enemies) if (e.active) cand(e);
    for (const b of miniBosses) cand(b);
    if (boss) cand(boss);
    return best;
  }
  function fire() {
    const tg = nearestTarget();
    if (!tg) return false;
    const a = Math.atan2(tg.y - pl.y, tg.x - pl.x), n = 1 + up.multi;
    for (let k = 0; k < n; k++) {
      const b = take(bullets); if (!b) break;
      const aa = a + (k - (n - 1) / 2) * 0.14;
      Object.assign(b, { x: pl.x, y: pl.y, vx: Math.cos(aa) * 560, vy: Math.sin(aa) * 560, a: aa, r: 6, life: 0.85, dmg: dmgNow() });
    }
    pl.face = Math.cos(a) >= 0 ? 1 : -1;
    if (t - lastShotSfx > 0.2) { lastShotSfx = t; AudioManager.sfx('laser'); }
    return true;
  }

  function endRun(victory) {
    flushQuest();
    if (campaign && victory) {
      const hpFrac = Math.max(0, pl.hp) / pl.maxHp;
      const stars = hpFrac > 0.6 ? 3 : hpFrac > 0.3 ? 2 : 1;
      finishGame(true, score + L * 40 + Math.round(hpFrac * 300), 'Siber Hayatta Kalma',
        `${boss ? boss.name : 'Boss'} yok edildi! ${kills} düşman${elitesKilled ? ` • {i:shield} ${elitesKilled} elit` : ''}${bp.mega ? ' (2x altın)' : ''}`, { stars, goldMult: bp.mega ? 2 : 1, goldBonus: eliteGold });
    } else if (campaign) {
      finishGame(false, score, 'Siber Hayatta Kalma', `Siber sürü seni alt etti • ${kills} düşman`, { goldBonus: eliteGold });
    } else {
      const mm = Math.floor(t / 60), ss = String(Math.floor(t % 60)).padStart(2, '0');
      finishGame(false, score + Math.floor(t) * 5, 'Sonsuz Hayatta Kalma', `${mm}:${ss} hayatta kaldın • ${kills} düşman`);
    }
  }

  return {
    ownParticles: true, // parçacıklar kamera dönüşümü içinde çizilir
    debug() {
      return { level: L, campaign, world: world.id, waveTime: waveDur, killGoal, xpNeed: xpNeed(), elites: eliteAt.length, elitesSpawned, elitesKilled, eliteGold, eliteHp: D.eliteHp, hpScale: +D.hpScale.toFixed(3), bossHp: D.bossHp, enemies: unlockedTypes(), pillars: pillars.length,
        bossPattern: campaign ? bp.bossPattern : null, mega: campaign ? !!bp.mega : false, AW, AH, kills, t: +t.toFixed(2),
        hp: Math.round(pl.hp), maxHp: pl.maxHp, x: Math.round(pl.x), y: Math.round(pl.y), xp, plvl, paused, up: { ...up },
        boss: boss ? { hp: Math.round(boss.hp), maxHp: Math.round(boss.maxHp), name: boss.name, pattern: boss.pattern } : null,
        bullets: bullets.filter((b) => b.active).length, active: enemies.filter((e) => e.active).length, spawned: { ...spawnedTypes }, score };
    },
    __testWin() { won = true; },
    // Reklamla devam: yarım can, 2.5 sn dokunulmazlık, yakındaki düşman ve mermiler temizlenir (ödülsüz)
    revive() {
      pl.hp = pl.maxHp; pl.inv = 3; // reklamla devam: tam can + 3 sn dokunulmazlık
      for (const e of enemies) if (e.active && Math.hypot(e.x - pl.x, e.y - pl.y) < 200) e.active = false;
      for (const b of ebullets) b.active = false;
    },
    __god(on = true) { god = on; },
    __killElites() { for (const b of miniBosses) b.hp = 0; return miniBosses.length; },
    __hpInfo() { return [pl.hp, pl.maxHp]; },
    /** v1.6.1 {i:clapper-board} Süper Başlangıç: 6 sn %40 hızlı hareket (kalkan adui'den) */
    superStart() { superT = 6; return true; },
    __superT() { return superT; },
    __visual() { return { skin, depth: depth ? depth.layers : 0, style: depth ? depth.style : null }; },
    __autopilot(on = true) { autopilot = on; },
    __skipToBoss() { waveT = waveDur; },
    __gainXp(n) { xp += n; },
    __hurt(d = 10) { const h0 = pl.hp; hurtPlayer(d); return h0 - pl.hp; },
    __killNearest() { const e = enemies.find((q) => q.active) || spawnEnemy(pickType()); if (!e) return false; killEnemy(e); return true; },
    __spawnPower(kind) { return !!Run.spawnPickup(pl.x + 4, pl.y, kind, 5); },
    pickUpgrade,
    onBlur() { activePointers.clear(); },
    onKeyDown(code) { if (paused && /^Digit[123]$/.test(code)) pickUpgrade(Number(code.slice(5)) - 1); },
    update(dt) {
      if (paused) return;
      if (won) { endRun(true); return; }
      t += dt;
      if (superT > 0) superT -= dt;
      if (pl.inv > 0) pl.inv -= dt;
      if (shake > 0) shake = Math.max(0, shake - dt * 30);
      const k = runK();
      Run.viewX = camX; Run.viewY = camY;
      if (bossBanner > 0) bossBanner -= dt;

      // Sonsuz Mod: zorluk ve dünya zamanla döner, her 60 sn'de bir Ara Boss
      if (!campaign) {
        const le = Math.min(50, 1 + Math.floor(t / 12));
        if (le !== lvlEff) { lvlEff = le; D = DP(); }
        const w2 = worldOf(lvlEff);
        if (w2 !== world) { world = w2; pal = world.pal; }
        if (t >= nextMiniBoss) { nextMiniBoss += 60; spawnBoss(true); }
      }

      // ---- Hareket: klavye + joystick ----
      const kx = (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0) - (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0);
      const ky = (keys['ArrowDown'] || keys['KeyS'] ? 1 : 0) - (keys['ArrowUp'] || keys['KeyW'] ? 1 : 0);
      let mx = kx, my = ky;
      const km = Math.hypot(kx, ky); if (km > 0) { mx /= km; my /= km; }
      const st = stickInput();
      if (st.m > 0) { mx = st.x; my = st.y; }
      if (autopilot) {
        // Test: en yakın tehditten uzaklaş, arena ortasına doğru çekil
        let ax = (AW / 2 - pl.x) * 0.002, ay = (AH / 2 - pl.y) * 0.002;
        const threats = [...enemies.filter((e) => e.active), ...ebullets.filter((b) => b.active), ...miniBosses].concat(boss ? [boss] : []);
        for (const o of threats) { const dx = pl.x - o.x, dy = pl.y - o.y, d2 = dx * dx + dy * dy; if (d2 < 200 * 200) { ax += dx / (d2 + 1) * 60; ay += dy / (d2 + 1) * 60; } }
        const am = Math.hypot(ax, ay); if (am > 0.01) { mx = ax / am; my = ay / am; }
      }
      const sp = speedNow();
      pl.vx = mx * sp; pl.vy = my * sp;
      pl.x += pl.vx * dt; pl.y += pl.vy * dt;
      if (Math.abs(mx) > 0.1) pl.face = mx > 0 ? 1 : -1;
      clampArena(pl); pushOutPillars(pl);

      // ---- Dalga / Boss ----
      if (!boss) {
        waveT += dt;
        // Elit Muhafız zamanı (dalga ilerlemesine göre)
        if (eliteIdx < eliteAt.length && Math.max(waveT / waveDur, kills / killGoal) >= eliteAt[eliteIdx]) {
          eliteIdx++; elitesSpawned++; spawnBoss(true); bossBanner = 1.2; bannerElite = true;
        }
        if (campaign && (waveT >= waveDur || kills >= killGoal)) spawnBoss();
      }
      spawnT -= dt * k * (Run.fever ? 1.6 : 1); // tempo + ateş dalgasında yoğun akış
      if (spawnT <= 0) {
        const prog = campaign ? Math.min(1, waveT / waveDur) : Math.min(1, t / 300);
        spawnT = Math.max(D.spawnMin, D.spawnBase * (1 - D.spawnProg * prog)) / tempoOf() * (boss ? 2.5 : 1);
        const group = 1 + (Math.random() < D.groupP ? 1 : 0) + (lvlEff > 20 && Math.random() < 0.14 ? 1 : 0);
        for (let i = 0; i < group; i++) spawnEnemy(pickType());
      }

      // ---- Otomatik silah ----
      fireT -= dt;
      if (fireT <= 0) fireT = fire() ? fireCd() : 0.1;

      // ---- Düşmanlar ----
      for (const e of enemies) {
        if (!e.active) continue;
        if (e.flash > 0) e.flash -= dt;
        if (e.orbCd > 0) e.orbCd -= dt;
        const dx = pl.x - e.x, dy = pl.y - e.y, d = Math.hypot(dx, dy) || 1;
        let vx = dx / d, vy = dy / d;
        if (e.type === 'shooter') {
          if (d < 170) { vx = -vx; vy = -vy; } else if (d < 235) { const tx = -vy; vy = vx * 0.6; vx = tx * 0.6; }
          e.shotT -= dt * tempoOf();
          if (e.shotT <= 0 && d < 420) { e.shotT = 2.2; fireEnemyBullet(e.x, e.y, Math.atan2(dy, dx), 190 * tempoOf(), e.dmg); }
        }
        if (e.type === 'bomber') {
          if (e.fuse > 0) {
            e.fuse -= dt; vx *= 0.2; vy *= 0.2;
            if (e.fuse <= 0) { e.active = false; explode(e.x, e.y, true); continue; }
          } else if (d < e.r + pl.r + 24) { e.fuse = 0.55; AudioManager.sfx('stretch'); }
        }
        e.x += vx * e.spd * dt * k; e.y += vy * e.spd * dt * k;
        clampArena(e); pushOutPillars(e);
        if (e.type !== 'bomber' && d < e.r + pl.r) hurtPlayer(e.dmg);
      }
      // Hafif ayrışma: düşmanlar üst üste yığılmasın
      for (let i = 0; i < enemies.length; i++) {
        const a = enemies[i]; if (!a.active) continue;
        for (let j = i + 1; j < enemies.length; j++) {
          const b = enemies[j]; if (!b.active) continue;
          const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r;
          if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
          const d = Math.hypot(dx, dy);
          if (d < min && d > 0.01) { const push = (min - d) * 0.5; a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push; }
        }
      }
      if (boss) updateBoss(boss, dt * k);
      for (const b of miniBosses) updateBoss(b, dt * k);

      // ---- Dönen kalkan küreleri ----
      orbA += dt * 3.2;
      if (up.orb > 0) {
        for (let k = 0; k < up.orb; k++) {
          const a = orbA + (k / up.orb) * Math.PI * 2, ox = pl.x + Math.cos(a) * 62, oy = pl.y + Math.sin(a) * 62;
          for (const e of enemies) {
            if (!e.active || e.orbCd > 0) continue;
            if (Math.hypot(e.x - ox, e.y - oy) < e.r + 11) { e.orbCd = 0.4; damageEnemy(e, dmgNow() * 0.7); }
          }
          for (const b of [boss, ...miniBosses]) {
            if (!b || b.orbCd > 0) continue;
            if (Math.hypot(b.x - ox, b.y - oy) < b.r + 11) { b.orbCd = 0.4; hitBoss(b, dmgNow() * 0.7); }
          }
          for (const eb of ebullets) if (eb.active && Math.hypot(eb.x - ox, eb.y - oy) < 15) eb.active = false; // küre mermiyi de keser
        }
        if (boss && boss.orbCd > 0) boss.orbCd -= dt;
        for (const b of miniBosses) if (b.orbCd > 0) b.orbCd -= dt;
      }

      // ---- Oyuncu mermileri ----
      for (const b of bullets) {
        if (!b.active) continue;
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.life <= 0 || b.x < 0 || b.y < 0 || b.x > AW || b.y > AH || pillars.some((p) => Math.hypot(b.x - p.x, b.y - p.y) < p.r)) { b.active = false; continue; }
        let hit = false;
        for (const e of enemies) {
          if (!e.active) continue;
          if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 < (e.r + b.r) ** 2) { damageEnemy(e, b.dmg); hit = true; break; }
        }
        if (!hit) for (const bb of [boss, ...miniBosses]) {
          if (bb && (bb.x - b.x) ** 2 + (bb.y - b.y) ** 2 < (bb.r + b.r) ** 2) { hitBoss(bb, b.dmg); hit = true; break; }
        }
        if (hit) { b.active = false; ParticlePool.spawn(b.x, b.y, 0, 0, '#ffffff', 5, 0.12, 0); }
      }
      // ---- Düşman mermileri ----
      for (const b of ebullets) {
        if (!b.active) continue;
        b.x += b.vx * dt * k; b.y += b.vy * dt * k; b.life -= dt;
        if (b.life <= 0 || b.x < -20 || b.y < -20 || b.x > AW + 20 || b.y > AH + 20) { b.active = false; continue; }
        if ((pl.x - b.x) ** 2 + (pl.y - b.y) ** 2 < (pl.r + b.r - 3) ** 2) { b.active = false; hurtPlayer(b.dmg); }
      }
      // ---- Boss ölümleri ----
      for (let i = miniBosses.length - 1; i >= 0; i--) {
        const b = miniBosses[i];
        if (b.hp > 0) continue;
        miniBosses.splice(i, 1); kills++; questKills++;
        if (campaign) { elitesKilled++; eliteGold += D.eliteGold; }
        { const [sx, sy] = scr(b.x, b.y); score += Run.award(500, sx, sy - b.r); Juice.hitstop(42); Juice.burst(sx, sy, '#ffd166', 14, 240);
          if (campaign) Juice.text(sx, sy - b.r - 22, `{i:shield} ELİT! +${D.eliteGold} {i:coin}`, { color: '#ffd166', size: 15, force: true }); }
        Run.spawnPickup(b.x, b.y, SV_POWERS[powerIdx++ % SV_POWERS.length], 16);
        ParticlePool.burst(b.x, b.y, '#ffd166', 30, 320, 0); addShake(8);
        for (let k = 0; k < 6; k++) { const g = take(gems); if (g) Object.assign(g, { x: b.x + (Math.random() - 0.5) * 60, y: b.y + (Math.random() - 0.5) * 60, v: 4, homing: false, sp: 0 }); }
      }
      if (boss && boss.hp <= 0) {
        ParticlePool.burst(boss.x, boss.y, '#ffd166', 40, 360, 0);
        ParticlePool.burst(boss.x, boss.y, pal.b, 30, 300, 0);
        addShake(12); kills++; questKills++;
        Juice.hitstop(45);
        endRun(true); return;
      }

      // ---- Kristaller ve düşen eşyalar ----
      const mr = magnetR();
      for (const g of gems) {
        if (!g.active) continue;
        const dx = pl.x - g.x, dy = pl.y - g.y, d = Math.hypot(dx, dy) || 1;
        if (!g.homing && d < mr) g.homing = true;
        if (g.homing) { g.sp = Math.min(650, g.sp + 900 * dt); g.x += dx / d * g.sp * dt; g.y += dy / d * g.sp * dt; }
        if (d < pl.r + 8) { g.active = false; xp += g.v; score += g.v; if (t - lastCoinT > 0.07) { lastCoinT = t; AudioManager.sfx('coin'); } }
      }
      Run.collectPickups(pl.x, pl.y, pl.r, dt);
      for (const it of drops) {
        if (!it.active) continue;
        it.t += dt;
        if (Math.hypot(pl.x - it.x, pl.y - it.y) > pl.r + 14) continue;
        it.active = false;
        if (it.kind === 'heart') { pl.hp = Math.min(pl.maxHp, pl.hp + 30); dmgNum(pl.x, pl.y - 30, 30, '#86efac'); }
        if (it.kind === 'magnet') for (const g of gems) if (g.active) g.homing = true;
        if (it.kind === 'bomb') {
          addShake(10); Juice.hitstop(30); AudioManager.sfx('tnt');
          for (const e of enemies) if (e.active && Math.abs(e.x - pl.x) < W * 0.7 && Math.abs(e.y - pl.y) < H * 0.7) { ParticlePool.burst(e.x, e.y, '#ffd166', 6, 160, 0); damageEnemy(e, 80 * hpScale()); }
          for (const b of [boss, ...miniBosses]) if (b) hitBoss(b, b.maxHp * 0.05);
        }
        AudioManager.sfx('doubleJump');
      }
      for (const n of nums) { if (!n.active) continue; n.life -= dt; n.y -= 42 * dt; if (n.life <= 0) n.active = false; }

      // ---- Seviye atlama ----
      while (xp >= xpNeed()) { xp -= xpNeed(); plvl++; pendingUps++; }
      if (pendingUps > 0 && !paused) openUpgrades();

      if (pl.hp <= 0) { endRun(false); return; }

      // Kamera
      camX += ((pl.x - W / 2) - camX) * Math.min(1, dt * 8);
      camY += ((pl.y - H / 2) - camY) * Math.min(1, dt * 8);
      camX = Math.max(0, Math.min(AW - W, camX)); camY = Math.max(0, Math.min(AH - H, camY));

      AudioManager.setIntensity(boss ? 1 : Math.min(0.8, waveT / 60));
      const remain = campaign ? Math.max(0, Math.ceil(waveDur - waveT)) : 0;
      setHudText('hudStat1', `{i:skull} ${kills} • ${score}`);
      Run.setScore(score);
      setHudText('hudStat2', boss ? `{i:crown} Boss %${Math.max(0, Math.ceil(boss.hp / boss.maxHp * 100))}`
        : campaign ? `{i:stopwatch} ${remain} sn` : `{i:stopwatch} ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`);
    },
    draw(g, w, h) {
      if (Gfx.layerStale(bgLayer) || bgWorld !== world.id) {
        bgWorld = world.id;
        bgLayer = Gfx.layer(w, h, (b, lw, lh) => {
          const gr = b.createRadialGradient(lw / 2, lh / 2, 20, lw / 2, lh / 2, Math.max(lw, lh) * 0.75);
          gr.addColorStop(0, pal.bg1); gr.addColorStop(1, pal.bg0);
          b.fillStyle = gr; b.fillRect(0, 0, lw, lh);
        });
      }
      g.drawImage(bgLayer, 0, 0, w, h);
      if (depthWorld !== world.id) { depthWorld = world.id; depth = createDepth('top', pal, (L + 3) * 13); }
      depth.draw(g, w, h, camX, camY, t); // arenanın altındaki boşluk: yavaş kayan katmanlar
      const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
      const cx = Math.round(camX - sx), cy = Math.round(camY - sy);
      g.save();
      g.translate(-cx, -cy);
      // Arena zemini: alttaki parallax katmanların üstünde yarı saydam platform
      g.fillStyle = Gfx.withAlpha(pal.bg1, 0.42); g.fillRect(0, 0, AW, AH);

      // Zemin ızgarası (yalnızca görünen kısım) ve arena sınırı
      const GS = 64;
      g.lineWidth = 1; g.strokeStyle = Gfx.withAlpha(pal.a, 0.09);
      g.beginPath();
      for (let x = Math.floor(cx / GS) * GS; x <= cx + w; x += GS) { g.moveTo(x, Math.max(0, cy)); g.lineTo(x, Math.min(AH, cy + h)); }
      for (let y = Math.floor(cy / GS) * GS; y <= cy + h; y += GS) { g.moveTo(Math.max(0, cx), y); g.lineTo(Math.min(AW, cx + w), y); }
      g.stroke();
      g.lineWidth = 4; g.strokeStyle = Gfx.withAlpha(pal.b, 0.75);
      g.strokeRect(2, 2, AW - 4, AH - 4);
      const inView = (x, y, r) => x + r > cx && x - r < cx + w && y + r > cy && y - r < cy + h;

      for (const p of pillars) {
        if (!inView(p.x, p.y, p.r)) continue;
        castShadowTop(g, p.x, p.y, p.r, p.r * 0.45, t, 0.36); // ışıkla kayan dinamik gölge
        g.fillStyle = Gfx.grad(g, `pil|${pal.ground0}|${pal.ground1}|${p.r}`, (c) => { const q = c.createLinearGradient(0, -p.r, 0, p.r); q.addColorStop(0, pal.ground0); q.addColorStop(1, pal.ground1); return q; });
        g.translate(p.x, p.y); g.beginPath(); g.arc(0, 0, p.r, 0, Gfx.TAU); g.fill(); g.translate(-p.x, -p.y);
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, Gfx.TAU);
        g.lineWidth = 2; g.strokeStyle = Gfx.withAlpha(pal.a, 0.8); g.stroke();
      }
      // Kristaller
      for (const gm of gems) {
        if (!gm.active || !inView(gm.x, gm.y, 8)) continue;
        const col = gm.v >= 4 ? '#ffd166' : gm.v >= 2 ? '#a855f7' : '#00f5d4', s = gm.v >= 4 ? 7 : 5;
        g.beginPath(); g.moveTo(gm.x, gm.y - s - 1); g.lineTo(gm.x + s, gm.y); g.lineTo(gm.x, gm.y + s + 1); g.lineTo(gm.x - s, gm.y); g.closePath();
        g.fillStyle = col; g.fill(); g.lineWidth = 1; g.strokeStyle = '#ffffff'; g.stroke();
      }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const it of drops) {
        if (!it.active) continue;
        g.font = '18px sans-serif';
        drawText(g, it.kind === 'heart' ? '{i:red-heart}' : it.kind === 'magnet' ? '{i:magnet}' : '{i:bomb}', it.x, it.y + Math.sin(it.t * 4) * 3);
      }
      // Düşmanlar
      for (const e of enemies) {
        if (!e.active || !inView(e.x, e.y, e.r + 4)) continue;
        castShadowTop(g, e.x, e.y, e.r * 0.9, 5, t, 0.28);
        const flash = e.flash > 0 || (e.fuse > 0 && Math.floor(e.fuse * 16) % 2 === 0);
        const col = flash ? '#ffffff' : e.col;
        const a = Math.atan2(pl.y - e.y, pl.x - e.x);
        g.beginPath();
        if (e.type === 'runner') {
          g.moveTo(e.x + Math.cos(a) * e.r * 1.3, e.y + Math.sin(a) * e.r * 1.3);
          g.lineTo(e.x + Math.cos(a + 2.4) * e.r, e.y + Math.sin(a + 2.4) * e.r);
          g.lineTo(e.x + Math.cos(a - 2.4) * e.r, e.y + Math.sin(a - 2.4) * e.r);
          g.closePath();
        } else if (e.type === 'tank') {
          g.roundRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2, 7);
        } else if (e.type === 'shooter') {
          g.moveTo(e.x, e.y - e.r * 1.2); g.lineTo(e.x + e.r, e.y); g.lineTo(e.x, e.y + e.r * 1.2); g.lineTo(e.x - e.r, e.y); g.closePath();
        } else {
          g.arc(e.x, e.y, e.r * (e.fuse > 0 ? 1.25 : 1), 0, Gfx.TAU);
        }
        g.fillStyle = Gfx.withAlpha(col, flash ? 1 : 0.85); g.fill();
        g.lineWidth = 2; g.strokeStyle = flash ? '#ffffff' : Gfx.withAlpha('#ffffff', 0.6); g.stroke();
        if (e.type === 'shooter') { g.lineWidth = 4; g.strokeStyle = '#14532d'; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18); g.stroke(); }
        if (e.type === 'tank') { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(e.x - e.r + 5, e.y - 3, e.r * 2 - 10, 6); }
        if (e.type === 'bomber') { g.fillStyle = '#ffd166'; g.beginPath(); g.arc(e.x, e.y - e.r - 3, 3 + Math.sin(t * 20), 0, Gfx.TAU); g.fill(); }
        if (e.type === 'grunt' || e.type === 'bomber') {
          g.fillStyle = '#0f172a';
          g.beginPath(); g.arc(e.x + Math.cos(a) * 4 - 4, e.y + Math.sin(a) * 4 - 2, 2.6, 0, Gfx.TAU); g.arc(e.x + Math.cos(a) * 4 + 4, e.y + Math.sin(a) * 4 - 2, 2.6, 0, Gfx.TAU); g.fill();
        }
        if (e.type === 'tank' && e.hp < e.maxHp) Gfx.bar(g, e.x - 18, e.y - e.r - 9, 36, 4, e.hp / e.maxHp, '#f97316', '#facc15');
        if (e.elite) { g.lineWidth = 2.5; g.strokeStyle = '#ffd166'; g.beginPath(); g.arc(e.x, e.y, e.r + 5 + Math.sin(t * 8) * 1.5, 0, Gfx.TAU); g.stroke(); }
      }
      // Bosslar
      for (const b of [boss, ...miniBosses]) {
        if (!b) continue;
        if (b.tele > 0) {
          g.setLineDash([8, 6]); g.lineWidth = 3; g.strokeStyle = 'rgba(239,68,68,0.85)';
          g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x + b.cdx * 200, b.y + b.cdy * 200); g.stroke(); g.setLineDash([]);
        }
        castShadowTop(g, b.x, b.y, b.r, 12, t, 0.4);
        const aura = b.phase2 ? '#ef4444' : b.mega ? '#ffd166' : pal.b;
        g.lineWidth = b.mega ? 4 : 3; g.strokeStyle = aura;
        g.beginPath(); g.arc(b.x, b.y, b.r + 7, t * 3, t * 3 + Math.PI * 1.3); g.stroke();
        g.lineWidth = 2; g.strokeStyle = Gfx.withAlpha(aura, 0.55);
        g.beginPath(); g.arc(b.x, b.y, b.r + 13, -t * 2, -t * 2 + Math.PI); g.stroke();
        g.save(); g.beginPath(); g.arc(b.x, b.y, b.r, 0, Gfx.TAU); g.clip();
        g.fillStyle = pal.bg1; g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        if (bossImg && bossImg.complete) g.drawImage(bossImg, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        if (b.flash > 0) { g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2); }
        g.restore();
        if (b.mini) Gfx.bar(g, b.x - 30, b.y - b.r - 16, 60, 6, b.hp / b.maxHp, '#ef4444', '#f97316');
      }
      Run.drawPickups(g);
      // Kahraman
      castShadowTop(g, pl.x, pl.y + 8, 16, 8, t, 0.38);
      if (Run.has('shield')) {
        g.lineWidth = 2.5; g.strokeStyle = `rgba(56,189,248,${0.55 + Math.sin(t * 10) * 0.25})`;
        g.beginPath(); g.arc(pl.x, pl.y, 30, 0, Gfx.TAU); g.stroke();
      }
      if (!(pl.inv > 0 && Math.floor(pl.inv * 20) % 2 === 0)) {
        drawSkin(g, skin, 'back', pl.x, pl.y - 2, 23, t, pl.face, pl.vx, pl.vy);
        g.save(); g.translate(pl.x, pl.y); g.scale(pl.face, 1);
        if (heroImg && heroImg.complete) g.drawImage(heroImg, -23, -25, 46, 46);
        else { g.fillStyle = pal.a; g.beginPath(); g.arc(0, 0, pl.r, 0, Gfx.TAU); g.fill(); }
        g.restore();
        drawSkin(g, skin, 'front', pl.x, pl.y - 2, 23, t, pl.face, pl.vx, pl.vy);
      }
      for (let k = 0; k < up.orb; k++) {
        const a = orbA + (k / up.orb) * Math.PI * 2, ox = pl.x + Math.cos(a) * 62, oy = pl.y + Math.sin(a) * 62;
        g.beginPath(); g.arc(ox, oy, 11, 0, Gfx.TAU); g.fillStyle = Gfx.withAlpha(pal.a, 0.3); g.fill();
        g.beginPath(); g.arc(ox, oy, 7, 0, Gfx.TAU); g.fillStyle = pal.a; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#ffffff'; g.stroke();
      }
      // Mermiler: silah kartı görseli + neon lazer izi
      for (const b of bullets) {
        if (!b.active) continue;
        g.lineWidth = 3; g.strokeStyle = Gfx.withAlpha(pal.a, 0.55);
        g.beginPath(); g.moveTo(b.x - b.vx * 0.035, b.y - b.vy * 0.035); g.lineTo(b.x, b.y); g.stroke();
        if (weaponImg && weaponImg.complete) {
          g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.drawImage(weaponImg, -10, -10, 20, 20); g.restore();
        } else { g.fillStyle = pal.a; g.beginPath(); g.arc(b.x, b.y, 5, 0, Gfx.TAU); g.fill(); }
      }
      for (const b of ebullets) {
        if (!b.active || !inView(b.x, b.y, 10)) continue;
        g.beginPath(); g.arc(b.x, b.y, 9, 0, Gfx.TAU); g.fillStyle = Gfx.withAlpha(pal.b, 0.3); g.fill();
        g.beginPath(); g.arc(b.x, b.y, 5.5, 0, Gfx.TAU); g.fillStyle = pal.b; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#ffffff'; g.stroke();
      }
      ParticlePool.draw(g);
      // Hasar sayıları
      g.font = '900 12px Outfit';
      for (const n of nums) {
        if (!n.active) continue;
        g.globalAlpha = Math.min(1, n.life / 0.3);
        g.lineWidth = 3; g.strokeStyle = 'rgba(15,23,42,0.9)'; g.fillStyle = n.col; drawText(g, n.v, n.x, n.y, true);
      }
      g.globalAlpha = 1;
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.restore();

      Gfx.ambient(g, w, h, world.fx, t);
      // ---- HUD (ekran koordinatı; v1.7.0 tam ekranda yüzen DOM HUD'un altına kayar) ----
      const hudOff = uiInsets.top;
      if (hudOff) { g.save(); g.translate(0, hudOff); }
      Run.hudTop = hudOff + 34; // ortak güç çipleri can/XP çubuklarının altında
      const bw = Math.min(170, w * 0.42);
      Gfx.bar(g, 12, 12, bw, 12, pl.hp / pl.maxHp, '#00f5d4', '#22d3ee');
      Gfx.bar(g, 12, 28, bw, 7, xp / xpNeed(), '#a855f7', '#ffd166');
      g.font = '900 10px Outfit'; g.fillStyle = '#ffffff';
      drawText(g, `Güç ${plvl} • ${Math.max(0, Math.ceil(xpNeed() - xp))} XP`, 16 + bw, 35);
      if (boss) {
        const bbw = Math.min(w - 24, 320), bx = (w - bbw) / 2, by = 46;
        Gfx.bar(g, bx, by, bbw, 12, boss.hp / boss.maxHp, boss.phase2 ? '#ef4444' : '#ff2e93', boss.phase2 ? '#f97316' : '#ffd166');
        g.font = '900 11px Outfit'; g.textAlign = 'center'; g.fillStyle = '#ffffff';
        drawText(g, boss.name.slice(0, 40), w / 2, by + 26); g.textAlign = 'left';
      } else if (campaign) {
        const frac = Math.min(1, Math.max(waveT / waveDur, kills / killGoal));
        Gfx.bar(g, w - 12 - bw, 12, bw, 8, frac, pal.a, pal.b);
        g.font = '900 10px Outfit'; g.textAlign = 'right'; g.fillStyle = '#ffffff';
        drawText(g, `Boss'a ${Math.max(0, Math.ceil(waveDur - waveT))} sn`, w - 12, 34); g.textAlign = 'left';
      }
      if (hudOff) g.restore();
      if (bossBanner > 0) {
        g.globalAlpha = Math.min(1, bossBanner * 2);
        const bh = 46, by = h * 0.4;
        g.fillStyle = 'rgba(127, 29, 29, 0.85)'; g.fillRect(0, by, w, bh);
        g.fillStyle = '#ffd166'; g.font = '900 20px Space Grotesk'; g.textAlign = 'center'; g.textBaseline = 'middle';
        drawText(g, bannerElite ? '{i:shield} ELİT MUHAFIZ GELDİ!' : boss && boss.mega ? '{i:warning} MEGA BOSS GELİYOR!' : '{i:warning} BOSS GELİYOR!', w / 2, by + bh / 2);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
      }
    }
  };
}
