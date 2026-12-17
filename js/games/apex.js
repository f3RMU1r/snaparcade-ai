/* SnapArcade AI — games/apex.js
 * Oyun 5: APEX CLIMB — Hill Climb tarzı fizik tabanlı arazi yarışı.
 *
 * FİZİK (sabit adım dt = 1/60, ekran yenileme hızından bağımsız):
 *   Motor her karede değişken süre verir; oyun bunu kendi biriktiricisinde 1/60 sn'lik SABİT adımlara böler,
 *   çizimde iki fizik durumu arasında enterpolasyon yapar (90/120 Hz'de akıcı, sonuç her Hz'de birebir aynı).
 *   - Gövde: katı cisim (konum, hız, açı, açısal hız, eylemsizlik momenti)
 *   - Tekerlekler: ayrı kütleler; gövdeye süspansiyon ekseni boyunca YAY + AMORTİSÖR ile bağlı,
 *     eksene dik yönde darbe (impulse) kısıtı, sıkışma/uzama sınırında tampon (bump-stop)
 *   - Zemin: düzgün değer gürültüsü (value noise) eğri; tekerlek-zemin çarpışması normal darbe +
 *     eğim boyunca sürtünme (yük ile orantılı, kaymayla sınırlı), motor torku tekerlek dönüşüne
 *   - Havada: Gaz = arkaya yatır, Fren = öne yatır (açısal ivme); takla sayımı + iniş kombosu
 *   - Kasklı sürücü: gövdeye yaylı boyunla bağlı; kask zemine değerse "Sürücü Düştü"
 * GÖRÜNÜM: 4 katman parallax (gökyüzü degradesi, uzak dağlar, orta ağaç/köprü, dokulu arazi),
 *   hıza ve yüksekliğe göre yumuşak zoom-out yapan kamera. shadowBlur yok; katmanlar bir kez çizilir.
 */
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, activePointers, bindCanvasTouch, keys, setHudText } from '../core/engine.js';
import { Juice } from '../core/juice.js';
import { Run } from '../core/run.js';
import { state } from '../core/state.js';
import { finishGame, showToast } from '../ui/ui.js';
import { PX_PER_M, apexState, clearTestDrive, getVehicle, tunedVehicle } from '../config/apex.js';

export const APEX_STEP = 1 / 60;
/** Son tur sonucu (bitiş anı): { reason, dist, coins, flips, score } — test ve hata ayıklama için */
export let apexLast = null;

