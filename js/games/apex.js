/* SnapArcade AI — games/apex.js
 * Oyun 5: APEX CLIMB — Hill Climb tarzı fizik tabanlı arazi yarışı (v1.7.0: 5 etap + bitiş çizgisi).
 *
 * v2.1.0 PERFORMANS (Android WebView; darboğaz piksel dolumuydu, JS değil):
 *   - Gökyüzü + parallax yalnız görünür zeminin üstüne boyanır; katmanlar tuval DPR'ında üretilip cihaz pikseline
 *     hizalı 1:1 kopyalanır (yeniden örnekleme yok).
 *   - Arazi: zemin örnekleri karede bir kez; Yüksek dışı modlarda desen yerine tek renk bant + seyrek dünya-sabit doku,
 *     toprak/kaya üst üste boyanmaz. Yüksek (+ masaüstü Otomatik) v2.0.0 desenli araziyi korur.
 *   - Sprite / kadran / pedal çözünürlüğü tuvalin etkin DPR'ına göre (cihaz 2.75x iken 2.8x sprite yok).
 *   - Ortam parçacığı kalite oranıyla sınırlı (Düşük %25); tekerlek sıçraması etkilenmez. Düşükte far huzmesi /
 *     dekor / ekstra ışık halkası yok. Gölgelerde save/restore + rgba dizgisi yok.
 *   - HUD değerleri (hız, devir, mesafe, ilerleme, yakıt mesafesi) ve DOM HUD ≤ 12 Hz, yalnız değer değişince.
 *   - Motor sesi girdisi tek nesne; AudioParam güncellemesi engine-sound.js'de ≤ 25 Hz.
 *
 * FİZİK (sabit adım dt = 1/60, ekran yenileme hızından bağımsız):
 *   Motor her karede değişken süre verir (en fazla 0.05 sn); oyun bunu kendi biriktiricisinde 1/60 sn'lik
 *   SABİT adımlara böler, çizimde iki fizik durumu arasında enterpolasyon yapar.
 *   - Gövde: katı cisim (konum, hız, açı, açısal hız, eylemsizlik momenti)
 *   - Tekerlekler: ayrı kütleler; gövdeye süspansiyon ekseni boyunca YAY + AMORTİSÖR ile bağlı,
 *     eksene dik darbe kısıtı, sıkışma/uzama sınırında tampon. Yarıçap TEK kaynak: V.r (Lastik Ebatı yükseltmesi)
 *   - Zemin: deterministik değer gürültüsü; etap sonunda düzleşir (bitiş kemeri)
 *   - Havada: Gaz = arkaya yatır, Fren = öne yatır; takla sayımı + iniş kombosu
 *   - Kaza: kask dairesi / tavan noktaları zemine değerse ya da araç 120°–180° ters konumda ~0.8 sn sıkışırsa
 *     "Sürücü Düştü / Ters Takla Kazası": kısa hitstop + yavaş çekim + sarsıntı + kıvılcım + sürücü sarsılması
 *   - Başlangıç bariyeri: araç başlangıç gerisine sınırsız gidemez
 * YAKIT: bidon aralığı araç deposu ve etaba göre ~145–195 m; yakıt %30 altında sonraki bidon öne çekilir,
 *   %70 üstünde seyrekleşir. %30 altında yanıp sönen uyarı + "{i:fuel-pump} 42m" yön oku.
 * GÖRÜNÜM: etap temalı gökyüzü + 2 parallax katmanı (bir kez offscreen çizilir), dokulu arazi deseni (etap başına
 *   bir kez), görünür alanla sınırlı dekor/hava parçacıkları (viewport culling), sabit parçacık havuzu.
 *   shadowBlur yok; karede degrade/desen üretilmez; döngüde dizi/nesne tahsisi yok.
 * v1.8.0 GÖRSEL/SES/GÖSTERGE: araç gövdeleri, tekerlekler, pedallar, kadranlar ve yol dokuları apex-art.js'de BİR KEZ
 *   offscreen çizilir (metalik degrade, cam yansıması, far/stop, tampon, egzoz; dişli lastik, jant, bijon, fren diski).
 *   Karede: amortisör pistonu + yay sarmalı (gerçek sıkışma), zemine oturan dinamik gölge, eklemli kasklı sürücü
 *   (gazda arkaya, frende öne yatar; havada/kazada başı sarsılır), far huzmesi, stop lambası, egzoz alevi, kalkış boostu,
 *   etap ortam parçacıkları (polen/toz/kar/köz/yıldız) + zemine uygun sıçrama — hepsi aynı sabit havuzdan.
 *   Ses: core/engine-sound.js (devir + gaz yüküne bağlı prosedürel motor; araç sınıfına göre tını) + sürüş efektleri.
 *   HUD: ikiz kadran (RPM + km/h, yaylı ibre, dijital hız, TURBO), ince etap ilerleme çubuğu (araç noktası + bayrak),
 *   akrobasi rozetleri (HAVA SÜRESİ / ÖN-ARKA TAKLA / TEMİZ İNİŞ) + küçük altın bonusu.
 */
import { AudioManager } from '../core/audio-manager.js';
import { Gfx, activePointers, bindCanvasTouch, canvasCss, gfxLevel, isMobileDevice, keys, setHudText, uiInsets } from '../core/engine.js';
import { Juice } from '../core/juice.js';
import { Run } from '../core/run.js';
import { state } from '../core/state.js';
import { finishGame, showToast } from '../ui/ui.js';
import { showStageClear } from '../ui/rewardui.js';
import { createEngineSound, fx as driveFx } from '../core/engine-sound.js';
import { GA0, GA1, avgColor, buildCar, buildGaugeFace, buildPedal, buildRoad, buildWheel, spriteScale } from './apex-art.js';
import {
  CAGE_CHARGES, NITRO_ACCEL_CAP, NITRO_CAP, NITRO_PUSH_CAP, NITRO_REFILL, cageImmune, cagePush, nitroAccel, nitroTorque,
  APEX_BIOMES, CAVE_CLEARANCE, ENDLESS_BIOME_M, ENDLESS_KM_BONUS, PX_PER_M, apexState, claimDaily, clearTestDrive, fuelGapM, getStage, getVehicle,
  recordEndless, recordStageClear, setLastApexOutcome, tunedVehicle
} from '../config/apex.js';
import { APEX_DIFF } from '../config/difficulty.js';
import { SURF_ICE, SURF_MUD, SURF_SAND, createEndlessTerrain, createStageTerrain } from './apex-terrain.js';
import { GHOST_HZ, createGhostRecorder, loadGhost, saveGhost } from '../core/apex-ghost.js';
import { drawText, iconIdsIn, measureIconText, prewarmIconStamps } from '../ui/icons.js';
import { getLang, translateTokens } from '../core/i18n.js';

export const APEX_STEP = 1 / 60;
/** v2.1.0 katman profili (yalnız test/teşhis; kapalıyken maliyet tek boolean kontrolü).
 *  flush: her bölüm sonunda tuvali boşaltır (getImageData 1 px) — rasterleme süresi bölüme yazılır. */
export const APEX_PROF = { on: false, flush: false, ms: Object.create(null), frames: 0 };
let profT = 0, profG = null;
function prof(name) {
  if (!APEX_PROF.on) return;
  if (APEX_PROF.flush && profG) profG.getImageData(0, 0, 1, 1);
  const now = performance.now();
  if (name) APEX_PROF.ms[name] = (APEX_PROF.ms[name] || 0) + (now - profT);
  profT = now;
}
/** Son tur sonucu (bitiş anı): { reason, dist, coins, flips, score, stage, ... } — test ve hata ayıklama için */
export let apexLast = null;
export const CRASH_SLOW_S = 0.55;    // kaza yavaş çekimi (gerçek süre)
export const INVERT_LIMIT_S = 0.8;   // 120°–180° ters sıkışma süresi
export const LOW_FUEL = 0.3;         // düşük yakıt eşiği
export const PX_KMH = 3.6 / PX_PER_M; // px/sn -> km/h
export const BADGE_S = 1.6;          // akrobasi rozeti ekranda kalma süresi

