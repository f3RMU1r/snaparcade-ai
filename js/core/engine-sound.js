/* SnapArcade AI — core/engine-sound.js (v1.8.0, v2.0.0 yumuşatma)
 * Apex Climb için harici dosyasız, Web Audio ile prosedürel motor sesi ve sürüş efektleri.
 *  - Motor: anlık devir (rpm 0..1) ve gaz yüküne (load 0..1) bağlı. Araç sınıfına göre tını:
 *      buggy   → kıvrak 4 silindir (testere + yarım frekans kare alt ton, parlak süzgeç)
 *      monster → derin V8 homurtusu (düşük temel + düzensiz "burble" genlik modülasyonu)
 *      rally   → turbo ıslığı (yükle yükselen sinüs) + gaz kesilince egzoz patlaması
 *      space   → fütüristik itici vınlaması (ayrık iki üçgen + titreşim LFO'su)
 *      v2.3.0: moto (2 zamanlı), pickup (6 sil.), sled (motor + kar sürtünmesi), truck6 (dizel), formula (yumuşak
 *      yüksek devir, ıslıksız), tank (derin motor + palet tıkırtısı)
 *  - Efektler (tek atımlık, kendiliğinden durur): sert iniş gümbürtüsü, fren/kayma, turbo tıslaması, yakıt dolumu,
 *    takla kombosu, kaza, bitiş korna/kutlaması.
 *  - v2.0.0: Motor kendi kanalından (AudioManager.engineBus: Motor % / sessize alma) çalar; iki kademeli low-pass +
 *    kompresör, düşük kazanç, sabit devirde yorgunluk azaltma, vites hissi ve gaz kesilince yavaş rahatlama.
 *  - Yaşam döngüsü: ses ilk dokunuşta açılır (AudioManager.unlock); Motor kapalıyken / reklamda / arka planda
 *    hiçbir düğüm kurulmaz. stop(): kazanç 40 ms'de söner, tüm osilatörler durdurulur ve bağlantı kesilir
 *    (duraklatma, oyun sonu, çıkış, arka plan). Açık osilatör sayısı izlenir (liveOsc) — sızıntı testi.
 */
import { AudioManager } from './audio-manager.js';

let liveOsc = 0;        // şu an çalan (durdurulmamış) motor osilatörleri — tüm örnekler toplamı
let fxCount = 0, fxSkipped = 0;
export const engineAudioStats = () => ({ liveOsc, fxCount, fxSkipped });

/* v2.0.0 yumuşatılmış tınılar (eski değerler: kazanç 0.075/0.095/0.07/0.06, süzgeç üstü 3.2k/1.5k/4.2k/5.2k,
   alt ton kare/testere, ralli ıslığı 1.4–4 kHz, uzay Q 6). Hepsi: iki kademeli low-pass + motor başına kompresör. */