export function createApexGame(W, H, opts = {}) {
  const STEP = APEX_STEP;
  const V = tunedVehicle(opts.vehicle || apexState().vehicle);
  const testDrive = !!opts.testDrive; // v1.6.1: kilitli araçla 1 tur (kayıtlı araç değişmez)
  const SUPER_M = 300;               // v1.6.1 "Süper Başlangıç": ilk 300 m turbo + sınırsız yakıt
  let turbo = false;
  const G = 620 * V.grav;
  const I = V.M * (V.cw * V.cw + V.ch * V.ch) / 12;   // gövde eylemsizlik momenti
  const Iw = 0.5 * V.m * V.r * V.r;                    // tekerlek eylemsizlik momenti
  const K = V.k * V.M, C = V.c * V.M;                  // yay / amortisör
  const MIN_L = V.rest - V.up, MAX_L = V.rest + V.down;
  const S_MAX = V.top / V.r;                           // azami tekerlek açısal hızı
  const HEAD_R = 9;
  const best = Math.max(Number(apexState().bestByVehicle?.[V.id]) || 0, 0);

  /* ---------------- Arazi (deterministik gürültü) ---------------- */
  const seed = opts.seed ?? Math.floor(Math.random() * 100000);
  const hash = (i) => { const s = Math.sin(i * 127.1 + seed * 0.731) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };
  const START_X = 140, FLAT = 420;
  function hillH(x) {
    if (x < FLAT) return 0;
    const d = Math.min(1, x / (PX_PER_M * 1400));                 // zorluk: 1400 m'de tam
    const ramp = Math.min(1, (x - FLAT) / 520);
    return ramp * ((vnoise(x / 820) - 0.5) * 2 * (105 + 165 * d)
      + (vnoise(x / 260 + 50) - 0.5) * 2 * (22 + 60 * d)
      + (vnoise(x / 70 + 90) - 0.5) * 2 * (2.5 + 6 * d));
  }
  const groundY = (x) => -hillH(x);
  const slopeAt = (x) => (groundY(x + 1.5) - groundY(x - 1.5)) / 3;
  const distM = (x) => Math.max(0, (x - START_X) / PX_PER_M);

  /* ---------------- Araç durumu ---------------- */
  const body = { x: START_X, y: 0, vx: 0, vy: 0, a: 0, w: 0, px: 0, py: 0, pa: 0 };
  const mkWheel = (lx) => ({ lx, ly: V.ch * 0.32, x: 0, y: 0, vx: 0, vy: 0, s: 0, rot: 0, prot: 0, px: 0, py: 0, contact: false, comp: 0, slip: 0, load: 0 });
  const wheels = [mkWheel(-V.wb / 2), mkWheel(V.wb / 2)];
  const neck = { ox: 0, oy: 0, vx: 0, vy: 0 };
  function placeCar(x, a = 0) {
    const gy = Math.min(groundY(x - V.wb / 2), groundY(x + V.wb / 2), groundY(x));
    body.x = x; body.y = gy - (V.ch * 0.32 + V.rest + V.r) - 4; body.vx = body.vy = 0; body.a = a; body.w = 0;
    const c = Math.cos(a), s = Math.sin(a);
    for (const wh of wheels) {
      wh.x = body.x + wh.lx * c - wh.ly * s - s * V.rest;
      wh.y = body.y + wh.lx * s + wh.ly * c + c * V.rest;
      wh.vx = wh.vy = 0; wh.s = 0;
    }
    neck.ox = neck.oy = neck.vx = neck.vy = 0;
    savePrev();
  }
  function savePrev() {
    body.px = body.x; body.py = body.y; body.pa = body.a;
    for (const wh of wheels) { wh.px = wh.x; wh.py = wh.y; wh.prot = wh.rot; }
    cam.px = cam.x; cam.py = cam.y; cam.pz = cam.z;
  }

  /* ---------------- Oyun durumu ---------------- */
  const baseZoom = Math.max(0.7, Math.min(1.35, W / 440));
  const cam = { x: START_X, y: 0, z: baseZoom, px: START_X, py: 0, pz: baseZoom };
  let acc = 0, t = 0, fuel = V.fuel, maxX = START_X, coins = 0, flipsTotal = 0, flipScore = 0;
  let airT = 0, rotAcc = 0, jumpFlips = 0, rpm = 0.12, ended = false, endReason = '';
  let noFuelT = 0, fuelOutT = 0, lowFuelWarned = false, headImmune = 0, lastMilestone = 0, smokeT = 0;
  let gasIn = false, brakeIn = false, crashedFlag = false, noAbsorb = false;
  const stats = { steps: 0, maxComp: 0, minComp: 99, flips: 0, landings: 0, cans: 0 };
  placeCar(START_X);
  cam.x = cam.px = body.x; cam.y = cam.py = body.y;

  /* Yakıt bidonları ve altınlar: ileriye doğru tembel üretim */
  const cans = [], coinsArr = [];
  let nextCanM = 110, canN = 0, nextCoinX = START_X + 380;
  function generateAhead(toX) {
    while (START_X + nextCanM * PX_PER_M < toX) {
      const x = START_X + nextCanM * PX_PER_M;
      cans.push({ x, y: groundY(x) - 26, got: false });
      canN++; nextCanM += Math.min(300, 125 + canN * 22);
    }
    while (nextCoinX < toX) {
      const n = 4 + Math.floor(hash(nextCoinX * 0.13) * 3), big = hash(nextCoinX * 0.71) > 0.86;
      for (let i = 0; i < n; i++) {
        const x = nextCoinX + i * 30;
        coinsArr.push({ x, y: groundY(x) - 40, v: big && i === Math.floor(n / 2) ? 5 : 1, got: false });
      }
      nextCoinX += 700 + hash(nextCoinX) * 600;
    }
  }

  /* ---------------- Parçacıklar (kendi havuzu, dünya koordinatı) ---------------- */
  const PMAX = 90;
  const parts = Array.from({ length: PMAX }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, kind: 0, col: '#fff' }));
  let pIdx = 0;
  function emit(kind, x, y, vx, vy, life, size, col) {
    const p = parts[pIdx]; pIdx = (pIdx + 1) % PMAX;
    p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.col = col;
  }
  const DIRT = ['#92400e', '#78350f', '#a16207', '#57534e'];

  /* ---------------- Girdi ---------------- */
  bindCanvasTouch({ down(p) { p.role = p.x < W / 2 ? 'brake' : 'gas'; } });
  function readInput() {
    gasIn = !!(keys['ArrowRight'] || keys['KeyD'] || keys['ArrowUp'] || keys['KeyW']);
    brakeIn = !!(keys['ArrowLeft'] || keys['KeyA'] || keys['ArrowDown'] || keys['KeyS']);
    for (const p of activePointers.values()) { if (p.role === 'gas') gasIn = true; else if (p.role === 'brake') brakeIn = true; }
    if (forced) { gasIn = forced.gas; brakeIn = forced.brake; }
  }
  let forced = null; // test kancası

  /* ---------------- Yardımcılar ---------------- */
  function anchorOf(wh) {
    const c = Math.cos(body.a), s = Math.sin(body.a);
    const rx = wh.lx * c - wh.ly * s, ry = wh.lx * s + wh.ly * c;
    return { ax: body.x + rx, ay: body.y + ry, rx, ry, dx: -s, dy: c };
  }
  function bodyPoint(lx, ly) {
    const c = Math.cos(body.a), s = Math.sin(body.a);
    const rx = lx * c - ly * s, ry = lx * s + ly * c;
    return { x: body.x + rx, y: body.y + ry, rx, ry };
  }
  // İki cisim (tekerlek - gövde) arasında yön n boyunca bağıl hızı sıfırlayan darbe
  function jointImpulse(wh, an, nx, ny, mode) {
    const vax = body.vx - body.w * an.ry, vay = body.vy + body.w * an.rx;
    const vrel = (wh.vx - vax) * nx + (wh.vy - vay) * ny;
    if (mode === 'compress' && vrel >= 0) return;
    if (mode === 'extend' && vrel <= 0) return;
    const rn = an.rx * ny - an.ry * nx;
    const meff = 1 / (1 / V.m + 1 / V.M + (rn * rn) / I);
    const j = -vrel * meff;
    wh.vx += (j / V.m) * nx; wh.vy += (j / V.m) * ny;
    body.vx -= (j / V.M) * nx; body.vy -= (j / V.M) * ny;
    body.w -= (rn * j) / I;
  }

  /* ---------------- Tek fizik adımı (dt = 1/60) ---------------- */
  function step(dt) {
    stats.steps++;
    t += dt;
    readInput();
    const hasFuel = fuel > 0;
    const gas = gasIn && hasFuel, brake = brakeIn;
    const c = Math.cos(body.a), s = Math.sin(body.a);
    const fwdSpeed = body.vx * c + body.vy * s;
    const airborne = !wheels[0].contact && !wheels[1].contact;

    // 1) Yerçekimi
    body.vy += G * dt;
    for (const wh of wheels) wh.vy += G * dt;

    // 2) Süspansiyon: eksen boyunca yay + amortisör (gövdeye eşit/zıt kuvvet + tork)
    for (const wh of wheels) {
      const an = anchorOf(wh);
      const ex = wh.x - an.ax, ey = wh.y - an.ay;
      const ea = ex * an.dx + ey * an.dy;
      const vax = body.vx - body.w * an.ry, vay = body.vy + body.w * an.rx;
      const rel = (wh.vx - vax) * an.dx + (wh.vy - vay) * an.dy;
      const F = K * (V.rest - ea) - C * rel; // + : tekerleği aşağı iter
      wh.vx += (F / V.m) * an.dx * dt; wh.vy += (F / V.m) * an.dy * dt;
      body.vx -= (F / V.M) * an.dx * dt; body.vy -= (F / V.M) * an.dy * dt;
      body.w -= ((an.rx * an.dy - an.ry * an.dx) * F / I) * dt;
      wh.comp = V.rest - ea;
      wh.load = Math.max(0, F);
    }

    // 3) Motor / fren (tekerlek açısal hızı); tepki torku gövdeyi kaldırır (wheelie)
    const driveT = (V.torque / 2) * (turbo ? 1.6 : 1);
    const sMax = S_MAX * (turbo ? 1.35 : 1);
    for (const wh of wheels) {
      if (gas) {
        const k = Math.max(0, 1 - wh.s / sMax);
        wh.s += (driveT / Iw) * k * dt;
        if (!airborne) body.w -= (driveT * 0.32 / I) * k * dt;
      } else if (brake) {
        const bt = (driveT * 1.7 / Iw) * dt; // fren torku: tekerleği hızla kilitler, yavaşlatmayı zemin sürtünmesi (μ x yük) yapar
        if (wh.s > 0.3) wh.s = Math.max(0, wh.s - bt);
        else if (fwdSpeed < 45) wh.s = Math.max(-S_MAX * 0.35, wh.s - (driveT * 0.45 / Iw) * dt); // geri vites
        else wh.s *= 1 - 3 * dt;
        if (!airborne && fwdSpeed > 40) body.w += (driveT * 0.12 / I) * dt;
      } else {
        wh.s *= 1 - 0.25 * dt; // yuvarlanma direnci
      }
    }

    // 4) Havada açısal kontrol (Gaz: arkaya yatır, Fren: öne yatır) + uzay itici
    if (airborne && airT > 0.06) {
      if (gasIn && hasFuel) body.w -= V.air * dt;
      if (brakeIn) body.w += V.air * dt;
      if (V.thrust && gasIn && hasFuel) { body.vx += c * V.thrust * dt; body.vy += s * V.thrust * dt - G * 0.18 * dt; }
    }
    body.w = Math.max(-7, Math.min(7, body.w)) * (1 - 0.15 * dt);
    body.vx *= 1 - 0.02 * dt; body.vy *= 1 - 0.02 * dt;

    // 5) Hız kısıtları (2 yineleme): eksene dik bağlantı + süspansiyon sınırları + zemin
    for (let it = 0; it < 2; it++) {
      for (const wh of wheels) {
        const an = anchorOf(wh);
        jointImpulse(wh, an, Math.cos(body.a), Math.sin(body.a), 'both'); // eksene dik
        const ea = (wh.x - an.ax) * an.dx + (wh.y - an.ay) * an.dy;
        if (ea <= MIN_L + 0.01) jointImpulse(wh, an, an.dx, an.dy, 'compress');
        else if (ea >= MAX_L - 0.01) jointImpulse(wh, an, an.dx, an.dy, 'extend');
      }
      for (const wh of wheels) groundContact(wh, it === 0);
    }

    // 6) Konum integrasyonu
    body.x += body.vx * dt; body.y += body.vy * dt; body.a += body.w * dt;
    for (const wh of wheels) { wh.x += wh.vx * dt; wh.y += wh.vy * dt; wh.rot += wh.s * dt; }

    // 7) Konum düzeltme: tekerleği eksene yansıt, sınırları kütle oranıyla dağıt, zemine gömülmeyi çöz
    for (const wh of wheels) {
      const an = anchorOf(wh);
      let ea = (wh.x - an.ax) * an.dx + (wh.y - an.ay) * an.dy;
      let corr = 0;
      if (ea < MIN_L) { corr = MIN_L - ea; ea = MIN_L; } else if (ea > MAX_L) { corr = MAX_L - ea; ea = MAX_L; }
      if (corr) { const kb = V.m / (V.M + V.m); body.x -= an.dx * corr * kb; body.y -= an.dy * corr * kb; }
      const an2 = anchorOf(wh);
      wh.x = an2.ax + an2.dx * ea; wh.y = an2.ay + an2.dy * ea;
      const gy = groundY(wh.x), sl = slopeAt(wh.x), len = Math.hypot(1, sl);
      const dist = (gy - wh.y) / len;
      if (dist < V.r) { const pen = V.r - dist; wh.x += (sl / len) * pen; wh.y -= pen / len; }
      stats.maxComp = Math.max(stats.maxComp, V.rest - ea);
      stats.minComp = Math.min(stats.minComp, V.rest - ea);
    }

    // 8) Gövde ve kask çarpışması (köşeler zemine girmesin; kask değerse sürücü düşer)
    let bodyHit = false;
    const pts = [[-V.cw / 2, -V.ch / 2], [V.cw / 2, -V.ch / 2], [-V.cw / 2, V.ch / 2], [V.cw / 2, V.ch / 2], [0, -V.ch / 2 - 6]];
    for (const [lx, ly] of pts) {
      const p = bodyPoint(lx, ly);
      const gy = groundY(p.x);
      if (p.y > gy) {
        bodyHit = true;
        const sl = slopeAt(p.x), len = Math.hypot(1, sl), nx = sl / len, ny = -1 / len;
        const pen = (p.y - gy) / len;
        body.x += nx * pen; body.y += ny * pen;
        const vpx = body.vx - body.w * p.ry, vpy = body.vy + body.w * p.rx;
        const vn = vpx * nx + vpy * ny;
        if (vn < 0) {
          const rn = p.rx * ny - p.ry * nx;
          const j = -vn * 1.15 / (1 / V.M + (rn * rn) / I);
          body.vx += (j / V.M) * nx; body.vy += (j / V.M) * ny; body.w += (rn * j) / I;
          // gövde sürtünmesi
          const tx = -ny, ty = nx;
          const vt = vpx * tx + vpy * ty;
          const rt = p.rx * ty - p.ry * tx;
          let jt = -vt / (1 / V.M + (rt * rt) / I);
          const lim = 0.5 * j; jt = Math.max(-lim, Math.min(lim, jt));
          body.vx += (jt / V.M) * tx; body.vy += (jt / V.M) * ty; body.w += (rt * jt) / I;
        }
      }
    }

    // Yaylı boyun (sürücü kafası gövde ivmesine gecikmeli tepki verir)
    // gövde hız değişimine (ivme x dt) ters yönde itki + yay (k=140) + sönüm
    neck.vx += -(body.vx - prevBodyVx) * 0.5 + (-neck.ox * 140 - neck.vx * 11) * dt;
    neck.vy += -(body.vy - prevBodyVy - G * dt) * 0.5 + (-neck.oy * 140 - neck.vy * 11) * dt; // serbest düşüşte bağıl hareket yok
    neck.ox = Math.max(-7, Math.min(7, neck.ox + neck.vx * dt));
    neck.oy = Math.max(-6, Math.min(6, neck.oy + neck.vy * dt));
    prevBodyVx = body.vx; prevBodyVy = body.vy;
    if (headImmune > 0) headImmune -= dt;
    const hp = headPos();
    if (headImmune <= 0 && !ended && hp.y + HEAD_R > groundY(hp.x)) {
      // Kahraman kartı kalkanı bir kez kurtarır (Run.absorb); yoksa tur biter
      const sp = toScreen(hp.x, hp.y);
      if (!noAbsorb && Run.absorb(sp.x, sp.y)) { righten(); headImmune = 1.5; }
      else { crash(); return; }
    }

    // 9) Havada süre, takla sayımı, iniş kombosu
    const nowAir = !wheels[0].contact && !wheels[1].contact && !bodyHit;
    if (nowAir) {
      airT += dt; rotAcc += body.w * dt;
      const flipsNow = Math.floor((Math.abs(rotAcc) + 0.35) / (Math.PI * 2));
      if (flipsNow > jumpFlips) {
        jumpFlips = flipsNow;
        const sp = toScreen(body.x, body.y - 40);
        Juice.text(sp.x, sp.y, `🔄 TAKLA x${jumpFlips}`, { color: '#fde68a', size: 15, force: true });
        AudioManager.sfx('combo', { pitch: 1 + jumpFlips * 0.15 });
      }
    } else {
      if (airT > 0.35) landed(airT, bodyHit);
      airT = 0; rotAcc = 0; jumpFlips = 0;
    }

    // 10) Yakıt, toplananlar, mesafe
    if (turbo) {
      fuel = V.fuel; // sınırsız yakıt
      if (distM(maxX) >= SUPER_M) {
        turbo = false;
        Juice.text(W / 2, 140, '🚀 Turbo bitti — iyi yolculuklar!', { color: '#fde68a', size: 14, force: true });
      }
    }
    fuel = Math.max(0, fuel - dt * (gasIn && hasFuel && !turbo ? 1 : turbo ? 0 : 0.08));
    if (fuel / V.fuel < 0.22 && !lowFuelWarned && fuel > 0) { lowFuelWarned = true; showToast('⛽ Yakıt azaldı! Bidon ara.'); AudioManager.sfx('hit'); }
    if (fuel <= 0) {
      // Yakıt bitti: araç durunca (1.2 sn) ya da çukurda ileri-geri sallanıyorsa en geç 4.5 sn sonra tur biter
      fuelOutT += dt;
      noFuelT = Math.abs(fwdSpeed) < 30 ? noFuelT + dt : 0;
      if ((noFuelT > 1.2 || fuelOutT > 4.5) && !ended) { outOfFuel(); return; }
    } else { noFuelT = 0; fuelOutT = 0; }
    generateAhead(body.x + W * 2.2);
    for (const cn of cans) {
      if (!cn.got && Math.abs(cn.x - body.x) < 46 && Math.abs(cn.y - body.y) < 60) {
        cn.got = true; fuel = V.fuel; lowFuelWarned = false; stats.cans++;
        const sp = toScreen(cn.x, cn.y);
        Juice.text(sp.x, sp.y - 10, '⛽ DEPO DOLDU', { color: '#4ade80', size: 14, force: true });
        Juice.burst(sp.x, sp.y, '#4ade80', 10, 180);
        AudioManager.sfx('powerup');
      }
    }
    // Mıknatıs (reklamla devam / güçlendirme): yakındaki altın ve bidonlar araca uçar
    if (Run.has('magnet')) {
      const R = 190 * (Run.loadout.magnetMul || 1), k = Math.min(1, dt * 7);
      for (const co of coinsArr) if (!co.got && Math.abs(co.x - body.x) < R && Math.hypot(co.x - body.x, co.y - body.y) < R) { co.x += (body.x - co.x) * k; co.y += (body.y - co.y) * k; }
      for (const cn of cans) if (!cn.got && Math.abs(cn.x - body.x) < R && Math.hypot(cn.x - body.x, cn.y - body.y) < R) { cn.x += (body.x - cn.x) * k; cn.y += (body.y - cn.y) * k; }
    }
    for (const co of coinsArr) {
      if (co.got || Math.abs(co.x - body.x) > 70) continue;
      if (Math.hypot(co.x - body.x, co.y - body.y) < 44 || wheels.some((wh) => Math.hypot(co.x - wh.x, co.y - wh.y) < V.r + 12)) {
        co.got = true; coins += co.v;
        AudioManager.sfx('coin', { pitch: co.v > 1 ? 1.3 : 1 });
        if (co.v > 1) { const sp = toScreen(co.x, co.y); Juice.text(sp.x, sp.y - 12, `+${co.v} 🪙`, { color: '#ffd166', size: 14 }); }
      }
    }
    if (coinsArr.length > 80) { for (let i = coinsArr.length - 1; i >= 0; i--) if (coinsArr[i].x < body.x - W * 2) coinsArr.splice(i, 1); }
    maxX = Math.max(maxX, body.x);
    const m = Math.floor(distM(maxX));
    if (m >= lastMilestone + 100) {
      lastMilestone = Math.floor(m / 100) * 100;
      Juice.text(W / 2, 112, `🏁 ${lastMilestone} m`, { color: '#a5f3fc', size: 18, life: 1.2, force: true });
      AudioManager.sfx('combo', { pitch: 1.5 });
    }

    // 11) Parçacıklar: tekerlekten toprak, egzoz dumanı / alevi
    for (const wh of wheels) {
      if (!wh.contact) continue;
      if ((Math.abs(wh.slip) > 70 || (gas && Math.abs(fwdSpeed) < 260)) && hash(stats.steps * 1.7 + wh.lx) > 0.45) {
        const back = wh.s >= 0 ? -1 : 1;
        emit(0, wh.x + back * V.r * 0.4, wh.y + V.r * 0.7, back * (60 + Math.random() * 120), -(90 + Math.random() * 140), 0.5 + Math.random() * 0.3, 2 + Math.random() * 3, DIRT[(stats.steps + (wh.lx > 0 ? 1 : 0)) % 4]);
      }
    }
    smokeT -= dt;
    if (smokeT <= 0) {
      smokeT = gasIn && hasFuel ? 0.05 : 0.22;
      const ex = bodyPoint(V.exhaust.x, V.exhaust.y);
      if (gasIn && hasFuel && (rpm > 0.82 || V.thrust || turbo)) emit(2, ex.x, ex.y, -c * 160 + (Math.random() - 0.5) * 30, -s * 160 - 20, 0.16, 5, V.thrust ? '#67e8f9' : '#fb923c');
      emit(1, ex.x, ex.y, -c * 60 + (Math.random() - 0.5) * 20, -30 - Math.random() * 30, 0.7, 3.5, gasIn ? 'rgba(120,113,108,0.55)' : 'rgba(148,163,184,0.35)');
    }
    for (const p of parts) {
      if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) { p.on = false; continue; }
      if (p.kind === 0) p.vy += G * 0.9 * dt; else if (p.kind === 1) { p.vy -= 20 * dt; p.size += 9 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    // 12) Devir (RPM) göstergesi ve kamera
    const wheelSp = Math.max(Math.abs(wheels[0].s), Math.abs(wheels[1].s));
    const rpmT = Math.min(1, 0.12 + (wheelSp / S_MAX) * 0.88 + (gas && airborne ? 0.2 : 0));
    rpm += (rpmT - rpm) * Math.min(1, dt * 8);
    const speed = Math.hypot(body.vx, body.vy);
    const height = Math.max(0, groundY(body.x) - body.y - 70);
    const zt = baseZoom * Math.max(0.64, Math.min(1, 1 - speed / 3200 - height / 1500));
    cam.z += (zt - cam.z) * Math.min(1, dt * 1.6);
    const tx = body.x + body.vx * 0.3, ty = body.y + Math.min(120, body.vy * 0.12) - 20 / cam.z;
    cam.x += (tx - cam.x) * Math.min(1, dt * 5);
    cam.y += (ty - cam.y) * Math.min(1, dt * 3.5);
  }
  let prevBodyVx = 0, prevBodyVy = 0;

  function groundContact(wh, first) {
    const gy = groundY(wh.x), sl = slopeAt(wh.x), len = Math.hypot(1, sl);
    const dist = (gy - wh.y) / len;
    if (dist > V.r + 1.2) { if (first) { wh.contact = false; wh.slip = 0; } return; }
    if (first) wh.contact = true;
    const nx = sl / len, ny = -1 / len;
    const vn = wh.vx * nx + wh.vy * ny;
    let jn = 0;
    if (vn < 0) { jn = -vn * V.m * 1.05; wh.vx += (jn / V.m) * nx; wh.vy += (jn / V.m) * ny; }
    // Eğim boyunca sürtünme: tekerlek dönüşü ile zemin hızını eşitlemeye çalışır, yükle sınırlı
    const tx = 1 / len, ty = sl / len;
    const vt = wh.vx * tx + wh.vy * ty - wh.s * V.r;
    if (first) wh.slip = vt;
    const meff = 1 / (1 / V.m + (V.r * V.r) / Iw);
    let jt = -vt * meff;
    const lim = V.mu * (jn + wh.load * APEX_STEP * 0.5);
    jt = Math.max(-lim, Math.min(lim, jt));
    wh.vx += (jt / V.m) * tx; wh.vy += (jt / V.m) * ty;
    wh.s -= (jt * V.r) / Iw;
  }
  function headPos() {
    const p = bodyPoint(V.head.x, V.head.y);
    return { x: p.x + neck.ox, y: p.y + neck.oy };
  }
  function righten() {
    placeCar(body.x + 10, 0);
    body.vx = 60; Juice.shake(3, 0.15);
  }
  function landed(air, bodyHit) {
    stats.landings++;
    const sp = toScreen(body.x, body.y - 30);
    if (jumpFlips > 0) {
      const bonus = 50 * jumpFlips * jumpFlips;
      flipsTotal += jumpFlips; stats.flips += jumpFlips;
      flipScore += Run.award(bonus, sp.x, sp.y, { color: '#fde68a' });
      coins += 5 * jumpFlips;
      Run.hit(sp.x, sp.y - 10, { window: 6 });
      Juice.text(sp.x, sp.y - 34, `TAKLA KOMBO x${jumpFlips}! +${5 * jumpFlips} 🪙`, { color: '#fb923c', size: 15, force: true });
      Juice.burst(sp.x, sp.y, '#fde68a', 14, 220);
      AudioManager.sfx('record');
    } else if (air > 1.1 && !bodyHit) {
      const bonus = Math.round(air * 20);
      flipScore += Run.award(bonus, sp.x, sp.y, { color: '#a5f3fc' });
      Juice.text(sp.x, sp.y - 24, `✈️ HAVA ${air.toFixed(1)} sn`, { color: '#a5f3fc', size: 13 });
    }
    if (air > 0.7) { Juice.shake(Math.min(5, air * 2.5), 0.15); AudioManager.sfx('hit'); }
  }
  const score = () => Math.floor(distM(maxX) * 3 + coins * 5 + flipScore);
  function finishWith(reason, icon, title, sub) {
    ended = true; endReason = reason;
    game.continueIcon = icon; game.continueTitle = title;
    apexLast = { reason, dist: Math.floor(distM(maxX)), coins, flips: flipsTotal, score: score() };
    finishGame(false, score(), 'Apex Climb', testDrive ? `🎬 Test Sürüşü • ${sub}` : sub, { goldBonus: coins });
  }
  function crash() {
    crashedFlag = true;
    const sp = toScreen(headPos().x, headPos().y);
    Juice.burst(sp.x, sp.y, '#ef4444', 14, 220); Juice.shake(6, 0.25); Juice.hitstop(45);
    AudioManager.sfx('lose');
    finishWith('crash', '🪖', 'Sürücü düştü!', `🪖 Sürücü Düştü • ${Math.floor(distM(maxX))} m • ${V.name}`);
  }
  function outOfFuel() {
    finishWith('fuel', '⛽', 'Yakıtın bitti!', `⛽ Yakıt Bitti • ${Math.floor(distM(maxX))} m • ${V.name}`);
  }

  /* ---------------- Dünya -> ekran ---------------- */
  const OX = W * 0.36, OY = H * 0.56;
  let rcx = cam.x, rcy = cam.y, rcz = cam.z; // çizim anındaki (enterpolasyonlu) kamera
  function toScreen(x, y) { return { x: (x - rcx) * rcz + OX, y: (y - rcy) * rcz + OY }; }

  /* ---------------- Parallax katmanları (bir kez çizilir, karo olarak tekrarlanır) ---------------- */
  function mkLayer(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(w); c.height = Math.ceil(h);
    paint(c.getContext('2d'), c.width, c.height);
    return c;
  }
  const farW = Math.max(640, W * 2), farH = Math.round(H * 0.42);
  const farLayer = mkLayer(farW, farH, (g, w, h) => {
    const r = (i) => hash(i * 9.31 + 3);
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass ? '#334155' : '#475569';
      g.beginPath(); g.moveTo(0, h);
      const n = 7 + pass * 3;
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * w, y = h * (pass ? 0.35 : 0.15) + r(i + pass * 20) * h * 0.45;
        g.lineTo(x, i === 0 || i === n ? h * 0.55 : y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(241,245,249,0.75)'; // kar tepeleri
    for (let i = 1; i < 7; i++) { const x = (i / 7) * w, y = h * 0.15 + r(i) * h * 0.45; g.beginPath(); g.moveTo(x - 14, y + 16); g.lineTo(x, y); g.lineTo(x + 14, y + 16); g.closePath(); g.fill(); }
  });
  const midW = Math.max(720, W * 2.2), midH = Math.round(H * 0.36);
  const midLayer = mkLayer(midW, midH, (g, w, h) => {
    g.fillStyle = '#14532d';
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) g.lineTo(x, h * 0.72 + Math.sin(x / 70) * 10 + Math.sin(x / 23) * 4);
    g.lineTo(w, h); g.closePath(); g.fill();
    for (let i = 0; i < 26; i++) {
      const x = hash(i * 3.7 + 11) * w, sz = 16 + hash(i * 5.1) * 26, y = h * 0.74 + Math.sin(x / 70) * 10;
      g.fillStyle = i % 3 ? '#166534' : '#15803d';
      g.beginPath(); g.moveTo(x, y - sz * 2.1); g.lineTo(x + sz * 0.7, y); g.lineTo(x - sz * 0.7, y); g.closePath(); g.fill();
      g.fillStyle = '#3f2a1d'; g.fillRect(x - 2, y, 4, 6);
    }
    // ahşap kafes köprü siluetleri
    g.strokeStyle = '#78350f'; g.lineWidth = 3;
    const bx = w * 0.55, by = h * 0.58, bw = w * 0.22;
    g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + bw, by); g.stroke();
    g.lineWidth = 2;
    for (let i = 0; i <= 8; i++) {
      const x = bx + (i / 8) * bw;
      g.beginPath(); g.moveTo(x, by); g.lineTo(x, by - 16); g.stroke();
      if (i < 8) { g.beginPath(); g.moveTo(x, by); g.lineTo(x + bw / 8, by - 16); g.stroke(); }
    }
    g.beginPath(); g.moveTo(bx, by - 16); g.lineTo(bx + bw, by - 16); g.stroke();
    g.fillStyle = '#57534e'; g.fillRect(bx - 6, by, 8, h - by); g.fillRect(bx + bw - 2, by, 8, h - by);
  });
  // Arazi dokusu: küçük karo, desen (pattern) olarak dünya koordinatında tekrarlanır
  const dirtTile = mkLayer(64, 64, (g, w, h) => {
    g.fillStyle = '#7c4a21'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = hash(i * 1.3 + 7) * w, y = hash(i * 2.9 + 1) * h, r = 1 + hash(i * 4.1) * 3;
      g.fillStyle = i % 4 === 0 ? '#5b3412' : i % 4 === 1 ? '#8b5a2b' : i % 4 === 2 ? '#a16207' : '#6b4423';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(120,113,108,0.8)';
    for (let i = 0; i < 6; i++) { const x = hash(i * 7.7) * w, y = hash(i * 3.3 + 9) * h; g.fillRect(x, y, 5, 3); }
  });
  let dirtPattern = null;

  /* ---------------- Çizim ---------------- */
  const lerp = (a, b, k) => a + (b - a) * k;
  function drawTiled(g, img, scrollX, y) {
    const w = img.width;
    let x = -(((scrollX % w) + w) % w);
    for (; x < W; x += w) g.drawImage(img, Math.round(x), Math.round(y));
  }
  function spring(g, x1, y1, x2, y2, coils, amp) {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    g.beginPath(); g.moveTo(x1, y1);
    for (let i = 1; i < coils * 2; i++) {
      const k = i / (coils * 2), sgn = i % 2 ? 1 : -1;
      g.lineTo(x1 + dx * k + nx * amp * sgn, y1 + dy * k + ny * amp * sgn);
    }
    g.lineTo(x2, y2); g.stroke();
  }
  function drawWheel(g, x, y, rot) {
    const r = V.r;
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = '#111827'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    // dişli lastik (dönen tırtıklar)
    g.fillStyle = '#1f2937';
    const n = Math.max(10, Math.round(r * 0.8));
    for (let i = 0; i < n; i++) {
      g.rotate((Math.PI * 2) / n);
      g.fillRect(-2.2, -r - 2.4, 4.4, 4);
    }
    g.fillStyle = V.col.rim; g.beginPath(); g.arc(0, 0, r * 0.52, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#475569'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); g.stroke(); }
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(0, 0, r * 0.14, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  function drawChassis(g) {
    const { cw, ch, col } = V;
    g.lineJoin = 'round';
    if (V.id === 'buggy') {
      g.fillStyle = col.dark; Gfx.rrect(g, -cw / 2, -ch / 2 + 4, cw, ch - 2, 6); g.fill();
      g.fillStyle = col.body;
      g.beginPath(); g.moveTo(-cw / 2, ch / 2 - 2); g.lineTo(-cw / 2 + 4, -ch / 2 + 2); g.lineTo(cw / 2 - 18, -ch / 2 + 2); g.lineTo(cw / 2, ch / 2 - 6); g.closePath(); g.fill();
      g.strokeStyle = col.cage; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(-cw / 2 + 12, -ch / 2 + 2); g.lineTo(-cw / 2 + 18, -ch / 2 - 30); g.lineTo(cw / 2 - 30, -ch / 2 - 30); g.lineTo(cw / 2 - 16, -ch / 2 + 2); g.stroke();
      g.beginPath(); g.moveTo(-6, -ch / 2 - 30); g.lineTo(-10, -ch / 2 + 2); g.stroke();
      g.fillStyle = col.trim; g.fillRect(cw / 2 - 12, -ch / 2 + 6, 10, 4);
    } else if (V.id === 'monster') {
      g.fillStyle = col.dark; Gfx.rrect(g, -cw / 2, -ch / 2 + 6, cw, ch - 4, 6); g.fill();
      g.fillStyle = col.body;
      g.beginPath(); g.moveTo(-cw / 2, ch / 2 - 4); g.lineTo(-cw / 2, -ch / 2 + 2); g.lineTo(-6, -ch / 2 + 2); g.lineTo(2, -ch / 2 - 22); g.lineTo(cw / 2 - 22, -ch / 2 - 22); g.lineTo(cw / 2 - 10, -ch / 2 + 2); g.lineTo(cw / 2, -ch / 2 + 6); g.lineTo(cw / 2, ch / 2 - 4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(186,230,253,0.85)';
      g.beginPath(); g.moveTo(8, -ch / 2 - 18); g.lineTo(cw / 2 - 24, -ch / 2 - 18); g.lineTo(cw / 2 - 14, -ch / 2); g.lineTo(4, -ch / 2); g.closePath(); g.fill();
      g.fillStyle = col.trim; for (let i = 0; i < 4; i++) g.fillRect(-cw / 2 + 8 + i * 12, -ch / 2 + 10, 7, 4);
      g.fillStyle = '#facc15'; g.fillRect(cw / 2 - 4, -ch / 2 + 8, 4, 6);
    } else if (V.id === 'rally') {
      g.fillStyle = col.body;
      g.beginPath(); g.moveTo(-cw / 2, ch / 2); g.lineTo(-cw / 2, -ch / 2 + 2); g.lineTo(-cw / 2 + 22, -ch / 2 - 2); g.lineTo(-10, -ch / 2 - 22); g.lineTo(cw / 2 - 34, -ch / 2 - 22); g.lineTo(cw / 2 - 16, -ch / 2); g.lineTo(cw / 2, -ch / 2 + 4); g.lineTo(cw / 2, ch / 2); g.closePath(); g.fill();
      g.fillStyle = 'rgba(186,230,253,0.85)';
      g.beginPath(); g.moveTo(-6, -ch / 2 - 18); g.lineTo(cw / 2 - 36, -ch / 2 - 18); g.lineTo(cw / 2 - 22, -ch / 2 - 1); g.lineTo(-4, -ch / 2 - 1); g.closePath(); g.fill();
      g.fillStyle = col.trim; g.fillRect(-cw / 2, -2, cw, 3);
      g.fillStyle = col.dark; g.fillRect(-cw / 2 - 2, -ch / 2 - 8, 14, 4); // rüzgârlık
      g.fillStyle = '#f8fafc'; g.beginPath(); g.arc(-cw / 2 + 26, 2, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = col.dark; g.font = '900 9px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('7', -cw / 2 + 26, 2.5);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    } else {
      g.fillStyle = col.dark;
      g.beginPath(); g.moveTo(-cw / 2 - 6, -ch / 2 - 10); g.lineTo(-cw / 2 + 12, -ch / 2 + 2); g.lineTo(-cw / 2 + 4, -ch / 2 + 2); g.closePath(); g.fill(); // kanatçık
      g.fillStyle = col.body;
      g.beginPath(); g.ellipse(0, 0, cw / 2, ch / 2 + 2, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = col.trim; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 1, cw / 2 - 6, ch / 2 - 4, 0, 0.15, Math.PI - 0.15); g.stroke();
      g.fillStyle = 'rgba(103,232,249,0.35)';
      g.beginPath(); g.ellipse(2, -ch / 2 - 6, 22, 16, 0, Math.PI, 0); g.fill(); // cam kubbe
      g.strokeStyle = 'rgba(165,243,252,0.9)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = col.trim; for (let i = -2; i <= 2; i++) { g.beginPath(); g.arc(i * 12, 4, 2, 0, Math.PI * 2); g.fill(); }
    }
    // v1.6.0 boya deseni (kamuflaj lekeleri / neon şerit / altın parlama)
    if (V.paint === 'camo') {
      g.fillStyle = 'rgba(63,58,30,0.55)';
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(-cw / 2 + 8 + i * (cw - 16) / 5, ((i * 7) % 5 - 2) * ch * 0.12, 7, 4, i, 0, Math.PI * 2); g.fill(); }
    } else if (V.paint === 'neon') {
      g.strokeStyle = col.trim; g.lineWidth = 2; g.beginPath(); g.moveTo(-cw / 2 + 4, 2); g.lineTo(cw / 2 - 4, 2); g.stroke();
      g.strokeStyle = col.cage; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-cw / 2 + 4, 6); g.lineTo(cw / 2 - 8, 6); g.stroke();
    } else if (V.paint === 'gold') {
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath(); g.moveTo(-cw / 4, -ch / 2 + 3); g.lineTo(-cw / 4 + 10, -ch / 2 + 3); g.lineTo(-cw / 4 - 2, ch / 2 - 3); g.lineTo(-cw / 4 - 12, ch / 2 - 3); g.closePath(); g.fill();
      const tw = 0.5 + 0.5 * Math.sin(t * 6);
      g.fillStyle = `rgba(255,255,255,${0.4 + 0.5 * tw})`; g.fillRect(cw / 4 - 1, -ch / 2 + 1, 2, 7); g.fillRect(cw / 4 - 3.5, -ch / 2 + 3.5, 7, 2);
    }
    // sürücü gövdesi (kafa ayrı: yaylı boyunla)
    g.fillStyle = '#334155'; Gfx.rrect(g, V.head.x - 7, V.head.y + 8, 14, 18, 5); g.fill();
  }

  function draw(g, w, h) {
    const k = Math.max(0, Math.min(1, acc / STEP)); // fizik durumları arası enterpolasyon
    rcx = lerp(cam.px, cam.x, k); rcy = lerp(cam.py, cam.y, k); rcz = lerp(cam.pz, cam.z, k);
    const bx = lerp(body.px, body.x, k), by = lerp(body.py, body.y, k), ba = lerp(body.pa, body.a, k);

    // 1) Gökyüzü degradesi (önbellekte)
    g.fillStyle = Gfx.grad(g, `apexsky|${h}`, (c) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0ea5e9'); q.addColorStop(0.55, '#7dd3fc'); q.addColorStop(1, '#fde68a'); return q; });
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(w * 0.8, h * 0.14, 18, 0, Math.PI * 2); g.fill();
    // 2) Uzak dağlar (parallax 0.12) 3) orta katman ağaç/köprü (parallax 0.38)
    const horizon = OY - (0 - rcy) * rcz * 0.15;
    drawTiled(g, farLayer, rcx * 0.12, Math.min(h * 0.55, horizon - farH * 0.85));
    drawTiled(g, midLayer, rcx * 0.38, Math.min(h * 0.68, horizon - midH * 0.55 + 30));

    // 4) Dünya (kamera dönüşümü)
    g.save();
    g.translate(OX, OY); g.scale(rcz, rcz); g.translate(-rcx, -rcy);
    const x0 = rcx - OX / rcz - 20, x1 = rcx + (w - OX) / rcz + 20, yb = rcy + (h - OY) / rcz + 40;
    const stepX = Math.max(6, 9 / rcz);
    g.beginPath(); g.moveTo(x0, yb);
    for (let x = x0; x <= x1 + stepX; x += stepX) g.lineTo(x, groundY(x));
    g.lineTo(x1 + stepX, yb); g.closePath();
    if (!dirtPattern) dirtPattern = g.createPattern(dirtTile, 'repeat');
    g.fillStyle = dirtPattern; g.fill();
    g.beginPath();
    for (let x = x0; x <= x1 + stepX; x += stepX) { const y = groundY(x); if (x === x0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.strokeStyle = '#16a34a'; g.lineWidth = 9; g.lineJoin = 'round'; g.stroke();
    g.strokeStyle = '#4ade80'; g.lineWidth = 3; g.stroke();
    // mesafe bayrakları (her 50 m) ve rekor çizgisi
    const m0 = Math.ceil(distM(x0) / 50) * 50;
    g.font = '900 12px Outfit, sans-serif'; g.textAlign = 'center';
    for (let m = Math.max(50, m0); START_X + m * PX_PER_M < x1; m += 50) {
      const fx = START_X + m * PX_PER_M, fy = groundY(fx);
      g.strokeStyle = '#e2e8f0'; g.lineWidth = 2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 46); g.stroke();
      g.fillStyle = m % 100 ? '#f8fafc' : '#ef4444'; g.fillRect(fx, fy - 46, 22, 13);
      g.fillStyle = '#0f172a'; g.fillText(`${m}`, fx + 11, fy - 36);
    }
    if (best > 0) {
      const rx = START_X + best * PX_PER_M;
      if (rx > x0 && rx < x1) {
        const ry = groundY(rx);
        g.strokeStyle = '#facc15'; g.lineWidth = 3; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx, ry - 80); g.stroke();
        g.fillStyle = '#facc15'; g.fillText('🏆 REKOR', rx, ry - 86);
      }
    }
    g.textAlign = 'left';
    // yakıt bidonları
    for (const cn of cans) {
      if (cn.got || cn.x < x0 || cn.x > x1) continue;
      const bob = Math.sin(t * 3 + cn.x) * 3;
      g.fillStyle = '#dc2626'; Gfx.rrect(g, cn.x - 11, cn.y - 14 + bob, 22, 28, 4); g.fill();
      g.fillStyle = '#fef2f2'; g.fillRect(cn.x - 7, cn.y - 4 + bob, 14, 3);
      g.fillStyle = '#7f1d1d'; g.fillRect(cn.x + 3, cn.y - 19 + bob, 6, 6);
      g.font = '900 9px Outfit, sans-serif'; g.fillStyle = '#fff'; g.fillText('FUEL', cn.x - 10, cn.y + 9 + bob);
    }
    // altınlar
    for (const co of coinsArr) {
      if (co.got || co.x < x0 || co.x > x1) continue;
      const sq = Math.abs(Math.cos(t * 4 + co.x * 0.05));
      const r = co.v > 1 ? 12 : 9;
      g.fillStyle = co.v > 1 ? '#f59e0b' : '#facc15';
      g.beginPath(); g.ellipse(co.x, co.y, r * Math.max(0.25, sq), r, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#a16207'; g.lineWidth = 1.5; g.stroke();
    }
    // parçacıklar (toprak / duman / alev)
    for (const p of parts) {
      if (!p.on) continue;
      g.globalAlpha = Math.min(1, p.life / p.max * 1.5);
      g.fillStyle = p.col;
      if (p.kind === 0) g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      else { g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;
    // süspansiyon yayları + amortisör (tekerlek ile bağlantı noktası arası)
    const cc = Math.cos(ba), ss = Math.sin(ba);
    const wpos = wheels.map((wh) => ({ x: lerp(wh.px, wh.x, k), y: lerp(wh.py, wh.y, k), r: lerp(wh.prot, wh.rot, k), ax: bx + wh.lx * cc - wh.ly * ss, ay: by + wh.lx * ss + wh.ly * cc }));
    g.lineCap = 'round';
    for (const p of wpos) {
      g.strokeStyle = '#64748b'; g.lineWidth = 5; g.beginPath(); g.moveTo(p.ax, p.ay); g.lineTo(lerp(p.ax, p.x, 0.45), lerp(p.ay, p.y, 0.45)); g.stroke();
      g.strokeStyle = '#facc15'; g.lineWidth = 2.2; spring(g, p.ax, p.ay, p.x, p.y, 4, 4.5);
    }
    for (const p of wpos) drawWheel(g, p.x, p.y, p.r);
    // gövde
    g.save(); g.translate(bx, by); g.rotate(ba); drawChassis(g); g.restore();
    // kasklı kafa (yaylı boyun)
    const hp = bodyPoint(V.head.x, V.head.y);
    const hx = hp.x - (body.x - bx) + neck.ox, hy = hp.y - (body.y - by) + neck.oy;
    const nb = { x: bx + (V.head.x) * cc - (V.head.y + 10) * ss, y: by + (V.head.x) * ss + (V.head.y + 10) * cc };
    g.strokeStyle = '#94a3b8'; g.lineWidth = 3; g.beginPath(); g.moveTo(nb.x, nb.y); g.lineTo(hx, hy); g.stroke();
    g.fillStyle = V.col.helmet; g.beginPath(); g.arc(hx, hy, HEAD_R, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(hx + 3 * cc, hy + 3 * ss - 1, HEAD_R * 0.55, ba - 0.9, ba + 0.9); g.lineTo(hx, hy); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(hx - 3, hy - 4, 2.5, 0, Math.PI * 2); g.fill();
    g.restore();

    // 5) Ekran HUD: yakıt, devir, mesafe, pedallar
    drawHud(g, w, h);
  }

  function drawHud(g, w, h) {
    const f = fuel / V.fuel, low = f < 0.22;
    const fw = Math.min(112, w * 0.3); // yakıt paneli (ortadaki mesafe sayacıyla çakışmaz)
    g.fillStyle = 'rgba(8,12,28,0.72)'; Gfx.rrect(g, 8, 8, fw, 34, 10); g.fill();
    g.font = '900 11px Outfit, sans-serif'; g.fillStyle = '#e2e8f0'; g.textBaseline = 'middle';
    g.fillText('⛽', 14, 25);
    const bw = fw - 32;
    g.fillStyle = '#1e293b'; Gfx.rrect(g, 32, 19, bw, 12, 6); g.fill();
    if (!(low && Math.floor(t * 4) % 2)) {
      g.fillStyle = low ? '#ef4444' : f < 0.5 ? '#f59e0b' : '#22c55e';
      Gfx.rrect(g, 32, 19, Math.max(4, bw * f), 12, 6); g.fill();
    }
    // devir göstergesi (yay + ibre)
    const gx = w - 40, gy = 42, gr = 26;
    g.fillStyle = 'rgba(8,12,28,0.72)'; g.beginPath(); g.arc(gx, gy, gr + 6, Math.PI, 0); g.lineTo(gx + gr + 6, gy + 8); g.lineTo(gx - gr - 6, gy + 8); g.closePath(); g.fill();
    g.lineWidth = 5; g.lineCap = 'butt';
    g.strokeStyle = '#334155'; g.beginPath(); g.arc(gx, gy, gr, Math.PI, 0); g.stroke();
    g.strokeStyle = '#ef4444'; g.beginPath(); g.arc(gx, gy, gr, Math.PI * 1.8, 0); g.stroke();
    const na = Math.PI + Math.PI * Math.min(1, rpm);
    g.strokeStyle = '#f8fafc'; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + Math.cos(na) * (gr - 4), gy + Math.sin(na) * (gr - 4)); g.stroke();
    g.fillStyle = '#94a3b8'; g.font = '800 8px Outfit, sans-serif'; g.textAlign = 'center'; g.fillText('RPM', gx, gy + 3);
    // mesafe sayacı
    const m = Math.floor(distM(maxX));
    g.font = '900 18px Outfit, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(7,10,22,0.85)';
    g.strokeText(`${m} m`, w / 2, 24); g.fillStyle = '#f8fafc'; g.fillText(`${m} m`, w / 2, 24);
    if (best > 0) { g.font = '800 10px Outfit, sans-serif'; g.fillStyle = '#fde68a'; g.fillText(`🏆 ${best} m`, w / 2, 42); }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    // pedallar (sol alt: FREN, sağ alt: GAZ)
    const pw = Math.min(104, w * 0.26), ph = pw * 1.2, py = h - ph - 14;
    pedal(g, 14, py, pw, ph, 'FREN', '#ef4444', brakeIn);
    pedal(g, w - pw - 14, py, pw, ph, 'GAZ', '#22c55e', gasIn && fuel > 0);
  }
  function pedal(g, x, y, w, h, label, col, on) {
    g.globalAlpha = on ? 0.95 : 0.55;
    g.fillStyle = 'rgba(15,23,42,0.85)'; Gfx.rrect(g, x, y + (on ? 4 : 0), w, h, 16); g.fill();
    g.lineWidth = 3; g.strokeStyle = col; g.stroke();
    g.fillStyle = col; g.globalAlpha = on ? 0.55 : 0.22;
    for (let i = 0; i < 4; i++) g.fillRect(x + 12, y + (on ? 4 : 0) + 14 + i * (h - 36) / 3.2, w - 24, 6);
    g.globalAlpha = 1;
    g.font = '900 14px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f8fafc'; g.fillText(label, x + w / 2, y + h - 16 + (on ? 4 : 0));
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }

  /* ---------------- Oyun nesnesi ---------------- */
  let lastHudM = -1, lastHudC = -1;
  const game = {
    ownParticles: true,
    continueTitle: '', continueIcon: '',
    update(dt) {
      if (ended) return;
      acc += dt;
      let n = 0;
      while (acc >= STEP && n < 8) {
        savePrev();
        step(STEP);
        acc -= STEP; n++;
        if (ended) return;
      }
      if (acc > STEP) acc = STEP; // aşırı gecikmede birikimi sınırla
      const m = Math.floor(distM(maxX));
      if (m !== lastHudM || coins !== lastHudC) {
        lastHudM = m; lastHudC = coins;
        setHudText('hudStat1', `📏 ${m} m`);
        setHudText('hudStat2', `🪙 ${coins}`);
        Run.setScore(score());
      }
      AudioManager.setIntensity(Math.min(1, rpm));
    },
    draw,
    onKeyDown() {},
    // Reklamla devam: kasa doğrulur, depo en az %60, kısa dokunulmazlık
    revive() {
      ended = false; crashedFlag = false; noFuelT = 0; fuelOutT = 0;
      fuel = V.fuel; lowFuelWarned = false; // reklamla devam: tam depo
      placeCar(body.x + 30, 0);
      headImmune = 3; // + Run kalkanı (3 sn) ve mıknatıs adui'den gelir
      acc = 0;
    },
    /** v1.6.1 🎬 Süper Başlangıç: ilk 300 m turbo (tork x1.6, azami hız x1.35) + sınırsız yakıt. */
    superStart() {
      if (ended || distM(maxX) >= SUPER_M) return false;
      turbo = true; fuel = V.fuel;
      return true;
    },
    destroy() {
      // Test sürüşü: tur bitince kayıtlı araca dönülür; "Tekrar Oyna" kilitli aracı yeniden açmaz
      if (testDrive && !tdCleared) {
        tdCleared = true;
        clearTestDrive();
        if (state.lastMode === 'apex' && state.lastOpts) state.lastOpts = {};
        showToast(`🏁 Test sürüşü bitti — ${getVehicle(apexState().vehicle).name} aracına dönüldü`);
      }
      // Tur istatistikleri (devam teklifi reddedildiğinde / menüye çıkışta bir kez)
      if (recorded) return;
      recorded = true;
      const a = apexState(), m = Math.floor(distM(maxX));
      a.runs++; a.totalDist += m; a.flips += flipsTotal;
      a.bestDist = Math.max(a.bestDist || 0, m);
      a.bestByVehicle[V.id] = Math.max(Number(a.bestByVehicle[V.id]) || 0, m);
    },
    // ---- test kancaları ----
    __state() {
      return { x: body.x, y: body.y, vx: body.vx, vy: body.vy, a: body.a, w: body.w, dist: distM(maxX), fuel, fuelMax: V.fuel, coins, flips: flipsTotal,
        airT, rpm, ended, endReason, contact: wheels.map((wh) => wh.contact), comp: wheels.map((wh) => +wh.comp.toFixed(2)), spin: wheels.map((wh) => wh.s),
        stats: { ...stats }, vehicle: V.id, testDrive, turbo, torque: V.torque, mu: V.mu, zoom: cam.z, steps: stats.steps, score: score(), crashed: crashedFlag,
        headY: headPos().y, groundAtHead: groundY(headPos().x) };
    },
    __input(gas, brake) { forced = gas == null ? null : { gas: !!gas, brake: !!brake }; },
    __setBody(o) { Object.assign(body, o); for (const wh of wheels) { const an = anchorOf(wh); wh.x = an.ax + an.dx * V.rest; wh.y = an.ay + an.dy * V.rest; wh.vx = body.vx; wh.vy = body.vy; } savePrev(); },
    __fuel(v) { fuel = v; },
    __flipTest() { placeCar(body.x, 0); body.y -= 420; for (const wh of wheels) wh.y -= 420; body.vy = -380; body.w = -6.8; savePrev(); },
    __crashTest(noShield = true) { noAbsorb = !!noShield; headImmune = 0; placeCar(body.x, Math.PI); },
    __groundY: groundY,
    __canNear() { const x = body.x + 120; cans.push({ x, y: groundY(x) - 26, got: false }); return x; }
  };
  let recorded = false, tdCleared = false;
  return game;
}
