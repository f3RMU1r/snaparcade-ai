/* SnapArcade — core/i18n.js (v2.8.0)
 * Otomatik + Ayarlar üzerinden seçilebilir Türkçe (tr) / İngilizce (en) dil katmanı.
 *  - İlk açılışta navigator.language okunur ('tr*' -> 'tr', diğer tüm diller -> 'en').
 *  - Tercih localStorage ('snaparcade_lang') içinde saklanır.
 *  - Kayıpsız tersine çevirilebilir: orijinal Türkçe düğüm metinleri WeakMap'te tutulur;
 *    TR <-> EN geçişi anlıktır. Oyun sırasında (body.in-game) FPS sayaçlarına ve tuvale dokunmaz.
 */
import { AudioManager } from './audio-manager.js';

const LANG_KEY = 'snaparcade_lang';
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'CANVAS', 'SVG', 'PATH', 'RECT', 'CIRCLE', 'LINE', 'POLYGON', 'DEFS', 'LINEARGRADIENT', 'STOP']);
const SKIP_IDS = new Set(['fpsBadge', 'hudFps', 'topFpsBadge', 'dailyCountdown', 'hudGold', 'hudStarsTotal', 'garageGold', 'hwGarageGold', 'shopGold', 'questGoldDisplay', 'rewScore', 'rewGold', 'rewXp']);

const ORIG_TEXT = new WeakMap();
const LAST_EN = new WeakMap();
const ORIG_ATTR = new WeakMap();
const TRACKED_TEXT = new Set();
const TRACKED_EL = new Set();

