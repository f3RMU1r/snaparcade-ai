/* SnapArcade AI — ui/ui.js
 * Arayüz: sekmeler, toast, görevler, API modalı, 1-50 Bölüm Haritası, bölüm açılış kartı, oyun kartı seviye seçicileri,
 * koleksiyon, ödül modalı (finishGame, "Sonraki Seviye") ve arka plan yıldız alanı.
 */
import { LEVEL_MODES, MAX_LEVEL, WORLDS, isBossLevel, worldOf } from '../config/worlds.js';
import { AudioManager } from '../core/audio-manager.js';
import { launchGame, setCurrentGame, stopGameLoop } from '../core/engine.js';
import { ensureStarterSprites, getActiveHero, getActiveMap, getActiveWeapon, levelStarTotal, progressQuest, saveState, state } from '../core/state.js';
import { imageCache } from '../core/storage.js';
import { getLoadout } from '../core/loadout.js';
import { Run } from '../core/run.js';
import { cardUpg } from '../core/economy.js';
import { cardUpgradeHTML, refreshEconomyHud } from './shop.js';
import { afterRound, offerContinue, onRoundRewardShown } from './adui.js';
import { noteRoundEnd } from '../core/ads.js';
import { GAMES, GAME_IDS, MODE_LAUNCH_OPTS, MODE_TITLES, nextGameId } from '../games/registry.js';
import { apexState, getStage, getVehicle } from '../config/apex.js';
import { renderApexStageChips } from './garage.js';
import { goldBoostMul } from '../core/rewards.js';
import { leaveGameFs } from './fullscreen.js';
import { refreshBoostChip, showBoostNote } from './rewardui.js';
import { renderFusionLab, renderStudioSide } from '../studio/studio.js';
import { heroXpNeed, levelGold } from '../config/difficulty.js';

/* =========================================================================
   2. ANIMATED STARFIELD BACKGROUND (PAUSES DURING GAMEPLAY)
   ========================================================================= */
