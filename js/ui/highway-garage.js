/* SnapArcade AI — ui/highway-garage.js (v2.7.0)
 * Turbo Otoyol Garajı:
 *  - 6 gerçekçi 2x araç (satın almadan önce büyük Showroom + kart önizleme görselleri)
 *  - Araç başına 4 yükseltme (Motor, Zırh, Silah, Turbo; Lv. 0–5)
 *  - Ödüllü Reklam bağlantıları (adui.js watchAd):
 *      • 1 Tur Ücretsiz Test Sürüşü
 *      • Reklamla Kalıcı Araç Aç (0/3 Polis Interceptor, 0/5 TİTAN Tır)
 *      • Günlük Ücretsiz +1 Seviye Yükseltme
 */
import { AudioManager } from '../core/audio-manager.js';
import { rewardedPlacementVisible } from '../core/ads.js';
import { launchGame } from '../core/engine.js';
import { saveState, state } from '../core/state.js';
import { skinFor } from '../core/skinfx.js';
import {
  HW_UPGRADES, HW_UPG_MAX, HW_VEHICLES, buyHwUpgrade, canUseDailyHwFreeUpg, getHwVehicle,
  hwState, hwTuned, hwUpgCost, hwUpgLevel, hwVehicleBars, markDailyHwFreeUpgUsed,
  recordHwAdUnlock, selectHwVehicle, setHwTestDrive, themeForLevel, unlockHwVehicle
} from '../config/highway.js';
import { getVehiclePreviewUrl } from './highway-sprites.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('tr-TR');
let viewId = 'gt';

export function openHwGarage() {
  if (state.currentTab === 'game') return;
  viewId = hwState().vehicle || 'gt';
  AudioManager.sfx('click');
  $('hwGarageModal')?.classList.remove('hidden');
  renderHwGarage();
}

export function closeHwGarage() {
  $('hwGarageModal')?.classList.add('hidden');
}

export function isHwGarageOpen() {
  const m = $('hwGarageModal');
  return !!m && !m.classList.contains('hidden');
}

function statBar(label, frac, col) {
  return `<div class="hw-stat-row">
    <span class="hw-stat-lbl">${label}</span>
    <span class="g-bar"><i style="transform:scaleX(${frac.toFixed(3)});background:${col}"></i></span>
  </div>`;
}