/* Tam ifade sözlüğü (TR -> EN) */
const EXACT = {
  // Marka / Ana Ekran
  'Oyuncu': 'Player',
  'GÜNÜN ETABI': 'DAILY STAGE',
  'Günlük Yarış • 2x Altın': 'Daily Race · 2x Gold',
  'ÖNE ÇIKAN': 'FEATURED',
  'Garaj': 'Garage',
  'OYNA': 'PLAY',
  'Oyna': 'Play',
  'ARCADE KOLEKSİYONU': 'ARCADE COLLECTION',
  'PARKUR': 'PARKOUR',
  'GÖKYÜZÜ': 'SKY RUSH',
  'TURBO OTOYOL': 'TURBO HIGHWAY',
  'FİZİK YIKIM': 'PHYSICS SMASH',
  'PLATFORM': 'PLATFORM',
  'HAVA SAVAŞI': 'AIR COMBAT',
  'OTOYOL': 'HIGHWAY',
  'FİZİK': 'PHYSICS',
  'AKTİF EKİPMAN': 'ACTIVE LOADOUT',
  'Stüdyo & Yeni Kart →': 'Studio & New Card →',
  'Kahraman': 'Hero',
  'Özel Silah': 'Special Weapon',
  'Harita': 'Map',
  'APEX ETAPLAR & MODLAR': 'APEX STAGES & MODES',
  'Garajı Aç →': 'Open Garage →',
  'Oyunlar': 'Games',
  'Stüdyo': 'Studio',
  'Kartlar': 'Cards',
  'Füzyon': 'Fusion',
  'Tamam': 'Done',

  // Stüdyo
  'Snap & Karakter Stüdyosu': 'Snap & Character Studio',
  'Kameradan çek veya yükle, arka planı temizle, filtre ve aksesuar ekleyip oyun kartını oluştur!': 'Capture or upload a photo, clean the background, add filters & accessories, and create your game card!',
  'Silah': 'Weapon',
  'Kamerayı Aç, Fotoğraf Sürükle veya Yükle': 'Open Camera, Drag or Upload a Photo',
  'Veya aşağıdan anında rastgele bir karakter üret!': 'Or generate a random arcade character below!',
  'KART OLUŞTURULUYOR...': 'CREATING CARD...',
  'Nadirlik, istatistikler, özel güç ve savaş narası hazırlanıyor': 'Generating rarity, stats, special power, and battle cry',
  'Çevir': 'Flip',
  '3sn: Açık': '3s: On',
  '3sn: Kapalı': '3s: Off',
  'Kamera': 'Camera',
  'Yükle': 'Upload',
  'Rastgele Üret': 'Randomize',
  'Arka Plan Sil': 'Remove BG',
  'Tolerans': 'Tolerance',
  'Fırça': 'Brush',
  'Silgi': 'Eraser',
  'Geri Al': 'Restore',
  'Görsel Filtre (6 Stil)': 'Visual Filter (6 Styles)',
  'Orijinal': 'Original',
  'Çizgi': 'Comic',
  'Siber Neon': 'Cyber Neon',
  'Altın': 'Gold',
  'Aksesuar (Karakterin Üstüne İşlenir)': 'Accessory (Rendered on Character)',
  'Yok': 'None',
  'Piksel Gözlük': 'Pixel Shades',
  'Kral Tacı': 'Royal Crown',
  'Alev Aurası': 'Flame Aura',
  'Siber Vizör': 'Cyber Visor',
  'Melek Kanadı': 'Angel Wings',
  'Kartı Oluştur ve Koleksiyona Ekle': 'Create Card & Add to Collection',
  'Hızlı Başlangıç Kartları': 'Quick Starter Cards',
  'Oyunlara Geç →': 'Go to Games →',

  // Koleksiyon & Füzyon
  '3D Holografik Koleksiyon': '3D Holographic Collection',
  'Kartların üzerine gelerek 3D holografik parlamayı izle, aktif seç, indir veya paylaş.': 'Tilt cards for 3D holographic shine, equip them, download PNG, or share.',
  'Tümü': 'All',
  'Kahramanlar': 'Heroes',
  'Haritalar': 'Maps',
  'Silahlar': 'Weapons',
  'Aktif': 'Equipped',
  'Seç': 'Select',
  'Seçili': 'Selected',
  'PNG İndir': 'Download PNG',
  'Paylaş': 'Share',
  'Skoru Paylaş': 'Share Score',
  'Kartı Paylaş': 'Share Card',
  'Sil': 'Delete',
  'Füzyon Laboratuvarı': 'Fusion Laboratory',
  'İki kahramanı neon enerji odasında birleştir ve benzersiz bir': 'Fuse two heroes in the neon chamber to forge a unique',
  'MİTİK': 'MYTHIC',
  'EFSANEVİ': 'LEGENDARY',
  'EPİK': 'EPIC',
  'NADİR': 'RARE',
  'hibrit karakter üret! (İlk füzyon ücretsiz, sonrakiler 50': 'hybrid hero! (First fusion is free, then 50',
  '1. KAHRAMAN': 'HERO 1',
  '2. KAHRAMAN': 'HERO 2',
  'FÜZYONU BAŞLAT!': 'START FUSION!',

  // Görevler
  'Görevler & Başarımlar': 'Missions & Achievements',
  'Oyunları oyna, görevleri tamamla ve Altın + XP ödüllerini topla!': 'Play games, complete missions, and claim Gold + XP rewards!',
  'Toplam Altın:': 'Total Gold:',
  'Tamamlandı': 'Claimed',
  'Ödülü Al': 'Claim Reward',
  'Parkur Koşucusu': 'Parkour Runner',
  'Fotoğraf Parkuru modunu 1 kez oyna': 'Play Photo Parkour once',
  'Otoyol Makasçısı': 'Highway Weaver',
  "Turbo Otoyol'da 25 makas at veya engel kır": 'Score 25 near-misses or smashes in Turbo Highway',
  'Gökyüzü Pilotu': 'Sky Pilot',
  'Gökyüzü Hücumu modunda 300+ skor yap': 'Score 300+ in Sky Assault',
  'Yıkım Ekibi': 'Demolition Crew',
  'Fizik Yıkım modunda 1 TNT patlat': 'Detonate 1 TNT in Physics Smash',
  'Genetik Bilimci': 'Fusion Scientist',
  "Füzyon Laboratuvarı'nda 1 yeni karakter üret": 'Create 1 hybrid hero in Fusion Laboratory',
  'Stüdyo Sanatçısı': 'Studio Artist',
  'Stüdyodan 1 özel kart oluştur': 'Create 1 custom card in the Studio',

  // Oyun içi HUD & Duraklatma & Devam
  'Fotoğraf Parkuru': 'Photo Parkour',
  'Gökyüzü Hücumu': 'Sky Assault',
  'Turbo Otoyol': 'Turbo Highway',
  'Sonsuz Otoyol': 'Endless Highway',
  'Fizik Yıkım — Sapan Arenası': 'Physics Smash — Slingshot Arena',
  'Fizik Yıkım — Sapan': 'Physics Smash',
  'DURAKLATILDI': 'PAUSED',
  'Devam': 'Resume',
  'Yeniden': 'Restart',
  'Menü': 'Menu',
  'Hızlı oyun değiştir': 'Quick switch game',
  'Süper Başlangıç': 'Super Start',
  'Kalkanlı hızlı başlangıç': 'Shielded boost start',
  '300 m turbo + sınırsız yakıt': '300 m turbo + unlimited fuel',
  'Canın bitti!': 'Out of Health!',
  'Yakıtın bitti!': 'Out of Fuel!',
  'Sürücü düştü!': 'Driver Crashed!',
  'Kısa bir reklam izle, kaldığın yerden devam et:': 'Watch a short ad to continue right where you left off:',
  'Tam can': 'Full HP',
  'Tam depo': 'Full Fuel',
  '3 sn kalkan': '3s Shield',
  'Mıknatıs': 'Magnet',
  'Reklam İzle ve Devam Et': 'Watch Ad & Continue',
  'Hayır, turu bitir': 'No, end run',
  '↻ Tekrar Başla': '↻ Quick Restart',
  '↻ Tekrar Başla (beklemeden)': '↻ Quick Restart (instant)',

  // Ses Mikseri & Ayarlar
  'Stüdyo Ses Mikseri': 'Studio Audio Mixer',
  'Yumuşak ambiyans müzik • ayrı Müzik / Motor / Efekt': 'Ambient music • separate Music / Engine / SFX',
  'Müzik: AÇIK': 'Music: ON',
  'Müzik: KAPALI': 'Music: OFF',
  'Efektler: AÇIK': 'SFX: ON',
  'Efektler: KAPALI': 'SFX: OFF',
  'Reverb: AÇIK': 'Reverb: ON',
  'Reverb: KAPALI': 'Reverb: OFF',
  'Müzik Sesi': 'Music Volume',
  'Efekt (SFX) Sesi': 'SFX Volume',
  'Motor Sesi': 'Engine Volume',
  'Jukebox / Parça Seçici': 'Jukebox / Track Selector',
  'Otomatik (Moda Göre)': 'Auto (Per Game)',
  'AKTİF': 'ACTIVE',
  '1. Gece Esintisi (Lobi)': '1. Night Breeze (Lobby)',
  '2. Bulut Adımları (Parkur)': '2. Cloud Steps (Parkour)',
  '3. Siber Nabız (Turbo Otoyol)': '3. Cyber Pulse (Turbo Highway)',
  '4. Yıldız Süzülüşü (Gökyüzü)': '4. Star Glide (Sky Rush)',
  '5. Ahşap Ritim (Yıkım)': '5. Timber Beat (Smash)',
  '6. Toz Yolu (Apex Climb)': '6. Dust Trail (Apex Climb)',
  'Ayarlar': 'Settings',
  'Dil': 'Language',
  'Ses': 'Audio',
  'Müzik': 'Music',
  'Motor': 'Engine',
  'Efektler': 'SFX',
  'Oyun İçi Müzik': 'In-Game Music',
  'Kapalı': 'Off',
  'Kısık': 'Low',
  'Normal': 'Normal',
  'Grafik': 'Graphics',
  'Grafik Kalitesi': 'Graphics Quality',
  'Otomatik': 'Auto',
  'Düşük': 'Low',
  'Orta': 'Medium',
  'Yüksek': 'High',
  'FPS Göster': 'Show FPS',
  'Gizlilik': 'Privacy',
  'Oyunda banner yok; yalnızca isteğe bağlı ödüllü reklamlar ve seyrek geçiş reklamları var.': 'No banner ads; only optional rewarded ads and occasional interstitials.',
  'Gizlilik ve Reklam Tercihleri': 'Privacy & Ad Preferences',
  'Kapat': 'Close',

  // Modallar: Bölüm Haritası, Dükkan, Ödül Yolu, Garajlar, Ödül Ekranı
  'Bölüm Haritası': 'Level Map',
  'Açık bir bölüme dokunup başlat': 'Tap any unlocked level to play',
  'Dükkan & Yükseltme': 'Shop & Upgrades',
  'Bakiye:': 'Balance:',
  'Güç': 'Power',
  'Kapsül': 'Capsules',
  'Çark': 'Wheel',
  'Görünüm': 'Skins',
  'Tema': 'Themes',
  'Garanti Ödül!': 'Milestone Reward!',
  'İzlediğin reklamlar ilerleme çubuğunu doldurdu.': 'Your rewarded ads filled the milestone bar.',
  'Harika!': 'Awesome!',
  'Apex Garajı': 'Apex Garage',
  '• En uzak:': '• Best:',
  'Etap Seç': 'Select Stage',
  'Araçlar': 'Vehicles',
  '← kaydır →': '← swipe →',
  'Boya': 'Paint',
  'Yükseltmeler': 'Upgrades',
  'Kupon:': 'Coupons:',
  'Sür': 'Drive',
  'Otoyol Garajı': 'Highway Garage',
  '6 Araç (Dokunup İncele)': '6 Vehicles (Tap to Inspect)',
  'Sonsuz': 'Endless',
  'Önce Aç': 'Unlock First',
  '1 Tur Dene': '1-Run Trial',
  'İzle, 1 Tur Dene': 'Watch, 1-Run Trial',
  'Ücretsiz +1': 'Free +1',
  'Zırh': 'Armor',
  'Turbo': 'Turbo',
  'Hız': 'Speed',
  'Kontrol': 'Control',
  'Tutunma': 'Grip',
  'Yakıt': 'Fuel',
  'Ödül Yolu': 'Reward Road',
  'Toplam yıldız:': 'Total stars:',
  'Unvanlar': 'Titles',
  'HARİKA OYUN!': 'GREAT RUN!',
  'Ödüllerin kahramanına aktarıldı.': 'Rewards transferred to your hero.',
  'Ödüllerin hesabına eklendi.': 'Rewards added to your balance.',
  '50/50 USTA ŞAMPİYON!': '50/50 MASTER CHAMPION!',
  'Skor': 'Score',
  'Kahraman XP': 'Hero XP',
  'SEVİYE ATLADIN! Tüm istatistikler +3 arttı!': 'LEVEL UP! All stats +3!',
  'Geçiş reklamı kapalı • kalan': 'No interstitials • left',
  'Reklam İzle • 2x Altın +': 'Watch Ad • 2x Gold +',
  'Bonus': 'Bonus',
  'Sonraki Seviye': 'Next Level',
  'Tekrar Oyna': 'Play Again',
  'Sonraki Oyun': 'Next Game',

  // Otoyol Araçları & Sınıfları
  'GT Süper Araç': 'GT Supercar',
  'Spor GT': 'Sport GT',
  'Drift Coupe': 'Drift Coupe',
  'Sokak Drift': 'Street Drift',
  'Polis Interceptor': 'Police Interceptor',
  'Devriye': 'Patrol',
  'Zırhlı SWAT SUV': 'Armored SWAT SUV',
  'Taktik 4x4': 'Tactical 4x4',
  '6x4 Kargo Kamyonu': '6x4 Cargo Truck',
  'Ağır Nakliye': 'Heavy Hauler',
  'TİTAN Çekici Tır': 'TITAN Heavy Rig',
  'Zırhlı Dev': 'Armored Titan',
  'Yarış Kırmızısı dengeli süper araç — keskin direksiyon ve yüksek turbo ivmesi.': 'Racing Red balanced supercar — razor steering and high turbo acceleration.',
  'Dengeli performans • Dükkan boyaları uyumlu': 'Balanced performance • Shop paints supported',
  'Ultra çevik şerit geçişi — karlı ve yağmurlu yolda en yüksek yol tutuşu.': 'Ultra-agile lane changes — top traction on snowy and wet asphalt.',
  'Karda %55 daha az kayma • Hızlı şerit geçişi': '55% less snow drift • Rapid lane switching',
  'Çakar ve sireniyle önündeki sivil trafiği otomatik kenara açar.': 'Flashing siren clears civilian traffic ahead automatically.',
  'Aktif Siren: Ön şeritteki araçlar sinyal verip çekilir': 'Active Siren: Cars ahead signal and clear the lane',
  'BearCat 4x4 balistik gövde — yol barikatlarını ve konileri hasarsız ezer.': 'BearCat 4x4 ballistic hull — crushes road barricades without taking damage.',
  'Barikat Ezici: Barikatlara çarpınca zırh hasarı almaz': 'Barricade Crusher: Zero damage when smashing barricades',
  'Ağır çelik şasi — temas ettiği sivil araçları daha az hasarla savurur.': 'Heavy steel chassis — rams traffic with reduced armor damage.',
  'Ağır Tampon: Çarpışma hasarı %40 düşük + güçlü savurma': 'Heavy Bumper: 40% less crash damage + strong ram',
  'Çift ağır namlulu zırhlı çekici — en yüksek zırh ve yıkıcı ateş gücü.': 'Twin heavy-turret armored rig — maximum armor and devastating firepower.',
  'Çift Ağır Taret: +%45 silah hasarı + azami zırh': 'Twin Heavy Turret: +45% weapon damage + max armor',
  'Normal seyir (75–100 km/s) ve Turbo üst hızını artırır': 'Increases cruise speed (75–100 km/h) and Turbo top speed',
  'Azami araç dayanıklılığını artırır': 'Increases maximum vehicle armor',
  'Hasar & cephane artar; Lv.3+ üçlü atış açar': 'Boosts damage & ammo; unlocks triple shot at Lv.3+',
  'Turbo Overdrive süresi ve dolum hızını artırır': 'Increases Turbo Overdrive duration and charge speed',
  'Ücretsiz Günlük Kapsül': 'Free Daily Capsule',
  'İzle & Aç': 'Watch & Open',
  'Yarın tekrar': 'Back tomorrow'
};