const KINDS = {
  buggy:   { idle: 34, span: 150, wave: 'sawtooth', sub: 'sine', cut: [520, 1700], q: 0.7, gain: 0.05 },
  monster: { idle: 22, span: 78, wave: 'sawtooth', sub: 'sine', cut: [300, 950], q: 0.8, gain: 0.06, burble: true },
  rally:   { idle: 40, span: 190, wave: 'sawtooth', sub: 'sine', cut: [600, 1900], q: 0.6, gain: 0.045, turbo: true },
  space:   { idle: 95, span: 380, wave: 'triangle', sub: 'sine', cut: [800, 2000], q: 1.0, gain: 0.032, hover: true },
  // v2.3.0 yeni araçlar (hepsi aynı iki kademeli low-pass + kompresör + Motor kanalı + 25 Hz AudioParam sınırı)
  // Moto Kros: kıvrak 2 zamanlı — üçgen ana dalga (testere değil, tiz değil) + devirle hızlanan sığ "ring-ding" genlik titreşimi
  moto:    { idle: 46, span: 200, wave: 'triangle', sub: 'sine', cut: [560, 1500], q: 0.6, gain: 0.042, twoStroke: true },
  // Pickup: tok 6 silindir — testere, düşük temel, çok sığ düzgün ateşleme dalgası
  pickup:  { idle: 26, span: 96, wave: 'sawtooth', sub: 'sine', cut: [340, 1100], q: 0.7, gain: 0.052, burble: true, burbleDepth: 0.08 },
  // Kar Kızağı: hafif motor + hızla artan kar/kayak sürtünmesi (bant geçiren gürültü)
  sled:    { idle: 40, span: 165, wave: 'triangle', sub: 'sine', cut: [500, 1400], q: 0.6, gain: 0.038, swish: true },
  // 6x6 Kamyon: kalın dizel homurtu — çok düşük temel + yavaş düzensiz vuruş
  truck6:  { idle: 17, span: 60, wave: 'sawtooth', sub: 'sine', cut: [240, 780], q: 0.8, gain: 0.06, burble: true, burbleDepth: 0.2 },
  // Formül: yumuşatılmış yüksek devir — üçgen + oktav sinüs (ıslık / bant geçiren tiz yok), üst süzgeç 1.8 kHz
  formula: { idle: 58, span: 250, wave: 'triangle', sub: 'sine', cut: [680, 1800], q: 0.55, gain: 0.034, octave: true },
  // Zırhlı Tank: derin motor + hafif palet tıkırtısı (hızla hızlanan, alçak geçiren gürültü atımları)
  tank:    { idle: 15, span: 52, wave: 'sawtooth', sub: 'sine', cut: [220, 680], q: 0.8, gain: 0.06, burble: true, burbleDepth: 0.14, treads: true }
};
export const ENGINE_KINDS = Object.keys(KINDS);
export const ENGINE_TONE = KINDS;     // test/rapor
/** Vites hissi: devir yükselirken perde her vites aralığında artar, vites değişiminde hafifçe düşer (3 vites). */
const GEAR_W = 0.34;
export const gearCurve = (r) => 0.7 * r + 0.3 * ((r / GEAR_W) % 1);
const gearOf = (r) => Math.floor(r / GEAR_W);
/** v2.1.0: AudioParam güncelleme hızı tavanı (Hz). */
export const PARAM_HZ = 25;
const NO_OPTS = Object.freeze({});

