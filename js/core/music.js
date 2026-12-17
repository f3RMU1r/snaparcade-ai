/* SnapArcade AI — core/music.js (v2.0.0)
 * Müzik oynatma katmanı: SoundEngine müziği YALNIZCA buradan çalar/durdurur. İki arka uç aynı arayüzü kullanır:
 *   1) Prosedürel (varsayılan): yumuşak, yorucu olmayan ambiyans döngüleri — low-pass (700–1200 Hz) süzülmüş
 *      sıcak sine/triangle akor pedleri, yumuşak sine bas, seyrek pentatonik çan notaları, isteğe bağlı çok hafif
 *      vuruş. Kare dalga, süzülmemiş testere, hi-hat ve kısa ısrarcı lead döngüsü YOK.
 *   2) Dosya: MUSIC_FILES'a bir parça için yol yazılırsa (ör. { lobby: 'audio/lobby.ogg' }) o parça yerel
 *      .ogg/.mp3 dosyasından döngüyle çalar (HTMLAudioElement -> MediaElementSource -> aynı müzik veriyolu).
 * Arayüz: play(key) • stop(fade) • pause(fade) • resume(fade) • setIntensity(0|1) • debug()
 * Her parça kendi "oturum" kazancından geçer; durdurma/duraklatma kazancı yumuşakça (rampa) indirir, ardından
 * zamanlayıcı durur ve oturum düğümlerinin bağlantısı koparılır (takılı düğüm kalmaz). Her nota planlanırken
 * stop() zamanı da planlanır; en uzun nota ~4 sn'dir.
 */

