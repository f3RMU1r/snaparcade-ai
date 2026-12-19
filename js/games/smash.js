/* SnapArcade AI — games/smash.js
 * Oyun: Fizik Yıkım — Sapan (12 şablon, malzemeler, zincir TNT, 3'lü Bölünme).
 */
import { clampLevel, getBlueprint, levelRng, rngShuffle } from '../config/worlds.js';
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, ParticlePool, bindCanvasTouch, setHudText } from '../core/engine.js';
import { Juice } from '../core/juice.js';
import { Run } from '../core/run.js';
import { getActiveHero, progressQuest, state } from '../core/state.js';
import { getCardImage } from '../core/storage.js';
import { finishGame } from '../ui/ui.js';
import { castShadow, createDepth, styleForWorld } from '../core/depth.js';
import { drawSkin, skinFor } from '../core/skinfx.js';
import { smashParams, smashShots } from '../config/difficulty.js';
import { drawText } from '../ui/icons.js';

/* =========================================================================
   13. GAME MODE 4: FİZİK YIKIM — SAPAN ARENASI (SLINGSHOT + TNT + 3x SPLIT)
   ========================================================================= */
export function createSmashGame(W, H, opts = {}) {
  const hero = getActiveHero();
  const heroImg = getCardImage(hero);
  // v1.6.0 görsel: parallax derinlik + kuşanılmış top modeli (meteor / plazma / altın)
  const skin = skinFor('smash');
  const sc = Math.max(0.5, Math.min(1, W / 700));
  const anchor = { x: Math.max(W * 0.17, 92), y: H - 115 };
  const floorY = H - 32;
  const ballR = Math.round(20 * Math.max(0.75, sc));
  const L = clampLevel(opts.level || 1);
  const bp = getBlueprint('smash', L);
  const world = bp.world, pal = world.pal;
  const rng = levelRng('smash', L);
  const has = (m) => bp.materials.includes(m);
  const bossLevel = bp.boss;
  const D = smashParams(L);   // v1.9.0: zırhlı/kayan hedef, takviyeli + çift katmanlı blok, sıkı atış
  let score = 0, shotsLeft = 4, t = 0, baseShots = 4, SIM = false, pendingSplit = 0;
  let dragging = false, dragPt = { x: anchor.x, y: anchor.y };
  let balls = [], blocks = [], targets = [], bumpers = [], shards = [], pendingTNT = [];
  let shield = null;
  let bgLayer = null, depth = null;

  /* ---- Kale üreteci (12 şablon) ----
     Her yapı DW x DH birimlik kutuda tanımlanır (y = zeminden yükseklik). Kutu sapanın sağındaki alana
     k = min(1.15, alanGenişliği / DW, alanYüksekliği / DH) ile yerleşir; her parça ayrıca alana sıkıştırılır.
     Böylece 320px'lik en dar tuvalde bile bloklar, kalkan ve hedefler ekran içinde kalır. */
  const DW = 260, DH = 190, TOP = 64;
  const xMin = anchor.x + 60, xMax = W - 12;
  const k = Math.min(1.15, (xMax - xMin) / DW, (floorY - TOP) / DH);
  const bx0 = xMax - DW * k;
  // Atış gücü: telefonda 8.4 (değişmez); geniş ekranda kale uzaklaştığı için menzil mesafeye göre ölçeklenir
  // (eski sürümde 1280 px genişlikte kalenin uzak yarısı fiziksel menzil dışında kalıyordu).
  const LAUNCH = 8.4 * Math.max(1, Math.sqrt((xMax - anchor.x) / 560));
  const yTop = floorY - DH * k;
  const MAT_HP = { glass: 1, wood: 2, stone: 4, ice: 2, steel: 99, tnt: 1, rein: 3 };
  const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const iceWorld = world.id === 3;

  function pickMat(role) {
    const r = rng();
    if (role === 'crate') return 'wood';
    const steelP = has('steel') && role !== 'roof' ? Math.min(0.22, 0.08 + (L - 11) * 0.004) : 0;
    const stoneP = has('stone') ? Math.min(0.32, 0.12 + L * 0.004) : 0;
    const iceP = has('ice') ? (iceWorld ? 0.45 : 0.14) : 0;
    if (r < steelP) return 'steel';
    if (r < steelP + stoneP) return 'stone';
    if (r < steelP + stoneP + iceP) return 'ice';
    if (D.reinP && rng() < D.reinP) return 'rein';            // takviyeli kalas (3 HP, çelik bantlı)
    return rng() < (role === 'beam' ? 0.45 : 0.25) ? 'glass' : 'wood';
  }

  function buildLevel() {
    const U = [], perches = [], bumpU = [];
    const add = (x, y, w, h, role, type) => U.push({ x, y, w, h, role, type: type || pickMat(role) });
    const perch = (x, y) => perches.push({ x, y });
    const tpl = bp.template;
    let tntOverride = null;
    if (tpl === 'tower') {
      const F = Math.min(4, 2 + Math.floor(L / 15));
      for (let f = 0; f < F; f++) {
        const y = f * 40, m = pickMat('wall');
        add(80, y, 14, 30, 'wall', m); add(166, y, 14, 30, 'wall', m);
        add(72, y + 30, 116, 10, 'beam');
        perch(102, y + 40); perch(158, y + 40);
      }
      perch(123, 0); perch(40, 0); perch(236, 0);
    } else if (tpl === 'pyramid') {
      const R = Math.min(5, 3 + Math.floor(L / 16));
      for (let row = 0; row < R; row++) {
        const n = R + 1 - row, bw = 24, gap = 2, total = n * bw + (n - 1) * gap;
        const sx = 30 + (230 - total) / 2, y = row * 22;
        for (let i = 0; i < n; i++) add(sx + i * (bw + gap), y, bw, 22, row === 0 ? 'wall' : 'beam');
        perch(sx + 10, y + 22); perch(sx + total - 10, y + 22);
      }
      perch(145, R * 22); perch(30, 0); perch(244, 0);
    } else if (tpl === 'twin') {
      const levels = L >= 10 ? 2 : 1;
      [[24, 106], [168, 250]].forEach(([l, r]) => {
        for (let f = 0; f < levels; f++) {
          const y = f * 50, m = pickMat('wall');
          add(l + 6, y, 14, 40, 'wall', m); add(r - 20, y, 14, 40, 'wall', m);
          add(l, y + 40, r - l, 10, 'beam');
          perch(l + (r - l) * 0.3, y + 50); perch(l + (r - l) * 0.72, y + 50);
        }
        perch((l + r) / 2, 0);
      });
      perch(137, 0);
    } else if (tpl === 'bridge') {
      const hgt = 60 + Math.min(40, L);
      add(36, 0, 16, hgt, 'wall'); add(220, 0, 16, hgt, 'wall');
      if (L >= 18) add(128, 0, 16, hgt, 'wall');
      add(24, hgt, 224, 10, 'beam');
      [60, 100, 140, 180, 220].forEach((x) => perch(x, hgt + 10));
      perch(88, 0); perch(178, 0);
    } else if (tpl === 'bunker') {
      add(44, 0, 14, 46, 'wall'); add(210, 0, 14, 46, 'wall');
      add(36, 46, 196, 12, 'roof');
      [90, 134, 178].forEach((x) => perch(x, 0));
      [74, 134, 194].forEach((x) => perch(x, 58));
      perch(24, 0); perch(246, 0);
    } else if (tpl === 'stairs') {
      for (let i = 0; i < 5; i++) {
        const x = 34 + i * 44, hgt = (i + 1) * 26;
        for (let j = 0; j <= i; j++) add(x, j * 26, 40, 26, j === i ? 'beam' : 'wall');
        perch(x + 20, hgt);
      }
      perch(16, 0); perch(150, 0); perch(244, 0);
    } else if (tpl === 'roofhouse') {
      add(56, 0, 14, 60, 'wall'); add(196, 0, 14, 60, 'wall');
      add(46, 60, 174, 10, 'roof'); add(70, 70, 126, 10, 'roof'); add(96, 80, 74, 10, 'roof');
      [92, 133, 174].forEach((x) => perch(x, 0));
      perch(133, 90); perch(58, 70); perch(208, 70); perch(24, 0); perch(244, 0);
    } else if (tpl === 'tntdepot') {
      tntOverride = 3 + (L >= 20 ? 1 : 0);
      for (let i = 0; i < 6; i++) add(30 + i * 38, 0, 30, 30, 'crate');
      add(40, 30, 180, 10, 'beam');
      for (let i = 0; i < 5; i++) perch(64 + i * 38, 40);
      perch(16, 0); perch(244, 0); perch(140, 40);
    } else if (tpl === 'pillars') {
      [[40, 110], [92, 150], [144, 130], [196, 160]].forEach(([x, hgt]) => {
        add(x, 0, 14, hgt, 'wall'); add(x - 10, hgt, 34, 8, 'beam');
        perch(x + 7, hgt + 8);
      });
      perch(66, 0); perch(118, 0); perch(170, 0); perch(236, 0);
    } else if (tpl === 'maze') {
      [[40, 70], [90, 110], [140, 60], [190, 120], [236, 80]].forEach(([x, hgt]) => add(x, 0, 12, hgt, 'wall'));
      add(40, 70, 62, 10, 'beam'); add(140, 60, 62, 10, 'beam'); add(90, 110, 62, 10, 'beam');
      perch(66, 0); perch(116, 0); perch(166, 0); perch(214, 0);
      perch(70, 80); perch(170, 70); perch(120, 120); perch(214, 130);
    } else if (tpl === 'floating') {
      [[30, 60, 70], [120, 90, 64], [196, 50, 60], [70, 130, 60], [170, 150, 64]].forEach(([x, y, w]) => {
        add(x, y, w, 10, 'beam'); perch(x + w / 2, y + 10);
      });
      perch(60, 0); perch(150, 0); perch(240, 0);
    } else { // bosscastle: Dev Boss Şatosu
      add(30, 0, 16, 110, 'wall'); add(214, 0, 16, 110, 'wall');
      add(22, 110, 40, 10, 'beam'); add(198, 110, 40, 10, 'beam');
      add(96, 0, 14, 64, 'wall'); add(150, 0, 14, 64, 'wall'); add(88, 64, 84, 10, 'roof');
      perch(42, 120); perch(218, 120); perch(130, 74); perch(70, 0); perch(190, 0); perch(130, 0); perch(244, 0);
    }

    // Sekme tamponları (Sv. 16+): kalenin önüne/arasına, birim kutu içinde
    if (has('bumper')) {
      const nB = L >= 36 ? 2 : 1;
      for (let i = 0; i < nB; i++) bumpU.push({ x: 30 + rng() * 40 + i * 110, y: 120 + rng() * 50, r: 12 });
    }

    // Hedefler: çakışmasız yerleşim, Boss seviyesinde merkezde 2 HP'lik taçlı hedef
    const pxR = (boss) => Math.max(boss ? 16 : 10, (boss ? 20 : 12) * k);
    const pxPos = (pp, boss) => ({ x: bx0 + pp.x * k, y: floorY - pp.y * k - pxR(boss) });
    const tlist = [];
    const placeTarget = (pp, boss) => {
      const r = pxR(boss), c = pxPos(pp, boss);
      if (tlist.some((t) => { const o = pxPos(t.pp, t.boss); return Math.hypot(o.x - c.x, o.y - c.y) < r + pxR(t.boss) + 2; })) return false;
      tlist.push({ pp, boss });
      return true;
    };
    const shuffled = rngShuffle(rng, perches);
    const nT = Math.min(6, D.targetsBase + (rng() < 0.4 ? 1 : 0));
    if (bossLevel) {
      const center = perches.slice().sort((a, b) => Math.abs(a.x - 130) - Math.abs(b.x - 130) || b.y - a.y)[0];
      placeTarget(center, true);
      shuffled.splice(shuffled.indexOf(center), 1);
    }
    const rest = [];
    for (const pp of shuffled) { if (tlist.length < nT && placeTarget(pp, false)) continue; rest.push(pp); }
    // TNT (Sv. 2+ ya da TNT Deposu şablonu)
    const tntCount = tntOverride ?? (L >= 2 ? Math.min(2, 1 + Math.floor(L / 20)) : 0);
    rest.slice(0, tntCount).forEach((pp) => add(pp.x - 10, pp.y, 20, 20, 'crate', 'tnt'));

    // Birim -> piksel, alana sıkıştırma
    blocks = U.map((u) => {
      const w = u.w * k, h = u.h * k;
      return {
        x: clampN(bx0 + u.x * k, bx0, xMax - w), y: clampN(floorY - (u.y + u.h) * k, yTop, floorY - h),
        w, h, hp: MAT_HP[u.type], maxHp: MAT_HP[u.type], type: u.type, role: u.role
      };
    });
    targets = tlist.map(({ pp, boss }) => {
      const r = pxR(boss), c = pxPos(pp, boss);
      return { x: clampN(c.x, bx0 + r, xMax - r), y: clampN(c.y, yTop + r, floorY - r), r, boss, hp: boss ? 2 : 1, maxHp: boss ? 2 : 1, alive: true, cd: 0, armored: false, amp: 0, ph: 0, bx: 0 };
    });
    // Geçilebilirlik garantisi: hiçbir hedefin üstünde çelik olmasın (üstten aşırtma her zaman mümkün)
    for (const b of blocks) {
      if (b.type !== 'steel') continue;
      if (targets.some((tg) => b.x < tg.x + tg.r && b.x + b.w > tg.x - tg.r && b.y + b.h <= tg.y)) { b.type = 'stone'; b.hp = b.maxHp = MAT_HP.stone; }
    }
    // Açılmış her malzeme her bölümde en az bir kez bulunur
    const aboveTarget = (b) => targets.some((tg) => b.x < tg.x + tg.r && b.x + b.w > tg.x - tg.r && b.y + b.h <= tg.y);
    const setMat = (b, m) => { b.type = m; b.hp = b.maxHp = MAT_HP[m]; };
    const ensure = (m, pred) => {
      if (!has(m) || blocks.some((b) => b.type === m)) return;
      const c = rngShuffle(rng, blocks.filter((b) => b.type !== 'tnt' && pred(b)));
      if (c.length) setMat(c[0], m);
    };
    ensure('steel', (b) => !aboveTarget(b) && b.role !== 'roof' && b.role !== 'crate');
    ensure('stone', (b) => b.type !== 'steel');
    ensure('ice', (b) => b.type !== 'steel' && b.type !== 'stone');
    if (has('ice') && !blocks.some((b) => b.type === 'ice')) {
      const st = blocks.filter((b) => b.type === 'stone');
      if (st.length) setMat(st[Math.floor(rng() * st.length)], 'ice');
    }
    if (has('stone') && !blocks.some((b) => b.type === 'stone')) ensure('stone', () => true);
    // Çelik yedeği: tüm bloklar hedeflerin üstündeyse zemine, hedeflerle çakışmayan kısa bir çelik kiriş
    if (has('steel') && !blocks.some((b) => b.type === 'steel')) {
      for (const ux of [22, 60, 100, 140, 180, 220]) {
        const w = 16 * k, h = Math.max(8, 22 * k), x = clampN(bx0 + ux * k, bx0, xMax - w), y = floorY - h;
        const hitsT = targets.some((tg) => tg.x + tg.r > x && tg.x - tg.r < x + w && tg.y + tg.r > y);
        const hitsB = blocks.some((b) => b.x < x + w && b.x + b.w > x && b.y < floorY && b.y + b.h > y);
        if (!hitsT && !hitsB) { blocks.push({ x, y, w, h, hp: MAT_HP.steel, maxHp: MAT_HP.steel, type: 'steel', role: 'wall' }); break; }
      }
    }
    bumpers = bumpU.map((u) => {
      const r = Math.max(9, u.r * k);
      return { x: clampN(bx0 + u.x * k, bx0 + r, xMax - r), y: clampN(floorY - u.y * k, yTop + r, floorY - r), r, pulse: 0 };
    });
    // Hareketli kalkan (Sv. 25+): kalenin önünde (kutunun sol kenarında) yukarı-aşağı gezer
    if (has('shield')) {
      const sw = Math.max(6, 10 * k), sh = Math.max(40, 62 * k);
      shield = { x: bx0, w: sw, h: sh, y: floorY - sh, minY: yTop, maxY: floorY - sh, vy: -D.shieldSpeed * world.phys.tempo };
    }
    // Zırhlı hedefler (Sv.6+): 2 vuruş ister • Kayan hedefler (Sv.12+): perçin çevresinde yatay salınır (en az 2 hedef sabit kalır).
    // Adillik: yalnızca "açık" hedefler seçilir — yanında (60 px içinde) çelik duvar / kalkan olan cep hedefleri değil.
    {
      const pocket = (tg) => blocks.some((b) => b.type === 'steel' && b.y < tg.y + tg.r && b.y + b.h > tg.y - tg.r &&
        ((b.x + b.w <= tg.x - tg.r + 2 && b.x + b.w > tg.x - tg.r - 60 * k) || (b.x >= tg.x + tg.r - 2 && b.x < tg.x + tg.r + 60 * k)))
        || (shield && tg.x - tg.r - (shield.x + shield.w) < 60 * k);
      const plain = rngShuffle(rng, targets.filter((tg) => !tg.boss && !pocket(tg)));
      plain.slice(0, Math.min(D.armored, plain.length)).forEach((tg) => { tg.armored = true; tg.hp = tg.maxHp = 2; });
      const nMov = Math.min(D.movers, Math.max(0, plain.length - 2));
      plain.slice(plain.length - nMov).forEach((tg) => {
        tg.amp = Math.min(18 * k, Math.max(0, Math.min(tg.x - tg.r - bx0, xMax - tg.r - tg.x))); tg.bx = tg.x; tg.ph = rng() * 6;
      });
    }
    // Çift katmanlı duvarlar (Sv.8+): dış kat kırılınca içteki ikinci malzeme ortaya çıkar
    if (D.layered) {
      const p = Math.min(0.6, 0.2 + (L - 8) * 0.015);
      for (const b of blocks) if (b.role === 'wall' && b.type !== 'steel' && b.type !== 'tnt' && rng() < p) b.layer2 = b.type === 'stone' ? 'wood' : 'stone';
    }
    const hasSteel = blocks.some((b) => b.type === 'steel');
    const hpSum = targets.reduce((a, tg) => a + tg.hp, 0);
    shotsLeft = smashShots(hpSum, hasSteel || !!shield || targets.some((tg) => tg.amp > 0), L);
    baseShots = shotsLeft;
  }
  buildLevel();
  // Faz 3: kahraman kartı kalkanı Sapan'da ek atış hakkıdır (yıldız hesabına sayılmaz)
  let bonusShots = Run.takeShields();
  shotsLeft += bonusShots;
  // Güç baloncukları: sapan ile kale arasındaki havada; topla vurulunca alınır
  const SM_POWERS = ['x2', 'heavy', 'shield'];
  let powerIdx = 0, shotsFired = 0;
  function spawnBubble() {
    if (Run.activePickups() >= 2) return;
    const x = anchor.x + 90 + Math.random() * Math.max(40, (bx0 - anchor.x) - 110);
    const y = yTop + 30 + Math.random() * Math.max(30, (floorY - yTop) * 0.45);
    Run.spawnPickup(x, y, SM_POWERS[powerIdx++ % SM_POWERS.length], 40);
  }
  spawnBubble();
  Run.onFever = () => { spawnBubble(); spawnBubble(); };
  const onBubble = (kind, x, y) => {
    if (kind !== 'shield') return false;
    shotsLeft++; bonusShots++;
    AudioManager.sfx('powerup');
    Juice.burst(x, y, '#38bdf8', 12, 200);
    Juice.text(x, y - 20, '{i:shield} +1 ATIŞ', { color: '#7dd3fc', size: 14, force: true });
    return true;
  };

  function explodeTNT(tx, ty) {
    AudioManager.sfx('tnt');
    Juice.shake(4.5, 0.2); Juice.hitstop(32);
    if (!SIM) progressQuest('q_smash', 1);
    ParticlePool.burst(tx, ty, '#ffd166', 28, 320, 220);
    ParticlePool.burst(tx, ty, pal.b, 20, 260, 180);
    const R = 125 * Math.max(0.6, k);
    for (const b of blocks) {
      if (b.hp <= 0 || b.type === 'steel') continue;
      if (Math.hypot(b.x + b.w / 2 - tx, b.y + b.h / 2 - ty) < R) {
        if (b.type === 'tnt') { b.hp = 0; pendingTNT.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, t: 0.14 }); } // zincirleme
        else { breakBlock(b); }
      }
    }
    for (const tg of targets) if (tg.alive && Math.hypot(tg.x - tx, tg.y - ty) < R * 1.08) hitTarget(tg, 1);
  }
  // Çift katman: dış kat bitti, iç malzeme ortaya çıkar (blok yerinde kalır)
  function peel(b) {
    if (!b.layer2 || b.hp > 0) return false;
    b.type = b.layer2; b.hp = b.maxHp = MAT_HP[b.layer2]; b.layer2 = null;
    ParticlePool.burst(b.x + b.w / 2, b.y + b.h / 2, '#e7e5e4', 8, 140, 200);
    return true;
  }
  function breakBlock(b) {
    if (b.hp <= 0) return;
    b.hp = 0;
    Run.hit(b.x + b.w / 2, b.y);
    score += Run.award(60, b.x + b.w / 2, b.y);
    const bc = b.type === 'wood' ? '#f59e0b' : b.type === 'glass' ? '#7dd3fc' : b.type === 'ice' ? '#e0f2fe' : b.type === 'tnt' ? '#f87171' : '#d6d3d1';
    Juice.ring(b.x + b.w / 2, b.y + b.h / 2, bc, Math.max(b.w, b.h) * 0.9 + 10, 0.28, 2.5);
    Juice.shake(b.type === 'stone' ? 2 : 1.2, 0.08); // hafif sarsıntı
    if (b.type === 'ice') spawnShard(b);
  }
  // Buz: kırılınca kayan buz parçası alttaki/yandaki hedeflere ek hasar verir
  function spawnShard(b) {
    shards.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, vx: 150, vy: -40, r: Math.max(5, Math.min(b.w, b.h) * 0.45), life: 2.2 });
    ParticlePool.burst(b.x + b.w / 2, b.y + b.h / 2, '#e0f2fe', 12, 180, 220);
  }
  function hitTarget(tg, dmg) {
    if (!tg.alive || tg.cd > 0) return;
    tg.hp -= dmg;
    tg.cd = 0.3;
    if (tg.hp <= 0) {
      tg.alive = false;
      Run.hit(tg.x, tg.y);
      score += Run.award(tg.boss ? 500 : 180, tg.x, tg.y - tg.r - 6, { color: '#fb7185' });
      Juice.hitstop(tg.boss ? 45 : 36); Juice.shake(tg.boss ? 5 : 3, 0.16);
      Juice.burst(tg.x, tg.y, tg.boss ? '#ffd166' : pal.b, 12, 220);
      AudioManager.sfx(tg.boss ? 'tnt' : 'coin');
      ParticlePool.burst(tg.x, tg.y, tg.boss ? '#ffd166' : pal.b, tg.boss ? 26 : 16, 220, 180);
    } else {
      AudioManager.sfx('hit');
      ParticlePool.burst(tg.x, tg.y, '#ffd166', 12, 180, 120);
    }
  }
  // Katı yüzeyden sekme (çelik, kalkan): en kısa eksende dışarı it ve hızı yansıt
  function bounceRect(b, rx, ry, rw, rh, damp) {
    const cx = Math.max(rx, Math.min(b.x, rx + rw)), cy = Math.max(ry, Math.min(b.y, ry + rh));
    const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
    if (d >= b.r) return false;
    if (d > 0.001) {
      const nx = dx / d, ny = dy / d;
      b.x = cx + nx * b.r; b.y = cy + ny * b.r;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
    } else { b.vx = -b.vx; b.x = b.vx < 0 ? rx - b.r : rx + rw + b.r; }
    b.vx *= damp; b.vy *= damp;
    return true;
  }
  function triggerSpecial() {
    const main = balls.find((b) => !b.splitDone);
    if (!main) return;
    main.splitDone = true;
    AudioManager.sfx('doubleJump');
    ParticlePool.burst(main.x, main.y, pal.a, 14, 200, 0);
    // Kopyalar ana topun kalan süresini devralır (en fazla 2 sn): sahne hızlı boşalır
    const life = Math.min(main.life, 2.0);
    balls.push({ x: main.x, y: main.y, vx: main.vx * 1.05, vy: main.vy - 130, r: ballR - 2, splitDone: true, child: true, life, idle: 0, hits: new Map() });
    balls.push({ x: main.x, y: main.y, vx: main.vx * 0.95, vy: main.vy + 110, r: ballR - 2, splitDone: true, child: true, life, idle: 0, hits: new Map() });
  }
  // Kalan topları efektle sil: sonraki karakter hemen sapana yerleşir
  function clearBalls() {
    for (const b of balls) ParticlePool.burst(b.x, b.y, pal.a, 8, 150, 0);
    balls.length = 0;
  }

  // Doğrudan tuval: sapanın yakınından (veya ekranın sol kısmından) çekip bırak; top havadayken dokun = 3'lü Bölünme
  const cv = document.getElementById('gameCanvas');
  let dragId = null, dragRel = null;
  bindCanvasTouch({
    down(p) {
      if (state.lastMode !== 'smash') return;
      const near = Math.hypot(p.x - anchor.x, p.y - anchor.y) < 75;
      if (balls.length > 0) {
        // Sapan alanına dokunuş veya bölünme zaten kullanıldıysa: toplar temizlenir, yeni atışa geçilir
        if (!near && balls.some((b) => !b.splitDone)) { triggerSpecial(); return; }
        clearBalls();
        if (!near) return;
      }
      if (dragId !== null || shotsLeft <= 0) return;
      if (near || p.x < W * 0.42) {
        dragId = p.id; dragging = true; p.role = 'sling';
        dragRel = near ? null : { x: p.x, y: p.y }; // uzaktan başlarsa parmak hareketi göreli uygulanır
        dragPt = near ? { x: p.x, y: p.y } : { x: anchor.x, y: anchor.y };
        AudioManager.sfx('stretch');
      }
    },
    move(p) {
      if (p.id !== dragId || !dragging) return;
      const tx = dragRel ? anchor.x + (p.x - dragRel.x) : p.x, ty = dragRel ? anchor.y + (p.y - dragRel.y) : p.y;
      const dx = tx - anchor.x, dy = ty - anchor.y, d = Math.hypot(dx, dy), maxD = 88;
      dragPt = d > maxD ? { x: anchor.x + (dx / d) * maxD, y: anchor.y + (dy / d) * maxD } : { x: tx, y: ty };
    },
    up(p, e) {
      if (p.id !== dragId) return;
      dragId = null;
      if (!dragging) return;
      dragging = false;
      if (e && e.type === 'pointercancel') { dragPt = { x: anchor.x, y: anchor.y }; return; }
      const vx = (anchor.x - dragPt.x) * LAUNCH, vy = (anchor.y - dragPt.y) * LAUNCH;
      if (Math.hypot(vx, vy) > 90) {
        shotsLeft--; shotsFired++;
        Run.resetCombo(); // kombo atış başına (zincir) sayılır
        if (shotsFired % 2 === 0) spawnBubble();
        balls.push({ x: dragPt.x, y: dragPt.y, vx, vy, r: ballR, splitDone: false, life: 3.0, idle: 0, hits: new Map() });
        AudioManager.sfx('launch');
      }
      dragPt = { x: anchor.x, y: anchor.y };
    }
  });

  const SLOW = { glass: 0.9, wood: 0.72, stone: 0.55, ice: 0.78, tnt: 0.8, rein: 0.6 };
  /** Tek fizik adımı (oyun + test çözücüsü ortak): kalkan, TNT zinciri, toplar, buz parçaları, hedef hareketi. */
  function physics(dt) {
    if (shield) {
      shield.y += shield.vy * dt * Math.min(1.3, Run.tempo); // tempo eğrisi: kalkan zamanla hızlanır
      if (shield.y < shield.minY) { shield.y = shield.minY; shield.vy = Math.abs(shield.vy); }
      if (shield.y > shield.maxY) { shield.y = shield.maxY; shield.vy = -Math.abs(shield.vy); }
    }
    for (const bm of bumpers) bm.pulse = Math.max(0, bm.pulse - dt * 3);
    for (let i = pendingTNT.length - 1; i >= 0; i--) { const p = pendingTNT[i]; p.t -= dt; if (p.t <= 0) { pendingTNT.splice(i, 1); explodeTNT(p.x, p.y); } }

    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      b.life -= dt;
      b.vy += 680 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y + b.r > floorY) { b.y = floorY - b.r; b.vy *= -0.45; b.vx *= 0.82; }
      for (const [blk, tm] of b.hits) { if (tm - dt <= 0) b.hits.delete(blk); else b.hits.set(blk, tm - dt); }
      Run.collectPickups(b.x, b.y, b.r, 0, onBubble);
      const heavy = Run.has('heavy');
      // Katı engeller: çelik ve kalkan sektirir
      for (const blk of blocks) {
        if (blk.hp <= 0 || blk.type !== 'steel') continue;
        if (bounceRect(b, blk.x, blk.y, blk.w, blk.h, 0.55)) AudioManager.sfx('parry');
      }
      if (shield && bounceRect(b, shield.x, shield.y, shield.w, shield.h, 0.6)) AudioManager.sfx('parry');
      // Sekme tamponu: yansıtır ve hızlandırır
      for (const bm of bumpers) {
        const dx = b.x - bm.x, dy = b.y - bm.y, d = Math.hypot(dx, dy);
        if (d < b.r + bm.r && d > 0.001) {
          const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
          b.x = bm.x + nx * (b.r + bm.r); b.y = bm.y + ny * (b.r + bm.r);
          if (vn < 0) { b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny; }
          const sp = Math.hypot(b.vx, b.vy), want = Math.max(650, sp * 1.25);
          b.vx *= want / sp; b.vy *= want / sp;
          bm.pulse = 1;
          AudioManager.sfx('jump');
        }
      }
      // Kırılabilir bloklar: her temas bir hasar (aynı bloğa 0.25 sn'de bir)
      for (const blk of blocks) {
        if (blk.hp <= 0 || blk.type === 'steel' || b.hits.has(blk)) continue;
        if (b.x + b.r > blk.x && b.x - b.r < blk.x + blk.w && b.y + b.r > blk.y && b.y - b.r < blk.y + blk.h) {
          b.hits.set(blk, 0.25);
          if (blk.type === 'tnt') { blk.hp = 0; explodeTNT(blk.x + blk.w / 2, blk.y + blk.h / 2); continue; }
          // Cam 3'lü bölünme toplarına karşı zayıf: anında kırılır ve topu yavaşlatmaz
          // Ağır Top güçlendirmesi: 2 hasar ve yavaşlamadan delip geçer
          const dmg = (b.child && blk.type === 'glass') ? blk.hp : heavy ? 2 : 1;
          blk.hp -= dmg;
          if (!heavy && !(b.child && blk.type === 'glass')) { b.vx *= SLOW[blk.type] || 0.7; b.vy *= SLOW[blk.type] || 0.7; }
          if (blk.hp <= 0 && peel(blk)) { score += Run.award(45, null, null); continue; }
          if (blk.hp <= 0) { Run.hit(blk.x + blk.w / 2, blk.y); score += Run.award(45, blk.x + blk.w / 2, blk.y); }
          else score += Run.award(45, null, null);
          AudioManager.sfx('hit');
          const colr = { glass: pal.a, wood: '#f59e0b', stone: '#a8a29e', ice: '#e0f2fe' }[blk.type] || '#f59e0b';
          ParticlePool.burst(blk.x + blk.w / 2, blk.y + blk.h / 2, colr, 10, 160, 220);
          if (blk.hp <= 0 && blk.type === 'ice') spawnShard(blk);
        }
      }
      for (const tg of targets) if (tg.alive && Math.hypot(b.x - tg.x, b.y - tg.y) < b.r + tg.r) hitTarget(tg, heavy ? 2 : 1);
      // Hızlı durma algılama: 0.35 sn yavaş kalan (veya yerde sürünen) top efektle silinir
      const onFloor = b.y + b.r >= floorY - 1;
      if (Math.hypot(b.vx, b.vy) < 45 || (onFloor && Math.abs(b.vx) < 60 && Math.abs(b.vy) < 120)) b.idle = (b.idle || 0) + dt;
      else b.idle = 0;
      if (b.idle >= 0.35) { ParticlePool.burst(b.x, b.y, pal.a, 10, 160, 0); balls.splice(i, 1); continue; }
      if (b.life <= 0 || b.x > W + 60 || b.x < -60) balls.splice(i, 1);
    }
    // Buz parçaları: düşer, zeminde kayar, değdiği hedefe ve bloğa hasar verir
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.life -= dt; s.vy += 680 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.y + s.r > floorY) { s.y = floorY - s.r; s.vy = 0; s.vx *= 0.985; }
      for (const tg of targets) if (tg.alive && Math.hypot(s.x - tg.x, s.y - tg.y) < s.r + tg.r) hitTarget(tg, 1);
      for (const blk of blocks) {
        if (blk.hp <= 0 || blk.type === 'steel' || blk.type === 'ice') continue;
        if (s.x + s.r > blk.x && s.x - s.r < blk.x + blk.w && s.y + s.r > blk.y && s.y - s.r < blk.y + blk.h) {
          if (blk.type === 'tnt') { blk.hp = 0; explodeTNT(blk.x + blk.w / 2, blk.y + blk.h / 2); } else { blk.hp--; peel(blk); }
          s.life = Math.min(s.life, 0.3);
        }
      }
      if (s.life <= 0 || s.x > W + 20) shards.splice(i, 1);
    }

    for (const tg of targets) {
      if (tg.cd > 0) tg.cd -= dt;
      if (tg.amp && tg.alive) tg.x = tg.bx + Math.sin(t * 1.6 + tg.ph) * tg.amp;   // kayan hedef
    }
  }

  /* ---- Test çözücüsü: "temiz nişan" ile her bölümün mevcut atış hakkıyla çözülebildiğini kanıtlar ----
     Açgözlü arama: her atışta açı x güç x (bölünme yok / 0.22 sn / 0.40 sn) adaylarını aynı fizik adımıyla
     sessizce simüle eder (ses, parçacık, güçlendirme, skor kapalı), en çok hedef canı götüreni seçer. */
  function snapshot() {
    return { t, score, shotsLeft,
      blocks: blocks.map((b) => ({ b, type: b.type, hp: b.hp, maxHp: b.maxHp, layer2: b.layer2 || null })),
      targets: targets.map((tg) => ({ tg, alive: tg.alive, hp: tg.hp, cd: tg.cd, x: tg.x })),
      shield: shield ? { y: shield.y, vy: shield.vy } : null, shards: shards.map((q) => ({ ...q })), pendingTNT: pendingTNT.map((q) => ({ ...q })) };
  }
  function restore(S) {
    t = S.t; score = S.score; shotsLeft = S.shotsLeft;
    for (const o of S.blocks) { o.b.type = o.type; o.b.hp = o.hp; o.b.maxHp = o.maxHp; o.b.layer2 = o.layer2; }
    for (const o of S.targets) { o.tg.alive = o.alive; o.tg.hp = o.hp; o.tg.cd = o.cd; o.tg.x = o.x; }
    if (shield && S.shield) { shield.y = S.shield.y; shield.vy = S.shield.vy; }
    shards.length = 0; shards.push(...S.shards.map((q) => ({ ...q })));
    pendingTNT.length = 0; pendingTNT.push(...S.pendingTNT.map((q) => ({ ...q })));
    balls.length = 0;
  }
  function quietly(fn) {
    const saved = [];
    const stub = (obj, key, v) => { saved.push([obj, key, obj[key]]); obj[key] = v; };
    const nop = () => {};
    stub(AudioManager, 'sfx', nop); stub(Run, 'hit', nop); stub(Run, 'award', () => 0); stub(Run, 'collectPickups', nop); stub(Run, 'has', () => false);
    for (const k of ['shake', 'hitstop', 'burst', 'ring', 'text']) if (typeof Juice[k] === 'function') stub(Juice, k, nop);
    for (const k of ['burst', 'spawn']) if (typeof ParticlePool[k] === 'function') stub(ParticlePool, k, nop);
    SIM = true;
    try { return fn(); } finally { SIM = false; for (let i = saved.length - 1; i >= 0; i--) { const [o, k, v] = saved[i]; o[k] = v; } }
  }
  const targetHpLeft = () => targets.reduce((a, tg) => a + (tg.alive ? Math.max(0, tg.hp) : 0), 0);
  function simShot(dragX, dragY, splitAt) {
    const vx = (anchor.x - dragX) * LAUNCH, vy = (anchor.y - dragY) * LAUNCH;
    balls.push({ x: dragX, y: dragY, vx, vy, r: ballR, splitDone: false, life: 3.0, idle: 0, hits: new Map() });
    const dt = 1 / 60;
    let splitN = splitAt ? Math.round(splitAt * 60) : 0;   // gerçek oyunla aynı kare sayacı (__fire / update)
    for (let i = 0; i < 60 * 6; i++) {
      t += dt;
      if (splitN && --splitN === 0 && balls.some((b) => !b.splitDone)) triggerSpecial();
      physics(dt);
      if (!balls.length && !shards.length && !pendingTNT.length) break;
      if (targetHpLeft() === 0) break;
    }
    balls.length = 0;
    // kalan buz/TNT etkisini tamamla
    for (let i = 0; i < 120 && (shards.length || pendingTNT.length); i++) { t += dt; physics(dt); }
  }
  function solve(opts = {}) {
    const S0 = snapshot();
    const out = quietly(() => {
      const angles = [], pows = opts.pows || [46, 58, 68, 78, 88], splits = opts.splits || [0, 0.22, 0.4];
      for (let a = -72; a <= 24; a += opts.step || 4) angles.push((a * Math.PI) / 180);
      const plan = [];
      let left = baseShots;
      while (left > 0 && targetHpLeft() > 0) {
        const base = snapshot();
        let best = null;
        for (const a of angles) for (const pw of pows) for (const sp of splits) {
          restore(base);
          const dx = anchor.x - Math.cos(a) * pw, dy = anchor.y - Math.sin(a) * pw;
          simShot(dx, dy, sp);
          const sc = -targetHpLeft() * 1000 + blocks.filter((b) => b.hp <= 0).length;
          if (!best || sc > best.sc) best = { sc, a, pw, sp };
        }
        restore(base);
        simShot(anchor.x - Math.cos(best.a) * best.pw, anchor.y - Math.sin(best.a) * best.pw, best.sp);
        left--;
        plan.push({ deg: Math.round((best.a * 180) / Math.PI), pow: best.pw, split: best.sp, hpLeft: targetHpLeft() });
      }
      return { solved: targetHpLeft() === 0, used: plan.length, allowed: baseShots, hpSum: S0.targets.reduce((a, o) => a + o.hp, 0), plan };
    });
    restore(S0);
    return out;
  }
  return {
    debug() {
      const inB = (x0, y0, x1, y1) => x0 >= -0.01 && x1 <= W + 0.01 && y0 >= -0.01 && y1 <= floorY + 0.01;
      const allX0 = [...blocks.map((b) => b.x), ...targets.map((t) => t.x - t.r), ...bumpers.map((b) => b.x - b.r)].concat(shield ? [shield.x] : []);
      const allX1 = [...blocks.map((b) => b.x + b.w), ...targets.map((t) => t.x + t.r), ...bumpers.map((b) => b.x + b.r)].concat(shield ? [shield.x + shield.w] : []);
      const count = (ty) => blocks.filter((b) => b.type === ty).length;
      return {
        level: L, world: world.id, launch: +LAUNCH.toFixed(2), template: bp.template, title: bp.title, boss: bossLevel, W, k: +k.toFixed(3), shots: shotsLeft,
        targets: targets.length, bossTargets: targets.filter((t) => t.boss).length, blocks: blocks.length, baseShots,
        armored: targets.filter((t) => t.armored).length, movers: targets.filter((t) => t.amp > 0).length, layered: blocks.filter((b) => b.layer2).length,
        hpSum: targets.reduce((a, tg) => a + tg.maxHp, 0), tlist: targets.map((tg) => ({ x: Math.round(tg.x), y: Math.round(tg.y), r: Math.round(tg.r), hp: tg.hp, alive: tg.alive, boss: tg.boss, armored: tg.armored, amp: Math.round(tg.amp) })),
        blist: blocks.filter((b) => b.hp > 0).map((b) => [b.type, Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)]), rein: blocks.filter((b) => b.type === 'rein').length,
        mats: { glass: count('glass'), wood: count('wood'), stone: count('stone'), steel: count('steel'), ice: count('ice'), tnt: count('tnt') },
        bumpers: bumpers.length, shield: !!shield,
        minX: Math.min(...allX0), maxX: Math.max(...allX1),
        minY: Math.min(...blocks.map((b) => b.y), ...targets.map((t) => t.y - t.r)),
        inBounds: blocks.every((b) => inB(b.x, b.y, b.x + b.w, b.y + b.h)) && targets.every((t) => inB(t.x - t.r, t.y - t.r, t.x + t.r, t.y + t.r))
          && bumpers.every((b) => inB(b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r)) && (!shield || inB(shield.x, shield.minY, shield.x + shield.w, shield.maxY + shield.h)),
        clearOfSling: Math.min(...allX0) > anchor.x + 20,
        openFromAbove: targets.every((tg) => !blocks.some((b) => b.type === 'steel' && b.x < tg.x + tg.r && b.x + b.w > tg.x - tg.r && b.y + b.h <= tg.y))
      };
    },
    __testWin() { targets.forEach((tg) => { tg.alive = false; }); },
    __solve(opts) { return solve(opts); },
    /** Gerçek atış yolu (sürükle-bırak ile aynı): açı (derece) + çekme (px); splitAt sn sonra bölünme. */
    __fire(deg, pow, splitAt = 0) {
      if (shotsLeft <= 0) return false;
      const a = (deg * Math.PI) / 180, dx = anchor.x - Math.cos(a) * pow, dy = anchor.y - Math.sin(a) * pow;
      shotsLeft--; shotsFired++; Run.resetCombo();
      balls.push({ x: dx, y: dy, vx: (anchor.x - dx) * LAUNCH, vy: (anchor.y - dy) * LAUNCH, r: ballR, splitDone: false, life: 3.0, idle: 0, hits: new Map() });
      pendingSplit = splitAt ? Math.round(splitAt * 60) : 0;   // kare sayacı (çözücüyle birebir)
      return true;
    },
    // Reklamla devam: +2 atış (yıldız hesabına sayılmaz)
    revive() { shotsLeft += 3; bonusShots += 3; }, // reklamla devam: +3 atış (tam şarjör)
    /** v1.6.1 {i:clapper-board} Süper Başlangıç: {i:bomb} ağır top + 2x skor (kalkan adui'den) */
    superStart() { Run.power('heavy', 10); Run.power('x2', 10); return true; },
    __score() { return score; },
    __visual() { return { skin, depth: depth ? depth.layers : 0, style: depth ? depth.style : null }; },
    __shots() { return shotsLeft; },
    __bonusShots() { return bonusShots; },
    __shootAt(x, y) { shotsLeft--; shotsFired++; Run.resetCombo(); balls.push({ x, y, vx: 0, vy: 0, r: ballR, splitDone: true, life: 0.2, idle: 0, hits: new Map() }); },
    __hitAllBlocks() { let n = 0; for (const b of blocks) if (b.hp > 0 && b.type !== 'steel' && b.type !== 'tnt') { breakBlock(b); n++; } return n; },
    __killTarget() { const tg = targets.find((q) => q.alive && !q.boss); if (!tg) return false; tg.hp = 1; tg.cd = 0; hitTarget(tg, 1); return true; },
    triggerSpecial,
    __balls() { return balls.length; },
    onBlur() { dragging = false; dragId = null; dragPt = { x: anchor.x, y: anchor.y }; },
    onKeyDown(code) { if (code !== 'Space' || !balls.length) return; if (balls.some((b) => !b.splitDone)) triggerSpecial(); else clearBalls(); },
    update(dt) {
      t += dt;
      if (pendingSplit && --pendingSplit === 0 && balls.some((b) => !b.splitDone)) triggerSpecial();
      physics(dt);
      let aliveCount = 0; for (let i = 0; i < targets.length; i++) if (targets[i].alive) aliveCount++; // her karede dizi yok
      if (aliveCount === 0) {
        const baseLeft = Math.max(0, shotsLeft - bonusShots); // bonus atışlar yıldızı şişirmez
        const stars = baseLeft >= 2 ? 3 : baseLeft === 1 ? 2 : 1;
        score += Run.award(shotsLeft * 120 + L * 15, null, null);
        cv.onpointerdown = cv.onpointermove = cv.onpointerup = null;
        finishGame(true, score, 'Fizik Yıkım', `${bp.title} yerle bir edildi!${bossLevel ? ' (Boss ödülü 2x)' : ''}`, { stars, goldMult: bossLevel ? 2 : 1 });
        return;
      } else if (shotsLeft === 0 && balls.length === 0 && shards.length === 0 && pendingTNT.length === 0) {
        // Dokunma işleyicileri kalır: reklamla devam edilirse yeniden atış yapılabilsin (oyun bitince currentGame null -> etkisiz)
        finishGame(false, score, 'Fizik Yıkım', 'Atış hakkın bitti!');
        return;
      }
      setHudText('hudStat1', `Skor: ${score}`);
      Run.setScore(score);
      setHudText('hudStat2', `{i:bullseye} ${aliveCount}/${targets.length} • Atış: ${shotsLeft}`);
    },
    draw(g, w, h) {
      if (Gfx.layerStale(bgLayer)) {
        bgLayer = Gfx.layer(w, h, (b, lw, lh) => {
          const sky = b.createLinearGradient(0, 0, 0, floorY);
          sky.addColorStop(0, pal.bg0); sky.addColorStop(1, pal.bg1);
          b.fillStyle = sky; b.fillRect(0, 0, lw, lh);
          b.fillStyle = Gfx.withAlpha(pal.a, 0.14);
          b.beginPath(); b.moveTo(0, floorY);
          for (let x = 0; x <= lw; x += 40) b.lineTo(x, floorY - 26 - Math.sin(x * 0.018 + world.id) * 18 - Math.sin(x * 0.051) * 8);
          b.lineTo(lw, floorY); b.closePath(); b.fill();
          const gr = b.createLinearGradient(0, floorY, 0, lh);
          gr.addColorStop(0, pal.ground0); gr.addColorStop(1, pal.ground1);
          b.fillStyle = gr; b.fillRect(0, floorY, lw, lh - floorY);
          b.fillStyle = Gfx.withAlpha(pal.a, 0.8); b.fillRect(0, floorY, lw, 2);
          Gfx.vignette(b, lw, lh, 0.45);
        });
      }
      g.drawImage(bgLayer, 0, 0, w, h);
      if (!depth) depth = createDepth(styleForWorld(world.fx, 'city'), pal, world.id * 17 + 5);
      const fb = balls[0];
      depth.draw(g, w, floorY, fb ? (fb.x - w / 2) * 0.35 : 0, 0, t); // zemin çizgisine kadar; topu hafifçe izler
      Gfx.ambient(g, w, h, world.fx, t);
      // Dinamik gölgeler: bloklar ve hedefler zemine, ışıkla kayan gölge düşürür
      for (const blk of blocks) if (blk.hp > 0) castShadow(g, blk.x + blk.w / 2, floorY, blk.w * 0.6, floorY - (blk.y + blk.h), t, 0.26);
      for (const tg of targets) if (tg.alive) castShadow(g, tg.x, floorY, tg.r, floorY - (tg.y + tg.r), t, 0.28);

      // Sapan
      g.lineCap = 'round';
      g.lineWidth = 8; g.strokeStyle = '#451a03';
      g.beginPath(); g.moveTo(anchor.x, floorY); g.lineTo(anchor.x, anchor.y + 26); g.lineTo(anchor.x - 14, anchor.y - 4); g.moveTo(anchor.x, anchor.y + 26); g.lineTo(anchor.x + 14, anchor.y - 4); g.stroke();
      g.lineWidth = 6; g.strokeStyle = '#b45309';
      g.beginPath(); g.moveTo(anchor.x, floorY); g.lineTo(anchor.x, anchor.y + 26); g.lineTo(anchor.x - 14, anchor.y - 4); g.moveTo(anchor.x, anchor.y + 26); g.lineTo(anchor.x + 14, anchor.y - 4); g.stroke();
      castShadow(g, anchor.x, floorY, 14, 0, t);
      if (dragging) {
        g.lineWidth = 3.5; g.strokeStyle = pal.b;
        g.beginPath(); g.moveTo(anchor.x - 14, anchor.y - 4); g.lineTo(dragPt.x, dragPt.y); g.lineTo(anchor.x + 14, anchor.y - 4); g.stroke();
        const vx = (anchor.x - dragPt.x) * LAUNCH, vy = (anchor.y - dragPt.y) * LAUNCH;
        for (let s = 1; s <= 7; s++) {
          const dt = s * 0.08, px = dragPt.x + vx * dt, py = dragPt.y + vy * dt + 0.5 * 680 * dt * dt;
          g.fillStyle = Gfx.withAlpha(pal.a, 0.85 - s * 0.09);
          g.beginPath(); g.arc(px, py, 4 - s * 0.3, 0, Gfx.TAU); g.fill();
        }
      }
      g.lineCap = 'butt';
      if (balls.length === 0 && shotsLeft > 0) {
        const hx = dragging ? dragPt.x : anchor.x, hy = dragging ? dragPt.y : anchor.y;
        drawSkin(g, skin, 'back', hx, hy, ballR, t, 1, 0, 0);
        if (heroImg && heroImg.complete) g.drawImage(heroImg, hx - ballR, hy - ballR, ballR * 2, ballR * 2);
        drawSkin(g, skin, 'front', hx, hy, ballR, t, 1, 0, 0);
      }

      // Bloklar
      const r = Math.max(2, 4 * k);
      for (const blk of blocks) {
        if (blk.hp <= 0) continue;
        const ty = blk.type;
        if (ty === 'wood') {
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, '#d97706', { top: '#f59e0b', bottom: '#92400e', edge: '#fcd34d', edgeW: 1.2 });
          g.strokeStyle = 'rgba(120, 53, 15, 0.55)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(blk.x + blk.w * 0.35, blk.y + 3); g.lineTo(blk.x + blk.w * 0.35, blk.y + blk.h - 3); g.stroke();
        } else if (ty === 'glass') {
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, '#38bdf8', { top: 'rgba(186, 230, 253, 0.85)', bottom: 'rgba(56, 189, 248, 0.45)', edge: '#e0f2fe', edgeW: 1.2 });
        } else if (ty === 'ice') {
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, '#bae6fd', { top: 'rgba(240, 249, 255, 0.95)', bottom: 'rgba(125, 211, 252, 0.7)', edge: '#ffffff', edgeW: 1.4 });
          g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(blk.x + blk.w * 0.2, blk.y + blk.h * 0.75); g.lineTo(blk.x + blk.w * 0.5, blk.y + blk.h * 0.25); g.stroke();
        } else if (ty === 'stone' || ty === 'steel') {
          const steel = ty === 'steel';
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, steel ? '#94a3b8' : '#78716c',
            { top: steel ? '#e2e8f0' : '#a8a29e', bottom: steel ? '#334155' : '#44403c', edge: steel ? '#f8fafc' : '#d6d3d1', edgeW: steel ? 1.8 : 1.2 });
          if (steel) { g.fillStyle = 'rgba(15,23,42,0.6)'; [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].forEach(([fx, fy]) => { g.beginPath(); g.arc(blk.x + blk.w * fx, blk.y + blk.h * fy, Math.max(0.8, Math.min(blk.w, blk.h) * 0.08), 0, Gfx.TAU); g.fill(); }); }
        } else if (ty === 'rein') {
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, '#b45309', { top: '#d97706', bottom: '#78350f', edge: '#fcd34d', edgeW: 1.2 });
          g.fillStyle = '#64748b';
          if (blk.h >= blk.w) { g.fillRect(blk.x, blk.y + blk.h * 0.22, blk.w, 2.5); g.fillRect(blk.x, blk.y + blk.h * 0.72, blk.w, 2.5); }
          else { g.fillRect(blk.x + blk.w * 0.22, blk.y, 2.5, blk.h); g.fillRect(blk.x + blk.w * 0.72, blk.y, 2.5, blk.h); }
        } else if (ty === 'tnt') {
          Gfx.slab(g, blk.x, blk.y, blk.w, blk.h, r, '#ef4444', { top: '#f87171', bottom: '#991b1b', edge: '#fecaca', edgeW: 1.3 });
          g.fillStyle = '#ffffff'; g.font = `900 ${Math.max(6, Math.round(blk.w * 0.32))}px Outfit`; g.textAlign = 'center';
          drawText(g, 'TNT', blk.x + blk.w / 2, blk.y + blk.h * 0.62); g.textAlign = 'left';
        }
        if (blk.layer2) { g.strokeStyle = blk.layer2 === 'stone' ? '#a8a29e' : '#f59e0b'; g.lineWidth = 2; g.strokeRect(blk.x + 2, blk.y + 2, blk.w - 4, blk.h - 4); }
        if (blk.hp < blk.maxHp && ty !== 'tnt' && ty !== 'steel') {
          g.strokeStyle = 'rgba(15,23,42,0.6)'; g.lineWidth = 1; g.beginPath();
          g.moveTo(blk.x + blk.w * 0.2, blk.y + 2); g.lineTo(blk.x + blk.w * 0.55, blk.y + blk.h * 0.5); g.lineTo(blk.x + blk.w * 0.35, blk.y + blk.h - 2); g.stroke();
        }
      }
      // Sekme tamponları
      for (const bm of bumpers) {
        const rr = bm.r * (1 + bm.pulse * 0.25);
        g.beginPath(); g.arc(bm.x, bm.y, rr, 0, Gfx.TAU); g.fillStyle = Gfx.withAlpha(pal.c, 0.35); g.fill();
        g.lineWidth = 2.5; g.strokeStyle = pal.c; g.stroke();
        g.beginPath(); g.arc(bm.x, bm.y, rr * 0.45, 0, Gfx.TAU); g.fillStyle = '#ffffff'; g.fill();
      }
      // Hareketli kalkan
      if (shield) {
        Gfx.slab(g, shield.x, shield.y, shield.w, shield.h, shield.w / 2, pal.a, { top: Gfx.withAlpha(pal.a, 0.95), bottom: Gfx.withAlpha(pal.b, 0.75), edge: '#ffffff', edgeW: 1.5 });
      }
      // Buz parçaları
      for (const s of shards) {
        g.beginPath(); g.moveTo(s.x, s.y - s.r); g.lineTo(s.x + s.r, s.y); g.lineTo(s.x, s.y + s.r); g.lineTo(s.x - s.r, s.y); g.closePath();
        g.fillStyle = 'rgba(224, 242, 254, 0.95)'; g.fill(); g.lineWidth = 1; g.strokeStyle = '#7dd3fc'; g.stroke();
      }
      // Hedefler
      for (const tg of targets) {
        if (!tg.alive) continue;
        g.fillStyle = Gfx.grad(g, `tg|${tg.r}`, (c) => { const q = c.createRadialGradient(-tg.r * 0.3, -tg.r * 0.3, 1, 0, 0, tg.r); q.addColorStop(0, '#ff8cc6'); q.addColorStop(1, '#be185d'); return q; });
        g.translate(tg.x, tg.y); g.beginPath(); g.arc(0, 0, tg.r, 0, Gfx.TAU); g.fill(); g.translate(-tg.x, -tg.y);
        g.beginPath(); g.arc(tg.x, tg.y, tg.r, 0, Gfx.TAU);
        g.lineWidth = tg.boss ? 2.5 : 1.5; g.strokeStyle = tg.boss ? '#ffd166' : '#ffd1e8'; g.stroke();
        g.font = `bold ${Math.round(tg.r * 0.95)}px Outfit`; g.textAlign = 'center'; g.textBaseline = 'middle';
        drawText(g, '{i:smiling-face-with-horns}', tg.x, tg.y + 1); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        if (tg.armored) {
          g.lineWidth = 3; g.strokeStyle = tg.hp >= 2 ? '#94a3b8' : 'rgba(148,163,184,0.4)';
          g.beginPath(); g.arc(tg.x, tg.y, tg.r + 2.5, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
        }
        if (tg.amp) { g.strokeStyle = 'rgba(255,209,102,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(tg.bx - tg.amp, tg.y + tg.r + 3); g.lineTo(tg.bx + tg.amp, tg.y + tg.r + 3); g.stroke(); }
        if (tg.boss) {
          g.font = `900 ${Math.round(tg.r * 0.7)}px Outfit`; g.textAlign = 'center'; g.fillStyle = '#ffd166';
          drawText(g, '{i:crown}', tg.x, tg.y - tg.r - 2); g.textAlign = 'left';
          for (let i = 0; i < 2; i++) { g.beginPath(); g.arc(tg.x - 5 + i * 10, tg.y + tg.r + 5, 3, 0, Gfx.TAU); g.fillStyle = i < tg.hp ? '#ffd166' : 'rgba(148,163,184,0.5)'; g.fill(); }
        }
      }
      Run.drawPickups(g);
      // Uçan kahramanlar
      const heavyOn = Run.has('heavy');
      for (const b of balls) {
        if (heavyOn) { g.beginPath(); g.arc(b.x, b.y, b.r + 4, 0, Gfx.TAU); g.lineWidth = 3; g.strokeStyle = '#fb923c'; g.stroke(); }
        castShadow(g, b.x, floorY, b.r * 0.95, floorY - (b.y + b.r), t, 0.36);
        drawSkin(g, skin, 'back', b.x, b.y, b.r, t, 1, b.vx, b.vy);
        if (heroImg && heroImg.complete) g.drawImage(heroImg, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        else { g.fillStyle = pal.a; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Gfx.TAU); g.fill(); }
        drawSkin(g, skin, 'front', b.x, b.y, b.r, t, 1, b.vx, b.vy);
      }
    }
  };
}
