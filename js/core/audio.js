/* SnapArcade AI — core/audio.js
 * Ses: prosedürel Web Audio synthwave motoru (SoundEngine), SFX, jukebox ve #audioMixerPanel (Ses Mikseri) kontrolü.
 */
import { state } from './state.js';

/* =========================================================================
   1. STUDIO-GRADE PROCEDURAL WEB AUDIO SYNTHWAVE ENGINE (v3.2)
   - ConvolverNode Stereo Hall Reverb + Filtered Feedback Delay
   - Sidechain Ducking Bus + DynamicsCompressor Master
   - Lookahead Web Audio Scheduler (25ms interval, 100ms lookahead)
   - 5 Full 32-Step A/B Synthwave Tracks + Dynamic Intensity + Crisp SFX
   ========================================================================= */
export const SoundEngine = (() => {
  let ctx = null;
  let masterGain = null, compressor = null;
  let musicGain = null, sfxGain = null;
  let duckGain = null;
  let reverbNode = null, reverbSend = null;
  let delayNode = null, delayFeedback = null, delayFilter = null, delaySend = null;
  let noiseBuffer = null;
  // Müzik oturumu: çalan parçanın TÜM sesleri (reverb/eko kuyrukları dahil) tek bir oturum veriyolundan geçer.
  // Parça değişince eski oturum 30 ms'de susturulup bağlantısı koparılır: iki müzik asla üst üste binmez.
  let irBuffer = null;
  let killedSessions = 0;
  let duckCount = 0;
  let session = null;
  let trackOut = null;
  let sfxEnabled = true;
  let lifecyclePaused = false; // uygulama arka planda / ekran kilitli
  // Miks: müzik -> bağlam kazancı (menü 1.0 / oyun içi ~%22 SFX seviyesi) -> ducking -> kompresör
  let contextGain = null, duckBus = null;
  let musicContext = 'menu';
  const GAME_MUSIC_LEVEL = 0.32; // oyun içi müzik: SFX kanalının ~%22'si (0.68*0.32 / 0.85 ≈ 0.26 tepe, ortalama ~%20-25)
  const DUCK_LEVEL = 0.5;        // kısa efektte müzik anlık %50'ye iner

  let initialized = false;
  let musicEnabled = true;
  let reverbEnabled = true;
  let musicVol = 0.72;
  let sfxVol = 0.85;
  let jukeboxLock = 'auto'; // 'auto' | 'lobby' | 'platformer' | 'arena' | 'sky' | 'smash'
  let currentTrackKey = 'lobby';
  let intensity = 0; // 0 = normal, 1 = elevated (Fever / Boss)

  // Lookahead scheduler state
  let schedTimer = null;
  let nextNoteTime = 0;
  let currentStep = 0; // 0..63 (32-step A section + 32-step B section = 64 sixteenth steps)

  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // 5 Distinct Full-Arrangement Tracks (MIDI notes, 0 = rest)
  const TRACKS = {
    lobby: {
      name: 'Neon Chillwave',
      bpm: 104,
      swing: 0.02,
      // Am9 - Fmaj7 - Cmaj7 - G6 (each chord lasts 8 sixteenth steps = 2 beats, 32 steps = 4 chords)
      chords: [
        [57, 60, 64, 71], // Am9
        [53, 57, 60, 64], // Fmaj7
        [48, 52, 55, 59], // Cmaj7
        [55, 59, 62, 64]  // G6
      ],
      bass: [
        33,0,0,33, 0,0,45,0,  29,0,0,29, 0,0,41,0,
        36,0,0,36, 0,0,48,0,  31,0,0,31, 0,0,43,0
      ],
      leadA: [
        72,0,0,76, 0,79,0,76,  72,0,0,69, 0,72,0,0,
        76,0,0,79, 0,83,0,79,  74,0,76,0, 71,0,0,0
      ],
      leadB: [
        81,0,79,0, 76,0,72,0,  76,0,79,0, 81,0,0,0,
        84,0,83,0, 79,0,76,0,  79,0,76,0, 74,0,71,0
      ],
      kick:  [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,1,0],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:   [1,0,1,0, 1,0,1,1, 1,0,1,0, 1,0,1,0],
      leadType: 'triangle',
      arpOct: 12
    },
    platformer: {
      name: 'Pixel Odyssey',
      bpm: 128,
      swing: 0.01,
      // C - G - Am - F
      chords: [
        [60, 64, 67],
        [55, 59, 62],
        [57, 60, 64],
        [53, 57, 60]
      ],
      bass: [
        36,0,48,0, 36,0,48,36, 31,0,43,0, 31,0,43,31,
        33,0,45,0, 33,0,45,33, 29,0,41,0, 29,31,33,35
      ],
      leadA: [
        72,0,76,0, 79,0,84,0,  79,0,76,0, 74,0,0,0,
        72,0,76,0, 81,0,79,0,  76,0,74,0, 72,0,0,0
      ],
      leadB: [
        84,0,84,83, 81,0,79,0, 79,0,81,79, 76,0,74,0,
        76,0,79,0, 81,0,84,0,  86,0,84,0, 83,0,79,0
      ],
      kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
      leadType: 'square',
      arpOct: 12
    },
    arena: {
      name: 'Cyber Kombat',
      bpm: 142,
      swing: 0,
      // Dm - Bb - C - A7
      chords: [
        [50, 53, 57],
        [46, 50, 53],
        [48, 52, 55],
        [45, 49, 52]
      ],
      bass: [
        38,38,50,38, 38,38,50,38, 34,34,46,34, 34,34,46,34,
        36,36,48,36, 36,36,48,36, 33,33,45,33, 33,36,37,38
      ],
      leadA: [
        74,0,74,77, 0,74,72,0,  70,0,70,74, 0,70,69,0,
        72,0,72,76, 0,79,76,0,  73,0,76,0, 81,0,0,0
      ],
      leadB: [
        86,0,84,0, 81,0,77,0,  79,0,77,0, 74,0,70,0,
        72,74,76,79, 81,0,79,0, 81,0,85,0, 86,0,0,0
      ],
      kick:  [1,0,0,1, 1,0,0,0, 1,0,1,0, 1,0,0,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
      leadType: 'sawtooth',
      arpOct: 12
    },
    sky: {
      name: 'Starlight Turbo',
      bpm: 136,
      swing: 0,
      // Cm - Ab - Eb - Bb
      chords: [
        [48, 51, 55],
        [44, 48, 51],
        [51, 55, 58],
        [46, 50, 53]
      ],
      bass: [
        36,0,36,48, 36,0,48,36, 32,0,32,44, 32,0,44,32,
        39,0,39,51, 39,0,51,39, 34,0,34,46, 34,0,46,34
      ],
      leadA: [
        72,0,75,0, 79,0,84,0,  82,0,79,0, 75,0,0,0,
        75,0,79,0, 82,0,87,0,  86,0,82,0, 79,0,0,0
      ],
      leadB: [
        84,0,87,0, 91,0,87,0,  84,0,82,0, 79,0,75,0,
        79,0,82,0, 84,0,87,0,  89,0,87,0, 86,0,82,0
      ],
      kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:   [0,1,1,1, 0,1,1,1, 0,1,1,1, 0,1,1,1],
      leadType: 'sawtooth',
      arpOct: 12
    },
    smash: {
      name: 'Funky Demolition',
      bpm: 116,
      swing: 0.035,
      // G7 - C9 - G7 - D9
      chords: [
        [55, 59, 62, 65],
        [48, 52, 55, 58],
        [55, 59, 62, 65],
        [50, 54, 57, 60]
      ],
      bass: [
        31,0,43,0, 0,31,34,35, 36,0,48,0, 0,36,34,31,
        31,0,43,0, 0,31,34,35, 38,0,50,0, 38,0,36,34
      ],
      leadA: [
        79,0,77,74, 0,71,74,0, 72,0,76,0, 79,0,0,0,
        79,0,83,0, 79,0,74,0,  77,0,74,72, 74,0,0,0
      ],
      leadB: [
        83,0,81,79, 0,74,79,0, 84,0,82,79, 0,76,72,0,
        79,0,77,74, 71,0,74,79, 81,0,79,0, 74,0,0,0
      ],
      kick:  [1,0,0,0, 0,0,1,0, 0,0,1,0, 0,0,0,1],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
      hat:   [1,0,1,1, 1,0,1,0, 1,0,1,1, 1,1,1,0],
      leadType: 'triangle',
      arpOct: 12
    },
    // Apex Climb: tozlu ralli rock'ı (E minör, düz ritim, ağır bas)
    apex: {
      name: 'Dust Rally',
      bpm: 126,
      swing: 0,
      // Em - C - G - D
      chords: [
        [52, 55, 59],
        [48, 52, 55],
        [55, 59, 62],
        [50, 54, 57]
      ],
      bass: [
        40,40,0,40, 52,0,40,0, 36,36,0,36, 48,0,36,0,
        43,43,0,43, 55,0,43,0, 38,38,0,38, 50,0,38,40
      ],
      leadA: [
        76,0,79,0, 81,0,79,76, 72,0,0,0, 74,0,76,0,
        79,0,83,0, 81,0,79,0,  78,0,74,0, 76,0,0,0
      ],
      leadB: [
        88,0,86,83, 0,81,83,0, 84,0,83,79, 0,76,79,0,
        83,0,86,0, 88,0,86,83, 81,0,78,0, 79,0,0,0
      ],
      kick:  [1,0,0,0, 0,0,1,0, 1,0,0,0, 0,0,1,0],
      snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,1],
      hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,1,1,1],
      leadType: 'sawtooth',
      arpOct: 12
    }
  };

  function createReverbIR(audioCtx, duration = 1.25, decay = 2.6) {
    const rate = audioCtx.sampleRate;
    const length = Math.floor(rate * duration);
    const ir = audioCtx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
    }
    return ir;
  }

  function createNoiseBuffer(audioCtx) {
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.6, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();

    // Master Chain: Compressor -> MasterGain -> Destination
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.92;

    musicGain = ctx.createGain();
    musicGain.gain.value = musicEnabled ? musicVol * 0.68 : 0;

    sfxGain = ctx.createGain();
    sfxGain.gain.value = sfxVol * 0.85;

    // Sidechain Ducking Bus for Chords & Bass
    duckGain = ctx.createGain();
    duckGain.gain.value = 1.0;

    // Procedural Stereo Hall Reverb (IR bir kez üretilir, her müzik oturumu aynı tamponu kullanır)
    irBuffer = createReverbIR(ctx, 1.25, 2.5);
    buildSession();

    contextGain = ctx.createGain();
    contextGain.gain.value = musicContext === 'game' ? GAME_MUSIC_LEVEL : 1;
    duckBus = ctx.createGain();
    duckBus.gain.value = 1;
    musicGain.connect(contextGain);
    contextGain.connect(duckBus);
    duckBus.connect(compressor);
    sfxGain.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    noiseBuffer = createNoiseBuffer(ctx);
    initialized = true;

    if (musicEnabled) startScheduler();
    updateAudioUI();
  }

  // ---- MÜZİK OTURUMU (sidechain + reverb + eko zinciri, parça başına bir tane) ----
  function buildSession() {
    const out = ctx.createGain(); out.gain.value = 1; out.connect(musicGain);
    const duck = ctx.createGain(); duck.gain.value = 1.0; duck.connect(out);
    const rNode = ctx.createConvolver(); rNode.buffer = irBuffer;
    const rSend = ctx.createGain(); rSend.gain.value = reverbEnabled ? 0.34 : 0;
    rSend.connect(rNode); rNode.connect(out);
    const dNode = ctx.createDelay(1.5); dNode.delayTime.value = (60 / TRACKS[currentTrackKey].bpm) * 0.75;
    const dFb = ctx.createGain(); dFb.gain.value = 0.34;
    const dFilt = ctx.createBiquadFilter(); dFilt.type = 'lowpass'; dFilt.frequency.value = 2200;
    const dSend = ctx.createGain(); dSend.gain.value = reverbEnabled ? 0.28 : 0;
    dSend.connect(dNode); dNode.connect(dFilt); dFilt.connect(dFb); dFb.connect(dNode); dFilt.connect(out);
    trackOut = out; duckGain = duck; reverbNode = rNode; reverbSend = rSend;
    delayNode = dNode; delayFeedback = dFb; delayFilter = dFilt; delaySend = dSend;
    session = { out, nodes: [out, duck, rNode, rSend, dNode, dFb, dFilt, dSend] };
  }
  // Çalan müziği kesin durdur (HTMLAudio'daki pause + currentTime = 0 karşılığı): planlanmış notalar,
  // akorlar ve reverb/eko kuyrukları dahil her şey susar.
  function killSession() {
    if (!session || !ctx) return;
    const s = session; session = null;
    const t = ctx.currentTime;
    // 0 gecikme: çıkış anında sıfırlanır ve tüm düğümler hemen koparılır (planlanmış notalar, reverb/eko kuyrukları dahil)
    s.out.gain.cancelScheduledValues(t);
    s.out.gain.setValueAtTime(0, t);
    s.nodes.forEach((n) => { try { n.disconnect(); } catch (e) { /* zaten kopuk */ } });
    killedSessions++;
  }
  // Aktif parçayı baştan başlat; önceki oturum kesin susar
  function restartMusic() {
    if (!ctx) return;
    stopScheduler();
    killSession();
    buildSession();
    currentStep = 0;
    if (musicEnabled) startScheduler();
  }

  // ---- INSTRUMENTS ----
  function playKick(t) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.085);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.75, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(trackOut);
    osc.start(t);
    osc.stop(t + 0.26);

    // Subtle click transient
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1100, t);
    click.frequency.exponentialRampToValueAtTime(180, t + 0.015);
    cg.gain.setValueAtTime(0.18, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
    click.connect(cg);
    cg.connect(trackOut);
    click.start(t);
    click.stop(t + 0.02);

    // Sidechain ducking
    duckGain.gain.cancelScheduledValues(t);
    duckGain.gain.setValueAtTime(0.45, t);
    duckGain.gain.linearRampToValueAtTime(1.0, t + 0.17);
  }

  function playSnare(t) {
    // Tuned body
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.08);
    og.gain.setValueAtTime(0.28, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(og);
    og.connect(trackOut);
    osc.start(t);
    osc.stop(t + 0.12);

    // Bandpass noise burst into reverb
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.32, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(trackOut);
    ng.connect(reverbSend);
    src.start(t);
    src.stop(t + 0.2);
  }

  function playHat(t, accent = false) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = accent ? 7200 : 8800;
    const g = ctx.createGain();
    const dur = accent ? 0.095 : 0.04;
    g.gain.setValueAtTime(accent ? 0.14 : 0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(hp);
    hp.connect(g);
    g.connect(trackOut);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  function playBass(t, midi, dur) {
    const freq = mtof(midi);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.0035, t);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    const peakCut = intensity > 0 ? 1800 : 1250;
    flt.frequency.setValueAtTime(peakCut, t);
    flt.frequency.exponentialRampToValueAtTime(240, t + dur * 0.85);
    flt.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    o1.connect(flt); o2.connect(flt);
    flt.connect(g);
    g.connect(duckGain);
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
  }

  function playChord(t, notes, dur) {
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(intensity > 0 ? 2200 : 1400, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.09);
    g.gain.setValueAtTime(0.075, t + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    flt.connect(g);
    g.connect(duckGain);
    g.connect(reverbSend);

    notes.forEach((m) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(mtof(m), t);
      osc.detune.value = (Math.random() - 0.5) * 10;
      osc.connect(flt);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    });
  }

  function playLead(t, midi, dur, type = 'sawtooth') {
    const freq = mtof(midi);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = type;
    o2.type = type === 'triangle' ? 'sine' : 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.004, t);

    // Gentle LFO vibrato
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 5.5;
    lfoG.gain.value = freq * 0.006;
    lfo.connect(lfoG);
    lfoG.connect(o1.frequency);

    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(intensity > 0 ? 4800 : 3200, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.145, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    o1.connect(flt); o2.connect(flt);
    flt.connect(g);
    g.connect(trackOut);
    g.connect(delaySend);
    g.connect(reverbSend);

    o1.start(t); o2.start(t); lfo.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03); lfo.stop(t + dur + 0.03);
  }

  function playArp(t, midi, dur) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(mtof(midi), t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(intensity > 0 ? 0.085 : 0.055, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(trackOut);
    g.connect(delaySend);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // ---- LOOKAHEAD SCHEDULER ----
  function scheduleStep(step, t) {
    const tr = TRACKS[currentTrackKey] || TRACKS.lobby;
    const stepDur = (60 / tr.bpm) / 4; // 16th note
    const swingOffset = (step % 2 === 1) ? tr.swing * stepDur : 0;
    const st = t + swingOffset;

    const barStep = step % 16;
    const phraseStep = step % 32;
    const isSectionB = step >= 32;
    const chordIdx = Math.floor(phraseStep / 8) % tr.chords.length;
    const chord = tr.chords[chordIdx];

    if (tr.kick[barStep]) playKick(st);
    if (tr.snare[barStep]) playSnare(st);
    if (tr.hat[barStep]) playHat(st, barStep === 2 || barStep === 10 || barStep === 14);

    const bassNote = tr.bass[phraseStep];
    if (bassNote) playBass(st, bassNote, stepDur * 1.45);

    if (phraseStep % 8 === 0) {
      playChord(st, chord, stepDur * 7.8);
    }

    const leadArr = isSectionB ? tr.leadB : tr.leadA;
    const leadNote = leadArr[phraseStep];
    if (leadNote) {
      playLead(st, leadNote, stepDur * 1.9, tr.leadType);
    }

    // Shimmering 16th Arpeggiator during B-section or high intensity (Fever / Boss)
    if (isSectionB || intensity > 0) {
      const arpNote = chord[step % chord.length] + tr.arpOct;
      playArp(st, arpNote, stepDur * 0.85);
    }
  }

  function schedulerTick() {
    if (!ctx || !musicEnabled || document.hidden || lifecyclePaused) return;
    const tr = TRACKS[currentTrackKey] || TRACKS.lobby;
    const stepDur = (60 / tr.bpm) / 4;
    while (nextNoteTime < ctx.currentTime + 0.10) {
      scheduleStep(currentStep, nextNoteTime);
      nextNoteTime += stepDur;
      currentStep = (currentStep + 1) % 64;
    }
  }

  function startScheduler() {
    if (!ctx) return;
    if (schedTimer) clearInterval(schedTimer);
    nextNoteTime = ctx.currentTime + 0.05;
    schedTimer = setInterval(schedulerTick, 25);
  }

  function stopScheduler() {
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  function setTrack(key, force = false) {
    if (!TRACKS[key]) key = 'lobby';
    if (!force && jukeboxLock !== 'auto') key = jukeboxLock;
    if (currentTrackKey !== key) {
      currentTrackKey = key;
      restartMusic(); // eski parça kesin durur, yenisi baştan başlar
    }
    updateAudioUI();
  }

  // Menü <-> oyun geçişi: önceki müzik HER ZAMAN 0 gecikmeyle kesilir (aynı parça veya jukebox kilidi olsa bile),
  // yeni bağlamın kazancı anında uygulanır. Müzik kapalıysa hiçbir melodi üretilmez.
  function enterContext(kind, key) {
    musicContext = kind === 'game' ? 'game' : 'menu';
    let k = TRACKS[key] ? key : 'lobby';
    if (jukeboxLock !== 'auto') k = jukeboxLock;
    currentTrackKey = k;
    if (ctx && contextGain) {
      const t = ctx.currentTime;
      contextGain.gain.cancelScheduledValues(t);
      contextGain.gain.setValueAtTime(musicContext === 'game' ? GAME_MUSIC_LEVEL : 1, t);
    }
    restartMusic();
    updateAudioUI();
  }

  function setJukebox(mode) {
    jukeboxLock = mode;
    if (mode === 'auto') {
      const activeMode = (typeof state !== 'undefined' && state.currentTab === 'game' && state.lastMode) ? state.lastMode : 'lobby';
      setTrack(activeMode, true);
    } else {
      setTrack(mode, true);
    }
    updateAudioUI();
  }

  function setIntensity(val) {
    intensity = val ? 1 : 0;
  }

  function toggleMusic(forceState) {
    init();
    musicEnabled = (typeof forceState === 'boolean') ? forceState : !musicEnabled;
    if (ctx && musicGain) {
      musicGain.gain.setTargetAtTime(musicEnabled ? musicVol * 0.68 : 0, ctx.currentTime, 0.05);
    }
    if (musicEnabled) {
      if (ctx && ctx.state === 'suspended' && !lifecyclePaused) ctx.resume();
      restartMusic();
    } else {
      stopScheduler();
      killSession();   // kapatınca akor/reverb kuyrukları da hemen susar
      if (ctx) buildSession();
    }
    updateAudioUI();
  }

  function toggleReverb() {
    init();
    reverbEnabled = !reverbEnabled;
    if (ctx) {
      reverbSend.gain.setTargetAtTime(reverbEnabled ? 0.34 : 0, ctx.currentTime, 0.05);
      delaySend.gain.setTargetAtTime(reverbEnabled ? 0.28 : 0, ctx.currentTime, 0.05);
    }
    updateAudioUI();
  }

  function setMusicVol(v) {
    musicVol = Math.max(0, Math.min(1, v));
    if (ctx && musicGain && musicEnabled) {
      musicGain.gain.setTargetAtTime(musicVol * 0.68, ctx.currentTime, 0.03);
    }
  }

  function setSfxVol(v) {
    sfxVol = Math.max(0, Math.min(1, v));
    if (ctx && sfxGain) {
      sfxGain.gain.setTargetAtTime(sfxVol * 0.85, ctx.currentTime, 0.03);
    }
  }

  // ---- CRISP SYNTHESIZED SFX ----
  function sfx(name, opts = {}) {
    if (!sfxEnabled) return;
    if (!initialized) init();
    if (!ctx || sfxVol <= 0.01 || lifecyclePaused) return;
    const t = ctx.currentTime;
    const P = Math.max(0.5, Math.min(2.5, opts.pitch || 1)); // kombo: ton yükselir
    // Ducking: efekt çalarken müzik anlık kısılır, ~0.3 sn'de geri gelir
    if (duckBus && musicEnabled) {
      duckBus.gain.cancelScheduledValues(t);
      duckBus.gain.setTargetAtTime(DUCK_LEVEL, t, 0.006);
      duckBus.gain.setTargetAtTime(1, t + 0.09, 0.12);
      duckCount++;
    }
    const tone = (type, f1, f2, dur, gain = 0.28, delay = 0) => {
      f1 *= P; f2 *= P;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, t + delay);
      if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + delay + dur);
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(gain, t + delay + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
      o.connect(g); g.connect(sfxGain);
      o.start(t + delay); o.stop(t + delay + dur + 0.02);
    };
    const burst = (dur, freq, gain = 0.3) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuffer;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq * P;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(f); f.connect(g); g.connect(sfxGain);
      s.start(t); s.stop(t + dur + 0.02);
    };

    switch (name) {
      case 'click': tone('sine', 680, 920, 0.055, 0.14); break;
      case 'jump': tone('triangle', 260, 620, 0.13, 0.24); break;
      case 'doubleJump': tone('sine', 420, 880, 0.12, 0.24); tone('triangle', 620, 1180, 0.11, 0.18, 0.05); break;
      case 'dash': burst(0.11, 2400, 0.22); tone('sawtooth', 520, 180, 0.12, 0.16); break;
      case 'coin': tone('sine', 988, 988, 0.07, 0.22); tone('sine', 1319, 1319, 0.16, 0.24, 0.06); break;
      case 'hit': burst(0.12, 1200, 0.34); tone('sawtooth', 170, 55, 0.13, 0.3); break;
      case 'parry': tone('square', 880, 1760, 0.14, 0.24); tone('sine', 1320, 2640, 0.22, 0.22, 0.04); break;
      case 'laser': tone('sawtooth', 1200, 260, 0.14, 0.2); break;
      case 'ulti':
        [330, 440, 554, 659, 880].forEach((f, i) => tone('sawtooth', f, f * 1.05, 0.26, 0.18, i * 0.045));
        break;
      case 'stretch': tone('triangle', 180, 240, 0.06, 0.12); break;
      case 'launch': tone('triangle', 220, 740, 0.16, 0.28); break;
      case 'tnt': burst(0.42, 620, 0.5); tone('sawtooth', 120, 28, 0.38, 0.4); break;
      // Faz 3: kombo / güçlendirme / rekor / ateş dalgası / kalkan
      case 'combo': tone('sine', 660, 990, 0.08, 0.2); tone('triangle', 990, 1320, 0.06, 0.12, 0.03); break;
      case 'powerup': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f * 1.01, 0.09, 0.2, i * 0.05)); break;
      case 'record': [784, 988, 1175, 1568].forEach((f, i) => tone('square', f, f, 0.12, 0.16, i * 0.07)); tone('sine', 1568, 2093, 0.3, 0.14, 0.28); break;
      case 'fever': tone('sawtooth', 220, 880, 0.35, 0.2); tone('sine', 880, 1760, 0.25, 0.16, 0.12); break;
      case 'shield': burst(0.08, 3200, 0.18); tone('square', 440, 880, 0.12, 0.2); break;
      case 'fusion':
        [261, 329, 392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.32, 0.2, i * 0.07));
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.24, 0.24, i * 0.08));
        break;
      case 'lose':
        [392, 349, 311, 261].forEach((f, i) => tone('sawtooth', f, f * 0.95, 0.22, 0.18, i * 0.1));
        break;
    }
  }

  function updateAudioUI() {
    const tr = TRACKS[currentTrackKey] || TRACKS.lobby;
    const badge = document.getElementById('hudTrackBadge');
    const eq = document.getElementById('miniEq');
    const playBtn = document.getElementById('mixerPlayBtn');
    const revBtn = document.getElementById('mixerReverbBtn');
    if (badge) badge.textContent = tr.name;
    if (eq) eq.classList.toggle('eq-playing', initialized && musicEnabled);
    if (playBtn) {
      playBtn.textContent = musicEnabled ? '🎵 Müzik: AÇIK' : '🎵 Müzik: KAPALI';
      playBtn.classList.toggle('opacity-50', !musicEnabled);
      playBtn.setAttribute('aria-pressed', String(musicEnabled));
    }
    const sfxBtn = document.getElementById('mixerSfxBtn');
    if (sfxBtn) {
      sfxBtn.textContent = sfxEnabled ? '🔊 Efektler: AÇIK' : '🔇 Efektler: KAPALI';
      sfxBtn.classList.toggle('opacity-50', !sfxEnabled);
      sfxBtn.setAttribute('aria-pressed', String(sfxEnabled));
    }
    if (revBtn) {
      revBtn.textContent = reverbEnabled ? '✨ Reverb & Eko: AÇIK' : '✨ Reverb & Eko: KAPALI';
      revBtn.classList.toggle('opacity-50', !reverbEnabled);
    }
    document.querySelectorAll('.jb-btn').forEach((b) => {
      const active = b.dataset.track === jukeboxLock;
      b.className = `jb-btn text-left px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center justify-between ${
        active ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200' : 'bg-slate-900/80 border-white/10 text-slate-300'
      }`;
    });
  }

  // Tercihler (AudioManager localStorage'dan verir): ses bağlamı oluşturmadan uygulanır
  function configure(opts = {}) {
    if (typeof opts.music === 'boolean' && !initialized) musicEnabled = opts.music;
    if (typeof opts.sfx === 'boolean') sfxEnabled = opts.sfx;
    updateAudioUI();
  }
  // Uygulama arka plana gidince / ekran kilitlenince: tüm ses saati dondurulur (müzik + SFX)
  function suspendAll() {
    lifecyclePaused = true;
    if (ctx && ctx.state === 'running') ctx.suspend();
  }
  // Geri dönünce: saat kaldığı yerden devam eder; planlanmış notalar aynı noktadan çalar
  function resumeAll() {
    if (!lifecyclePaused) return;
    lifecyclePaused = false;
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().then(() => { if (nextNoteTime < ctx.currentTime) nextNoteTime = ctx.currentTime + 0.05; });
    }
  }
  function getState() {
    return { initialized, musicEnabled, sfxEnabled, track: currentTrackKey, ctxState: ctx ? ctx.state : 'none',
      scheduling: !!schedTimer, sessionCount: session ? 1 : 0, lifecyclePaused, musicContext,
      contextGain: contextGain ? +contextGain.gain.value.toFixed(3) : null, duckGain: duckBus ? +duckBus.gain.value.toFixed(3) : null,
      musicGain: musicGain ? +musicGain.gain.value.toFixed(3) : null, sfxGain: sfxGain ? +sfxGain.gain.value.toFixed(3) : null,
      killedSessions, duckCount };
  }

  /** v1.8.0: sürekli sesler (Apex motor sesi) için efekt veri yolu. Efektler kapalı / arka planda ise null. */
  function bus() {
    if (!sfxEnabled || !ctx || !sfxGain || lifecyclePaused || sfxVol <= 0.01 || ctx.state !== 'running') return null;
    return { ctx, out: sfxGain, noise: noiseBuffer };
  }
  return { init, setTrack, setJukebox, setIntensity, enterContext, toggleMusic, toggleReverb, setMusicVol, setSfxVol, sfx, updateAudioUI,
    configure, suspendAll, resumeAll, getState, bus };
})();
// İlk etkileşimde ses bağlamının açılması core/audio-manager.js içindedir (tercihler önce uygulanır).
export function setAudioMixerOpen(open) {
  const panel = document.getElementById('audioMixerPanel');
  if (!panel) return;
  panel.classList.toggle('hidden', !open);
  document.getElementById('mixerToggleBtn')?.setAttribute('aria-expanded', String(open));
}
export function isAudioMixerOpen() {
  const panel = document.getElementById('audioMixerPanel');
  return !!panel && !panel.classList.contains('hidden');
}
export function closeAudioMixer() { setAudioMixerOpen(false); }
// Panel açıkken dışına dokununca veya ESC'ye basınca kapanır
document.addEventListener('pointerdown', (e) => {
  if (!isAudioMixerOpen()) return;
  if (e.target.closest('#audioMixerPanel, #mixerToggleBtn')) return; // açma butonu kendi toggle'ını yapar
  closeAudioMixer();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isAudioMixerOpen()) closeAudioMixer();
});