(function initStarfield() {
  const c = document.getElementById('bgStarfield');
  const g = c.getContext('2d');
  let W = 0, H = 0, stars = [];
  const PAL = ['#ff5500', '#ffb703', '#38bdf8', '#cbd5e1'];
  const resize = () => {
    W = c.width = window.innerWidth;
    H = c.height = window.innerHeight;
    stars = Array.from({ length: 40 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      w: Math.random() * 1.8 + 0.9, h: Math.random() * 6 + 3,
      vy: Math.random() * 0.34 + 0.12,
      col: PAL[Math.floor(Math.random() * PAL.length)],
      a: Math.random() * 0.45 + 0.25
    }));
  };
  window.addEventListener('resize', resize);
  resize();
  function tick() {
    if ((typeof state === 'undefined' || state.currentTab !== 'game') && !document.hidden) {
      g.clearRect(0, 0, W, H);
      // Kinetic Motorsport telemetri ufuk izgarasi (tek toplu cizim, hafif GPU)
      g.strokeStyle = 'rgba(255, 85, 0, 0.055)';
      g.lineWidth = 1;
      g.beginPath();
      const hy = Math.round(H * 0.64);
      for (let y = hy; y < H; y += 36) { g.moveTo(0, y); g.lineTo(W, y); }
      const cx = W * 0.5;
      for (let k = -3; k <= 3; k++) {
        g.moveTo(cx + k * (W * 0.09), hy);
        g.lineTo(cx + k * (W * 0.28), H);
      }
      g.stroke();
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.y += s.vy;
        if (s.y > H) { s.y = -s.h; s.x = Math.random() * W; }
        g.globalAlpha = s.a;
        g.fillStyle = s.col;
        g.fillRect(s.x, s.y, s.w, s.h);
      }
      g.globalAlpha = 1;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
// ---- Bölüm haritası modalı ----
export function openLevelMap(mode) {
  AudioManager.sfx('click');
  const prog = state.levelProgress[mode];
  state.selectedLevel[mode] = Math.min(state.selectedLevel[mode], prog);
  document.getElementById('levelMapTitle').textContent = `{i:world-map} ${MODE_TITLES[mode]}`;
  document.getElementById('levelMapSub').textContent = `Açık: ${prog}/${MAX_LEVEL} • {i:star} ${levelStarTotal(mode)}/${MAX_LEVEL * 3} • açık bölüme dokun`;
  const body = document.getElementById('levelMapBody');
  body.innerHTML = WORLDS.map((w) => {
    const cells = [];
    for (let L = w.from; L <= w.to; L++) {
      const open = L <= prog, st = state.levelStars[mode][L] || 0, sel = L === state.selectedLevel[mode];
      cells.push(`<button ${open ? `data-action="pickLevelFromMap" data-args='["${mode}", ${L}]'` : 'disabled'} aria-label="Bölüm ${L}${open ? '' : ' kilitli'}"
        class="relative aspect-square min-w-0 rounded-xl border text-center flex flex-col items-center justify-center leading-none
        ${open ? 'bg-slate-800/90 border-white/15 active:scale-95' : 'bg-slate-900/60 border-white/5 opacity-60'} ${sel ? 'ring-2 ring-cyan-300' : ''}">
        <span class="text-[13px] font-black ${open ? 'text-white' : 'text-slate-500'}">${L}</span>
        <span class="text-[9px] mt-0.5 whitespace-nowrap">${open ? (st ? '{i:star}'.repeat(st) : (isBossLevel(L) ? '{i:crown}' : '·')) : '{i:locked}'}</span>
      </button>`);
    }
    return `<section>
      <div class="mb-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r ${w.pal.head} text-white text-xs font-black flex items-center justify-between gap-2">
        <span class="truncate">${w.emoji} Dünya ${w.id}: ${w.name}</span><span class="shrink-0 opacity-90">Sv. ${w.from}–${w.to}</span>
      </div>
      <div class="grid grid-cols-5 gap-1.5">${cells.join('')}</div>
    </section>`;
  }).join('');
  document.getElementById('levelMapModal').classList.remove('hidden');
  const cur = body.querySelector('.ring-2');
  if (cur) cur.scrollIntoView({ block: 'center' });
}
export function closeLevelMap() { document.getElementById('levelMapModal').classList.add('hidden'); }
export function pickLevelFromMap(mode, L) {
  if (L > state.levelProgress[mode]) return;
  state.selectedLevel[mode] = L;
  saveState();
  closeLevelMap();
  renderLevelUI();
  launchGame(mode, { ...MODE_LAUNCH_OPTS[mode], level: L });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLevelMap(); });
// ---- Bölüm açılış kartı (1.3 sn, oyun bu sürede donuk bekler) ----
export let chapterCardTimer = null;
export function showChapterCard(bp) {
  const card = document.getElementById('chapterCard');
  const box = document.getElementById('chapterCardBox');
  const w = bp.world;
  box.style.borderColor = w.pal.a;
  box.style.boxShadow = `0 0 0 1px ${w.pal.b}55, 0 10px 40px rgba(0,0,0,0.6)`;
  const worldEl = document.getElementById('chapterCardWorld');
  worldEl.textContent = `${w.emoji} DÜNYA ${w.id} • ${w.name}`;
  worldEl.style.color = w.pal.a;
  document.getElementById('chapterCardTitle').textContent = `BÖLÜM ${bp.level} — ${bp.title}${bp.boss && bp.mode !== 'sky' ? ' {i:crown}' : ''}`;
  const rules = document.getElementById('chapterCardRules');
  rules.replaceChildren(...bp.rules.slice(0, 3).map((r) => { const d = document.createElement('div'); d.textContent = r; return d; }));
  card.classList.remove('hidden');
  if (chapterCardTimer) clearTimeout(chapterCardTimer);
  chapterCardTimer = setTimeout(() => card.classList.add('hidden'), 1300);
}
export function hideChapterCard() {
  if (chapterCardTimer) clearTimeout(chapterCardTimer);
  document.getElementById('chapterCard')?.classList.add('hidden');
}
export function changeLevel(mode, delta) {
  const max = state.levelProgress[mode];
  const next = Math.max(1, Math.min(max, state.selectedLevel[mode] + delta));
  if (next === state.selectedLevel[mode]) return;
  state.selectedLevel[mode] = next;
  AudioManager.sfx('click');
  saveState();
  renderLevelUI();
}
export function renderLevelUI() {
  LEVEL_MODES.forEach((m) => {
    const slot = document.getElementById(`lvl-${m}`);
    if (!slot) return;
    const prog = state.levelProgress[m], sel = state.selectedLevel[m], stars = levelStarTotal(m);
    const selStars = state.levelStars[m][sel] || 0;
    const boss = (m === 'arena' || m === 'smash' || m === 'platformer') && isBossLevel(sel);
    const btn = 'w-8 h-8 shrink-0 rounded-lg bg-slate-800 border border-white/15 text-base font-black leading-none text-slate-100 disabled:opacity-30 disabled:cursor-not-allowed';
    const w = worldOf(sel);
    slot.innerHTML = `
      <button data-action="openLevelMap" data-args='["${m}"]' class="km-world-bar arcade-btn w-full mb-1.5 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r ${w.pal.head} text-white text-[11px] font-black">
        <span class="truncate">${w.emoji} Dünya ${w.id}: ${w.name}</span><span class="shrink-0">{i:world-map} Bölüm Haritası</span>
      </button>
      <div class="km-lvl-box flex items-center justify-between gap-2 bg-slate-900/80 px-3 py-2 rounded-xl text-xs">
        <div class="min-w-0">
          <div class="font-black text-white whitespace-nowrap">Seviye ${prog} / ${MAX_LEVEL}</div>
          <div class="text-[11px] font-bold text-amber-300 whitespace-nowrap">{i:star} ${stars}/${MAX_LEVEL * 3}</div>
        </div>
        <div class="flex items-center gap-1 shrink-0" role="group" aria-label="Seviye seçici">
          <button class="${btn}" data-action="changeLevel" data-args='["${m}", -1]' aria-label="Önceki seviye" ${sel <= 1 ? 'disabled' : ''}>&lt;</button>
          <div class="w-[58px] text-center leading-tight">
            <div class="font-black text-cyan-200 whitespace-nowrap">Sv. ${sel}</div>
            <div class="text-[10px] text-amber-300 whitespace-nowrap">${boss ? '{i:crown} BOSS' : (selStars ? '{i:star}'.repeat(selStars) : '—')}</div>
          </div>
          <button class="${btn}" data-action="changeLevel" data-args='["${m}", 1]' aria-label="Sonraki seviye" ${sel >= prog ? 'disabled' : ''}>&gt;</button>
        </div>
      </div>`;
  });
  // Vitrin kartlarındaki "Oyna" düğmeleri seçili seviyeyi gösterir
  GAME_IDS.forEach((id) => {
    const el = document.getElementById(GAMES[id].card.playBtnId);
    if (!el) return;
    if (LEVEL_MODES.includes(id)) el.textContent = `{i:play-button} Oyna • Sv. ${state.selectedLevel[id]}`;
    else if (id === 'apex') { const st = getStage(apexState().stage); el.textContent = `{i:play-button} ${st.icon} Etap ${st.id} • ${getVehicle(apexState().vehicle).name}`; } // v1.7.0: etap + araç
  });
}
/* ---- Vitrin oyun kartları (kayıt defterinden) ----
   Yeni bir oyun GAMES'e eklendiğinde kartı otomatik çıkar. Skor öğe kimlikleri (hsPlatformer vb.) korunur. */
export function renderGameCards() {
  const box = document.getElementById('gameShowcase');
  if (!box) return;
  box.innerHTML = GAME_IDS.map((id) => {
    const g = GAMES[id], c = g.card;
    const scores = c.scores.map((sc) => `<span class="card-chip" title="${sc.label}">${sc.icon} <span id="${sc.id}">0</span></span>`).join('');
    const alt = c.altArgs
      ? `<button data-action="${c.altAction || 'launchGame'}" data-args='${c.altArgs}' class="km-alt-btn arcade-btn btn-3d shrink-0 px-3.5 py-3 rounded-2xl bg-slate-800 border border-white/15 text-slate-100 font-black text-xs">${c.altLabel}</button>`
      : '';
    return `
      <article class="game-card km-card rounded-3xl overflow-hidden border ${c.ring} bg-slate-900/90 flex flex-col" data-game="${id}">
        <div class="card-art h-32 sm:h-36 bg-gradient-to-br ${c.art}">
          <span class="km-card-stripe" aria-hidden="true"></span>
          <span class="card-emoji km-art-ico absolute right-4 bottom-1 z-10 text-[72px] leading-none select-none" aria-hidden="true">${c.emoji}</span>
          <span class="card-chip km-genre-chip absolute left-3 top-3 z-10">${c.genre}</span>
          <div class="absolute right-3 top-3 z-10 flex gap-1.5">${scores}</div>
          <span class="km-music-tag absolute left-3 bottom-3 z-10 text-[10px] font-black text-white/85">{i:gi-music} ${c.music}</span>
        </div>
        <div class="km-card-body p-4 pt-3 flex flex-col gap-3 flex-1">
          <div>
            <h3 class="km-card-title font-display text-lg font-black text-white leading-tight">${c.title}</h3>
            <p class="text-xs text-slate-300 leading-snug mt-1">${c.desc}</p>
          </div>
          <div id="lvl-${id}" data-level-ui="${id}"></div>${c.stageUI ? '\n          <div id="apexStages" class="apex-stages" aria-label="Etap seçimi"></div>' : ''}
          <div class="flex gap-2 mt-auto">
            <button id="${c.playBtnId}" data-action="launchGame" data-args='${c.playArgs}' class="km-play-btn arcade-btn btn-3d flex-1 py-3 rounded-2xl bg-gradient-to-r ${c.btn} text-slate-950 font-black text-sm">{i:play-button} Oyna</button>
            ${alt}
          </div>
        </div>
      </article>`;
  }).join('');
}
// Duraklatma menüsündeki hızlı oyun seçici (aktif oyun işaretli)
export function renderPauseGamePicker(current) {
  const box = document.getElementById('pauseGamePicker');
  if (!box) return;
  box.innerHTML = GAME_IDS.map((id) => {
    const c = GAMES[id].card, on = id === current;
    return `<button data-action="switchGameQuick" data-args='["${id}"]' ${on ? 'aria-current="true"' : ''}
      class="arcade-btn btn-3d flex flex-col items-center gap-0.5 py-2 rounded-2xl border ${on ? 'border-cyan-300 bg-cyan-500/20' : 'border-white/15 bg-slate-800'}">
      <span class="text-2xl leading-none">${c.emoji}</span><span class="text-[10px] font-black text-slate-100">${c.short}</span></button>`;
  }).join('');
}
// Hızlı geçiş: başka bir oyunu kendi varsayılan modunda, seçili seviyesinde başlat
export function switchGameQuick(id) {
  if (!GAMES[id]) return;
  document.getElementById('rewardModal').classList.add('hidden');
  launchGame(id, { ...GAMES[id].launchOpts });
}
export function playNextGame() {
  switchGameQuick(nextGameId(state.lastMode || GAME_IDS[0]));
}
// Alt çubuktaki {i:world-map}: son oynanan (yoksa ilk) oyunun Bölüm Haritası
export function openLastLevelMap() {
  const m = LEVEL_MODES.includes(state.lastMode) ? state.lastMode : LEVEL_MODES[0];
  openLevelMap(m);
}
/* =========================================================================
   5. UI NAVIGATION, TOAST, QUESTS & API MODAL
   ========================================================================= */
export let toastTimer = null;
export let toastLockUntil = 0;
export function showToast(msg, opts = {}) {
  // Depolama uyarıları birkaç saniye ekranda kalır; ardından gelen sıradan mesajlar onu ezmez
  if (!opts.priority && Date.now() < toastLockUntil) return;
  if (opts.priority) toastLockUntil = Date.now() + 4500;
  const box = document.getElementById('toastBox');
  document.getElementById('toastMsg').textContent = msg;
  box.style.opacity = '1';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.style.opacity = '0'; }, opts.priority ? 4500 : 2400);
}
export function switchTab(tab, opts = {}) {
  // v2.4.0: açılıştaki ilk sekme sessiz (tıklama sesi ses grafiğini — AudioContext, yankı, müzik oturumu — dokunuştan
  // önce kurduruyordu; dokunuştan önce zaten duyulamaz). İlk dokunuşta AudioManager.unlock() kurar.
  if (!opts.boot) AudioManager.sfx('click');
  if (tab !== 'console' && tab !== 'game') ensureStarterSprites(); // koleksiyon / stüdyo / füzyon kart görselleri
  if (state.currentTab === 'game' && tab !== 'game') {
    stopGameLoop();
    setCurrentGame(null);
    AudioManager.setIntensity(0);
  }
  const prevTab = state.currentTab;
  state.currentTab = tab;
  document.body.classList.toggle('in-game', tab === 'game');
  ['Studio', 'Console', 'Collection', 'Fusion', 'Quests', 'Game'].forEach((name) => {
    const el = document.getElementById('view' + name);
    if (!el) return;
    const show = name.toLowerCase() === tab;
    el.classList.toggle('hidden', !show);
    // Sekme girişi: kısa opacity + transform animasyonu (yalnızca gerçekten sekme değişince)
    if (show && prevTab !== tab) { el.classList.remove('view-enter'); void el.offsetWidth; el.classList.add('view-enter'); }
  });
  // Alt gezinme çubuğu: aktif sekme vurgusu (Görevler üst bardan açılır)
  document.querySelectorAll('#bottomBar .nav-btn[data-tab]').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('is-active', active);
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  // Oyundan menüye dönüş: oyun müziği 0 gecikmeyle kesilir, menü müziği normal seviyede başlar
  if (prevTab === 'game' && tab !== 'game') { AudioManager.enterMenu(); leaveGameFs({ exitDoc: true }); } // v1.7.0: normal düzen + belge tam ekranından çık
  else if (tab !== 'game') AudioManager.playMusic('lobby');
  if (tab === 'studio') renderStudioSide();
  if (tab === 'console') renderConsoleLoadout();
  if (tab === 'collection') renderCollection();
  if (tab === 'fusion') renderFusionLab();
  if (tab === 'quests') renderQuests();
  updateTopHud();
}
export function updateTopHud() {
  const rank = Math.floor(state.rankXp / 120) + 1;
  document.getElementById('hudRank').textContent = `Sv. ${rank}`;
  document.getElementById('hudGold').textContent = state.gold;
  const hs = document.getElementById('hudStarsTotal');
  if (hs) hs.textContent = LEVEL_MODES.reduce((sum, m) => sum + levelStarTotal(m), 0);
  document.getElementById('navColCount').textContent = state.cards.length;
  const hasClaimable = state.quests.some((q) => q.prog >= q.target && !q.claimed);
  document.getElementById('navQuestDot').classList.toggle('hidden', !hasClaimable);
  document.getElementById('hsPlatformer').textContent = state.highScores.platformer;
  document.getElementById('hsArena').textContent = state.highScores.arena;
  document.getElementById('hsSurvivor').textContent = state.highScores.survivor || 0;
  document.getElementById('hsSky').textContent = state.highScores.sky;
  document.getElementById('hsSmash').textContent = state.highScores.smash;
  const hsA = document.getElementById('hsApex');
  if (hsA) hsA.textContent = `${apexState().bestDist || 0}m`;
  renderApexStageChips(); // v1.7.0: kart üzerindeki etap seçimi
  renderLevelUI();
  refreshEconomyHud(); // {i:coin}/{i:star} bildirim noktaları + kuşanılan unvan
  refreshBoostChip();  // {i:high-voltage} 2x Altın Çarpanı rozeti
}
export function claimQuest(id) {
  const q = state.quests.find((x) => x.id === id);
  if (!q || q.claimed || q.prog < q.target) return;
  q.claimed = true;
  state.gold += q.gold;
  state.rankXp += q.xp;
  AudioManager.sfx('coin');
  showToast(`{i:trophy} +${q.gold} Altın ve +${q.xp} XP kazanıldı!`);
  saveState();
  renderQuests();
  updateTopHud();
}
export function renderQuests() {
  document.getElementById('questGoldDisplay').textContent = state.gold;
  const list = document.getElementById('questsList');
  list.innerHTML = state.quests.map((q) => {
    const pct = Math.min(100, Math.round((q.prog / q.target) * 100));
    const ready = q.prog >= q.target && !q.claimed;
    return `
      <div class="bg-slate-900/85 rounded-2xl p-4 border ${ready ? 'border-amber-400 shadow-lg shadow-amber-500/15' : 'border-white/10'} flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between">
            <span class="font-bold text-sm text-white">${q.title}</span>
            <span class="text-xs font-black text-[#ffd166]">+${q.gold} {i:coin} / +${q.xp} XP</span>
          </div>
          <p class="text-xs text-slate-400 mt-0.5">${q.desc}</p>
        </div>
        <div>
          <div class="flex justify-between text-[11px] font-bold mb-1">
            <span class="text-cyan-300">${q.prog} / ${q.target}</span>
            <span class="text-slate-400">${pct}%</span>
          </div>
          <div class="h-2 rounded-full bg-slate-800 overflow-hidden mb-2.5">
            <div class="h-full bg-gradient-to-r from-[#00f5d4] to-[#ffd166]" style="width:${pct}%"></div>
          </div>
          ${q.claimed
            ? `<div class="text-center py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-bold">{i:check-mark-button} Tamamlandı</div>`
            : ready
              ? `<button data-action="claimQuest" data-args='["${q.id}"]' class="arcade-btn w-full py-2 rounded-xl bg-gradient-to-r from-[#ffd166] to-orange-500 text-slate-950 font-black text-xs">{i:wrapped-gift} ÖDÜLÜ AL</button>`
              : `<div class="text-center py-1.5 rounded-xl bg-slate-800/80 text-slate-400 text-xs font-semibold">Devam Ediyor...</div>`
          }
        </div>
      </div>`;
  }).join('');
}
export function openApiModal() {
  AudioManager.sfx('click');
  document.getElementById('apiKeyInput').value = localStorage.getItem('snaparcade_gemini_key') || '';
  document.getElementById('apiModal').classList.remove('hidden');
}
export function closeApiModal() { document.getElementById('apiModal').classList.add('hidden'); }
export function saveApiKey() {
  const k = document.getElementById('apiKeyInput').value.trim();
  if (k) localStorage.setItem('snaparcade_gemini_key', k);
  else localStorage.removeItem('snaparcade_gemini_key');
  closeApiModal();
  showToast('{i:check-mark-button} Gemini AI ayarı kaydedildi!');
}
export function clearApiKey() {
  localStorage.removeItem('snaparcade_gemini_key');
  document.getElementById('apiKeyInput').value = '';
  showToast('{i:wastebasket} API anahtarı temizlendi.');
}
/* =========================================================================
   7. 3D HOLOGRAFİK KOLEKSİYON & PNG EXPORT
   ========================================================================= */
