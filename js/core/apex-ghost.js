/* SnapArcade AI — core/apex-ghost.js (v2.2.0)
 * Apex Climb "Hayalet Araç" (kendi rekorun): etaptaki en iyi sürüş ~5 Hz seyrek örneklenir ve sıkıştırılmış sayısal
 * diziyle saklanır — {x,y,a} nesne dizisi YOK:
 *   başlık (13 bayt): ilk konum (px, Int32 x2), örnek aralığı ms (Uint16), örnek sayısı (Uint16), nicem adımı q px (Uint8)
 *   örnek başına 3 bayt: dx, dy (q px biriminde Int8 delta; q = max(4, en büyük adım / 127) -> hızlı araç / seyrek
 *   örnekte taşma yok, hata <= q/2) +
 *   açı (Uint8, 2π/256) -> base64.
 * Sert sınırlar: etap başına <= GHOST_STAGE_MAX karakter (uzun sürüş eşit aralıkla seyreltilir), toplam
 * <= GHOST_TOTAL_MAX karakter (aşarsa en eski kayıt düşer). Ayrı localStorage anahtarı: ana kayıt (snaparcade_ai_32_state)
 * hiçbir koşulda yazılmaz / bozulmaz; QuotaExceededError dahil tüm yazma hataları yakalanır.
 * Kayıt tamponu sabit boyutlu (Int32/Uint8, oyun başında bir kez) — karede tahsis yok.
 */
export const GHOST_HZ = 5;
export const GHOST_STAGE_MAX = 1800;      // base64 karakter (≈ 1.35 KB ham)
export const GHOST_TOTAL_MAX = 56000;     // tüm hayaletler (JSON karakter)
export const GHOST_KEY = 'snaparcade_apex_ghosts';
const MAXS = 3600;                         // en fazla 12 dk @ 5 Hz
const HDR = 13;