export function createApexGame(W, H, opts = {}) {
  const STEP = APEX_STEP;
  const V = tunedVehicle(opts.vehicle || apexState().vehicle);
  // v2.2.0 Sonsuz Mod: değişken "etap" nesnesi (biyom değişince tema/tutuş/yerçekimi güncellenir), bitiş yok
  const ENDLESS = !!opts.endless;
  const DAILY = !!opts.daily && !ENDLESS;
  const STAGE = ENDLESS ? { ...getStage(1), id: 0, len: Infinity, name: 'Sonsuz Mod', endless: true } : getStage(opts.stage ?? apexState().stage);
  const testDrive = !!opts.testDrive; // v1.6.1: kilitli araçla 1 tur (kayıtlı araç değişmez)
  const SUPER_M = 300;               // v1.6.1 "Süper Başlangıç": ilk 300 m turbo + sınırsız yakıt
  let turbo = false;
  let G = 620 * V.grav * STAGE.grav;
  // v2.3.0: Kar Kızağı Karlı Dağ'da ek tutuş (snowK)
  const muOf = () => V.mu * STAGE.mu * (STAGE.key === 'snow' ? (V.snowK || 1) : 1);
  let MU = muOf();                   // Karlı Dağ: kaygan (Sonsuz Modda biyomla değişir)
  // v2.2.0 yüzey: buzda tutuş %42 (alt sınır 0.32 -> fren/kontrol kalır); çamur/kum viskoz direnç (hızla orantılı,
  // 0 hızda kuvvet 0 -> araç kalıcı kilitlenmez). Büyük lastik direnci azaltır: (17 / r)^2.
  const ICE_MU_K = 0.42, ICE_MU_MIN = 0.32;
  const tireK = Math.pow(17 / V.r, 2);
  const MUD_DRAG = 5.2 * tireK * (V.mudK || 1), SAND_DRAG = 1.2 * tireK * (V.mudK || 1); // 6x6 / tank: mudK
  const I = V.M * (V.cw * V.cw + V.ch * V.ch) / 12;
  const Iw = 0.5 * V.m * V.r * V.r;
  const K = V.k * V.M, C = V.c * V.M;
  const MIN_L = V.rest - V.up, MAX_L = V.rest + V.down;
  const S_MAX = V.top / V.r;
  const HEAD_R = 9;
  const best = Math.max(Number(apexState().bestByVehicle?.[V.id]) || 0, 0);
  const stageBest = ENDLESS ? Math.max(0, Number(apexState().endless?.best) || 0) : Math.min(STAGE.len, Math.max(0, Number(apexState().stageBest?.[String(STAGE.id)]) || 0));

  /* ---------------- Arazi: v2.2.0 yükseklik alanı (apex-terrain.js), etap sonunda düzleşir ---------------- */
  const seed = opts.seed ?? Math.floor(Math.random() * 100000);
  const hash = (i) => { const s = Math.sin(i * 127.1 + seed * 0.731) * 43758.5453; return s - Math.floor(s); };
  const START_X = 140, FLAT = 420;
  const BARRIER_X = START_X - 90;                       // görünmez başlangıç bariyeri (görsel direk)
  const FINISH_X = ENDLESS ? Infinity : START_X + STAGE.len * PX_PER_M;
  const biomeParams = (b, seg) => { const st = getStage(b * 5 + 1 + Math.min(4, Math.floor(seg / 8))); return { amp: st.amp, rhythm: st.rhythm, mech: st.mech }; };
  const TER = ENDLESS
    ? createEndlessTerrain(seed, { startX: START_X, flat: FLAT, pxm: PX_PER_M, biomeM: ENDLESS_BIOME_M, biomeCount: APEX_BIOMES.length, biomeParams })
    : createStageTerrain(STAGE, seed, { startX: START_X, finishX: FINISH_X, flat: FLAT, clearance: CAVE_CLEARANCE });
  const terrainY = (x) => TER.y(x);
  // Köprü güvertesi (Şantiye): sağlam tahtanın üstünde fizik yüzeyi = güverte (+ esneme), düşen tahtada çukur zemini
  const BR = TER.bridges;
  const bridgeAt = (x) => { for (let j = 0; j < BR.length; j++) { const b = BR[j]; if (x >= b.x0 && x <= b.x1) return b; } return null; };
  const deckSag = { x: [0, 0], k: [0, 0] };
  /** Fizik yüzeyi. yRef (sorgulanan nokta y'si) verilirse: güvertenin ALTINDAKİ nokta (çukura düşmüş araç) güverteye
   *  "ışınlanmaz" — çukur zemini döner; sağlam tahtalar aşağıdan geçilen bir tavan gibi davranıp aracı sıkıştırmaz. */
  function groundY(x, yRef) {
    if (BR.length) {
      const b = bridgeAt(x);
      if (b && !(yRef > b.deckY + 6)) {
        const j = Math.min(b.n - 1, Math.floor((x - b.x0) / b.pw));
        if (b.state[j] === 0) {
          let sag = 0;
          for (let q = 0; q < 2; q++) if (deckSag.k[q] > 0) sag = Math.max(sag, deckSag.k[q] * Math.max(0, 1 - Math.abs(x - deckSag.x[q]) / 70));
          return b.deckY + sag;
        }
      }
    }
    return TER.y(x);
  }
  /** Çöken köprü: esneme (temas eden tekerleğin altındaki tahta çöker gibi iner), araç geçtikten sonra arkadan düşen tahtalar. */
  let creakT = 0;
  const onBridge = [false, false];
  function updateBridges(dt) {
    for (let q = 0; q < 2; q++) {
      const wh = wheels[q], b = wh.contact ? bridgeAt(wh.x) : null;
      deckSag.x[q] = wh.x;
      deckSag.k[q] += ((b ? 4 + 3 * V.M : 0) - deckSag.k[q]) * Math.min(1, dt * 10);
      if (b && !onBridge[q] && creakT <= 0) { driveFx('creak'); creakT = 0.7; }
      onBridge[q] = !!b;
    }
    creakT -= dt; bridgeFxT -= dt;
    const rear = Math.min(wheels[0].x, wheels[1].x) - V.r - 30;
    for (let i = 0; i < BR.length; i++) {
      const b = BR[i];
      if (b.done >= b.n) continue;
      for (let j = 0; j < b.n; j++) {
        if (b.state[j] === 0) {
          const pr = b.x0 + (j + 1) * b.pw;
          if (pr < rear && maxX > pr + 40) { b.state[j] = 1; b.fall[j] = 0; b.vy[j] = 0; stats.planksFallen++; if (bridgeFxT <= 0) { driveFx('collapse'); bridgeFxT = 0.3; } }
        } else if (b.state[j] === 1) {
          b.vy[j] += G * dt; b.fall[j] += b.vy[j] * dt;
          if (b.fall[j] > 420) { b.state[j] = 2; b.done++; }
        }
      }
    }
  }
  /** Sonsuz Mod biyom geçişi: tema / tutuş / yerçekimi / yakıt; önbellekler yeniden üretilir (500 m'de bir, kare dışı). */
  function applyBiome(b, announce) {
    biomeNow = b;
    const seg = Math.floor(Math.max(0, distM(body.x)) / ENDLESS_BIOME_M);
    const st = getStage(b * 5 + 1 + Math.min(4, Math.floor(seg / 8)));
    Object.assign(STAGE, { key: st.key, icon: st.icon, biomeName: st.biomeName, mech: st.mech, surf: st.surf, sky: st.sky, far: st.far, caps: st.caps,
      mid: st.mid, midCol: st.midCol, dirt: st.dirt, top: st.top, deco: st.deco, weather: st.weather, mu: st.mu, burn: st.burn, grav: st.grav, biome: b, k: st.k, tod: st.tod });
    MU = muOf(); G = 620 * V.grav * STAGE.grav;
    themeColors();
    if (road) refreshTheme();
    if (announce) {
      Juice.text(W / 2, H * 0.3, `${st.icon} ${st.biomeName}`, { color: '#fde68a', size: 18, life: 1.6, force: true });
      AudioManager.sfx('combo', { pitch: 1.2 });
    }
  }
  const slopeAt = (x, yRef) => (groundY(x + 1.5, yRef) - groundY(x - 1.5, yRef)) / 3;
  const distM = (x) => Math.max(0, (x - START_X) / PX_PER_M);

  /* ---------------- Araç durumu (tahsis yok: karalama nesneleri) ---------------- */
  const body = { x: START_X, y: 0, vx: 0, vy: 0, a: 0, w: 0, px: 0, py: 0, pa: 0 };
  const mkWheel = (lx) => ({ lx, ly: V.ch * 0.32, x: 0, y: 0, vx: 0, vy: 0, s: 0, rot: 0, prot: 0, px: 0, py: 0, contact: false, comp: 0, slip: 0, load: 0 });
  const wheels = [mkWheel(-V.wb / 2), mkWheel(V.wb / 2)];
  const neck = { ox: 0, oy: 0, vx: 0, vy: 0 };
  const AN = { ax: 0, ay: 0, rx: 0, ry: 0, dx: 0, dy: 0 }, AN2 = { ax: 0, ay: 0, rx: 0, ry: 0, dx: 0, dy: 0 };
  const BP = { x: 0, y: 0, rx: 0, ry: 0 }, HP = { x: 0, y: 0 };
  // Çarpışma noktaları (gövde yerel): 4 köşe + üst orta + 2 tavan noktası (kask/tavan kutusu)
  const ROOF_Y = -V.ch / 2 - V.roof;
  const CPTS = [
    [-V.cw / 2, -V.ch / 2, 0], [V.cw / 2, -V.ch / 2, 0], [-V.cw / 2, V.ch / 2, 0], [V.cw / 2, V.ch / 2, 0], [0, -V.ch / 2 - 6, 0],
    [-V.cw / 2 + 10, ROOF_Y, 1], [V.cw / 2 - 14, ROOF_Y, 1]
  ];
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
  // v2.4.2 kör tam gaz: kesintisiz gaz süresi + tepe kalkışında motor tepkisi (bir kez)
  let gasHoldT = 0, launchKicked = false;
  const LAUNCH_KICK = 7, KICK_HOLD = 0.45, KICK_V0 = 220, KICK_V1 = 500;
  let invertT = 0, crashing = null, crashT = 0, finished = false, barrierHits = 0, testNoHead = false;
  const stats = { steps: 0, maxComp: 0, minComp: 99, flips: 0, landings: 0, cans: 0, cansSpawned: 0, maxAngle: 0, ceilHits: 0, superCans: 0, planksFallen: 0, ramps: 0, kmBonus: 0, launchKicks: 0 };
  let superT = 0, surfNow = 0, surfFxT = 0, bridgeFxT = 0, rampIdx = 0, biomeNow = 0, kmPaid = 0;
  // v2.3.0 Takla Kafesi (şarj) + Nitro (depo, sn). Yeniden başlamada yeni oyun nesnesi -> yenilenir.
  const CAGE_LV = V.levels?.rollCage || 0, NITRO_LV = V.levels?.nitro || 0;
  const CAGE_MAX = CAGE_CHARGES[CAGE_LV] || 0, NITRO_MAX = NITRO_CAP[NITRO_LV] || 0;
  let cage = CAGE_MAX, cageFlash = 0, nitro = NITRO_MAX, nitroOn = false, nitroIn = false, nitroFxT = 0, nitroWas = false;
  stats.cageUsed = 0; stats.nitroTime = 0; stats.nitroRefill = 0;
  // v1.8.0 sürüş hissi: sürücü eğimi, kalkış boostu, hız ibresi (yaylı), pedal çökmesi, akrobasi rozetleri
  let lean = 0, boostT = 0, prevGasIn = false, fwdNow = 0, loadS = 0, ambT = 0;
  let kmhNeedle = 0, kmhVel = 0, rpmNeedle = 0.12;
  const pedK = [0, 0];               // [FREN, GAZ] basılma animasyonu 0..1
  const BADGE_N = 3;
  const badges = Array.from({ length: BADGE_N }, () => ({ on: false, t: 0, txt: '', sub: '', col: '#fff' }));
  let badgeIdx = 0, badgeCount = 0, badgeGold = 0, lastBadge = '';
  function badge(txt, sub, col) {
    const b = badges[badgeIdx]; badgeIdx = (badgeIdx + 1) % BADGE_N;
    if (getLang() === 'en') { txt = translateTokens(txt); sub = translateTokens(sub); } // v2.8.1: olay anında
    b.on = true; b.t = 0; b.txt = txt; b.sub = sub; b.col = col;
    badgeCount++; lastBadge = txt;
  }
  const eng = createEngineSound(V.id);  // prosedürel motor sesi (ilk güncellemede başlar)
  // v2.2.0 Hayalet Araç: bu etaptaki en iyi sürüşün (sıkıştırılmış) yeniden oynatması + bu sürüşün kaydı
  const ghostRec = ENDLESS ? null : createGhostRecorder();
  const ghost = ENDLESS || opts.noGhost ? null : loadGhost(STAGE.id);
  let ghostSaved = false;
  function finalizeGhost(reason) {
    if (!ghostRec || ghostSaved) return;
    ghostSaved = true; ghostRec.stop();
    try { saveGhost(STAGE.id, ghostRec, { dist: distM(maxX), finished: reason === 'finish', time: t, v: V.id }); } catch (e) { /* hayalet kaydı ana oyunu asla durdurmaz */ }
  }
  let SURF = STAGE.surf || 'grass';   // biyom zemini (sıçrama türü); buz/çamur yamasında yama türü
  placeCar(START_X);
  cam.x = cam.px = body.x; cam.y = cam.py = body.y;
  Juice.text(W / 2, H * 0.3, ENDLESS ? `{i:gi-infinity} Sonsuz Mod • her ${ENDLESS_BIOME_M} m yeni biyom` : `${DAILY ? '{i:calendar} Günün Etabı • ' : ''}${STAGE.icon} Etap ${STAGE.id}: ${STAGE.name} • ${STAGE.len} m`, { color: '#fde68a', size: 16, force: true });

  /* ---------------- Yakıt bidonları (dinamik) ve altınlar ---------------- */
  const cans = [], coinsArr = [];
  // v2.5.1 altın / bidon nesne havuzu: geride kalanlar budanınca serbest listeye döner, yeni doğanlar oradan alınır (GC yok)
  const coinFree = [], canFree = [];
  const takeCoin = (x, y, v) => { const o = coinFree.pop() || { x: 0, y: 0, v: 1, got: false }; o.x = x; o.y = y; o.v = v; o.got = false; return o; };
  const takeCan = (x, y, m, sup) => { const o = canFree.pop() || { x: 0, y: 0, got: false, m: 0, sup: false }; o.x = x; o.y = y; o.got = false; o.m = m; o.sup = !!sup; return o; };
  const GAP = fuelGapM(V.fuel, STAGE.id);   // temel aralık (m)
  let lastCanM = 0, nextCanM = GAP, nextCoinX = START_X + 380, lastSuperM = 0;
  const gapFactor = (f) => (f < LOW_FUEL ? 0.78 : f > 0.7 ? 1.18 : 1);
  function planNextCan() {
    // Kalan yakıta duyarlı: henüz doğmamış sonraki bidonun yeri her adım yeniden hesaplanır
    // taban: aracın ~22 m önü (ekran dışında doğar, üretim ufku ~25 m) — gecikmiş bidon hemen önde belirir
    nextCanM = Math.max(lastCanM + GAP * gapFactor(fuel / V.fuel), distM(body.x) + 22);
  }
  function generateAhead(toX) {
    planNextCan();
    while (START_X + nextCanM * PX_PER_M < toX && nextCanM < STAGE.len - 40) {
      // v2.2.0: bidon rampa / krater / köprü / tünel üstüne düşmez (havada üstünden atlanıp kaçırılmasın) -> özellik sonrasına kayar
      const fx = featureEnd(START_X + nextCanM * PX_PER_M);
      if (fx > 0) nextCanM = Math.max(nextCanM, (fx - START_X) / PX_PER_M);
      if (nextCanM >= STAGE.len - 40) break;
      const x = START_X + nextCanM * PX_PER_M;
      // v2.2.0 Süper Yakıt: nadir altın bidon (~%14, en az 350 m arayla) — depo %100 + kısa itiş
      const sup = nextCanM - lastSuperM > 350 && hash(nextCanM * 0.37 + 5.1) > 0.86;
      if (sup) lastSuperM = nextCanM;
      cans.push(takeCan(x, groundY(x) - 26, nextCanM, sup));
      stats.cansSpawned++;
      lastCanM = nextCanM;
      nextCanM = lastCanM + GAP * gapFactor(fuel / V.fuel);
    }
    while (nextCoinX < toX && nextCoinX < FINISH_X - 400) {
      const n = 4 + Math.floor(hash(nextCoinX * 0.13) * 3), big = hash(nextCoinX * 0.71) > 0.86;
      for (let i = 0; i < n; i++) {
        const x = nextCoinX + i * 30;
        coinsArr.push(takeCoin(x, groundY(x) - 40, big && i === Math.floor(n / 2) ? 5 : 1));
      }
      nextCoinX += 700 + hash(nextCoinX) * 600;
    }
  }
  /** x bir özelliğin (rampa, krater, köprü, tünel) içindeyse özelliğin bitişi + 160 px, değilse 0. */
  function featureEnd(x) {
    const L = [TER.ramps, TER.craters, TER.bridges];
    for (let q = 0; q < L.length; q++) { const A = L[q]; for (let i = 0; i < A.length; i++) { const f = A[i]; if (f.x1 !== undefined && f.code === undefined && x > f.x0 - 120 && x < f.x1 + 160) return f.x1 + 160; } }
    return 0;
  }
  /** Sonraki bidona kalan mesafe (m): doğmuş en yakın bidon, yoksa planlanan. */
  function nextCanDist() {
    let best = Infinity;
    for (let i = 0; i < cans.length; i++) { const cn = cans[i]; if (!cn.got && cn.x > body.x - 20) best = Math.min(best, (cn.x - body.x) / PX_PER_M); }
    const dm = distM(body.x);
    if (best === Infinity && nextCanM < STAGE.len - 40 && nextCanM > dm) best = nextCanM - dm;
    return best === Infinity ? -1 : Math.max(1, best); // -1: bitişe kadar bidon yok
  }

  // v2.5.1 etiket önbellekleri (çizimde şablon dize üretilmez)
  const SIGN_LEFT = [200, 100], SIGN_TXT = ['200 m', '100 m'];
  const FLAG_TXT = [];
  const flagLabel = (m) => { const i = m / 50; return FLAG_TXT[i] || (FLAG_TXT[i] = String(m)); };
  let bestTxtM = -1, bestTxt = '';
  /* ---------------- Parçacıklar (sabit havuz, dünya koordinatı) ---------------- */
  // kind: 0 toprak, 1 duman, 2 alev, 3 kıvılcım, 4 konfeti, 5 ortam (polen/toz/kar/köz/yıldız), 6 sıçrama tozu (genişleyen)
  const PMAX = 180;
  const parts = Array.from({ length: PMAX }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, kind: 0, col: '#fff', rot: 0 }));
  let pIdx = 0, ambLive = 0;
  // v2.5.1: mobilde havuzun yalnız ilk 120 yuvası kullanılır (güncelleme + çizim döngüsü daralır; havuz boyu sabit kalır)
  const PCAP = isMobileDevice() ? 120 : PMAX;
  const AMB_MAX = 40; // ortam parçacığı etkin üst sınırı (Yüksek); kalite oranıyla ölçeklenir
  function emit(kind, x, y, vx, vy, life, size, col) {
    const p = parts[pIdx]; pIdx = (pIdx + 1) % PCAP;
    p.on = true; p.kind = kind; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.size = size; p.col = col; p.rot = Math.random() * 6.28;
  }
  const CONF = ['#f43f5e', '#facc15', '#22d3ee', '#a3e635', '#f472b6', '#ffffff'];
  const AMB_COL = { valley: ['#fde68a', '#fef9c3', '#f9a8d4'], canyon: ['rgba(253,186,116,0.7)', 'rgba(254,215,170,0.6)', 'rgba(217,119,6,0.5)'],
    snow: ['#ffffff', '#e0f2fe', '#f8fafc'], volcano: ['#fb923c', '#fde047', '#f97316'], moon: ['#ffffff', '#a5f3fc', '#f0abfc'],
    swamp: ['#d9f99d', '#bef264', '#fde68a'], site: ['rgba(214,211,209,0.7)', 'rgba(168,162,158,0.6)', 'rgba(250,204,21,0.5)'], cave: ['rgba(214,211,209,0.6)', 'rgba(168,162,158,0.5)', 'rgba(253,224,71,0.45)'] };
  let DIRT = STAGE.dirt, AMB = AMB_COL.valley;
  function themeColors() {
    DIRT = STAGE.key === 'snow' ? ['#f8fafc', '#e2e8f0', '#cbd5e1', '#ffffff'] : STAGE.dirt;
    AMB = AMB_COL[STAGE.key] || ['#fff', '#fff', '#fff'];
    SURF = STAGE.surf || 'grass';
  }
  themeColors();
  /** Zemine uygun tekerlek sıçraması: çimen/toprak parçası, kum tozu, kar püskürtüsü, kül + köz, ay tozu (düşük yerçekimi). */
  let splashN = 0;
  function splash(x, y, dir, n, power = 1) {
    splashN += n;
    const sc = TER.surfAt(x);
    const sf = sc === SURF_ICE ? 'ice' : sc === SURF_MUD ? 'mud' : sc === SURF_SAND ? 'sand' : SURF;
    for (let i = 0; i < n; i++) {
      const vx = dir * (50 + Math.random() * 130) * power, vy = -(70 + Math.random() * 150) * power;
      const j = (stats.steps + i) % 4;
      if (sf === 'ice') emit(i % 2 ? 6 : 0, x, y, vx * 0.7, vy * 0.5, 0.45, 1.6 + Math.random() * 1.6, i % 2 ? 'rgba(224,242,254,0.7)' : '#bae6fd'); // buz tozu
      else if (sf === 'mud') emit(0, x, y, vx * 0.8, vy * 0.9, 0.55 + Math.random() * 0.25, 2.8 + Math.random() * 3, i % 3 ? '#4a3b22' : '#6b5532'); // çamur sıçraması
      else if (sf === 'gravel') emit(0, x, y, vx, vy, 0.4, 1.4 + Math.random() * 1.6, i % 2 ? '#a8a29e' : '#78716c');
      else if (sf === 'rubble') emit(i % 3 ? 0 : 6, x, y, vx * 0.8, vy * 0.7, 0.45, 1.6 + Math.random() * 2, i % 3 ? '#78716c' : 'rgba(214,211,209,0.5)');
      else if (sf === 'grass') emit(0, x, y, vx, vy, 0.45 + Math.random() * 0.3, 2 + Math.random() * 2.5, i % 3 ? DIRT[j] : '#4ade80');
      else if (sf === 'sand') { if (i % 2) emit(6, x, y, vx * 0.6, vy * 0.35, 0.6, 3 + Math.random() * 2, 'rgba(234,179,113,0.55)'); else emit(0, x, y, vx, vy, 0.4, 1.6, DIRT[j]); }
      else if (sf === 'snow') emit(i % 3 ? 0 : 6, x, y, vx, vy * 1.1, 0.5 + Math.random() * 0.3, 2 + Math.random() * 2.5, i % 2 ? '#ffffff' : '#e0f2fe');
      else if (sf === 'ash') emit(i % 3 ? 0 : 3, x, y, vx, vy, 0.4 + Math.random() * 0.3, 1.6 + Math.random() * 2, i % 3 ? DIRT[j] : '#fb923c');
      else emit(6, x, y, vx * 0.5, vy * 0.45, 0.9, 2.5 + Math.random() * 2, 'rgba(203,213,225,0.5)');
    }
  }
  /* ---------------- Girdi ---------------- */
  // v2.3.0: NITRO butonu (gaz pedalının üstünde) kendi rolü; bırakma / iptal (pointerup/cancel) rolü siler -> takılmaz
  const NITRO_BTN = { x: 0, y: 0, w: 0, h: 0, on: false };
  const inNitro = (p) => NITRO_BTN.on && p.x >= NITRO_BTN.x - 6 && p.x <= NITRO_BTN.x + NITRO_BTN.w + 6 && p.y >= NITRO_BTN.y - 6 && p.y <= NITRO_BTN.y + NITRO_BTN.h + 4;
  bindCanvasTouch({ down(p) { p.role = inNitro(p) ? 'nitro' : p.x < W / 2 ? 'brake' : 'gas'; } });
  let forced = null; // test kancası
  function readInput() {
    gasIn = !!(keys['ArrowRight'] || keys['KeyD'] || keys['ArrowUp'] || keys['KeyW']);
    brakeIn = !!(keys['ArrowLeft'] || keys['KeyA'] || keys['ArrowDown'] || keys['KeyS']);
    nitroIn = !!(keys['ShiftLeft'] || keys['ShiftRight'] || keys['KeyN']);
    for (const p of activePointers.values()) { if (p.role === 'gas') gasIn = true; else if (p.role === 'brake') brakeIn = true; else if (p.role === 'nitro') nitroIn = true; }
    if (forced) { gasIn = forced.gas; brakeIn = forced.brake; nitroIn = !!forced.nitro; }
    if (crashing || finished) { gasIn = false; brakeIn = false; nitroIn = false; }
  }

  /* ---------------- Yardımcılar ---------------- */
  function anchorOf(wh, o = AN) {
    const c = Math.cos(body.a), s = Math.sin(body.a);
    o.rx = wh.lx * c - wh.ly * s; o.ry = wh.lx * s + wh.ly * c;
    o.ax = body.x + o.rx; o.ay = body.y + o.ry; o.dx = -s; o.dy = c;
    return o;
  }
  function bodyPoint(lx, ly) {
    const c = Math.cos(body.a), s = Math.sin(body.a);
    BP.rx = lx * c - ly * s; BP.ry = lx * s + ly * c; BP.x = body.x + BP.rx; BP.y = body.y + BP.ry;
    return BP;
  }
  const normAng = (a) => { let r = a % (Math.PI * 2); if (r > Math.PI) r -= Math.PI * 2; else if (r < -Math.PI) r += Math.PI * 2; return r; };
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
    gasHoldT = gasIn && !brakeIn ? gasHoldT + dt : 0; // v2.4.2 kesintisiz gaz süresi
    const hasFuel = fuel > 0;
    const gas = gasIn && hasFuel, brake = brakeIn;
    const c = Math.cos(body.a), s = Math.sin(body.a);
    const fwdSpeed = body.vx * c + body.vy * s;
    const airborne = !wheels[0].contact && !wheels[1].contact;

    // 1) Yerçekimi
    body.vy += G * dt;
    for (const wh of wheels) wh.vy += G * dt;

    // 2) Süspansiyon: eksen boyunca yay + amortisör
    for (const wh of wheels) {
      const an = anchorOf(wh);
      const ea = (wh.x - an.ax) * an.dx + (wh.y - an.ay) * an.dy;
      const vax = body.vx - body.w * an.ry, vay = body.vy + body.w * an.rx;
      const rel = (wh.vx - vax) * an.dx + (wh.vy - vay) * an.dy;
      const F = K * (V.rest - ea) - C * rel;
      wh.vx += (F / V.m) * an.dx * dt; wh.vy += (F / V.m) * an.dy * dt;
      body.vx -= (F / V.M) * an.dx * dt; body.vy -= (F / V.M) * an.dy * dt;
      body.w -= ((an.rx * an.dy - an.ry * an.dx) * F / I) * dt;
      wh.comp = V.rest - ea;
      wh.load = Math.max(0, F);
    }

    // 2b) Kalkış boostu: duruştan gaza basılınca kısa itiş + egzoz alevi; sürücü eğimi (gaz: arkaya, fren: öne)
    if (gasIn && !prevGasIn && hasFuel && !airborne && Math.abs(fwdSpeed) < 25 && !crashing && !finished && boostT <= 0) {
      boostT = 0.5; driveFx('boost');
    }
    prevGasIn = gasIn;
    if (boostT > 0) boostT = Math.max(0, boostT - dt);
    const leanT = crashing ? 0 : gas ? (airborne ? -0.1 : -0.17) : brake ? (airborne ? 0.1 : 0.22) : 0;
    lean += (leanT - lean) * Math.min(1, dt * 7);
    loadS += ((gas ? 1 : 0) - loadS) * Math.min(1, dt * 10);

    // 3) Motor / fren
    // Süper Başlangıç turbosu / Süper Yakıt itişi çarpılmaz (büyük olan geçerli); kalkış boostu ayrı
    // v2.3.0 Nitro: elle turbo (gaz gibi sürer). Çarpılmaz: en büyük çarpan, tavan NITRO_PUSH_CAP
    nitroOn = nitroIn && nitro > 0 && hasFuel && !crashing && !finished && NITRO_LV > 0;
    if (nitroOn) { if (!nitroWas) driveFx('nitro'); nitro = Math.max(0, nitro - dt); stats.nitroTime += dt; }
    nitroWas = nitroOn;
    const pushK = Math.min(NITRO_PUSH_CAP, Math.max(turbo ? 1.6 : 1, superT > 0 ? 1.32 : 1, nitroOn ? nitroTorque(NITRO_LV) : 1));
    const driveT = (V.torque / 2) * pushK * (boostT > 0 ? 1.12 : 1);
    const sMax = S_MAX * (turbo ? 1.35 : superT > 0 ? 1.2 : nitroOn ? 1.22 : 1); // v2.2.0 değerleri korunur
    for (const wh of wheels) {
      if (gas || nitroOn) {
        const k = Math.max(0, 1 - wh.s / sMax);
        wh.s += (driveT / Iw) * k * dt;
        if (!airborne) body.w -= (driveT * 0.32 / I) * k * dt;
      } else if (brake) {
        const bt = (driveT * 1.7 / Iw) * dt;
        if (wh.s > 0.3) wh.s = Math.max(0, wh.s - bt);
        else if (fwdSpeed < 45) wh.s = Math.max(-S_MAX * 0.35, wh.s - (driveT * 0.45 / Iw) * dt); // geri vites
        else wh.s *= 1 - 3 * dt;
        if (!airborne && fwdSpeed > 40) body.w += (driveT * 0.12 / I) * dt;
      } else {
        wh.s *= 1 - 0.25 * dt;
      }
    }

    // 3b) v2.2.0 yüzey direnci (çamur / yumuşak kum): hızla orantılı viskoz direnç -> 0 hızda kuvvet 0 (kilit yok)
    surfNow = 0;
    for (const wh of wheels) {
      if (!wh.contact) continue;
      const sc = TER.surfAt(wh.x);
      if (sc > surfNow) surfNow = sc;
      const dc = sc === SURF_MUD ? MUD_DRAG : sc === SURF_SAND ? SAND_DRAG : 0;
      if (dc > 0) {
        wh.s *= 1 - Math.min(0.5, dc * dt);
        const k = Math.min(0.25, dc * 0.18 * dt);
        body.vx *= 1 - k; body.vy *= 1 - k * 0.3;
      }
    }
    if (superT > 0) superT = Math.max(0, superT - dt);
    // ileri itiş: Süper Yakıt (90) + Nitro (seviyeye göre) toplamı NITRO_ACCEL_CAP ile tavanlı (çarpım / sınırsız toplama yok)
    const pushA = Math.min(NITRO_ACCEL_CAP, (superT > 0 && gasIn ? 90 : 0) + (nitroOn ? nitroAccel(NITRO_LV) * (airborne ? 0.45 : 1) : 0));
    if (pushA > 0 && (!airborne || nitroOn)) { body.vx += c * pushA * dt; body.vy += s * pushA * dt; }
    stats.pushMax = Math.max(stats.pushMax || 0, pushA);
    if (nitroOn) { nitroFxT -= dt; if (nitroFxT <= 0) { nitroFxT = 0.06; const ex = bodyPoint(V.exhaust.x, V.exhaust.y); emit(2, ex.x, ex.y, -c * 160, -s * 160, 0.25, 4, '#38bdf8'); } }
    // v2.3.0 araç özellikleri: yere bastırma (Formül, hız²) + zeminde devrilme direnci (6x6 / Tank)
    if (!airborne) {
      if (V.downforce) { const df = Math.min(620, V.downforce * fwdSpeed * fwdSpeed); body.vx -= s * df * dt; body.vy += c * df * dt; }
      if (V.stab) {
        const sl = Math.atan(slopeAt(body.x)), dev = normAng(body.a - sl);
        if (Math.abs(dev) > 0.35 && Math.abs(dev) < 2.4) body.w -= Math.sign(dev) * V.stab * 7 * Math.min(1, Math.abs(dev) - 0.35) * dt;
      }
    }

    // 4) Havada açısal kontrol + uzay itici
    if (!airborne) launchKicked = false;
    if (airborne && airT > 0.06) {
      // v2.4.2 tepe kalkışı: tekerlekler yükten kurtulduğu anda kesintisiz tam gaz tutuluyorsa serbest kalan motor torku
      // gövdeyi arkaya çevirir (hızla artar). Kalkıştan önce gazı kısmak (ya da havada fren) bunu önler.
      if (!launchKicked) {
        launchKicked = true;
        if (gasIn && hasFuel && gasHoldT > KICK_HOLD && fwdSpeed > KICK_V0) { body.w -= LAUNCH_KICK * Math.min(1, (fwdSpeed - KICK_V0) / (KICK_V1 - KICK_V0)); stats.launchKicks++; }
      }
      if ((gasIn || nitroOn) && hasFuel) body.w -= V.air * dt;
      if (brakeIn) body.w += V.air * dt;
      if (V.thrust && gasIn && hasFuel) { body.vx += c * V.thrust * dt; body.vy += s * V.thrust * dt - G * 0.18 * dt; }
    }
    body.w = Math.max(-7, Math.min(7, body.w)) * (1 - 0.15 * dt);
    body.vx *= 1 - 0.02 * dt; body.vy *= 1 - 0.02 * dt;

    // 5) Hız kısıtları (2 yineleme)
    for (let it = 0; it < 2; it++) {
      for (const wh of wheels) {
        const an = anchorOf(wh);
        jointImpulse(wh, an, Math.cos(body.a), Math.sin(body.a), 'both');
        const ea = (wh.x - an.ax) * an.dx + (wh.y - an.ay) * an.dy;
        if (ea <= MIN_L + 0.01) jointImpulse(wh, an, an.dx, an.dy, 'compress');
        else if (ea >= MAX_L - 0.01) jointImpulse(wh, an, an.dx, an.dy, 'extend');
      }
      for (const wh of wheels) groundContact(wh, it === 0);
    }

    // 6) Konum integrasyonu
    body.x += body.vx * dt; body.y += body.vy * dt; body.a += body.w * dt;
    for (const wh of wheels) { wh.x += wh.vx * dt; wh.y += wh.vy * dt; wh.rot += wh.s * dt; }

    // 7) Konum düzeltme (eksen, sınırlar, zemine gömülme — yarıçap V.r)
    for (const wh of wheels) {
      const an = anchorOf(wh);
      let ea = (wh.x - an.ax) * an.dx + (wh.y - an.ay) * an.dy;
      let corr = 0;
      if (ea < MIN_L) { corr = MIN_L - ea; ea = MIN_L; } else if (ea > MAX_L) { corr = MAX_L - ea; ea = MAX_L; }
      if (corr) { const kb = V.m / (V.M + V.m); body.x -= an.dx * corr * kb; body.y -= an.dy * corr * kb; }
      const an2 = anchorOf(wh, AN2);
      wh.x = an2.ax + an2.dx * ea; wh.y = an2.ay + an2.dy * ea;
      const gy = groundY(wh.x, wh.y), sl = slopeAt(wh.x, wh.y), len = Math.hypot(1, sl);
      const dist = (gy - wh.y) / len;
      if (dist < V.r) { const pen = V.r - dist; wh.x += (sl / len) * pen; wh.y -= pen / len; }
      stats.maxComp = Math.max(stats.maxComp, V.rest - ea);
      stats.minComp = Math.min(stats.minComp, V.rest - ea);
    }

    // 7b) Başlangıç bariyeri: araç (gövde arkası / arka tekerlek) başlangıç gerisine geçemez
    {
      const rear = Math.min(body.x - V.cw / 2, wheels[0].x - V.r, wheels[1].x - V.r);
      if (rear < BARRIER_X) {
        const sh = BARRIER_X - rear;
        body.x += sh; if (body.vx < 0) body.vx = 0;
        for (const wh of wheels) { wh.x += sh; if (wh.vx < 0) wh.vx = 0; if (wh.s < 0) wh.s = 0; }
        barrierHits++;
      }
    }

    // 8) Gövde + tavan çarpışması
    let bodyHit = false, roofHit = false;
    for (let i = 0; i < CPTS.length; i++) {
      const cp = CPTS[i];
      const p = bodyPoint(cp[0], cp[1]);
      const gy = groundY(p.x, p.y - 12);
      if (p.y > gy) {
        bodyHit = true; if (cp[2]) roofHit = true;
        const sl = slopeAt(p.x, p.y - 12), len = Math.hypot(1, sl), nx = sl / len, ny = -1 / len;
        const pen = (p.y - gy) / len;
        body.x += nx * pen; body.y += ny * pen;
        const vpx = body.vx - body.w * p.ry, vpy = body.vy + body.w * p.rx;
        const vn = vpx * nx + vpy * ny;
        if (vn < 0) {
          const rn = p.rx * ny - p.ry * nx;
          const j = -vn * 1.15 / (1 / V.M + (rn * rn) / I);
          body.vx += (j / V.M) * nx; body.vy += (j / V.M) * ny; body.w += (rn * j) / I;
          const tx = -ny, ty = nx;
          const vt = vpx * tx + vpy * ty;
          const rt = p.rx * ty - p.ry * tx;
          let jt = -vt / (1 / V.M + (rt * rt) / I);
          const lim = 0.5 * j; jt = Math.max(-lim, Math.min(lim, jt));
          body.vx += (jt / V.M) * tx; body.vy += (jt / V.M) * ty; body.w += (rt * jt) / I;
        }
      }
    }

    // 8b) v2.2.0 tünel tavanı: gövde/tavan noktaları tavanın altına itilir; kask tavana hızla (yukarı > 140 px/sn) çarparsa kaza
    let ceilHit = false;
    if (TER.tunnels.length) {
      for (let i = 0; i < CPTS.length; i++) {
        const p = bodyPoint(CPTS[i][0], CPTS[i][1]);
        const cy = TER.ceilAt(p.x);
        if (p.y < cy) {
          ceilHit = true;
          body.y += cy - p.y;
          const vpy = body.vy + body.w * p.rx;
          if (vpy < 0) { body.vy -= vpy * 1.1; body.w *= 0.8; }
        }
      }
      if (ceilHit) stats.ceilHits++;
    }

    // Yaylı boyun
    neck.vx += -(body.vx - prevBodyVx) * 0.5 + (-neck.ox * 140 - neck.vx * 11) * dt;
    neck.vy += -(body.vy - prevBodyVy - G * dt) * 0.5 + (-neck.oy * 140 - neck.vy * 11) * dt;
    neck.ox = Math.max(-7, Math.min(7, neck.ox + neck.vx * dt));
    neck.oy = Math.max(-6, Math.min(6, neck.oy + neck.vy * dt));
    prevBodyVx = body.vx; prevBodyVy = body.vy;
    if (headImmune > 0) headImmune -= dt;

    // Kaza algılama: (a) kask dairesi zemine değdi -> anında; (b) araç 120°–180° ters, gövde/tavan/teker zeminde
    // ve neredeyse durgun -> ~0.8 sn sıkışınca "Ters Takla Kazası"
    const ang = Math.abs(normAng(body.a));
    stats.maxAngle = Math.max(stats.maxAngle, ang);
    const contactAny = bodyHit || roofHit || wheels[0].contact || wheels[1].contact;
    if (ang >= (120 * Math.PI) / 180 && contactAny && Math.hypot(body.vx, body.vy) < 260) invertT += dt; else invertT = 0;
    if (!crashing && !ended && !finished && headImmune <= 0) {
      const hp = headPos();
      let kind = null;
      if (!testNoHead && hp.y + HEAD_R > groundY(hp.x, hp.y)) kind = 'head';
      else if (TER.tunnels.length && hp.y - HEAD_R < TER.ceilAt(hp.x) && body.vy < -140) kind = 'head'; // tünel tavanına sert kask darbesi
      else if (invertT >= INVERT_LIMIT_S) kind = 'flip';
      if (kind) {
        const sp = toScreen(hp.x, hp.y);
        if (kind === 'head' && cage > 0) cageBreak(hp, sp);   // v2.3.0 Takla Kafesi: kask darbesini emer, kırılır
        else if (!noAbsorb && Run.absorb(sp.x, sp.y)) { righten(); headImmune = 1.5; invertT = 0; } // kahraman kartı kalkanı
        else startCrash(kind, hp.x, Math.min(hp.y, groundY(hp.x)));
      }
    }

    // 9) Havada süre, takla, iniş kombosu
    const nowAir = !wheels[0].contact && !wheels[1].contact && !bodyHit;
    if (nowAir) {
      airT += dt; rotAcc += body.w * dt;
      const flipsNow = Math.floor((Math.abs(rotAcc) + 0.35) / (Math.PI * 2));
      if (flipsNow > jumpFlips && !crashing) {
        jumpFlips = flipsNow;
        const sp = toScreen(body.x, body.y - 40);
        Juice.text(sp.x, sp.y, `{i:counterclockwise-arrows-button} TAKLA x${jumpFlips}`, { color: '#fde68a', size: 15, force: true });
        driveFx('flip', { k: 1 + jumpFlips * 0.12 });
      }
    } else {
      if (airT > 0.35 && !crashing) landed(airT, bodyHit);
      airT = 0; rotAcc = 0; jumpFlips = 0;
    }

    // 10) Yakıt (+ turbo), bidonlar, altınlar, mesafe
    if (turbo) {
      fuel = V.fuel;
      if (distM(maxX) >= SUPER_M) {
        turbo = false;
        Juice.text(W / 2, 140, '{i:rocket} Turbo bitti — iyi yolculuklar!', { color: '#fde68a', size: 14, force: true });
      }
    }
    if (!crashing && !finished) {
      fuel = Math.max(0, fuel - dt * (gasIn && hasFuel && !turbo ? 1.2 * (STAGE.burn || 1) : turbo ? 0 : 0.08));
      const frac = fuel / V.fuel;
      if (frac < LOW_FUEL && !lowFuelWarned && fuel > 0) {
        lowFuelWarned = true;
        const nd = nextCanDist();
        showToast(nd >= 0 ? `{i:fuel-pump} Yakıt azaldı! Sonraki bidon: ${Math.round(nd)} m` : '{i:fuel-pump} Yakıt azaldı!');
        AudioManager.sfx('hit');
      }
      if (fuel <= 0) {
        fuelOutT += dt;
        noFuelT = Math.abs(fwdSpeed) < 30 ? noFuelT + dt : 0;
        if ((noFuelT > 1.2 || fuelOutT > 4.5) && !ended) { outOfFuel(); return; }
      } else { noFuelT = 0; fuelOutT = 0; }
    }
    if (ENDLESS) {
      TER.ensure(body.x + W * 3.2);
      const b = TER.biomeAt(body.x);
      if (b !== biomeNow) applyBiome(b, true);
      const km = Math.floor(distM(maxX) / 1000);
      while (km > kmPaid) {
        kmPaid++;
        const bonus = ENDLESS_KM_BONUS * kmPaid;
        stats.kmBonus += bonus;
        Juice.text(W / 2, 150 + uiInsets.top, `{i:sports-medal} ${kmPaid} km! +${bonus} {i:coin}`, { color: '#fde047', size: 18, life: 1.5, force: true });
        AudioManager.sfx('record');
      }
    }
    generateAhead(body.x + W * 2.2);
    if (BR.length) updateBridges(dt);
    // rampadan kalkış: dudaktan hızla çıkınca rozet + efekt
    const RP = TER.ramps;
    for (let i = 0; i < RP.length; i++) {
      const r = RP[i];
      if (r.lipX === undefined || r.hit || body.x < r.lipX || body.x > r.lipX + 240) continue;
      r.hit = true;
      if (fwdSpeed > 220 && !crashing) { stats.ramps++; badge('{i:rocket} RAMPA', '', '#fde047'); driveFx('ramp'); }
    }
    // yüzey sesleri (buz/çamur): en fazla ~3/sn, yalnız temas + hareket varken
    surfFxT -= dt;
    if (surfFxT <= 0 && (surfNow === SURF_ICE || surfNow === SURF_MUD) && Math.abs(fwdSpeed) > 40) { surfFxT = 0.34; driveFx(surfNow === SURF_ICE ? 'ice' : 'mud', { k: Math.min(1.2, Math.abs(fwdSpeed) / 400) }); }
    if (ghostRec && !crashing && !finished) ghostRec.tick(dt, body.x, body.y, body.a);
    for (let i = 0; i < cans.length; i++) {
      const cn = cans[i];
      if (!cn.got && Math.abs(cn.x - body.x) < 46 && Math.abs(cn.y - body.y) < 60) {
        cn.got = true; fuel = V.fuel; lowFuelWarned = false; stats.cans++;
        if (NITRO_MAX > 0) { const add = cn.sup ? NITRO_MAX - nitro : Math.min(NITRO_MAX - nitro, NITRO_REFILL.can); if (add > 0) { nitro += add; stats.nitroRefill += add; } }
        const sp = toScreen(cn.x, cn.y);
        if (cn.sup) {
          // Süper Yakıt: Süper Başlangıç turbosu sürerken yalnız depo dolar (itişler üst üste binmez)
          stats.superCans++;
          if (!turbo) superT = 1.6;
          Juice.text(sp.x, sp.y - 10, '{i:star} SÜPER YAKIT • %100 + İTİŞ', { color: '#fde047', size: 15, force: true });
          Juice.burst(sp.x, sp.y, '#facc15', 16, 220);
          driveFx('superfuel');
        } else {
          Juice.text(sp.x, sp.y - 10, '{i:fuel-pump} DEPO DOLDU', { color: '#4ade80', size: 14, force: true });
          Juice.burst(sp.x, sp.y, '#4ade80', 10, 180);
          driveFx('fuel');
        }
      }
    }
    if (Run.has('magnet')) {
      const R = 190 * (Run.loadout.magnetMul || 1), k = Math.min(1, dt * 7);
      for (let i = 0; i < coinsArr.length; i++) { const co = coinsArr[i]; if (!co.got && Math.abs(co.x - body.x) < R && Math.hypot(co.x - body.x, co.y - body.y) < R) { co.x += (body.x - co.x) * k; co.y += (body.y - co.y) * k; } }
      for (let i = 0; i < cans.length; i++) { const cn = cans[i]; if (!cn.got && Math.abs(cn.x - body.x) < R && Math.hypot(cn.x - body.x, cn.y - body.y) < R) { cn.x += (body.x - cn.x) * k; cn.y += (body.y - cn.y) * k; } }
    }
    const cr = V.r + 12;
    for (let i = 0; i < coinsArr.length; i++) {
      const co = coinsArr[i];
      if (co.got || Math.abs(co.x - body.x) > 70) continue;
      if (Math.hypot(co.x - body.x, co.y - body.y) < 44 || Math.hypot(co.x - wheels[0].x, co.y - wheels[0].y) < cr || Math.hypot(co.x - wheels[1].x, co.y - wheels[1].y) < cr) {
        co.got = true; coins += co.v;
        AudioManager.sfx('coin', { pitch: co.v > 1 ? 1.3 : 1 });
        if (co.v > 1) { const sp = toScreen(co.x, co.y); Juice.text(sp.x, sp.y - 12, `+${co.v} {i:coin}`, { color: '#ffd166', size: 14 }); }
      }
    }
    if (coinsArr.length > 80) { // yerinde sıkıştırma (splice yok), budananlar havuza
      let j = 0;
      for (let i = 0; i < coinsArr.length; i++) { const o = coinsArr[i]; if (o.x < body.x - W * 2) coinFree.push(o); else coinsArr[j++] = o; }
      coinsArr.length = j;
    }
    if (cans.length > 12) {
      let j = 0;
      for (let i = 0; i < cans.length; i++) { const o = cans[i]; if (o.x < body.x - W * 2) canFree.push(o); else cans[j++] = o; }
      cans.length = j;
    }
    maxX = Math.max(maxX, Math.min(body.x, FINISH_X));
    const m = Math.floor(distM(maxX));
    if (m >= lastMilestone + 100 && m < STAGE.len) {
      lastMilestone = Math.floor(m / 100) * 100;
      Juice.text(W / 2, 112 + uiInsets.top, ENDLESS ? `{i:chequered-flag} ${lastMilestone} m` : `{i:chequered-flag} ${lastMilestone} / ${STAGE.len} m`, { color: '#a5f3fc', size: 17, life: 1.2, force: true });
      AudioManager.sfx('combo', { pitch: 1.5 });
    }
    // Bitiş çizgisi: ön tekerlek kemerin altından geçince etap tamam
    if (!finished && !crashing && !ended && Math.max(wheels[0].x, wheels[1].x) >= FINISH_X) { finishStage(); return; }

    // 11) Parçacıklar
    for (const wh of wheels) {
      if (!wh.contact) continue;
      if ((Math.abs(wh.slip) > 70 || (gas && Math.abs(fwdSpeed) < 260)) && hash(stats.steps * 1.7 + wh.lx) > 0.45) {
        const back = wh.s >= 0 ? -1 : 1;
        splash(wh.x + back * V.r * 0.4, wh.y + V.r * 0.7, back, 1);
      }
    }
    smokeT -= dt;
    if (smokeT <= 0 && !crashing) {
      smokeT = gasIn && hasFuel ? 0.05 : 0.22;
      const ex = bodyPoint(V.exhaust.x, V.exhaust.y);
      const exx = ex.x, exy = ex.y;
      if (boostT > 0) for (let q = 0; q < 2; q++) emit(2, exx, exy, -c * (220 + Math.random() * 80), -s * 200 - 10 + (Math.random() - 0.5) * 40, 0.2, 6 + q * 2, q ? '#fde047' : '#f97316');
      if (gasIn && hasFuel && (rpm > 0.82 || V.thrust || turbo)) emit(2, exx, exy, -c * 160 + (Math.random() - 0.5) * 30, -s * 160 - 20, 0.16, 5, V.thrust ? '#67e8f9' : '#fb923c');
      emit(1, exx, exy, -c * 60 + (Math.random() - 0.5) * 20, -30 - Math.random() * 30, 0.7, 3.5, gasIn ? 'rgba(120,113,108,0.55)' : 'rgba(148,163,184,0.35)');
    }
    ambLive = 0;
    for (let i = 0; i < PCAP; i++) {
      const p = parts[i];
      if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) { p.on = false; continue; }
      if (p.kind === 5) ambLive++;
      if (p.kind === 0 || p.kind === 3) p.vy += G * 0.9 * dt;
      else if (p.kind === 1) { p.vy -= 20 * dt; p.size += 9 * dt; }
      else if (p.kind === 5) { p.vx += Math.sin(t * 1.7 + p.rot) * 14 * dt; }
      else if (p.kind === 6) { p.size += 12 * dt; p.vx *= 1 - 2.2 * dt; p.vy = p.vy * (1 - 2.2 * dt) + G * 0.08 * dt; }
      else if (p.kind === 4) { p.vy += 180 * dt; p.vx *= 1 - 0.8 * dt; p.rot += 8 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }

    // 11b) Etap ortam parçacıkları (aynı havuz): polen / çöl tozu / kar tanesi / köz / yıldız
    ambT -= dt;
    if (ambT <= 0) {
      // v2.1.0: Grafik Kalitesi ortam yoğunluğu (Düşük %25) + etkin üst sınır; tekerlek sıçraması etkilenmez
      const ambK = Math.max(0.05, gfxLevel().amb);
      ambT = (STAGE.key === 'snow' ? 0.12 : 0.17) / ambK;
      if (ambLive >= Math.round(AMB_MAX * ambK)) ambT = 0.05; // sınır dolu: kısa süre sonra yeniden dene
      else {
      const vw = W / cam.z, vh = H / cam.z;
      const ax = cam.x + (Math.random() - 0.25) * vw * 1.2, ay = cam.y + (Math.random() - 0.6) * vh;
      const col = AMB[stats.steps % 3];
      if (STAGE.key === 'valley') emit(5, ax, ay, 12 + Math.random() * 18, (Math.random() - 0.5) * 12, 4, 1.6, col);
      else if (STAGE.key === 'canyon') emit(5, ax + vw * 0.5, ay, -70 - Math.random() * 60, (Math.random() - 0.5) * 10, 3, 2.2, col);
      else if (STAGE.key === 'snow') emit(5, ax, cam.y - vh * 0.6, (Math.random() - 0.5) * 30, 30 + Math.random() * 25, 3, 2.1, col);
      else if (STAGE.key === 'volcano') emit(5, ax, cam.y + vh * 0.35, (Math.random() - 0.5) * 20, -35 - Math.random() * 30, 3, 1.9, col);
      else if (STAGE.key === 'swamp') emit(5, ax, ay, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, 3.2, 1.7, col);   // ateş böcekleri
      else if (STAGE.key === 'site' || STAGE.key === 'cave') emit(5, ax, ay, 8 + Math.random() * 14, -4 - Math.random() * 8, 3, 1.8, col); // toz zerresi
      else emit(5, ax, ay, 0, 0, 1.4, 2.4, col);
      }
    }

    // 12) Devir ve kamera
    const wheelSp = Math.max(Math.abs(wheels[0].s), Math.abs(wheels[1].s));
    const rpmT = Math.min(1, 0.12 + (wheelSp / S_MAX) * 0.88 + (gas && airborne ? 0.2 : 0));
    rpm += (rpmT - rpm) * Math.min(1, dt * 8);
    fwdNow = fwdSpeed;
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
    const gy = groundY(wh.x, wh.y), sl = slopeAt(wh.x, wh.y), len = Math.hypot(1, sl);
    const dist = (gy - wh.y) / len;
    if (dist > V.r + 1.2) { if (first) { wh.contact = false; wh.slip = 0; } return; }
    if (first) wh.contact = true;
    const nx = sl / len, ny = -1 / len;
    const vn = wh.vx * nx + wh.vy * ny;
    let jn = 0;
    if (vn < 0) { jn = -vn * V.m * 1.05; wh.vx += (jn / V.m) * nx; wh.vy += (jn / V.m) * ny; }
    const tx = 1 / len, ty = sl / len;
    const vt = wh.vx * tx + wh.vy * ty - wh.s * V.r;
    if (first) wh.slip = vt;
    const meff = 1 / (1 / V.m + (V.r * V.r) / Iw);
    let jt = -vt * meff;
    const sc = TER.surfAt(wh.x);
    const mu = sc === SURF_ICE ? Math.max(ICE_MU_MIN, MU * (V.iceGrip || ICE_MU_K)) : sc === SURF_MUD ? MU * 0.85 : MU; // kızak/tank: iceGrip
    const lim = mu * (jn + wh.load * APEX_STEP * 0.5);
    jt = Math.max(-lim, Math.min(lim, jt));
    wh.vx += (jt / V.m) * tx; wh.vy += (jt / V.m) * ty;
    wh.s -= (jt * V.r) / Iw;
  }
  function headPos() {
    const p = bodyPoint(V.head.x, V.head.y);
    HP.x = p.x + neck.ox; HP.y = p.y + neck.oy;
    return HP;
  }
  function righten() {
    placeCar(body.x + 10, 0);
    body.vx = 60; Juice.shake(3, 0.15);
  }
  /** Takla Kafesi kırıldı: şarj düşer, kıvılcım + yumuşatılmış SFX, araç yüzeyden hafifçe uzaklaşıp doğrulur,
   *  kısa dokunulmazlık (aynı karede / ardışık ikinci darbe ölüm getirmez). Seviye: kurtarma itişi + süre artar. */
  function cageBreak(hp, sp) {
    cage--; stats.cageUsed++; cageFlash = 0.6;
    for (let i = 0; i < 14; i++) emit(3, hp.x, hp.y, (Math.random() - 0.5) * 320, -80 - Math.random() * 220, 0.35 + Math.random() * 0.2, 1.6, i % 2 ? '#fde047' : '#e2e8f0');
    const inTunnel = TER.tunnels.length && TER.tunnelAt(body.x);
    placeCar(body.x + 8, 0);
    body.vx = 40 + cagePush(CAGE_LV) * 0.6; body.vy = inTunnel ? 20 : -cagePush(CAGE_LV); body.w = 0;
    headImmune = cageImmune(CAGE_LV); invertT = 0;
    Juice.text(sp.x, sp.y - 12, cage > 0 ? `{i:shield} KAFES! (${cage} kaldı)` : '{i:shield} KAFES KIRILDI', { color: '#e2e8f0', size: 15, force: true });
    Juice.shake(4, 0.2);
    driveFx('cage');
  }
  /** İniş: takla kombosu + akrobasi rozetleri (HAVA SÜRESİ / ÖN-ARKA TAKLA / TEMİZ İNİŞ) + küçük altın + toz/kıvılcım. */
  function landed(air, bodyHit) {
    stats.landings++;
    const sp = toScreen(body.x, body.y - 30);
    const flipped = jumpFlips;
    if (jumpFlips > 0) {
      const bonus = 50 * jumpFlips * jumpFlips;
      flipsTotal += jumpFlips; stats.flips += jumpFlips;
      if (NITRO_MAX > 0) { const add = Math.min(NITRO_MAX - nitro, NITRO_REFILL.flip * jumpFlips); if (add > 0) { nitro += add; stats.nitroRefill += add; } }
      flipScore += Run.award(bonus, sp.x, sp.y, { color: '#fde68a' });
      coins += 5 * jumpFlips;
      Run.hit(sp.x, sp.y - 10, { window: 6 });
      // y aşağı: negatif dönüş = burun yukarı = ARKA takla
      badge(`${rotAcc < 0 ? 'ARKA' : 'ÖN'} TAKLA x${jumpFlips}`, `+${5 * jumpFlips} {i:coin}`, '#fb923c');
      badgeGold += 5 * jumpFlips;
      Juice.burst(sp.x, sp.y, '#fde68a', 14, 220);
      AudioManager.sfx('record');
    }
    if (air > 1.1 && !bodyHit) {
      if (!flipped) flipScore += Run.award(Math.round(air * 20), sp.x, sp.y, { color: '#a5f3fc' });
      const gg = Math.min(3, Math.floor(air));
      coins += gg; badgeGold += gg;
      badge(`HAVA SÜRESİ ${air.toFixed(1)} sn`, `+${gg} {i:coin}`, '#a5f3fc');
    }
    const clean = air > 0.6 && !bodyHit && Math.abs(normAng(body.a)) < 0.35 && !crashing;
    if (clean) {
      const gg = flipped ? 2 : 1;
      coins += gg; badgeGold += gg;
      badge('TEMİZ İNİŞ', `+${gg} {i:coin}`, '#4ade80');
      for (let i = 0; i < 2; i++) emit(3, wheels[i].x, wheels[i].y + V.r * 0.8, (i ? 1 : -1) * (80 + Math.random() * 120), -80 - Math.random() * 80, 0.35, 2, '#fde047');
      driveFx('clean');
    }
    if (air > 0.45) {
      driveFx('land', { k: Math.min(1.4, air * 0.9) });
      for (let i = 0; i < 2; i++) splash(wheels[i].x, wheels[i].y + V.r * 0.85, i ? 1 : -1, Math.min(6, 2 + Math.floor(air * 3)), Math.min(1.3, 0.6 + air * 0.4));
    }
    if (air > 0.7) { Juice.shake(Math.min(5, air * 2.5), 0.15); AudioManager.sfx('hit'); }
  }
  const score = () => Math.floor(distM(maxX) * 3 + coins * 5 + flipScore + (finished ? 500 : 0));
  function finishWith(reason, icon, title, sub, won = false, extraGold = 0) {
    ended = true; endReason = reason;
    eng.stop();
    finalizeGhost(reason);
    if (ENDLESS) {
      const r = recordEndless(distM(maxX));
      extraGold += stats.kmBonus;
      sub = `${sub}${r.record ? ' • {i:trophy} YENİ REKOR' : ''}`;
    }
    setLastApexOutcome(reason);
    game.continueIcon = icon; game.continueTitle = title;
    apexLast = { reason, dist: Math.floor(distM(maxX)), coins, flips: flipsTotal, score: score(), stage: STAGE.id, len: STAGE.len, time: +t.toFixed(2), fuelFrac: +(fuel / V.fuel).toFixed(3) };
    finishGame(won, score(), 'Apex Climb', testDrive ? `{i:clapper-board} Test Sürüşü • ${sub}` : sub, { goldBonus: coins + extraGold, apexStage: STAGE.id });
  }
  /** Kaza: kısa hitstop + yavaş çekim (CRASH_SLOW_S) + sarsıntı + kıvılcım + sürücü sarsılması, sonra bitiş. */
  function startCrash(kind, x, y) {
    crashing = kind; crashT = 0; crashedFlag = true;
    const sp = toScreen(x, y);
    Juice.hitstop(80); Juice.shake(7, 0.32);
    Juice.burst(sp.x, sp.y, kind === 'head' ? '#ef4444' : '#fbbf24', 14, 240);
    for (let i = 0; i < 18; i++) emit(3, x, y, (Math.random() - 0.5) * 420, -120 - Math.random() * 260, 0.4 + Math.random() * 0.4, 2 + Math.random() * 2, i % 3 ? '#fde047' : '#fb923c');
    neck.vx += (Math.random() < 0.5 ? -1 : 1) * 260; neck.vy -= 220; // sürücü sarsılır
    eng.stop(); driveFx('crash');
    AudioManager.sfx('lose');
  }
  function endCrash() {
    const m = Math.floor(distM(maxX));
    if (crashing === 'head') finishWith('crash', '{i:military-helmet}', 'Sürücü düştü!', `{i:military-helmet} Sürücü Düştü • ${m} m • ${V.name}`);
    else finishWith('flip', '{i:upside-down-face}', 'Ters takla kazası!', `{i:upside-down-face} Ters Takla Kazası • ${m} m • ${V.name}`);
  }
  function outOfFuel() {
    finishWith('fuel', '{i:fuel-pump}', 'Yakıtın bitti!', `{i:fuel-pump} Yakıt Bitti • ${Math.floor(distM(maxX))} m • ${V.name}`);
  }
  /** Bitiş kemeri geçildi: kutlama, yıldızlar, tamamlama altını, sonraki etap kilidi. */
  function finishStage() {
    finished = true;
    maxX = FINISH_X;
    const res = recordStageClear(STAGE.id, { fuelFrac: turbo ? 1 : fuel / V.fuel, time: t, flips: flipsTotal });
    // v2.2.0 Günün Etabı: gün içinde ilk tamamlamada bitirme altını 2x (tekrar oynamada yok)
    if (DAILY) { const extra = claimDaily(STAGE.id, res.gold); if (extra > 0) { res.gold += extra; res.daily = extra; Juice.text(W / 2, H * 0.42, `{i:calendar} Günün Etabı: 2x altın (+${extra})`, { color: '#fde047', size: 16, force: true }); } }
    for (let i = 0; i < 70; i++) emit(4, FINISH_X + (Math.random() - 0.5) * 160, groundY(FINISH_X) - 150 - Math.random() * 40, (Math.random() - 0.5) * 340, -80 - Math.random() * 200, 1.4 + Math.random() * 0.8, 4 + Math.random() * 3, CONF[i % CONF.length]);
    const sp = toScreen(FINISH_X, groundY(FINISH_X) - 120);
    for (let i = 0; i < 4; i++) Juice.burst(sp.x + (i - 1.5) * 40, sp.y, CONF[i], 14, 260);
    Juice.text(W / 2, H * 0.34, '{i:chequered-flag} FİNİŞ!', { color: '#fde047', size: 26, force: true });
    eng.stop(); driveFx('horn');
    AudioManager.sfx('win');
    const starsTxt = '{i:star}'.repeat(res.stars) + '{i:star-off}'.repeat(3 - res.stars);
    finishWith('finish', '{i:chequered-flag}', 'Etap tamamlandı!', `{i:chequered-flag} ${STAGE.name} tamamlandı • ${starsTxt} • ${V.name}`, true, res.gold);
    showStageClear({ stage: STAGE, ...res, time: t, fuelFrac: fuel / V.fuel, flips: flipsTotal });
  }

  /* ---------------- Dünya -> ekran ---------------- */
  const OX = W * 0.36, OY = H * 0.56;
  let rcx = cam.x, rcy = cam.y, rcz = cam.z;
  function toScreen(x, y) { return { x: (x - rcx) * rcz + OX, y: (y - rcy) * rcz + OY }; }

  /* ---------------- Etap temalı katmanlar (bir kez offscreen; etap değişince yeni oyun = yeni önbellek) ---------------- */
  /** v2.1.0: katman tuvalin etkin DPR'ında (k) üretilir -> karede 1:1, cihaz pikseline hizalı kopya (yeniden örnekleme
   *  / bikübik süzgeç yok). _w/_h: CSS boyutu. */
  function mkLayer(w, h, paint, k = 1, opaque = false) {
    const cv = document.createElement('canvas');
    const cw = Math.ceil(w), ch = Math.ceil(h);
    cv.width = Math.max(1, Math.round(cw * k)); cv.height = Math.max(1, Math.round(ch * k));
    const g = cv.getContext('2d', opaque ? { alpha: false } : undefined); // v2.5.1: opak gökyüzü -> karıştırmasız kopya
    if (k !== 1) g.scale(cv.width / cw, cv.height / ch);
    paint(g, cw, ch);
    cv._w = cw; cv._h = ch; cv._k = cv.width / cw; cv._top = 0; cv._full = ch;
    return cv;
  }
  /** v2.5.1: katmanın saydam üst bandı (CSS px) — 1/4 ölçekli ayrı bir tuvalde boyanıp taranır (asıl katman GPU'da kalır,
   *  geri okunmaz). Parallax kopyası bu bandı atlar: her karede saydam piksel karıştırma yok. Katman başına bir kez. */
  function layerTop(w, h, paint) {
    try {
      const s = 0.25, c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(w * s)); c.height = Math.max(1, Math.ceil(h * s));
      const q = c.getContext('2d', { willReadFrequently: true });
      q.scale(s, s); paint(q, w, h);
      const d = q.getImageData(0, 0, c.width, c.height).data, cw = c.width, ch = c.height;
      const rowAny = (y) => { for (let x = 0, i = y * cw * 4 + 3; x < cw; x++, i += 4) if (d[i]) return true; return false; };
      const rowFull = (y) => { for (let x = 0, i = y * cw * 4 + 3; x < cw; x++, i += 4) if (d[i] < 255) return false; return true; };
      let t = 0; while (t < ch && !rowAny(t)) t++;
      let f = ch - 1; while (f >= 0 && rowFull(f)) f--;
      // top: saydam üst bant (8 px pay); full: bu satırdan aşağısı tamamen opak (8 px pay) -> arkasındaki katman çizilmez
      return { top: Math.max(0, t / s - 8), full: f >= ch - 1 ? h : Math.min(h, (f + 1) / s + 8) };
    } catch (e) { return { top: 0, full: h }; }
  }
  const farW = Math.max(640, W * 2), farH = Math.round(H * 0.42);
  const paintFar = (g, w, h) => {
    const r = (i) => hash(i * 9.31 + 3 + STAGE.id);
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = STAGE.far[pass];
      g.beginPath(); g.moveTo(0, h);
      const n = 7 + pass * 3;
      for (let i = 0; i <= n; i++) {
        const x = (i / n) * w, y = h * (pass ? 0.35 : 0.15) + r(i + pass * 20) * h * 0.45;
        const edge = i === 0 || i === n;
        if (STAGE.key === 'canyon' && !edge) { g.lineTo(x - w / n * 0.35, y); g.lineTo(x + w / n * 0.15, y); } // düz tepeli mesa
        else if (STAGE.key === 'moon' && !edge) { g.quadraticCurveTo(x - w / n * 0.5, y - 10, x, y + 8); } // yuvarlak krater sırtı
        else g.lineTo(x, edge ? h * 0.55 : y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    }
    if (STAGE.caps) { // kar tepeleri / volkan ağzı parıltısı
      g.fillStyle = STAGE.caps;
      for (let i = 1; i < 7; i++) { const x = (i / 7) * w, y = h * 0.15 + r(i) * h * 0.45; g.beginPath(); g.moveTo(x - 14, y + 16); g.lineTo(x, y); g.lineTo(x + 14, y + 16); g.closePath(); g.fill(); }
    }
    if (STAGE.key === 'moon') { // kraterler
      g.fillStyle = 'rgba(15,23,42,0.45)';
      for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(r(i + 40) * w, h * 0.7 + r(i + 50) * h * 0.25, 10 + r(i + 60) * 18, 4 + r(i + 70) * 5, 0, 0, Math.PI * 2); g.fill(); }
    }
  };
  const midW = Math.max(720, W * 2.2), midH = Math.round(H * 0.36);
  const paintMid = (g, w, h) => {
    const [c0, c1, c2] = STAGE.midCol;
    g.fillStyle = c0;
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) g.lineTo(x, h * 0.72 + Math.sin(x / 70) * 10 + Math.sin(x / 23) * 4);
    g.lineTo(w, h); g.closePath(); g.fill();
    const base = (x) => h * 0.74 + Math.sin(x / 70) * 10;
    if (STAGE.mid === 'trees' || STAGE.mid === 'pines') {
      for (let i = 0; i < 26; i++) {
        const x = hash(i * 3.7 + 11) * w, sz = 16 + hash(i * 5.1) * 26, y = base(x);
        g.fillStyle = i % 3 ? c1 : c0;
        g.beginPath(); g.moveTo(x, y - sz * 2.1); g.lineTo(x + sz * 0.7, y); g.lineTo(x - sz * 0.7, y); g.closePath(); g.fill();
        if (STAGE.mid === 'pines') { g.fillStyle = c2; g.beginPath(); g.moveTo(x, y - sz * 2.1); g.lineTo(x + sz * 0.3, y - sz * 1.3); g.lineTo(x - sz * 0.3, y - sz * 1.3); g.closePath(); g.fill(); }
        g.fillStyle = '#3f2a1d'; g.fillRect(x - 2, y, 4, 6);
      }
      if (STAGE.mid === 'trees') { // ahşap kafes köprü siluetleri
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
      }
    } else if (STAGE.mid === 'mesa') {
      for (let i = 0; i < 6; i++) {
        const x = hash(i * 4.1 + 2) * w, bw = 50 + hash(i * 2.3) * 70, bh = 40 + hash(i * 6.7) * 50, y = base(x);
        g.fillStyle = i % 2 ? c1 : c2; g.fillRect(x - bw / 2, y - bh, bw, bh);
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x - bw / 2, y - bh + 8, bw, 3);
      }
      g.fillStyle = '#166534';
      for (let i = 0; i < 14; i++) { const x = hash(i * 7.9 + 5) * w, y = base(x), sh = 14 + hash(i) * 14; g.fillRect(x - 2, y - sh, 4, sh); g.fillRect(x - 7, y - sh * 0.7, 3, sh * 0.35); g.fillRect(x + 4, y - sh * 0.8, 3, sh * 0.4); }
    } else if (STAGE.mid === 'spires') {
      for (let i = 0; i < 18; i++) {
        const x = hash(i * 3.3 + 9) * w, bw = 8 + hash(i * 1.9) * 14, bh = 30 + hash(i * 8.1) * 60, y = base(x);
        g.fillStyle = i % 2 ? c0 : c1; g.fillRect(x - bw / 2, y - bh, bw, bh);
        g.fillStyle = c2; g.fillRect(x - 1, y - bh * 0.6, 2, bh * 0.45); // lav damarı
      }
    } else if (STAGE.mid === 'swamp') {
      // bataklık: eğri gövdeli çıplak ağaçlar + yosun saçakları + su ayna şeridi
      g.fillStyle = 'rgba(132,204,22,0.18)'; g.fillRect(0, h * 0.8, w, h * 0.2);
      for (let i = 0; i < 16; i++) {
        const x = hash(i * 3.9 + 4) * w, sz = 18 + hash(i * 6.3) * 22, y = base(x);
        g.strokeStyle = i % 2 ? c0 : c1; g.lineWidth = 3 + sz * 0.08; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + sz * 0.3, y - sz, x - sz * 0.1, y - sz * 2); g.stroke();
        g.beginPath(); g.moveTo(x, y - sz * 1.3); g.lineTo(x + sz * 0.6, y - sz * 1.7); g.moveTo(x, y - sz * 1.6); g.lineTo(x - sz * 0.5, y - sz * 2); g.stroke();
        g.fillStyle = c2; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(x - sz * 0.05, y - sz * 2.05, sz * 0.5, sz * 0.22, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      }
    } else if (STAGE.mid === 'cranes') {
      // şantiye: kule vinçler + iskele çerçeveli yarım binalar
      for (let i = 0; i < 9; i++) {
        const x = hash(i * 5.3 + 2) * w, bw = 40 + hash(i * 1.7) * 50, bh = 40 + hash(i * 7.7) * 60, y = h * 0.78;
        g.fillStyle = i % 2 ? c0 : c1; g.fillRect(x, y - bh, bw, bh);
        g.strokeStyle = 'rgba(15,23,42,0.45)'; g.lineWidth = 1;
        g.beginPath(); for (let yy = y - bh; yy < y; yy += 12) { g.moveTo(x, yy); g.lineTo(x + bw, yy); } for (let xx = x; xx <= x + bw; xx += 14) { g.moveTo(xx, y - bh); g.lineTo(xx, y); } g.stroke();
      }
      g.strokeStyle = c2; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        const x = (0.15 + i * 0.33 + hash(i * 9.1) * 0.1) * w, top = h * 0.12 + hash(i) * h * 0.15, y = h * 0.8;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, top); g.moveTo(x - 30, top + 6); g.lineTo(x + 90, top + 6); g.moveTo(x + 70, top + 6); g.lineTo(x + 70, top + 50); g.stroke();
        g.lineWidth = 1.2; g.beginPath(); for (let yy = top; yy < y; yy += 10) { g.moveTo(x - 4, yy); g.lineTo(x + 4, yy + 10); } g.stroke(); g.lineWidth = 3;
      }
    } else if (STAGE.mid === 'ruins') {
      // antik harabe: kırık sütunlar + kemerler
      for (let i = 0; i < 12; i++) {
        const x = hash(i * 2.9 + 7) * w, cw = 10 + hash(i * 4.4) * 8, ch = 30 + hash(i * 8.3) * 70, y = base(x);
        g.fillStyle = i % 2 ? c0 : c1; g.fillRect(x - cw / 2, y - ch, cw, ch); g.fillRect(x - cw * 0.8, y - ch - 5, cw * 1.6, 5);
        g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x - cw / 2 + cw * 0.6, y - ch, cw * 0.4, ch);
      }
      g.strokeStyle = c1; g.lineWidth = 7;
      for (let i = 0; i < 4; i++) { const x = hash(i * 6.1 + 1) * w, y = base(x) - 40; g.beginPath(); g.arc(x, y, 26, Math.PI, 0); g.stroke(); }
      g.fillStyle = c2; g.globalAlpha = 0.5; for (let i = 0; i < 20; i++) g.fillRect(hash(i * 3.3) * w, base(hash(i * 3.3) * w) - 4 - hash(i) * 8, 3, 3); g.globalAlpha = 1;
    } else if (STAGE.mid === 'city') {
      let x = 0;
      while (x < w) {
        const bw = 18 + hash(x * 0.37) * 30, bh = 30 + hash(x * 0.91) * 70, y = h * 0.78;
        g.fillStyle = hash(x) > 0.5 ? c0 : c1; g.fillRect(x, y - bh, bw - 2, bh + h);
        g.fillStyle = c2;
        for (let wy = y - bh + 6; wy < y - 4; wy += 9) for (let wx = x + 3; wx < x + bw - 6; wx += 7) if (hash(wx * 1.7 + wy) > 0.55) g.fillRect(wx, wy, 3, 4);
        x += bw;
      }
    }
  };
  const paintStars = (g, w, h) => {
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + hash(i * 2.2) * 0.6})`; const s = hash(i * 5.5) < 0.12 ? 2 : 1; g.fillRect(hash(i * 1.3) * w, hash(i * 3.1) * h, s, s); }
  };
  let farLayer = null, midLayer = null, skyLayer = null, layerK = 0, farTop = null, midTop = null;
  // v2.2.0: gökyüzü degradesi de tuval DPR'ında bir kez önbelleğe (karede degrade dolgu yerine 1:1 hizalı kopya)
  const paintSkyStars = (g, w, h) => { paintSky(g, w, h); paintStars(g, w, Math.round(H * 0.6)); };
  const paintSky = (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, STAGE.sky[0]); q.addColorStop(0.55, STAGE.sky[1]); q.addColorStop(1, STAGE.sky[2]); g.fillStyle = q; g.fillRect(0, 0, w, h); };
  /** Parallax katmanları + araç sprite'ları tuval DPR'ı değişince (otomatik kalite kademesi) yeniden üretilir. */
  function ensureLayers() {
    const k = canvasCss.dpr || 1;
    if (Math.abs(layerK - k) < 0.01 && farLayer) return;
    layerK = k;
    farLayer = mkLayer(farW, farH, paintFar, k);
    if (!farTop) farTop = layerTop(farW, farH, paintFar);
    farLayer._top = farTop.top; farLayer._full = farTop.full;
    // v2.5.1: yıldızlar gökyüzü katmanına bir kez gömülür (ekranın %60'ı kadar saydam ikinci kopya her karede karıştırılmaz)
    skyLayer = mkLayer(W, H, STAGE.weather === 'stars' ? paintSkyStars : paintSky, k, true);
    midLayer = mkLayer(midW, midH, paintMid, k);
    if (!midTop) midTop = layerTop(midW, midH, paintMid);
    midLayer._top = midTop.top; midLayer._full = midTop.full;
    const sk = spriteScale(k);
    if (!car || Math.abs(car._sk - sk) > 0.01) { car = buildCar(V, sk); car._sk = sk; wheelSpr = buildWheel(V, sk); }
    gaugeRpm = null; pedalKey = '';
  }
  // v1.8.0 yol dokuları (etap temalı karolar) — v2.4.0'dan beri yalnız ortalama renk kaynağı: hiçbir modda her karede
  // CanvasPattern dolgusu yok (eski Yüksek: toprak + kaya + üst şerit deseni, aynı alan iki kez = mobilde 10-15 FPS)
  let road = buildRoad(STAGE, hash);
  // araç / tekerlek sprite'ları (boya + Lastik Ebatı dahil) — oyun başında bir kez (tuval DPR'ı değişirse yeniden)
  let car = null, wheelSpr = null;
  let pedalSpr = null, pedalKey = '', gaugeRpm = null, gaugeKmh = null, pedalW = 0, pedalH = 0, pedalSc = 0;
  ensureLayers();
  // v2.1.0 tek renk arazi (Düşük / Dengeli / Otomatik): karoların ortalama rengi (kurulumda bir kez)
  let roadCol = { dirt: avgColor(road.dirt), rock: avgColor(road.rock), top: avgColor(road.top) };
  function refreshTheme() {
    road = buildRoad(STAGE, hash);
    roadCol = { dirt: avgColor(road.dirt), rock: avgColor(road.rock), top: avgColor(road.top) };
    SKY_KEY = `apexsky|${STAGE.key}|${STAGE.tod || 1}|`;
    BEAM_KEY = `apexbeam|${V.id}|${STAGE.key === 'moon' || STAGE.key === 'volcano' || STAGE.key === 'cave' ? 1 : 0.6}`;
    layerK = 0; farTop = midTop = null; // parallax katmanları yeni biyomla
  }
  const checker = mkLayer(24, 12, (g) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0f172a' : '#f8fafc'; g.fillRect(i * 6, j * 6, 6, 6); } });
  let checkerPattern = null;

  /* ---------------- Çizim ---------------- */
  const lerp = (a, b, k) => a + (b - a) * k;
  const WP = [{ x: 0, y: 0, r: 0, ax: 0, ay: 0 }, { x: 0, y: 0, r: 0, ax: 0, ay: 0 }];
  const GS_N = 1024, GS = new Float64Array(GS_N);   // karedeki zemin örnekleri (tahsis yok)
  let SKY_KEY = `apexsky|${STAGE.key}|${STAGE.tod || 1}|`; // degrade önbellek anahtarı öneki (biyom + saat tonu; karede şablon dizgi yok)
  const pxa = (v) => Math.round(v * canvasCss.dpr) / canvasCss.dpr; // cihaz pikseline hizala
  /** Katmanı (x,y)'ye 1:1 kopyalar; maxY (CSS) altını kırpar. */
  function blit(g, img, x, y, maxY, minY = -1e9) {
    const vis = Math.min(img._h, maxY - y);
    if (vis <= 0) return;
    const top = Math.max(0, Math.floor(Math.max(minY - y, img._top) * img._k)); // v2.2.0 tünel tavanı + v2.5.1 saydam üst bant kopyalanmaz
    const sh = Math.min(img.height, Math.ceil(vis * img._k)) - top;
    if (sh <= 0) return;
    // hedef boyut = kaynak piksel / tuval DPR -> cihaz pikselinde tam 1:1 (yuvarlanmış katman ölçüsü yeniden örneklemeye yol açmaz)
    const d = canvasCss.dpr || 1;
    g.drawImage(img, 0, top, img.width, sh, pxa(x), pxa(y + top / img._k), img.width / d, sh / d);
  }
  function drawTiled(g, img, scrollX, y, maxY = H, minY = -1e9) {
    const w = img._w;
    let x = -(((scrollX % w) + w) % w);
    for (; x < W; x += w) blit(g, img, x, y, maxY, minY);
  }
  /** Tek renk arazide seyrek doku: dünyaya sabit (titremez) taş / benek / kaya blokları — renk başına tek yol + tek dolgu. */
  const TX_C = 36;
  function drawSparseTexture(g, x0, x1, fx) {
    const c0 = Math.floor(x0 / TX_C), c1 = Math.ceil(x1 / TX_C), d = STAGE.dirt;
    // benekler (toprak bandı)
    for (let pass = 1; pass <= (fx ? 2 : 1); pass++) {
      g.fillStyle = d[pass];
      g.beginPath();
      for (let c = c0; c <= c1; c++) {
        const x = c * TX_C + hash(c * 1.91 + pass * 7) * TX_C, gy = groundY(x);
        const dy = 12 + hash(c * 3.7 + pass) * 40, r = 1.2 + hash(c * 5.3 + pass) * 2;
        g.rect(x - r, gy + dy - r, r * 2, r * 2);
      }
      g.fill();
    }
    // gömülü taşlar (her 2 hücrede bir) + kaya katmanında koyu bloklar
    g.fillStyle = STAGE.key === 'snow' ? '#94a3b8' : STAGE.key === 'volcano' ? '#0c0a09' : '#78716c';
    g.beginPath();
    for (let c = c0 - (c0 & 1); c <= c1; c += 2) {
      const x = c * TX_C + hash(c * 2.3) * TX_C, gy = groundY(x) + 18 + hash(c * 4.1) * 30, sz = 3 + hash(c * 6.7) * 3;
      g.moveTo(x - sz, gy + sz * 0.5); g.lineTo(x - sz * 0.6, gy - sz * 0.6); g.lineTo(x + sz * 0.5, gy - sz * 0.7); g.lineTo(x + sz, gy + sz * 0.4); g.closePath();
    }
    g.fill();
    if (fx) {
      g.fillStyle = roadCol.rockDk || (roadCol.rockDk = STAGE.dirt[1]);
      g.globalAlpha = 0.55;
      g.beginPath();
      for (let c = c0 - (c0 % 3 + 3) % 3; c <= c1; c += 3) {
        const x = c * TX_C + hash(c * 8.1) * TX_C, gy = groundY(x) + 80 + hash(c * 2.9) * 50, sz = 6 + hash(c * 1.3) * 8;
        g.moveTo(x - sz, gy); g.lineTo(x - sz * 0.3, gy - sz * 0.8); g.lineTo(x + sz * 0.7, gy - sz * 0.5); g.lineTo(x + sz, gy + sz * 0.3); g.lineTo(x, gy + sz * 0.6); g.closePath();
      }
      g.fill();
      g.globalAlpha = 1;
    }
  }
  /* v2.4.0 Yüksek mod zengin arazi: hepsi görünür örneklerden (GS) ya da görünür hücrelerden üretilir (ekran dışı çizim
     yok), renk başına tek yol + tek dolgu/çizgi, karede dizi / nesne / degrade / desen üretimi yok. */
  const DASH_LANE = [20, 16], DASH_WET = [10, 14], DASH_NONE = [];
  const EC = 14; // üst kenar damga hücresi (dünya px)
  function richCols() {
    if (roadCol.rich) return roadCol.rich;
    const d = STAGE.dirt, t = STAGE.top, k = STAGE.key;
    roadCol.rich = {
      strata: [d[2], d[1]],
      a: k === 'valley' ? '#4ade80' : k === 'swamp' ? '#84cc16' : k === 'snow' ? '#ffffff' : k === 'canyon' ? '#fde7c2' : t[1],
      b: k === 'valley' ? '#15803d' : k === 'swamp' ? '#365314' : k === 'snow' ? '#bae6fd' : k === 'canyon' ? '#b7793d' : t[0]
    };
    return roadCol.rich;
  }
  /** Toprak bandında iki ince katman çizgisi (zemini izler; tek yol, çizgi). */
  function drawStrata(g, x0, gn, stepX) {
    const c = richCols();
    g.lineJoin = 'round';
    // kenar altı gölge bandı (derinlik) + iki katman çizgisi
    g.strokeStyle = '#000'; g.globalAlpha = 0.22; g.lineWidth = 6;
    g.beginPath();
    for (let i = 0; i < gn; i += 2) { const x = x0 + i * stepX, y = GS[i] + 14; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    g.lineWidth = 3;
    for (let L = 0; L < 2; L++) {
      const off = L ? 46 : 28, amp = L ? 5 : 4, fq = L ? 0.021 : 0.033;
      g.strokeStyle = c.strata[L]; g.globalAlpha = L ? 0.75 : 0.9;
      g.beginPath();
      for (let i = 0; i < gn; i += 2) { const x = x0 + i * stepX, y = GS[i] + off + Math.sin(x * fq + L * 2) * amp; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
    // kaya katmanında tek ince damar (derin bölgede düzlük hissini kırar)
    g.strokeStyle = STAGE.dirt[2]; g.globalAlpha = 0.28; g.lineWidth = 4;
    g.beginPath();
    for (let i = 0; i < gn; i += 3) { const x = x0 + i * stepX, y = GS[i] + 104 + Math.sin(x * 0.012) * 12; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    g.globalAlpha = 1;
  }
  /** Yüksek: toprakta seyrek iri gömülü taşlar (gövde + üst ışık kenarı; renk başına tek yol, görünür hücreler). */
  function drawRichStones(g, x0, x1) {
    const SC = 72, c0 = Math.floor(x0 / SC), c1 = Math.ceil(x1 / SC), k = STAGE.key;
    const body = k === 'snow' ? '#64748b' : k === 'volcano' ? '#0c0a09' : k === 'moon' ? '#374151' : k === 'canyon' ? '#8f5a2a' : '#57534e';
    const lit = k === 'snow' ? '#e2e8f0' : k === 'volcano' ? '#f97316' : k === 'moon' ? '#9ca3af' : k === 'canyon' ? '#e9b872' : '#a8a29e';
    for (let pass = 0; pass < 2; pass++) {
      if (pass) { g.strokeStyle = lit; g.lineWidth = 1.6; g.globalAlpha = k === 'volcano' ? 0.7 : 0.8; } else g.fillStyle = body;
      g.beginPath();
      for (let cI = c0; cI <= c1; cI++) {
        const h0 = hash(cI * 7.13 + 1.5); if (h0 < 0.3) continue;
        const x = cI * SC + h0 * SC, gy = groundY(x) + 22 + hash(cI * 3.37) * 26, sz = 5 + hash(cI * 9.1) * 6;
        if (pass) { g.moveTo(x - sz * 0.8, gy - sz * 0.3); g.lineTo(x - sz * 0.4, gy - sz * 0.75); g.lineTo(x + sz * 0.6, gy - sz * 0.65); }
        else { g.moveTo(x - sz, gy + sz * 0.5); g.lineTo(x - sz * 0.5, gy - sz * 0.8); g.lineTo(x + sz * 0.7, gy - sz * 0.7); g.lineTo(x + sz, gy + sz * 0.3); g.lineTo(x + sz * 0.2, gy + sz * 0.8); g.closePath(); }
      }
      if (pass) g.stroke(); else g.fill();
    }
    g.globalAlpha = 1;
  }
  /** Biyoma özel net üst kenar: çimen tutamları / kar kenarı + saçak / kum sırtı / ıslak çamur yansıması / çakıl /
   *  bazalt çatlağı / mağara kaya kenarı / gece otoyolu şeridi. */
  function drawRichEdge(g, x0, x1, gn, stepX) {
    const c = richCols(), k = STAGE.key;
    const c0 = Math.floor(x0 / EC), c1 = Math.ceil(x1 / EC);
    const edgeLine = (off, col, lw, alpha, dash) => {
      g.strokeStyle = col; g.lineWidth = lw; g.globalAlpha = alpha; if (dash) g.setLineDash(dash);
      g.beginPath();
      for (let i = 0; i < gn; i++) { const x = x0 + i * stepX, y = GS[i] + off; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      if (dash) g.setLineDash(DASH_NONE);
      g.globalAlpha = 1;
    };
    if (k === 'valley' || k === 'swamp') {
      // çimen / saz tutamları: hücre başına 2-3 ince üçgen, iki ton (renk başına tek yol)
      for (let pass = 0; pass < 2; pass++) {
        g.fillStyle = pass ? c.b : c.a;
        g.beginPath();
        for (let cI = c0; cI <= c1; cI++) {
          const h0 = hash(cI * 1.37 + pass * 5.1);
          const x = cI * EC + h0 * EC, gy = groundY(x) + 1, hgt = (k === 'swamp' ? 12 : 9) + hash(cI * 2.9 + pass) * 7;
          g.moveTo(x - 2.4, gy); g.lineTo(x - 0.6 + (pass ? 1.5 : -1.5), gy - hgt); g.lineTo(x + 1.2, gy);
          g.moveTo(x + 1.6, gy); g.lineTo(x + 3.6, gy - hgt * 0.7); g.lineTo(x + 4.4, gy);
        }
        g.fill();
      }
      if (k === 'swamp') edgeLine(9, 'rgba(226,240,203,0.9)', 2, 0.28, DASH_WET); // ıslak çamur yansıması
    } else if (k === 'snow') {
      edgeLine(0.5, '#ffffff', 9, 1, null); // dolgun kar kenarı
      edgeLine(6, '#bae6fd', 2, 0.9, null);
      g.fillStyle = '#e0f2fe';
      g.beginPath();
      for (let cI = c0; cI <= c1; cI += 2) { // saçak / buz damlaları
        const h0 = hash(cI * 3.1); if (h0 < 0.35) continue;
        const x = cI * EC + h0 * EC, gy = groundY(x) + 6, l = 4 + hash(cI * 1.7) * 7;
        g.moveTo(x - 2.2, gy); g.lineTo(x, gy + l); g.lineTo(x + 2.2, gy);
      }
      g.fill();
    } else if (k === 'canyon') {
      edgeLine(-0.5, c.a, 3, 0.95, null);  // kum sırtı ışık çizgisi
      edgeLine(11, c.b, 3, 0.7, null);     // sırt gölgesi
      g.strokeStyle = c.b; g.lineWidth = 1.8; g.globalAlpha = 0.7; // rüzgâr dalgacıkları
      g.beginPath();
      for (let cI = c0; cI <= c1; cI += 2) { const x = cI * EC + hash(cI * 4.3) * EC, gy = groundY(x) + 17; g.moveTo(x - 6, gy); g.quadraticCurveTo(x, gy - 3, x + 6, gy); }
      g.stroke(); g.globalAlpha = 1;
    } else if (k === 'site' || k === 'cave') {
      // çakıl / mağara kaya kenarı: kenar boyunca köşeli bloklar (iki ton)
      for (let pass = 0; pass < 2; pass++) {
        g.fillStyle = pass ? (k === 'cave' ? '#292524' : '#3f3f46') : c.a;
        g.beginPath();
        for (let cI = c0; cI <= c1; cI++) {
          const h0 = hash(cI * 2.17 + pass * 3.3); if (h0 < (pass ? 0.55 : 0.3)) continue;
          const x = cI * EC + h0 * EC, gy = groundY(x) + (pass ? 9 : 2), sz = (k === 'cave' ? 3.2 : 2.2) + hash(cI * 5.9) * 2.4;
          g.moveTo(x - sz, gy + sz * 0.5); g.lineTo(x - sz * 0.5, gy - sz * 0.6); g.lineTo(x + sz * 0.7, gy - sz * 0.5); g.lineTo(x + sz, gy + sz * 0.4); g.closePath();
        }
        g.fill();
      }
      if (k === 'cave') edgeLine(12, '#1c1917', 2, 0.6, null);
    } else if (k === 'volcano') {
      // bazalt çatlakları: kenardan aşağı zikzak (tek yol)
      g.strokeStyle = '#ea580c'; g.lineWidth = 2; g.globalAlpha = 0.75;
      g.beginPath();
      for (let cI = c0 - (c0 & 1); cI <= c1; cI += 2) {
        const x = cI * EC + hash(cI * 6.1) * EC * 2, gy = groundY(x) + 6, l = 14 + hash(cI * 2.2) * 22;
        g.moveTo(x, gy); g.lineTo(x + 4, gy + l * 0.35); g.lineTo(x - 2, gy + l * 0.7); g.lineTo(x + 3, gy + l);
      }
      g.stroke(); g.globalAlpha = 1;
    } else if (k === 'moon') {
      edgeLine(6, '#e0e7ff', 2.4, 0.75, DASH_LANE); // gece otoyolu şeridi
      edgeLine(13, '#312e81', 1.5, 0.6, null);
    }
  }
  /** Amortisör: gövde bağlantısı (ax,ay) -> tekerlek göbeği (x,y). Dış silindir + krom piston mili + yay sarmalı;
   *  uzunluk fizikteki gerçek sıkışmayla her karede değişir. */
  function shock(g, ax, ay, x, y, compK) {
    const dx = x - ax, dy = y - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    const bw = Math.max(3.2, V.r * 0.2);
    // dış silindir (üst yarı)
    const cl = len * 0.52;
    g.lineCap = 'round';
    g.strokeStyle = '#334155'; g.lineWidth = bw + 1.6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + ux * cl, ay + uy * cl); g.stroke();
    g.strokeStyle = '#64748b'; g.lineWidth = bw; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ax - nx * bw * 0.25, ay - ny * bw * 0.25); g.lineTo(ax + ux * cl - nx * bw * 0.25, ay + uy * cl - ny * bw * 0.25); g.stroke();
    // krom piston mili (alt yarı)
    g.strokeStyle = '#e2e8f0'; g.lineWidth = Math.max(1.6, bw * 0.42); g.beginPath(); g.moveTo(ax + ux * cl * 0.9, ay + uy * cl * 0.9); g.lineTo(x, y); g.stroke();
    // yay sarmalı: sıkışınca sarmallar sıklaşır (aynı tur sayısı, kısalan boy)
    const coils = 6, amp = bw * 0.95, s0 = len * 0.08, s1 = len * 0.86;
    const springCol = V.paint === 'gold' ? '#fde68a' : V.paint === 'neon' ? '#22d3ee' : compK > 0.6 ? '#fb923c' : '#facc15';
    g.lineWidth = Math.max(1.4, V.r * 0.085); g.strokeStyle = springCol;
    g.beginPath(); g.moveTo(ax + ux * s0, ay + uy * s0);
    for (let i = 1; i <= coils * 2; i++) {
      const kk = s0 + (s1 - s0) * (i / (coils * 2)), sg = i % 2 ? 1 : -1;
      g.lineTo(ax + ux * kk + nx * amp * sg, ay + uy * kk + ny * amp * sg);
    }
    g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 0.8; g.stroke();
    // bağlantı burçları
    g.fillStyle = '#1f2937'; g.beginPath(); g.arc(ax, ay, bw * 0.55, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#94a3b8'; g.beginPath(); g.arc(ax, ay, bw * 0.25, 0, Math.PI * 2); g.fill();
  }
  /** Tekerlek: önceden çizilmiş sprite, fizikteki yarıçapın AYNISI (V.r) — Lastik Ebatı görsel + fizik tek kaynak.
   *  Fren kaliperi dönmez (gövde açısına bağlı); frende kızarır. */
  function drawWheel(g, x, y, rot, ba, braking) {
    const R = wheelSpr._R;
    g.save(); g.translate(x, y);
    g.rotate(rot); g.drawImage(wheelSpr, -R, -R, R * 2, R * 2);
    // lastik dış hattı: fizik yarıçapında (V.r) keskin kenar — yakınlaşmada sprite kenarı yumuşamasın
    g.strokeStyle = 'rgba(8,10,16,0.9)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, V.r, 0, Math.PI * 2); g.stroke();
    g.rotate(ba - rot);
    g.strokeStyle = braking ? '#f97316' : '#dc2626'; g.lineWidth = Math.max(2.4, V.r * 0.13); g.lineCap = 'butt';
    g.beginPath(); g.arc(0, 0, V.r * 0.38, -2.55, -1.85); g.stroke();
    if (braking) { g.strokeStyle = 'rgba(253,186,116,0.55)'; g.lineWidth = 1; g.stroke(); }
    g.restore();
  }
  /* v2.3.0 palet / kayak: save/restore yok, döndürme elle (cos/sin); palet dış kenarı TAM fizik yarıçapında (V.r) */
  function capsulePath(g, ax, ay, bx2, by2, R) {
    const dx = bx2 - ax, dy = by2 - ay, a = Math.atan2(dy, dx);
    g.beginPath();
    g.arc(bx2, by2, R, a - Math.PI / 2, a + Math.PI / 2);
    g.arc(ax, ay, R, a + Math.PI / 2, a + Math.PI * 1.5);
    g.closePath();
  }
  function trackBand(g, ax, ay, bx2, by2, roll) {
    capsulePath(g, ax, ay, bx2, by2, V.r - 3);
    g.lineJoin = 'round';
    g.strokeStyle = '#0b0f17'; g.lineWidth = 6; g.stroke();
    g.setLineDash(TREAD_DASH); g.lineDashOffset = -roll * V.r;
    g.strokeStyle = '#475569'; g.lineWidth = 3; g.stroke();
    g.setLineDash(NO_DASH);
  }
  const TREAD_DASH = [3, 4], NO_DASH = [];
  function drawTracks(g, A, B, braking, ba) {
    drawWheel(g, A.x, A.y, A.r, ba, false); drawWheel(g, B.x, B.y, B.r, ba, false);
    // yol tekerlekleri (3, küçük) tek yol + tek dolgu
    g.fillStyle = '#44403c'; g.beginPath();
    for (let i = 1; i <= 3; i++) { const k = i / 4, x = A.x + (B.x - A.x) * k, y = A.y + (B.y - A.y) * k; g.moveTo(x + V.r * 0.48, y); g.arc(x, y, V.r * 0.48, 0, Math.PI * 2); }
    g.fill();
    g.fillStyle = '#a8a29e'; g.beginPath();
    for (let i = 1; i <= 3; i++) { const k = i / 4, x = A.x + (B.x - A.x) * k, y = A.y + (B.y - A.y) * k; g.moveTo(x + V.r * 0.16, y); g.arc(x, y, V.r * 0.16, 0, Math.PI * 2); }
    g.fill();
    trackBand(g, A.x, A.y, B.x, B.y, A.r);
  }
  function drawSledTrack(g, A, ba) {
    const ux = Math.cos(ba) * V.r * 0.75, uy = Math.sin(ba) * V.r * 0.75;
    trackBand(g, A.x - ux, A.y - uy, A.x + ux, A.y + uy, A.r);
  }
  function drawSki(g, F, ba) {
    const c = Math.cos(ba), sn = Math.sin(ba), P = (lx, ly) => { SKI.x = F.x + lx * c - ly * sn; SKI.y = F.y + lx * sn + ly * c; return SKI; };
    const r = V.r, yb = r - 2.5;
    g.lineCap = 'round';
    // kayak gövdesi: alt kenar fizik temas çizgisinde (r), uç yukarı kıvrık
    g.strokeStyle = '#0f172a'; g.lineWidth = 5; g.beginPath();
    let p = P(-r * 1.7, yb); g.moveTo(p.x, p.y); p = P(r * 1.3, yb); g.lineTo(p.x, p.y);
    p = P(r * 1.95, yb - 3); const cx = p.x, cy = p.y; p = P(r * 2.2, yb - 11); g.quadraticCurveTo(cx, cy, p.x, p.y); g.stroke();
    g.strokeStyle = V.col.trim; g.lineWidth = 1.6; g.stroke();
    // bağlantı ayağı (göbek -> kayak)
    g.strokeStyle = '#334155'; g.lineWidth = 3; g.beginPath(); g.moveTo(F.x, F.y); p = P(0, yb - 3); g.lineTo(p.x, p.y); g.stroke();
    g.fillStyle = '#94a3b8'; g.beginPath(); g.arc(F.x, F.y, 3, 0, Math.PI * 2); g.fill();
  }
  const SKI = { x: 0, y: 0 };
  /** Zemine oturan dinamik gölge: araç gövdesinin altına ve tekerleklere; yükseldikçe küçülür/silikleşir. */
  function groundShadow(g, x, wy, rx, alpha) {
    const gy = groundY(x), hgt = Math.max(0, gy - wy);
    const a = alpha * Math.max(0, 1 - hgt / 260);
    if (a < 0.03) return;
    const sl = Math.atan(slopeAt(x)), sc = Math.max(0.45, 1 - hgt / 420);
    // v2.1.0: save/translate/rotate/restore ve karede rgba dizgisi yok — elipsin kendi açısı + globalAlpha
    g.globalAlpha = a; g.fillStyle = '#000';
    g.beginPath(); g.ellipse(x, gy + 1, rx * sc, Math.max(1.5, rx * 0.12 * sc), sl, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
  /** Eklemli, kasklı sürücü (gövde yerel koordinatı; araç yönü +x). lean: + öne / − arkaya. hx,hy: kafa (yerel). */
  const DRV = { ex: 0, ey: 0 };
  function ik(sx, sy, tx, ty, l1, l2, bendSign) {
    const dx = tx - sx, dy = ty - sy, d = Math.min(l1 + l2 - 0.01, Math.hypot(dx, dy) || 0.01);
    const a = Math.atan2(dy, dx), cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const b = Math.acos(Math.max(-1, Math.min(1, cosA))) * bendSign;
    DRV.ex = sx + Math.cos(a + b) * l1; DRV.ey = sy + Math.sin(a + b) * l1;
  }
  // v2.5.1 sıfır kare içi çöp: kask degradesi anahtarı ve üreticisi araç başına bir kez (her karede şablon dize / kapanış yok)
  const HELM_KEY = `apexhelm|${V.id}|${V.paint}`;
  const HELM_R = HEAD_R + 1; // drawDriver içindeki kask yarıçapı (R) ile aynı
  const mkHelmGrad = (cx) => {
    const q = cx.createLinearGradient(0, -HELM_R, 0, HELM_R);
    q.addColorStop(0, '#ffffff'); q.addColorStop(0.18, V.col.helmet); q.addColorStop(0.75, V.col.helmet); q.addColorStop(1, 'rgba(15,23,42,0.9)');
    return q;
  };
  function drawDriver(g, hx, hy, tilt, flash) {
    const { col } = V, G0 = car.geo;
    const hipX = G0.hip.x, hipY = G0.hip.y;
    // gövde eğimi: kalça etrafında
    const tl = Math.hypot(hx - hipX, hy - hipY);
    const sa = Math.atan2(hy - hipY, hx - hipX);
    const shX = hipX + Math.cos(sa) * tl * 0.62, shY = hipY + Math.sin(sa) * tl * 0.62;
    const suit = col.dark, suitHi = col.trim;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // bacaklar (kokpit içinde; ön katman alt kısmını örter)
    ik(hipX, hipY, G0.foot.x, G0.foot.y, 15, 15, -1);
    g.strokeStyle = suit; g.lineWidth = 6.5; g.beginPath(); g.moveTo(hipX, hipY); g.lineTo(DRV.ex, DRV.ey); g.lineTo(G0.foot.x, G0.foot.y); g.stroke();
    g.fillStyle = '#111827'; g.beginPath(); g.ellipse(G0.foot.x + 2, G0.foot.y, 4, 2.6, 0, 0, Math.PI * 2); g.fill();
    // gövde (tulum) + yarış şeridi
    g.strokeStyle = suit; g.lineWidth = 10; g.beginPath(); g.moveTo(hipX, hipY); g.lineTo(shX, shY); g.stroke();
    g.strokeStyle = suitHi; g.lineWidth = 2; g.beginPath(); g.moveTo(hipX + 1.5, hipY - 1); g.lineTo(shX + 1.5, shY); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(hipX - 3, hipY - 2); g.lineTo(shX - 3, shY + 1); g.stroke();
    // emniyet kemeri
    g.strokeStyle = '#0f172a'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(shX - 3, shY - 1); g.lineTo(hipX + 3, hipY - 1); g.stroke();
    // direksiyon
    const wx = G0.hand.x, wy = G0.hand.y;
    g.strokeStyle = '#1f2937'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(wx + 2, wy - 5); g.lineTo(wx + 5, wy + 6); g.stroke();
    g.strokeStyle = '#475569'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(wx + 4, wy + 1); g.lineTo(wx + 10, wy + 8); g.stroke();
    // kollar: dirsek bükülür, eller direksiyonda
    ik(shX, shY, wx, wy, 10, 10.5, 1);
    g.strokeStyle = suit; g.lineWidth = 5; g.beginPath(); g.moveTo(shX, shY); g.lineTo(DRV.ex, DRV.ey); g.lineTo(wx, wy); g.stroke();
    g.strokeStyle = suitHi; g.lineWidth = 1.1; g.beginPath(); g.moveTo(shX + 0.5, shY - 1.5); g.lineTo(DRV.ex + 0.5, DRV.ey - 1.5); g.stroke();
    g.fillStyle = '#111827'; g.beginPath(); g.arc(wx, wy, 2.8, 0, Math.PI * 2); g.fill();
    // yaylı boyun
    g.strokeStyle = '#1f2937'; g.lineWidth = 4.2; g.beginPath(); g.moveTo(shX, shY); g.lineTo(hx, hy + 4); g.stroke();
    // kask (özgün aerodinamik tam kapalı tasarım)
    g.save(); g.translate(hx, hy); g.rotate(tilt);
    const R = HEAD_R + 1;
    // rüzgârda dalgalanan kısa kayış/atkı
    const sp = Math.min(1, Math.abs(fwdNow) / 700), wav = Math.sin(t * 22) * (1 + sp * 2.5);
    g.strokeStyle = col.trim; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(-R * 0.5, R * 0.75); g.quadraticCurveTo(-R - 4 - sp * 5, R * 0.85 + wav, -R - 9 - sp * 9, R * 0.55 + wav * 1.6); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; g.stroke();
    // kabuk + arka spoiler
    g.fillStyle = flash ? '#ffffff' : Gfx.grad(g, HELM_KEY, mkHelmGrad); // v2.5.1: anahtar + üretici kurulumda bir kez
    g.beginPath();
    g.moveTo(R * 0.95, R * 0.35);
    g.bezierCurveTo(R * 1.05, -R * 0.75, -R * 0.2, -R * 1.25, -R * 0.9, -R * 0.55);
    g.lineTo(-R * 1.45, -R * 0.05);           // aerodinamik arka kuyruk
    g.lineTo(-R * 0.85, R * 0.45);
    g.quadraticCurveTo(-R * 0.2, R * 1.05, R * 0.55, R * 0.92);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(15,23,42,0.55)'; g.lineWidth = 0.9; g.stroke();
    // yarış şeridi (boyunca)
    g.strokeStyle = col.trim; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(R * 0.55, -R * 0.62); g.quadraticCurveTo(-R * 0.3, -R * 1.05, -R * 1.25, -R * 0.18); g.stroke();
    // vizör (koyu cam) + ışık yansıması
    g.fillStyle = '#0b1220';
    g.beginPath(); g.moveTo(R * 0.98, -R * 0.12); g.quadraticCurveTo(R * 0.62, -R * 0.62, R * 0.02, -R * 0.46);
    g.lineTo(-R * 0.05, R * 0.12); g.quadraticCurveTo(R * 0.55, R * 0.3, R * 0.98, R * 0.18); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(125,211,252,0.85)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(R * 0.12, -R * 0.36); g.quadraticCurveTo(R * 0.55, -R * 0.5, R * 0.86, -R * 0.12); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(R * 0.58, -R * 0.28, 1.1, 0, Math.PI * 2); g.fill();
    // çene koruması + nefes ızgarası
    g.fillStyle = 'rgba(15,23,42,0.45)'; g.fillRect(R * 0.45, R * 0.36, R * 0.35, 1); g.fillRect(R * 0.42, R * 0.52, R * 0.3, 1);
    // kabuk parlaması
    g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.3;
    g.beginPath(); g.arc(-R * 0.1, -R * 0.05, R * 0.78, Math.PI * 1.08, Math.PI * 1.38); g.stroke();
    g.restore();
    // kaza: başın etrafında dönen yıldızlar
    if (crashing) {
      for (let i = 0; i < 3; i++) {
        const a = t * 9 + i * 2.09, sx = hx + Math.cos(a) * 14, sy = hy - 10 + Math.sin(a) * 5;
        g.fillStyle = i % 2 ? '#fde047' : '#ffffff';
        g.beginPath(); g.moveTo(sx, sy - 3.5); g.lineTo(sx + 1.1, sy - 1.1); g.lineTo(sx + 3.5, sy); g.lineTo(sx + 1.1, sy + 1.1);
        g.lineTo(sx, sy + 3.5); g.lineTo(sx - 1.1, sy + 1.1); g.lineTo(sx - 3.5, sy); g.lineTo(sx - 1.1, sy - 1.1); g.closePath(); g.fill();
      }
    }
  }
  let BEAM_KEY = `apexbeam|${V.id}|${STAGE.key === 'moon' || STAGE.key === 'volcano' || STAGE.key === 'cave' ? 1 : 0.6}`;
  let beamLx = 0, beamNight = 1;
  const mkBeamGrad = (cx) => {
    const q = cx.createLinearGradient(beamLx, 0, beamLx + 110, 0);
    q.addColorStop(0, `rgba(254,249,195,${0.42 * beamNight})`); q.addColorStop(1, 'rgba(254,249,195,0)');
    return q;
  };
  /** Gövde-yerel dinamik katman: far huzmesi, stop lambası (frende parlar), egzoz alevi, altın boya pırıltısı. */
  function drawCarFx(g) {
    const { geo } = car;
    const L = geo.lamp, T = geo.tail;
    const night = STAGE.key === 'moon' || STAGE.key === 'volcano' || STAGE.key === 'cave' ? 1 : 0.6;
    if (gfxLevel().fx) { // Düşük kalitede büyük yarı saydam far huzmesi çizilmez (overdraw)
      beamLx = L.x; beamNight = night;
      g.fillStyle = Gfx.grad(g, BEAM_KEY, mkBeamGrad); // v2.5.1: üretici bir kez (önbellek isabetinde çağrılmaz)
      g.beginPath(); g.moveTo(L.x + 1, L.y - 2); g.lineTo(L.x + 110, L.y - 16); g.lineTo(L.x + 110, L.y + 26); g.lineTo(L.x + 1, L.y + 2.5); g.closePath(); g.fill();
    }
    if (brakeIn && !crashing) {
      g.fillStyle = 'rgba(239,68,68,0.28)'; g.beginPath(); g.arc(T.x - 1, T.y, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ef4444'; Gfx.rrect(g, T.x - 1.6, T.y - 2.6, 3.2, 5.2, 1); g.fill();
      g.fillStyle = '#fecaca'; g.fillRect(T.x - 0.6, T.y - 1.6, 1.2, 1.6);
    }
    // egzoz alevi (gaz + yüksek devir / turbo / kalkış boostu)
    const P = geo.pipe;
    if (!crashing && ((gasIn && fuel > 0 && (rpm > 0.86 || turbo)) || boostT > 0)) {
      const fl = (boostT > 0 ? 16 : 9) + Math.sin(t * 60) * 3;
      g.fillStyle = V.thrust ? '#67e8f9' : '#f97316';
      g.beginPath(); g.moveTo(P.x, P.y - 3); g.lineTo(P.x - fl, P.y); g.lineTo(P.x, P.y + 3); g.closePath(); g.fill();
      g.fillStyle = V.thrust ? '#ecfeff' : '#fde047';
      g.beginPath(); g.moveTo(P.x, P.y - 1.5); g.lineTo(P.x - fl * 0.55, P.y); g.lineTo(P.x, P.y + 1.5); g.closePath(); g.fill();
    }
    if (V.paint === 'gold') {
      const tw = 0.5 + 0.5 * Math.sin(t * 6);
      g.globalAlpha = 0.4 + 0.5 * tw; g.fillStyle = '#ffffff';
      g.fillRect(V.cw / 4 - 1, -V.ch / 2 + 1, 2, 7); g.fillRect(V.cw / 4 - 3.5, -V.ch / 2 + 3.5, 7, 2);
      g.globalAlpha = 1;
    }
  }
  /** Dekor (yalnız görünür hücreler): ağaç / kaktüs / karlı çam / bazalt kaya / neon lamba + vadide ahşap köprü. */
  const DECO_CELL = 260;
  // v2.5.1 dekor toplu çizim: görünür öğeler önce sabit dizilere toplanır (karede tahsis yok), sonra RENK BAŞINA tek yol +
  // tek dolgu / çizgi (eskiden öğe başına 2-6 ayrı beginPath/fill). Köprü / tümsek yerinde çizilir.
  const DK_MAX = 24, DKX = new Float32Array(DK_MAX), DKY = new Float32Array(DK_MAX), DKS = new Float32Array(DK_MAX), DKH = new Float32Array(DK_MAX), DKC = new Int16Array(DK_MAX);
  function drawDecor(g, x0, x1) {
    const c0 = Math.floor((x0 - 80) / DECO_CELL), c1 = Math.floor((x1 + 80) / DECO_CELL);
    let n = 0;
    for (let ci = c0; ci <= c1; ci++) {
      const hv = hash(ci * 1.37 + STAGE.id * 11.1);
      const x = ci * DECO_CELL + hash(ci * 2.71) * 140;
      if (x < FLAT + 60 || Math.abs(x - FINISH_X) < 320 || hv < 0.42) continue;
      if (hv > 0.9) { bridge(g, x, STAGE.key === 'valley' || STAGE.key === 'canyon'); continue; }
      if (hv < 0.5) { bump(g, x); continue; }
      if (n >= DK_MAX) break;
      DKX[n] = x; DKY[n] = groundY(x); DKS[n] = 0.8 + hash(ci * 3.9) * 0.6; DKH[n] = hv; DKC[n] = ci; n++;
    }
    if (!n) return;
    const D = STAGE.deco;
    if (D === 'tree') {
      g.fillStyle = '#5b3412'; for (let i = 0; i < n; i++) { const x = DKX[i], y = DKY[i], s = DKS[i]; g.fillRect(x - 3 * s, y - 26 * s, 6 * s, 26 * s); }
      for (let pass = 0; pass < 2; pass++) { // iki yeşil tonu: renk başına tek yol
        g.fillStyle = pass ? '#15803d' : '#16a34a'; g.beginPath();
        for (let i = 0; i < n; i++) { if ((DKH[i] > 0.7) !== !!pass) continue; const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x + 16 * s, y - 34 * s); g.arc(x, y - 34 * s, 16 * s, 0, Math.PI * 2); }
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.beginPath();
      for (let i = 0; i < n; i++) { const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x + s, y - 39 * s); g.arc(x - 5 * s, y - 39 * s, 6 * s, 0, Math.PI * 2); }
      g.fill();
    } else if (D === 'cactus') {
      g.fillStyle = '#a8643a'; g.beginPath();
      for (let i = 0; i < n; i++) { if (DKH[i] <= 0.82) continue; const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x - 22 * s, y + 2); g.lineTo(x - 14 * s, y - 20 * s); g.lineTo(x + 8 * s, y - 24 * s); g.lineTo(x + 24 * s, y + 2); g.closePath(); } // kum taşı
      g.fill();
      g.fillStyle = '#15803d';
      for (let i = 0; i < n; i++) {
        if (DKH[i] > 0.82) continue;
        const x = DKX[i], y = DKY[i], s = DKS[i];
        g.fillRect(x - 4 * s, y - 40 * s, 8 * s, 40 * s);
        g.fillRect(x - 14 * s, y - 28 * s, 5 * s, 14 * s); g.fillRect(x - 14 * s, y - 17 * s, 12 * s, 5 * s);
        g.fillRect(x + 9 * s, y - 34 * s, 5 * s, 16 * s); g.fillRect(x + 2 * s, y - 22 * s, 12 * s, 5 * s);
      }
    } else if (D === 'pine') {
      // katmanlar alttan üste (k = 0..2): her katmanda koyu gövde + kar şapkası; kat başına iki toplu dolgu
      for (let k = 0; k < 3; k++) {
        g.fillStyle = '#14532d'; g.beginPath();
        for (let i = 0; i < n; i++) { const x = DKX[i], s = DKS[i], ty = DKY[i] - 14 * s - k * 13 * s, tw = (20 - k * 5) * s; g.moveTo(x, ty - 16 * s); g.lineTo(x + tw, ty); g.lineTo(x - tw, ty); g.closePath(); }
        g.fill();
        g.fillStyle = '#f8fafc'; g.beginPath();
        for (let i = 0; i < n; i++) { const x = DKX[i], s = DKS[i], ty = DKY[i] - 14 * s - k * 13 * s, tw = (20 - k * 5) * s; g.moveTo(x, ty - 16 * s); g.lineTo(x + tw * 0.45, ty - 8 * s); g.lineTo(x - tw * 0.45, ty - 8 * s); g.closePath(); }
        g.fill();
      }
      g.fillStyle = '#3f2a1d'; for (let i = 0; i < n; i++) { const s = DKS[i]; g.fillRect(DKX[i] - 2.5 * s, DKY[i] - 14 * s, 5 * s, 14 * s); }
    } else if (D === 'rock') {
      g.fillStyle = '#1c1917'; g.beginPath();
      for (let i = 0; i < n; i++) { const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x - 18 * s, y + 2); g.lineTo(x - 10 * s, y - 26 * s); g.lineTo(x + 6 * s, y - 30 * s); g.lineTo(x + 18 * s, y + 2); g.closePath(); }
      g.fill();
      g.strokeStyle = '#f97316'; g.lineWidth = 2;
      for (let i = 0; i < n; i++) { // lav parıltısı: öğe başına ayrı saydamlık (faz farkı) korunur
        const x = DKX[i], y = DKY[i], s = DKS[i];
        g.globalAlpha = 0.55 + 0.35 * Math.sin(t * 3 + DKC[i]);
        g.beginPath(); g.moveTo(x - 6 * s, y - 20 * s); g.lineTo(x, y - 10 * s); g.lineTo(x - 3 * s, y); g.stroke();
      }
      g.globalAlpha = 1;
    } else if (D === 'reed') {
      g.lineWidth = 2;
      for (let pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass ? '#4d7c0f' : '#3f6212'; g.beginPath();
        for (let i = 0; i < n; i++) { if ((DKH[i] > 0.7) !== !!pass) continue; const x = DKX[i], y = DKY[i], s = DKS[i]; for (let q = 0; q < 5; q++) { const qx = x + (q - 2) * 5 * s; g.moveTo(qx, y + 2); g.lineTo(qx + (q - 2) * 2, y - (18 + q * 4) * s); } }
        g.stroke();
      }
      g.fillStyle = '#78350f'; for (let i = 0; i < n; i++) g.fillRect(DKX[i] - 1.5, DKY[i] - 30 * DKS[i], 3, 8 * DKS[i]);
    } else if (D === 'cone') {
      g.fillStyle = '#d6d3d1'; g.beginPath();
      for (let i = 0; i < n; i++) { if (DKH[i] <= 0.75) continue; const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x - 18 * s, y + 2); g.lineTo(x - 10 * s, y - 20 * s); g.lineTo(x + 10 * s, y - 20 * s); g.lineTo(x + 18 * s, y + 2); g.closePath(); } // beton bariyer
      g.fill();
      g.fillStyle = '#ef4444'; for (let i = 0; i < n; i++) { if (DKH[i] <= 0.75) continue; const s = DKS[i]; g.fillRect(DKX[i] - 12 * s, DKY[i] - 14 * s, 24 * s, 4 * s); }
      g.fillStyle = '#f97316'; g.beginPath();
      for (let i = 0; i < n; i++) { if (DKH[i] > 0.75) continue; const x = DKX[i], y = DKY[i], s = DKS[i]; g.moveTo(x - 9 * s, y + 1); g.lineTo(x, y - 24 * s); g.lineTo(x + 9 * s, y + 1); g.closePath(); } // trafik konisi
      g.fill();
      g.fillStyle = '#f8fafc'; for (let i = 0; i < n; i++) { if (DKH[i] > 0.75) continue; const s = DKS[i]; g.fillRect(DKX[i] - 5 * s, DKY[i] - 13 * s, 10 * s, 3.5 * s); }
    } else if (D === 'column') {
      g.fillStyle = '#a8a29e'; for (let i = 0; i < n; i++) { const s = DKS[i], k = 46 * s * (0.6 + DKH[i] * 0.5); g.fillRect(DKX[i] - 7 * s, DKY[i] - k, 14 * s, k); }
      g.fillStyle = '#d6d3d1'; for (let i = 0; i < n; i++) { const s = DKS[i]; g.fillRect(DKX[i] - 10 * s, DKY[i] - 50 * s * (0.6 + DKH[i] * 0.5), 20 * s, 5 * s); }
      g.fillStyle = 'rgba(0,0,0,0.2)'; for (let i = 0; i < n; i++) { const s = DKS[i], k = 46 * s * (0.6 + DKH[i] * 0.5); g.fillRect(DKX[i] + 2 * s, DKY[i] - k, 5 * s, k); }
    } else if (D === 'lamp') {
      g.fillStyle = '#334155'; for (let i = 0; i < n; i++) { const x = DKX[i], y = DKY[i]; g.fillRect(x - 2, y - 58, 4, 58); g.fillRect(x - 2, y - 58, 16, 3); }
      for (let pass = 0; pass < 2; pass++) {
        g.fillStyle = pass ? '#f0abfc' : '#67e8f9';
        let any = false;
        for (let i = 0; i < n; i++) { if ((DKH[i] > 0.7) !== !!pass) continue; any = true; g.fillRect(DKX[i] + 10, DKY[i] - 56, 8, 4); }
        if (!any) continue;
        g.globalAlpha = 0.18; g.beginPath(); // ışık konileri: renk başına tek yol
        for (let i = 0; i < n; i++) { if ((DKH[i] > 0.7) !== !!pass) continue; const x = DKX[i], y = DKY[i]; g.moveTo(x + 10, y - 52); g.lineTo(x + 30, y); g.lineTo(x - 2, y); g.closePath(); }
        g.fill(); g.globalAlpha = 1;
      }
    }
  }
  /** Yolu izleyen köprü: ahşap (kalas + korkuluk) veya çelik kafes (perçinli kiriş + çapraz). */
  function bridge(g, x, wood) {
    const N = 7, SP = 22;
    g.lineCap = 'round';
    // ayaklar
    g.strokeStyle = wood ? '#57534e' : '#475569'; g.lineWidth = 3;
    g.beginPath(); for (let k = 0; k <= N; k += 3) { const bx = x + k * SP, by = groundY(bx); g.moveTo(bx, by - 4); g.lineTo(bx, by + 26); } g.stroke();
    // tabliye
    g.strokeStyle = wood ? '#78350f' : '#334155'; g.lineWidth = 5;
    g.beginPath(); for (let k = 0; k <= N; k++) { const bx = x + k * SP, by = groundY(bx) - 4; if (k) g.lineTo(bx, by); else g.moveTo(bx, by); } g.stroke();
    if (wood) {
      g.strokeStyle = '#a16207'; g.lineWidth = 1;
      g.beginPath(); for (let k = 0; k < N * 3; k++) { const bx = x + k * SP / 3, by = groundY(bx) - 4; g.moveTo(bx, by - 2.5); g.lineTo(bx, by + 2.5); } g.stroke();
      g.strokeStyle = '#92400e'; g.lineWidth = 2;
      g.beginPath(); for (let k = 0; k <= N; k++) { const bx = x + k * SP, by = groundY(bx) - 4; g.moveTo(bx, by); g.lineTo(bx, by - 17); } g.stroke();
      g.beginPath(); for (let k = 0; k <= N; k++) { const bx = x + k * SP, by = groundY(bx) - 21; if (k) g.lineTo(bx, by); else g.moveTo(bx, by); } g.stroke();
    } else {
      g.strokeStyle = '#64748b'; g.lineWidth = 2.2;
      g.beginPath(); for (let k = 0; k <= N; k++) { const bx = x + k * SP, by = groundY(bx) - 24; if (k) g.lineTo(bx, by); else g.moveTo(bx, by); } g.stroke();
      g.lineWidth = 1.5;
      g.beginPath(); for (let k = 0; k < N; k++) { const ax = x + k * SP, bx2 = ax + SP; g.moveTo(ax, groundY(ax) - 4); g.lineTo(bx2, groundY(bx2) - 24); g.moveTo(ax, groundY(ax) - 24); g.lineTo(ax, groundY(ax) - 4); } g.stroke();
      g.fillStyle = '#cbd5e1'; for (let k = 0; k <= N; k++) { const bx = x + k * SP; g.fillRect(bx - 1, groundY(bx) - 25, 2, 2); }
    }
  }
  /** Tümsek uyarısı: yolu izleyen sarı-siyah çizgili kasis plakası. */
  function bump(g, x) {
    g.lineWidth = 4; g.lineCap = 'butt';
    for (let k = 0; k < 6; k++) {
      const a = x + k * 8, b2 = a + 8;
      g.strokeStyle = k % 2 ? '#111827' : '#facc15';
      g.beginPath(); g.moveTo(a, groundY(a) - 1.5); g.lineTo(b2, groundY(b2) - 1.5); g.stroke();
    }
  }
  /** Yol üst detayı (dünyaya sabit örnekleme, titremez): çimen tutamları / kum çakılı / kar tümsekleri / köz çatlağı / şerit. */
  function drawSurfaceDetail(g, x0, x1) {
    const SPC = 12, xs = Math.floor(x0 / SPC) * SPC;
    if (STAGE.key === 'valley') {
      g.fillStyle = '#22c55e'; g.beginPath();
      for (let x = xs; x <= x1; x += SPC) {
        const hh = 3 + hash(x * 0.13) * 5, y = groundY(x) + 1, o = hash(x * 0.71) * 4;
        g.moveTo(x + o - 2.4, y); g.lineTo(x + o - 0.5, y - hh); g.lineTo(x + o + 0.6, y);
        g.moveTo(x + o + 0.4, y); g.lineTo(x + o + 2.6, y - hh * 0.7); g.lineTo(x + o + 2.8, y);
      }
      g.fill();
    } else if (STAGE.key === 'snow') {
      g.fillStyle = '#ffffff'; g.beginPath();
      for (let x = xs; x <= x1; x += SPC * 2) { const r = 3 + hash(x * 0.3) * 4, y = groundY(x) + 1; g.moveTo(x - r * 1.4, y); g.ellipse(x, y, r * 1.4, r * 0.8, 0, Math.PI, Math.PI * 2); }
      g.fill();
    } else if (STAGE.key === 'canyon') {
      g.fillStyle = '#92400e'; g.beginPath();
      for (let x = xs; x <= x1; x += SPC * 2) { if (hash(x * 0.21) < 0.5) continue; const y = groundY(x) - 1, r = 1.2 + hash(x) * 1.6; g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
      g.fill();
    } else if (STAGE.key === 'volcano') {
      g.globalAlpha = 0.5 + 0.4 * Math.sin(t * 3.1);
      g.strokeStyle = '#fde047'; g.lineWidth = 1; g.beginPath();
      for (let x = xs; x <= x1; x += SPC * 3) { if (hash(x * 0.17) < 0.55) continue; const y = groundY(x) + 6; g.moveTo(x - 6, y - 2); g.lineTo(x, y + 3); g.lineTo(x + 5, y); }
      g.stroke(); g.globalAlpha = 1;
    } else if (STAGE.key === 'swamp') {
      g.fillStyle = '#65a30d'; g.beginPath();
      for (let x = xs; x <= x1; x += SPC * 2) { const hh = 3 + hash(x * 0.19) * 6, y = terrainY(x) + 1; g.moveTo(x - 1.5, y); g.lineTo(x, y - hh); g.lineTo(x + 1.5, y); }
      g.fill();
    } else if (STAGE.key === 'site') {
      g.fillStyle = '#facc15'; g.beginPath();
      for (let x = Math.floor(x0 / 90) * 90; x <= x1; x += 90) { const a = terrainY(x) + 5, b2 = terrainY(x + 30) + 5; g.moveTo(x, a - 1); g.lineTo(x + 30, b2 - 1); g.lineTo(x + 30, b2 + 1); g.lineTo(x, a + 1); }
      g.fill();
    } else if (STAGE.key === 'cave') {
      g.fillStyle = '#57534e'; g.beginPath();
      for (let x = xs; x <= x1; x += SPC * 2) { if (hash(x * 0.23) < 0.45) continue; const y = terrainY(x) - 1, r = 1.4 + hash(x) * 2; g.rect(x - r, y - r, r * 2, r * 1.4); }
      g.fill();
    } else {
      g.fillStyle = 'rgba(248,250,252,0.85)'; g.beginPath();
      for (let x = Math.floor(x0 / 60) * 60; x <= x1; x += 60) { const a = groundY(x) + 5, b2 = groundY(x + 26) + 5; g.moveTo(x, a - 1); g.lineTo(x + 26, b2 - 1); g.lineTo(x + 26, b2 + 1); g.lineTo(x, a + 1); }
      g.fill();
    }
  }
  /** Bitiş kemeri (damalı), 200/100 m tabelaları, en iyi mesafe bayrağı, başlangıç bariyeri. */
  function drawTrackMarks(g, x0, x1) {
    g.textAlign = 'center';
    // Başlangıç bariyeri
    if (BARRIER_X > x0 - 40 && BARRIER_X < x1) {
      const by = groundY(BARRIER_X);
      for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f8fafc' : '#ef4444'; g.fillRect(BARRIER_X - 6, by - 60 + i * 15, 12, 15); }
    }
    // 50 m bayrakları (bitişe yakın kalabalık olmasın)
    const m0 = Math.ceil(distM(x0) / 50) * 50;
    g.font = '900 12px Outfit, sans-serif';
    // v2.5.1 toplu: direkler tek yol + tek çizgi, bayraklar renk başına, etiketler en son (bayrak başına 3 ayrı çağrı yerine)
    const mA = Math.max(50, m0), mLim = Math.min((x1 - START_X) / PX_PER_M, STAGE.len - 220);
    if (mA < mLim) {
      g.strokeStyle = '#e2e8f0'; g.lineWidth = 2; g.beginPath();
      for (let m = mA; m < mLim; m += 50) { const fx = START_X + m * PX_PER_M, fy = groundY(fx); g.moveTo(fx, fy); g.lineTo(fx, fy - 46); }
      g.stroke();
      for (let red = 0; red < 2; red++) {
        g.fillStyle = red ? '#ef4444' : '#f8fafc';
        for (let m = mA; m < mLim; m += 50) { if ((m % 100 === 0) !== !!red) continue; const fx = START_X + m * PX_PER_M; g.fillRect(fx, groundY(fx) - 46, 22, 13); }
      }
      g.fillStyle = '#0f172a';
      for (let m = mA; m < mLim; m += 50) { const fx = START_X + m * PX_PER_M; drawText(g, flagLabel(m), fx + 11, groundY(fx) - 36); }
    }
    // Son 200 m / 100 m yol tabelaları
    for (let si = 0; si < 2; si++) {
      const left = SIGN_LEFT[si];
      const sx = START_X + (STAGE.len - left) * PX_PER_M;
      if (sx < x0 - 60 || sx > x1 + 60) continue;
      const sy = groundY(sx);
      g.fillStyle = '#475569'; g.fillRect(sx - 2, sy - 62, 4, 62);
      g.fillStyle = left === 100 ? '#f59e0b' : '#facc15'; Gfx.rrect(g, sx - 26, sy - 86, 52, 26, 5); g.fill();
      g.strokeStyle = '#0f172a'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#0f172a'; g.font = '900 13px Outfit, sans-serif'; drawText(g, SIGN_TXT[si], sx, sy - 68);
    }
    // En iyi mesafe bayrağı (bu etap)
    if (stageBest > 30 && stageBest < STAGE.len) {
      const rx = START_X + stageBest * PX_PER_M;
      if (rx > x0 && rx < x1) {
        const ry = groundY(rx);
        g.strokeStyle = '#facc15'; g.lineWidth = 3; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx, ry - 80); g.stroke();
        g.fillStyle = '#facc15'; g.beginPath(); g.moveTo(rx, ry - 80); g.lineTo(rx + 26, ry - 72); g.lineTo(rx, ry - 64); g.closePath(); g.fill();
        if (bestTxtM !== stageBest) { bestTxtM = stageBest; bestTxt = `{i:trophy} EN İYİ ${stageBest} m`; } // yalnız değişince
        g.font = '900 11px Outfit, sans-serif'; drawText(g, bestTxt, rx, ry - 88);
      }
    }
    // Damalı bitiş kemeri (gantry)
    if (FINISH_X > x0 - 140 && FINISH_X < x1 + 140) {
      const gy = groundY(FINISH_X);
      if (!checkerPattern) checkerPattern = g.createPattern(checker, 'repeat');
      g.fillStyle = '#334155'; g.fillRect(FINISH_X - 74, gy - 160, 10, 160); g.fillRect(FINISH_X + 64, gy - 160, 10, 160);
      g.fillStyle = checkerPattern;
      g.fillRect(FINISH_X - 80, gy - 172, 160, 30);  // damalı afiş
      g.fillRect(FINISH_X - 3, gy - 6, 6, 8);
      g.fillRect(FINISH_X - 14, gy - 3, 28, 6);      // yol çizgisi
      g.fillStyle = '#ef4444'; Gfx.rrect(g, FINISH_X - 34, gy - 200, 68, 24, 6); g.fill();
      g.fillStyle = '#ffffff'; g.font = '900 14px Outfit, sans-serif'; drawText(g, FINISH_TXT, FINISH_X, gy - 183);
      g.fillStyle = 'rgba(250,204,21,0.9)'; g.beginPath(); g.arc(FINISH_X - 69, gy - 164, 5, 0, Math.PI * 2); g.arc(FINISH_X + 69, gy - 164, 5, 0, Math.PI * 2); g.fill();
    }
    g.textAlign = 'left';
  }
  /* ---------------- v2.2.0 yeni yüzey / köprü / tünel / hayalet çizimi (renk başına tek yol + tek dolgu) ---------------- */
  const PATCHES = ENDLESS ? TER.ramps : TER.patches;   // sonsuz: özellik halkası (kind 'patch'), sonlu: yama listesi
  const PATCH_COL = { 1: ['rgba(186,230,253,0.85)', 'rgba(255,255,255,0.9)'], 2: ['#3b2f1a', 'rgba(163,230,53,0.35)'], 3: ['rgba(253,230,138,0.75)', 'rgba(180,83,9,0.45)'] };
  function drawPatches(g, x0, x1, fx) {
    for (let code = 1; code <= 3; code++) {
      let any = false;
      for (let i = 0; i < PATCHES.length; i++) {
        const p = PATCHES[i];
        if (p.code !== code || p.x1 < x0 || p.x0 > x1) continue;
        if (!any) { g.beginPath(); any = true; }
        const a = Math.max(x0, p.x0), b = Math.min(x1, p.x1);
        for (let x = a; x <= b; x += 12) { const y = terrainY(x) + (code === 2 ? 5 : 3); if (x === a) g.moveTo(x, y); else g.lineTo(x, y); }
      }
      if (!any) continue;
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = PATCH_COL[code][0]; g.lineWidth = code === 2 ? 12 : 7; g.stroke();
      if (fx) { g.strokeStyle = PATCH_COL[code][1]; g.lineWidth = code === 2 ? 3 : 1.5; g.stroke(); } // parlama (Düşük modda yok)
    }
  }
  function drawBridges(g, x0, x1) {
    for (let i = 0; i < BR.length; i++) {
      const b = BR[i];
      if (b.x1 < x0 || b.x0 > x1) continue;
      // ayaklar + korkuluk
      g.strokeStyle = '#475569'; g.lineWidth = 3; g.beginPath();
      g.moveTo(b.x0, b.deckY); g.lineTo(b.x0 + 30, b.deckY + 90); g.moveTo(b.x1, b.deckY); g.lineTo(b.x1 - 30, b.deckY + 90); g.stroke();
      // sağlam tahtalar (esneme ile) + düşen tahtalar
      g.fillStyle = '#a16207'; g.beginPath();
      for (let j = 0; j < b.n; j++) {
        if (b.state[j] !== 0) continue;
        const px = b.x0 + j * b.pw, cx = px + b.pw / 2;
        g.rect(px + 1, groundY(cx), b.pw - 2, 7);
      }
      g.fill();
      g.fillStyle = 'rgba(161,98,7,0.75)'; g.beginPath();
      for (let j = 0; j < b.n; j++) {
        if (b.state[j] !== 1) continue;
        const px = b.x0 + j * b.pw;
        g.rect(px + 2, b.deckY + b.fall[j], b.pw - 4, 6);
      }
      g.fill();
      g.strokeStyle = '#facc15'; g.lineWidth = 2; g.beginPath(); g.moveTo(b.x0, b.deckY - 18); g.lineTo(b.x1, b.deckY - 18); g.stroke();
    }
  }
  /** Tünel tavanı: ekranın üstünden tavan çizgisine kaya kütlesi + sarkıt dişleri (renk başına tek dolgu). */
  function drawTunnels(g, x0, x1, fx) {
    const topY = rcy - OY / rcz - 30;
    for (let i = 0; i < TER.tunnels.length; i++) {
      const tn = TER.tunnels[i];
      if (tn.x1 < x0 || tn.x0 > x1) continue;
      const a = Math.max(x0, tn.x0), b = Math.min(x1, tn.x1);
      g.fillStyle = STAGE.dirt[0]; g.beginPath(); g.moveTo(a, topY);
      for (let x = a; x <= b; x += 16) g.lineTo(x, Math.max(topY, TER.ceilAt(x)));
      g.lineTo(b, Math.max(topY, TER.ceilAt(b))); g.lineTo(b, topY); g.closePath(); g.fill();
      g.strokeStyle = STAGE.top[0]; g.lineWidth = 3; g.beginPath();
      for (let x = a; x <= b; x += 16) { const y = TER.ceilAt(x); if (x === a) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      if (fx) {
        g.fillStyle = STAGE.dirt[2]; g.beginPath();
        for (let x = Math.ceil(a / 64) * 64; x < b; x += 64) { const y = TER.ceilAt(x), L = 10 + hash(x * 0.11) * 16; g.moveTo(x - 6, y - 1); g.lineTo(x, y + L); g.lineTo(x + 6, y - 1); }
        g.fill();
      }
    }
  }
  /** Hayalet: en iyi sürüş, yarı saydam tek katman siluet (Düşük: tek basit şekil). Çarpışma / parçacık yok. */
  let ghostSpr = null, ghostSprK = 0, ghostCar = null, ghostCarK = 0;
  const GH = { x: 0, y: 0, a: 0, on: false };
  function ghostAt(time) {
    const gd = ghost, f = (time * 1000) / gd.dtMs;
    GH.on = f <= gd.n - 1 + 5;
    const i = Math.max(0, Math.min(gd.n - 2, Math.floor(f))), k = Math.max(0, Math.min(1, f - i));
    GH.x = gd.x[i] + (gd.x[i + 1] - gd.x[i]) * k; GH.y = gd.y[i] + (gd.y[i + 1] - gd.y[i]) * k;
    let da = gd.a[i + 1] - gd.a[i]; if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
    GH.a = gd.a[i] + da * k;
    return GH;
  }
  function drawGhost(g, x0, x1, fx) {
    const p = ghostAt(t);
    if (!p.on || p.x < x0 - 80 || p.x > x1 + 80) return;
    // v2.3.0: hayalet kendi aracının silueti (kayıttaki kompakt kimlik); yoksa / bilinmiyorsa o anki araç
    if (!ghostCar || ghostCarK !== car._sk) { // sprite ölçeği değişince bir kez (karede yeniden üretim yok)
      ghostCarK = car._sk; ghostSpr = null;
      ghostCar = ghost.v && ghost.v !== V.id && getVehicle(ghost.v).id === ghost.v ? buildCar({ ...getVehicle(ghost.v), paint: 'stock' }, car._sk) : car;
    }
    const GV = ghost.v && getVehicle(ghost.v).id === ghost.v ? getVehicle(ghost.v) : V;
    const B = ghostCar.box;
    g.globalAlpha = 0.34;
    if (!fx) { g.fillStyle = '#a5f3fc'; g.save(); g.translate(p.x, p.y); g.rotate(p.a); Gfx.rrect(g, B.x, B.y, B.w, B.h, 8); g.fill(); g.restore(); g.globalAlpha = 1; return; }
    if (!ghostSpr || ghostSprK !== car._sk) {
      ghostSprK = car._sk;
      const c = document.createElement('canvas');
      c.width = ghostCar.front.width; c.height = ghostCar.front.height;
      const cg = c.getContext('2d');
      cg.drawImage(ghostCar.back, 0, 0); cg.drawImage(ghostCar.front, 0, 0);
      cg.globalCompositeOperation = 'source-in'; cg.fillStyle = '#a5f3fc'; cg.fillRect(0, 0, c.width, c.height);
      ghostSpr = c;
    }
    g.save(); g.translate(p.x, p.y); g.rotate(p.a);
    g.drawImage(ghostSpr, B.x, B.y, B.w, B.h);
    g.fillStyle = '#a5f3fc'; g.beginPath(); g.arc(-GV.wb / 2, GV.ch * 0.32 + GV.rest, GV.r, 0, Math.PI * 2); g.moveTo(GV.wb / 2 + GV.r, GV.ch * 0.32 + GV.rest); g.arc(GV.wb / 2, GV.ch * 0.32 + GV.rest, GV.r, 0, Math.PI * 2); g.fill();
    g.restore();
    g.globalAlpha = 1;
  }
  /** Ekran-uzayı hava parçacıkları: durumsuz formül (tahsis yok). */
  function drawWeather(g, w, h) {
    if (STAGE.weather === 'snow') {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      const nS = gfxLevel().fx ? 55 : 20;
      g.beginPath(); // v2.5.1: tüm kar taneleri tek yol + tek dolgu (55 ayrı fillRect yerine)
      for (let i = 0; i < nS; i++) {
        const sp = 30 + (i % 7) * 9, x = ((i * 97.3 + Math.sin(t * 0.8 + i) * 24 - t * 12 - rcx * 0.2) % (w + 20) + w + 20) % (w + 20) - 10;
        const y = ((i * 53.1 + t * sp) % (h + 20)) - 10, s = 1.5 + (i % 3);
        g.rect(x, y, s, s);
      }
      g.fill();
    } else if (STAGE.weather === 'embers') {
      const nE = gfxLevel().fx ? 36 : 14;
      for (let i = 0; i < nE; i++) {
        const sp = 40 + (i % 6) * 12, x = ((i * 71.7 + Math.sin(t * 1.3 + i) * 18 - rcx * 0.3) % w + w) % w;
        const y = h - ((i * 61.3 + t * sp) % (h + 30));
        g.globalAlpha = 0.45 + 0.45 * Math.sin(t * 7 + i);
        g.fillStyle = i % 3 ? '#fb923c' : '#fde047'; g.fillRect(x, y, 2.5, 2.5);
      }
      g.globalAlpha = 1;
    } else if (STAGE.weather === 'stars') {
      for (let i = 0; i < 10; i++) {
        g.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.7 + i * 2.3));
        g.fillStyle = '#ffffff'; g.fillRect(hash(i * 9.1) * w, hash(i * 4.4) * h * 0.4, 2, 2);
      }
      g.globalAlpha = 1;
    }
  }

  function draw(g, w, h) {
    if (APEX_PROF.on) { profG = g; APEX_PROF.frames++; prof(null); }
    const k = Math.max(0, Math.min(1, acc / STEP));
    rcx = lerp(cam.px, cam.x, k); rcy = lerp(cam.py, cam.y, k); rcz = lerp(cam.pz, cam.z, k);
    const bx = lerp(body.px, body.x, k), by = lerp(body.py, body.y, k), ba = lerp(body.pa, body.a, k);

    ensureLayers();
    const lv = gfxLevel(), hiTex = !!lv.rich; // v2.4.0 zengin tek geçişli arazi: Yüksek (+ masaüstü Otomatik 2x)
    // 0) Görünür zemin örnekleri BİR KEZ (eskiden 3 geçişte ayrı ayrı groundY): x0..x1, stepX adım
    const x0 = rcx - OX / rcz - 20, x1 = rcx + (w - OX) / rcz + 20, yb = rcy + (h - OY) / rcz + 40;
    const stepX = Math.max(6, 9 / rcz);
    let gn = 0, gMax = -Infinity;
    for (let x = x0; x <= x1 + stepX && gn < GS_N; x += stepX) { const y = terrainY(x); GS[gn++] = y; if (y > gMax) gMax = y; }
    // Gökyüzü + parallax yalnız zeminin en alçak görünür noktasına kadar boyanır (altı arazi tarafından örtülür: overdraw yok)
    const skyB = Math.min(h, (gMax - rcy) * rcz + OY + 3);
    // tünel ekranı tamamen kaplıyorsa gökyüzü / parallax yalnız tavan çizgisinin altına (üstünü kaya örter)
    let skyT = 0;
    if (TER.tunnels.length) {
      const tn = TER.tunnelAt(x0);
      if (tn && tn === TER.tunnelAt(x1)) {
        let cMin = Infinity;
        for (let x = x0; x <= x1; x += 16) cMin = Math.min(cMin, TER.ceilAt(x));
        skyT = Math.max(0, Math.min(skyB, (cMin - rcy) * rcz + OY - 2));
      }
    }
    // 1) Gökyüzü (etap başına önbellekli degrade) + güneş/ay + yıldızlar
    // v2.5.1 örtülen piksel çizilmez: uzak dağ katmanının tamamen opak alt bandının arkasındaki gökyüzü / yıldız ve yakın
    // katmanın opak bandının arkasındaki uzak dağ satırları kopyalanmaz (parallax kopyası saydam üst bandı da atlar)
    const horizon = OY - (0 - rcy) * rcz * 0.15;
    const farY = Math.min(h * 0.55, horizon - farH * 0.85), midY = Math.min(h * 0.68, horizon - midH * 0.55 + 30);
    const skyMax = Math.min(skyB, farY + farLayer._full), farMax = Math.min(skyB, midY + midLayer._full);
    if (skyLayer && w <= skyLayer._w + 1 && h <= skyLayer._h + 1) blit(g, skyLayer, 0, 0, skyMax, skyT);
    else { // ekran oyun ortasında büyüdüyse (döndürme) önbellekli degrade
      g.fillStyle = Gfx.grad(g, SKY_KEY + h, (cx) => { const q = cx.createLinearGradient(0, 0, 0, h); q.addColorStop(0, STAGE.sky[0]); q.addColorStop(0.55, STAGE.sky[1]); q.addColorStop(1, STAGE.sky[2]); return q; });
      g.fillRect(0, skyT, w, skyMax - skyT);
    }
    if (skyT < h * 0.2) {
      g.fillStyle = STAGE.key === 'volcano' ? 'rgba(254,215,170,0.8)' : 'rgba(255,255,255,0.85)';
      g.beginPath(); g.arc(w * 0.8, h * 0.14 + uiInsets.top * 0.5, STAGE.key === 'moon' ? 24 : 18, 0, Math.PI * 2); g.fill();
    }
    // 2-3) Parallax katmanları (cihaz pikseline hizalı 1:1 kopya, zemin altı kırpılır)
    drawTiled(g, farLayer, rcx * 0.12, farY, farMax, skyT);
    drawTiled(g, midLayer, rcx * 0.38, midY, skyB, skyT);
    prof('sky');

    // 4) Dünya
    g.save();
    g.translate(OX, OY); g.scale(rcz, rcz); g.translate(-rcx, -rcy);
    if (lv.fx || hiTex) drawDecor(g, x0, x1); // Düşük: dekor (ağaç/köprü/lamba) yok
    prof('decor');
    const RD = 62;
    const xe = x0 + (gn - 1) * stepX;
    {
      // v2.1.0 hafif arazi: toprak YALNIZ ince bantta (kaya katmanıyla üst üste boyama yok), tek renk + seyrek doku.
      // v2.4.0 Yüksek de bu tek geçişi kullanır; üstüne yalnız ince çizgi / seyrek damga katmanları (drawRichTerrain).
      const rs = Math.min(gn - 1, 2);
      g.beginPath(); g.moveTo(x0, GS[0]);
      for (let i = 1; i < gn; i++) g.lineTo(x0 + i * stepX, GS[i]);
      for (let i = gn - 1; i >= 0; i -= rs) { const x = x0 + i * stepX; g.lineTo(x, GS[i] + RD + Math.sin(x * 0.03) * 6 + 1); }
      g.closePath();
      g.fillStyle = roadCol.dirt; g.fill();
      g.beginPath(); g.moveTo(x0, yb);
      for (let i = 0; i < gn; i += rs) { const x = x0 + i * stepX; g.lineTo(x, GS[i] + RD + Math.sin(x * 0.03) * 6); }
      g.lineTo(xe, yb); g.closePath();
      g.fillStyle = roadCol.rock; g.fill();
      if (hiTex) drawStrata(g, x0, gn, stepX);
      drawSparseTexture(g, x0, x1, lv.fx);
      if (hiTex) drawRichStones(g, x0, x1);
      g.beginPath();
      for (let i = 0; i < gn; i++) { const x = x0 + i * stepX, y = GS[i] + 5; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.lineJoin = 'round'; g.lineCap = 'butt';
      g.strokeStyle = roadCol.top; g.lineWidth = 13; g.stroke();
      if (hiTex) drawRichEdge(g, x0, x1, gn, stepX);
    }
    g.beginPath();
    for (let i = 0; i < gn; i++) { const x = x0 + i * stepX; if (i === 0) g.moveTo(x, GS[i]); else g.lineTo(x, GS[i]); }
    if (STAGE.key === 'volcano') g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 2.4);
    g.strokeStyle = STAGE.top[1]; g.lineWidth = 2.5; g.stroke();
    g.globalAlpha = 1;
    drawPatches(g, x0, x1, lv.fx);
    if (BR.length) drawBridges(g, x0, x1);
    prof('terrain');
    drawSurfaceDetail(g, x0, x1);
    drawTrackMarks(g, x0, x1);
    if (ghost) drawGhost(g, x0, x1, lv.fx);
    // yakıt bidonları
    for (let i = 0; i < cans.length; i++) {
      const cn = cans[i];
      if (cn.got || cn.x < x0 || cn.x > x1) continue;
      const bob = Math.sin(t * 3 + cn.x) * 3;
      if (cn.sup) { // {i:star} Süper Yakıt: altın bidon
        g.fillStyle = '#facc15'; Gfx.rrect(g, cn.x - 12, cn.y - 15 + bob, 24, 30, 5); g.fill();
        g.strokeStyle = '#a16207'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#fff7cc'; g.fillRect(cn.x - 9, cn.y - 12 + bob, 3, 24);
        g.fillStyle = '#a16207'; g.fillRect(cn.x + 3, cn.y - 20 + bob, 6, 6);
        g.font = '900 13px Outfit, sans-serif'; g.fillStyle = '#7c2d12'; drawText(g, '{i:star}', cn.x - 5, cn.y + 5 + bob);
        continue;
      }
      g.fillStyle = '#dc2626'; Gfx.rrect(g, cn.x - 11, cn.y - 14 + bob, 22, 28, 4); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(cn.x - 9, cn.y - 12 + bob, 3, 24);
      g.fillStyle = '#fef2f2'; g.fillRect(cn.x - 7, cn.y - 4 + bob, 14, 3);
      g.fillStyle = '#7f1d1d'; g.fillRect(cn.x + 3, cn.y - 19 + bob, 6, 6);
      g.font = '900 9px Outfit, sans-serif'; g.fillStyle = '#fff'; drawText(g, 'FUEL', cn.x - 10, cn.y + 9 + bob);
    }
    // altınlar
    for (let i = 0; i < coinsArr.length; i++) {
      const co = coinsArr[i];
      if (co.got || co.x < x0 || co.x > x1) continue;
      const sq = Math.abs(Math.cos(t * 4 + co.x * 0.05));
      const r = co.v > 1 ? 12 : 9;
      g.fillStyle = co.v > 1 ? '#f59e0b' : '#facc15';
      g.beginPath(); g.ellipse(co.x, co.y, r * Math.max(0.25, sq), r, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#a16207'; g.lineWidth = 1.5; g.stroke();
    }
    prof('marks');
    // parçacıklar (ortam + sıçrama + duman/alev/kıvılcım/konfeti)
    for (let i = 0; i < PCAP; i++) {
      const p = parts[i];
      if (!p.on) continue;
      if (p.x < x0 - 40 || p.x > x1 + 40) continue;
      g.globalAlpha = p.kind === 5
        ? (STAGE.key === 'moon' || STAGE.key === 'swamp' ? Math.abs(Math.sin((p.max - p.life) * 4.5)) : Math.min(1, p.life * 1.5, (p.max - p.life) * 3)) * 0.85
        : p.kind === 6 ? Math.min(1, p.life / p.max) * 0.7 : Math.min(1, p.life / p.max * 1.5);
      g.fillStyle = p.col;
      if (p.kind === 0 || p.kind === 3) g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      else if (p.kind === 4) { const cw = p.size * Math.abs(Math.cos(p.rot)); g.fillRect(p.x - cw / 2, p.y - p.size * 0.35, Math.max(1, cw), p.size * 0.7); }
      else if (p.kind === 5) {
        if (STAGE.key === 'canyon') g.fillRect(p.x - p.size * 2, p.y, p.size * 4, 1.2);
        else if (STAGE.key === 'moon') { g.fillRect(p.x - p.size, p.y - 0.5, p.size * 2, 1); g.fillRect(p.x - 0.5, p.y - p.size, 1, p.size * 2); }
        else g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      else { g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;
    prof('particles');
    // araç: tekerlek konumları (enterpolasyon, tahsis yok)
    const cc = Math.cos(ba), ss = Math.sin(ba);
    for (let i = 0; i < 2; i++) {
      const wh = wheels[i], p = WP[i];
      p.x = lerp(wh.px, wh.x, k); p.y = lerp(wh.py, wh.y, k); p.r = lerp(wh.prot, wh.rot, k);
      p.ax = bx + wh.lx * cc - wh.ly * ss; p.ay = by + wh.lx * ss + wh.ly * cc;
    }
    // zemine oturan dinamik gölge (gövde + tekerlekler)
    groundShadow(g, bx, by, V.cw * 0.62, 0.32);
    for (let i = 0; i < 2; i++) groundShadow(g, WP[i].x, WP[i].y + V.r, V.r * 1.05, 0.4);
    // arka gövde katmanı -> tekerlekler -> sürücü -> ön kaporta -> dinamik ışıklar
    const B = car.box;
    g.save(); g.translate(bx, by); g.rotate(ba);
    g.drawImage(car.back, B.x, B.y, B.w, B.h);
    g.restore();
    const braking = brakeIn && !crashing;
    if (V.tracks) drawTracks(g, WP[0], WP[1], braking, ba);                       // Tank: iki dişli + palet bandı
    else if (V.sled) { drawWheel(g, WP[0].x, WP[0].y, WP[0].r, ba, braking); drawSledTrack(g, WP[0], ba); drawSki(g, WP[1], ba); }
    else {
      for (let i = 0; i < 2; i++) drawWheel(g, WP[i].x, WP[i].y, WP[i].r, ba, braking);
      if (V.axles === 3) { // 6x6: ikinci arka aks (görsel; arka tekerlek ile ön tekerlek çizgisi üzerinde, aynı dönüş)
        const dx = WP[1].x - WP[0].x, dy = WP[1].y - WP[0].y, d = Math.hypot(dx, dy) || 1, q = (V.r * 2 + 8) / d;
        drawWheel(g, WP[0].x + dx * q, WP[0].y + dy * q, WP[0].r, ba, braking);
      }
    }
    // eğik coilover amortisörler: gövde üst bağlantısı (içe doğru) -> göbek; boy fizikteki sıkışmayla değişir
    for (let i = V.tracks ? 2 : 0; i < 2; i++) {
      const lx = wheels[i].lx * 0.52, ly = -V.ch / 2 + 3;
      shock(g, bx + lx * cc - ly * ss, by + lx * ss + ly * cc, WP[i].x, WP[i].y, Math.max(0, wheels[i].comp / Math.max(1, V.up)));
    }
    g.save(); g.translate(bx, by); g.rotate(ba);
    // kafa: yaylı boyun ofseti (dünya) gövde yereline çevrilir + eğim
    const nlx = neck.ox * cc + neck.oy * ss, nly = -neck.ox * ss + neck.oy * cc;
    const hlx = V.head.x + lean * 26 + nlx, hly = V.head.y + Math.abs(lean) * 4 + nly;
    const tilt = lean * 0.9 + neck.ox * 0.045 + (airT > 0.2 ? Math.sin(t * 30) * 0.04 : 0);
    drawDriver(g, hlx, hly, tilt, crashing && Math.floor(t * 20) % 2 === 1);
    g.drawImage(car.front, B.x, B.y, B.w, B.h);
    drawCarFx(g);
    g.restore();
    if (TER.tunnels.length) drawTunnels(g, x0, x1, lv.fx);
    g.restore();
    prof('car');

    drawWeather(g, w, h);
    prof('weather');
    drawHud(g, w, h);
    prof('hud_pedals');
  }

  function drawHud(g, w, h) {
    const ins = uiInsets, top = ins.top;
    Run.hudTop = top + 66; // ortak güç çipleri yakıt paneli + bidon okunun altına
    const f = fuel / V.fuel, low = f < LOW_FUEL, blink = Math.floor(t * 4) % 2;
    const fw = Math.min(112, w * 0.3);
    const fx = 8 + ins.left;
    g.fillStyle = low && !blink ? 'rgba(127,29,29,0.85)' : 'rgba(8,12,28,0.72)'; Gfx.rrect(g, fx, 8 + top, fw, 34, 10); g.fill();
    g.font = '900 11px Outfit, sans-serif'; g.fillStyle = '#e2e8f0'; g.textBaseline = 'middle';
    drawText(g, '{i:fuel-pump}', fx + 6, 25 + top);
    const bw = fw - 32;
    g.fillStyle = '#1e293b'; Gfx.rrect(g, fx + 24, 19 + top, bw, 12, 6); g.fill();
    if (!(low && blink)) {
      g.fillStyle = low ? '#ef4444' : f < 0.5 ? '#f59e0b' : '#22c55e';
      Gfx.rrect(g, fx + 24, 19 + top, Math.max(4, bw * f), 12, 6); g.fill();
    }
    // Düşük yakıt: sonraki bidona yön oku + kalan mesafe
    if (low && !finished) {
      const nd = HV.nd;
      if (nd >= 0) {
        g.globalAlpha = blink ? 1 : 0.6;
        g.fillStyle = 'rgba(8,12,28,0.85)'; Gfx.rrect(g, fx, 46 + top, 80, 22, 8); g.fill();
        g.fillStyle = '#4ade80'; g.beginPath(); g.moveTo(fx + 8, 51 + top); g.lineTo(fx + 18, 57 + top); g.lineTo(fx + 8, 63 + top); g.closePath(); g.fill();
        g.fillStyle = '#f8fafc'; g.font = '900 11px Outfit, sans-serif'; drawText(g, HV.ndTxt, fx + 24, 57 + top);
        g.globalAlpha = 1;
      }
    }
    // v2.3.0 Takla Kafesi göstergesi (yakıt panelinin altında, düşük yakıt okunun sağında): şarj noktaları
    if (CAGE_MAX > 0) {
      const cx0 = fx + 84, cy0 = 46 + top, cwid = 14 + CAGE_MAX * 9;
      g.fillStyle = cageFlash > 0 ? 'rgba(226,232,240,0.9)' : 'rgba(8,12,28,0.72)'; Gfx.rrect(g, cx0, cy0, cwid, 18, 7); g.fill();
      g.font = '900 10px Outfit, sans-serif'; g.textAlign = 'left'; g.fillStyle = cage > 0 ? '#e2e8f0' : '#64748b'; drawText(g, '{i:shield}', cx0 + 3, cy0 + 9.5);
      for (let i = 0; i < CAGE_MAX; i++) { g.fillStyle = i < cage ? '#a5f3fc' : '#334155'; g.beginPath(); g.arc(cx0 + 18 + i * 9, cy0 + 9, 3, 0, Math.PI * 2); g.fill(); }
    }
    // ikiz gösterge kümesi: hız (km/h) + devir (RPM) — kadranlar önbellekli, ibreler yaylı
    const GR = w < 400 ? 21 : 25, sc = Math.min(3, Math.max(1, canvasCss.dpr || 1)); // v2.1.0: tuval DPR'ı (aşırı küçültme yok)
    if (!gaugeRpm || gaugeRpm._k !== sc || gaugeRpm._R !== GR) { gaugeRpm = buildGaugeFace('rpm', GR, sc); gaugeKmh = buildGaugeFace('kmh', GR, sc); gaugeRpm._R = GR; }
    const S = GR * 2 + 8;
    const rx = w - 8 - ins.right - S / 2, kx = rx - S - 2, gy = 10 + top + S / 2;
    g.drawImage(gaugeKmh, kx - S / 2, gy - S / 2, S, S);
    g.drawImage(gaugeRpm, rx - S / 2, gy - S / 2, S, S);
    needle(g, kx, gy, GR - 5, Math.min(1, kmhNeedle / 120), '#fbbf24');
    needle(g, rx, gy, GR - 5, Math.min(1, rpmNeedle), '#f8fafc');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(2,6,23,0.85)'; Gfx.rrect(g, kx - 15, gy + 9, 30, 13, 4); g.fill();
    g.font = '900 10px Outfit, sans-serif'; g.fillStyle = '#fde68a'; drawText(g, HV.kmhTxt, kx, gy + 15.5);
    g.font = '800 6px Outfit, sans-serif'; g.fillStyle = '#94a3b8'; drawText(g, 'km/h', kx, gy + 27);
    drawText(g, 'RPM', rx, gy + 27);
    g.fillStyle = 'rgba(2,6,23,0.85)'; Gfx.rrect(g, rx - 13, gy + 9, 26, 13, 4); g.fill();
    g.font = '900 9px Outfit, sans-serif'; g.fillStyle = HV.rpmHot ? '#fca5a5' : '#e2e8f0'; drawText(g, HV.rpmTxt, rx, gy + 15.5);
    // turbo göstergesi (Süper Başlangıç / kalkış boostu)
    const tOn = turbo || boostT > 0;
    g.fillStyle = tOn ? 'rgba(249,115,22,0.92)' : 'rgba(8,12,28,0.6)'; Gfx.rrect(g, (kx + rx) / 2 - 17, gy + S / 2 + 2, 34, 11, 5); g.fill();
    g.font = '900 7px Outfit, sans-serif'; g.fillStyle = tOn ? '#fff7ed' : '#475569'; drawText(g, turbo ? 'TURBO' : boostT > 0 ? 'BOOST' : 'TURBO', (kx + rx) / 2, gy + S / 2 + 7.8);
    prof('hud_gauges');
    // mesafe sayacı + ince etap ilerleme çubuğu (araç noktası + bitiş bayrağı + en iyi işareti)
    const m = HV.m;
    g.font = '900 16px Outfit, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(7,10,22,0.85)';
    const txt = HV.distTxt;
    g.fillStyle = '#f8fafc'; drawText(g, txt, w / 2, 18 + top, true);
    const room = Math.min(w / 2 - (fx + fw + 8), (kx - S / 2 - 6) - w / 2);
    const pw = Math.max(60, Math.min(170, room * 2 - 12)), px = w / 2 - pw / 2, py2 = 33 + top, prog = HV.prog;
    g.fillStyle = 'rgba(8,12,28,0.72)'; Gfx.rrect(g, px - 2, py2 - 2, pw + 4, 7, 3.5); g.fill();
    g.fillStyle = 'rgba(250,204,21,0.85)'; Gfx.rrect(g, px, py2, Math.max(3, pw * (ENDLESS ? HV.prog : Math.min(1, m / STAGE.len))), 3, 1.5); g.fill();
    if (!ENDLESS && stageBest > 0 && stageBest < STAGE.len) { g.fillStyle = '#f8fafc'; g.fillRect(px + pw * stageBest / STAGE.len - 0.75, py2 - 3, 1.5, 9); }
    // bitiş bayrağı (damalı)
    const fx2 = px + pw + 4;
    g.fillStyle = '#e2e8f0'; g.fillRect(fx2, py2 - 8, 1.4, 13);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0f172a' : '#f8fafc'; g.fillRect(fx2 + 1.4 + i * 3, py2 - 8 + j * 3, 3, 3); }
    // araç noktası
    const dx2 = px + pw * Math.max(0, prog);
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(dx2, py2 + 1.5, 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = V.col.body; g.beginPath(); g.arc(dx2, py2 + 1.5, 3.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(dx2 - 1, py2 + 0.5, 1.1, 0, Math.PI * 2); g.fill();
    g.font = '800 10px Outfit, sans-serif'; g.fillStyle = '#fde68a'; drawText(g, STAGE_LBL, w / 2, 48 + top);
    // akrobasi rozetleri (yalnız transform/opaklık animasyonu)
    let slot = 0;
    for (let i = 0; i < BADGE_N; i++) {
      const bd = badges[(badgeIdx + i) % BADGE_N];
      if (!bd.on) continue;
      const p = bd.t / BADGE_S, pop = p < 0.12 ? 0.6 + (p / 0.12) * 0.55 : p < 0.2 ? 1.15 - ((p - 0.12) / 0.08) * 0.15 : 1;
      const by2 = h * 0.24 + top * 0.5 + slot * 30 - Math.max(0, p - 0.7) * 30;
      g.globalAlpha = p > 0.75 ? Math.max(0, 1 - (p - 0.75) / 0.25) : 1;
      g.save(); g.translate(w / 2, by2); g.scale(pop, pop);
      g.font = '900 13px Outfit, sans-serif';
      const tw = measureIconText(g, bd.txt) + 52;
      g.fillStyle = 'rgba(8,12,28,0.82)'; Gfx.rrect(g, -tw / 2, -12, tw, 24, 12); g.fill();
      g.strokeStyle = bd.col; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = bd.col; drawText(g, bd.txt, -16, 0.5);
      g.font = '900 10px Outfit, sans-serif'; g.fillStyle = '#fde68a'; drawText(g, bd.sub, tw / 2 - 22, 0.5);
      g.restore();
      g.globalAlpha = 1;
      slot++;
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    prof('hud_text');
    // pedallar (güvenli alan payıyla) — metal yarış pedalları
    const pdw = Math.min(96, w * 0.24), ph = pdw * 1.32, py = h - ph - 14 - ins.bottom;
    pedal(g, 14 + ins.left, py, pdw, ph, 0, '#ef4444', brakeIn);
    pedal(g, w - pdw - 14 - ins.right, py, pdw, ph, 1, '#22c55e', gasIn && fuel > 0);
    // v2.3.0 NITRO: gaz pedalının üstünde, aynı sütun (güvenli alan payı dahil); depo çubuğu içinde
    if (NITRO_MAX > 0) {
      const bh = 34, bx = w - pdw - 14 - ins.right, by = py - bh - 12, nf = nitro / NITRO_MAX;
      NITRO_BTN.x = bx; NITRO_BTN.y = by; NITRO_BTN.w = pdw; NITRO_BTN.h = bh; NITRO_BTN.on = true;
      g.fillStyle = nitroOn ? 'rgba(2,132,199,0.92)' : 'rgba(8,12,28,0.8)'; Gfx.rrect(g, bx, by, pdw, bh, 11); g.fill();
      g.strokeStyle = nf > 0 ? '#38bdf8' : '#475569'; g.lineWidth = 1.6; g.stroke();
      g.fillStyle = '#0f172a'; Gfx.rrect(g, bx + 6, by + bh - 8, pdw - 12, 4, 2); g.fill();
      if (nf > 0) { g.fillStyle = nf > 0.25 ? '#38bdf8' : '#f97316'; Gfx.rrect(g, bx + 6, by + bh - 8, Math.max(3, (pdw - 12) * nf), 4, 2); g.fill(); }
      g.font = '900 12px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = nf > 0 ? '#f0f9ff' : '#64748b'; drawText(g, '{i:gi-turbo} NITRO', bx + pdw / 2, by + 13);
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    } else NITRO_BTN.on = false;
  }
  function needle(g, cx, cy, len, f, col) {
    const a = GA0 + (GA1 - GA0) * Math.max(0, Math.min(1.04, f));
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + 0.8, cy + 0.8); g.lineTo(cx + Math.cos(a) * len + 0.8, cy + Math.sin(a) * len + 0.8); g.stroke();
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - Math.cos(a) * 4, cy - Math.sin(a) * 4); g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len); g.stroke();
    g.fillStyle = '#0f172a'; g.beginPath(); g.arc(cx, cy, 3.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(cx, cy, 1.6, 0, Math.PI * 2); g.fill();
  }
  /** Metal yarış pedalı: önbellekli fırçalanmış metal sprite; basılınca menteşe etrafında çöker/eğilir + renkli ışık halkası. */
  function pedal(g, x, y, w, h, idx, col, on) {
    const sc = Math.min(3, Math.max(1, canvasCss.dpr || 1)); // v2.1.0: tuval DPR'ı
    if (pedalSpr === null || pedalKey === '' || pedalW !== w || pedalH !== h || pedalSc !== sc) {
      pedalKey = `${Math.round(w)}x${Math.round(h)}@${sc}`; pedalW = w; pedalH = h; pedalSc = sc;
      pedalSpr = [buildPedal('brake', w, h, sc), buildPedal('gas', w, h, sc)];
    }
    // v2.5.1 durgun durum (bırakılmış / tam basılı) tek önbellekli kopya: plaka + menteşe + ölçekli sprite + ışık halkası her
    // karede ayrı ayrı karıştırılmaz. Yalnız basma / bırakma geçişinde (~0.1 sn) canlı çizim.
    const pk = pedK[idx];
    const st = on ? (pk > 0.985 ? 1 : -1) : (pk < 0.015 ? 0 : -1);
    if (st >= 0) {
      const fxOn = gfxLevel().fx ? 1 : 0;
      if (pedalCompK !== sc || pedalCompW !== w || pedalCompH !== h || pedalCompFx !== fxOn) {
        pedalCompK = sc; pedalCompW = w; pedalCompH = h; pedalCompFx = fxOn;
        for (let i = 0; i < 4; i++) pedalComp[i] = buildPedalComp(i >> 1, i & 1, w, h, sc);
      }
      const c = pedalComp[idx * 2 + st];
      g.drawImage(c, pxa(x - PED_PAD), pxa(y - PED_PAD), c.width / sc, c.height / sc);
      return;
    }
    pedalLive(g, x, y, w, h, idx, col, on, pk);
  }
  const PED_PAD = 9, PED_COL = ['#ef4444', '#22c55e'];
  const pedalComp = [null, null, null, null];
  let pedalCompK = 0, pedalCompW = 0, pedalCompH = 0, pedalCompFx = -1;
  function buildPedalComp(idx, st, w, h, sc) {
    const c = document.createElement('canvas');
    c.width = Math.ceil((w + PED_PAD * 2) * sc); c.height = Math.ceil((h + PED_PAD * 2 + 6) * sc);
    const q = c.getContext('2d');
    q.scale(sc, sc);
    pedalLive(q, PED_PAD, PED_PAD, w, h, idx, PED_COL[idx], st === 1, st);
    return c;
  }
  function pedalLive(g, x, y, w, h, idx, col, on, pk) {
    // taban plakası + menteşe
    g.fillStyle = 'rgba(2,6,23,0.6)'; Gfx.rrect(g, x - 3, y + 6, w + 6, h, 16); g.fill();
    g.fillStyle = '#334155'; Gfx.rrect(g, x + w * 0.2, y + h - 3, w * 0.6, 8, 3); g.fill();
    g.save();
    g.translate(x + w / 2, y + h);
    g.scale(1 - 0.05 * pk, 1 - 0.13 * pk);         // menteşeye doğru çökme (perspektif eğilme)
    g.translate(-w / 2, -h + 3 * pk);
    g.globalAlpha = on ? 1 : 0.82;
    g.drawImage(pedalSpr[idx], 0, 0, w, h);
    g.globalAlpha = 1;
    if (pk > 0.02) { g.globalAlpha = 0.18 * pk; g.fillStyle = '#000'; Gfx.rrect(g, 0, 0, w, h * 0.35, 14); g.fill(); g.globalAlpha = 1; }
    // aktif ışık halkası (FREN kırmızı / GAZ yeşil)
    g.globalAlpha = on ? 0.95 : 0.35;
    g.strokeStyle = col; g.lineWidth = on ? 3 : 1.5; Gfx.rrect(g, -1.5, -1.5, w + 3, h + 3, 17); g.stroke();
    if (on && gfxLevel().fx) { g.globalAlpha = 0.28; g.lineWidth = 7; Gfx.rrect(g, -5, -5, w + 10, h + 10, 20); g.stroke(); }
    g.globalAlpha = 1;
    g.restore();
  }

  /* ---------------- HUD değerleri: en fazla HUD_HZ (12 Hz), yalnız değer değişince yeni dizgi ---------------- */
  const HUD_HZ = 12;
  let STAGE_LBL = ENDLESS ? `{i:gi-infinity} ${STAGE.icon} ${STAGE.biomeName}` : `${DAILY ? '{i:calendar} ' : ''}${STAGE.icon} Etap ${STAGE.id}${STAGE.final ? ' • {i:trophy} Final' : ''}`;
  if (getLang() === 'en') STAGE_LBL = translateTokens(STAGE_LBL); // v2.8.1: kurulumda bir kez
  const FINISH_TXT = getLang() === 'en' ? 'FINISH' : 'FİNİŞ';
  let lblBiome = -1;
  const HV = { kmh: -1, kmhTxt: '0', rpm10: -1, rpmTxt: '0.8', rpmHot: false, m: -1, distTxt: '', prog: 0, nd: -1, ndR: -2, ndTxt: '', refresh: 0, strings: 0 };
  let hudAcc = 1;
  function refreshHud() {
    HV.refresh++;
    const kmh = Math.round(Math.abs(fwdNow) * PX_KMH);
    if (kmh !== HV.kmh) { HV.kmh = kmh; HV.kmhTxt = String(kmh); HV.strings++; }
    const r10 = Math.round((0.8 + rpm * 6.4) * 10);
    if (r10 !== HV.rpm10) { HV.rpm10 = r10; HV.rpmTxt = (r10 / 10).toFixed(1); HV.strings++; }
    HV.rpmHot = rpm > 0.8;
    const m = Math.floor(distM(maxX));
    if (m !== HV.m) { HV.m = m; HV.distTxt = ENDLESS ? `${m} m${stageBest > 0 ? ` • {i:trophy} ${stageBest}` : ''}` : `${m} / ${STAGE.len} m`; HV.strings++; }
    HV.prog = ENDLESS ? (distM(body.x) % ENDLESS_BIOME_M) / ENDLESS_BIOME_M : Math.min(1, distM(body.x) / STAGE.len);
    if (ENDLESS && lblBiome !== biomeNow) { lblBiome = biomeNow; STAGE_LBL = `{i:gi-infinity} ${STAGE.icon} ${STAGE.biomeName}`; if (getLang() === 'en') STAGE_LBL = translateTokens(STAGE_LBL); HV.strings++; }
    const nd = fuel / V.fuel < LOW_FUEL ? nextCanDist() : -1;
    HV.nd = nd;
    const ndR = nd >= 0 ? Math.round(nd) : -1;
    if (ndR !== HV.ndR) { HV.ndR = ndR; HV.ndTxt = `{i:fuel-pump} ${ndR}m`; HV.strings++; }
    // DOM HUD (yüzen üst şerit): yalnız tamsayı değer değişince, en fazla 12 Hz
    if (m !== lastHudM || coins !== lastHudC) {
      lastHudM = m; lastHudC = coins;
      setHudText('hudStat1', ENDLESS ? `{i:straight-ruler} ${m} m` : `{i:straight-ruler} ${m}/${STAGE.len} m`);
      setHudText('hudStat2', `{i:coin} ${coins}`);
      Run.setScore(score());
    }
  }

  /* ---------------- Oyun nesnesi ---------------- */
  let lastHudM = -1, lastHudC = -1;
  const ENG_IN = { turbo: false, skid: 0, speed: 0 }; // motor sesi girdisi (karede yeni nesne yok)
  // v2.5.1 ön-ısınma: Apex tuvalinde çizilen ikonlar, kullanılan yazı boylarında (x1.18) hedef cihaz pikseline damgalanır
  const APEX_ICONS = ['coin', 'star', 'shield', 'fuel-pump', 'trophy', 'chequered-flag', 'gi-turbo', 'gi-engine', 'gi-cage', 'gi-infinity', 'calendar',
    'counterclockwise-arrows-button', 'sports-medal', 'military-helmet', 'upside-down-face'];
  const APEX_ICON_SZ = [9, 10, 11, 12, 13, 16].map((px) => px * 1.18);
  // Juice yazıları (+altın, kilometre, kafes, takla) 14-18 px x 1.35 -> 1 büyüme animasyonu: 14..24 px
  const JUICE_ICONS = ['coin', 'sports-medal', 'chequered-flag', 'shield', 'counterclockwise-arrows-button', 'fuel-pump', 'trophy', 'calendar'];
  const JUICE_ICON_SZ = [14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24].map((px) => px * 1.18);
  const game = {
    ownParticles: true,
    /** v2.5.1: motor ilk kareden önce çağırır (ardından bir kare çizer: sprite / katman / gösterge önbellekleri). */
    prewarm() {
      ensureLayers();
      return prewarmIconStamps(APEX_ICONS.concat(iconIdsIn(STAGE_LBL)), APEX_ICON_SZ) + prewarmIconStamps(JUICE_ICONS, JUICE_ICON_SZ);
    },
    perfAdaptive: true, // v2.1.0: Otomatik kalitede piksel bütçesi + kademeli DPR (engine)
    continueTitle: '', continueIcon: '',
    update(dt) {
      if (ended) return;
      if (crashing) {
        // Kaza yavaş çekimi: fizik %30 hızla akar, CRASH_SLOW_S (gerçek süre) sonra bitiş
        crashT += dt;
        acc += dt * 0.3;
      } else acc += dt;
      let n = 0;
      while (acc >= STEP && n < 8) {
        savePrev();
        step(STEP);
        acc -= STEP; n++;
        if (ended) return;
      }
      if (acc > STEP) acc = STEP;
      if (crashing && crashT >= CRASH_SLOW_S && !ended) { endCrash(); return; }
      // motor sesi: devir + gaz yükü (kazada / bitişte durur)
      if (!crashing && !finished && !ended) {
        ENG_IN.turbo = turbo || boostT > 0 || nitroOn;
        ENG_IN.speed = Math.abs(fwdNow);
        ENG_IN.skid = brakeIn && (wheels[0].contact || wheels[1].contact) ? Math.abs(wheels[0].slip) + Math.abs(wheels[1].slip) : 0;
        eng.update(rpm, loadS, ENG_IN, dt);
      }
      else eng.stop();
      if (cageFlash > 0) cageFlash = Math.max(0, cageFlash - dt);
      // pedal çökmesi, yaylı ibreler, rozet zamanlayıcıları (gerçek süre)
      const pk = Math.min(1, dt * 18);
      pedK[0] += ((brakeIn ? 1 : 0) - pedK[0]) * pk;
      pedK[1] += ((gasIn && fuel > 0 ? 1 : 0) - pedK[1]) * pk;
      const kmhT = Math.abs(fwdNow) * PX_KMH;
      kmhVel += ((kmhT - kmhNeedle) * 90 - kmhVel * 11) * dt;
      kmhNeedle = Math.max(0, kmhNeedle + kmhVel * dt);
      rpmNeedle += (rpm - rpmNeedle) * Math.min(1, dt * 14);
      for (let i = 0; i < BADGE_N; i++) { const bd = badges[i]; if (bd.on) { bd.t += dt; if (bd.t >= BADGE_S) bd.on = false; } }
      hudAcc += dt;
      if (hudAcc >= 1 / HUD_HZ) { hudAcc = 0; refreshHud(); }
      AudioManager.setIntensity(Math.min(1, rpm));
    },
    draw,
    onKeyDown() {},
    /** Duraklatma / reklam / arka plan: motor sesi anında kapanır (osilatör açık kalmaz); devamda kendiliğinden döner. */
    onBlur() { eng.stop(); if (ghostRec) ghostRec.pauseClock(); },
    // Reklamla devam: kasa doğrulur, depo tam, kısa dokunulmazlık
    revive() {
      ended = false; crashedFlag = false; noFuelT = 0; fuelOutT = 0; crashing = null; crashT = 0; invertT = 0;
      fuel = V.fuel; lowFuelWarned = false;
      placeCar(Math.min(body.x + 30, FINISH_X - 200), 0);
      headImmune = 3;
      acc = 0;
    },
    superStart() {
      if (ended || distM(maxX) >= SUPER_M) return false;
      turbo = true; fuel = V.fuel;
      driveFx('turbo');
      return true;
    },
    destroy() {
      eng.stop();
      if (testDrive && !tdCleared) {
        tdCleared = true;
        clearTestDrive();
        if (state.lastMode === 'apex' && state.lastOpts) state.lastOpts = {};
        showToast(`{i:chequered-flag} Test sürüşü bitti — ${getVehicle(apexState().vehicle).name} aracına dönüldü`);
      }
      if (opts.dailyTrial && state.lastMode === 'apex') state.lastOpts = { daily: true, stage: STAGE.id }; // deneme aracı tekrar oynatmada kullanılamaz
      if (ghostRec && !ghostSaved) { ghostRec.reset(); ghostRec.stop(); } // çıkış / yeniden başlama: yarım kayıt temiz atılır
      if (recorded) return;
      recorded = true;
      if (ENDLESS) { const a = apexState(); a.runs++; a.totalDist += Math.floor(distM(maxX)); a.flips += flipsTotal; return; }
      const a = apexState(), m = Math.floor(distM(maxX)), k = String(STAGE.id);
      a.runs++; a.totalDist += m; a.flips += flipsTotal;
      a.bestDist = Math.max(a.bestDist || 0, m);
      a.bestByVehicle[V.id] = Math.max(Number(a.bestByVehicle[V.id]) || 0, m);
      a.stageBest[k] = Math.min(STAGE.len, Math.max(Number(a.stageBest[k]) || 0, m));
    },
    // ---- test kancaları ----
    __state() {
      return { x: body.x, y: body.y, vx: body.vx, vy: body.vy, a: body.a, w: body.w, dist: distM(maxX), fuel, fuelMax: V.fuel, coins, flips: flipsTotal,
        airT, rpm, ended, endReason, contact: wheels.map((wh) => wh.contact), comp: wheels.map((wh) => +wh.comp.toFixed(2)), spin: wheels.map((wh) => wh.s),
        stats: { ...stats }, vehicle: V.id, testDrive, turbo, torque: V.torque, mu: MU, zoom: cam.z, steps: stats.steps, score: score(), crashed: crashedFlag,
        headY: headPos().y, groundAtHead: groundY(headPos().x), stage: STAGE.id, len: STAGE.len, finishX: FINISH_X, startX: START_X, barrierX: BARRIER_X,
        crashing, invertT, finished, r: V.r, rest: V.rest, grav: G, gap: GAP, nextCanM, lastCanM, nextCan: nextCanDist(), barrierHits,
        cans: cans.map((c) => +c.m?.toFixed?.(1) || 0) };
    },
    __input(gas, brake) { forced = gas == null ? null : { gas: !!gas, brake: !!brake }; },
    __setBody(o) { Object.assign(body, o); for (const wh of wheels) { const an = anchorOf(wh); wh.x = an.ax + an.dx * V.rest; wh.y = an.ay + an.dy * V.rest; wh.vx = body.vx; wh.vy = body.vy; } savePrev(); },
    __fuel(v) { fuel = v; },
    __flipTest() { placeCar(body.x, 0); body.y -= 420; for (const wh of wheels) wh.y -= 420; body.vy = -380; body.w = -6.8; savePrev(); },
    __crashTest(noShield = true) { noAbsorb = !!noShield; headImmune = 0; placeCar(body.x, Math.PI); },
    /** Araç ters (açı a) ama kask zemine değmeyecek yükseklikte, tavanı yerde: sıkışma testi. */
    __invertTest(a = Math.PI * 0.8, noShield = true) {
      noAbsorb = !!noShield; headImmune = 0; testNoHead = true; // yalnızca sıkışma kuralını sınamak için kask testi kapalı
      placeCar(body.x, a);
    },
    __placeAt(m, a = 0) { placeCar(START_X + m * PX_PER_M, a); maxX = Math.max(maxX, Math.min(body.x, FINISH_X)); cam.x = body.x; cam.y = body.y; savePrev(); },
    __groundY: groundY,
    /** v1.8.0 görsel/ses/gösterge durumu (test). */
    __fx() {
      let amb = 0, spl = 0;
      for (let i = 0; i < PMAX; i++) { if (parts[i].on && parts[i].kind === 5) amb++; if (parts[i].on && parts[i].kind === 6) spl++; }
      return { lean: +lean.toFixed(3), pedK: pedK.map((v) => +v.toFixed(3)), kmh: Math.round(Math.abs(fwdNow) * PX_KMH), kmhNeedle: +kmhNeedle.toFixed(1),
        boostT: +boostT.toFixed(3), brakeLight: brakeIn && !crashing, badges: badges.filter((b) => b.on).map((b) => b.txt), badgeCount, lastBadge, badgeGold,
        amb, spl, splashN, pmax: PMAX, surf: SURF, eng: eng.debug(), wheelR: wheelSpr._r, wheelPx: [wheelSpr.width, wheelSpr.height], spriteK: wheelSpr._k,
        carBox: { ...car.box }, roofY: car.geo.roofY, paint: V.paint, kmhConst: PX_KMH };
    },
    /** v2.2.0 arazi / özellik / hayalet durumu (test/teşhis). */
    /** v2.4.2 test / rapor: etap zemin profili (her `step` px'te y, aşağı +). */
    __profile(step = 8) { const out = []; for (let x = START_X; x <= FINISH_X; x += step) out.push(Math.round(groundY(x))); return { x0: START_X, step, ys: out }; },
    __ter() {
      const pm = (x) => +(((x - START_X) / PX_PER_M).toFixed(1));
      return { mech: STAGE.mech, key: STAGE.key, biome: ENDLESS ? biomeNow : STAGE.biome, endless: ENDLESS, daily: DAILY, bytes: TER.bytes, ring: TER.ring || 0, lo: TER.lo || 0, hi: TER.hi || TER.count,
        feats: TER.featCount ? TER.featCount() : 0, clearance: TER.clearance, mu: MU, grav: G, surfNow, superT: +superT.toFixed(2),
        ramps: TER.ramps.filter((r) => r.lipX !== undefined).map((r) => ({ m0: pm(r.x0), m1: pm(r.x1), lip: pm(r.lipX), hit: !!r.hit })),
        hops: (TER.hops || []).map((r) => ({ x0: r.x0, x1: r.x1, lipX: r.lipX, H: r.H, m0: pm(r.x0), lip: pm(r.lipX) })),
        bridges: BR.map((b) => ({ m0: pm(b.x0), m1: pm(b.x1), n: b.n, intact: b.state.reduce((s, v) => s + (v === 0 ? 1 : 0), 0), deckY: b.deckY })),
        tunnels: TER.tunnels.map((tn) => ({ m0: pm(tn.x0), m1: pm(tn.x1) })),
        patches: (ENDLESS ? TER.ramps.filter((p) => p.kind === 'patch') : TER.patches).map((p) => ({ m0: pm(p.x0), m1: pm(p.x1), code: p.code })),
        craters: TER.craters.map((c) => ({ m0: pm(c.x0), m1: pm(c.x1) })), stats: { ...stats }, kmPaid,
        ghost: ghost ? { n: ghost.n, dtMs: ghost.dtMs, dist: ghost.dist, finished: ghost.finished, v: ghost.v } : null, rec: ghostRec ? ghostRec.count : 0 };
    },
    __terrainY: (x) => TER.y(x), __ceilY: (x) => TER.ceilAt(x), __surfAt: (x) => TER.surfAt(x), __mToX: (m) => START_X + m * PX_PER_M,
    __collapseBridges() { for (const b of BR) { b.state.fill(2); b.done = b.n; } },
    /** v2.3.0 Takla Kafesi / Nitro durumu (test). */
    __perk() { return { cage, cageMax: CAGE_MAX, cageLv: CAGE_LV, nitro: +nitro.toFixed(3), nitroMax: NITRO_MAX, nitroLv: NITRO_LV, nitroOn, nitroIn, headImmune: +headImmune.toFixed(2), btn: { ...NITRO_BTN }, stats: { cageUsed: stats.cageUsed, nitroTime: +stats.nitroTime.toFixed(2), nitroRefill: +stats.nitroRefill.toFixed(2), pushMax: stats.pushMax || 0 }, kind: V.kind || V.id }; },
    __noShield() { noAbsorb = true; },
    __setNitro(v) { nitro = Math.max(0, Math.min(NITRO_MAX, v)); },
    __input3(gas, brake, nitroK) { forced = { gas, brake, nitro: nitroK }; },
    __superCan() { const x = body.x + 120; cans.push({ x, y: groundY(x) - 26, got: false, m: distM(x), sup: true }); return x; },
    /** v2.1.0 performans durumu (test/teşhis). */
    __perf() {
      const lv = gfxLevel();
      return { hudRefresh: HV.refresh, hudStrings: HV.strings, hudHz: HUD_HZ, ambLive, ambMax: Math.round(AMB_MAX * Math.max(0.05, lv.amb)), pmax: PMAX, pcap: PCAP,
        quality: lv.mode, fx: lv.fx, amb: lv.amb, smooth: lv.smooth, layerK, farPx: [farLayer.width, farLayer.height], carK: car._sk,
        texturedTerrain: !!lv.rich, richTerrain: !!lv.rich, patternTerrain: false /* v2.4.0: zengin arazi desensiz (tek geçiş) */, pedalKey, gaugeK: gaugeRpm ? gaugeRpm._k : 0 };
    },
    /** Havadan iniş senaryosu: yükseklik (px), açı, açısal hız. */
    __dropTest(hgt = 300, a = 0, w0 = 0) { placeCar(body.x, a); body.y -= hgt; for (const wh of wheels) wh.y -= hgt; body.w = w0; body.vy = 0; savePrev(); },
    __badge(txt) { badge(txt, '+0 {i:coin}', '#fff'); },
    __canNear() { const x = body.x + 120; cans.push({ x, y: groundY(x) - 26, got: false, m: distM(x) }); return x; },
    __wheelGeom() { const an = anchorOf(wheels[1]); return { r: V.r, rest: V.rest, minL: MIN_L, ly: wheels[1].ly, ch: V.ch, wy: wheels[1].y, ay: an.ay, a: body.a }; }
  };
  let recorded = false, tdCleared = false;
  refreshHud(); // açılış kartında da HUD dizgileri hazır
  return game;
}
