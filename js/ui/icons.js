/* SnapArcade AI — ui/icons.js (v2.5.0)
 * Tek ikon modülü: Unicode emoji yerine yerel, açık lisanslı ikon görselleri (css/icons/*.webp, LICENSES.txt).
 *  - Kaynak metinlerde ikonlar `{i:kimlik}` belirteciyle yazılır (ör. `{i:coin} 150`). Eski kayıtlardaki / yapay zekâ
 *    kartlarındaki emoji karakterleri de tanınır ve aynı ikona eşlenir; tanınmayan emoji kaldırılır.
 *  - DOM: metin düğümleri <img class="ico"> olur (MutationObserver; title / aria-label / placeholder / <option>: düz metin).
 *  - Canvas: drawText() / measureIconText() — ikonlar önbellekli HTMLImageElement damgalarıyla drawImage edilir; dize
 *    düzenleri önbellekte (kare içi dizi / nesne üretimi yok), shadowBlur yok. Görseller ilk istekte (oyun açılışında) yüklenir.
 */
const BASE = 'css/icons/';
/** Kullanılan tüm ikon kimlikleri (dosya: css/icons/<kimlik>.webp). */
export const ICON_IDS = Object.freeze(["admission-tickets", "alien-monster", "articulated-lorry", "artist-palette", "astronaut", "automobile", "backhand-index-pointing-up", "bell-with-slash", "blue-square", "bomb", "boomerang", "bow-and-arrow", "broken-heart", "bullseye", "cactus", "calendar", "camera", "camera-with-flash", "chart-increasing", "check-mark", "check-mark-button", "chequered-flag", "cityscape", "clapper-board", "classical-building", "coin", "collision", "comet", "construction", "control-knobs", "counterclockwise-arrows-button", "crescent-moon", "crossed-swords", "crown", "dagger", "deciduous-tree", "desert-island", "dna", "down-arrow", "dragon", "droplet", "dvd", "ferris-wheel", "fire", "flying-saucer", "fox", "framed-picture", "frog", "fuel-pump", "game-die", "gear", "gi-cage", "gi-engine", "gi-ghost", "gi-infinity", "gi-music", "gi-pause", "gi-speaker", "gi-speaker-off", "gi-spring", "gi-turbo", "gi-tyre", "gi-wheel", "hammer", "high-voltage", "hourglass-not-done", "house", "ice", "inbox-tray", "joker", "label", "left-right-arrow", "light-bulb", "link", "locked", "magic-wand", "magnet", "military-helmet", "milky-way", "moai", "money-bag", "motorcycle", "movie-camera", "multiply", "mushroom", "next-track-button", "night-with-stars", "ninja", "octopus", "owl", "package", "paintbrush", "party-popper", "performing-arts", "person-running", "person-superhero", "person-zombie", "pickup-truck", "play-button", "purple-square", "racing-car", "rainbow", "red-heart", "right-arrow-curving-left", "robot", "rock", "rocket", "running-shoe", "shield", "shopping-cart", "skull", "skull-and-crossbones", "sled", "slightly-smiling-face", "smiling-face-with-horns", "snow-capped-mountain", "snowflake", "sparkles", "sponge", "sport-utility-vehicle", "sports-medal", "star", "star-off", "stopwatch", "straight-ruler", "sun", "sunglasses", "sunrise", "tornado", "trophy", "unlocked", "up-arrow", "upside-down-face", "video-game", "volcano", "warning", "wastebasket", "water-pistol", "wing", "wolf", "world-map", "wrapped-gift", "wrench"]);
const ID_SET = new Set(ICON_IDS);
/** Emoji (FE0F'siz) -> ikon kimliği. */
export const EMOJI_ICON = Object.freeze({
  '🪙': 'coin',
  '⚡': 'high-voltage',
  '🎬': 'clapper-board',
  '⭐': 'star',
  '🏆': 'trophy',
  '👑': 'crown',
  '🎁': 'wrapped-gift',
  '🛡': 'shield',
  '🔒': 'locked',
  '🎟': 'admission-tickets',
  '🔥': 'fire',
  '🎯': 'bullseye',
  '⛽': 'fuel-pump',
  '🗺': 'world-map',
  '▶': 'play-button',
  '🎨': 'artist-palette',
  '♾': 'gi-infinity',
  '⚠': 'warning',
  '🧬': 'dna',
  '🚀': 'rocket',
  '🏁': 'chequered-flag',
  '🎡': 'ferris-wheel',
  '🎭': 'performing-arts',
  '✓': 'check-mark',
  '🔕': 'bell-with-slash',
  '💰': 'money-bag',
  '🌌': 'milky-way',
  '🔄': 'counterclockwise-arrows-button',
  '✖': 'multiply',
  '✨': 'sparkles',
  '❤': 'red-heart',
  '🏷': 'label',
  '🪖': 'military-helmet',
  '🤖': 'robot',
  '🃏': 'joker',
  '🏃': 'person-running',
  '🌪': 'tornado',
  '🎵': 'gi-music',
  '💥': 'collision',
  '🏔': 'snow-capped-mountain',
  '🧲': 'magnet',
  '🔓': 'unlocked',
  '★': 'star',
  '📅': 'calendar',
  '✅': 'check-mark-button',
  '⬆': 'up-arrow',
  '🔊': 'gi-speaker',
  '🌃': 'night-with-stars',
  '☆': 'star-off',
  '🧟': 'person-zombie',
  '👾': 'alien-monster',
  '⚙': 'gear',
  '📸': 'camera-with-flash',
  '⏱': 'stopwatch',
  '🟦': 'blue-square',
  '🙃': 'upside-down-face',
  '🔫': 'water-pistol',
  '🖼': 'framed-picture',
  '🪄': 'magic-wand',
  '🎮': 'video-game',
  '🏎': 'racing-car',
  '🛒': 'shopping-cart',
  '🔧': 'wrench',
  '🌋': 'volcano',
  '💣': 'bomb',
  '❄': 'snowflake',
  '🦸': 'person-superhero',
  '⏸': 'gi-pause',
  '🏠': 'house',
  '⚔': 'crossed-swords',
  '💔': 'broken-heart',
  '🚗': 'automobile',
  '🗑': 'wastebasket',
  '📥': 'inbox-tray',
  '🏅': 'sports-medal',
  '🔇': 'gi-speaker-off',
  '🥷': 'ninja',
  '🐉': 'dragon',
  '🛸': 'flying-saucer',
  '💧': 'droplet',
  '🔗': 'link',
  '🌈': 'rainbow',
  '📏': 'straight-ruler',
  '💀': 'skull',
  '📷': 'camera',
  '🎥': 'movie-camera',
  '🎲': 'game-die',
  '👆': 'backhand-index-pointing-up',
  '🧽': 'sponge',
  '🖌': 'paintbrush',
  '↩': 'right-arrow-curving-left',
  '🕶': 'sunglasses',
  '🪽': 'wing',
  '🎛': 'control-knobs',
  '📀': 'dvd',
  '🎉': 'party-popper',
  '⏭': 'next-track-button',
  '📈': 'chart-increasing',
  '🧊': 'ice',
  '🍄': 'mushroom',
  '↔': 'left-right-arrow',
  '🙂': 'slightly-smiling-face',
  '👻': 'gi-ghost',
  '🧑‍🚀': 'astronaut',
  '☄': 'comet',
  '🌀': 'gi-spring',
  '🛞': 'gi-wheel',
  '⭕': 'gi-tyre',
  '🌳': 'deciduous-tree',
  '🌵': 'cactus',
  '🐸': 'frog',
  '🚧': 'construction',
  '🏛': 'classical-building',
  '🌙': 'crescent-moon',
  '🏍': 'motorcycle',
  '🛻': 'pickup-truck',
  '🚙': 'sport-utility-vehicle',
  '🛷': 'sled',
  '🚛': 'articulated-lorry',
  '⏳': 'hourglass-not-done',
  '☠': 'skull-and-crossbones',
  '🪨': 'rock',
  '📦': 'package',
  '🟪': 'purple-square',
  '🦊': 'fox',
  '🦉': 'owl',
  '🐙': 'octopus',
  '🗿': 'moai',
  '🐺': 'wolf',
  '🗡': 'dagger',
  '🪃': 'boomerang',
  '🔨': 'hammer',
  '🏹': 'bow-and-arrow',
  '🏙': 'cityscape',
  '🏝': 'desert-island',
  '☀': 'sun',
  '🌅': 'sunrise',
  '⇧': 'up-arrow',
  '⇩': 'down-arrow',
  '👟': 'running-shoe',
  '😈': 'smiling-face-with-horns',
  '💡': 'light-bulb'
});
// belirteç | emoji dizisi (ZWJ / ten rengi / FE0F) | piktogram yıldız-onay-ok | yalnız FE0F
const RE_SRC = '\\{i:([a-z0-9-]+)\\}|(\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic}\\uFE0F?|[\\u{1F3FB}-\\u{1F3FF}])*|[\\u2605\\u2606\\u2713\\u21E7\\u21E9])|\\uFE0F';
const RE_G = new RegExp(RE_SRC, 'gu');
const RE_T = new RegExp(RE_SRC, 'u');
/** Dizide ikon belirteci ya da emoji var mı? */
export function hasIcons(s) { return typeof s === 'string' && RE_T.test(s); }
/** Belirteç ya da emoji -> ikon kimliği (yoksa null). */
export function iconIdOf(tok, emo) {
  if (tok) return ID_SET.has(tok) ? tok : null;
  if (!emo) return null;
  const k = emo.replace(/\uFE0F/g, '');
  return EMOJI_ICON[k] || EMOJI_ICON[k.replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '')] || null;
}
export const iconSrc = (id) => BASE + id + '.webp';
/** <img> HTML (dekoratif: metin yanında). */
export function iconImg(id, cls = 'ico') {
  return `<img class="${cls}" src="${iconSrc(id)}" alt="" aria-hidden="true" draggable="false" decoding="async">`;
}
const htmlCache = new Map();
/** HTML dizesindeki belirteç / emojileri <img> yapar (önbellekli). Belirteçler HTML içermez: güvenli. */
export function iconizeHTML(s) {
  if (!hasIcons(s)) return s;
  let o = htmlCache.get(s);
  if (o === undefined) {
    o = s.replace(RE_G, (m, tok, emo) => { const id = iconIdOf(tok, emo); return id ? iconImg(id) : ''; });
    if (htmlCache.size > 400) htmlCache.clear();
    htmlCache.set(s, o);
  }
  return o;
}
/** Düz metin (title / aria / <option> / paylaşım): ikonlar kaldırılır, fazla boşluk toplanır. */
export function plainText(s) {
  if (!hasIcons(s)) return s;
  return s.replace(RE_G, '').replace(/ {2,}/g, ' ').trim();
}

