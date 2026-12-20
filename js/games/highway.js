/* SnapArcade AI — games/highway.js (v2.7.0)
 * Oyun: Turbo Otoyol — Highway Rush (iç mod anahtarı 'arena').
 *  - Yağ gibi akıcı 60/90/120 Hz yol motoru: tek parça önbellekli 240 px otoyol katmanı + tek yönlü
 *    alt-kare enterpolasyonu (subDt) -> telefonda sıfır titreme / sıfır yol takılması
 *  - Gerçekçi hız kalibrasyonu: 75–100 km/s normal seyir, 105–112 km/s rüzgâr tüneli, 130–160 km/s Turbo Overdrive
 *  - Her 5 seviyede tema değişimi (Güneşli, Alacakaranlık, Çöl, Yağmurlu Gece, Karlı & Buzlu) + karda kayma fiziği
 *  - Uzun 3 aşamalı bölümler (2.600–5.800 m), %50 Kontrol Noktası, 3 farklı Boss (TİTAN Tır, 6x6 SWAT, Helikopter)
 *  - Sıçrama Rampası, Zırhlı Para Aracı, Selektör, Polis Sireni, Hasar Dumanı, Bariyer Kıvılcımı, 6 Sürülebilir Araç
 */
import { WORLDS, clampLevel, getBlueprint, levelRng } from '../config/worlds.js';
import { HW_THEMES, clearHwTestDrive, getHwTestDrive, hwState, hwTuned, themeIndexForLevel } from '../config/highway.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, activePointers, bindCanvasTouch, gfxLevel, isPaused, keys, setHudText, uiInsets } from '../core/engine.js';
import { createEngineSound, fx as driveFx } from '../core/engine-sound.js';
import { Juice, prefersReducedMotion } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, getActiveWeapon, progressQuest, saveState } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { skinFor } from '../core/skinfx.js';
import { finishGame } from '../ui/ui.js';
import { drawText } from '../ui/icons.js';
import { getLang, translateStr, translateTokens } from '../core/i18n.js';
import { ROAD_TILE_H, TRAFFIC_SPECS, buildBossSprite, buildRoadTile, buildTrafficSprite, getPlayerVehicleSprite } from '../ui/highway-sprites.js';

const TAU = Math.PI * 2;
const LANES = 4;
const SIGNS_TR = ['APEX ZİRVE 2 KM', 'BOĞAZ KÖPRÜSÜ', 'KANYON ÇIKIŞI', 'HIZ SINIRI YOK', 'TURBO KORİDORU', 'KONTROL NOKTASI'];
const BOSS_CYCLE = ['titan', 'swat', 'heli'];

