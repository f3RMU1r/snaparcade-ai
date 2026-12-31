/* SnapArcade — core/share.js (v2.8.0)
 * Android yerel paylaşım menüsü (Web Share API + güvenli masaüstü yedeği):
 *  - shareCard(id): 420x580 kart PNG görselini + Play Store bağlantısını paylaşır
 *  - shareScore(): Son tur skorunu / zaferini + Play Store bağlantısını paylaşır
 *  - shareApp(): v2.8.2 uygulamanın kendisini paylaşır (Ayarlar)
 * Kullanıcı onayı olmadan mesaj göndermez; Android paylaşım penceresini açar.
 */
import { AudioManager } from './audio-manager.js';
import { t } from './i18n.js';
import { state } from './state.js';
import { buildCardCanvas } from '../studio/studio.js';
import { getLastRoundInfo, showToast } from '../ui/ui.js';

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.redcakestudio.snaparcadeai';

function canvasToBlob(cv) {
  return new Promise((resolve) => cv.toBlob((b) => resolve(b), 'image/png'));
}

async function copyFallback(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(t('{i:check-mark-button} Paylaşım metni panoya kopyalandı!', '{i:check-mark-button} Share text copied to clipboard!'));
      return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}

export async function shareCard(id) {
  const c = state.cards.find((x) => x.id === id);
  if (!c) return;
  AudioManager.sfx('click');
  const cv = await buildCardCanvas(c);
  if (!cv) return;
  const title = `SnapArcade — ${c.name}`;
  const text = t(
    `SnapArcade'de ${c.name} (${c.rarity}) kartımı oluşturdum! Sen de kendi fotoğrafını oyuna çevir: ${PLAY_STORE_URL}`,
    `I created my ${c.name} (${c.rarity}) card in SnapArcade! Turn your own photos into playable heroes: ${PLAY_STORE_URL}`
  );
  try {
    const blob = await canvasToBlob(cv);
    if (blob && typeof File === 'function' && navigator.share && navigator.canShare) {
      const file = new File([blob], `${c.name.replace(/\s+/g, '_')}_SnapArcade.png`, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title, text });
        return;
      }
    }
    if (navigator.share) {
      await navigator.share({ title, text, url: PLAY_STORE_URL });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const copied = await copyFallback(text);
  if (!copied) {
    const a = document.createElement('a');
    a.download = `${c.name.replace(/\s+/g, '_')}_SnapArcade.png`;
    a.href = cv.toDataURL('image/png');
    a.click();
    showToast(t('{i:inbox-tray} Kart görseli indirildi!', '{i:inbox-tray} Card image downloaded!'));
  }
}

export async function shareScore() {
  AudioManager.sfx('click');
  const r = getLastRoundInfo();
  const modeLabel = r.modeName || 'SnapArcade';
  const scoreTxt = Number(r.score || 0).toLocaleString('en-US');
  const title = `SnapArcade — ${modeLabel}`;
  const text = r.won
    ? t(
      `SnapArcade ${modeLabel} modunda ${scoreTxt} puanla zafer kazandım! Rekorumu geçebilir misin?`,
      `I won in SnapArcade ${modeLabel} with ${scoreTxt} points! Can you beat my score?`
    )
    : t(
      `SnapArcade ${modeLabel} modunda ${scoreTxt} puan yaptım! Sen kaç yapabilirsin?`,
      `I scored ${scoreTxt} points in SnapArcade ${modeLabel}! How far can you go?`
    );
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url: PLAY_STORE_URL });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  await copyFallback(`${text} ${PLAY_STORE_URL}`);
}

/** Metni panoya kopyalar; Clipboard API yoksa / reddederse eski yöntem (WebView yedeği). */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* yedeğe geç */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.readOnly = true;
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* desteklenmiyor */ }
  ta.remove();
  return ok;
}
/** v2.8.2 Ayarlar > Uygulamayı Paylaş. Android WebView navigator.share desteklemez: orada bağlantı kopyalanır. */
export async function shareApp() {
  AudioManager.sfx('click');
  const text = t("Fotoğrafını oyun kartına çevir, 5 farklı arcade oyununda yarış! SnapArcade'i sen de dene:");
  if (navigator.share) {
    try { await navigator.share({ title: 'SnapArcade', text, url: PLAY_STORE_URL }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const ok = await copyText(`${text} ${PLAY_STORE_URL}`);
  showToast(ok ? '{i:link} Bağlantı kopyalandı' : '{i:warning} Bağlantı kopyalanamadı');
}