/* ---------------- DOM ---------------- */
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CANVAS', 'NOSCRIPT', 'SVG']);
const PLAIN = new Set(['OPTION', 'TITLE']);
const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
function convertTextNode(n) {
  const v = n.nodeValue;
  if (!v || !RE_T.test(v)) return;
  const p = n.parentNode;
  if (!p || SKIP.has(p.nodeName) || p.isContentEditable) return;
  if (PLAIN.has(p.nodeName)) { n.nodeValue = plainText(v); return; }
  const frag = document.createDocumentFragment();
  let last = 0;
  RE_G.lastIndex = 0;
  for (let m; (m = RE_G.exec(v));) {
    if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)));
    const id = iconIdOf(m[1], m[2]);
    if (id) {
      const img = document.createElement('img');
      img.className = 'ico'; img.src = iconSrc(id); img.alt = ''; img.draggable = false; img.decoding = 'async';
      img.setAttribute('aria-hidden', 'true'); img.dataset.icon = id;
      frag.appendChild(img);
    }
    last = m.index + m[0].length;
  }
  if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)));
  p.replaceChild(frag, n);
}
function convertAttrs(el) {
  for (const a of ATTRS) { const v = el.getAttribute(a); if (v && RE_T.test(v)) el.setAttribute(a, plainText(v)); }
}
/** Alt ağacın tamamını dönüştürür. */
export function iconizeTree(root) {
  if (!root) return;
  if (root.nodeType === 3) { convertTextNode(root); return; }
  if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
  convertAttrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === 1 && SKIP.has(n.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  const texts = [];
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === 3) { if (RE_T.test(n.nodeValue)) texts.push(n); } else convertAttrs(n); }
  for (const t of texts) convertTextNode(t);
}
let obs = null;
/** Belge genelinde ikon dönüştürme: ilk tarama + sonradan eklenen / değişen metin ve öznitelikler. */
export function installDomIcons(root = document.body) {
  iconizeTree(root);
  if (obs || !window.MutationObserver) return;
  obs = new MutationObserver((list) => {
    for (const r of list) {
      if (r.type === 'childList') { for (const n of r.addedNodes) iconizeTree(n); }
      else if (r.type === 'characterData') convertTextNode(r.target);
      else if (r.type === 'attributes' && r.target.nodeType === 1) convertAttrs(r.target);
    }
  });
  obs.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
export function domIconStats() { return { observing: !!obs, cached: htmlCache.size }; }

/* ---------------- Canvas ---------------- */
const imgs = new Map();
/** Önbellekli ikon görseli (ilk çağrıda yüklemeye başlar; hazır değilse null). */
export function getIcon(id) {
  let im = imgs.get(id);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = iconSrc(id); imgs.set(id, im); }
  return im.complete && im.naturalWidth > 0 ? im : null;
}
/* v2.5.1 İkon Damga Önbelleği: Android WebView her karede 96x96 WEBP'yi çözüp küçültmesin diye ikon, hedef cihaz
   pikseli boyunda küçük bir tuvale BİR KEZ çizilir; sonraki kareler bu hazır damgayı 1:1 kopyalar. Anahtar: id ->
   (tamsayı cihaz px -> tuval) iç içe Map (kare içi dize / nesne üretimi yok). */