export function renderHwGarage() {
  if (!isHwGarageOpen()) return;
  const h = hwState();
  const skin = skinFor('arena');
  const adsOn = rewardedPlacementVisible();
  const curLv = state.selectedLevel?.arena || 1;
  const th = themeForLevel(curLv);

  $('hwGarageGold').textContent = fmt(state.gold);
  $('hwGarageBest').textContent = fmt(h.bestDist || 0);
  $('hwGarageThemeBadge').textContent = `Sv. ${curLv} · ${th.name}`;

  const v = getHwVehicle(viewId);
  const tuned = hwTuned(v.id);
  const owned = h.owned.includes(v.id);
  const bars = hwVehicleBars(v.id);
  const previewUrl = getVehiclePreviewUrl(v.id, skin);

  $('hwShowroomImg').src = previewUrl;
  $('hwShowroomImg').alt = v.name;
  $('hwShowroomName').textContent = v.name;
  $('hwShowroomCls').textContent = v.cls;
  $('hwShowroomDesc').textContent = v.desc;
  $('hwShowroomPerk').textContent = v.perk;
  $('hwShowroomBars').innerHTML =
    statBar('Hız', bars.hiz, '#38bdf8') +
    statBar('Zırh', bars.zirh, '#f43f5e') +
    statBar('Silah', bars.silah, '#f59e0b') +
    statBar('Kontrol', bars.kontrol, '#10b981');

  $('hwGarageVehicles').innerHTML = HW_VEHICLES.map((item) => {
    const isOwned = h.owned.includes(item.id);
    const isOn = h.vehicle === item.id;
    const isLook = viewId === item.id;
    const imgUrl = getVehiclePreviewUrl(item.id, skin);
    const adCur = h.adProg?.[item.id] || 0;
    let actionHtml = '';
    if (isOn) {
      actionHtml = '<span class="shop-max on w-full text-center">{i:check-mark} Seçili</span>';
    } else if (isOwned) {
      actionHtml = `<button data-action="hwGarageSelect" data-args='["${item.id}"]' class="arcade-btn btn-3d shop-buy w-full">Seç</button>`;
    } else {
      actionHtml = `<button data-action="hwGarageUnlock" data-args='["${item.id}"]' class="arcade-btn btn-3d shop-buy w-full ${state.gold >= item.cost ? '' : 'poor'}">{i:unlocked} {i:coin} ${fmt(item.cost)}</button>`;
      if (adsOn && item.adUnlock > 0) {
        actionHtml += `<button data-action="hwGarageAdUnlock" data-args='["${item.id}"]' class="arcade-btn btn-3d shop-buy topup w-full mt-1">{i:clapper-board} İzle (${adCur}/${item.adUnlock})</button>`;
      }
      if (adsOn && item.testDrive) {
        actionHtml += `<button data-action="hwGarageTestDrive" data-args='["${item.id}"]' class="arcade-btn btn-3d shop-buy testdrive w-full mt-1">{i:clapper-board} 1 Tur Dene</button>`;
      }
    }
    return `<div class="g-card km-veh-card hw-veh-card ${isOn ? 'on' : ''} ${isLook ? 'look' : ''} ${isOwned ? '' : 'locked'}" data-action="hwGarageView" data-args='["${item.id}"]'>
      <div class="hw-veh-thumb">
        <img src="${imgUrl}" alt="${item.name}" class="hw-veh-img" draggable="false" />
        ${isOwned ? '<span class="km-veh-dot" aria-hidden="true"></span>' : '<span class="hw-lock-tag">{i:locked}</span>'}
      </div>
      <div class="hw-veh-name">${item.name}</div>
      <div class="hw-veh-cls">${item.cls}</div>
      ${actionHtml}
    </div>`;
  }).join('');

  $('hwUpgTitle').textContent = `${v.name} Yükseltmeleri (${Math.round(tuned.maxSpd)} / Turbo ${Math.round(tuned.turboSpd)} km/s)`;
  const freeAvail = adsOn && owned && canUseDailyHwFreeUpg();
  $('hwGarageUpgrades').innerHTML = HW_UPGRADES.map((u) => {
    const lv = hwUpgLevel(v.id, u.id);
    const max = lv >= HW_UPG_MAX;
    const cost = hwUpgCost(v.id, u.id);
    const pips = Array.from({ length: HW_UPG_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
    let btn;
    if (!owned) btn = '<span class="shop-max">Önce Aç</span>';
    else if (max) btn = '<span class="shop-max on">{i:check-mark} MAX</span>';
    else {
      btn = `<div class="flex flex-col gap-1 shrink-0">
        <button data-action="hwGarageUpgrade" data-args='["${u.id}"]' class="arcade-btn btn-3d shop-buy ${state.gold >= cost ? '' : 'poor'}">{i:coin} ${fmt(cost)}</button>
        ${freeAvail ? `<button data-action="hwGarageAdUpgrade" data-args='["${u.id}"]' class="arcade-btn btn-3d shop-buy topup text-[10px]">{i:clapper-board} Ücretsiz +1</button>` : ''}
      </div>`;
    }
    return `<div class="shop-row">
      <div class="min-w-0 flex-1">
        <div class="text-xs font-black text-white">${u.icon} ${u.name} <span class="text-[10px] text-amber-300">Lv.${lv}/${HW_UPG_MAX}</span></div>
        <div class="text-[10px] text-slate-400 leading-snug">${u.desc}</div>
        <div class="upg-pips mt-1">${pips}</div>
      </div>
      ${btn}
    </div>`;
  }).join('');

  const driveBtn = $('hwGarageDriveBtn');
  if (driveBtn) {
    const activeName = getHwVehicle(h.vehicle).name;
    driveBtn.textContent = `{i:play-button} Sv. ${curLv} Oyna · ${activeName}`;
  }
}

export function hwGarageView(vid) {
  if (viewId === vid) return;
  viewId = vid;
  AudioManager.sfx('click');
  renderHwGarage();
}

export function hwGarageSelect(vid) {
  if (selectHwVehicle(vid)) {
    viewId = vid;
    AudioManager.sfx('click');
    saveState();
    renderHwGarage();
  }
}

export function hwGarageUnlock(vid) {
  const res = unlockHwVehicle(vid);
  if (!res.ok) {
    AudioManager.sfx('hit');
    showToast(`{i:coin} ${fmt(res.need)} altın daha gerekiyor!`);
    return;
  }
  viewId = vid;
  AudioManager.sfx('record');
  saveState(); updateTopHud(); renderHwGarage();
  showToast(`{i:racing-car} ${res.vehicle.name} garajına eklendi!`);
}

export async function hwGarageAdUnlock(vid) {
  const v = getHwVehicle(vid);
  if (!v.adUnlock) return;
  const earned = await (await import('./adui.js')).watchAd('otoyol-arac-ac');
  if (!earned) return;
  const res = recordHwAdUnlock(vid);
  saveState(); updateTopHud();
  if (res.unlocked) {
    viewId = vid;
    AudioManager.sfx('record');
    showToast(`{i:racing-car} ${v.name} kalıcı olarak açıldı!`);
  } else {
    AudioManager.sfx('coin');
    showToast(`{i:clapper-board} ${v.name} ilerleme: ${res.count}/${res.total}`);
  }
  renderHwGarage();
}

export async function hwGarageTestDrive(vid) {
  const v = getHwVehicle(vid);
  const earned = await (await import('./adui.js')).watchAd('otoyol-test-surusu');
  if (!earned) return;
  setHwTestDrive(vid);
  closeHwGarage();
  showToast(`{i:racing-car} ${v.name} ile 1 turluk test sürüşü başlıyor!`);
  launchGame('arena', { tower: true, testVehicle: vid });
}

export function hwGarageUpgrade(uid) {
  const res = buyHwUpgrade(viewId, uid);
  if (!res.ok) {
    if (res.reason === 'gold') { AudioManager.sfx('hit'); showToast(`{i:coin} ${fmt(res.need)} altın daha gerekiyor!`); }
    return;
  }
  AudioManager.sfx('powerup');
  saveState(); updateTopHud(); renderHwGarage();
}

export async function hwGarageAdUpgrade(uid) {
  if (!canUseDailyHwFreeUpg()) { showToast('Günlük ücretsiz yükseltme hakkın kullanıldı.'); return; }
  const earned = await (await import('./adui.js')).watchAd('otoyol-ucretsiz-yukseltme');
  if (!earned) return;
  const res = buyHwUpgrade(viewId, uid, { free: true });
  if (!res.ok) return;
  markDailyHwFreeUpgUsed();
  AudioManager.sfx('record');
  saveState(); updateTopHud(); renderHwGarage();
  showToast('{i:sparkles} Ücretsiz +1 seviye yükseltme uygulandı!');
}

export function hwGarageDrive() {
  closeHwGarage();
  launchGame('arena', { tower: true });
}

export function hwGarageEndless() {
  closeHwGarage();
  launchGame('arena', { endless: true });
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeHwGarage(); });
