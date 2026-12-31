/* SnapArcade — ui/support.js (v2.8.2)
 * Ayarlar > Yardım ve Destek: Uygulamayı Puanla, Geri Bildirim Gönder, Yenilikler + oyun sonu puanlama kartı.
 *  - Puanlama kartı: 3 tamamlanan oyundan sonra yalnızca oyun sonu ekranında BİR kez. "Daha Sonra" denirse 10 oyun
 *    sonra son bir kez daha sorulur; "Puanla" / "Bir Daha Gösterme" / yanıtsız bırakma sonrasında bir daha çıkmaz.
 *    Oyun sayısı mevcut kayıttan yalnızca OKUNUR (state.ads.totalGames); kart durumu kendi anahtarında durur.
 *  - Yenilikler: 'snaparcade_whatsnew_282' yoksa, rehberi daha önce tamamlamış kullanıcıya açılışta bir kez.
 *  - Capacitor'da market:, mailto: ve dış https adresleri sistem uygulamasında açılır (Bridge.launchIntent).
 */
import { APP_VERSION, FEEDBACK_EMAIL, MARKET_URL } from '../config/app.js';
import { AudioManager } from '../core/audio-manager.js';
import { getFlag, hasFlag, setFlag } from '../core/flags.js';
import { t } from '../core/i18n.js';
import { PLAY_STORE_URL } from '../core/share.js';
import { state } from '../core/state.js';
import { showToast } from './ui.js';

const ico = (id) => `<img class="ico" src="css/icons/${id}.webp" alt="" aria-hidden="true" draggable="false" decoding="async">`;

/* ---------------- Dış bağlantılar ---------------- */
const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
/** Özel şemalı adresi açar; başka uygulama öne gelmezse (sayfa odakta kaldıysa) yedeği çalıştırır. */
let leaveTimer = 0;
function openScheme(url, onFail) {
  if (leaveTimer) return; // çift dokunma
  const left = () => { clearTimeout(leaveTimer); off(); };
  const onVis = () => { if (document.hidden) left(); };
  const off = () => {
    leaveTimer = 0;
    window.removeEventListener('blur', left);
    window.removeEventListener('pagehide', left);
    document.removeEventListener('visibilitychange', onVis);
  };
  window.addEventListener('blur', left);
  window.addEventListener('pagehide', left);
  document.addEventListener('visibilitychange', onVis);
  leaveTimer = setTimeout(() => { off(); onFail(); }, 1800);
  window.location.href = url;
}
function openStoreWeb() {
  if (isNative()) { window.location.href = PLAY_STORE_URL; return; }
  const w = window.open(PLAY_STORE_URL, '_blank');
  if (w) w.opener = null; else window.location.href = PLAY_STORE_URL;
}
export function rateApp() {
  AudioManager.sfx('click');
  finishRate();
  // market: yalnızca Android'de tanımlıdır; diğer cihazlarda doğrudan web sayfası
  if (isNative() || /Android/i.test(navigator.userAgent)) openScheme(MARKET_URL, openStoreWeb);
  else openStoreWeb();
}
export function sendFeedback() {
  AudioManager.sfx('click');
  if (!FEEDBACK_EMAIL.includes('@')) { // adres henüz yazılmadı (config/app.js)
    showToast('{i:warning} Geri bildirim adresi henüz ayarlanmadı.');
    return;
  }
  const subject = `SnapArcade v${APP_VERSION} ${t('Geri Bildirim')}`;
  openScheme(`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}`,
    () => showToast(`${t('E-posta uygulaması açılamadı. Adresimiz:')} ${FEEDBACK_EMAIL}`, { priority: true }));
}

