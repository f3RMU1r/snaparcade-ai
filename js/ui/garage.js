/* SnapArcade AI — ui/garage.js
 * Apex Climb Garajı: 4 araç (seç / altınla kilit aç) ve seçili araç için 4 yükseltme
 * (Motor, Süspansiyon, Lastikler, Yakıt Deposu; Lv.0-5). Mantık js/config/apex.js'te.
 * Çubuklar yalnızca transform (scaleX) ile çizilir; oyun sırasında açılmaz.
 */
import { AudioManager } from '../core/audio-manager.js';
import { launchGame } from '../core/engine.js';
import { saveState, state } from '../core/state.js';
import {
  APEX_PAINTS, APEX_UPGRADES, APEX_UPG_MAX, VEHICLES, apexState, buyApexUpgrade, buyPaint, equipPaint, getVehicle, paintOwned, selectVehicle,
  APEX_BIOMES, APEX_STAGES, STAGES_PER_BIOME, biomeOf, biomeProgress, dailyInfo, getPaint, getStage, selectStage, setTestDrive, stageStars, stageUnlocked,
  starCount, tunedVehicle, unlockVehicle, useDailyTrial,
  upgCost, upgLevel, vehicleBars
} from '../config/apex.js';
import { coupons } from '../core/rewards.js';
import { rewardedPlacementVisible } from '../core/ads.js';
import { topupBtnHTML } from './rewardui.js';
import { showToast, updateTopHud } from './ui.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString('tr-TR');
let viewId = null; // garajda incelenen araç (kilitli olabilir)
let paintAsk = null; // v1.6.1: altını yetmeyen boya (İzle & Tamamla satırı)

export function openGarage() {
  if (state.currentTab === 'game') return;
  viewId = apexState().vehicle;
  paintAsk = null;
  AudioManager.sfx('click');
  $('garageModal').classList.remove('hidden');
  renderGarage();
}
export function closeGarage() { $('garageModal')?.classList.add('hidden'); }
export function isGarageOpen() { const m = $('garageModal'); return !!m && !m.classList.contains('hidden'); }