/** Döngülü beyaz gürültü (bağlam başına bir kez, 1 sn) — kar sürtünmesi / palet katmanı */
const NOISE = new WeakMap();
function noiseFor(ctx) {
  let b = NOISE.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    let s = 7;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
    NOISE.set(ctx, b);
  }
  return b;
}
export function createEngineSound(kind = 'buggy') {
  const K = KINDS[kind] || KINDS.buggy;
  let n = null;               // { ctx, out, oscs[], ... } — yalnız çalarken
  let lastLoad = 0, lastPop = 0, lastSkid = 0, lastT = 0, lastR = 0, steadyT = 0, gear = 0, shiftT = -9, lastParamMs = -1e9;
  const dbg = { freq: 0, gain: 0, cutoff: 0, whistle: 0, starts: 0, stops: 0, pops: 0, gear: 0, steady: 0, shifts: 0, calls: 0, paramUpdates: 0 };

  function osc(ctx, type, f) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o;
  }
  function start() {
    const bus = AudioManager.engineBus();
    if (!bus) return false;
    const { ctx, out } = bus;
    const t = ctx.currentTime;
    const master = ctx.createGain(); master.gain.setValueAtTime(0.0001, t);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = K.cut[0]; filt.Q.value = K.q;
    const filt2 = ctx.createBiquadFilter(); filt2.type = 'lowpass'; filt2.frequency.value = K.cut[1]; filt2.Q.value = 0.5;   // ikinci kademe: tiz kenarları alır
    const a = osc(ctx, K.wave, K.idle), b = osc(ctx, K.sub, K.idle / 2);
    const ga = ctx.createGain(); ga.gain.value = 0.6;
    const gb = ctx.createGain(); gb.gain.value = 0.55;
    a.connect(ga); b.connect(gb); ga.connect(filt); gb.connect(filt); filt.connect(filt2); filt2.connect(comp); comp.connect(master); master.connect(out);
    const oscs = [a, b];
    let lfo = null, lfoGain = null, whistle = null, wg = null, det = null, wbp = null, gd = null;
    let noiseSrc = null, ng = null, nbp = null, nlfo = null, nlg = null, oct = null, go = null;
    if (K.burble || K.twoStroke) { // V8 / 6 sil. / dizel / 2 zamanlı: yumuşak ateşleme dalgası (üçgen LFO, sığ derinlik)
      lfo = osc(ctx, 'triangle', K.twoStroke ? 14 : 6); lfoGain = ctx.createGain(); lfoGain.gain.value = K.twoStroke ? 0.12 : (K.burbleDepth ?? 0.16);
      lfo.connect(lfoGain); lfoGain.connect(ga.gain); oscs.push(lfo);
    }
    if (K.octave) { // Formül: oktav üstü yumuşak sinüs (ıslık yerine dolgun yüksek devir)
      oct = osc(ctx, 'sine', K.idle * 2); go = ctx.createGain(); go.gain.value = 0.16;
      oct.connect(go); go.connect(filt); oscs.push(oct);
    }
    if (K.swish || K.treads) { // kar sürtünmesi / palet tıkırtısı: döngülü gürültü -> bant geçiren -> hızla açılan kazanç
      noiseSrc = ctx.createBufferSource(); noiseSrc.buffer = noiseFor(ctx); noiseSrc.loop = true;
      nbp = ctx.createBiquadFilter(); nbp.type = K.swish ? 'bandpass' : 'lowpass'; nbp.frequency.value = K.swish ? 1600 : 700; nbp.Q.value = K.swish ? 0.7 : 0.6;
      ng = ctx.createGain(); ng.gain.value = 0;
      noiseSrc.connect(nbp); nbp.connect(ng); ng.connect(comp); oscs.push(noiseSrc);
      if (K.treads) { // palet: kare LFO ile kapılanan gürültü (tık-tık), derinlik çok sığ
        nlfo = osc(ctx, 'square', 4); nlg = ctx.createGain(); nlg.gain.value = 0;
        nlfo.connect(nlg); nlg.connect(ng.gain); oscs.push(nlfo);
      }
    }
    if (K.turbo) { // turbo ıslığı: düşük perde + bant geçiren, çok kısık
      whistle = osc(ctx, 'sine', 900); wg = ctx.createGain(); wg.gain.value = 0;
      wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.Q.value = 1.4; wbp.frequency.value = 1100;
      whistle.connect(wbp); wbp.connect(wg); wg.connect(comp); oscs.push(whistle);
    }
    if (K.hover) { // itici: ayrık ikinci ton (kısık) + yavaş, sığ titreşim
      det = osc(ctx, 'sine', K.idle * 1.5); gd = ctx.createGain(); gd.gain.value = 0.2;
      det.connect(gd); gd.connect(filt); oscs.push(det);
      lfo = osc(ctx, 'sine', 2.5); lfoGain = ctx.createGain(); lfoGain.gain.value = 3;
      lfo.connect(lfoGain); lfoGain.connect(a.frequency); oscs.push(lfo);
    }
    for (const o of oscs) o.start(t);
    liveOsc += oscs.length; dbg.starts++;
    lastT = t; steadyT = 0; lastParamMs = -1e9;
    n = { ctx, out, master, filt, a, b, oscs, lfo, whistle, wg, wbp, det, oct, ng, nbp, nlfo, nlg, nodes: [master, comp, filt, filt2, ga, gb, lfoGain, wg, wbp, gd, go, nbp, ng, nlg] };
    return true;
  }
  function stop() {
    if (!n) return;
    const { ctx, master, oscs, nodes } = n;
    const t = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0.0001, t, 0.015);
      for (const o of oscs) { o.stop(t + 0.08); o.onended = () => { try { o.disconnect(); } catch (e) { /* zaten kopuk */ } }; }
      setTimeout(() => { for (const x of nodes) { try { x && x.disconnect(); } catch (e) { /* yut */ } } }, 140);
    } catch (e) { /* bağlam kapandıysa yut */ }
    liveOsc -= oscs.length; dbg.stops++;
    n = null;
  }

  /** Her karede çağrılabilir: rpm 0..1, load 0..1 (gaz), skid (px/sn kayma), turbo. Motor kapandıysa / arka planda ise
   *  durur. v2.1.0: AudioParam (frekans / kazanç / süzgeç) güncellemeleri en fazla PARAM_HZ (25 Hz) — setTargetAtTime
   *  zaten yumuşattığı için duyulur fark yok; ses iş parçacığına giden olay kuyruğu 60-120 Hz yerine 25 Hz. */
  function update(rpm, load, opts = NO_OPTS) {
    dbg.calls++;
    if (!n) { if (opts.active === false || !start()) return; }
    else if (!AudioManager.engineBus()) { stop(); return; }   // Motor kısıldı / kapatıldı / arka plana geçildi
    const { ctx, master, filt, a, b } = n;
    const t = ctx.currentTime;
    const r = Math.max(0, Math.min(1.15, rpm));
    // Olaylar her çağrıda (kaçmaz): gaz aniden kesilince egzoz patlaması (yüksek devir) + fren/kayma atımları (≤ 5/sn)
    if (n.whistle && lastLoad > 0.6 && load < 0.1 && r > 0.55 && t - lastPop > 0.35) { lastPop = t; pop(); }
    if (opts.skid > 140 && t - lastSkid > 0.2) { lastSkid = t; fx('skid', { k: Math.min(1, opts.skid / 400) }); }
    const now = performance.now();
    if (now - lastParamMs < 1000 / PARAM_HZ - 1) { lastLoad = load; return; } // AudioParam yazımı yok (≤ 25 Hz)
    lastParamMs = now; dbg.paramUpdates++;
    const dt = Math.max(0, Math.min(0.1, t - lastT)); lastT = t;
    // vites hissi: perde vites içinde yükselir, vites değişiminde düşer + kısa kazanç rahatlaması
    const gNow = gearOf(Math.min(1, r));
    if (gNow !== gear) { if (gNow > gear) { shiftT = t; dbg.shifts++; } gear = gNow; }
    const f = K.idle + gearCurve(Math.min(1, r)) * K.span * (opts.turbo ? 1.06 : 1);
    a.frequency.setTargetAtTime(f, t, 0.06);
    b.frequency.setTargetAtTime(f / 2, t, 0.06);
    if (n.det) n.det.frequency.setTargetAtTime(f * 1.5, t, 0.08);
    if (n.lfo && K.burble) n.lfo.frequency.setTargetAtTime(4 + r * 7 + (Math.random() - 0.5) * 1.5, t, 0.08);
    if (n.lfo && K.twoStroke) n.lfo.frequency.setTargetAtTime(12 + r * 26, t, 0.08);
    if (n.oct) n.oct.frequency.setTargetAtTime(f * 2, t, 0.06);
    if (n.ng) { // gürültü katmanı: yalnız hareket varken (hız 0 -> sessiz), çok kısık
      const sp = Math.min(1, (opts.speed || 0) / 600);
      if (K.swish) n.ng.gain.setTargetAtTime(0.0001 + 0.045 * sp, t, 0.12);
      else { n.ng.gain.setTargetAtTime(0.0001 + 0.018 * sp, t, 0.12); n.nlg.gain.setTargetAtTime(0.014 * sp, t, 0.12); n.nlfo.frequency.setTargetAtTime(2 + sp * 14, t, 0.1); }
    }
    // sabit devir yorgunluğu: devir ~sabitse 1.5 sn sonra uğultu yavaşça %25'e kadar geri çekilir
    if (Math.abs(r - lastR) < 0.012 && Math.abs(load - lastLoad) < 0.05) steadyT += dt; else steadyT = Math.max(0, steadyT - dt * 3);
    lastR = r;
    const fatigue = Math.max(0.75, 1 - 0.12 * Math.max(0, steadyT - 1.5));
    const shiftDip = t - shiftT < 0.09 ? 0.72 : 1;
    const cut = K.cut[0] + (K.cut[1] - K.cut[0]) * Math.min(1, 0.2 * r + 0.7 * load * (0.4 + 0.6 * r)) * (shiftDip < 1 ? 0.8 : 1);
    // gaz kesilince doğal rahatlama: kapanış (iniş) daha yavaş zaman sabitiyle
    filt.frequency.setTargetAtTime(cut, t, cut < dbg.cutoff ? 0.18 : 0.06);
    const gain = K.gain * (0.32 + 0.45 * load + 0.2 * r) * fatigue * shiftDip;
    master.gain.setTargetAtTime(gain, t, gain < dbg.gain ? 0.16 : 0.06);
    let wh = 0;
    if (n.whistle) {
      wh = load > 0.3 ? (0.004 + 0.008 * r) * fatigue : 0;
      n.whistle.frequency.setTargetAtTime(900 + r * 1300, t, 0.12);
      n.wbp.frequency.setTargetAtTime(900 + r * 1300, t, 0.12);
      n.wg.gain.setTargetAtTime(wh, t, 0.15);
    }
    lastLoad = load;
    dbg.freq = f; dbg.gain = gain; dbg.cutoff = cut; dbg.whistle = wh; dbg.gear = gear; dbg.steady = +steadyT.toFixed(2);
  }
  function pop() {
    dbg.pops++;
    fx('pop');
  }
  return {
    kind, update, stop, start,
    get running() { return !!n; },
    debug: () => ({ ...dbg, running: !!n, kind, oscCount: n ? n.oscs.length : 0, liveOsc })
  };
}