/* ---------------- Oyun sonu puanlama kartı ---------------- */
export const RATE_KEY = 'snaparcade_rate_v1', RATE_AFTER = 3, RATE_LATER = 10;
const games = () => Number(state.ads && state.ads.totalGames) || 0;
function readRate() {
  try { return JSON.parse(getFlag(RATE_KEY)) || null; } catch (e) { return null; }
}
const writeRate = (r) => setFlag(RATE_KEY, JSON.stringify(r));
const rateBox = () => document.getElementById('rewRate');
/** Tur bitince (ödül ekranı hazırlanırken) çağrılır. */
export function renderRateCard() {
  const box = rateBox(), r = readRate();
  if (!box) return;
  const due = !r ? games() >= RATE_AFTER : r.s === 'later' && games() >= r.at + RATE_LATER;
  box.classList.toggle('hidden', !due);
  if (!due) { box.textContent = ''; return; }
  writeRate({ s: r ? 'last' : 'shown', at: games() });
  box.innerHTML = `
    <div class="rate-title">${ico('star')}<span>SnapArcade'i beğendin mi?</span></div>
    <button type="button" data-action="rateApp" class="rate-yes arcade-btn">Puanla</button>
    <div class="rate-row">
      <button type="button" data-action="rateLater" class="rate-alt">Daha Sonra</button>
      <button type="button" data-action="rateNever" class="rate-alt">Bir Daha Gösterme</button>
    </div>`;
}
function hideRate() { const b = rateBox(); if (b) { b.classList.add('hidden'); b.textContent = ''; } }
function finishRate() { writeRate({ s: 'done', at: games() }); hideRate(); }
export function rateLater() {
  AudioManager.sfx('click');
  const r = readRate();
  writeRate({ s: r && r.s === 'last' ? 'done' : 'later', at: games() });
  hideRate();
}
export function rateNever() { AudioManager.sfx('click'); finishRate(); }

/* ---------------- Yenilikler ---------------- */
export const WHATSNEW_KEY = 'snaparcade_whatsnew_282';
const NEWS = [
  ['light-bulb', 'İlk açılış rehberi ve kısa ipuçları'],
  ['link', 'Uygulamayı arkadaşlarınla paylaş'],
  ['star', 'Uygulamayı Google Play\'de puanla'],
  ['inbox-tray', 'Bize tek dokunuşla geri bildirim gönder']
];
let news = null, newsClosed = null, newsFocus = null;
export const isWhatsNewOpen = () => !!news;
function onNewsKey(e) {
  if (e.key === 'Escape' || e.key === 'Tab') e.preventDefault(); // tek düğme var: odak pencerede kalır
  if (e.key === 'Escape') closeWhatsNew();
}
function showWhatsNew(onClose = null) {
  if (news) return;
  setFlag(WHATSNEW_KEY);
  newsClosed = onClose;
  newsFocus = document.activeElement;
  news = document.createElement('div');
  news.id = 'whatsNew';
  news.className = 'wt-layer';
  news.dataset.action = 'closeWhatsNew'; // pencerenin neresine dokunulursa dokunulsun kapanır
  news.innerHTML = `
    <div class="wt-card wn-card" role="dialog" aria-modal="true" aria-labelledby="wnTitle">
      <div class="wt-tag"><span>Sürüm</span> <span>${APP_VERSION}</span></div>
      <h2 id="wnTitle" class="wt-title font-display">Yenilikler</h2>
      <ul class="wn-list">${NEWS.map(([i, n]) => `<li>${ico(i)}<span>${n}</span></li>`).join('')}</ul>
      <button type="button" class="wt-next arcade-btn">Anladım</button>
    </div>`;
  document.body.appendChild(news);
  document.addEventListener('keydown', onNewsKey);
  news.querySelector('.wt-next').focus({ preventScroll: true });
}
export function closeWhatsNew() {
  if (!news) return;
  AudioManager.sfx('click');
  document.removeEventListener('keydown', onNewsKey);
  news.remove(); news = null;
  if (newsFocus && newsFocus.isConnected && newsFocus !== document.body) newsFocus.focus({ preventScroll: true });
  const fn = newsClosed; newsClosed = newsFocus = null;
  if (fn) fn();
}
/** Açılışta (rehber tamamlanmışsa): bu sürüm için bir kez. Gösterdiyse true. */
export function showWhatsNewOnce(onClose) {
  if (hasFlag(WHATSNEW_KEY)) return false;
  showWhatsNew(onClose);
  return true;
}
/** Ayarlar > Yenilikler: istendiğinde yeniden açar. */
export function openWhatsNew() { AudioManager.sfx('click'); showWhatsNew(); }