/* Dinamik metin kalıpları (TR -> EN) */
const PATTERNS = [
  [/^(\d+)\s*Etap\s*·\s*(\d+)\s*Araç$/, '$1 Stages · $2 Vehicles'],
  [/^(\d+)\s*Oyun$/, '$1 Games'],
  [/^Sv\.\s*(\d+)(\/\d+)?(.*)$/, 'Lv. $1$2$3'],
  [/^Seviye\s+(\d+)\s*•\s*(\d+)\s*XP kaldı$/, 'Level $1 • $2 XP left'],
  [/^Seviye\s+(\d+)$/, 'Level $1'],
  [/^Bölüm:\s*(\d+)$/, 'Level: $1'],
  [/^Skor:\s*(.+)$/, 'Score: $1'],
  [/^(.+?)\s*·\s*Günlük Yarış$/, '$1 · Daily Race'],
  [/^(.+?)\s+ZAFERİ!$/, '$1 VICTORY!'],
  [/^(.+?)\s+BİTTİ$/, '$1 OVER'],
  [/^İzle\s*\((\d+\/\d+)\)$/, 'Watch ($1)'],
  [/^Sv\.\s*(\d+)\s*Oyna\s*·\s*(.+)$/, 'Play Lv. $1 · $2'],
  [/^Sv\.\s*(\d+)\s*·\s*(.+)$/, 'Lv. $1 · $2'],
  [/^(.+?)\s+Yükseltmeleri\s*\((\d+)\s*\/\s*Turbo\s*(\d+)\s*km\/s\)$/, '$1 Upgrades ($2 / Turbo $3 km/h)'],
  [/^Açık:\s*(\d+\/\d+)\s*•\s*(.+)\s*•\s*açık bölüme dokun$/, 'Unlocked: $1 • $2 • tap an open level'],
  [/^Kaydır: Direksiyon • Sol Alt: Silah \/ Far • Sağ Alt: Turbo$/, 'Swipe: Steer • Bottom-Left: Weapon / Flash • Bottom-Right: Turbo'],
  [/^A\/D: Direksiyon • W: Silah • H: Selektör • Space: Turbo$/, 'A/D: Steer • W: Weapon • H: Flash • Space: Turbo'],
  [/^Sol\/Sağ: Hareket • Yukarı: Zıpla$/, 'Left/Right: Move • Up: Jump'],
  [/^Sürükle: Uç • Otomatik Ateş$/, 'Drag: Fly • Auto Fire'],
  [/^Geri Çek & Bırak: Fırlat$/, 'Pull Back & Release: Launch']
];