function bar(label, v, col) {
  return `<div class="flex items-center gap-1.5 text-[9px] font-bold text-slate-400"><span class="w-11 shrink-0">${label}</span>
    <span class="g-bar"><i style="transform:scaleX(${v.toFixed(3)});background:${col}"></i></span></div>`;
}
export function renderGarage() {
  if (!isGarageOpen()) return;
  const a = apexState();
  $('garageGold').textContent = fmt(state.gold);
  $('garageBest').textContent = fmt(a.bestDist || 0);
  const cp = $('garageCoupons');
  if (cp) cp.textContent = coupons();
  $('garageVehicles').innerHTML = VEHICLES.map((v) => {
    const owned = a.owned.includes(v.id), on = a.vehicle === v.id, look = viewId === v.id;
    const b = vehicleBars(v.id);
    let btn;
    if (on) btn = '<span class="shop-max on w-full text-center">{i:check-mark} Seçili</span>';
    else if (owned) btn = `<button data-action="garageSelect" data-args='["${v.id}"]' class="arcade-btn btn-3d shop-buy w-full">Seç</button>`;
    else {
      btn = `<button data-action="garageUnlock" data-args='["${v.id}"]' class="arcade-btn btn-3d shop-buy w-full ${state.gold >= v.cost ? '' : 'poor'}">{i:unlocked} {i:coin} ${fmt(v.cost)}</button>`;
      btn += topupBtnHTML('vehicle', [v.id], v.cost).replace('shop-buy topup', 'shop-buy topup w-full mt-1');
      // v1.6.1: kilitli araçla 1 tur ücretsiz test sürüşü (reklamla; tarayıcıda gizli)
      if (rewardedPlacementVisible()) btn += `<button data-action="garageTestDrive" data-args='["${v.id}"]' class="arcade-btn btn-3d shop-buy testdrive w-full mt-1">{i:clapper-board} İzle, 1 Tur Dene</button>`;
    }
    return `<div class="g-card km-veh-card ${on ? 'on' : ''} ${look ? 'look' : ''} ${owned ? '' : 'locked'}" data-vehicle="${v.id}" data-action="garageView" data-args='["${v.id}"]'>
      <div class="km-veh-stage flex items-center justify-between"><span class="text-3xl leading-none">${v.emoji}</span>${owned ? '<span class="km-veh-dot" aria-hidden="true"></span>' : '<span class="text-[10px]">{i:locked}</span>'}</div>
      <div class="text-[12px] font-black text-white mt-1.5 truncate">${v.name}</div>
      <div class="text-[9px] text-slate-400 leading-snug h-7 overflow-hidden">${v.desc}</div>
      <div class="space-y-0.5 my-1.5">${bar('Hız', b.hiz, '#38bdf8')}${bar('Güç', b.guc, '#f43f5e')}${bar('Tutunma', b.tutunma, '#10b981')}${bar('Yakıt', b.yakit, '#f59e0b')}</div>
      ${btn}
    </div>`;
  }).join('');
  // v2.3.0: 10 araç yatay şeritte; görüntülenen / seçili kart görünür alana kaydırılır (yalnız şerit, sayfa değil)
  const strip = $('garageVehicles'), cur = strip.querySelector('.g-card.look') || strip.querySelector('.g-card.on');
  if (cur && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, cur.offsetLeft - strip.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2);
  const v = getVehicle(viewId || a.vehicle), owned = a.owned.includes(v.id);
  $('garageUpgTitle').textContent = `${v.emoji} ${v.name} Yükseltmeleri`;
  $('garageUpgrades').innerHTML = APEX_UPGRADES.map((u) => {
    const lv = upgLevel(v.id, u.id), cost = upgCost(v.id, u.id);
    let btn;
    if (!owned) btn = '<span class="shop-max">{i:locked} Kilitli</span>';
    else if (cost == null) btn = '<span class="shop-max">MAKS</span>';
    else {
      btn = `<button data-action="garageUpgrade" data-args='["${v.id}","${u.id}"]' class="arcade-btn btn-3d shop-buy ${state.gold >= cost ? '' : 'poor'}">{i:coin} ${fmt(cost)}</button>`;
      const tu = topupBtnHTML('apexUpg', [v.id, u.id], cost);
      if (tu) btn = `<div class="flex flex-col gap-1">${btn}${tu}</div>`;
      // {i:admission-tickets} Ücretsiz Araç Yükseltme Kuponu (reklam bonusu): altın yerine
      if (coupons() > 0) btn = `<div class="flex flex-col gap-1">${btn}<button data-action="garageCoupon" data-args='["${v.id}","${u.id}"]' class="arcade-btn btn-3d shop-buy coupon">{i:admission-tickets} Kupon</button></div>`;
    }
    return `<div class="shop-row" data-upg="${u.id}">
      <div class="text-2xl leading-none">${u.icon}</div>
      <div class="min-w-0 flex-1">
        <div class="text-[13px] font-black text-white">${u.name}</div>
        <div class="text-[10px] text-slate-400">${u.per}</div>
        <div class="mt-1 flex items-center gap-2"><span class="upg-pips">${Array.from({ length: APEX_UPG_MAX }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span><span class="text-[10px] font-bold text-slate-300">Lv. ${lv}/${APEX_UPG_MAX}</span></div>
      </div>
      ${btn}
    </div>`;
  }).join('');
  const pr = $('garagePaints');
  if (pr) pr.innerHTML = APEX_PAINTS.map((p) => {
    const owned = paintOwned(p.id), on = a.paint === p.id;
    const sw = p.col ? p.col.body : '#f97316';
    const tag = on ? '{i:check-mark}' : owned ? '' : p.reward ? '{i:wrapped-gift}' : `{i:coin}${fmt(p.cost)}`;
    return `<button data-action="garagePaint" data-args='["${p.id}"]' data-paint="${p.id}" class="paint-chip ${on ? 'on' : ''} ${owned ? '' : 'locked'}" title="${p.name}">
      <i style="background:${sw}"></i><span>${p.icon}</span><em>${tag}</em></button>`;
  }).join('');
  // Alınamayan boyaya dokunulduysa: {i:clapper-board} İzle & Tamamla satırı
  const pa = $('garagePaintAsk');
  if (pa) {
    const p = paintAsk && getPaint(paintAsk);
    const tu = p && !paintOwned(p.id) && p.cost != null ? topupBtnHTML('paint', [p.id], p.cost) : '';
    pa.innerHTML = tu ? `<div class="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-300"><span>${p.icon} ${p.name}: {i:coin} ${fmt(p.cost)}</span>${tu}</div>` : '';
  }
  const gb = $('garageBiomes');
  if (gb) gb.innerHTML = biomeTabsHTML();
  const gs = $('garageStages');
  if (gs) gs.innerHTML = biomeStages().map((st) => stageCardHTML(st, 'g')).join('');
  const gm = $('garageModes');
  if (gm) gm.innerHTML = modesHTML();
  const cs = getStage(a.stage);
  $('garageDriveBtn').textContent = `{i:play-button} Sür • ${cs.icon} Etap ${cs.id} • ${getVehicle(a.vehicle).name}`;
}
function changed() { saveState(); updateTopHud(); renderGarage(); }
export function garageView(vid) { viewId = vid; AudioManager.sfx('click'); renderGarage(); }
export function garageSelect(vid) {
  if (!selectVehicle(vid)) return;
  viewId = vid;
  AudioManager.sfx('click');
  showToast(`${getVehicle(vid).emoji} ${getVehicle(vid).name} seçildi`);
  changed();
}
export function garageUnlock(vid) {
  const r = unlockVehicle(vid);
  if (!r.ok) { if (r.reason === 'altin') { AudioManager.sfx('hit'); showToast(`{i:coin} ${fmt(r.need)} altın daha gerekiyor`); } return; }
  viewId = vid;
  AudioManager.sfx('record');
  showToast(`{i:unlocked} ${getVehicle(vid).name} açıldı ve seçildi!`);
  changed();
}
export function garageUpgrade(vid, uid) {
  const r = buyApexUpgrade(vid, uid);
  if (!r.ok) { if (r.reason === 'altin') { AudioManager.sfx('hit'); showToast(`{i:coin} ${fmt(r.need)} altın daha gerekiyor`); } return; }
  AudioManager.sfx('powerup');
  const u = APEX_UPGRADES.find((x) => x.id === uid);
  showToast(`${u.icon} ${getVehicle(vid).name}: ${u.name} Lv. ${r.level}`);
  changed();
}
/** {i:admission-tickets} Kuponla bedava yükseltme */
export function garageCoupon(vid, uid) {
  const r = buyApexUpgrade(vid, uid, { coupon: true });
  if (!r.ok) { if (r.reason === 'kupon') { AudioManager.sfx('hit'); showToast('{i:admission-tickets} Kuponun yok — Günlük Kapsül veya tur sonu bonusundan kazan'); } return; }
  AudioManager.sfx('powerup');
  const u = APEX_UPGRADES.find((x) => x.id === uid);
  showToast(`{i:admission-tickets} Kupon kullanıldı: ${u.name} Lv. ${r.level} (bedava)`);
  changed();
}
/** Boya: sahipse kuşan, değilse satın al (ödül boyaları yalnızca bonusla) */
export function garagePaint(id) {
  const p = APEX_PAINTS.find((x) => x.id === id);
  if (!p) return;
  if (paintOwned(id)) { equipPaint(id); AudioManager.sfx('click'); showToast(`{i:artist-palette} Boya: ${p.name}`); changed(); return; }
  const r = buyPaint(id);
  if (!r.ok) {
    if (r.reason === 'altin') { paintAsk = id; renderGarage(); }
    AudioManager.sfx('hit');
    showToast(r.reason === 'altin' ? `{i:coin} ${fmt(r.need)} altın daha gerekiyor` : `{i:wrapped-gift} ${p.name} yalnızca reklam bonus ödülüyle açılır`);
    return;
  }
  AudioManager.sfx('record'); showToast(`{i:artist-palette} ${p.name} açıldı ve kuşanıldı!`); changed();
}
/** v1.6.1 {i:clapper-board} Kilitli araçla 1 tur: reklam tamamlanınca satın almadan sürülür; tur bitince kayıtlı araca dönülür. */
let tdBusy = false;
export async function garageTestDrive(vid) {
  if (tdBusy || apexState().owned.includes(vid)) return;
  tdBusy = true;
  const earned = await (await import('./adui.js')).watchAd('test-surusu');
  tdBusy = false;
  if (!earned || !setTestDrive(vid)) { renderGarage(); return; }
  closeGarage();
  showToast(`{i:clapper-board} Test sürüşü: ${getVehicle(vid).name} — 1 tur senin!`);
  launchGame('apex', { vehicle: vid, testDrive: true });
}
/* ---------------- v1.7.0 / v2.2.0 Etap seçimi (Garaj + Apex kartı) ----------------
   8 biyom sekmesi (yatay kaydırılır, rahat dokunma hedefi) + seçili biyomun 5'li etap kartı + Günün Etabı + Sonsuz Mod. */
