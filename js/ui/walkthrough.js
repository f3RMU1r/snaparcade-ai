/* SnapArcade — ui/walkthrough.js (v2.8.2)
 * İlk açılış rehberi (4 adım, atlanabilir) ve 2 adet tek seferlik ipucu.
 *  - Rehber: 'snaparcade_walkthrough_done_v1' yoksa açılış animasyonundan sonra bir kez açılır; "Atla" ya da "Başla"
 *    anahtarı yazar. Ayarlar > "Nasıl Oynanır" ile istendiğinde yeniden açılır (openWalkthrough).
 *  - İpuçları: rehber tamamlandıktan sonra ana menüde ve Fotoğraf Stüdyosu'nda ilk kez; dokununca kapanır.
 *  - Katmanlar yalnızca açıkken DOM'dadır; oyun motoruna ve kayıt şemasına (state) dokunmaz.
 *  - Metinler Türkçe yazılır; EN karşılıkları core/i18n.js sözlüğündedir (DOM gözlemcisi çevirir).
 */
import { AudioManager } from '../core/audio-manager.js';
import { state } from '../core/state.js';
import { afterSplash } from './splash.js';

export const WALKTHROUGH_KEY = 'snaparcade_walkthrough_done_v1';
export const HINT_KEYS = { console: 'snaparcade_hint_menu_v1', studio: 'snaparcade_hint_studio_v1' };

/* localStorage kapalıysa (gizli mod) bayraklar oturum boyunca bellekte tutulur */
const mem = new Set();
const has = (k) => { if (mem.has(k)) return true; try { return localStorage.getItem(k) !== null; } catch (e) { return false; } };
const mark = (k) => { mem.add(k); try { localStorage.setItem(k, '1'); } catch (e) { /* yut */ } };

const ico = (id) => `<img class="ico" src="css/icons/${id}.webp" alt="" aria-hidden="true" draggable="false" decoding="async">`;

const STEPS = [
  { icon: 'camera-with-flash', tag: 'Fotoğraf Stüdyosu', title: 'Fotoğrafını oyun kartına çevir',
    text: 'Kamerayla çek, galeriden yükle ya da rastgele üret. Kartın türünü seç, oyunlarda hemen kullan.',
    items: [['person-superhero', 'Kahraman'], ['world-map', 'Harita'], ['water-pistol', 'Silah']] },
  { icon: 'video-game', tag: '5 Farklı Arcade Oyunu', title: 'Tek uygulamada beş oyun',
    text: 'Ana menüden bir oyun seç ve başla. Oynadıkça altın, yıldız ve XP kazanırsın.',
    items: [['snow-capped-mountain', 'Apex Climb'], ['person-running', 'Fotoğraf Parkuru'], ['racing-car', 'Turbo Otoyol'], ['rocket', 'Gökyüzü Hücumu'], ['collision', 'Fizik Yıkım']] },
  { icon: 'joker', tag: 'Kart Koleksiyonu', title: 'Kartlarını topla ve güçlendir',
    text: 'Kartlarını altınla yükselt, iki kartı birleştirip yenisini üret. Görevler ve yıldızlar ek ödül verir.',
    items: [['up-arrow', 'Kart Yükseltme'], ['dna', 'Füzyon'], ['wrapped-gift', 'Görevler'], ['star', 'Ödül Yolu']] },
  { icon: 'gear', tag: 'Ayarlar', title: 'Oyunu kendine göre ayarla',
    text: 'Sağ üstteki dişli simgesinden istediğin zaman değiştirebilirsin. Bu rehber de orada.',
    items: [['gi-speaker', 'Ses ve Müzik'], ['framed-picture', 'Grafik ve FPS'], ['world-map', 'Dil: Türkçe / English']] }
];

/* ---------------- Rehber ---------------- */
let layer = null, step = 0, lastFocus = null;
export const isWalkthroughOpen = () => !!layer;