const stamps = new Map();
let stampScale = 1, stampCount = 0;
const STAMP_MAX = 360;
/** Tuvalin cihaz ölçeği (dpr x letterbox); motor tuval boyutlandığında çağırır. */
export function setIconStampScale(s) { if (s > 0 && Math.abs(s - stampScale) > 0.001) { stampScale = s; stamps.clear(); stampCount = 0; } }
function stampOf(id, size) {
  const r = size * stampScale, px = r > 16 ? Math.round(r / 2) * 2 : Math.max(4, Math.round(r)); // büyük boylar 2 px adımlı (daha az damga)
  let m = stamps.get(id);
  if (m) { const c = m.get(px); if (c) return c; }
  const im = getIcon(id);
  if (!im || typeof document === 'undefined') return im;
  if (stampCount >= STAMP_MAX) { stamps.clear(); stampCount = 0; m = null; }
  if (!m) { m = new Map(); stamps.set(id, m); }
  const c = document.createElement('canvas');
  c.width = px; c.height = px;
  const cg = c.getContext('2d');
  cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = 'high'; // tek seferlik kaliteli küçültme
  cg.drawImage(im, 0, 0, px, px);
  m.set(px, c); stampCount++;
  return c;
}
/** Sürüş öncesi ön-ısınma: verilen ikonları verilen CSS boylarında damgalar (yüklüyse). */
export function prewarmIconStamps(ids, sizes) {
  let n = 0;
  for (const id of ids) for (const s of sizes) if (stampOf(id, s) && stamps.get(id)?.size) n++;
  return n;
}
/** Hepsi yüklü ve çözülebilir mi (eşzamanlı; yükleme başlatır)? */
export function iconsReady(ids) { let ok = true; for (const id of ids) if (!getIcon(id)) ok = false; return ok; }
/** Teşhis / test. */
export function iconStampStats() { return { stamps: stampCount, scale: stampScale }; }
/** İkonları önceden yükler (oyun açılışı / mağaza); hepsi yüklenince çözülen Promise. */
export function preloadIcons(ids) {
  return Promise.all(ids.map((id) => new Promise((res) => {
    getIcon(id); const im = imgs.get(id);
    if (im.complete) res(im.naturalWidth > 0); else { im.addEventListener('load', () => res(true), { once: true }); im.addEventListener('error', () => res(false), { once: true }); }
  })));
}
/** Dizedeki ikon kimlikleri (önyükleme için). */
export function iconIdsIn(s) {
  const out = [];
  if (!hasIcons(s)) return out;
  RE_G.lastIndex = 0;
  for (let m; (m = RE_G.exec(s));) { const id = iconIdOf(m[1], m[2]); if (id && !out.includes(id)) out.push(id); }
  return out;
}
const segCache = new Map();
/** Dize -> parça listesi [metin | ikon] (önbellekli; ikon içermeyen dizeler önbelleğe girmez). */
function segments(s) {
  let sg = segCache.get(s);
  if (sg) return sg;
  sg = [];
  let last = 0;
  RE_G.lastIndex = 0;
  for (let m; (m = RE_G.exec(s));) {
    if (m.index > last) sg.push({ t: s.slice(last, m.index), w: 0, f: '' });
    const id = iconIdOf(m[1], m[2]);
    if (id) sg.push({ i: id });
    last = m.index + m[0].length;
  }
  if (last < s.length) sg.push({ t: s.slice(last), w: 0, f: '' });
  if (segCache.size > 600) segCache.clear();
  segCache.set(s, sg);
  return sg;
}
/** v2.5.1 HUD: parça listesi + yapı anahtarı (ikon dizilişi; metin değişince DOM yapısı korunur). Önbellekli. */
export function iconSegments(s) {
  const sg = segments(s);
  if (sg.k === undefined) sg.k = sg.map((p) => p.i || '\u00b7').join('|');
  return sg;
}
const fontPx = new Map();
function pxOf(font) {
  let v = fontPx.get(font);
  if (v === undefined) { const m = /(\d+(?:\.\d+)?)px/.exec(font); v = m ? +m[1] : 16; fontPx.set(font, v); }
  return v;
}
const ICON_K = 1.18; // ikon boyu / yazı boyu
function layoutW(g, sg) {
  const f = g.font, sz = pxOf(f) * ICON_K;
  let w = 0;
  for (const p of sg) {
    if (p.i) w += sz + 1;
    else { if (p.f !== f) { p.w = g.measureText(p.t).width; p.f = f; } w += p.w; }
  }
  return w;
}
/** İkonlu metnin genişliği (ikon yoksa measureText). */
export function measureIconText(g, s) {
  if (!hasIcons(s)) return g.measureText(s).width;
  return layoutW(g, segments(s));
}
/**
 * fillText yerine: belirteç / emojileri ikon görseli olarak çizer. Geçerli font / textAlign / textBaseline / fillStyle
 * kullanılır. stroke = true: önce yalnız metin parçalarına strokeText (juice konturu). maxW: fillText ile aynı (yalnız ikonsuz).
 */
