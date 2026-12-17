/* SnapArcade AI — core/engine-sound.js (v1.8.0)
 * Apex Climb için harici dosyasız, Web Audio ile prosedürel motor sesi ve sürüş efektleri.
 *  - Motor: anlık devir (rpm 0..1) ve gaz yüküne (load 0..1) bağlı. Araç sınıfına göre tını:
 *      buggy   → kıvrak 4 silindir (testere + yarım frekans kare alt ton, parlak süzgeç)
 *      monster → derin V8 homurtusu (düşük temel + düzensiz "burble" genlik modülasyonu)
 *      rally   → turbo ıslığı (yükle yükselen sinüs) + gaz kesilince egzoz patlaması
 *      space   → fütüristik itici vınlaması (ayrık iki üçgen + titreşim LFO'su)
 *  - Efektler (tek atımlık, kendiliğinden durur): sert iniş gümbürtüsü, fren/kayma, turbo tıslaması, yakıt dolumu,
 *    takla kombosu, kaza, bitiş korna/kutlaması.
 *  - Yaşam döngüsü: ses ilk dokunuşta açılır (AudioManager.unlock); Efektler kapalıyken / reklamda / arka planda
 *    hiçbir düğüm kurulmaz. stop(): kazanç 40 ms'de söner, tüm osilatörler durdurulur ve bağlantı kesilir
 *    (duraklatma, oyun sonu, çıkış, arka plan). Açık osilatör sayısı izlenir (liveOsc) — sızıntı testi.
 */
import { AudioManager } from './audio-manager.js';

let liveOsc = 0;        // şu an çalan (durdurulmamış) motor osilatörleri — tüm örnekler toplamı
let fxCount = 0;
export const engineAudioStats = () => ({ liveOsc, fxCount });

const KINDS = {
  buggy:   { idle: 34, span: 150, wave: 'sawtooth', sub: 'square', cut: [700, 3200], q: 2.2, gain: 0.075 },
  monster: { idle: 22, span: 78, wave: 'sawtooth', sub: 'sawtooth', cut: [380, 1500], q: 3.2, gain: 0.095, burble: true },
  rally:   { idle: 40, span: 190, wave: 'sawtooth', sub: 'square', cut: [900, 4200], q: 1.6, gain: 0.07, turbo: true },
  space:   { idle: 95, span: 380, wave: 'triangle', sub: 'triangle', cut: [1400, 5200], q: 6, gain: 0.06, hover: true }
};
export const ENGINE_KINDS = Object.keys(KINDS);