const THEME_TR_EN = [
  ['Güneşli Gündüz', 'Sunny Day'],
  ['Alacakaranlık Kanyon', 'Dusk Canyon'],
  ['Tozlu Çöl Fırtınası', 'Dusty Desert'],
  ['Yağmurlu Gece', 'Rainy Night'],
  ['Karlı & Buzlu Geçit', 'Snowy Pass'],
  ['Güneşli', 'Sunny'],
  ['Yeşil Vadi', 'Green Valley'],
  ['Süper Kedi', 'Super Cat'],
  ['Sert Kahve', 'Bold Coffee'],
  ['Güdümlü Terlik', 'Homing Slipper'],
  ['Plazma Lazer', 'Plasma Laser'],
  ['Neon Oda', 'Neon Room']
];

let curLang = 'tr';
let observer = null;

function detectInitialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch (e) { /* ignore */ }
  const nav = (typeof navigator !== 'undefined' && (navigator.language || navigator.userLanguage)) || 'tr';
  return /^tr\b/i.test(nav) ? 'tr' : 'en';
}

export function getLang() { return curLang; }

export function translateStr(raw) {
  if (curLang === 'tr' || typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed || /^[\d.,:+%\-/\s•·]+$/.test(trimmed)) return raw;

  const lead = raw.slice(0, raw.indexOf(trimmed));
  const trail = raw.slice(raw.indexOf(trimmed) + trimmed.length);

  if (Object.prototype.hasOwnProperty.call(EXACT, trimmed)) {
    return lead + EXACT[trimmed] + trail;
  }
  for (let i = 0; i < PATTERNS.length; i++) {
    const [re, rep] = PATTERNS[i];
    if (re.test(trimmed)) {
      let out = trimmed.replace(re, rep);
      for (const [trW, enW] of THEME_TR_EN) {
        if (out.includes(trW)) out = out.replaceAll(trW, enW);
      }
      return lead + out + trail;
    }
  }
  // Kısa kısmi başlık eşleştirmesi (ör. "Yeşil Vadi 1 · Günlük Yarış" veya kart isimleri)
  let out = trimmed;
  let changed = false;
  for (const [trW, enW] of THEME_TR_EN) {
    if (out.includes(trW)) { out = out.replaceAll(trW, enW); changed = true; }
  }
  if (changed) return lead + out + trail;
  return raw;
}