/** İleride gerçek müzik dosyasına geçiş: parça anahtarı -> göreli yol. Boşsa prosedürel motor çalar. */
export const MUSIC_FILES = {};

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* Parçalar: 64 adım (16'lık) = 4 ölçü; her ölçüde bir akor. bell: 64 adımlık seyrek çan dizisi (0 = sus).
   cut: pedlerin low-pass kesimi (Hz), pulse: ölçü başı çok hafif "kalp atışı" vuruşu (0 = yok). */
export const MUSIC_TRACKS = {
  lobby: {
    name: 'Gece Esintisi', bpm: 76, pad: 'sine', cut: 900, pulse: 0,
    chords: [[57, 60, 64, 71], [53, 57, 60, 64], [48, 55, 59, 64], [55, 59, 62, 66]],
    bass: [45, 41, 36, 43],
    bell: [76, 0, 0, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 79, 0, 0, 0, 0, 0, 76, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0, 69, 0, 0, 0, 0, 0, 0, 0]
  },
  platformer: {
    name: 'Bulut Adımları', bpm: 88, pad: 'triangle', cut: 1000, pulse: 0.5,
    chords: [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]],
    bass: [36, 43, 45, 41],
    bell: [72, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0, 79, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0, 0, 0, 79, 0, 0, 0, 0, 0,
      76, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0, 0, 0, 77, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0]
  },
  arena: {
    name: 'Siber Nabız', bpm: 92, pad: 'triangle', cut: 850, pulse: 0.7,
    chords: [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]],
    bass: [38, 34, 36, 33],
    bell: [74, 0, 0, 0, 0, 0, 0, 0, 77, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0,
      69, 0, 0, 0, 0, 0, 72, 0, 0, 0, 0, 0, 0, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0]
  },
  sky: {
    name: 'Yıldız Süzülüşü', bpm: 80, pad: 'sine', cut: 1150, pulse: 0,
    chords: [[48, 55, 60, 63], [44, 51, 56, 60], [51, 58, 63, 67], [46, 53, 58, 62]],
    bass: [36, 32, 39, 34],
    bell: [75, 0, 0, 0, 0, 0, 0, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 82, 0, 0, 0, 0, 0, 0, 0,
      79, 0, 0, 0, 0, 0, 0, 0, 75, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 77, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  },
  smash: {
    name: 'Ahşap Ritim', bpm: 90, pad: 'triangle', cut: 950, pulse: 0.55,
    chords: [[55, 59, 62, 65], [48, 52, 55, 60], [55, 59, 62, 67], [50, 54, 57, 62]],
    bass: [43, 36, 43, 38],
    bell: [79, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0, 0, 0, 72, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      79, 0, 0, 0, 0, 0, 0, 0, 81, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  },
  apex: {
    name: 'Toz Yolu', bpm: 84, pad: 'triangle', cut: 800, pulse: 0.6,
    chords: [[52, 59, 64, 67], [48, 55, 60, 64], [55, 62, 67, 71], [50, 57, 62, 66]],
    bass: [40, 36, 43, 38],
    bell: [76, 0, 0, 0, 0, 0, 0, 0, 79, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 0, 0,
      71, 0, 0, 0, 0, 0, 0, 0, 0, 0, 74, 0, 0, 0, 0, 0, 76, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }
};
export const MUSIC_WAVES = ['sine', 'triangle'];   // test: müzikte yalnızca yumuşak dalga formları

/**
 * env: { ctx, out: müzik veriyolu (AudioNode), ir: reverb tamponu, enabled: () => bool, live: () => bool }
 * live(): yaşam döngüsü (arka plan / reklam) zamanlayıcıyı durdurur.
 */
export function createMusicPlayer(env) {
  const { ctx } = env;
  let key = 'lobby', sess = null, timer = null, step = 0, nextT = 0, intensity = 0, paused = false;
  let killed = 0, fileEl = null;
  const stats = { notes: 0, oscStarted: 0, sessions: 0, maxNoteSec: 0 };

  function buildSession() {
    const out = ctx.createGain(); out.gain.value = 0; out.connect(env.out);
    const duck = ctx.createGain(); duck.gain.value = 1; duck.connect(out);           // hafif nabız ducking (yalnız ped/bas)
    const rev = ctx.createConvolver(); rev.buffer = env.ir;
    const rSend = ctx.createGain(); rSend.gain.value = env.reverb() ? 0.22 : 0;
    const rCut = ctx.createBiquadFilter(); rCut.type = 'lowpass'; rCut.frequency.value = 1600; // reverb kuyruğu da tiz olmasın
    rSend.connect(rev); rev.connect(rCut); rCut.connect(out);
    stats.sessions++;
    return { out, duck, rSend, nodes: [out, duck, rev, rSend, rCut] };
  }
  /** Oturumu yumuşakça söndür; fade sonunda tüm düğümler koparılır (planlanmış notalar sessize düşer, stop zamanları zaten planlı). */
  function killSession(fade = 0.12) {
    if (!sess) return;
    const s = sess; sess = null; killed++;
    const t = ctx.currentTime;
    try {
      s.out.gain.cancelScheduledValues(t);
      s.out.gain.setValueAtTime(s.out.gain.value, t);
      s.out.gain.linearRampToValueAtTime(0, t + Math.max(0.005, fade));
    } catch (e) { /* bağlam kapalı */ }
    const cut = () => s.nodes.forEach((n) => { try { n.disconnect(); } catch (e) { /* zaten kopuk */ } });
    if (fade <= 0.01 || ctx.state !== 'running') cut(); else setTimeout(cut, fade * 1000 + 60);
  }
  function fadeIn(s, sec = 0.6) {
    const t = ctx.currentTime;
    s.out.gain.cancelScheduledValues(t);
    s.out.gain.setValueAtTime(s.out.gain.value, t);
    s.out.gain.linearRampToValueAtTime(1, t + sec);
  }

  // ---- yumuşak enstrümanlar (hepsi low-pass'ten geçer; stop zamanı planlanır) ----
  function osc(type, f, t, dur) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    o.start(t); o.stop(t + dur); stats.oscStarted++; stats.maxNoteSec = Math.max(stats.maxNoteSec, dur);
    return o;
  }
  function pad(t, notes, dur, tr) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4;
    f.frequency.setValueAtTime(tr.cut * (intensity ? 1.2 : 1), t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + Math.min(0.9, dur * 0.3));        // yavaş atak
    g.gain.setValueAtTime(0.05, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);                              // uzun, yumuşak sönüm
    f.connect(g); g.connect(sess.duck); g.connect(sess.rSend);
    for (const m of notes) { const o = osc(tr.pad, mtof(m), t, dur + 0.02); o.detune.value = (m % 3 - 1) * 4; o.connect(f); }
  }
  function bass(t, m, dur) {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11, t + 0.08);
    g.gain.setValueAtTime(0.11, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const o = osc('sine', mtof(m), t, dur + 0.02); o.connect(f); f.connect(g); g.connect(sess.duck);
  }
  function bell(t, m) {
    const dur = 1.6;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200; f.Q.value = 0.3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o = osc('sine', mtof(m), t, dur + 0.02); o.connect(f); f.connect(g); g.connect(sess.out); g.connect(sess.rSend);
  }
  function pulse(t, amt) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13 * amt, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    const o = osc('sine', 82, t, 0.34); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    o.connect(g); g.connect(sess.out);
    // çok hafif nabız ducking (sert pompalama yok)
    sess.duck.gain.cancelScheduledValues(t);
    sess.duck.gain.setValueAtTime(0.82, t); sess.duck.gain.linearRampToValueAtTime(1, t + 0.35);
  }
  function scheduleStep(st, t) {
    const tr = MUSIC_TRACKS[key] || MUSIC_TRACKS.lobby;
    const sd = 60 / tr.bpm / 4, bar = Math.floor(st / 16) % 4, inBar = st % 16;
    if (inBar === 0) {
      pad(t, tr.chords[bar], sd * 16 + 0.8, tr);
      bass(t, tr.bass[bar], sd * 15);
      stats.notes += 2;
    }
    if (tr.pulse && (inBar === 0 || (intensity && inBar === 8))) pulse(t, tr.pulse);
    const b = tr.bell[st];
    if (b) { bell(t, b); stats.notes++; }
  }
  function tick() {
    if (!sess || paused || !env.live()) return;
    const tr = MUSIC_TRACKS[key] || MUSIC_TRACKS.lobby;
    const sd = 60 / tr.bpm / 4;
    while (nextT < ctx.currentTime + 0.12) {
      scheduleStep(step, nextT);
      nextT += sd; step = (step + 1) % 64;
    }
  }
  function startTimer() {
    stopTimer();
    nextT = ctx.currentTime + 0.05;
    timer = setInterval(tick, 25);
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  // ---- dosya arka ucu ----
  function startFile(url) {
    const el = new window.Audio(url); el.loop = true; el.crossOrigin = 'anonymous';
    const src = ctx.createMediaElementSource(el); src.connect(sess.out);
    sess.nodes.push(src); fileEl = el;
    el.play().catch(() => { /* otomatik oynatma kuralı: ilk dokunuşta yeniden denenir */ });
  }
  function stopFile() { if (fileEl) { try { fileEl.pause(); } catch (e) { /* yut */ } fileEl = null; } }

  return {
    /** Parçayı baştan çal; önceki parça yumuşakça (fade) susar. */
    play(k, fade = 0.12) {
      key = MUSIC_TRACKS[k] || MUSIC_FILES[k] ? k : 'lobby';
      stopTimer(); stopFile(); killSession(fade);
      paused = false;
      if (!env.enabled()) return;
      sess = buildSession(); step = 0;
      fadeIn(sess, 0.8);
      if (MUSIC_FILES[key]) startFile(MUSIC_FILES[key]); else startTimer();
    },
    stop(fade = 0.12) { stopTimer(); stopFile(); killSession(fade); paused = false; },
    /** Duraklatma: kazanç rampayla 0'a, zamanlayıcı durur (oturum korunur, devamda aynı yerden). */
    pause(fade = 0.25) {
      if (!sess || paused) return;
      paused = true; stopTimer();
      if (fileEl) try { fileEl.pause(); } catch (e) { /* yut */ }
      const t = ctx.currentTime;
      sess.out.gain.cancelScheduledValues(t); sess.out.gain.setValueAtTime(sess.out.gain.value, t);
      sess.out.gain.linearRampToValueAtTime(0, t + fade);
    },
    resume(fade = 0.5) {
      if (!sess || !paused) return;
      paused = false;
      fadeIn(sess, fade);
      if (fileEl) fileEl.play().catch(() => {}); else startTimer();
    },
    /** Yaşam döngüsü (arka plan/reklam) sonrası zamanlayıcı saatini düzelt. */
    resync() { if (timer && nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05; },
    setIntensity(v) { intensity = v ? 1 : 0; },
    setReverb(on) { if (sess) sess.rSend.gain.setTargetAtTime(on ? 0.22 : 0, ctx.currentTime, 0.05); },
    get key() { return key; },
    debug: () => ({ key, scheduling: !!timer, sessionCount: sess ? 1 : 0, paused, killedSessions: killed, file: !!fileEl,
      sessionGain: sess ? +sess.out.gain.value.toFixed(3) : 0, ...stats })
  };
}
