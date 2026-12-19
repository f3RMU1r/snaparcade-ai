/* SnapArcade AI — games/sky.js
 * Oyun: Gökyüzü Hücumu (Sefer + Sonsuz Mod, 5 Boss deseni).
 */
import { LEVEL_BLUEPRINTS, WORLDS, clampLevel, getBlueprint, levelRng } from '../config/worlds.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, activePointers, bindCanvasTouch, keys, setHudText, touchDist, uiInsets } from '../core/engine.js';
import { Juice } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, progressQuest } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { finishGame, showToast } from '../ui/ui.js';
import { castShadow, createDepth, styleForWorld } from '../core/depth.js';
import { drawSkin, skinFor } from '../core/skinfx.js';
import { SKY_MIN_GAP, skyParams } from '../config/difficulty.js';
import { drawText } from '../ui/icons.js';

/* =========================================================================
   12. GAME MODE 3: GÖKYÜZÜ HÜCUMU (SKY RUSH + FEVER + DEV BOSS)
   ========================================================================= */
export function createSkyGame(W, H, opts = {}) {
  const hero = getActiveHero();
  const heroImg = getCardImage(hero);
  const campaign = !!opts.level;          // Sefer (seviyeli) mi, Sonsuz Mod mu
  const L = campaign ? clampLevel(opts.level) : 1;
  const bp = campaign ? getBlueprint('sky', L) : null;
  const world = campaign ? bp.world : WORLDS[0];
  const pal = world.pal;
  // v1.6.0 görsel: parallax derinlik (uzak dağ/ada, orta ışıklar, yakın bulut sisi) + kahraman modeli
  const depth = createDepth(styleForWorld(campaign ? world.fx : null, 'clouds'), pal, L * 5 + 11);
  const skin = skinFor('sky');
  // Gökyüzü degrade durakları (çizimde önbellekten tek degrade; kare başına createLinearGradient yok)
  const SKY_STOPS_C0 = { key: `c0|${pal.bg0}|${pal.bg1}`, s: [[0, pal.bg0], [1, pal.bg1]] };
  const SKY_STOPS_C1 = { key: `c1|${pal.bg0}|${pal.b}`, s: [[0, pal.bg0], [1, Gfx.withAlpha(pal.b, 0.55)]] };
  const SKY_STOPS = [
    { key: 'e0', s: [[0, '#0369a1'], [1, '#7dd3fc']] },
    { key: 'e1', s: [[0, '#4c1d95'], [0.65, '#db2777'], [1, '#fb923c']] },
    { key: 'e2', s: [[0, '#0b1026'], [1, '#3b2a8a']] },
    { key: 'e3', s: [[0, '#030712'], [1, '#1e1b4b']] }
  ];
  const rng = levelRng('sky', L);
  const chapter = campaign ? bp.chapter : 1;
  // v1.9.0 zorluk eğrisi (config/difficulty.js): daha uzun hedef mesafe, hız/yoğunluk, dar/hareketli geçit, baskı unsurları
  const C = skyParams(L, chapter, world.phys.tempo);
  if (!campaign) { C.gateGap = 150; C.movingGate = false; C.squeeze = false; C.drop = false; }
  const pl = { x: W * 0.18, y: H * 0.45, vy: 0, r: 22, dashTimer: 0, dashCd: 0, hp: campaign ? 3 : 1, inv: 0 };
  const rings = [], hazards = [], rects = [], beams = [], winds = [], bullets = [];
  let boss = null, nextBossScore = 600, bossSpawned = false, bossPattern = 0;
  let score = 0, combo = 0, fever = 0, spawnT = 1.0, shootT = 0, skyQuestSaved = false, t = 0, wave = 0;
  let dist = 0, ringsSpawned = 0, ringsGot = 0, lastBeamY = -999;
  const spawned = {};
  const count = (k) => { spawned[k] = (spawned[k] || 0) + 1; };
  const rnd = () => (campaign ? rng() : Math.random());
  // Desen: Seferde dünyaya göre; Sonsuz Modda skorla döner
  const pattern = () => (campaign ? world.id - 1 : Math.floor(score / 400) % 5);
  const phase = () => (campaign ? Math.min(1, dist / C.targetDist) * 1000 : score);

  function doDash() {
    if (pl.dashCd > 0) return;
    pl.dashTimer = 0.25; pl.dashCd = 1.6;
    AudioManager.sfx('dash');
    ParticlePool.burst(pl.x, pl.y, pal.a, 12, 220, 0);
  }
  // Tuvalin herhangi bir yerine basılı tut = Jetpack • 45px+ hızlı sağa kaydırma veya <260ms çift dokunuş = Turbo Dash
  let lastTapT = -1e9;
  bindCanvasTouch({
    down(p) {
      p.role = 'thrust';
      p.anchor = pl.y - p.y; p.follow = false; // v2.4.2 sürükle-takip: parmak ile oyuncu arasındaki göreli fark
      if (p.t0 - lastTapT < 260) { doDash(); lastTapT = -1e9; } else lastTapT = p.t0;
    },
    move(p) {
      // 10 px+ dikey sürükleme -> doğrudan takip modu (parmağı kaldırana dek). Basılı tutup kıpırdamamak = eski jetpack.
      if (!p.follow && Math.abs(p.y - p.sy) >= touchDist(10)) { p.follow = true; p.anchor = pl.y - p.y + (p.y - p.sy); } // basış anından beri parmak yolu tam aktarılır
      if (!p.dashed && p.x - p.sx >= touchDist(45) && performance.now() - p.t0 < 350) { p.dashed = true; doDash(); }
    }
  });
  const touchThrustOn = () => { for (const p of activePointers.values()) if (p.role === 'thrust') return true; return false; };
  /** v2.4.2: sürüklenen parmağın hedef Y'si (yoksa null). */
  const touchFollowY = () => { for (const p of activePointers.values()) if (p.role === 'thrust' && p.follow) return p.y + p.anchor; return null; };
  // Dokunmatik takip: hedef hıza en fazla FOLLOW_ACC ile yaklaşır (net fren / yön değişimi), hız tavanı FOLLOW_V
  const FOLLOW_V = 560, FOLLOW_ACC = 4200, FOLLOW_K = 12, HOLD_BRAKE = 1.9;

  // ---- Dünya engel koreografileri ----
  const spd = () => C.hazardSpeed;
  function ringArc() {
    const y0 = 70 + rnd() * (H - 140), amp = 40 + rnd() * 30;
    for (let i = 0; i < 5; i++) { rings.push({ x: W + 30 + i * 46, y: Math.max(40, Math.min(H - 40, y0 + Math.sin(i * 0.8) * amp)), r: 16 }); ringsSpawned++; }
    count('ringArc');
  }
  function orb() { hazards.push({ x: W + 40, y: 40 + rnd() * (H - 80), r: 17, vx: -spd(), vy: 0, kind: 'orb' }); count('orb'); }
  function drone() {
    const y = 60 + rnd() * (H - 120);
    hazards.push({ x: W + 40, y, r: 16, vx: -spd() * 0.8, vy: 0, kind: 'drone', baseY: y, amp: 50 + rnd() * 70, ph: rnd() * 6 }); count('drone');
  }
  function flame() { rects.push({ x: W + 20, w: 38, kind: 'flame', vx: -spd() * 0.75, ph: rnd() * 6, maxH: H * (0.35 + rnd() * 0.2) }); count('flame'); }
  /* Adil geçit: yeni boşluk, bir öncekinin yerinden oyuncunun dikey hızıyla (340 px/sn) yetişilebilecek mesafede seçilir.
     Geçitler aynı hızla kaydığı için iki geçit arasındaki süre = doğma aralığıdır. gapLog test içindir. */
  let lastGapC = H / 2, lastGapT = -99;
  const gapLog = [];
  const PL_VY = 340;
  function fairGapY(gapH, want) {
    const lo = 30, hi = H - gapH - 30;
    let y = Math.max(lo, Math.min(hi, want));
    const reach = 0.7 * PL_VY * Math.max(0.35, t - lastGapT) - 10;
    const c = y + gapH / 2;
    if (Math.abs(c - lastGapC) > reach) y = Math.max(lo, Math.min(hi, lastGapC + Math.sign(c - lastGapC) * reach - gapH / 2));
    lastGapC = y + gapH / 2; lastGapT = t;
    if (gapLog.length > 60) gapLog.shift();
    gapLog.push({ t: +t.toFixed(3), c: lastGapC, h: gapH });
    return y;
  }
  function gate(moving = false) {
    const gapH = Math.max(SKY_MIN_GAP, C.gateGap), slot = Math.floor(rnd() * 3); // 0 üst, 1 orta, 2 alt
    const want = slot === 0 ? 30 : slot === 1 ? (H - gapH) / 2 : H - gapH - 30;
    const amp = moving ? Math.min(C.gateAmp, (H - gapH - 60) / 2) : 0;
    const gapY = fairGapY(gapH, Math.max(30 + amp, Math.min(H - gapH - 30 - amp, want)));
    const ring = { x: W + 28, y: gapY + gapH / 2, r: 16, vx: -spd() * 0.7 };
    rects.push({ x: W + 20, w: 16, kind: 'gate', vx: -spd() * 0.7, gapY, gapH, baseY: gapY, amp, ph: rnd() * 6, ring });
    rings.push(ring); ringsSpawned++;
    count(moving ? 'movingGate' : 'gate');
  }
  // Tavandan + tabandan baskı: kalın sütun çifti, aralarındaki boşluk geçilebilir (>= SKY_MIN_GAP)
  function squeeze() {
    const gapH = Math.max(SKY_MIN_GAP, C.gateGap + 8);
    const gapY = fairGapY(gapH, 40 + rnd() * (H - gapH - 80));
    rects.push({ x: W + 20, w: Math.round(28 * C.gateW), kind: 'squeeze', vx: -spd() * 0.7, gapY, gapH, baseY: gapY, amp: 0, ph: 0 });
    count('squeeze');
  }
  // Tepeden uyarılı düşen küre (önce ~0.75 sn kırmızı uyarı, sonra düşer)
  function drop() {
    hazards.push({ x: W * (0.5 + rnd() * 0.4), y: -16, r: 15, vx: -spd() * 0.3, vy: 0, kind: 'drop', warn: 0.75 });
    count('drop');
  }
  const PRESS = [];
  if (C.movingGate) PRESS.push(() => gate(true));
  if (C.squeeze) PRESS.push(squeeze);
  if (C.drop) PRESS.push(drop);
  let pressIdx = 0;
  function meteor() {
    const vx = -(220 + rnd() * 120) * world.phys.tempo, vy = 110 + rnd() * 90;
    hazards.push({ x: W * (0.55 + rnd() * 0.5), y: -20, r: 14, vx, vy, kind: 'meteor' }); count('meteor');
  }
  function wind() {
    const up = rnd() < 0.5;
    winds.push({ x: W + 10, w: 70, vx: -spd() * 0.55, force: up ? -620 : 620 }); count('wind');
  }
  function beam(y, warn = 1.0) {
    beams.push({ y, warn, on: 0.45, phase: 'warn' }); count('beam');
  }
  function freeBeamY() {
    let y = 50 + rnd() * (H - 100);
    if (Math.abs(y - lastBeamY) < 90) y = (y + H / 2) % (H - 100) + 50;
    lastBeamY = y;
    return y;
  }
  // Faz 3 yeni desen (20. sn'den sonra): iki küre arasında halka koridoru
  function sandwich() {
    const y = 90 + rnd() * (H - 180);
    rings.push({ x: W + 40, y, r: 16 }); ringsSpawned++;
    hazards.push({ x: W + 40, y: y - 62, r: 15, vx: -spd(), vy: 0, kind: 'orb' });
    hazards.push({ x: W + 40, y: y + 62, r: 15, vx: -spd(), vy: 0, kind: 'orb' });
    count('sandwich');
  }
  function spawnWave() {
    const p = pattern();
    wave++;
    if (Run.phase >= 1 && wave % 5 === 0) { sandwich(); return; }
    // Baskı unsurları (Sv.6+): her N dalgada bir hareketli geçit / sıkıştıran sütun / tepeden düşen küre
    if (PRESS.length && wave % C.pressEvery === 0) { PRESS[pressIdx++ % PRESS.length](); return; }
    if (p === 0) { orb(); if (wave % 2 === 0 || chapter > 5) orb(); if (wave % 2 === 1) ringArc(); }
    else if (p === 1) { if (wave % 2) drone(); else flame(); if (chapter > 4 && wave % 3 === 0) drone(); if (wave % 3 === 0) ringArc(); }
    else if (p === 2) { if (wave % 2 === 0) gate(); else { orb(); if (wave % 4 === 1) ringArc(); } }
    else if (p === 3) { meteor(); if (chapter > 3) meteor(); if (wave % 3 === 0) wind(); if (wave % 4 === 1) ringArc(); }
    else {
      // Kozmik Çekirdek: uyarılı lazer ışını + önceki dünyalardan karışık dalgalar
      if (wave % 2 === 0) beam(freeBeamY());
      const mix = [orb, drone, meteor, flame][Math.floor(rnd() * 4)];
      mix();
      if (wave % 4 === 1) ringArc();
    }
  }
  function spawnBoss() {
    bossPattern = campaign ? world.id - 1 : (Math.floor(nextBossScore / 600) - 1) % 5;
    // Kalkanlı çekirdek mermilerin yarısını sektirir: canı buna göre %25 düşük
    const hp = campaign ? (bossPattern === 3 ? Math.ceil(C.bossHp * 0.75) : C.bossHp) : 14;
    boss = { x: W - 95, y: H * 0.5, vy: 110 + Math.min(80, L * 1.5), hp, maxHp: hp, fireT: 1.2, spin: 0, shieldA: 0 };
    hazards.length = 0; rects.length = 0; winds.length = 0;
    AudioManager.setIntensity(1);
    AudioManager.sfx('ulti');
    showToast(campaign ? `{i:alien-monster} ${world.name} Boss'u: ${LEVEL_BLUEPRINTS.sky.bosses[bossPattern]}!` : '{i:alien-monster} DEV BOSS GELDİ!');
  }
  function bossFire() {
    const b = boss;
    const bullet = (vx, vy, r = 12) => { hazards.push({ x: b.x - 36, y: b.y, r, vx, vy, kind: 'bullet' }); count('bossShot'); };
    if (bossPattern === 0) bullet(-340, 0, 14);
    else if (bossPattern === 1) [-1, 0, 1].forEach((k) => bullet(-320, k * 95));
    else if (bossPattern === 2) { beam(Math.max(40, b.y - 60), 0.8); beam(Math.min(H - 40, b.y + 60), 0.8); bullet(-300, 0); }
    else if (bossPattern === 3) { bullet(-330, (pl.y - b.y) * 0.6); }
    else {
      // Mermi yağmuru: dönen halka, yavaş mermiler (aralardan geçilebilir)
      b.spin += 0.45;
      for (let i = 0; i < 8; i++) { const a = b.spin + (i / 8) * Math.PI * 2; if (Math.cos(a) < 0.3) bullet(Math.cos(a) * 170 - 60, Math.sin(a) * 170, 10); }
    }
  }
  function hurt() {
    if (pl.inv > 0 || pl.god) return false;
    if (Run.absorb(pl.x, pl.y)) { pl.inv = 1.0; return false; } // ekipman kalkanı
    Run.breakCombo(true);
    Juice.shake(4, 0.18);
    pl.hp--; pl.inv = 1.4;
    AudioManager.sfx('hit');
    ParticlePool.burst(pl.x, pl.y, '#ef4444', 14, 200, 0);
    if (pl.hp <= 0) { finishGame(false, Math.floor(score), campaign ? 'Gökyüzü Seferi' : 'Gökyüzü Hücumu', 'Gökyüzü engeline çarptın!'); return true; }
    return false;
  }
  const shielded = () => fever > 0 || pl.dashTimer > 0 || Run.has('shield');
  // Faz 3: kayan güçlendirmeler + ateş dalgasında bonus halka yağmuru
  const SKY_POWERS = ['shield', 'magnet', 'slow'];
  let powerT = 8, powerIdx = 0;
  Run.onFever = () => { if (!boss) { ringArc(); sandwich(); } };
  // Tempo: seferde dengeyi korumak için üst sınır x1.2; sonsuz modda tam eğri (yavaş çekim her zaman etkili)
  const tempoK = () => (campaign ? Math.min(1.2, Run.tempo) : Run.tempo);
  const circRect = (cx, cy, r, x, y, w, h) => { const nx = Math.max(x, Math.min(cx, x + w)), ny = Math.max(y, Math.min(cy, y + h)); return Math.hypot(cx - nx, cy - ny) < r; };

  return {
    debug() {
      return { level: L, campaign, world: world.id, pattern: pattern(), patternName: LEVEL_BLUEPRINTS.sky.patterns[pattern()], bossPattern: campaign ? world.id - 1 : null,
        bossName: campaign ? LEVEL_BLUEPRINTS.sky.bosses[world.id - 1] : null, targetDist: C.targetDist, gateGap: C.gateGap, gapLog: gapLog.slice(), press: PRESS.length, pressEvery: C.pressEvery,
        minGap: Math.min(999, ...rects.filter((r) => r.kind !== 'flame').map((r) => r.gapH)), bossHp: C.bossHp, hazardSpeed: Math.round(C.hazardSpeed), spawnEvery: +C.spawnEvery.toFixed(3), spawned: { ...spawned }, hearts: pl.hp };
    },
    // Reklamla devam: can geri gelir, yakındaki engeller temizlenir, 2.5 sn dokunulmazlık
    revive() {
      pl.hp = campaign ? 3 : 1; pl.inv = 3; pl.vy = 0; // reklamla devam: tam can + 3 sn dokunulmazlık
      for (let i = hazards.length - 1; i >= 0; i--) if (Math.abs(hazards[i].x - pl.x) < 220) hazards.splice(i, 1);
      for (let i = rects.length - 1; i >= 0; i--) if (Math.abs(rects[i].x - pl.x) < 220) rects.splice(i, 1);
      beams.length = 0;
    },
    __testWin() { pl.god = true; dist = C.targetDist; if (!boss) { bossSpawned = true; spawnBoss(); } boss.hp = 0; },
    __god() { pl.god = true; },
    /** v1.6.1 {i:clapper-board} Süper Başlangıç: turbo dash (kalkanlı) + ileri atılım (seferde mesafe, sonsuzda puan) */
    superStart() {
      pl.dashTimer = 0.9; pl.dashCd = 0;
      if (campaign && !bossSpawned) dist = Math.min(C.targetDist * 0.95, dist + C.targetDist * 0.12); else score += 60;
      ParticlePool.burst(pl.x, pl.y, pal.a, 16, 260, 0);
      return true;
    },
    __visual() { return { skin, depth: depth.layers, style: depth.style }; },
    __player() { return { x: pl.x, y: pl.y, vy: pl.vy, dashTimer: pl.dashTimer, H }; },
    __autopilot() { pl.god = true; pl.auto = true; }, // test kancası: oyuncu Boss hizasını takip eder
    __toBoss() { if (campaign) dist = C.targetDist; }, // test kancası: doğrudan Boss sahnesi
    __hurt() { return hurt(); },
    __hp() { return pl.hp; },
    __score() { return Math.floor(score); },
    __nearMissTest() { pl.vy = 0; hazards.push({ x: pl.x + 2, y: pl.y + pl.r + 20, r: 12, vx: -600, vy: 0, kind: 'orb' }); },
    __ringTest(n = 1) { for (let i = 0; i < n; i++) { rings.push({ x: pl.x, y: pl.y, r: 16 }); ringsSpawned++; } },
    __spawnPower(kind) { return !!Run.spawnPickup(pl.x + 4, pl.y, kind, 5, 0); },
    onBlur() { activePointers.clear(); },
    onKeyDown(code) { if (code === 'ShiftLeft' || code === 'ShiftRight') doDash(); },
    update(dt) {
      t += dt;
      const k = tempoK();
      // Süre puanı: halka ateşi x2, ateş dalgası x2, 2x güçlendirme x2, silah kartı çarpanı
      score += dt * 24 * (fever > 0 ? 2 : 1) * (Run.fever ? 2 : 1) * (Run.has('x2') ? 2 : 1) * Run.loadout.scoreMul;
      if (campaign && !bossSpawned) dist = Math.min(C.targetDist, dist + dt * 24);
      if (!skyQuestSaved && score >= 300) { skyQuestSaved = true; progressQuest('q_sky_300', Math.floor(score), 'max'); }
      if (pl.dashCd > 0) pl.dashCd -= dt;
      if (pl.dashTimer > 0) pl.dashTimer -= dt;
      if (pl.inv > 0) pl.inv -= dt;
      if (fever > 0) { fever -= dt; if (fever <= 0 && !boss) AudioManager.setIntensity(0); }

      const keyThrust = keys['Space'] || keys['ArrowUp'] || keys['KeyW'], touchHold = touchThrustOn();
      const thrust = keyThrust || touchHold;
      const fy = keyThrust ? null : touchFollowY();
      if (fy !== null) {
        // v2.4.2 dokunmatik sürükle-takip: oyuncu parmağın dikey hareketini (göreli) yumuşak ama hızlı izler
        const ty = Math.max(28, Math.min(H - 28, fy));
        const want = Math.max(-FOLLOW_V, Math.min(FOLLOW_V, (ty - pl.y) * FOLLOW_K));
        const dv = want - pl.vy, mx = FOLLOW_ACC * dt;
        pl.vy += Math.max(-mx, Math.min(mx, dv));
        for (const wz of winds) if (pl.x > wz.x && pl.x < wz.x + wz.w) pl.vy += wz.force * 0.35 * dt;
        pl.vy = Math.max(-FOLLOW_V, Math.min(FOLLOW_V, pl.vy));
      } else {
        // Klavye: v2.4.1 ile birebir. Dokunmatik basılı tut: aşağı düşerken basınca daha net fren (yön değişimi hızlı)
        const brake = !keyThrust && touchHold && pl.vy > 0 ? HOLD_BRAKE : 1;
        pl.vy += (thrust ? -820 * brake : 620) * dt;
        // Rüzgâr bölgeleri dikey iter
        for (const wz of winds) if (pl.x > wz.x && pl.x < wz.x + wz.w) pl.vy += wz.force * dt;
        pl.vy = Math.max(-340, Math.min(340, pl.vy));
      }
      if (pl.auto && boss) pl.vy = Math.max(-340, Math.min(340, (boss.y - pl.y) * 8));
      pl.y = Math.max(28, Math.min(H - 28, pl.y + pl.vy * dt));
      if (thrust && Math.random() < 0.5) ParticlePool.spawn(pl.x - 20, pl.y + 8, -160, (Math.random() - 0.5) * 60, fever > 0 ? pal.a : '#ffd166', 5, 0.25, 0);

      if (boss) {
        shootT -= dt;
        if (shootT <= 0) { shootT = 0.22; bullets.push({ x: pl.x + 24, y: pl.y, vx: 560 }); AudioManager.sfx('laser'); }
      }
      if (!boss && campaign && !bossSpawned && dist >= C.targetDist) { bossSpawned = true; spawnBoss(); }
      if (!boss && !campaign && score >= nextBossScore) { nextBossScore += 600; spawnBoss(); }

      spawnT -= dt * k;
      powerT -= dt;
      if (powerT <= 0 && !Run.activePickups()) {
        Run.spawnPickup(W + 20, 70 + rnd() * (H - 140), SKY_POWERS[powerIdx++ % SKY_POWERS.length], 12, -190);
        powerT = 11;
      }
      Run.collectPickups(pl.x, pl.y, pl.r, dt);
      if (spawnT <= 0) {
        spawnT = boss ? 1.1 : (campaign ? C.spawnEvery : 0.72) * (pattern() === 2 ? 1.25 : 1);
        if (boss) { rings.push({ x: W + 30, y: 50 + rnd() * (H - 100), r: 16 }); ringsSpawned++; }
        else spawnWave();
      }
      // Halkalar
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.x += (r.vx || -230) * dt * k;
        const rd = Math.hypot(pl.x - r.x, pl.y - r.y);
        if (Run.has('magnet') && rd < 150 * Run.loadout.magnetMul) { const m = Math.min(1, dt * 5); r.x += (pl.x - r.x) * m; r.y += (pl.y - r.y) * m; }
        if (rd < (pl.r + r.r) * Run.loadout.magnetMul) {
          rings.splice(i, 1); combo++; ringsGot++;
          Run.hit(r.x, r.y);
          score += Run.award(fever > 0 ? 70 : 35, r.x, r.y - 8);
          AudioManager.sfx('coin');
          ParticlePool.burst(r.x, r.y, '#ffd166', 10, 160, 0);
          Juice.ring(r.x, r.y, '#ffd166', r.r + 18, 0.3, 2.5);
          if (combo >= 5 && fever <= 0) { fever = 6.0; combo = 0; AudioManager.setIntensity(1); AudioManager.sfx('ulti'); showToast('{i:rainbow} FEVER MODU! 2x SKOR & DOKUNULMAZLIK!'); }
        } else if (r.x < -30) { rings.splice(i, 1); combo = 0; Run.breakCombo(); }
      }
      // Daire engeller (küre, dron, meteor, Boss mermisi)
      for (let i = hazards.length - 1; i >= 0; i--) {
        const hz = hazards[i];
        if (hz.warn > 0) { hz.warn -= dt * k; if (hz.warn <= 0) hz.vy = 300 * world.phys.tempo; continue; }
        const px0 = hz.x;
        hz.x += hz.vx * dt * k;
        if (hz.kind === 'drone') hz.y = hz.baseY + Math.sin(t * 2.6 + hz.ph) * hz.amp;
        else hz.y += hz.vy * dt * k;
        // Yakın geçiş: engel oyuncunun hizasından kıl payı geçerse bonus
        if (!hz.nm && px0 >= pl.x && hz.x < pl.x) {
          hz.nm = true;
          const gap = Math.abs(pl.y - hz.y) - (pl.r + hz.r - 4);
          if (gap > 0 && gap < 22 && !shielded()) score += Run.nearMiss(pl.x, pl.y - pl.r);
        }
        if (hz.kind === 'bullet' && (hz.y < 10 || hz.y > H - 10)) hz.vy *= -1;
        if (Math.hypot(pl.x - hz.x, pl.y - hz.y) < pl.r + hz.r - 4) {
          if (shielded()) {
            hazards.splice(i, 1); score += Run.award(40, hz.x, hz.y);
            Juice.hitstop(30); Juice.burst(hz.x, hz.y, pal.a, 8, 180);
            Juice.ring(hz.x, hz.y, pal.a, hz.r + 26, 0.3, 3); Juice.shake(1.6, 0.1);
            AudioManager.sfx('hit'); ParticlePool.burst(hz.x, hz.y, pal.a, 12, 200, 0);
          }
          else { hazards.splice(i, 1); if (hurt()) return; }
          continue;
        }
        if (hz.x < -50 || hz.x > W + 80 || hz.y > H + 40) hazards.splice(i, 1);
      }
      // Dikdörtgen engeller: alev sütunu, lazer kapısı
      for (let i = rects.length - 1; i >= 0; i--) {
        const rc = rects[i];
        rc.x += rc.vx * dt * k;
        let hit = false;
        if (rc.kind === 'flame') {
          rc.h = rc.maxH * (0.55 + 0.45 * Math.abs(Math.sin(t * 2.2 + rc.ph)));
          hit = circRect(pl.x, pl.y, pl.r - 4, rc.x, H - rc.h, rc.w, rc.h);
        } else {
          if (rc.amp) { rc.gapY = rc.baseY + Math.sin(t * 1.1 + rc.ph) * rc.amp; if (rc.ring) rc.ring.y = rc.gapY + rc.gapH / 2; }
          hit = circRect(pl.x, pl.y, pl.r - 4, rc.x, 0, rc.w, rc.gapY) || circRect(pl.x, pl.y, pl.r - 4, rc.x, rc.gapY + rc.gapH, rc.w, H);
        }
        if (hit && !shielded()) { if (hurt()) return; }
        if (rc.x < -60) rects.splice(i, 1);
      }
      for (let i = winds.length - 1; i >= 0; i--) { winds[i].x += winds[i].vx * dt * k; if (winds[i].x < -100) winds.splice(i, 1); }
      // Uyarılı ışınlar
      for (let i = beams.length - 1; i >= 0; i--) {
        const bm = beams[i];
        if (bm.phase === 'warn') { bm.warn -= dt; if (bm.warn <= 0) { bm.phase = 'on'; AudioManager.sfx('laser'); } }
        else {
          bm.on -= dt;
          if (Math.abs(pl.y - bm.y) < pl.r + 5 && !shielded()) { if (hurt()) return; }
          if (bm.on <= 0) beams.splice(i, 1);
        }
      }
      // Boss
      if (boss) {
        boss.y += boss.vy * dt;
        if (boss.y < 60 || boss.y > H - 60) boss.vy *= -1;
        boss.shieldA += dt * 1.6;
        boss.fireT -= dt;
        if (boss.fireT <= 0) {
          boss.fireT = campaign ? C.bossFire * (bossPattern === 2 ? 1.6 : bossPattern === 4 ? 0.55 : 1) : 0.95;
          bossFire();
        }
        for (let i = bullets.length - 1; i >= 0; i--) {
          const b = bullets[i];
          b.x += b.vx * dt;
          if (Math.hypot(b.x - boss.x, b.y - boss.y) < 46) {
            bullets.splice(i, 1);
            // Kalkanlı çekirdek: kalkan yayına gelen mermi seker
            if (bossPattern === 3) {
              const a = Math.atan2(b.y - boss.y, b.x - boss.x);
              const rel = ((a - boss.shieldA) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
              if (rel < Math.PI) { AudioManager.sfx('parry'); ParticlePool.burst(b.x, b.y, pal.c, 6, 140, 0); continue; }
            }
            boss.hp--;
            if (boss.hp % 4 === 0) { Run.hit(b.x, b.y); Juice.shake(1.5, 0.08); }
            AudioManager.sfx('hit');
            ParticlePool.burst(b.x, b.y, pal.b, 8, 180, 0);
          } else if (b.x > W + 20) bullets.splice(i, 1);
        }
        if (boss.hp <= 0) {
          score += Run.award(350, boss.x, boss.y - 40);
          Juice.hitstop(45); Juice.shake(5, 0.25); Juice.burst(boss.x, boss.y, '#ffd166', 16, 260);
          ParticlePool.burst(boss.x, boss.y, '#ffd166', 30, 320, 0);
          AudioManager.sfx('tnt');
          boss = null;
          if (fever <= 0) AudioManager.setIntensity(0);
          if (campaign) {
            const frac = ringsSpawned ? ringsGot / ringsSpawned : 1;
            let stars = frac >= 0.6 ? 3 : frac >= 0.35 ? 2 : 1;
            if (pl.hp < 3) stars = Math.max(1, stars - (pl.hp === 1 ? 1 : 0));
            finishGame(true, Math.floor(score) + L * 20 + pl.hp * 40, 'Gökyüzü Seferi', `${world.name} Boss'u yenildi!`, { stars });
            return;
          }
          showToast('{i:trophy} DEV BOSS YENİLDİ! +350 Puan!');
        }
      }
      const ph = phase();
      const layer = campaign ? `${world.emoji} ${world.name}` : (ph < 250 ? '{i:sun} Gündüz' : ph < 550 ? '{i:sunrise} Gün Batımı' : ph < 900 ? '{i:night-with-stars} Neon Gece' : '{i:milky-way} Uzay');
      setHudText('hudStat1', campaign
        ? `${'{i:red-heart}'.repeat(Math.max(0, pl.hp))} ${boss ? `{i:alien-monster} ${boss.hp}/${boss.maxHp}` : `${Math.floor(dist)}/${C.targetDist} m`}`
        : `Skor: ${Math.floor(score)}`);
      setHudText('hudStat2', fever > 0 ? `{i:rainbow} FEVER (${fever.toFixed(1)}s)` : layer);
      Run.setScore(Math.floor(score));
    },
    draw(g, w, h) {
      // Gökyüzü degradesi: aşama başına bir kez üretilir (önbellek), her karede yeni nesne yok
      let stops;
      if (campaign) stops = Math.min(1, dist / C.targetDist) < 0.5 ? SKY_STOPS_C0 : SKY_STOPS_C1;
      else { const ph = phase(); stops = ph < 250 ? SKY_STOPS[0] : ph < 550 ? SKY_STOPS[1] : ph < 900 ? SKY_STOPS[2] : SKY_STOPS[3]; }
      g.fillStyle = Gfx.grad(g, `sky|${stops.key}|${h}`, (c) => { const q = c.createLinearGradient(0, 0, 0, h); for (const [o, col] of stops.s) q.addColorStop(o, col); return q; });
      g.fillRect(0, 0, w, h);
      const now = t;
      g.fillStyle = Gfx.withAlpha(campaign ? pal.c : '#ffffff', 0.1);
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 0.31 * w) - now * (26 + i * 9)) % (w + 220);
        const x = cx < -220 ? cx + w + 220 : cx;
        Gfx.rrect(g, x, h * (0.18 + i * 0.2), 160 + i * 20, 26 + i * 4, 14); g.fill();
      }
      depth.draw(g, w, h, t * 110, 0, t); // dünya akış hızıyla parallax
      Gfx.ambient(g, w, h, campaign ? world.fx : null, t);
      // Dinamik gölgeler: bulut denizine düşen, yükseklikle küçülen ve ışıkla kayan gölgeler
      const floorY = h - 12;
      castShadow(g, pl.x, floorY, 22, floorY - pl.y, t, 0.3);
      for (const hz of hazards) castShadow(g, hz.x, floorY, hz.r, floorY - hz.y, t, 0.2);
      if (boss) castShadow(g, boss.x, floorY, 40, floorY - boss.y, t, 0.26);

      // Rüzgâr bölgeleri
      for (const wz of winds) {
        g.fillStyle = Gfx.withAlpha(wz.force < 0 ? pal.a : pal.b, 0.12); g.fillRect(wz.x, 0, wz.w, h);
        g.fillStyle = Gfx.withAlpha('#ffffff', 0.6); g.font = '900 14px Outfit'; g.textAlign = 'center';
        for (let y = 40; y < h; y += 70) drawText(g, wz.force < 0 ? '{i:up-arrow}' : '{i:down-arrow}', wz.x + wz.w / 2, (y + (wz.force < 0 ? -t * 60 : t * 60) % 70 + h) % h);
        g.textAlign = 'left';
      }
      // Halkalar
      for (const r of rings) {
        g.lineWidth = 5; g.strokeStyle = 'rgba(255, 209, 102, 0.3)'; g.beginPath(); g.arc(r.x, r.y, r.r + 1, 0, Gfx.TAU); g.stroke();
        g.lineWidth = 2.5; g.strokeStyle = '#ffd166'; g.beginPath(); g.arc(r.x, r.y, r.r, 0, Gfx.TAU); g.stroke();
      }
      // Alev sütunları ve lazer kapıları
      for (const rc of rects) {
        if (rc.kind === 'flame') {
          // Degrade sütunun en büyük boyunda bir kez üretilir; çizim translate ile (kare başına tahsis yok)
          const mh = Math.ceil(rc.maxH / 10) * 10, top = h - mh; // 10 px'e yuvarlanır: birkaç degrade yeter
          g.fillStyle = Gfx.grad(g, `flame|${mh}`, (c) => {
            const q = c.createLinearGradient(0, 0, 0, mh);
            q.addColorStop(0, 'rgba(255, 209, 102, 0.9)'); q.addColorStop(0.4, 'rgba(255, 107, 26, 0.9)'); q.addColorStop(1, 'rgba(239, 68, 68, 0.9)');
            return q;
          });
          g.translate(0, top);
          Gfx.rrect(g, rc.x, mh - rc.h, rc.w, rc.h + 10, rc.w / 2); g.fill();
          g.translate(0, -top);
        } else {
          const seg = (y0, y1) => { g.fillStyle = Gfx.withAlpha(pal.c, 0.3); g.fillRect(rc.x - 3, y0, rc.w + 6, y1 - y0); g.fillStyle = '#e0f2fe'; g.fillRect(rc.x + rc.w / 2 - 1.5, y0, 3, y1 - y0); };
          if (rc.kind === 'squeeze') {
            // tavandan sarkan + tabandan yükselen taş sütunlar (baskı)
            g.fillStyle = Gfx.withAlpha(pal.b, 0.85); Gfx.rrect(g, rc.x, -10, rc.w, rc.gapY + 10, 6); g.fill(); Gfx.rrect(g, rc.x, rc.gapY + rc.gapH, rc.w, h, 6); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(rc.x + 4, 0, 3, rc.gapY - 4); g.fillRect(rc.x + 4, rc.gapY + rc.gapH + 4, 3, h);
            g.fillStyle = '#ef4444'; g.fillRect(rc.x, rc.gapY - 4, rc.w, 4); g.fillRect(rc.x, rc.gapY + rc.gapH, rc.w, 4);
            continue;
          }
          seg(0, rc.gapY); seg(rc.gapY + rc.gapH, h);
          Gfx.rrect(g, rc.x - 5, rc.gapY - 8, rc.w + 10, 8, 3); g.fillStyle = '#334155'; g.fill();
          Gfx.rrect(g, rc.x - 5, rc.gapY + rc.gapH, rc.w + 10, 8, 3); g.fill();
        }
      }
      // Daire engeller
      for (const hz of hazards) {
        if (hz.warn > 0) { // tepeden düşecek küre uyarısı
          g.fillStyle = (Math.floor(t * 10) % 2) ? 'rgba(239,68,68,0.95)' : 'rgba(239,68,68,0.4)';
          g.beginPath(); g.moveTo(hz.x - 10, 6); g.lineTo(hz.x + 10, 6); g.lineTo(hz.x, 22); g.closePath(); g.fill();
          continue;
        }
        if (hz.kind === 'meteor') {
          g.strokeStyle = 'rgba(255, 209, 102, 0.45)'; g.lineWidth = hz.r * 0.9; g.lineCap = 'round';
          g.beginPath(); g.moveTo(hz.x, hz.y); g.lineTo(hz.x - hz.vx * 0.12, hz.y - hz.vy * 0.12); g.stroke(); g.lineCap = 'butt';
        }
        const base = hz.kind === 'drone' ? '#64748b' : hz.kind === 'bullet' ? pal.b : hz.kind === 'meteor' ? '#a16207' : '#be185d';
        const top = hz.kind === 'drone' ? '#e2e8f0' : hz.kind === 'meteor' ? '#fbbf24' : pal.b;
        g.beginPath(); g.arc(hz.x, hz.y, hz.r, 0, Gfx.TAU); g.fillStyle = base; g.fill();
        g.beginPath(); g.arc(hz.x - hz.r * 0.18, hz.y - hz.r * 0.18, hz.r * 0.75, 0, Gfx.TAU); g.fillStyle = top; g.fill();
        g.beginPath(); g.arc(hz.x, hz.y, hz.r, 0, Gfx.TAU); g.lineWidth = 1.5; g.strokeStyle = '#ffffffcc'; g.stroke();
        if (hz.kind === 'drone') { g.fillStyle = '#ef4444'; g.beginPath(); g.arc(hz.x - 4, hz.y, 3, 0, Gfx.TAU); g.fill(); g.fillStyle = '#94a3b8'; g.fillRect(hz.x - hz.r - 6, hz.y - hz.r - 3, hz.r * 2 + 12, 3); }
      }
      // Uyarılı ışınlar
      for (const bm of beams) {
        if (bm.phase === 'warn') {
          g.setLineDash([8, 6]); g.lineWidth = 1.5; g.strokeStyle = (Math.floor(t * 12) % 2) ? 'rgba(239,68,68,0.95)' : 'rgba(239,68,68,0.35)';
          g.beginPath(); g.moveTo(0, bm.y); g.lineTo(w, bm.y); g.stroke(); g.setLineDash([]);
        } else {
          g.fillStyle = 'rgba(239,68,68,0.35)'; g.fillRect(0, bm.y - 9, w, 18);
          g.fillStyle = '#fecaca'; g.fillRect(0, bm.y - 2, w, 4);
        }
      }
      // Mermiler
      for (const b of bullets) { Gfx.rrect(g, b.x, b.y - 3, 16, 6, 3); g.fillStyle = pal.a; g.fill(); }
      // Boss
      if (boss) {
        g.fillStyle = Gfx.grad(g, `skyboss|${pal.b}|${pal.bg1}`, (c) => {
          const q = c.createRadialGradient(-12, -14, 4, 0, 0, 44); q.addColorStop(0, '#ffffff'); q.addColorStop(0.25, pal.b); q.addColorStop(1, pal.bg1); return q;
        });
        g.translate(boss.x, boss.y); g.beginPath(); g.arc(0, 0, 42, 0, Gfx.TAU); g.fill(); g.translate(-boss.x, -boss.y);
        g.beginPath(); g.arc(boss.x, boss.y, 42, 0, Gfx.TAU);
        g.lineWidth = 2; g.strokeStyle = '#ffffffcc'; g.stroke();
        if (bossPattern === 3) {
          g.lineWidth = 6; g.strokeStyle = Gfx.withAlpha(pal.c, 0.85);
          g.beginPath(); g.arc(boss.x, boss.y, 54, boss.shieldA, boss.shieldA + Math.PI); g.stroke();
        }
        g.fillStyle = '#ffd166'; g.font = 'bold 26px Outfit'; g.textAlign = 'center'; g.textBaseline = 'middle';
        drawText(g, '{i:alien-monster}', boss.x, boss.y + 2); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        Gfx.bar(g, boss.x - 36, boss.y - 62, 72, 8, boss.hp / boss.maxHp, pal.a, pal.c);
      }
      // Mesafe / Boss ilerleme çubuğu
      if (campaign) {
        const bw = Math.min(260, w - 40), bx = (w - bw) / 2, oy = uiInsets.top; // v1.7.0 tam ekran payı
        const prog = boss ? boss.hp / boss.maxHp : dist / C.targetDist;
        Run.hudTop = oy + 30;
        if (oy) { g.save(); g.translate(0, oy); }
        Gfx.bar(g, bx, 12, bw, 10, prog, boss ? '#ef4444' : '#ffd166', boss ? '#f97316' : pal.b);
        g.font = '900 10px Outfit'; g.textAlign = 'center'; g.fillStyle = '#ffffff';
        drawText(g, boss ? `{i:alien-monster} BOSS: ${boss.hp}/${boss.maxHp}` : `{i:chequered-flag} ${Math.floor(dist)} / ${C.targetDist} m`, w / 2, 36);
        g.textAlign = 'left';
        if (oy) g.restore();
      }
      // Kahraman
      Run.drawPickups(g);
      if (Run.has('shield') && fever <= 0) {
        g.lineWidth = 2.5; g.strokeStyle = `rgba(56,189,248,${0.55 + Math.sin(now * 10) * 0.25})`;
        g.beginPath(); g.arc(pl.x, pl.y, 31, 0, Gfx.TAU); g.stroke();
      }
      if (fever > 0) {
        g.lineWidth = 3; g.strokeStyle = pal.a; g.beginPath(); g.arc(pl.x, pl.y, 30, 0, Gfx.TAU); g.stroke();
        g.lineWidth = 1.5; g.strokeStyle = Gfx.withAlpha(pal.b, 0.8); g.beginPath(); g.arc(pl.x, pl.y, 35, now * 4, now * 4 + Math.PI * 1.2); g.stroke();
      }
      if (!(pl.inv > 0 && Math.floor(t * 14) % 2)) {
        drawSkin(g, skin, 'back', pl.x, pl.y, 24, t, 1, 260, pl.vy);
        if (heroImg && heroImg.complete) g.drawImage(heroImg, pl.x - 24, pl.y - 24, 48, 48);
        else { g.fillStyle = '#ffd166'; g.beginPath(); g.arc(pl.x, pl.y, 20, 0, Gfx.TAU); g.fill(); }
        drawSkin(g, skin, 'front', pl.x, pl.y, 24, t, 1, 260, pl.vy);
      }
    }
  };
}