function render() {
  const s = STEPS[step], last = step === STEPS.length - 1;
  layer.querySelector('.wt-body').innerHTML = `
    <div class="wt-step">
      <div class="wt-hero">${ico(s.icon)}</div>
      <div class="wt-tag">${s.tag}</div>
      <h2 id="wtTitle" class="wt-title font-display">${s.title}</h2>
      <p id="wtText" class="wt-text">${s.text}</p>
      <ul class="wt-items">${s.items.map(([i, n]) => `<li>${ico(i)}<span>${n}</span></li>`).join('')}</ul>
    </div>`;
  layer.querySelectorAll('.wt-dot').forEach((d, i) => d.classList.toggle('on', i === step));
  layer.querySelector('.wt-count').textContent = `${step + 1} / ${STEPS.length}`;
  layer.querySelector('.wt-next').textContent = last ? 'Başla' : 'İleri';
}
function onKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); skipWalkthrough(); return; }
  if (e.key !== 'Tab') return;
  const f = [...layer.querySelectorAll('button')], i = f.indexOf(document.activeElement); // odak katmanda kalır
  e.preventDefault();
  f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
}
export function openWalkthrough() {
  if (layer) return;
  hideHint();
  step = 0;
  lastFocus = document.activeElement;
  layer = document.createElement('div');
  layer.id = 'walkthrough';
  layer.className = 'wt-layer';
  layer.innerHTML = `
    <div class="wt-card" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="wtTitle" aria-describedby="wtText">
      <div class="wt-top">
        <span class="wt-count"></span>
        <button type="button" class="wt-skip arcade-btn" data-action="skipWalkthrough">Atla</button>
      </div>
      <div class="wt-body" aria-live="polite"></div>
      <div class="wt-foot">
        <div class="wt-dots" aria-hidden="true">${STEPS.map(() => '<i class="wt-dot"></i>').join('')}</div>
        <button type="button" class="wt-next arcade-btn" data-action="nextWalkthrough"></button>
      </div>
    </div>`;
  render();
  document.body.appendChild(layer);
  document.addEventListener('keydown', onKey);
  layer.querySelector('.wt-card').focus({ preventScroll: true });
}
function close() {
  if (!layer) return;
  mark(WALKTHROUGH_KEY);
  document.removeEventListener('keydown', onKey);
  layer.remove(); layer = null;
  if (lastFocus && lastFocus.isConnected && lastFocus !== document.body) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
  maybeShowHint(state.currentTab);
}
export function nextWalkthrough() {
  if (!layer) return;
  AudioManager.sfx('click');
  if (step >= STEPS.length - 1) { close(); return; }
  step++;
  render();
}
export function skipWalkthrough() {
  if (!layer) return;
  AudioManager.sfx('click');
  close();
}
/** Android geri tuşu: önceki adım; ilk adımda rehberi atlar. */
export function backWalkthrough() {
  if (!layer) return;
  if (step === 0) { skipWalkthrough(); return; }
  step--;
  render();
}

/* ---------------- Tek seferlik ipuçları ---------------- */
const HINTS = {
  console: { target: '#bottomBar [data-tab="studio"]', text: 'Buradan Stüdyo\'ya gir ve ilk oyun kartını oluştur.' },
  studio: { target: '#viewStudio [data-action="generateQuickPreset"]', text: 'Fotoğrafın yok mu? Rastgele Üret ile hemen bir karakter dene.' }
};
let hint = null, hintTarget = null, hintRaf = 0;

function placeHint() {
  hintRaf = 0;
  if (!hint) return;
  const r = hintTarget.getBoundingClientRect(), w = hint.offsetWidth, h = hint.offsetHeight, vw = document.documentElement.clientWidth;
  const cx = r.left + r.width / 2;
  const x = Math.max(12, Math.min(vw - w - 12, cx - w / 2));
  const below = r.top - h - 12 < 64; // üst çubuğun altına girmesin
  hint.classList.toggle('below', below);
  hint.style.left = `${Math.round(x)}px`;
  hint.style.top = `${Math.round(below ? r.bottom + 12 : r.top - h - 12)}px`;
  hint.style.setProperty('--ax', `${Math.round(Math.max(18, Math.min(w - 18, cx - x)))}px`);
}
const queuePlace = () => { if (!hintRaf) hintRaf = requestAnimationFrame(placeHint); };

export function hideHint() {
  if (!hint) return;
  hint.remove(); hint = null;
  hintTarget.removeEventListener('click', hideHint);
  hintTarget = null;
  window.removeEventListener('scroll', queuePlace);
  window.removeEventListener('resize', queuePlace);
  if (hintRaf) { cancelAnimationFrame(hintRaf); hintRaf = 0; }
}
/** Sekme değişince ve rehber kapanınca çağrılır; ipucu her ekran için yalnızca bir kez gösterilir. */
export function maybeShowHint(tab) {
  hideHint();
  const h = HINTS[tab];
  if (!h || layer || !has(WALKTHROUGH_KEY) || has(HINT_KEYS[tab])) return;
  const target = document.querySelector(h.target);
  if (!target || !target.offsetWidth) return;
  mark(HINT_KEYS[tab]);
  hintTarget = target;
  hint = document.createElement('button');
  hint.type = 'button';
  hint.id = 'wtHint';
  hint.className = 'wt-hint';
  hint.dataset.action = 'hideHint';
  hint.innerHTML = `${ico('light-bulb')}<span class="wt-hint-text">${h.text}</span><span class="wt-hint-ok">Anladım</span>`;
  document.body.appendChild(hint);
  target.addEventListener('click', hideHint);
  window.addEventListener('scroll', queuePlace, { passive: true });
  window.addEventListener('resize', queuePlace);
  placeHint();
  queuePlace(); // EN çevirisi boyutu değiştirebilir: sonraki karede bir kez daha hizala
}

/** Açılışta bir kez (main.js): ilk kullanımda rehber, değilse bekleyen ipucu. */
export function initWalkthrough() {
  afterSplash(() => { if (has(WALKTHROUGH_KEY)) maybeShowHint(state.currentTab); else openWalkthrough(); });
}
