/* SnapArcade AI — core/audio.js
 * Ses motoru (SoundEngine): Web Audio bağlamı, Müzik / Motor / Efekt veriyolları, yumuşak kompresör + tavan sınırlayıcı,
 * SFX (ses başına bekleme süresi, pentatonik toplama), yaşam döngüsü sönümü ve #audioMixerPanel kontrolü.
 * Müzik üretimi/oynatma: core/music.js (prosedürel ambiyans veya ileride yerel .ogg/.mp3).
 */
import { state } from './state.js';
import { MUSIC_TRACKS, createMusicPlayer } from './music.js';

export const SoundEngine = (() => {
  /* v2.0.0 SES MİKSİ (kulak yormayan, kontrol edilebilir)
     müzik oynatıcı -> musicGain (Müzik %) -> contextGain (menü 1 / oyun: Kapalı 0 · Kısık 0.55 · Normal 1) -> duckBus ─┐
     motor sesi     -> engineIn (lowpass 2.4 kHz) -> engineGain (Motor %) ───────────────────────────────────────────┼─> glue (yumuşak
     efektler       -> sfxIn (lowpass 4.5 kHz) -> sfxGain (Efekt %) ─────────────────────────────────────────────────┘   kompresör)
     glue -> masterGain 0.9 -> limiter (-3 dBFS tavan) -> lifeGain (arka plan/reklam yumuşak sönüm) -> hoparlör
     Varsayılan: Müzik %15, Motor %35, Efekt %55; oyun içi müzik "Kısık" (%45 kısılır). */
  let ctx = null;
  let glue = null, masterGain = null, limiter = null, lifeGain = null;
  let musicGain = null, sfxGain = null, engineGain = null, sfxIn = null, engineIn = null;
  let contextGain = null, duckBus = null;
  let noiseBuffer = null, irBuffer = null, player = null;
  let duckCount = 0;
  let sfxEnabled = true, musicEnabled = true, engineEnabled = true, reverbEnabled = true;
  let lifecyclePaused = false, suspendTimer = null;
  let musicContext = 'menu';
  let musicVol = 0.15, sfxVol = 0.55, engineVol = 0.35;
  let gameMusic = 'low';   // 'off' | 'low' | 'normal'
  const GAME_MUSIC = { off: 0, low: 0.55, normal: 1 };
  const DUCK_LEVEL = 0.6;  // kısa efektte müzik anlık %60'a iner (eski %50; daha az pompalama)
  const musicHold = new Set(); // 'life' | 'game': herhangi biri varken müzik yumuşakça susar
  let initialized = false;
  let jukeboxLock = 'auto';
  let currentTrackKey = 'lobby';
  let intensity = 0;
  // SFX: ses başına bekleme süresi (aynı ses ~70–120 ms içinde üst üste patlamaz) + pentatonik toplama zinciri
  const COOLDOWN = { click: 0.07, coin: 0.07, hit: 0.1, tnt: 0.12, combo: 0.08, default: 0.09 };
  const lastAt = Object.create(null);
  const sfxStats = { played: 0, skipped: 0, byName: Object.create(null) };
  const PENTA = [79, 81, 83, 86, 88, 91, 93, 95];   // G majör pentatonik (G5 ... B6)
  let coinIdx = 0, coinAt = -9;

  function createReverbIR(audioCtx, duration = 1.6, decay = 3) {
    const rate = audioCtx.sampleRate, length = Math.floor(rate * duration);
    const ir = audioCtx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay) * 0.5;
    }
    return ir;
  }
  function createNoiseBuffer(audioCtx) {
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.6, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  const vMusic = () => (musicEnabled ? musicVol : 0);
  const vSfx = () => (sfxEnabled ? sfxVol : 0);
  const vEngine = () => (engineEnabled ? engineVol : 0);
  const vContext = () => (musicContext === 'game' ? GAME_MUSIC[gameMusic] : 1);

  function init() {
    if (initialized) {
      if (ctx && ctx.state === 'suspended' && !lifecyclePaused) ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // yumuşak "yapıştırıcı" kompresör: ani çakışmaları törpüler
    glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 3; glue.attack.value = 0.01; glue.release.value = 0.25;
    masterGain = ctx.createGain(); masterGain.gain.value = 0.9;
    // tavan sınırlayıcı: kırpmayı (clipping) önler
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.12;
    lifeGain = ctx.createGain(); lifeGain.gain.value = 1;
    musicGain = ctx.createGain(); musicGain.gain.value = vMusic();
    contextGain = ctx.createGain(); contextGain.gain.value = vContext();
    duckBus = ctx.createGain(); duckBus.gain.value = 1;
    sfxIn = ctx.createBiquadFilter(); sfxIn.type = 'lowpass'; sfxIn.frequency.value = 4500; sfxIn.Q.value = 0.5;
    sfxGain = ctx.createGain(); sfxGain.gain.value = vSfx();
    engineIn = ctx.createBiquadFilter(); engineIn.type = 'lowpass'; engineIn.frequency.value = 2400; engineIn.Q.value = 0.4;
    engineGain = ctx.createGain(); engineGain.gain.value = vEngine();
    musicGain.connect(contextGain); contextGain.connect(duckBus); duckBus.connect(glue);
    sfxIn.connect(sfxGain); sfxGain.connect(glue);
    engineIn.connect(engineGain); engineGain.connect(glue);
    glue.connect(masterGain); masterGain.connect(limiter); limiter.connect(lifeGain); lifeGain.connect(ctx.destination);
    irBuffer = createReverbIR(ctx);
    noiseBuffer = createNoiseBuffer(ctx);
    player = createMusicPlayer({ ctx, out: musicGain, ir: irBuffer, enabled: () => musicEnabled, live: () => !lifecyclePaused && !document.hidden, reverb: () => reverbEnabled });
    initialized = true;
    if (musicEnabled) player.play(currentTrackKey);
    if (musicHold.size) player.pause(0.01);
    updateAudioUI();
  }
  // Yumuşak seviye geçişi; 0'a inerken doğrusal rampa (tam sessizlik, asimptotik "neredeyse sıfır" kalmaz)
  const ramp = (param, v, tc = 0.05) => {
    if (!ctx || !param) return;
    const t = ctx.currentTime;
    param.cancelScheduledValues(t);
    if (v <= 0) { param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(0, t + Math.max(0.03, tc * 2)); }
    else param.setTargetAtTime(v, t, tc);
  };

  function restartMusic() {
    if (!ctx || !player) return;
    if (musicEnabled) { player.play(currentTrackKey); if (musicHold.size) player.pause(0.01); } else player.stop();
  }
  function setTrack(key, force = false) {
    if (!MUSIC_TRACKS[key]) key = 'lobby';
    if (!force && jukeboxLock !== 'auto') key = jukeboxLock;
    if (currentTrackKey !== key) { currentTrackKey = key; restartMusic(); }
    updateAudioUI();
  }
  // Menü <-> oyun geçişi: önceki müzik hemen (kısa rampa) kesilir, yeni bağlamın kazancı anında uygulanır.
  function enterContext(kind, key) {
    musicContext = kind === 'game' ? 'game' : 'menu';
    musicHold.delete('game');
    let k = MUSIC_TRACKS[key] ? key : 'lobby';
    if (jukeboxLock !== 'auto') k = jukeboxLock;
    currentTrackKey = k;
    if (ctx && contextGain) { contextGain.gain.cancelScheduledValues(ctx.currentTime); contextGain.gain.setValueAtTime(vContext(), ctx.currentTime); }
    restartMusic();
    updateAudioUI();
  }
  function setJukebox(mode) {
    jukeboxLock = mode;
    if (mode === 'auto') {
      const activeMode = (typeof state !== 'undefined' && state.currentTab === 'game' && state.lastMode) ? state.lastMode : 'lobby';
      setTrack(activeMode, true);
    } else setTrack(mode, true);
    updateAudioUI();
  }
  function setIntensity(val) { intensity = val ? 1 : 0; if (player) player.setIntensity(intensity); }
  function toggleMusic(forceState) {
    init();
    musicEnabled = (typeof forceState === 'boolean') ? forceState : !musicEnabled;
    ramp(musicGain && musicGain.gain, vMusic(), 0.05);
    if (musicEnabled) {
      if (ctx && ctx.state === 'suspended' && !lifecyclePaused) ctx.resume();
      restartMusic();
    } else if (player) player.stop(0.15);
    updateAudioUI();
  }
  function toggleReverb() {
    init();
    reverbEnabled = !reverbEnabled;
    if (player) player.setReverb(reverbEnabled);
    updateAudioUI();
  }
  const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
  function setMusicVol(v) { musicVol = clamp01(v); ramp(musicGain && musicGain.gain, vMusic(), 0.04); }
  function setSfxVol(v) { sfxVol = clamp01(v); ramp(sfxGain && sfxGain.gain, vSfx(), 0.04); }
  function setEngineVol(v) { engineVol = clamp01(v); ramp(engineGain && engineGain.gain, vEngine(), 0.04); }
  function setEngineOn(on) { engineEnabled = !!on; ramp(engineGain && engineGain.gain, vEngine(), 0.04); }
  /** Oyun içi müzik: 'off' (kapalı) | 'low' (kısık, %45 azaltılmış) | 'normal'. */
  function setGameMusic(mode) {
    gameMusic = GAME_MUSIC[mode] !== undefined ? mode : 'low';
    ramp(contextGain && contextGain.gain, vContext(), 0.12);
    updateAudioUI();
  }
  /** Müziği yumuşakça sustur / geri getir (oyun duraklatma 'game', arka plan/reklam 'life'). */
  function holdMusic(reason, fade = 0.25) {
    const had = musicHold.size > 0;
    musicHold.add(reason);
    if (!had && player) player.pause(fade);
  }
  function releaseMusic(reason, fade = 0.5) {
    if (!musicHold.delete(reason)) return;
    if (!musicHold.size && player) { player.resync(); player.resume(fade); }
  }

  // ---- YUMUŞAK EFEKTLER (SFX) ----
  function sfx(name, opts = {}) {
    if (!sfxEnabled) return false;
    if (!initialized) init();
    if (!ctx || sfxVol <= 0.01 || lifecyclePaused) return false;
    const t = ctx.currentTime;
    const cd = COOLDOWN[name] ?? COOLDOWN.default;
    if (lastAt[name] !== undefined && t - lastAt[name] < cd) { sfxStats.skipped++; return false; }
    lastAt[name] = t;
    sfxStats.played++; sfxStats.byName[name] = (sfxStats.byName[name] || 0) + 1;
    const P = Math.max(0.5, Math.min(2.5, opts.pitch || 1));
    if (duckBus && musicEnabled && name !== 'click') {
      duckBus.gain.cancelScheduledValues(t);
      duckBus.gain.setTargetAtTime(DUCK_LEVEL, t, 0.01);
      duckBus.gain.setTargetAtTime(1, t + 0.1, 0.14);
      duckCount++;
    }
    // ton: kare dalga yok; testere yalnızca kendi low-pass'iyle (tiz kırılma yok); yumuşak atak/sönüm
    const tone = (type, f1, f2, dur, gain = 0.2, delay = 0) => {
      f1 *= P; f2 *= P;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type === 'square' ? 'triangle' : type;
      o.frequency.setValueAtTime(f1, t + delay);
      if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + delay + dur);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(gain, t + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      if (o.type === 'sawtooth') {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(2200, Math.max(f1, f2) * 2.5); f.Q.value = 0.5;
        o.connect(f); f.connect(g);
      } else o.connect(g);
      g.connect(sfxIn);
      o.start(t + delay); o.stop(t + delay + dur + 0.03);
    };
    const burst = (dur, freq, gain = 0.2) => {
      const s = ctx.createBufferSource(); s.buffer = noiseBuffer;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(2400, freq * P); f.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(sfxIn);
      s.start(t); s.stop(t + dur + 0.03);
    };
    const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
    switch (name) {
      case 'click': tone('sine', 620, 820, 0.05, 0.08); break;
      case 'jump': tone('triangle', 260, 560, 0.13, 0.17); break;
      case 'doubleJump': tone('sine', 420, 820, 0.12, 0.16); tone('triangle', 620, 1040, 0.11, 0.1, 0.05); break;
      case 'dash': burst(0.1, 1600, 0.12); tone('sine', 480, 200, 0.12, 0.12); break;
      case 'coin': {
        // ardışık toplama: yumuşak, hafifçe yükselen pentatonik çan (0.7 sn ara verince başa döner)
        coinIdx = t - coinAt < 0.7 ? Math.min(PENTA.length - 1, coinIdx + 1) : 0; coinAt = t;
        const f = mf(PENTA[coinIdx]) / P;
        tone('sine', f, f, 0.18, 0.15); tone('sine', f * 2, f * 2, 0.1, 0.03, 0.005);
        break;
      }
      case 'hit': burst(0.11, 900, 0.18); tone('triangle', 170, 62, 0.14, 0.2); break;
      case 'parry': tone('triangle', 880, 1320, 0.12, 0.14); tone('sine', 1320, 1760, 0.18, 0.1, 0.04); break;
      case 'laser': tone('triangle', 980, 320, 0.13, 0.12); break;
      case 'ulti': [330, 440, 554, 659, 880].forEach((f, i) => tone('triangle', f, f * 1.03, 0.26, 0.11, i * 0.05)); break;
      case 'stretch': tone('triangle', 180, 240, 0.06, 0.09); break;
      case 'launch': tone('triangle', 220, 660, 0.16, 0.18); break;
      case 'tnt': burst(0.42, 520, 0.32); tone('sine', 110, 32, 0.38, 0.28); break;
      case 'combo': tone('sine', 660, 990, 0.08, 0.13); tone('triangle', 990, 1320, 0.06, 0.07, 0.03); break;
      case 'powerup': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.1, 0.13, i * 0.05)); break;
      case 'record': [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.13, 0.11, i * 0.07)); tone('sine', 1568, 2093, 0.3, 0.08, 0.28); break;
      case 'fever': tone('triangle', 220, 660, 0.35, 0.13); tone('sine', 660, 1320, 0.25, 0.09, 0.12); break;
      case 'shield': burst(0.08, 2200, 0.08); tone('triangle', 440, 880, 0.12, 0.13); break;
      case 'fusion': [261, 329, 392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.32, 0.12, i * 0.07)); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.26, 0.16, i * 0.08)); break;
      case 'lose': [392, 349, 311, 261].forEach((f, i) => tone('triangle', f, f * 0.97, 0.24, 0.13, i * 0.1)); break;
      default: sfxStats.played--; return false;
    }
    return true;
  }

  function updateAudioUI() {
    const tr = MUSIC_TRACKS[currentTrackKey] || MUSIC_TRACKS.lobby;
    const badge = document.getElementById('hudTrackBadge');
    const eq = document.getElementById('miniEq');
    const playBtn = document.getElementById('mixerPlayBtn');
    const revBtn = document.getElementById('mixerReverbBtn');
    if (badge) badge.textContent = tr.name;
    if (eq) eq.classList.toggle('eq-playing', initialized && musicEnabled);
    if (playBtn) {
      playBtn.textContent = musicEnabled ? '{i:gi-music} Müzik: AÇIK' : '{i:gi-music} Müzik: KAPALI';
      playBtn.classList.toggle('opacity-50', !musicEnabled);
      playBtn.setAttribute('aria-pressed', String(musicEnabled));
    }
    const sfxBtn = document.getElementById('mixerSfxBtn');
    if (sfxBtn) {
      sfxBtn.textContent = sfxEnabled ? '{i:gi-speaker} Efektler: AÇIK' : '{i:gi-speaker-off} Efektler: KAPALI';
      sfxBtn.classList.toggle('opacity-50', !sfxEnabled);
      sfxBtn.setAttribute('aria-pressed', String(sfxEnabled));
    }
    if (revBtn) {
      revBtn.textContent = reverbEnabled ? '{i:sparkles} Reverb: AÇIK' : '{i:sparkles} Reverb: KAPALI';
      revBtn.classList.toggle('opacity-50', !reverbEnabled);
    }
    document.querySelectorAll('.jb-btn').forEach((b) => {
      const active = b.dataset.track === jukeboxLock;
      b.className = `jb-btn text-left px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center justify-between ${
        active ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200' : 'bg-slate-900/80 border-white/10 text-slate-300'
      }`;
    });
  }

  // Tercihler (AudioManager verir): ses bağlamı oluşturmadan da uygulanır
  function configure(opts = {}) {
    if (typeof opts.music === 'boolean' && !initialized) musicEnabled = opts.music;
    if (typeof opts.sfx === 'boolean') { sfxEnabled = opts.sfx; ramp(sfxGain && sfxGain.gain, vSfx(), 0.04); }
    if (typeof opts.engine === 'boolean') setEngineOn(opts.engine);
    if (opts.musicVol !== undefined) setMusicVol(opts.musicVol);
    if (opts.sfxVol !== undefined) setSfxVol(opts.sfxVol);
    if (opts.engineVol !== undefined) setEngineVol(opts.engineVol);
    if (opts.gameMusic) setGameMusic(opts.gameMusic);
    updateAudioUI();
  }
  // Arka plan / ekran kilidi / reklam: 25 ms'lik rampa ile sus, sonra ses saati dondurulur (tık sesi yok)
  function suspendAll() {
    if (lifecyclePaused) return;
    lifecyclePaused = true;
    holdMusic('life', 0.025);
    if (!ctx) return;
    const t = ctx.currentTime;
    lifeGain.gain.cancelScheduledValues(t); lifeGain.gain.setValueAtTime(lifeGain.gain.value, t); lifeGain.gain.linearRampToValueAtTime(0, t + 0.025);
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { if (lifecyclePaused && ctx.state === 'running') ctx.suspend(); }, 28);
  }
  function resumeAll() {
    if (!lifecyclePaused) return;
    lifecyclePaused = false;
    clearTimeout(suspendTimer);
    if (!ctx) { musicHold.delete('life'); return; }
    const back = () => {
      if (lifecyclePaused) return;
      const t = ctx.currentTime;
      lifeGain.gain.cancelScheduledValues(t); lifeGain.gain.setValueAtTime(0, t); lifeGain.gain.linearRampToValueAtTime(1, t + 0.3);
      releaseMusic('life', 0.6);
    };
    if (ctx.state === 'suspended') ctx.resume().then(back); else back();
  }
  function getState() {
    const m = player ? player.debug() : { scheduling: false, sessionCount: 0, killedSessions: 0 };
    const v = (n) => (n ? +n.gain.value.toFixed(3) : null);
    return { initialized, musicEnabled, sfxEnabled, engineEnabled, track: currentTrackKey, ctxState: ctx ? ctx.state : 'none',
      scheduling: m.scheduling, sessionCount: m.sessionCount, lifecyclePaused, musicContext, gameMusic,
      contextGain: v(contextGain), duckGain: v(duckBus), musicGain: v(musicGain), sfxGain: v(sfxGain), engineGain: v(engineGain), lifeGain: v(lifeGain),
      vols: { music: musicVol, engine: engineVol, sfx: sfxVol }, musicHold: [...musicHold],
      killedSessions: m.killedSessions, duckCount, sfx: { played: sfxStats.played, skipped: sfxStats.skipped, coinIdx, coinMidi: PENTA[coinIdx] }, music: m,
      limiter: limiter ? { threshold: limiter.threshold.value, ratio: limiter.ratio.value } : null };
  }
  /** Sürekli sesler için efekt veri yolu (sürüş efektleri). Efektler kapalı / arka planda ise null. */
  function bus() {
    if (!sfxEnabled || !ctx || !sfxIn || lifecyclePaused || sfxVol <= 0.01 || ctx.state !== 'running') return null;
    return { ctx, out: sfxIn, noise: noiseBuffer };
  }
  /** v2.0.0: motor sesi veri yolu (Motor kanalı). Motor kapalı / %0 / arka planda ise null. */
  function engineBus() {
    if (!engineEnabled || !ctx || !engineIn || lifecyclePaused || engineVol <= 0.01 || ctx.state !== 'running') return null;
    return { ctx, out: engineIn, noise: noiseBuffer };
  }
  /** Test: sınırlayıcı çıkışındaki tepe/RMS seviyesi (kırpma denetimi). */
  function meter(ms = 800) {
    if (!ctx) return Promise.resolve({ peak: 0, rms: 0 });
    const an = ctx.createAnalyser(); an.fftSize = 2048;
    lifeGain.connect(an);
    const buf = new Float32Array(an.fftSize);
    let peak = 0, sum = 0, n = 0;
    return new Promise((res) => {
      const iv = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > peak) peak = a; sum += a * a; n++; }
      }, 15);
      setTimeout(() => { clearInterval(iv); try { lifeGain.disconnect(an); } catch (e) { /* yut */ } res({ peak: +peak.toFixed(4), rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(4) }); }, ms);
    });
  }
  return { init, setTrack, setJukebox, setIntensity, enterContext, toggleMusic, toggleReverb, setMusicVol, setSfxVol, setEngineVol, setEngineOn,
    setGameMusic, holdMusic, releaseMusic, sfx, updateAudioUI, configure, suspendAll, resumeAll, getState, bus, engineBus, meter,
    tracks: () => MUSIC_TRACKS };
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