/** JS kodundan doğrudan çeviri yardımcısı (tr metin + opsiyonel doğrudan en karşılık). */
export function t(trText, enText = null) {
  if (curLang === 'tr') return trText;
  return enText != null ? enText : translateStr(trText);
}

function shouldSkipEl(el) {
  if (!el || el.nodeType !== 1) return false;
  if (SKIP_TAGS.has(el.tagName) || SKIP_IDS.has(el.id)) return true;
  if (document.body.classList.contains('in-game')) {
    if (el.id === 'hudStat1' || el.id === 'hudStat2' || el.id === 'hudTimer') return true;
  }
  return false;
}

function translateTextNode(node) {
  const parent = node.parentElement;
  if (!parent || shouldSkipEl(parent)) return;
  const val = node.nodeValue;
  if (!val || !val.trim()) return;
  if (LAST_EN.get(node) === val) return;
  ORIG_TEXT.set(node, val);
  TRACKED_TEXT.add(node);
  const en = translateStr(val);
  if (en !== val) {
    LAST_EN.set(node, en);
    node.nodeValue = en;
  }
}

function translateAttrs(el) {
  if (shouldSkipEl(el)) return;
  for (const attr of ['title', 'aria-label', 'placeholder']) {
    const v = el.getAttribute(attr);
    if (!v) continue;
    let map = ORIG_ATTR.get(el);
    if (!map) { map = {}; ORIG_ATTR.set(el, map); TRACKED_EL.add(el); }
    if (!(attr in map)) map[attr] = v;
    const en = translateStr(map[attr]);
    if (en !== v) el.setAttribute(attr, en);
  }
}

