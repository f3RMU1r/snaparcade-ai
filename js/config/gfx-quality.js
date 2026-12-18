/* SnapArcade AI — config/gfx-quality.js (v2.1.0)
 * Grafik Kalitesi + teşhis tercihleri. Kayıt: state.gfx (isteğe bağlı alan; şema 9 korunur, eski kayıtta alan yoksa
 * varsayılan "Otomatik"). İçe aktarımı yok (engine / state / ui ortak kullanır).
 *
 *  - Otomatik: diğer 4 oyunda v2.0.0 davranışı aynen (DPR ≤ 2, zayıf cihazda tek kademe 1.5). Apex Climb'da (oyun
 *    nesnesi perfAdaptive) mobilde DPR tavanı 1.5 + piksel bütçesi; kare süresi art arda ~23 ms'yi aşarsa oyun
 *    yeniden yüklenmeden 1.5 → 1.25 → 1.0 kademeli düşer. En alt kademede efektler "Düşük" düzeyine iner.
 *  - Düşük: DPR 1.0, ortam parçacıkları %25, far huzmesi / ekstra ışık / dekor efektleri kapalı.
 *  - Dengeli: DPR ≤ 1.5 + ~1.1 MP piksel bütçesi, ortam parçacıkları %60.
 *  - Yüksek (v2.4.0): masaüstünde DPR ≤ 2; mobilde DPR ≤ 1.75 + ~1.05 MP piksel bütçesi (eskiden sabit 2x: 393x851
 *    ekranda 1.34 MP + her karede CanvasPattern arazi = Android WebView'de 10-15 FPS). Tüm efektler açık: %100 ortam
 *    parçacığı, far huzmesi, dekor, zengin arazi (Apex: tek geçiş, desen dolgusu yok). Güvenlik ağı: kare süresi art
 *    arda > 27 ms ise YALNIZ çözünürlük kademeli iner (1.75 → 1.5 → 1.25); görsel zenginlik ve dekor kapanmaz.
 */
export const GFX_MODES = ['auto', 'low', 'balanced', 'high'];
export const GFX_LABELS = Object.freeze({ auto: 'Otomatik', low: 'Düşük', balanced: 'Dengeli', high: 'Yüksek' });
export const GFX_DEFAULTS = Object.freeze({ quality: 'auto', showFps: false });
/** Piksel bütçesi (tuval tamponu, cihaz pikseli). Otomatik modda Apex için. */
export const PIXEL_BUDGET = 1000000;
/** Otomatik modda Apex DPR kademeleri: masaüstü 2'den, mobil 1.5'ten başlar (sabit 2 yerine); yavaşlıkta 1.25 → 1.0. */
export const AUTO_DPR_STEPS = Object.freeze([2, 1.5, 1.25, 1.0]);
export const AUTO_MOBILE_START = 1; // AUTO_DPR_STEPS indeksi (1.5)
/** Otomatik düşürme eşiği: ortalama kare süresi bu değeri SLOW_HOLD_S boyunca aşarsa bir kademe iner (< ~43 FPS). */
export const SLOW_FRAME_MS = 23;
export const SLOW_HOLD_S = 1.5;
/** fx: ekstra ışık/dekor efektleri (0 kapalı / 1 açık); amb: ortam parçacık oranı; smooth: drawImage yumuşatma kalitesi. */
export const GFX_PROFILES = Object.freeze({
  low: Object.freeze({ dpr: 1, budget: 700000, fx: 0, amb: 0.25, smooth: 'low' }),
  balanced: Object.freeze({ dpr: 1.5, budget: 1100000, fx: 1, amb: 0.6, smooth: 'low' }),
  high: Object.freeze({ dpr: 2, budget: Infinity, fx: 1, amb: 1, smooth: 'high', rich: 1 })
});
/** v2.4.0 Yüksek mod: mobil DPR tavanı / piksel bütçesi ve yalnız-çözünürlük güvenlik ağı kademeleri. */
export const HIGH_MOBILE = Object.freeze({ dpr: 1.75, budget: 1050000, smooth: 'low' });
export const HIGH_DPR_STEPS = Object.freeze([2, 1.75, 1.5, 1.25]); // masaüstü 0'dan (2x), mobil 1'den (1.75x) başlar
export const HIGH_SLOW_MS = 27;
export const HIGH_HOLD_S = 1.5;
export function sanitizeGfxPrefs(p) {
  const o = (p && typeof p === 'object') ? p : {};
  return { quality: GFX_MODES.includes(o.quality) ? o.quality : GFX_DEFAULTS.quality, showFps: o.showFps === true };
}
/** Canlı tercih (state.gfx yüklenince doldurulur). */
export const gfxPrefs = { ...GFX_DEFAULTS };
/** Piksel bütçesi: cssW x cssH x dpr² ≤ budget olacak en büyük dpr (0.25 adımlı, en az 1). */
export function budgetDpr(dpr, cssW, cssH, budget) {
  if (!Number.isFinite(budget)) return dpr;
  const lim = Math.sqrt(budget / Math.max(1, cssW * cssH));
  return Math.max(1, Math.min(dpr, Math.floor(lim * 4) / 4));
}