let viewBiome = null; // görüntülenen biyom sekmesi (seçili etabın biyomu varsayılan)
const curBiome = () => (viewBiome == null ? biomeOf(apexState().stage) : viewBiome);
const biomeStages = () => APEX_STAGES.slice(curBiome() * STAGES_PER_BIOME, curBiome() * STAGES_PER_BIOME + STAGES_PER_BIOME);
const starTxt = (id) => { const n = starCount(stageStars(id)); return '{i:star}'.repeat(n) + '{i:star-off}'.repeat(3 - n); };
function stageCardHTML(st, where) {
  const open = stageUnlocked(st.id), on = apexState().stage === st.id;
  const fin = st.final ? ' final' : '';
  if (!open) return `<div class="stage-chip locked${fin}" data-stage="${st.id}" title="Önceki etabı bitir"><b>{i:locked}</b><span>${st.id}</span>${st.final ? '<em>FİNAL</em>' : ''}</div>`;
  const best = Number(apexState().stageBest[String(st.id)]) || 0;
  return `<button data-action="selectApexStage" data-args='[${st.id}]' data-stage="${st.id}" class="stage-chip${fin} ${on ? 'on' : ''}" title="${st.name} • ${st.len} m${best ? ` • en iyi ${best} m` : ''}">
    <b>${st.final ? '{i:trophy}' : st.icon}</b><span>${where === 'g' ? st.len + 'm' : st.id}</span><em>${starTxt(st.id)}</em></button>`;
}
function biomeTabsHTML() {
  const cb = curBiome();
  return APEX_BIOMES.map((B, b) => {
    const pr = biomeProgress(b);
    const sub = pr.open ? `${pr.cleared}/5` : pr.need ? `{i:locked} ${pr.need}{i:star}` : '{i:locked}';
    return `<button type="button" data-action="selectApexBiome" data-args='[${b}]' data-biome="${b}" class="biome-tab ${b === cb ? 'on' : ''} ${pr.open ? '' : 'locked'}" aria-pressed="${b === cb}" title="${B.name}: ${B.mechTxt}">
      <b>${B.icon}</b><span>${B.name.split(/[ /&]/)[0]}</span><em>${sub}</em></button>`;
  }).join('');
}
function modesHTML() {
  const d = dailyInfo(), a = apexState();
  const dv = d.vehicle, ds = d.stage;
  const trialBtn = d.canTrial ? `<button data-action="playApexDaily" data-args='[true]' class="mode-btn gold">{i:wrapped-gift} Ücretsiz Dene</button>` : '';
  const ownBtn = `<button data-action="playApexDaily" data-args='[false]' class="mode-btn">{i:play-button} Kendi Aracınla</button>`;
  return `<div class="apex-modes">
    <div class="mode-card daily" data-mode="daily">
      <div class="mode-top"><span>{i:calendar} Günün Etabı</span><em>${d.cleared ? '{i:check-mark-button} 2x alındı' : '2x altın'}</em></div>
      <div class="mode-sub">${ds.icon} ${ds.name} • ${ds.len} m${d.trial ? `<br>{i:wrapped-gift} ${dv.emoji} ${dv.name}${d.trialUsed ? ' (deneme kullanıldı)' : ''}` : ''}</div>
      <div class="mode-row">${trialBtn}${ownBtn}</div>
    </div>
    <div class="mode-card endless" data-mode="endless">
      <div class="mode-top"><span>{i:gi-infinity} Sonsuz Mod</span><em>${a.endless?.best ? `{i:trophy} ${fmt(a.endless.best)} m` : 'yeni'}</em></div>
      <div class="mode-sub">Her 500 m yeni biyom • her km bonus altın</div>
      <div class="mode-row"><button data-action="playApexEndless" class="mode-btn">{i:play-button} Başla</button></div>
    </div>
  </div>`;
}
/** Apex kartı: biyom sekmeleri + 5'li etap kartı + Günün Etabı / Sonsuz Mod (ui.updateTopHud çağırır). */
export function renderApexStageChips() {
  const el = $('apexStages');
  if (!el) return;
  const cs = getStage(apexState().stage);
  el.innerHTML = `<div class="biome-tabs" role="tablist" aria-label="Biyomlar">${biomeTabsHTML()}</div>
    <div class="flex items-center justify-between text-[10px] font-black text-slate-400 mb-1 mt-1"><span>{i:world-map} ${APEX_BIOMES[curBiome()].name.toUpperCase()}</span><span class="text-lime-300 truncate ml-2">${cs.icon} ${cs.name} • ${cs.len} m</span></div>
    <div class="grid grid-cols-5 gap-1.5">${biomeStages().map((st) => stageCardHTML(st, 'c')).join('')}</div>${modesHTML()}`;
  const tabs = el.querySelector('.biome-tabs'), cur = tabs?.querySelector('.biome-tab.on');
  if (cur && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = Math.max(0, cur.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - cur.offsetWidth) / 2);
}
export function selectApexBiome(b) {
  viewBiome = Math.max(0, Math.min(APEX_BIOMES.length - 1, Number(b) || 0));
  AudioManager.sfx('click');
  const pr = biomeProgress(viewBiome);
  if (!pr.open) showToast(`{i:locked} ${APEX_BIOMES[viewBiome].name}: önceki biyomun finalini bitir${pr.need ? ` veya toplam ${pr.need} {i:star} topla` : ''}`);
  renderApexStageChips();
  if (!$('garageModal')?.classList.contains('hidden')) renderGarage();
}
export function selectApexStage(id) {
  if (!selectStage(id)) { AudioManager.sfx('hit'); showToast('{i:locked} Önce önceki etabı bitir'); return; }
  const st = getStage(id);
  viewBiome = st.biome;
  AudioManager.sfx('click');
  showToast(`${st.icon} Etap ${st.id}: ${st.name} (${st.len} m) seçildi`);
  changed();
}
/** {i:calendar} Günün Etabı: trial=true -> kilitli araçla günde 1 ücretsiz tur (kayıtlı araç değişmez). */
export function playApexDaily(trial) {
  const d = dailyInfo();
  let vehicle;
  if (trial) {
    vehicle = useDailyTrial();
    if (!vehicle) { AudioManager.sfx('hit'); showToast('{i:wrapped-gift} Bugünkü ücretsiz deneme kullanıldı — kendi aracınla sürebilirsin'); return; }
  }
  saveState();
  closeGarage();
  launchGame('apex', vehicle ? { stage: d.stage.id, daily: true, vehicle, dailyTrial: true } : { stage: d.stage.id, daily: true });
}
/** {i:gi-infinity} Sonsuz Mod */
export function playApexEndless() {
  closeGarage();
  launchGame('apex', { endless: true });
}
/** Tur sonu "{i:play-button} Sonraki Etap" */
export function playApexStage(id) {
  if (!selectStage(id)) return;
  saveState();
  launchGame('apex', {});
}
export function garageDrive() {
  closeGarage();
  launchGame('apex', {});
}
/** Test/debug: seçili aracın yükseltilmiş parametreleri */
export const garageTuned = () => tunedVehicle();