function walkEn(root) {
  if (!root) return;
  if (root.nodeType === 3) { translateTextNode(root); return; }
  if (root.nodeType !== 1 || shouldSkipEl(root)) return;
  translateAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      if (n.nodeType === 1 && shouldSkipEl(n)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cur;
  while ((cur = w.nextNode())) {
    if (cur.nodeType === 3) translateTextNode(cur);
    else translateAttrs(cur);
  }
}

function restoreTr() {
  for (const node of TRACKED_TEXT) {
    const orig = ORIG_TEXT.get(node);
    if (orig !== undefined && node.nodeValue !== orig) {
      LAST_EN.delete(node);
      node.nodeValue = orig;
    }
  }
  for (const el of TRACKED_EL) {
    const map = ORIG_ATTR.get(el);
    if (!map) continue;
    for (const [attr, orig] of Object.entries(map)) {
      if (el.getAttribute(attr) !== orig) el.setAttribute(attr, orig);
    }
  }
}

function connectObserver() {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((list) => {
    if (curLang !== 'en') return;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m.type === 'characterData') {
        translateTextNode(m.target);
      } else if (m.type === 'childList') {
        for (let j = 0; j < m.addedNodes.length; j++) walkEn(m.addedNodes[j]);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

function disconnectObserver() {
  if (observer) { observer.disconnect(); observer = null; }
}

export function refreshLangUI() {
  document.documentElement.lang = curLang;
  document.title = 'SnapArcade';
  document.querySelectorAll('#settingsLang [data-lang]').forEach((b) => {
    const on = b.dataset.lang === curLang;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

export function setLang(lang, { silent = false } = {}) {
  const next = lang === 'en' ? 'en' : 'tr';
  const changed = next !== curLang;
  curLang = next;
  try { localStorage.setItem(LANG_KEY, curLang); } catch (e) { /* ignore */ }
  if (!silent && changed) AudioManager.sfx('click');
  if (curLang === 'en') {
    walkEn(document.body);
    connectObserver();
  } else {
    disconnectObserver();
    restoreTr();
  }
  refreshLangUI();
}

export function initI18n() {
  curLang = detectInitialLang();
  refreshLangUI();
  if (curLang === 'en') {
    walkEn(document.body);
    connectObserver();
  }
}