/** Tek atımlık sürüş efektleri — sfx veri yolundan (yumuşak low-pass), planlı stop ile (takılı kalmaz).
 *  Ses başına bekleme süresi: aynı efekt ~90 ms içinde üst üste çalmaz. */
const FX_CD = { skid: 0.15, land: 0.12, mud: 0.12, ice: 0.12, creak: 0.12, collapse: 0.1, cage: 0.12, nitro: 0.12, default: 0.09 };
const fxLast = Object.create(null);
export function fx(name, opts = {}) {
  const bus = AudioManager.sfxBus();
  if (!bus) return false;
  const { ctx, out, noise } = bus;
  const t = ctx.currentTime;
  const cd = FX_CD[name] ?? FX_CD.default;
  if (fxLast[name] !== undefined && t - fxLast[name] < cd && t >= fxLast[name]) { fxSkipped++; return false; }
  fxLast[name] = t;
  fxCount++;
  const tone = (type, f1, f2, dur, gain, delay = 0, lp = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t + delay);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + delay + dur);
    g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(gain, t + delay + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(out); o.start(t + delay); o.stop(t + delay + dur + 0.03);
  };
  const hiss = (dur, type, freq, gain, delay = 0, q = 0.8) => {
    if (!noise) return;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(gain, t + delay + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t + delay); s.stop(t + delay + dur + 0.03);
  };
  const k = Math.max(0.2, Math.min(1.5, opts.k ?? 1));
  switch (name) {
    case 'land': tone('sine', 110, 40, 0.32, 0.22 * k); hiss(0.16, 'lowpass', 320, 0.15 * k); break;            // yumuşak süspansiyon gümbürtüsü
    case 'skid': hiss(0.2, 'bandpass', 1400, 0.05 * k, 0, 3); hiss(0.2, 'bandpass', 1900, 0.03 * k, 0.02, 4); break; // lastik sürtünmesi (tiz cıyaklama yok)
    case 'turbo': hiss(0.5, 'bandpass', 2200, 0.08, 0, 0.8); tone('sine', 1200, 2400, 0.4, 0.025); break;   // turbo / süper başlangıç tıslaması
    case 'boost': hiss(0.25, 'bandpass', 700, 0.12, 0, 1.2); tone('triangle', 90, 200, 0.2, 0.06); break;  // kalkış boostu
    case 'pop': hiss(0.07, 'lowpass', 500, 0.2); tone('sine', 70, 40, 0.07, 0.1); hiss(0.06, 'lowpass', 600, 0.14, 0.09); break; // egzoz patlaması
    case 'fuel': [67, 69, 71, 74].forEach((m, i) => { const f = 440 * Math.pow(2, (m - 69) / 12); tone('sine', f, f * 1.03, 0.1, 0.09, i * 0.06); }); hiss(0.3, 'bandpass', 500, 0.04, 0.02, 2); break; // dolum
    case 'flip': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f * k, f * k * 1.02, 0.14, 0.11, i * 0.055)); break;
    case 'clean': tone('sine', 880, 1320, 0.16, 0.09); tone('sine', 1320, 1760, 0.18, 0.07, 0.07); break;
    case 'crash': hiss(0.55, 'lowpass', 900, 0.28); tone('triangle', 150, 34, 0.45, 0.2, 0, 600); hiss(0.22, 'bandpass', 1800, 0.06, 0.05, 1); break; // tiz kırılma yok
    case 'horn': // bitiş: yumuşak iki tonlu korna + fanfar
      tone('triangle', 440, 440, 0.32, 0.07, 0, 1400); tone('triangle', 554, 554, 0.32, 0.06, 0, 1400);
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.22, 0.1, 0.38 + i * 0.09));
      break;
    // v2.2.0 yüzey / köprü / süper yakıt (sfx veri yolu: yumuşak low-pass; ses başına bekleme FX_CD)
    case 'mud': hiss(0.22, 'lowpass', 380, 0.12 * k); tone('sine', 90, 55, 0.18, 0.06 * k, 0, 400); break;              // çamur şapırtısı
    case 'ice': hiss(0.18, 'bandpass', 2600, 0.035 * k, 0, 2.5); tone('sine', 1800, 1500, 0.12, 0.012 * k); break;       // buz kayması (kısık)
    case 'creak': tone('triangle', 140, 95, 0.32, 0.07, 0, 700); tone('triangle', 180, 120, 0.22, 0.04, 0.12, 700); break; // köprü esnemesi
    case 'collapse': hiss(0.3, 'lowpass', 600, 0.16); tone('sine', 95, 38, 0.35, 0.12, 0, 500); break;                 // tahta düşüşü
    case 'superfuel': [64, 67, 71, 76].forEach((m, i) => { const f = 440 * Math.pow(2, (m - 69) / 12); tone('triangle', f, f * 1.02, 0.12, 0.085, i * 0.055, 2600); }); hiss(0.4, 'bandpass', 900, 0.05, 0.05, 1.2); break;
    case 'ramp': hiss(0.22, 'bandpass', 800, 0.06, 0, 1); tone('sine', 220, 440, 0.2, 0.05); break;                      // rampadan kalkış
    case 'cage': tone('triangle', 520, 300, 0.22, 0.07, 0, 1400); tone('sine', 880, 700, 0.12, 0.03, 0.02, 1800); hiss(0.16, 'bandpass', 2200, 0.035, 0, 1.5); break; // kafes kırılması (yumuşak metal)
    case 'nitro': hiss(0.3, 'bandpass', 700, 0.07, 0, 0.9); tone('sine', 160, 320, 0.25, 0.04, 0, 900); break;           // nitro ateşleme
    default: fxCount--; fxLast[name] = undefined; return false;
  }
  return true;
}
