/* SnapArcade — core/flags.js (v2.8.2)
 * Tek seferlik arayüz bayrakları (rehber, ipuçları, yenilikler, puanlama kartı): oyun kaydından AYRI localStorage
 * anahtarları. localStorage kapalıysa (gizli mod) değerler oturum boyunca bellekte tutulur.
 */
const mem = new Map();
export function getFlag(key) {
  if (mem.has(key)) return mem.get(key);
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
export const hasFlag = (key) => getFlag(key) !== null;
export function setFlag(key, value = '1') {
  mem.set(key, value);
  try { localStorage.setItem(key, value); } catch (e) { /* yut */ }
}