export function rarityStyle(r) {
  if (r === 'MİTİK') return 'from-[#00f5d4] via-[#ff2e93] to-[#ffd166] text-slate-950';
  if (r === 'EFSANEVİ') return 'from-amber-400 to-orange-500 text-slate-950';
  if (r === 'EPİK') return 'from-fuchsia-500 to-purple-600 text-white';
  return 'from-cyan-500 to-blue-600 text-white';
}
export function renderHoloCardHTML(c, withActions = true) {
  if (!c) return '';
  const isSelected = c.id === state.activeHeroId || c.id === state.activeMapId || c.id === state.activeWeaponId;
  return `
    <div class="holo-card-wrap">
      <div class="holo-card glass-panel rounded-3xl p-4 border-2 ${isSelected ? 'border-[#00f5d4]' : 'border-white/15'}">
        <div class="holo-foil"></div>
        <div class="flex items-center justify-between mb-2">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-gradient-to-r ${rarityStyle(c.rarity)}">${c.rarity}</span>
          <span class="text-[11px] font-bold text-slate-300">${c.element} • Sv.${c.lvl || 1}${cardUpg(c) > 1 ? ` • <span class="text-amber-300">Güç ${cardUpg(c)}</span>` : ''}</span>
        </div>
        <div class="w-full h-36 rounded-2xl bg-slate-950/90 border border-white/10 flex items-center justify-center overflow-hidden mb-3">
          <img src="${c.img}" class="max-h-full max-w-full object-contain" />
        </div>
        <div class="font-display text-base font-extrabold text-white truncate">${c.name}</div>
        <div class="text-[11px] text-[#00f5d4] font-bold truncate">{i:high-voltage} ${c.special}</div>
        <div class="text-[10px] italic text-slate-400 truncate mt-0.5 mb-2.5">"${c.quote}"</div>
        ${c.role !== 'map' ? `
          <div class="grid grid-cols-3 gap-1.5 text-center text-[11px] font-black mb-3">
            <div class="bg-slate-900/90 rounded-xl py-1 border border-white/5"><span class="text-rose-400">ATK</span> ${c.atk}</div>
            <div class="bg-slate-900/90 rounded-xl py-1 border border-white/5"><span class="text-cyan-400">DEF</span> ${c.def}</div>
            <div class="bg-slate-900/90 rounded-xl py-1 border border-white/5"><span class="text-amber-400">SPD</span> ${c.spd}</div>
          </div>` : ''}
        ${withActions ? `
          ${cardUpgradeHTML(c)}
          <div class="flex items-center gap-1.5">
            <button data-action="selectCard" data-args='["${c.id}"]' class="arcade-btn flex-1 py-2 rounded-xl ${isSelected ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50' : 'bg-gradient-to-r from-[#00f5d4] to-cyan-500 text-slate-950'} font-black text-xs">
              ${isSelected ? '{i:check-mark} Aktif' : 'Seç'}
            </button>
            <button data-action="exportCardPNG" data-args='["${c.id}"]' title="PNG İndir" class="arcade-btn px-2.5 py-2 rounded-xl bg-slate-800 border border-white/15 text-xs">{i:inbox-tray}</button>
            ${c.custom ? `<button data-action="deleteCard" data-args='["${c.id}"]' title="Sil" class="arcade-btn px-2.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-300">{i:wastebasket}</button>` : ''}
          </div>` : ''}
      </div>
    </div>`;
}
export function bindHoloTilt() {
  document.querySelectorAll('.holo-card').forEach((card) => {
    card.onmousemove = (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `rotateY(${x * 16}deg) rotateX(${-y * 16}deg)`;
    };
    card.onmouseleave = () => { card.style.transform = 'rotateY(0deg) rotateX(0deg)'; };
  });
}
export function setColFilter(f) {
  state.colFilter = f;
  AudioManager.sfx('click');
  document.querySelectorAll('.cf-btn').forEach((b) => {
    const a = b.dataset.cf === f;
    b.className = `cf-btn px-3 py-1 rounded-lg ${a ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-400'}`;
  });
  renderCollection();
}
export function renderCollection() {
  const list = state.colFilter === 'all' ? state.cards : state.cards.filter((c) => c.role === state.colFilter);
  document.getElementById('collectionGrid').innerHTML = list.map((c) => renderHoloCardHTML(c, true)).join('');
  bindHoloTilt();
}
export function selectCard(id) {
  const c = state.cards.find((x) => x.id === id);
  if (!c) return;
  if (c.role === 'hero') state.activeHeroId = c.id;
  if (c.role === 'map') state.activeMapId = c.id;
  if (c.role === 'weapon') state.activeWeaponId = c.id;
  AudioManager.sfx('click');
  saveState();
  showToast(`{i:check-mark-button} ${c.name} aktif seçildi!`);
  if (state.currentTab === 'collection') renderCollection();
  if (state.currentTab === 'studio') renderStudioSide();
  renderConsoleLoadout();
}
export function deleteCard(id) {
  state.cards = state.cards.filter((c) => c.id !== id);
  imageCache.delete(id);
  if (state.activeHeroId === id) state.activeHeroId = state.cards.find((c) => c.role === 'hero')?.id || '';
  if (state.activeMapId === id) state.activeMapId = state.cards.find((c) => c.role === 'map')?.id || '';
  if (state.activeWeaponId === id) state.activeWeaponId = state.cards.find((c) => c.role === 'weapon')?.id || '';
  AudioManager.sfx('click');
  saveState();
  renderCollection();
  updateTopHud();
}
export function renderConsoleLoadout() {
  const h = getActiveHero(), m = getActiveMap(), w = getActiveWeapon();
  if (h) { document.getElementById('ldHeroImg').src = h.img; document.getElementById('ldHeroName').textContent = `${h.name} (Sv.${h.lvl || 1})`; }
  if (m) { document.getElementById('ldMapImg').src = m.img; document.getElementById('ldMapName').textContent = m.name; }
  if (w) { document.getElementById('ldWeaponImg').src = w.img; document.getElementById('ldWeaponName').textContent = w.name; }
}
export let rewardAction = { type: 'replay' };
// extra: { stars: 1..3 (seviyeli galibiyette), goldMult: Boss çarpanı }
export function finishGame(won, score, modeName, subtitle, extra = {}) {
  // Can bitti: ödüllü reklam hazırsa "Reklam İzle ve Devam Et" teklifi (oyun başına 1 kez); bitiş ertelenir
  if (!won && offerContinue(() => finishGameNow(won, score, modeName, subtitle, extra))) return;
  finishGameNow(won, score, modeName, subtitle, extra);
}
function finishGameNow(won, score, modeName, subtitle, extra = {}) {
  // Faz 3: tur özeti (en yüksek kombo, rekor) alt başlığa eklenir; son puan rekor kontrolünden geçer
  Run.setScore(score);
  {
    const bits = [];
    if (Run.maxCombo >= 3) bits.push(`x${Run.maxCombo} kombo`);
    if (Run.recordBeaten) bits.push('{i:trophy} Yeni rekor!');
    if (bits.length) subtitle = `${subtitle || ''} • ${bits.join(' • ')}`.replace(/^ • /, '');
  }
  stopGameLoop();
  setCurrentGame(null);
  AudioManager.setIntensity(0);
  AudioManager.sfx(won ? 'win' : 'lose');

  const mode = state.lastMode;
  if (mode === 'sky') progressQuest('q_sky_300', score, 'max');
  if (mode === 'arena') {
    const lvRun = !!(state.lastOpts && state.lastOpts.level);
    if (lvRun && won) state.highScores.arena++;              // Sefer galibiyetleri (eski kayıtla uyumlu)
    if (!lvRun) state.highScores.survivor = Math.max(Number(state.highScores.survivor) || 0, score); // Sonsuz rekor
  } else if (score > (state.highScores[mode] || 0)) {
    state.highScores[mode] = score;
  }
  // Seviye bazlı en iyi skor (rekor motivasyonu için hedef)
  {
    const lv = state.lastOpts && state.lastOpts.level;
    if (lv && mode) {
      if (!state.bestByLevel[mode]) state.bestByLevel[mode] = {};
      if (score > (Number(state.bestByLevel[mode][lv]) || 0)) state.bestByLevel[mode][lv] = score;
    }
  }

  // ---- Seviye ilerlemesi ----
  const level = state.lastOpts && state.lastOpts.level;
  const levelRun = !!level;
  let stars = 0, unlocked = false, champion = false, championBonus = 0;
  if (levelRun && won) {
    stars = Math.max(1, Math.min(3, Math.round(extra.stars || 1)));
    const prev = state.levelStars[mode][level] || 0;
    if (stars > prev) state.levelStars[mode][level] = stars;
    if (level === state.levelProgress[mode] && level < MAX_LEVEL) {
      state.levelProgress[mode] = level + 1;
      unlocked = true;
    }
    if (level < MAX_LEVEL) state.selectedLevel[mode] = Math.min(level + 1, state.levelProgress[mode]);
    if (level === MAX_LEVEL) {
      champion = true;
      if (!state.champions[mode]) { state.champions[mode] = true; championBonus = 500; } // bonus yalnızca ilk şampiyonlukta
    }
  }

  const boostMul = goldBoostMul(); // v1.6.0: {i:high-voltage} 15 dk 2x Altın Çarpanı (reklam bonusu)
  const goldMult = (extra.goldMult || 1) * (getLoadout().coinMul || 1) * boostMul; // harita kartı: altın çarpanı
  // goldBonus: turda toplanan altınlar (Apex Climb) — altın çarpanından geçer, 2x reklam ödülüne dahildir
  // v1.9.0: kazanılan seviyenin tamamlama ödülü kademeli artar (12 x 1.3^((Sv-1)/5), Boss x2) — altın çarpanından geçer
  const lvGold = levelRun && won ? levelGold(level, isBossLevel(level)) : 0;
  const goldEarn = Math.round((Math.max(10, Math.round(score / 18) + (won ? 25 : 8)) + (extra.goldBonus || 0) + lvGold) * goldMult) + championBonus;
  const xpEarn = Math.max(15, Math.round(score / 12) + (won ? 35 : 12)) + (championBonus ? 300 : 0);
  state.gold += goldEarn;
  state.rankXp += xpEarn;

  const hero = getActiveHero();
  let leveledUp = false;
  if (hero) {
    hero.xp = (hero.xp || 0) + xpEarn;
    const need = heroXpNeed(hero.lvl || 1); // v1.9.0: x1.3 / seviye (eski lvl*100)
    if (hero.xp >= need) {
      hero.xp -= need;
      hero.lvl = (hero.lvl || 1) + 1;
      hero.atk = Math.min(99, hero.atk + 3);
      hero.def = Math.min(99, hero.def + 3);
      hero.spd = Math.min(99, hero.spd + 3);
      leveledUp = true;
    }
  }
  saveState();
  updateTopHud();

  document.getElementById('rewEmoji').textContent = won ? '{i:trophy}' : '{i:collision}';
  document.getElementById('rewTitle').textContent = won ? `${modeName} ZAFERİ!` : `${modeName} BİTTİ`;
  document.getElementById('rewSub').textContent = subtitle || 'Ödüllerin hesabına eklendi.';
  document.getElementById('rewScore').textContent = score;
  document.getElementById('rewGold').textContent = `+${goldEarn}`;
  noteRoundEnd();                 // reklam sıklığı sayaçları
  onRoundRewardShown(goldEarn);   // "{i:clapper-board} 2x Altın" (reklam hazırsa)
  showBoostNote(boostMul > 1);
  document.getElementById('rewXp').textContent = `+${xpEarn}`;
  if (hero) {
    document.getElementById('rewHeroName').textContent = hero.name;
    const needNow = heroXpNeed(hero.lvl || 1);
    const pct = Math.min(100, Math.round(((hero.xp || 0) / needNow) * 100));
    document.getElementById('rewXpBar').style.width = `${pct}%`;
    // sonraki kahraman seviyesine kalan XP (sade geri bildirim)
    document.getElementById('rewHeroLvl').textContent = `Seviye ${hero.lvl || 1} • ${Math.max(0, needNow - (hero.xp || 0))} XP kaldı`;
  }
  document.getElementById('rewLevelUpNote').classList.toggle('hidden', !leveledUp);
  const pt = document.getElementById('rewPlayerTitle'); // kuşanılan unvan (Ödül Yolu)
  if (pt) { pt.textContent = state.title ? `{i:label} ${state.title}` : ''; pt.classList.toggle('hidden', !state.title); }

  // Yıldızlar, şampiyonluk ve ana buton
  const starsEl = document.getElementById('rewStars');
  starsEl.classList.toggle('hidden', !(levelRun && won));
  if (levelRun && won) { starsEl.textContent = '{i:star}'.repeat(stars) + '{i:star-off}'.repeat(3 - stars); starsEl.setAttribute('aria-label', `${stars} yıldız`); }
  document.getElementById('rewChampion').classList.toggle('hidden', !champion);
  if (champion) {
    document.getElementById('rewEmoji').textContent = '{i:crown}';
    document.getElementById('rewTitle').textContent = '50/50 USTA ŞAMPİYON!';
    document.getElementById('rewChampion').textContent = championBonus
      ? `{i:crown} 50/50 USTA ŞAMPİYON! Bonus: +${championBonus} {i:coin} ve +300 XP`
      : '{i:crown} 50/50 USTA ŞAMPİYON! (Bonus ilk şampiyonlukta verildi)';
  } else if (levelRun) {
    document.getElementById('rewTitle').textContent = won ? `SV. ${level} TAMAMLANDI!` : `SV. ${level} BAŞARISIZ`;
    if (unlocked) document.getElementById('rewSub').textContent = `${subtitle || ''} Sv. ${level + 1} açıldı!`.trim();
    if (won && lvGold) document.getElementById('rewSub').textContent += ` • {i:sports-medal} Seviye ödülü +${Math.round(lvGold * goldMult)} {i:coin}`;
  }
  // Bitiş ekranı: seviye kazanıldıysa öne çıkan "Sonraki Seviye", her durumda Tekrar Oyna / Sonraki Oyun / Menü
  const mainBtn = document.getElementById('rewMainBtn');
  if (levelRun && won && level < MAX_LEVEL) {
    rewardAction = { type: 'next', level: level + 1 };
    mainBtn.textContent = `{i:play-button} Sonraki Seviye (Sv. ${level + 1})`;
  } else {
    rewardAction = { type: 'replay' };
  }
  mainBtn.classList.toggle('hidden', rewardAction.type !== 'next');
  document.getElementById('rewReplayBtn').innerHTML = levelRun && !won ? `{i:counterclockwise-arrows-button}<br>Tekrar Dene` : '{i:counterclockwise-arrows-button}<br>Tekrar Oyna';
  const nextC = GAMES[nextGameId(mode)].card;
  document.getElementById('rewNextGameBtn').innerHTML = `${nextC.emoji}<br>Sonraki Oyun`;
  document.getElementById('rewNextGameBtn').setAttribute('aria-label', `Sonraki oyun: ${GAMES[nextGameId(mode)].mapTitle}`);
  document.getElementById('rewardModal').classList.remove('hidden');
}
export function rewardMainAction() {
  const a = rewardAction;
  if (a.type === 'next') {
    document.getElementById('rewardModal').classList.add('hidden');
    launchGame(state.lastMode, { ...state.lastOpts, level: a.level });
  } else if (a.type === 'console') {
    closeRewardToConsole();
  } else {
    replayGame();
  }
}
// Oyun sonu "Tekrar Oyna" / "Menü": sıklık kuralı uygunsa önce geçiş reklamı (yoksa anında devam)
export function replayGame() {
  afterRound(() => {
    document.getElementById('rewardModal').classList.add('hidden');
    launchGame(state.lastMode, state.lastOpts);
  });
}
export function closeRewardToConsole() {
  afterRound(() => {
    document.getElementById('rewardModal').classList.add('hidden');
    switchTab('console');
  });
}