export function createGhostRecorder() {
  const xs = new Int32Array(MAXS), ys = new Int32Array(MAXS), as = new Uint8Array(MAXS);
  let n = 0, acc = 0, on = true;
  const angQ = (a) => ((Math.round((a / (Math.PI * 2)) * 256) % 256) + 256) % 256;
  return {
    /** Sabit fizik adımında çağrılır (oyun zamanı: duraklatmada ilerlemez). */
    tick(dt, x, y, a) {
      if (!on || n >= MAXS) return;
      if (n === 0) { xs[0] = Math.round(x); ys[0] = Math.round(y); as[0] = angQ(a); n = 1; acc = 0; return; }
      acc += dt;
      if (acc + 1e-9 >= 1 / GHOST_HZ) { acc -= 1 / GHOST_HZ; xs[n] = Math.round(x); ys[n] = Math.round(y); as[n] = angQ(a); n++; }
    },
    /** Örnekleyici saatini sıfırla (duraklatma sonrası birikmiş süre patlaması yok). */
    pauseClock() { acc = 0; },
    stop() { on = false; },
    reset() { n = 0; acc = 0; on = true; },
    get count() { return n; },
    get recording() { return on; },
    /** Sıkıştır: sınır aşılıyorsa eşit aralıkla seyrelt. */
    encode(maxChars = GHOST_STAGE_MAX) {
      if (n < 2) return null;
      const maxS = Math.floor((Math.floor((maxChars * 3) / 4) - HDR) / 3);
      const f = Math.max(1, Math.ceil(n / maxS));
      const m = Math.floor((n - 1) / f) + 1;
      let md = 0;
      for (let j = 1; j < m; j++) md = Math.max(md, Math.abs(xs[j * f] - xs[(j - 1) * f]), Math.abs(ys[j * f] - ys[(j - 1) * f]));
      const q = Math.max(4, Math.min(255, Math.ceil((md + 4) / 126)));
      const buf = new Uint8Array(HDR + m * 3), dv = new DataView(buf.buffer);
      dv.setInt32(0, xs[0]); dv.setInt32(4, ys[0]); dv.setUint16(8, Math.round(1000 / GHOST_HZ) * f); dv.setUint16(10, m); buf[12] = q;
      let px = 0, py = 0;                                    // q birimindeki birikmiş konum (ilk örneğe göre)
      for (let j = 0; j < m; j++) {
        const i = j * f;
        const tx = Math.round((xs[i] - xs[0]) / q), ty = Math.round((ys[i] - ys[0]) / q);
        const dx = Math.max(-127, Math.min(127, tx - px)), dy = Math.max(-127, Math.min(127, ty - py));
        px += dx; py += dy;
        buf[HDR + j * 3] = dx & 255; buf[HDR + j * 3 + 1] = dy & 255; buf[HDR + j * 3 + 2] = as[i];
      }
      let bin = '';
      for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      return btoa(bin);
    }
  };
}
/** base64 -> { n, dtMs, x: Float32Array, y, a } (oyun başında bir kez) */
export function decodeGhost(b64) {
  try {
    const bin = atob(String(b64));
    if (bin.length < HDR + 3) return null;
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const dv = new DataView(buf.buffer);
    const x0 = dv.getInt32(0), y0 = dv.getInt32(4), dtMs = dv.getUint16(8), m = dv.getUint16(10), q = buf[12] || 4;
    if (!dtMs || !m || buf.length < HDR + m * 3) return null;
    const x = new Float32Array(m), y = new Float32Array(m), a = new Float32Array(m);
    let px = 0, py = 0;
    for (let j = 0; j < m; j++) {
      px += (buf[HDR + j * 3] << 24) >> 24; py += (buf[HDR + j * 3 + 1] << 24) >> 24;
      x[j] = x0 + px * q; y[j] = y0 + py * q; a[j] = (buf[HDR + j * 3 + 2] / 256) * Math.PI * 2;
    }
    return { n: m, dtMs, x, y, a };
  } catch (e) { return null; }
}
function readAll() {
  try {
    const o = JSON.parse(localStorage.getItem(GHOST_KEY) || 'null');
    if (o && typeof o === 'object' && o.g && typeof o.g === 'object') return o;
  } catch (e) { /* bozuk -> boş */ }
  return { v: 1, g: {} };
}
export const ghostStats = { saves: 0, evicted: 0, quotaErrors: 0, lastChars: 0 };
/** Toplam boyut (karakter) */
export function ghostTotalChars() { try { return (localStorage.getItem(GHOST_KEY) || '').length; } catch (e) { return 0; } }
export function loadGhost(stageId) {
  const r = readAll().g[String(stageId)];
  if (!r || typeof r.s !== 'string') return null;
  const d = decodeGhost(r.s);
  // v2.3.0: araç kimliği (kısa dizgi, eski kayıtta yok -> null: o anki aracın silueti kullanılır)
  return d ? { ...d, dist: Number(r.d) || 0, finished: !!r.f, time: Number(r.tm) || 0, v: typeof r.v === 'string' && /^[a-z0-9]{2,10}$/.test(r.v) ? r.v : null } : null;
}
/** Yeni sürüş öncekinden iyiyse kaydet: bitiş > bitirmeme; ikisi de bitişse kısa süre; değilse uzun mesafe. */
export function isBetter(prev, run) {
  if (!prev) return run.dist > 30 || run.finished;
  if (run.finished !== !!prev.f) return run.finished;
  return run.finished ? run.time < Number(prev.tm) : run.dist > Number(prev.d);
}
export function saveGhost(stageId, rec, run) {
  const all = readAll(), k = String(stageId);
  if (!isBetter(all.g[k], run)) return false;
  const s = rec.encode(GHOST_STAGE_MAX);
  if (!s || s.length > GHOST_STAGE_MAX) return false;
  all.g[k] = { s, d: Math.floor(run.dist), f: run.finished ? 1 : 0, tm: +Number(run.time).toFixed(2), at: Date.now() };
  if (typeof run.v === 'string' && /^[a-z0-9]{2,10}$/.test(run.v)) all.g[k].v = run.v;   // 10 araç: kompakt kimlik
  const evictOldest = () => {
    const keys = Object.keys(all.g).filter((x) => x !== k);
    if (!keys.length) return false;
    keys.sort((p, q) => (Number(all.g[p].at) || 0) - (Number(all.g[q].at) || 0));
    delete all.g[keys[0]]; ghostStats.evicted++;
    return true;
  };
  let str = JSON.stringify(all);
  while (str.length > GHOST_TOTAL_MAX && evictOldest()) str = JSON.stringify(all);
  for (let tries = 0; tries < 4; tries++) {
    try {
      localStorage.setItem(GHOST_KEY, str);
      ghostStats.saves++; ghostStats.lastChars = s.length;
      return true;
    } catch (e) {
      ghostStats.quotaErrors++;                    // QuotaExceededError vb.: en eskiyi düş, yeniden dene; ana kayda dokunma
      if (!evictOldest()) break;
      str = JSON.stringify(all);
    }
  }
  return false;
}