export function createHighwayGame(W, H, opts = {}) {
  const hero = getActiveHero();
  const weapon = getActiveWeapon();
  const weaponImg = getCardImage(weapon);
  const campaign = !!opts.level;
  const L = campaign ? clampLevel(opts.level) : 1;
  const bp = campaign ? getBlueprint('arena', L) : null;
  const rng = levelRng('arena', L, 27);
  const rnd = () => (campaign ? rng() : Math.random());

  const testVid = opts.testVehicle || clearHwTestDrive() || getHwTestDrive();
  const activeVid = testVid || hwState().vehicle;
  const veh = hwTuned(activeVid);
  const skin = skinFor('arena');
  const playerSpr = getPlayerVehicleSprite(veh.id, skin);

  let themeIdx = campaign ? themeIndexForLevel(L) : 0;
  let atmo = HW_THEMES[themeIdx];
  // v2.8.1: tuval etiketleri oyun kurulumunda dile göre bir kez seçilir (karede çeviri yok)
  const EN = getLang() === 'en';
  const HT = EN ? { fire: 'WEAPON', flash: 'FLASH', act: 'ACTIVE', kmh: 'km/h', ahead: 'AHEAD!' } : { fire: 'SİLAH', flash: 'FAR', act: 'AKTİF', kmh: 'km/s', ahead: 'ÖNÜNDE!' };
  const badgeOf = (a) => (EN ? translateStr(a.badge) : a.badge);
  let atmoBadge = badgeOf(atmo);
  let world = WORLDS[themeIdx % WORLDS.length];

  const trafficSpr = {};
  for (const k of Object.keys(TRAFFIC_SPECS)) {
    trafficSpr[k] = TRAFFIC_SPECS[k].cols.map((cp) => buildTrafficSprite(k, cp));
  }
  const bossSprs = {
    titan: buildBossSprite('titan'),
    swat: buildBossSprite('swat'),
    heli: buildBossSprite('heli')
  };

  let viewW = W, viewH = H;
  let roadX = 0, roadW = 0, laneW = 0, playerY = 0;
  let roadTile = null, roadTileTheme = -1, roadTileW = 0;
  let btnFire = { x: 0, y: 0, r: 30 }, btnFlash = { x: 0, y: 0, r: 21 }, btnTurbo = { x: 0, y: 0, r: 32 };

  function ensureRoadTile() {
    const rw = Math.round(roadW);
    if (roadTile && roadTileTheme === themeIdx && roadTileW === rw) return;
    roadTileTheme = themeIdx;
    roadTileW = rw;
    roadTile = buildRoadTile(rw, atmo);
  }

  function layout(nw, nh) {
    viewW = nw; viewH = nh;
    roadW = Math.max(248, Math.min(nw * 0.86, 376));
    roadX = (nw - roadW) * 0.5;
    laneW = roadW / LANES;
    const botPad = Math.max(14, uiInsets.bottom || 0);
    playerY = nh - Math.max(118, nh * 0.175) - botPad * 0.35;
    const bY = nh - 54 - botPad;
    const sidePad = Math.max(46, Math.min(62, nw * 0.14));
    btnFire = { x: sidePad, y: bY, r: 30 };
    btnFlash = { x: sidePad + 58, y: bY + 12, r: 21 };
    btnTurbo = { x: nw - sidePad, y: bY, r: 32 };
    ensureRoadTile();
  }
  layout(W, H);
  const laneX = (idx) => roadX + laneW * (idx + 0.5);

  let lvlEff = L;
  const targetDistM = campaign ? Math.round(2600 + (L - 1) * 65 + (bp.mega ? 450 : 0)) : Infinity;
  const checkpointM = campaign ? targetDistM * 0.5 : Infinity;
  let checkpointDone = false;

  const atk = Math.min(120, Math.max(40, Number(hero?.atk) || 75));
  const def = Math.min(120, Math.max(40, Number(hero?.def) || 70));
  const maxHp = Math.round(veh.hp + def * 0.45);
  const pl = {
    x: laneX(1) + laneW * 0.5,
    vx: 0,
    driftVx: 0,
    tilt: 0,
    w: veh.w, h: veh.h,
    hp: maxHp, maxHp,
    inv: 0,
    spd: veh.baseSpd,
    gear: 3,
    turbo: 45,
    turboT: 0,
    ammo: veh.ammo, maxAmmo: veh.ammo, ammoRegen: 0,
    fireCd: 0,
    flashT: 0, flashCd: 0,
    draftT: 0,
    airT: 0, airDur: 0.95, airClearCount: 0,
    oilT: 0
  };

  let t = 0, distM = 0, roadScroll = 0, renderedScroll = 0, curPxPerSec = 360;
  let lastUpdateMs = performance.now();
  let score = 0, nearMisses = 0, smashed = 0, questProg = 0;
  let god = false, autopilot = false, won = false, superT = 0;
  let boss = null, bossBanner = 0, bossSpawned = false, nextEndlessBossM = 2200, endlessBossIdx = 0;
  let spawnCd = 0.75, coinCd = 1.8, signCd = 3.6, bridgeCd = 9.5, powerCd = 12.5, rampCd = 10.5, cashCd = 16;
  let signIdx = 0, lastWhooshT = -9, lastCoinSfxT = -9, lastGear = 3, sirenPhase = 0, smokeCd = 0;

  const MAX_CARS = 18;
  const cars = Array.from({ length: MAX_CARS }, () => ({
    active: false, kind: 'sedan', sprIdx: 0, lane: 0, targetLane: 0,
    x: 0, y: 0, vy: 0, w: 42, h: 78, spd: 55, hp: 1, maxHp: 1,
    nearDone: false, jumpDone: false, blinkDir: 0, blinkT: 0, braking: false, flash: 0, knocked: 0
  }));
  const MAX_BOLTS = 28;
  const bolts = Array.from({ length: MAX_BOLTS }, () => ({ active: false, x: 0, y: 0, vy: 0, dmg: 1, enemy: false, rocket: false }));
  const MAX_COINS = 28;
  const coins = Array.from({ length: MAX_COINS }, () => ({ active: false, x: 0, y: 0, vy: 0, val: 10, t: 0 }));
  const MAX_POWS = 4;
  const roadPows = Array.from({ length: MAX_POWS }, () => ({ active: false, x: 0, y: 0, vy: 0, kind: 'shield', t: 0 }));
  const MAX_SIGNS = 3;
  const signs = Array.from({ length: MAX_SIGNS }, () => ({ active: false, y: 0, text: '', bridge: false }));
  const MAX_SKIDS = 28;
  const skids = Array.from({ length: MAX_SKIDS }, () => ({ active: false, x: 0, y: 0, life: 0, snow: true }));
  const MAX_WEATHER = 48;
  const weather = Array.from({ length: MAX_WEATHER }, (_, i) => ({
    x: (i * 73) % 420, y: (i * 97) % 860, len: 10 + (i % 4) * 5, sp: 460 + (i % 5) * 85
  }));

  const take = (pool) => {
    for (let i = 0; i < pool.length; i++) if (!pool[i].active) { pool[i].active = true; return pool[i]; }
    return null;
  };

  const engKind = veh.id === 'titan' || veh.id === 'cargo' ? 'truck6' : veh.id === 'swat' ? 'pickup' : 'rally';
  const eng = createEngineSound(engKind);
  const engOpts = { active: true, turbo: false, skid: 0, speed: 340 };

  function flushQuest() {
    if (questProg > 0) { progressQuest('q_survivor', questProg); questProg = 0; }
  }

  function applyTheme(idx, announce = false) {
    themeIdx = idx % HW_THEMES.length;
    atmo = HW_THEMES[themeIdx]; atmoBadge = badgeOf(atmo);
    world = WORLDS[themeIdx % WORLDS.length];
    ensureRoadTile();
    if (announce) {
      Juice.text(viewW * 0.5, viewH * 0.28, `${atmo.icon} ${atmo.name.toLocaleUpperCase('tr-TR')}`, { color: '#fbbf24', size: 15, force: true });
    }
  }

  let dragId = null, dragLastX = 0, dragMoved = 0, targetTapX = null;
  let fireHeld = false;

  function triggerTurbo() {
    if (pl.turboT > 0 || pl.turbo < 35) return false;
    pl.turboT = veh.turboDur + (pl.turbo / 100) * 1.4;
    pl.turbo = Math.max(0, pl.turbo - 35);
    AudioManager.sfx('fever');
    driveFx('nitro');
    Juice.shake(3.5, 0.2);
    Juice.text(pl.x, playerY - 58, '{i:high-voltage} TURBO OVERDRIVE!', { color: '#38bdf8', size: 16, force: true });
    return true;
  }

  function nudgeCarOutOfLane(c) {
    if (c.blinkDir !== 0) return;
    const dirs = c.lane === 0 ? [1] : c.lane === LANES - 1 ? [-1] : (c.x < roadX + roadW * 0.5 ? [1, -1] : [-1, 1]);
    for (const dir of dirs) {
      const nl = c.lane + dir;
      let ok = true;
      for (let j = 0; j < MAX_CARS; j++) {
        const o = cars[j];
        if (o.active && o !== c && (o.lane === nl || o.targetLane === nl) && Math.abs(o.y - c.y) < 130) { ok = false; break; }
      }
      if (ok) { c.blinkDir = dir; c.blinkT = 0.22; c.targetLane = nl; break; }
    }
  }

  function triggerFlash() {
    if (pl.flashCd > 0) return false;
    pl.flashT = 0.45;
    pl.flashCd = 1.4;
    AudioManager.sfx('click');
    let best = null, bestDy = 360;
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (!c.active || c.knocked !== 0 || c.kind === 'barricade' || c.kind === 'ramp') continue;
      const dy = playerY - c.y;
      if (dy > 40 && dy < bestDy && Math.abs(c.x - pl.x) < laneW * 0.65) { bestDy = dy; best = c; }
    }
    if (best) nudgeCarOutOfLane(best);
    return true;
  }

  function fireWeapon() {
    if (pl.fireCd > 0 || pl.ammo <= 0) return false;
    pl.ammo--;
    pl.fireCd = 0.21;
    const dmg = Math.round((20 + atk * 0.34) * veh.dmgMul * (1 + (lvlEff - 1) * 0.02));
    const offsets = veh.tripleShot ? [-15, 0, 15] : [-13, 13];
    for (let i = 0; i < offsets.length; i++) {
      const b = take(bolts);
      if (!b) break;
      b.x = pl.x + offsets[i]; b.y = playerY - 40; b.vy = -860; b.dmg = dmg; b.enemy = false; b.rocket = false;
    }
    AudioManager.sfx('laser');
    Juice.spark(pl.x, playerY - 44, '#38bdf8', 5);
    return true;
  }

  function hitBtn(px, py, btn) {
    const dx = px - btn.x, dy = py - btn.y;
    return dx * dx + dy * dy <= (btn.r + 12) * (btn.r + 12);
  }

  bindCanvasTouch({
    down(ptr) {
      if (hitBtn(ptr.x, ptr.y, btnTurbo)) { ptr.role = 'turbo'; triggerTurbo(); return; }
      if (hitBtn(ptr.x, ptr.y, btnFire))  { ptr.role = 'fire'; fireHeld = true; fireWeapon(); return; }
      if (hitBtn(ptr.x, ptr.y, btnFlash)) { ptr.role = 'flash'; triggerFlash(); return; }
      if (dragId == null) {
        dragId = ptr.id; dragLastX = ptr.x; dragMoved = 0; ptr.role = 'steer';
      }
    },
    move(ptr) {
      if (ptr.id === dragId) {
        const dx = ptr.x - dragLastX;
        dragLastX = ptr.x;
        dragMoved += Math.abs(dx);
        targetTapX = null;
        const effSlip = Math.max(0, (atmo.slip + (pl.oilT > 0 ? 0.4 : 0)) / veh.grip);
        if (effSlip > 0.16) {
          pl.x += dx * 1.05;
          pl.driftVx = Math.max(-220, Math.min(220, pl.driftVx + dx * 11 * effSlip));
          pl.vx = dx * 20 + pl.driftVx;
        } else {
          pl.x += dx * 1.24;
          pl.vx = dx * 22;
        }
      }
    },
    up(ptr) {
      if (ptr.role === 'fire') fireHeld = false;
      if (ptr.id === dragId) {
        if (dragMoved < 10 && ptr.x >= roadX - 24 && ptr.x <= roadX + roadW + 24) {
          const li = Math.max(0, Math.min(LANES - 1, Math.floor((ptr.x - roadX) / laneW)));
          targetTapX = laneX(li);
        }
        dragId = null;
      }
    }
  });

  function laneFree(lane, minY) {
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (!c.active) continue;
      if ((c.lane === lane || c.targetLane === lane) && c.y < minY) return false;
    }
    return true;
  }

  function pickTrafficKind() {
    const r = rnd();
    if (lvlEff >= 3 && r < 0.11) return 'police';
    if (lvlEff >= 2 && r < 0.21) return 'barricade';
    if (r < 0.34) return 'taxi';
    if (r < 0.47) return 'truck';
    if (r < 0.61) return 'suv';
    if (r < 0.75) return 'coupe';
    if (r < 0.87) return 'van';
    return 'sedan';
  }

  function spawnEntity(forcedKind = null, forcedLane = -1) {
    let blockedNearTop = 0;
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (c.active && c.y < 185) blockedNearTop++;
    }
    if (blockedNearTop >= LANES - 1 && forcedKind !== 'ramp') return null;

    let lane = forcedLane;
    if (lane < 0) {
      const startLane = Math.floor(rnd() * LANES);
      for (let k = 0; k < LANES; k++) {
        const cand = (startLane + k) % LANES;
        if (laneFree(cand, 165)) { lane = cand; break; }
      }
    }
    if (lane < 0) return null;

    const kind = forcedKind || (boss && rnd() < 0.42 ? 'barricade' : pickTrafficKind());
    const sp = TRAFFIC_SPECS[kind];
    const c = take(cars);
    if (!c) return null;
    c.kind = kind;
    c.sprIdx = Math.floor(rnd() * sp.cols.length);
    c.lane = lane;
    c.targetLane = lane;
    c.x = laneX(lane);
    c.y = -sp.h * 0.75 - 24;
    c.vy = 0;
    c.w = sp.w;
    c.h = sp.h;
    c.spd = (kind === 'barricade' || kind === 'ramp') ? 0 : veh.baseSpd * (sp.spd + rnd() * 0.10);
    c.hp = sp.hp;
    c.maxHp = sp.hp;
    c.nearDone = false;
    c.jumpDone = false;
    c.blinkDir = 0;
    c.blinkT = 0;
    c.braking = false;
    c.flash = 0;
    c.knocked = 0;
    return c;
  }

  function spawnCoinArc(cxLane = -1, startY = -30, count = 0) {
    const lane = cxLane >= 0 ? cxLane : Math.floor(rnd() * LANES);
    const n = count || (4 + Math.floor(rnd() * 3));
    for (let i = 0; i < n; i++) {
      const co = take(coins);
      if (!co) break;
      co.x = laneX(lane);
      co.y = startY - i * 44;
      co.vy = curPxPerSec * 0.85;
      co.val = 14;
      co.t = i * 0.35;
    }
  }

  function spawnRoadPower() {
    const p = take(roadPows);
    if (!p) return;
    const kinds = ['shield', 'magnet', 'x2', 'slow'];
    p.x = laneX(Math.floor(rnd() * LANES));
    p.y = -32;
    p.vy = curPxPerSec * 0.75;
    p.kind = kinds[Math.floor(rnd() * kinds.length)];
    p.t = 0;
  }

  function spawnBoss(forcedKind = null) {
    bossSpawned = true;
    bossBanner = 2.2;
    const kind = forcedKind || (campaign ? BOSS_CYCLE[(L - 1) % BOSS_CYCLE.length] : BOSS_CYCLE[endlessBossIdx++ % BOSS_CYCLE.length]);
    const mega = campaign && bp.mega;
    const baseHp = kind === 'titan' ? 420 : kind === 'swat' ? 370 : 340;
    const hp = Math.round((baseHp + lvlEff * 34) * (mega ? 1.32 : 1));
    const names = {
      titan: mega ? '{i:crown} MEGA TİTAN ZIRHLI TIR' : 'TİTAN ZIRHLI TIR',
      swat:  mega ? '{i:crown} MEGA 6x6 SWAT MÜDAHALE' : '6x6 SWAT MÜDAHALE ARACI',
      heli:  mega ? '{i:crown} MEGA SALDIRI HELİKOPTERİ' : 'SALDIRI HELİKOPTERİ'
    };
    boss = {
      kind,
      x: roadX + roadW * 0.5,
      targetX: roadX + roadW * 0.5,
      y: -120,
      w: kind === 'heli' ? 120 : kind === 'swat' ? Math.min(118, laneW * 1.72) : Math.min(114, laneW * 1.66),
      h: kind === 'heli' ? 142 : kind === 'swat' ? 156 : 148,
      hp, maxHp: hp,
      mega,
      name: EN ? translateTokens(names[kind]) : names[kind],
      phase2: false,
      moveCd: 2.0,
      fireCd: 1.7,
      dropCd: 3.1,
      teleLane: -1,
      teleT: 0,
      rotorA: 0,
      flash: 0
    };
    AudioManager.sfx('ulti');
    driveFx('horn');
    Juice.shake(5, 0.3);
  }

  function hurtPlayer(dmg) {
    if (god || pl.inv > 0 || pl.turboT > 0 || superT > 0 || pl.airT > 0) return;
    if (Run.absorb(pl.x, playerY)) { pl.inv = 1.1; return; }
    const realDmg = Math.max(8, Math.round(dmg * (1 - veh.ram * 0.42)));
    pl.hp = Math.max(0, pl.hp - realDmg);
    pl.inv = 1.15;
    pl.spd = Math.max(58, pl.spd * 0.72);
    pl.draftT = 0;
    Run.breakCombo();
    AudioManager.sfx('hit');
    driveFx('crash');
    Juice.shake(5.5, 0.22);
    Juice.hitstop(30);
    Juice.burst(pl.x, playerY, '#ef4444', 14, 240);
  }

  function smashCar(c, fromTurbo = false) {
    c.knocked = (c.x >= pl.x ? 1 : -1) * (fromTurbo ? 340 : 220);
    c.hp = 0;
    smashed++; questProg++;
    const pts = Run.award(TRAFFIC_SPECS[c.kind].pts, c.x, c.y);
    score += pts;
    Run.hit(c.x, c.y);
    pl.turbo = Math.min(100, pl.turbo + 11 * veh.turboGain);
    if (c.kind === 'cashvan') {
      spawnCoinArc(c.lane, Math.max(20, c.y - 20), 6);
      pl.ammo = pl.maxAmmo;
      Juice.text(c.x, c.y - 24, '{i:money-bag} PARA ARACI YAĞMALANDI!', { color: '#fde047', size: 14, force: true });
    }
    AudioManager.sfx('tnt');
    Juice.burst(c.x, c.y, '#fb923c', 14, 260);
    Juice.burst(c.x, c.y, '#fde047', 8, 200);
    Juice.shake(3.2, 0.14);
  }

  function endRun(victory) {
    eng.stop();
    flushQuest();
    const h = hwState();
    if (Math.round(distM) > (h.bestDist || 0)) { h.bestDist = Math.round(distM); saveState(); }
    if (campaign && victory) {
      const hpFrac = Math.max(0, pl.hp) / pl.maxHp;
      const stars = hpFrac > 0.62 ? 3 : hpFrac > 0.30 ? 2 : 1;
      driveFx('horn');
      finishGame(true, score + L * 55 + Math.round(hpFrac * 350), 'Turbo Otoyol',
        `${atmo.name} geçildi! ${nearMisses} makas • ${Math.round(distM)} m${bp.mega ? ' (2x altın)' : ''}`,
        { stars, goldMult: bp.mega ? 2 : 1 });
    } else if (campaign) {
      finishGame(false, score, 'Turbo Otoyol', `Araç hasar aldı • ${Math.round(distM)} m • ${nearMisses} makas`);
    } else {
      finishGame(false, score + Math.round(distM * 0.5), 'Sonsuz Otoyol', `${Math.round(distM)} m • ${nearMisses} makas`);
    }
  }

  function drawRoadSmooth(g, w, h, scrollY) {
    g.fillStyle = atmo.bg;
    g.fillRect(0, 0, w, h);
    if (!roadTile) return;
    const pad = 28;
    const startY = ((scrollY % ROAD_TILE_H) + ROAD_TILE_H) % ROAD_TILE_H - ROAD_TILE_H;
    const dx = Math.round(roadX - pad);
    for (let y = startY; y < h; y += ROAD_TILE_H) {
      g.drawImage(roadTile, dx, y);
    }
  }

  function drawWetReflections(g, gfx, subDt) {
    if (!atmo.wet || gfx === 'low') return;
    for (let i = 0; i < MAX_CARS; i++) {
      const c = cars[i];
      if (!c.active || c.kind === 'barricade' || c.kind === 'ramp') continue;
      const cy = c.y + c.vy * subDt;
      g.fillStyle = c.braking ? 'rgba(239,68,68,0.28)' : 'rgba(220,38,38,0.14)';
      g.fillRect(c.x - c.w * 0.36, cy + c.h * 0.42, c.w * 0.72, 22);
      if (c.kind === 'police') {
        const blue = Math.floor(sirenPhase * 9) % 2 === 0;
        g.fillStyle = blue ? 'rgba(59,130,246,0.24)' : 'rgba(239,68,68,0.24)';
        g.beginPath(); g.ellipse(c.x, cy, 44, 28, 0, 0, TAU); g.fill();
      }
    }
    const underCol = (veh.id === 'gt' && skin === 'phantom') ? 'rgba(56,189,248,0.26)' : (veh.id === 'gt' && skin === 'gold') ? 'rgba(251,191,36,0.28)' : 'rgba(239,68,68,0.20)';
    g.fillStyle = underCol;
    g.beginPath(); g.ellipse(pl.x, playerY + 18, 28, 44, 0, 0, TAU); g.fill();
  }

  function drawOverheadGantries(g, subDt) {
    for (let i = 0; i < MAX_SIGNS; i++) {
      const s = signs[i];
      if (!s.active) continue;
      const sy = s.y + curPxPerSec * subDt;
      if (s.bridge) {
        g.fillStyle = 'rgba(0,0,0,0.36)';
        g.fillRect(roadX - 24, sy + 18, roadW + 48, 34);
        g.fillStyle = '#1e293b';
        g.fillRect(roadX - 28, sy, roadW + 56, 22);
        g.fillStyle = '#334155';
        g.fillRect(roadX - 28, sy + 3, roadW + 56, 4);
      } else {
        g.fillStyle = '#334155';
        g.fillRect(roadX - 10, sy + 10, roadW + 20, 4);
        const bw = Math.min(204, roadW * 0.64), bx = roadX + (roadW - bw) * 0.5;
        g.fillStyle = atmo.signBg;
        Gfx.rrect(g, bx, sy - 6, bw, 28, 5); g.fill();
        g.strokeStyle = atmo.signRim; g.lineWidth = 1.6; g.stroke();
        g.fillStyle = '#ffffff';
        g.font = '800 11px Outfit, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(s.text, bx + bw * 0.5, sy + 8);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      }
    }
  }

  function drawWeatherAndSpeed(g, w, h, gfx, subDt) {
    const n = gfx === 'low' ? 16 : gfx === 'mid' ? 30 : MAX_WEATHER;
    if (atmo.weather === 'rain') {
      g.strokeStyle = 'rgba(186,230,253,0.20)';
      g.lineWidth = 1.2;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const p = weather[i];
        const py = p.y + (p.sp + curPxPerSec * 0.5) * subDt;
        g.moveTo(p.x, py); g.lineTo(p.x - 2.5, py + p.len);
      }
      g.stroke();
    } else if (atmo.weather === 'snow') {
      g.fillStyle = 'rgba(241,245,249,0.58)';
      for (let i = 0; i < n; i++) {
        const p = weather[i];
        const py = p.y + (p.sp * 0.45 + curPxPerSec * 0.35) * subDt;
        g.beginPath(); g.arc(p.x, py, 2.1, 0, TAU); g.fill();
      }
    } else if (atmo.weather === 'dust') {
      g.fillStyle = 'rgba(217,119,6,0.08)';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(253,230,138,0.22)';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let i = 0; i < Math.min(26, n); i++) {
        const p = weather[i];
        g.moveTo(p.x, p.y); g.lineTo(p.x + 26, p.y + 4);
      }
      g.stroke();
    } else if (atmo.weather === 'ember') {
      g.fillStyle = 'rgba(251,146,60,0.45)';
      for (let i = 0; i < Math.min(24, n); i++) {
        const p = weather[i];
        g.fillRect(p.x, p.y, 2.2, 2.2);
      }
    }
    if (pl.turboT > 0 && !prefersReducedMotion()) {
      g.strokeStyle = 'rgba(56,189,248,0.34)';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i < 12; i++) {
        const lx = i % 2 === 0 ? roadX * (0.2 + (i % 5) * 0.16) : roadX + roadW + (w - roadX - roadW) * (0.15 + (i % 5) * 0.16);
        const ly = ((t * 1450 + i * 97) % (h + 120)) - 60;
        g.moveTo(lx, ly); g.lineTo(lx, ly + 48);
      }
      g.stroke();
    }
  }

  function drawSpeedoAndHud(g, w) {
    const hudOff = uiInsets.top || 0;
    if (hudOff) { g.save(); g.translate(0, hudOff); }
    Run.hudTop = hudOff + 68;

    const gx = 36, gy = 34, gr = 24;
    g.fillStyle = 'rgba(10,13,22,0.86)';
    g.beginPath(); g.arc(gx, gy, gr, 0, TAU); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.beginPath(); g.arc(gx, gy, gr - 2, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
    const sFrac = Math.max(0, Math.min(1, pl.spd / 160));
    g.strokeStyle = pl.turboT > 0 ? '#38bdf8' : pl.spd > 100 ? '#f59e0b' : '#ef4444';
    g.beginPath(); g.arc(gx, gy, gr - 2, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5 * sFrac); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '900 13px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${Math.round(pl.spd)}`, gx, gy - 3);
    g.fillStyle = pl.turboT > 0 ? '#38bdf8' : '#fbbf24'; g.font = '800 8px Outfit, sans-serif';
    g.fillText(`G${pl.gear} ${HT.kmh}`, gx, gy + 10);

    const bx0 = 66, bw = Math.min(118, w * 0.30);
    Gfx.bar(g, bx0, 14, bw, 10, pl.hp / pl.maxHp, '#ef4444', '#fb923c');
    Gfx.bar(g, bx0, 29, bw, 7, pl.turbo / 100, '#38bdf8', '#f59e0b');
    g.fillStyle = '#cbd5e1'; g.font = '800 9px Outfit, sans-serif'; g.textAlign = 'left';
    drawText(g, `${atmo.icon} ${atmoBadge}`, bx0, 48);

    if (boss) {
      const bbw = Math.min(w - 24, 300), bbx = (w - bbw) * 0.5, bby = 66;
      Gfx.bar(g, bbx, bby, bbw, 12, boss.hp / boss.maxHp, boss.phase2 ? '#ef4444' : '#f43f5e', '#fbbf24');
      g.fillStyle = '#ffffff'; g.font = '900 11px Outfit, sans-serif'; g.textAlign = 'center';
      drawText(g, boss.name, w * 0.5, bby + 24);
    } else if (campaign) {
      const rbW = Math.min(132, w * 0.34);
      const frac = Math.min(1, distM / targetDistM);
      Gfx.bar(g, w - 12 - rbW, 14, rbW, 9, frac, '#f59e0b', '#ef4444');
      g.fillStyle = checkpointDone ? '#10b981' : '#ffffff';
      g.fillRect(w - 12 - rbW * 0.5 - 1, 12, 2, 13);
      g.fillStyle = '#e2e8f0'; g.font = '800 10px Outfit, sans-serif'; g.textAlign = 'right';
      drawText(g, `{i:chequered-flag} ${Math.max(0, Math.ceil(targetDistM - distM))} m`, w - 12, 34);
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    if (hudOff) g.restore();
  }

  function drawThumbControls(g) {
    const fReady = pl.ammo > 0 && pl.fireCd <= 0;
    g.fillStyle = fReady ? 'rgba(15,23,42,0.84)' : 'rgba(15,23,42,0.52)';
    g.beginPath(); g.arc(btnFire.x, btnFire.y, btnFire.r, 0, TAU); g.fill();
    g.lineWidth = 2.4; g.strokeStyle = fReady ? '#f43f5e' : 'rgba(148,163,184,0.35)'; g.stroke();
    g.fillStyle = fReady ? '#ffffff' : '#64748b';
    g.font = '900 9.5px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    drawText(g, '{i:high-voltage}', btnFire.x, btnFire.y - 6);
    g.fillText(HT.fire, btnFire.x, btnFire.y + 10);
    for (let i = 0; i < pl.maxAmmo; i++) {
      const a = Math.PI * 0.7 + (i / Math.max(1, pl.maxAmmo - 1)) * Math.PI * 0.6;
      const ax = btnFire.x + Math.cos(a) * (btnFire.r + 7);
      const ay = btnFire.y + Math.sin(a) * (btnFire.r + 7);
      g.fillStyle = i < pl.ammo ? '#fb7185' : 'rgba(148,163,184,0.28)';
      g.beginPath(); g.arc(ax, ay, 2.3, 0, TAU); g.fill();
    }

    const flReady = pl.flashCd <= 0;
    g.fillStyle = pl.flashT > 0 ? 'rgba(250,204,21,0.36)' : 'rgba(15,23,42,0.78)';
    g.beginPath(); g.arc(btnFlash.x, btnFlash.y, btnFlash.r, 0, TAU); g.fill();
    g.lineWidth = 1.8; g.strokeStyle = flReady ? '#fde047' : 'rgba(148,163,184,0.3)'; g.stroke();
    g.fillStyle = flReady ? '#fef08a' : '#64748b';
    g.font = '800 8px Outfit, sans-serif';
    g.fillText(HT.flash, btnFlash.x, btnFlash.y + 1);

    const tReady = pl.turbo >= 35 || pl.turboT > 0;
    const tFrac = pl.turboT > 0 ? Math.min(1, pl.turboT / Math.max(1, veh.turboDur + 1)) : pl.turbo / 100;
    g.fillStyle = pl.turboT > 0 ? 'rgba(14,116,144,0.88)' : tReady ? 'rgba(15,23,42,0.84)' : 'rgba(15,23,42,0.55)';
    g.beginPath(); g.arc(btnTurbo.x, btnTurbo.y, btnTurbo.r, 0, TAU); g.fill();
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.14)'; g.stroke();
    g.lineWidth = 3.2; g.strokeStyle = pl.turboT > 0 ? '#38bdf8' : tReady ? '#f59e0b' : '#475569';
    g.beginPath(); g.arc(btnTurbo.x, btnTurbo.y, btnTurbo.r, -Math.PI / 2, -Math.PI / 2 + TAU * tFrac); g.stroke();
    g.fillStyle = tReady ? '#ffffff' : '#64748b';
    g.font = '900 9.5px Outfit, sans-serif';
    drawText(g, '{i:fire}', btnTurbo.x, btnTurbo.y - 6);
    g.fillText(pl.turboT > 0 ? HT.act : 'TURBO', btnTurbo.x, btnTurbo.y + 10);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }

  return {
    ownParticles: false,
    onResize(nw, nh) { layout(nw, nh); pl.x = Math.max(roadX + 24, Math.min(roadX + roadW - 24, pl.x)); },
    onBlur() { eng.stop(); activePointers.clear(); dragId = null; fireHeld = false; },
    destroy() { eng.stop(); flushQuest(); },
    onKeyDown(code) {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') triggerTurbo();
      if (code === 'KeyW' || code === 'ArrowUp' || code === 'KeyF') fireWeapon();
      if (code === 'KeyH') triggerFlash();
    },
    revive() {
      pl.hp = pl.maxHp; pl.inv = 3; pl.turbo = Math.max(pl.turbo, 65); pl.ammo = pl.maxAmmo;
      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (c.active && Math.abs(c.y - playerY) < 220) c.active = false;
      }
      for (let i = 0; i < MAX_BOLTS; i++) if (bolts[i].active && bolts[i].enemy) bolts[i].active = false;
    },
    superStart() { superT = 6; pl.turboT = Math.max(pl.turboT, 4.5); return true; },
    __superT() { return superT; },
    __testWin() { won = true; },
    __god(on = true) { god = on; },
    __hpInfo() { return [pl.hp, pl.maxHp]; },
    __visual() { return { skin, vehicle: veh.id, theme: atmo.id, depth: 3, style: 'highway' }; },
    __autopilot(on = true) { autopilot = on; },
    __skipToBoss(kind = null) { distM = targetDistM; if (!boss) spawnBoss(kind); },
    __hurt(d = 20) { const h0 = pl.hp; hurtPlayer(d); return h0 - pl.hp; },
    __killNearest() {
      const c = cars.find((q) => q.active && q.kind !== 'ramp');
      if (c) { smashCar(c, true); return true; }
      return false;
    },
    __spawnPower(kind) { return !!Run.spawnPickup(pl.x + 2, playerY, kind, 8, 0); },
    debug() {
      return {
        mode: 'highway', level: L, campaign, world: world.id, theme: atmo.id, vehicle: veh.id,
        distM: Math.round(distM), targetDistM, checkpointDone,
        spd: Math.round(pl.spd), gear: pl.gear, turbo: Math.round(pl.turbo), turboT: +pl.turboT.toFixed(2),
        ammo: pl.ammo, hp: Math.round(pl.hp), maxHp: pl.maxHp, nearMisses, smashed, score,
        boss: boss ? { kind: boss.kind, hp: Math.round(boss.hp), maxHp: boss.maxHp, name: boss.name } : null,
        activeCars: cars.filter((c) => c.active).length, eng: eng.debug()
      };
    },
    update(dt) {
      if (won) { endRun(true); return; }
      t += dt;
      sirenPhase += dt;
      if (superT > 0) superT -= dt;
      if (pl.inv > 0) pl.inv -= dt;
      if (pl.fireCd > 0) pl.fireCd -= dt;
      if (pl.flashT > 0) pl.flashT -= dt;
      if (pl.flashCd > 0) pl.flashCd -= dt;
      if (pl.oilT > 0) pl.oilT -= dt;
      if (bossBanner > 0) bossBanner -= dt;

      if (pl.airT > 0) {
        pl.airT = Math.max(0, pl.airT - dt);
        if (pl.airT === 0) {
          driveFx('land');
          Juice.shake(2.8, 0.14);
          if (pl.airClearCount > 0) {
            const pts = Run.award(90 * pl.airClearCount, pl.x, playerY - 30);
            score += pts;
            Juice.text(pl.x, playerY - 48, `HAVADA MAKAS x${pl.airClearCount}!`, { color: '#38bdf8', size: 15, force: true });
          }
          pl.airClearCount = 0;
        }
      }

      if (!campaign) {
        const nextIdx = Math.floor(distM / 900) % HW_THEMES.length;
        if (nextIdx !== themeIdx) applyTheme(nextIdx, true);
        lvlEff = Math.min(50, 1 + Math.floor(distM / 380));
        if (!boss && distM >= nextEndlessBossM) { nextEndlessBossM += 2200; spawnBoss(); }
      } else {
        if (!checkpointDone && distM >= checkpointM) {
          checkpointDone = true;
          pl.hp = Math.min(pl.maxHp, pl.hp + Math.round(pl.maxHp * 0.22));
          pl.ammo = pl.maxAmmo;
          pl.turbo = Math.min(100, pl.turbo + 25);
          AudioManager.sfx('powerup');
          Juice.text(viewW * 0.5, viewH * 0.34, '{i:chequered-flag} %50 KONTROL NOKTASI! +%22 ZIRH', { color: '#34d399', size: 15, force: true });
        }
        if (!bossSpawned && distM >= targetDistM) spawnBoss();
      }

      const slowMul = Run.has('slow') ? 0.68 : 1;
      let targetSpd = Math.min(100, veh.baseSpd + (veh.maxSpd - veh.baseSpd) * Math.min(1, t / 35));
      if (pl.turboT > 0) {
        pl.turboT = Math.max(0, pl.turboT - dt);
        targetSpd = veh.turboSpd;
      } else if (superT > 0) {
        targetSpd = Math.min(148, veh.turboSpd * 0.92);
      } else if (pl.draftT > 0.15) {
        targetSpd = Math.min(112, targetSpd + 12);
      }
      if (boss) targetSpd = Math.min(targetSpd, Math.max(92, veh.maxSpd));
      pl.spd += (targetSpd - pl.spd) * Math.min(1, dt * 3.8);

      curPxPerSec = (pl.spd / 100) * 435 * slowMul;
      const dM = (pl.spd / 3.6) * 1.45 * dt * slowMul;
      distM += dM;
      roadScroll += curPxPerSec * dt;
      if (renderedScroll < roadScroll) renderedScroll = roadScroll;

      const gNow = pl.spd > 128 ? 6 : pl.spd > 106 ? 5 : pl.spd > 88 ? 4 : pl.spd > 70 ? 3 : pl.spd > 52 ? 2 : 1;
      if (gNow > lastGear && pl.spd > 75) driveFx('pop');
      lastGear = pl.gear = gNow;

      if (pl.ammo < pl.maxAmmo) {
        pl.ammoRegen += dt;
        if (pl.ammoRegen >= (boss ? 0.95 : 1.9)) { pl.ammoRegen = 0; pl.ammo++; }
      }
      if (fireHeld || keys['KeyW'] || keys['ArrowUp'] || keys['KeyF']) fireWeapon();
      if (keys['Space'] || keys['ShiftLeft']) triggerTurbo();

      const kx = (keys['ArrowRight'] || keys['KeyD'] ? 1 : 0) - (keys['ArrowLeft'] || keys['KeyA'] ? 1 : 0);
      const effSlip = Math.max(0, (atmo.slip + (pl.oilT > 0 ? 0.4 : 0)) / veh.grip);
      const gripRate = effSlip > 0.2 ? 5.8 : 14.5;
      if (autopilot) {
        let bestLane = 1, bestClear = -1;
        for (let l = 0; l < LANES; l++) {
          let nearY = 9999;
          for (let i = 0; i < MAX_CARS; i++) {
            const c = cars[i];
            if (c.active && c.kind !== 'ramp' && Math.abs(c.x - laneX(l)) < laneW * 0.55 && c.y < playerY + 40) {
              nearY = Math.min(nearY, playerY - c.y);
            }
          }
          if (nearY > bestClear) { bestClear = nearY; bestLane = l; }
        }
        const dx = laneX(bestLane) - pl.x;
        pl.vx += (Math.max(-veh.steer, Math.min(veh.steer, dx * 7)) - pl.vx) * Math.min(1, dt * gripRate);
        pl.x += pl.vx * dt;
        if (boss && pl.ammo > 0) fireWeapon();
      } else if (kx !== 0) {
        targetTapX = null;
        pl.vx += (kx * veh.steer - pl.vx) * Math.min(1, dt * gripRate);
        pl.x += pl.vx * dt;
      } else if (targetTapX != null) {
        const dx = targetTapX - pl.x;
        if (Math.abs(dx) < 4) { pl.x = targetTapX; targetTapX = null; pl.vx *= 0.45; }
        else {
          pl.vx += (Math.max(-veh.steer * 1.05, Math.min(veh.steer * 1.05, dx * 8.5)) - pl.vx) * Math.min(1, dt * gripRate);
          pl.x += pl.vx * dt;
        }
      } else if (dragId == null) {
        pl.vx *= Math.pow(effSlip > 0.2 ? 0.06 : 0.002, dt);
      }

      if (Math.abs(pl.driftVx) > 2) {
        pl.x += pl.driftVx * dt;
        pl.driftVx *= Math.pow(0.015, dt);
        if (Math.abs(pl.driftVx) > 55 && pl.airT <= 0) {
          const sk = take(skids);
          if (sk) { sk.x = pl.x; sk.y = playerY + 34; sk.life = 0.45; sk.snow = atmo.id === 'snow'; }
          if (atmo.id === 'snow' && Math.random() < 0.45) {
            ParticlePool.spawn(pl.x, playerY + 38, -pl.driftVx * 0.25, 95, 'rgba(224,242,254,0.65)', 3, 0.26, 0);
          }
        }
      }

      const minX = roadX + pl.w * 0.5 + 8, maxX = roadX + roadW - pl.w * 0.5 - 8;
      if (pl.x <= minX) {
        if (pl.x < minX - 0.5 && pl.vx < -40) ParticlePool.spawn(roadX + 6, playerY, 45, 110, '#fde047', 2.4, 0.18, 0);
        pl.x = minX; pl.vx = 0; pl.driftVx = 0;
      } else if (pl.x >= maxX) {
        if (pl.x > maxX + 0.5 && pl.vx > 40) ParticlePool.spawn(roadX + roadW - 6, playerY, -45, 110, '#fde047', 2.4, 0.18, 0);
        pl.x = maxX; pl.vx = 0; pl.driftVx = 0;
      }
      const targetTilt = Math.max(-0.24, Math.min(0.24, (pl.vx + pl.driftVx * 0.7) * 0.00058));
      pl.tilt += (targetTilt - pl.tilt) * Math.min(1, dt * 13);

      if (veh.siren && t > 1) {
        for (let i = 0; i < MAX_CARS; i++) {
          const c = cars[i];
          if (!c.active || c.knocked !== 0 || c.kind === 'barricade' || c.kind === 'ramp' || c.kind === 'police') continue;
          const dy = playerY - c.y;
          if (dy > 90 && dy < 250 && Math.abs(c.x - pl.x) < laneW * 0.55) nudgeCarOutOfLane(c);
        }
      }

      if (pl.hp / pl.maxHp < 0.35 && pl.airT <= 0) {
        smokeCd -= dt;
        if (smokeCd <= 0) {
          smokeCd = 0.09;
          ParticlePool.spawn(pl.x + (Math.random() - 0.5) * 10, playerY - 26, (Math.random() - 0.5) * 18, 85, 'rgba(148,163,184,0.45)', 5, 0.42, 0);
        }
      }

      const rpm = Math.max(0.18, Math.min(1.08, (pl.spd - 45) / 115));
      engOpts.turbo = pl.turboT > 0;
      engOpts.skid = Math.abs(pl.driftVx) > 70 ? Math.abs(pl.driftVx) * 1.4 : 0;
      engOpts.speed = curPxPerSec;
      eng.update(rpm, pl.turboT > 0 ? 1 : 0.72, engOpts);
      AudioManager.setIntensity(boss ? 1 : Math.min(0.85, pl.spd / 145));

      if (atmo.wet && pl.airT <= 0 && gfxLevel() !== 'low' && Math.random() < 0.32) {
        ParticlePool.spawn(pl.x - 16, playerY + 40, -16, 95, 'rgba(186,230,253,0.42)', 2.4, 0.22, 0);
        ParticlePool.spawn(pl.x + 16, playerY + 40, 16, 95, 'rgba(186,230,253,0.42)', 2.4, 0.22, 0);
      }

      for (let i = 0; i < MAX_SKIDS; i++) {
        const sk = skids[i];
        if (!sk.active) continue;
        sk.y += curPxPerSec * dt;
        sk.life -= dt;
        if (sk.life <= 0 || sk.y > viewH + 20) sk.active = false;
      }
      for (let i = 0; i < MAX_WEATHER; i++) {
        const p = weather[i];
        if (atmo.weather === 'dust') {
          p.x += 240 * dt; p.y += (curPxPerSec * 0.25 + 60) * dt;
          if (p.x > viewW + 20) p.x = -20;
          if (p.y > viewH + 20) p.y = -20;
        } else {
          p.y += (p.sp * (atmo.weather === 'snow' ? 0.45 : 1) + curPxPerSec * 0.48) * dt;
          p.x -= (atmo.weather === 'rain' ? 52 : 20) * dt;
          if (p.y > viewH + 20) { p.y = -20; p.x = (p.x + 137 + viewW) % (viewW + 40); }
          if (p.x < -10) p.x += viewW + 20;
        }
      }

      signCd -= dt;
      if (signCd <= 0) {
        signCd = 4.2 + rnd() * 2.5;
        const s = take(signs);
        if (s) { s.y = -40; s.bridge = false; s.text = SIGNS_TR[signIdx++ % SIGNS_TR.length]; }
      }
      bridgeCd -= dt;
      if (bridgeCd <= 0) {
        bridgeCd = 10 + rnd() * 5;
        const s = take(signs);
        if (s) { s.y = -60; s.bridge = true; s.text = ''; }
      }
      for (let i = 0; i < MAX_SIGNS; i++) {
        const s = signs[i];
        if (!s.active) continue;
        s.y += curPxPerSec * dt;
        if (s.y > viewH + 80) s.active = false;
      }

      spawnCd -= dt;
      if (spawnCd <= 0) {
        const baseInt = Math.max(0.42, 0.96 - lvlEff * 0.01);
        spawnCd = (boss ? baseInt * 1.45 : baseInt) * (0.8 + rnd() * 0.42);
        spawnEntity();
      }
      rampCd -= dt;
      if (rampCd <= 0 && !boss) { rampCd = 11 + rnd() * 6; spawnEntity('ramp'); }
      cashCd -= dt;
      if (cashCd <= 0 && !boss) { cashCd = 17 + rnd() * 7; spawnEntity('cashvan'); }
      coinCd -= dt;
      if (coinCd <= 0) { coinCd = 2.6 + rnd() * 2.0; spawnCoinArc(); }
      powerCd -= dt;
      if (powerCd <= 0) { powerCd = 13 + rnd() * 6; spawnRoadPower(); }

      Run.collectPickups(pl.x, playerY, 28, dt);

      for (let i = 0; i < MAX_POWS; i++) {
        const p = roadPows[i];
        if (!p.active) continue;
        p.t += dt;
        p.vy = curPxPerSec * 0.72;
        p.y += p.vy * dt;
        const dx = pl.x - p.x, dy = playerY - p.y, d = Math.hypot(dx, dy) || 1;
        if (d < 78 * Run.magnetMul) { p.x += (dx / d) * 260 * dt; p.y += (dy / d) * 260 * dt; }
        if (d < 34) { p.active = false; Run.power(p.kind, 0, p.x, p.y); }
        else if (p.y > viewH + 50) p.active = false;
      }

      let drafting = false;
      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (!c.active) continue;
        if (c.flash > 0) c.flash -= dt;

        if (c.knocked !== 0) {
          c.x += c.knocked * dt;
          c.vy = curPxPerSec * 0.35;
          c.y += c.vy * dt;
          if (c.x < -80 || c.x > viewW + 80 || c.y > viewH + 140) c.active = false;
          continue;
        }

        c.braking = false;
        if (c.kind !== 'barricade' && c.kind !== 'ramp') {
          for (let j = 0; j < MAX_CARS; j++) {
            if (i === j) continue;
            const o = cars[j];
            if (!o.active || o.knocked !== 0 || o.lane !== c.lane || o.kind === 'ramp') continue;
            const gap = c.y - o.y - (c.h + o.h) * 0.5;
            if (gap > 0 && gap < 95 && c.spd > o.spd) {
              c.spd += (o.spd - c.spd) * Math.min(1, dt * 6);
              c.braking = true;
            }
          }
          if (c.kind !== 'truck' && c.kind !== 'cashvan' && c.blinkDir === 0 && c.y > 40 && c.y < playerY - 210 && rnd() < 0.0022) {
            const dir = rnd() < 0.5 ? -1 : 1;
            const nl = c.lane + dir;
            if (nl >= 0 && nl < LANES) {
              let ok = true;
              for (let j = 0; j < MAX_CARS; j++) {
                const o = cars[j];
                if (o.active && j !== i && (o.lane === nl || o.targetLane === nl) && Math.abs(o.y - c.y) < 135) { ok = false; break; }
              }
              if (ok) { c.blinkDir = dir; c.blinkT = 0.85; c.targetLane = nl; }
            }
          }
          if (c.blinkDir !== 0) {
            c.blinkT -= dt;
            if (c.blinkT <= 0) {
              const tx = laneX(c.targetLane);
              const dx = tx - c.x;
              if (Math.abs(dx) < 3) { c.x = tx; c.lane = c.targetLane; c.blinkDir = 0; }
              else c.x += Math.sign(dx) * Math.min(Math.abs(dx), 150 * dt);
            }
          }
        }

        c.vy = ((pl.spd - c.spd) / 100) * 435 * slowMul;
        if (c.vy < 45) c.vy = 45;
        c.y += c.vy * dt;
        if (c.y > viewH + 170) { c.active = false; continue; }

        const dx = Math.abs(pl.x - c.x);
        const dyFront = playerY - c.y;

        if (c.kind === 'ramp') {
          if (pl.airT <= 0 && dx < (pl.w + c.w) * 0.42 && Math.abs(dyFront) < 34) {
            pl.airT = pl.airDur;
            pl.airClearCount = 0;
            pl.turbo = Math.min(100, pl.turbo + 18 * veh.turboGain);
            driveFx('ramp');
            AudioManager.sfx('jump');
            Juice.text(pl.x, playerY - 46, '{i:rocket} SIÇRAMA!', { color: '#38bdf8', size: 15, force: true });
          }
          continue;
        }

        if (pl.airT > 0) {
          if (!c.jumpDone && dx < (pl.w + c.w) * 0.55 && Math.abs(dyFront) < 36) {
            c.jumpDone = true;
            pl.airClearCount++;
            pl.turbo = Math.min(100, pl.turbo + 10);
          }
          continue;
        }

        if (c.kind !== 'barricade' && dx < c.w * 0.48 && dyFront > (c.h + pl.h) * 0.5 && dyFront < (c.h + pl.h) * 0.5 + 115) {
          drafting = true;
          if (c.kind === 'cashvan' && Math.random() < 0.08) {
            const co = take(coins);
            if (co) { co.x = c.x + (Math.random() - 0.5) * 18; co.y = c.y + 44; co.vy = curPxPerSec * 0.7; co.val = 15; co.t = 0; }
          }
        }

        const hitW = (pl.w + c.w) * 0.42;
        const hitH = (pl.h + c.h) * 0.42;
        if (dx < hitW && Math.abs(playerY - c.y) < hitH) {
          if (pl.turboT > 0 || superT > 0 || (veh.id === 'swat' && c.kind === 'barricade')) {
            smashCar(c, true);
          } else {
            hurtPlayer(c.kind === 'truck' ? 30 : c.kind === 'barricade' ? 20 : 22);
            smashCar(c, false);
          }
          continue;
        }

        if (!c.nearDone && c.y > playerY - 12 && c.y < playerY + 42 && dx < (pl.w + c.w) * 0.5 + 32) {
          c.nearDone = true;
          nearMisses++; questProg++;
          const razor = dx < (pl.w + c.w) * 0.5 + 11;
          const pts = Run.nearMiss(pl.x, playerY - 26, razor ? 75 : 40);
          score += pts;
          pl.turbo = Math.min(100, pl.turbo + (razor ? 20 : 13) * veh.turboGain);
          if (razor && pl.ammo < pl.maxAmmo) pl.ammo++;
          if (t - lastWhooshT > 0.14) { lastWhooshT = t; AudioManager.sfx('dash'); }
          if (razor) Juice.text(pl.x, playerY - 46, 'SIFIR GEÇİŞ!', { color: '#fbbf24', size: 15, force: true });
        }
      }

      if (drafting) {
        pl.draftT += dt;
        pl.turbo = Math.min(100, pl.turbo + 13 * veh.turboGain * dt);
        if (pl.draftT > 0.75) score += Math.round(30 * dt);
      } else {
        pl.draftT = Math.max(0, pl.draftT - dt * 3);
      }

      const magR = 82 * Run.magnetMul;
      for (let i = 0; i < MAX_COINS; i++) {
        const co = coins[i];
        if (!co.active) continue;
        co.t += dt;
        co.vy = curPxPerSec * 0.82;
        co.y += co.vy * dt;
        const dx = pl.x - co.x, dy = playerY - co.y, d = Math.hypot(dx, dy) || 1;
        if (d < magR) { co.x += (dx / d) * 350 * dt; co.y += (dy / d) * 350 * dt; }
        if (d < 32) {
          co.active = false;
          score += Run.award(co.val, co.x, co.y, { popup: false });
          pl.turbo = Math.min(100, pl.turbo + 4 * veh.turboGain);
          if (t - lastCoinSfxT > 0.07) { lastCoinSfxT = t; AudioManager.sfx('coin'); }
        } else if (co.y > viewH + 40) co.active = false;
      }

      if (boss) {
        if (boss.flash > 0) boss.flash -= dt;
        if (boss.kind === 'heli') boss.rotorA += dt * 26;
        const restY = Math.max(138, (uiInsets.top || 0) + 128);
        if (boss.y < restY) boss.y += (restY - boss.y) * Math.min(1, dt * 3.0);

        boss.moveCd -= dt;
        if (boss.moveCd <= 0) {
          boss.moveCd = boss.phase2 ? 1.4 : 2.1;
          if (boss.kind === 'heli') {
            boss.targetX = laneX(Math.floor(rnd() * LANES));
          } else {
            const bLane = Math.floor(rnd() * (LANES - 1));
            boss.targetX = roadX + laneW * (bLane + 1);
          }
        }
        boss.x += (boss.targetX - boss.x) * Math.min(1, dt * (boss.kind === 'heli' ? 4.2 : boss.phase2 ? 3.5 : 2.4));

        if (boss.kind === 'swat') {
          boss.dropCd -= dt;
          if (boss.dropCd <= 0) {
            boss.dropCd = boss.phase2 ? 2.4 : 3.4;
            const dropLane = Math.max(0, Math.min(LANES - 1, Math.floor((boss.x - roadX) / laneW)));
            const bar = spawnEntity('barricade', dropLane);
            if (bar) bar.y = boss.y + boss.h * 0.46;
            AudioManager.sfx('launch');
          }
        }

        if (boss.teleT > 0) {
          boss.teleT -= dt;
          if (boss.teleT <= 0) {
            const bx = laneX(boss.teleLane);
            const shots = (boss.kind === 'heli' && boss.phase2) ? 2 : 1;
            for (let s = 0; s < shots; s++) {
              const eb = take(bolts);
              if (eb) {
                eb.x = bx + (shots === 2 ? (s === 0 ? -12 : 12) : 0);
                eb.y = boss.y + boss.h * 0.42;
                eb.vy = (boss.kind === 'heli' ? 490 : 420) + lvlEff * 3;
                eb.dmg = boss.kind === 'heli' ? 24 : 20;
                eb.enemy = true;
                eb.rocket = boss.kind === 'heli';
              }
            }
            AudioManager.sfx('laser');
            boss.teleLane = -1;
          }
        } else {
          boss.fireCd -= dt;
          if (boss.fireCd <= 0) {
            boss.fireCd = boss.phase2 ? 1.15 : 1.7;
            boss.teleLane = Math.max(0, Math.min(LANES - 1, Math.floor((pl.x - roadX) / laneW)));
            boss.teleT = boss.kind === 'heli' ? 0.72 : 0.65;
          }
        }

        if (!boss.phase2 && boss.hp < boss.maxHp * 0.45) {
          boss.phase2 = true;
          Juice.text(boss.x, boss.y + 42, '{i:fire} FAZ 2 — TAM GÜÇ!', { color: '#ef4444', size: 15, force: true });
          Juice.shake(5, 0.25);
        }

        if (boss.hp <= 0) {
          Juice.burst(boss.x, boss.y, '#fbbf24', 30, 340);
          Juice.burst(boss.x, boss.y, '#ef4444', 24, 280);
          Juice.hitstop(45);
          Juice.shake(7, 0.35);
          AudioManager.sfx('tnt');
          score += Run.award(750, boss.x, boss.y);
          boss = null;
          if (campaign) { endRun(true); return; }
        }
      }

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        b.y += b.vy * dt;
        if (b.y < -30 || b.y > viewH + 30) { b.active = false; continue; }
        if (b.enemy) {
          if (pl.airT <= 0 && Math.abs(b.x - pl.x) < 22 && Math.abs(b.y - playerY) < 34) {
            b.active = false;
            hurtPlayer(b.dmg);
          }
        } else {
          let hit = false;
          if (boss && Math.abs(b.x - boss.x) < boss.w * 0.48 && Math.abs(b.y - boss.y) < boss.h * 0.48) {
            boss.hp -= b.dmg;
            boss.flash = 0.08;
            hit = true;
            Juice.spark(b.x, b.y, '#fde047', 5);
          }
          if (!hit) {
            for (let j = 0; j < MAX_CARS; j++) {
              const c = cars[j];
              if (!c.active || c.knocked !== 0 || c.kind === 'ramp') continue;
              if (Math.abs(b.x - c.x) < c.w * 0.52 && Math.abs(b.y - c.y) < c.h * 0.52) {
                c.hp -= 1; c.flash = 0.08; hit = true;
                if (c.kind === 'cashvan' && c.hp > 0) {
                  const co = take(coins);
                  if (co) { co.x = c.x; co.y = c.y + 38; co.vy = curPxPerSec * 0.7; co.val = 18; co.t = 0; }
                }
                if (c.hp <= 0) smashCar(c, false);
                else Juice.spark(b.x, b.y, '#fb923c', 4);
                break;
              }
            }
          }
          if (hit) b.active = false;
        }
      }

      score += Math.round(dM * 0.55);
      if (pl.hp <= 0) { endRun(false); return; }

      lastUpdateMs = performance.now();
      Run.setScore(score);
      setHudText('hudStat1', `{i:racing-car} ${Math.round(pl.spd)} km/s • ${score}`);
      setHudText('hudStat2', boss
        ? `{i:crown} BOSS %${Math.max(0, Math.ceil((boss.hp / boss.maxHp) * 100))}`
        : campaign
          ? `{i:chequered-flag} ${Math.max(0, Math.ceil(targetDistM - distM))} m`
          : `{i:chequered-flag} ${Math.round(distM)} m`);
    },
    draw(g, w, h) {
      const gfx = gfxLevel();
      const subDt = isPaused() ? 0 : Math.min(0.022, Math.max(0, (performance.now() - lastUpdateMs) / 1000));
      const smoothScroll = Math.max(renderedScroll, roadScroll + curPxPerSec * subDt);
      renderedScroll = smoothScroll;

      drawRoadSmooth(g, w, h, smoothScroll);
      drawWetReflections(g, gfx, subDt);

      for (let i = 0; i < MAX_SKIDS; i++) {
        const sk = skids[i];
        if (!sk.active) continue;
        const sy = sk.y + curPxPerSec * subDt;
        g.fillStyle = sk.snow ? `rgba(224,242,254,${(sk.life * 0.7).toFixed(2)})` : `rgba(15,23,42,${(sk.life * 0.6).toFixed(2)})`;
        g.fillRect(sk.x - 16, sy, 4, 14);
        g.fillRect(sk.x + 12, sy, 4, 14);
      }

      if (boss && boss.teleLane >= 0 && boss.teleT > 0) {
        const tx = roadX + boss.teleLane * laneW;
        g.fillStyle = Math.floor(t * 18) % 2 === 0 ? 'rgba(239,68,68,0.24)' : 'rgba(239,68,68,0.09)';
        g.fillRect(tx + 3, boss.y + boss.h * 0.3, laneW - 6, h - boss.y);
        if (boss.kind === 'heli') {
          const cx = laneX(boss.teleLane);
          g.strokeStyle = '#ef4444'; g.lineWidth = 2;
          g.beginPath(); g.arc(cx, playerY - 24, 22, 0, TAU); g.stroke();
          g.beginPath(); g.moveTo(cx - 28, playerY - 24); g.lineTo(cx + 28, playerY - 24);
          g.moveTo(cx, playerY - 52); g.lineTo(cx, playerY + 4); g.stroke();
        }
      }

      for (let i = 0; i < MAX_COINS; i++) {
        const co = coins[i];
        if (!co.active) continue;
        const cy = co.y + co.vy * subDt;
        const sc = 0.72 + Math.abs(Math.cos(co.t * 5)) * 0.28;
        g.fillStyle = '#f59e0b'; g.beginPath(); g.ellipse(co.x, cy, 9 * sc, 9, 0, 0, TAU); g.fill();
        g.fillStyle = '#fef08a'; g.beginPath(); g.ellipse(co.x, cy, 5 * sc, 5, 0, 0, TAU); g.fill();
      }

      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < MAX_POWS; i++) {
        const p = roadPows[i];
        if (!p.active) continue;
        const def = Run.POWERS[p.kind];
        if (!def) continue;
        const py = p.y + p.vy * subDt + Math.sin(p.t * 5) * 3;
        g.fillStyle = 'rgba(8,12,28,0.86)'; g.beginPath(); g.arc(p.x, py, 16, 0, TAU); g.fill();
        g.lineWidth = 2.4; g.strokeStyle = def.col; g.stroke();
        g.font = '900 15px Outfit, sans-serif'; g.fillStyle = '#ffffff';
        drawText(g, def.icon, p.x, py + 1);
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      Run.drawPickups(g);

      for (let i = 0; i < MAX_CARS; i++) {
        const c = cars[i];
        if (!c.active) continue;
        const cy = c.y + c.vy * subDt;
        const spr = trafficSpr[c.kind][c.sprIdx];
        g.save();
        g.translate(c.x, cy);
        if (c.knocked !== 0) g.rotate(c.knocked * 0.0022);
        else if (c.blinkDir !== 0 && c.blinkT <= 0) g.rotate(c.blinkDir * 0.09);
        g.drawImage(spr, -c.w * 0.5, -c.h * 0.5, c.w, c.h);

        if (c.blinkDir !== 0 && Math.floor(t * 12) % 2 === 0) {
          g.fillStyle = '#fbbf24';
          const sx = c.blinkDir > 0 ? c.w * 0.40 : -c.w * 0.40;
          g.beginPath(); g.arc(sx, c.h * 0.44, 3.6, 0, TAU); g.fill();
          g.beginPath(); g.arc(sx, -c.h * 0.42, 3.2, 0, TAU); g.fill();
        }
        if (c.braking && c.kind !== 'barricade' && c.kind !== 'ramp') {
          g.fillStyle = '#ff2e55';
          g.fillRect(-c.w * 0.36, c.h * 0.42, c.w * 0.26, 4);
          g.fillRect(c.w * 0.10, c.h * 0.42, c.w * 0.26, 4);
        }
        if (c.kind === 'police') {
          const blue = Math.floor(sirenPhase * 10) % 2 === 0;
          g.fillStyle = blue ? '#60a5fa' : '#f87171';
          g.beginPath(); g.arc(blue ? 7 : -7, 2, 7.5, 0, TAU); g.fill();
        }
        if (c.flash > 0) {
          g.fillStyle = 'rgba(255,255,255,0.52)';
          g.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        }
        g.restore();
      }

      if (boss) {
        g.save();
        g.translate(boss.x, boss.y);
        if (boss.kind === 'heli') {
          g.fillStyle = 'rgba(0,0,0,0.34)';
          g.beginPath(); g.ellipse(18, 34, 46, 56, 0, 0, TAU); g.fill();
        }
        g.drawImage(bossSprs[boss.kind], -boss.w * 0.5, -boss.h * 0.5, boss.w, boss.h);
        if (boss.kind === 'swat') {
          const blue = Math.floor(sirenPhase * 11) % 2 === 0;
          g.fillStyle = blue ? 'rgba(56,189,248,0.65)' : 'rgba(239,68,68,0.65)';
          g.beginPath(); g.arc(blue ? 18 : -18, 22, 11, 0, TAU); g.fill();
        }
        if (boss.kind === 'heli') {
          g.save();
          g.translate(0, 4);
          g.rotate(boss.rotorA);
          g.fillStyle = 'rgba(226,232,240,0.22)';
          g.beginPath(); g.arc(0, 0, 62, 0, TAU); g.fill();
          g.fillStyle = 'rgba(15,23,42,0.82)';
          g.fillRect(-62, -2.5, 124, 5);
          g.fillRect(-2.5, -62, 5, 124);
          g.fillStyle = '#94a3b8'; g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill();
          g.restore();
        }
        if (boss.flash > 0) {
          g.fillStyle = 'rgba(255,255,255,0.42)';
          Gfx.rrect(g, -boss.w * 0.45, -boss.h * 0.45, boss.w * 0.9, boss.h * 0.9, 8); g.fill();
        }
        g.restore();
      }

      for (let i = 0; i < MAX_BOLTS; i++) {
        const b = bolts[i];
        if (!b.active) continue;
        const by = b.y + b.vy * subDt;
        if (b.enemy) {
          g.fillStyle = b.rocket ? '#f97316' : '#ef4444';
          Gfx.rrect(g, b.x - 4, by - 12, 8, 22, 4); g.fill();
          g.fillStyle = '#fde047'; g.fillRect(b.x - 1.5, by - 8, 3, 14);
        } else {
          g.fillStyle = '#38bdf8'; Gfx.rrect(g, b.x - 3, by - 14, 6, 26, 3); g.fill();
          g.fillStyle = '#ffffff'; g.fillRect(b.x - 1, by - 10, 2, 16);
          if (weaponImg && weaponImg.complete && gfx === 'high') {
            g.globalAlpha = 0.6; g.drawImage(weaponImg, b.x - 7, by - 7, 14, 14); g.globalAlpha = 1;
          }
        }
      }

      if (!(pl.inv > 0 && Math.floor(pl.inv * 18) % 2 === 0)) {
        const airFrac = pl.airT > 0 ? Math.sin((pl.airT / pl.airDur) * Math.PI) : 0;
        const airScale = 1 + airFrac * 0.34;
        g.save();
        g.translate(pl.x, playerY);
        if (airFrac > 0.02) {
          g.fillStyle = 'rgba(0,0,0,0.34)';
          g.beginPath(); g.ellipse(airFrac * 18, airFrac * 24, pl.w * 0.55, pl.h * 0.46, 0, 0, TAU); g.fill();
        }
        g.scale(airScale, airScale);
        g.rotate(pl.tilt);

        if (atmo.headlights || pl.flashT > 0 || pl.turboT > 0) {
          const beamLen = pl.flashT > 0 ? 290 : 195;
          g.fillStyle = pl.flashT > 0 ? 'rgba(254,249,195,0.30)' : pl.turboT > 0 ? 'rgba(56,189,248,0.16)' : 'rgba(254,249,195,0.13)';
          g.beginPath();
          g.moveTo(-14, -40); g.lineTo(-42, -beamLen); g.lineTo(-2, -beamLen); g.lineTo(-6, -40);
          g.moveTo(6, -40); g.lineTo(2, -beamLen); g.lineTo(42, -beamLen); g.lineTo(14, -40);
          g.fill();
        }

        if (pl.draftT > 0.2) {
          g.strokeStyle = 'rgba(253,224,71,0.52)'; g.lineWidth = 1.6;
          g.beginPath(); g.moveTo(-26, -34); g.lineTo(-28, 34); g.moveTo(26, -34); g.lineTo(28, 34); g.stroke();
        }

        if (pl.turboT > 0 || superT > 0) {
          const fl = 22 + Math.sin(t * 55) * 9;
          for (const ex of [-8, 8]) {
            g.fillStyle = '#38bdf8'; g.beginPath(); g.moveTo(ex - 4, pl.h * 0.48); g.lineTo(ex, pl.h * 0.48 + fl); g.lineTo(ex + 4, pl.h * 0.48); g.closePath(); g.fill();
            g.fillStyle = '#fef08a'; g.beginPath(); g.moveTo(ex - 2, pl.h * 0.48); g.lineTo(ex, pl.h * 0.48 + fl * 0.58); g.lineTo(ex + 2, pl.h * 0.48); g.closePath(); g.fill();
          }
        }

        const drawW = playerSpr.width / 2, drawH = playerSpr.height / 2;
        g.drawImage(playerSpr, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

        if (veh.siren) {
          const blue = Math.floor(sirenPhase * 11) % 2 === 0;
          g.fillStyle = blue ? 'rgba(56,189,248,0.68)' : 'rgba(239,68,68,0.68)';
          g.beginPath(); g.arc(blue ? 8 : -8, -4, 7.5, 0, TAU); g.fill();
        }
        if (Run.has('shield') || pl.turboT > 0 || superT > 0) {
          g.strokeStyle = 'rgba(56,189,248,0.62)'; g.lineWidth = 2.4;
          g.beginPath(); g.ellipse(0, 0, drawW * 0.58, drawH * 0.54, 0, 0, TAU); g.stroke();
        }
        g.restore();
      }

      drawOverheadGantries(g, subDt);
      drawWeatherAndSpeed(g, w, h, gfx, subDt);
      drawSpeedoAndHud(g, w);
      drawThumbControls(g);

      if (bossBanner > 0) {
        g.globalAlpha = Math.min(1, bossBanner * 2);
        const bh = 46, by = h * 0.36;
        g.fillStyle = 'rgba(127,29,29,0.88)'; g.fillRect(0, by, w, bh);
        g.fillStyle = '#fde047'; g.font = '900 17px Space Grotesk, Outfit, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        drawText(g, `{i:warning} ${boss ? boss.name : 'BOSS'} ${HT.ahead}`, w * 0.5, by + bh * 0.5);
        g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1;
      }
    }
  };
}