export function drawText(g, s, x, y, stroke = false, maxW) {
  if (typeof s !== 'string') s = String(s);
  if (!hasIcons(s)) {
    if (stroke) { if (maxW !== undefined) g.strokeText(s, x, y, maxW); else g.strokeText(s, x, y); }
    if (maxW !== undefined) g.fillText(s, x, y, maxW); else g.fillText(s, x, y);
    return;
  }
  const sg = segments(s), al = g.textAlign, bl = g.textBaseline, fs = pxOf(g.font), sz = fs * ICON_K;
  const w = layoutW(g, sg);
  let cx = al === 'center' ? x - w / 2 : al === 'right' || al === 'end' ? x - w : x;
  const iy = bl === 'middle' ? y - sz / 2 : bl === 'top' || bl === 'hanging' ? y - (sz - fs) / 2 : bl === 'bottom' || bl === 'ideographic' ? y - sz : y - fs * 0.92 - (sz - fs) / 2;
  g.textAlign = 'left';
  for (const p of sg) {
    if (p.i) { const im = stampOf(p.i, sz); if (im) g.drawImage(im, cx, iy, sz, sz); cx += sz + 1; }
    else { if (stroke) g.strokeText(p.t, cx, y); g.fillText(p.t, cx, y); cx += p.w; }
  }
  g.textAlign = al;
}
/** Tek ikon damgası (merkez x, y; boy px). */
export function drawIcon(g, id, x, y, size) {
  const im = stampOf(id, size);
  if (im) g.drawImage(im, x - size / 2, y - size / 2, size, size);
  return !!im;
}