export function createEngineSound(kind = 'buggy') {
  const K = KINDS[kind] || KINDS.buggy;
  let n = null;               // { ctx, out, oscs[], ... } — yalnız çalarken
  let lastLoad = 0, lastPop = 0, lastSkid = 0;
  const dbg = { freq: 0, gain: 0, cutoff: 0, whistle: 0, starts: 0, stops: 0, pops: 0 };

  function osc(ctx, type, f) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; return o;
  }
  function start() {
    const bus = AudioManager.sfxBus();
    if (!bus) return false;
    const { ctx, out } = bus;
    const t = ctx.currentTime;
    const master = ctx.createGain(); master.gain.setValueAtTime(0.0001, t);
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = K.cut[0]; filt.Q.value = K.q;
    const a = osc(ctx, K.wave, K.idle), b = osc(ctx, K.sub, K.idle / 2);
    const ga = ctx.createGain(); ga.gain.value = 0.7;
    const gb = ctx.createGain(); gb.gain.value = 0.45;
    a.connect(ga); b.connect(gb); ga.connect(filt); gb.connect(filt); filt.connect(master); master.connect(out);
    const oscs = [a, b];
    let lfo = null, lfoGain = null, whistle = null, wg = null, det = null;
    if (K.burble) { // V8: düzensiz ateşleme -> düşük frekanslı genlik dalgası
      lfo = osc(ctx, 'square', 6); lfoGain = ctx.createGain(); lfoGain.gain.value = 0.25;
      lfo.connect(lfoGain); lfoGain.connect(ga.gain); oscs.push(lfo);
    }
    if (K.turbo) { // turbo ıslığı
      whistle = osc(ctx, 'sine', 1400); wg = ctx.createGain(); wg.gain.value = 0;
      whistle.connect(wg); wg.connect(master); oscs.push(whistle);
    }
    if (K.hover) { // itici: ayrık ikinci ton + titreşim
      det = osc(ctx, 'triangle', K.idle * 1.51); const gd = ctx.createGain(); gd.gain.value = 0.35;
      det.connect(gd); gd.connect(filt); oscs.push(det);
      lfo = osc(ctx, 'sine', 5.5); lfoGain = ctx.createGain(); lfoGain.gain.value = 6;
      lfo.connect(lfoGain); lfoGain.connect(a.frequency); oscs.push(lfo);
    }
    for (const o of oscs) o.start(t);
    liveOsc += oscs.length; dbg.starts++;
    n = { ctx, out, master, filt, a, b, oscs, lfo, whistle, wg, det, nodes: [master, filt, ga, gb, lfoGain, wg] };
    return true;
  }
  function stop() {
    if (!n) return;
    const { ctx, master, oscs, nodes } = n;
    const t = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(0.0001, t, 0.012);
      for (const o of oscs) { o.stop(t + 0.06); o.onended = () => { try { o.disconnect(); } catch (e) { /* zaten kopuk */ } }; }
      setTimeout(() => { for (const x of nodes) { try { x && x.disconnect(); } catch (e) { /* yut */ } } }, 120);
    } catch (e) { /* bağlam kapandıysa yut */ }
    liveOsc -= oscs.length; dbg.stops++;
    n = null;
  }

  /** Her karede: rpm 0..1, load 0..1 (gaz), slip (px/sn kayma), brake, turbo. Efektler kapandıysa / arka planda ise durur. */
  function update(rpm, load, opts = {}) {
    if (!n) { if (opts.active === false || !start()) return; }
    else if (!AudioManager.sfxBus()) { stop(); return; }   // Efektler kapatıldı / arka plana geçildi
    const { ctx, master, filt, a, b } = n;
    const t = ctx.currentTime;
    const r = Math.max(0, Math.min(1.15, rpm));
    const f = K.idle + r * K.span * (opts.turbo ? 1.08 : 1);
    a.frequency.setTargetAtTime(f, t, 0.03);
    b.frequency.setTargetAtTime(f / 2, t, 0.03);
    if (n.det) n.det.frequency.setTargetAtTime(f * 1.51, t, 0.04);
    if (n.lfo && K.burble) n.lfo.frequency.setTargetAtTime(4 + r * 9 + (Math.random() - 0.5) * 2, t, 0.05);
    const cut = K.cut[0] + (K.cut[1] - K.cut[0]) * Math.min(1, 0.25 * r + 0.75 * load * (0.4 + 0.6 * r));
    filt.frequency.setTargetAtTime(cut, t, 0.04);
    const gain = K.gain * (0.45 + 0.35 * load + 0.25 * r);
    master.gain.setTargetAtTime(gain, t, 0.04);
    let wh = 0;
    if (n.whistle) {
      wh = load > 0.3 ? 0.012 + 0.03 * r : 0;
      n.whistle.frequency.setTargetAtTime(1400 + r * 2600, t, 0.08);
      n.wg.gain.setTargetAtTime(wh, t, 0.1);
      // Gaz aniden kesilince egzoz patlaması (yüksek devirde)
      if (lastLoad > 0.6 && load < 0.1 && r > 0.55 && t - lastPop > 0.35) { lastPop = t; pop(); }
    }
    // Fren/kayma sesi: kısa filtreli gürültü atımları (en fazla 5/sn)
    if (opts.skid > 140 && t - lastSkid > 0.2) { lastSkid = t; fx('skid', { k: Math.min(1, opts.skid / 400) }); }
    lastLoad = load;
    dbg.freq = f; dbg.gain = gain; dbg.cutoff = cut; dbg.whistle = wh;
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

/** Tek atımlık sürüş efektleri — sfx veri yolundan, planlı stop ile (takılı kalmaz). */
export function fx(name, opts = {}) {
  const bus = AudioManager.sfxBus();
  if (!bus) return false;
  const { ctx, out, noise } = bus;
  const t = ctx.currentTime;
  fxCount++;
  const tone = (type, f1, f2, dur, gain, delay = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t + delay);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + delay + dur);
    g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(gain, t + delay + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    o.connect(g); g.connect(out); o.start(t + delay); o.stop(t + delay + dur + 0.03);
  };
  const hiss = (dur, type, freq, gain, delay = 0, q = 0.8) => {
    if (!noise) return;
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(gain, t + delay + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t + delay); s.stop(t + delay + dur + 0.03);
  };
  const k = Math.max(0.2, Math.min(1.5, opts.k ?? 1));
  switch (name) {
    case 'land': tone('sine', 120, 38, 0.32, 0.32 * k); hiss(0.16, 'lowpass', 420, 0.22 * k); break;      // süspansiyon gümbürtüsü
    case 'skid': hiss(0.2, 'bandpass', 1900, 0.08 * k, 0, 6); hiss(0.2, 'bandpass', 2600, 0.05 * k, 0.02, 9); break; // lastik cıyaklaması
    case 'turbo': hiss(0.55, 'highpass', 3200, 0.16); tone('sine', 2200, 5200, 0.45, 0.05); break;      // turbo / süper başlangıç tıslaması
    case 'boost': hiss(0.25, 'bandpass', 900, 0.18, 0, 1.2); tone('sawtooth', 90, 220, 0.22, 0.08); break; // kalkış boostu
    case 'pop': hiss(0.07, 'lowpass', 700, 0.32); tone('square', 70, 40, 0.07, 0.12); hiss(0.06, 'lowpass', 900, 0.22, 0.09); break; // egzoz patlaması
    case 'fuel': [0, 1, 2, 3].forEach((i) => tone('sine', 380 + i * 140, 520 + i * 140, 0.09, 0.12, i * 0.06)); hiss(0.3, 'bandpass', 600, 0.06, 0.02, 3); break; // dolum gurultusu
    case 'flip': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f * k, f * k * 1.02, 0.14, 0.16, i * 0.055)); break;
    case 'clean': tone('sine', 880, 1320, 0.16, 0.12); tone('sine', 1320, 1760, 0.18, 0.1, 0.07); break;
    case 'crash': hiss(0.6, 'lowpass', 1600, 0.4); tone('sawtooth', 160, 32, 0.5, 0.25); hiss(0.22, 'highpass', 3000, 0.12, 0.05); break;
    case 'horn': // bitiş: iki tonlu korna + fanfar
      tone('square', 440, 440, 0.32, 0.09); tone('square', 554, 554, 0.32, 0.08);
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.22, 0.14, 0.38 + i * 0.09));
      break;
    default: fxCount--; return false;
  }
  return true;
}
