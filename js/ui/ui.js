/* SnapArcade — ui/ui.js (v2.8.0)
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
import { STAGE_COUNT, VEHICLES, apexState, dailyInfo, getStage, getVehicle, totalStars as apexTotalStars } from '../config/apex.js';
import { renderApexStageChips } from './garage.js';
import { goldBoostMul } from '../core/rewards.js';
import { leaveGameFs } from './fullscreen.js';
import { refreshBoostChip, showBoostNote } from './rewardui.js';
import { renderFusionLab, renderStudioSide, stopCamera } from '../studio/studio.js';
import { heroXpNeed, levelGold } from '../config/difficulty.js';
import { maybeShowHint, openWalkthrough } from './walkthrough.js';
import { renderRateCard } from './support.js';

/* =========================================================================
   2. ANIMATED STARFIELD BACKGROUND (PAUSES DURING GAMEPLAY)
   ========================================================================= */
function updateDailyClock() {
  const el = document.getElementById('dailyCountdown');
  if (!el) return;
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const sec = Math.max(0, Math.floor((end - now) / 1000));
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  el.textContent = `${h}:${m}:${s}`;
}

(function initStarfield() {
  const c = document.getElementById('bgStarfield');
  if (!c) return;
  const g = c.getContext('2d');
  let W = 0, H = 0, stars = [], lastClockSec = -1;
  const resize = () => {
    W = c.width = window.innerWidth;
    H = c.height = window.innerHeight;
    stars = Array.from({ length: 24 }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 1.1 + 0.4, vy: Math.random() * 0.14 + 0.04,
      a: Math.random() * 0.16 + 0.05
    }));
  };
  window.addEventListener('resize', resize);
  resize();
  function tick() {
    if (!document.body.classList.contains('in-game') && !document.hidden) {
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#94a3b8';
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.y += s.vy;
        if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
        g.globalAlpha = s.a;
        g.fillRect(s.x, s.y, s.r, s.r);
      }
      g.globalAlpha = 1;
      const nowSec = (Date.now() / 1000) | 0;
      if (nowSec !== lastClockSec) {
        lastClockSec = nowSec;
        updateDailyClock();
      }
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
function refreshDailyBanner() {
  const titleEl = document.getElementById('dailyStageTitle');
  const pillEl = document.getElementById('dailyRewardPill');
  if (!titleEl) return;
  const d = dailyInfo();
  titleEl.textContent = `${d.stage.name} · Günlük Yarış`;
  if (pillEl) {
    const sp = pillEl.querySelector('span');
    if (sp) sp.textContent = d.cleared ? 'Tamam' : '+2x';
  }
  updateDailyClock();
}

export function renderLevelUI() {
  // 2x2 Arcade kartlarındaki seviye bilgilerini güncelle
  LEVEL_MODES.forEach((m) => {
    const sel = state.selectedLevel[m] || 1;
    const el = document.getElementById(`lvlSel-${m}`);
    if (el) el.textContent = `Sv. ${sel}`;
    const btn = document.getElementById(GAMES[m]?.card?.playBtnId);
    if (btn) btn.setAttribute('aria-label', `${GAMES[m].card.title} Oyna — Seviye ${sel}`);
  });
  // Apex Hero kartı yıldız ilerlemesi ve seçili araç/etap bilgisi
  const stars = apexTotalStars();
  const maxStars = STAGE_COUNT * 3;
  const sEl = document.getElementById('apexHeroStars');
  if (sEl) sEl.textContent = `${stars} / ${maxStars}`;
  const fEl = document.getElementById('apexHeroStarFill');
  if (fEl) fEl.style.transform = `scaleX(${Math.max(0.03, Math.min(1, stars / Math.max(1, maxStars))).toFixed(3)})`;
  const aBtn = document.getElementById('apexPlayBtn');
  if (aBtn) {
    const st = getStage(apexState().stage);
    aBtn.setAttribute('aria-label', `Apex Climb Oyna — Etap ${st.id}: ${st.name} (${getVehicle(apexState().vehicle).name})`);
  }
  refreshDailyBanner();
}

const ARCADE_META = {
  platformer: {
    tag: 'PLATFORM', name: 'PARKUR', scoreId: 'hsPlatformer', statIcon: 'trophy',
    svg: `<svg class="km-arc-svg" viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <rect x="18" y="22" width="16" height="84" rx="2" fill="#10b981" fill-opacity="0.14"/>
      <rect x="128" y="34" width="22" height="72" rx="2" fill="#10b981" fill-opacity="0.11"/>
      <rect x="18" y="84" width="44" height="7" rx="3" fill="#10b981" fill-opacity="0.72"/>
      <rect x="76" y="61" width="48" height="7" rx="3" fill="#34d399" fill-opacity="0.88"/>
      <rect x="126" y="42" width="38" height="7" rx="3" fill="#10b981" fill-opacity="0.82"/>
      <line x1="94" y1="61" x2="99" y2="49" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="99" cy="44" r="5" fill="#f8fafc"/>
    </svg>`
  },
  sky: {
    tag: 'HAVA SAVAŞI', name: 'GÖKYÜZÜ', scoreId: 'hsSky', statIcon: 'star',
    svg: `<svg class="km-arc-svg" viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <rect x="14" y="28" width="40" height="7" rx="3.5" fill="#60a5fa" fill-opacity="0.22"/>
      <rect x="118" y="82" width="36" height="6" rx="3" fill="#60a5fa" fill-opacity="0.16"/>
      <path d="M54 62L92 71L54 80L63 71L54 62Z" fill="#cbd5e1"/>
      <path d="M59 69L84 71L59 73Z" fill="#94a3b8"/>
      <rect x="102" y="69.5" width="26" height="3" rx="1.5" fill="#38bdf8"/>
      <rect x="136" y="69.5" width="16" height="3" rx="1.5" fill="#38bdf8" fill-opacity="0.85"/>
    </svg>`
  },
  arena: {
    tag: 'OTOYOL', name: 'TURBO OTOYOL', scoreId: 'hsArena', extraScoreId: 'hsSurvivor', statIcon: 'trophy',
    svg: `<svg class="km-arc-svg" viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <path d="M58 18 L122 18 L156 120 L24 120 Z" fill="#0f172a" fill-opacity="0.72"/>
      <line x1="60" y1="18" x2="28" y2="120" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="1.6"/>
      <line x1="120" y1="18" x2="152" y2="120" stroke="#f59e0b" stroke-opacity="0.55" stroke-width="1.6"/>
      <line x1="90" y1="24" x2="90" y2="118" stroke="#e2e8f0" stroke-opacity="0.32" stroke-width="1.5" stroke-dasharray="6 8"/>
      <path d="M76 58 L70 28 M104 58 L110 28" stroke="#fde047" stroke-opacity="0.28" stroke-width="5" stroke-linecap="round"/>
      <rect x="75" y="54" width="30" height="46" rx="7" fill="#dc2626"/>
      <rect x="81" y="64" width="18" height="11" rx="2.5" fill="#0f172a"/>
      <rect x="88" y="55" width="4" height="44" fill="#f8fafc" fill-opacity="0.78"/>
      <rect x="78" y="95" width="24" height="3.2" rx="1.5" fill="#fb7185"/>
      <rect x="78" y="56" width="6" height="2.4" rx="1" fill="#fef08a"/>
      <rect x="96" y="56" width="6" height="2.4" rx="1" fill="#fef08a"/>
    </svg>`
  },
  smash: {
    tag: 'FİZİK', name: 'FİZİK YIKIM', scoreId: 'hsSmash', statIcon: 'trophy',
    svg: `<svg class="km-arc-svg" viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <path d="M22 94 Q68 32 122 52" stroke="#f59e0b" stroke-opacity="0.52" stroke-width="2" stroke-dasharray="3 5" stroke-linecap="round"/>
      <circle cx="84" cy="49" r="5" fill="#fde047"/>
      <rect x="112" y="54" width="38" height="8" rx="1.5" fill="#d97706"/>
      <rect x="116" y="62" width="9" height="32" rx="1.5" fill="#b45309"/>
      <rect x="137" y="62" width="9" height="32" rx="1.5" fill="#b45309"/>
      <rect x="108" y="94" width="46" height="5" rx="2" fill="#92400e"/>
    </svg>`
  }
};

const STAT_SVGS = {
  trophy: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  star: '<svg width="11" height="11" viewBox="0 0 24 24" fill="#f59e0b" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>'
};

/* ---- Vitrin: Apex Climb Öne Çıkan Hero + Arcade Koleksiyonu 2x2 Grid ---- */
export function renderGameCards() {
  const box = document.getElementById('gameShowcase');
  if (!box) return;
  const heroHTML = `
    <article class="km-hero-card" data-game="apex">
      <svg class="km-hero-svg" viewBox="0 0 360 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="kmSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#172347"/>
            <stop offset="65%" stop-color="#101830"/>
            <stop offset="100%" stop-color="#0b0f1b"/>
          </linearGradient>
          <linearGradient id="kmBeam" x1="0" y1="0.5" x2="1" y2="0.45">
            <stop offset="0%" stop-color="#fde047" stop-opacity="0.38"/>
            <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.12"/>
            <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="kmHill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#161b2e"/>
            <stop offset="100%" stop-color="#0a0e18"/>
          </linearGradient>
        </defs>
        <rect width="360" height="200" fill="url(#kmSky)"/>
        <!-- Far parallax mountain ridge -->
        <g class="km-hero-far">
          <path d="M0.0 102.3 C12.0 100.3 24.0 100.6 36.0 101.8 C48.0 103.0 60.0 104.8 72.0 105.7 C84.0 106.7 96.0 106.6 108.0 106.1 C120.0 105.6 132.0 104.8 144.0 105.6 C156.0 106.3 168.0 108.6 180.0 112.6 C192.0 116.5 204.0 122.0 216.0 126.7 C228.0 131.4 240.0 135.0 252.0 135.7 C264.0 136.4 276.0 134.1 288.0 129.7 C300.0 125.4 312.0 119.2 324.0 113.8 C336.0 108.5 348.0 104.2 360.0 102.3 C372.0 100.3 384.0 100.6 396.0 101.8 C408.0 103.0 420.0 104.8 432.0 105.7 C444.0 106.7 456.0 106.6 468.0 106.1 C480.0 105.6 492.0 104.8 504.0 105.6 C516.0 106.3 528.0 108.6 540.0 112.6 C552.0 116.5 564.0 122.0 576.0 126.7 C588.0 131.4 600.0 135.0 612.0 135.7 C624.0 136.4 636.0 134.1 648.0 129.7 C660.0 125.4 672.0 119.2 684.0 113.8 C696.0 108.5 708.0 104.2 720.0 102.3 L720 200 L0 200 Z" fill="#131c36" fill-opacity="0.86"/>
        </g>
        <!-- Mid parallax mountain ridge -->
        <g class="km-hero-mid">
          <path d="M0.0 136.2 C12.0 132.8 24.0 129.9 36.0 128.4 C48.0 126.8 60.0 126.5 72.0 126.4 C84.0 126.4 96.0 126.4 108.0 125.8 C120.0 125.2 132.0 123.9 144.0 122.6 C156.0 121.4 168.0 120.3 180.0 120.8 C192.0 121.2 204.0 123.2 216.0 126.7 C228.0 130.2 240.0 134.9 252.0 139.1 C264.0 143.3 276.0 146.8 288.0 148.1 C300.0 149.3 312.0 148.4 324.0 145.9 C336.0 143.4 348.0 139.6 360.0 136.2 C372.0 132.8 384.0 129.9 396.0 128.4 C408.0 126.8 420.0 126.5 432.0 126.4 C444.0 126.4 456.0 126.4 468.0 125.8 C480.0 125.2 492.0 123.9 504.0 122.6 C516.0 121.4 528.0 120.3 540.0 120.8 C552.0 121.2 564.0 123.2 576.0 126.7 C588.0 130.2 600.0 134.9 612.0 139.1 C624.0 143.3 636.0 146.8 648.0 148.1 C660.0 149.3 672.0 148.4 684.0 145.9 C696.0 143.4 708.0 139.6 720.0 136.2 L720 200 L0 200 Z" fill="#0f162c" fill-opacity="0.93"/>
        </g>
        <!-- Foreground scrolling hill & glowing amber ridge -->
        <g class="km-hero-road">
          <path d="M0.0 139.4 C10.0 137.6 20.0 136.5 30.0 135.9 C40.0 135.3 50.0 135.3 60.0 135.6 C70.0 135.9 80.0 136.4 90.0 137.0 C100.0 137.6 110.0 138.1 120.0 138.7 C130.0 139.3 140.0 139.9 150.0 140.8 C160.0 141.7 170.0 142.8 180.0 144.3 C190.0 145.8 200.0 147.5 210.0 149.3 C220.0 151.1 230.0 152.8 240.0 153.9 C250.0 155.1 260.0 155.6 270.0 155.3 C280.0 155.0 290.0 153.9 300.0 152.1 C310.0 150.4 320.0 148.0 330.0 145.7 C340.0 143.4 350.0 141.1 360.0 139.4 C370.0 137.6 380.0 136.5 390.0 135.9 C400.0 135.3 410.0 135.3 420.0 135.6 C430.0 135.9 440.0 136.4 450.0 137.0 C460.0 137.6 470.0 138.1 480.0 138.7 C490.0 139.3 500.0 139.9 510.0 140.8 C520.0 141.7 530.0 142.8 540.0 144.3 C550.0 145.8 560.0 147.5 570.0 149.3 C580.0 151.1 590.0 152.8 600.0 153.9 C610.0 155.1 620.0 155.6 630.0 155.3 C640.0 155.0 650.0 153.9 660.0 152.1 C670.0 150.4 680.0 148.0 690.0 145.7 C700.0 143.4 710.0 141.1 720.0 139.4 L720 200 L0 200 Z" fill="url(#kmHill)"/>
          <path d="M0.0 139.4 C10.0 137.6 20.0 136.5 30.0 135.9 C40.0 135.3 50.0 135.3 60.0 135.6 C70.0 135.9 80.0 136.4 90.0 137.0 C100.0 137.6 110.0 138.1 120.0 138.7 C130.0 139.3 140.0 139.9 150.0 140.8 C160.0 141.7 170.0 142.8 180.0 144.3 C190.0 145.8 200.0 147.5 210.0 149.3 C220.0 151.1 230.0 152.8 240.0 153.9 C250.0 155.1 260.0 155.6 270.0 155.3 C280.0 155.0 290.0 153.9 300.0 152.1 C310.0 150.4 320.0 148.0 330.0 145.7 C340.0 143.4 350.0 141.1 360.0 139.4 C370.0 137.6 380.0 136.5 390.0 135.9 C400.0 135.3 410.0 135.3 420.0 135.6 C430.0 135.9 440.0 136.4 450.0 137.0 C460.0 137.6 470.0 138.1 480.0 138.7 C490.0 139.3 500.0 139.9 510.0 140.8 C520.0 141.7 530.0 142.8 540.0 144.3 C550.0 145.8 560.0 147.5 570.0 149.3 C580.0 151.1 590.0 152.8 600.0 153.9 C610.0 155.1 620.0 155.6 630.0 155.3 C640.0 155.0 650.0 153.9 660.0 152.1 C670.0 150.4 680.0 148.0 690.0 145.7 C700.0 143.4 710.0 141.1 720.0 139.4" fill="none" stroke="#d97706" stroke-width="2.1" stroke-opacity="0.88"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(18.0 136.8) rotate(-6.0)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(63.0 135.7) rotate(2.0)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(108.0 138.0) rotate(3.2)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(153.0 141.1) rotate(5.3)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(198.0 147.2) rotate(9.8)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(243.0 154.3) rotate(5.9)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(288.0 153.9) rotate(-7.1)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(333.0 145.0) rotate(-13.0)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(378.0 136.8) rotate(-6.0)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(423.0 135.7) rotate(2.0)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(468.0 138.0) rotate(3.2)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(513.0 141.1) rotate(5.3)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(558.0 147.2) rotate(9.8)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(603.0 154.3) rotate(5.9)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(648.0 153.9) rotate(-7.1)"/>
          <rect x="-6" y="4" width="12" height="2" rx="1" fill="#f59e0b" fill-opacity="0.34" transform="translate(693.0 145.0) rotate(-13.0)"/>
        </g>
        <!-- Animated off-road racer riding the crest -->
        <g transform="translate(136 144)">
          <g class="km-hero-car-ride">
            <!-- Tire dust puffs -->
            <circle class="km-hero-dust km-dust-1" cx="-22" cy="-3" r="2.8" fill="#fbbf24"/>
            <circle class="km-hero-dust km-dust-2" cx="-26" cy="-5" r="2.2" fill="#f59e0b"/>
            <circle class="km-hero-dust km-dust-3" cx="-20" cy="-2" r="1.8" fill="#fde68a"/>
            <!-- Chassis + sweeping headlight beam (suspension bounce) -->
            <g class="km-hero-chassis">
              <polygon points="20,-16 178,-48 178,24 20,-12" fill="url(#kmBeam)"/>
              <path d="M-22.5 -12.5 L-15.5 -25.5 L5.5 -26.5 L19.5 -17.5 L23.5 -10.5 L-24.5 -8.5 Z" fill="#dc2626"/>
              <path d="M-12.5 -23.5 L2.5 -24.5 L12.5 -18.5 L-13.5 -17.5 Z" fill="#1e293b" fill-opacity="0.84"/>
              <rect x="17.5" y="-16.5" width="5" height="3.2" rx="1" fill="#fde047"/>
              <rect x="-24" y="-13.8" width="2.8" height="2.4" rx="0.8" fill="#fb7185"/>
            </g>
            <!-- Rear spinning wheel -->
            <g transform="translate(-13.5 -7.5)">
              <circle r="7.5" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
              <g class="km-hero-wheel">
                <circle r="4.6" fill="none" stroke="#475569" stroke-width="0.9"/>
                <path d="M-3.2 -3.2 L3.2 3.2 M3.2 -3.2 L-3.2 3.2" stroke="#94a3b8" stroke-width="1.4" stroke-linecap="round"/>
                <circle r="1.3" fill="#cbd5e1"/>
              </g>
            </g>
            <!-- Front spinning wheel -->
            <g transform="translate(13.5 -7.5)">
              <circle r="7.5" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
              <g class="km-hero-wheel">
                <circle r="4.6" fill="none" stroke="#475569" stroke-width="0.9"/>
                <path d="M-3.2 -3.2 L3.2 3.2 M3.2 -3.2 L-3.2 3.2" stroke="#94a3b8" stroke-width="1.4" stroke-linecap="round"/>
                <circle r="1.3" fill="#cbd5e1"/>
              </g>
            </g>
          </g>
        </g>
      </svg>
      <div class="km-hero-scrim" aria-hidden="true"></div>
      <div class="km-hero-top">
        <span class="km-hero-pill">${STAT_SVGS.star}<span>ÖNE ÇIKAN</span></span>
        <span class="km-hero-pill km-hero-meta">${STAGE_COUNT} Etap · ${VEHICLES.length} Araç<span id="hsApex" class="sr-only">0m</span></span>
      </div>
      <div class="km-hero-bottom">
        <div class="min-w-0">
          <h3 class="km-hero-title font-display">APEX CLIMB</h3>
          <div class="km-hero-prog">
            ${STAT_SVGS.star}
            <span id="apexHeroStars" class="km-hero-stars">0 / ${STAGE_COUNT * 3}</span>
            <span class="km-hero-bar"><i id="apexHeroStarFill" style="transform:scaleX(0.03)"></i></span>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button data-action="openGarage" class="km-hero-garage arcade-btn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
            <span>Garaj</span>
          </button>
          <button id="apexPlayBtn" data-action="launchGame" data-args='["apex"]' class="km-hero-play arcade-btn">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>
            <span>OYNA</span>
          </button>
        </div>
      </div>
    </article>`;

  const arcadeOrder = ['platformer', 'sky', 'arena', 'smash'];
  const gridHTML = arcadeOrder.map((id) => {
    const g = GAMES[id], c = g.card, m = ARCADE_META[id];
    const extraSpan = m.extraScoreId ? `<span id="${m.extraScoreId}" class="sr-only">0</span>` : '';
    const garBtn = id === 'arena'
      ? `<button data-action="openHwGarage" class="km-arc-gar arcade-btn" aria-label="Otoyol Garajı">{i:wrench} Garaj</button>`
      : '';
    return `
      <article class="km-arc-card km-arc-${id}" data-game="${id}">
        ${m.svg}
        <button id="${c.playBtnId}" data-action="launchGame" data-args='${c.playArgs}' class="km-arc-hit" aria-label="${c.title} Oyna"></button>
        ${garBtn}
        <span class="km-arc-tag">${m.tag}</span>
        <div class="km-arc-foot">
          <div class="km-arc-name font-display">${m.name}</div>
          <button data-action="openLevelMap" data-args='["${id}"]' class="km-arc-stat" title="Bölüm Haritası (1–50)">
            ${STAT_SVGS[m.statIcon]}
            <span id="lvlSel-${id}">Sv. 1</span>
            <span>·</span>
            <span id="${m.scoreId}">0</span>
            ${extraSpan}
          </button>
        </div>
      </article>`;
  }).join('');

  box.innerHTML = `
    ${heroHTML}
    <div class="km-sec-row mt-1">
      <h2 class="km-sec-title">ARCADE KOLEKSİYONU</h2>
      <button data-action="openLastLevelMap" class="km-sec-count" aria-label="Bölüm Haritası">4 Oyun</button>
    </div>
    <div class="km-arc-grid">${gridHTML}</div>`;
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
  if (prevTab === 'studio' && tab !== 'studio') stopCamera(); // v2.8.2: stüdyodan çıkınca kamera açık kalmasın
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
  if (!opts.boot) maybeShowHint(tab); // v2.8.2: tek seferlik ipucu (açılışta initWalkthrough yönetir)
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
  document.getElementById('apiModal').classList.remove('hidden');
}
export function closeApiModal() { document.getElementById('apiModal').classList.add('hidden'); }
/** v2.8.2 Ayarlar > "Nasıl Oynanır": rehberi yeniden açar. */
export function openHowToPlay() {
  AudioManager.sfx('click');
  closeApiModal();
  openWalkthrough();
}

let lastRoundInfo = { won: false, score: 0, modeName: 'SnapArcade' };
export const getLastRoundInfo = () => ({ ...lastRoundInfo });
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
            <button data-action="shareCard" data-args='["${c.id}"]' title="Kartı Paylaş" aria-label="Kartı Paylaş" class="arcade-btn px-2.5 py-2 rounded-xl bg-slate-800 border border-amber-400/35 text-amber-300 text-xs flex items-center justify-center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg></button>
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
  lastRoundInfo = { won: !!won, score: Number(score) || 0, modeName: modeName || 'SnapArcade' };
  document.getElementById('rewScore').textContent = score;
  document.getElementById('rewGold').textContent = `+${goldEarn}`;
  noteRoundEnd();                 // reklam sıklığı sayaçları
  onRoundRewardShown(goldEarn);   // "{i:clapper-board} 2x Altın" (reklam hazırsa)
  showBoostNote(boostMul > 1);
  renderRateCard();               // v2.8.2: 3 oyundan sonra bir kez "SnapArcade'i beğendin mi?"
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
  document.querySelector('#rewardModal > div').scrollTop = 0; // küçük ekranda pencere kayabilir: hep baştan başlasın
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
