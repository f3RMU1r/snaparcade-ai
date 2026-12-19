/* SnapArcade AI — core/storage.js
 * Depolama: IndexedDB görsel deposu (snaparcade_ai_images), localStorage kota uyarıları ve görsel ön yükleme önbelleği.
 */
import { keys } from './engine.js';
import { state } from './state.js';
import { STARTER_SPRITES } from '../studio/studio.js';
import { showToast } from '../ui/ui.js';

export const ImageStore = (() => {
  const DB_NAME = 'snaparcade_ai_images', STORE = 'cardImages';
  let dbPromise = null;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('IndexedDB yok')); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB engellendi'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }
  function run(mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const out = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }
  async function getAll() {
    const [keys, vals] = await Promise.all([run('readonly', (s) => s.getAllKeys()), run('readonly', (s) => s.getAll())]);
    const map = new Map();
    keys.forEach((k, i) => map.set(k, vals[i]));
    return map;
  }
  return {
    getAll,
    put: (id, dataUrl) => run('readwrite', (s) => { s.put(dataUrl, id); }),
    remove: (id) => run('readwrite', (s) => { s.delete(id); })
  };
})();
export let idbReady = false;                 // görseller IndexedDB'den başarıyla okundu mu
export const persistedImgs = new Map();      // id -> IndexedDB'deki görsel (gereksiz yeniden yazmayı önler)
export let imgSyncChain = Promise.resolve();
export let lastStorageWarn = 0;
export function warnStorage(msg) {
  const now = Date.now();
  if (now - lastStorageWarn < 20000) return; // her karede uyarı yağmasın
  lastStorageWarn = now;
  showToast(msg || '{i:warning} Depolama dolu! İlerleme kaydedilemedi. Eski kartları silip PNG olarak indirebilirsin.', { priority: true });
}
export function isQuotaError(e) {
  return e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
}
let placeholderUrl = ''; // v2.4.0: tek kez kodlanır (her kart için yeniden değil)
export function makePlaceholderImg() {
  if (placeholderUrl) return placeholderUrl;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#1e293b'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffd166'; g.font = '900 64px Outfit'; g.textAlign = 'center'; g.fillText('?', 64, 86);
  return (placeholderUrl = c.toDataURL('image/png'));
}
export function syncImagesToIdb() {
  const liveIds = new Set();
  const jobs = [];
  state.cards.forEach((c) => {
    if (STARTER_SPRITES[c.id] && !c.custom) return;
    liveIds.add(c.id);
    if (c.img && persistedImgs.get(c.id) !== c.img) jobs.push(c);
  });
  const orphans = [...persistedImgs.keys()].filter((id) => !liveIds.has(id));
  if (!jobs.length && !orphans.length) return;
  imgSyncChain = imgSyncChain.then(async () => {
    for (const c of jobs) {
      const img = c.img;
      try {
        await ImageStore.put(c.id, img);
        persistedImgs.set(c.id, img);
      } catch (e) {
        state._imgSyncFailed = true;
        warnStorage(isQuotaError(e)
          ? '{i:warning} Cihaz depolaması dolu! Bazı kart görselleri kaydedilemedi. Kullanmadığın kartları sil.'
          : '{i:warning} Kart görseli kaydedilemedi, sayfayı kapatmadan PNG olarak indir.');
      }
    }
    for (const id of orphans) {
      try { await ImageStore.remove(id); persistedImgs.delete(id); } catch (e) {}
    }
  });
}
export const imageCache = new Map();
export function getCardImage(card) {
  if (!card || !card.img) return null;
  const cached = imageCache.get(card.id);
  if (cached && cached._src === card.img) return cached; // görsel değiştiyse eski önbelleği kullanma
  const im = new Image();
  im._src = card.img;
  im.src = card.img;
  imageCache.set(card.id, im);
  return im;
}
// Görsel çözülene kadar bekler (en fazla timeoutMs); hata veya zaman aşımında da devam eder
export function whenImageReady(im, timeoutMs = 2000) {
  if (!im) return Promise.resolve(null);
  if (im.complete && im.naturalWidth > 0) return Promise.resolve(im);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(im); } };
    setTimeout(finish, timeoutMs);
    if (im.decode) im.decode().then(finish, finish);
    im.addEventListener('load', finish, { once: true });
    im.addEventListener('error', finish, { once: true });
  });
}
// Başka modüllerin bu değişkeni güncelleyebilmesi için (ES module importları salt okunurdur)
export function setIdbReady(v) { idbReady = v; }
