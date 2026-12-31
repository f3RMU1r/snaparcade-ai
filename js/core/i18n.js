/* SnapArcade — core/i18n.js (v2.8.0, v2.8.1 tam EN kapsamı)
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
const ATTR_EN = new WeakMap(); // v2.8.1: öznitelikte en son bizim yazdığımız EN değer (uygulama değiştirirse yeni TR aslı alınır)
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

/* v2.8.1: Genişletilmiş EN sözlüğü TEMBEL yüklenir — yalnızca dil ilk kez 'en' olduğunda kurulur.
 * Türkçe açılışta (varsayılan) bu tablolar hiç değerlendirilmez; soğuk açılış süresi v2.8.0 ile aynı kalır. */
let enPackReady = false;
function ensureEnPack() {
  if (enPackReady) return;
  enPackReady = true;
  /* ---------------- v2.8.1 Tam EN kapsamı ----------------
   * Apex Climb (etap/mod kartları, biyomlar, 10 araç, yükseltmeler, boyalar), Otoyol Garajı, Dükkan (5 sekme), Ödül Yolu,
   * Kartlar / Stüdyo (başlangıç + kapsül kartları yalnızca GÖRÜNÜMDE çevrilir, kayıt verisi Türkçe kalır), Ayarlar,
   * Bölüm Haritası, duraklatma / bitiş ekranı ve erişilebilirlik etiketleri (aria-label / title). */
  Object.assign(EXACT, {
    // Apex Climb: biyom sekmeleri, başlıklar, modlar
    'Yeşil': 'Green', 'Çöl': 'Desert', 'Karlı': 'Snowy', 'Bataklık': 'Swamp', 'Şantiye': 'Site', 'Volkanik': 'Volcanic', 'Antik': 'Ancient', 'Ay': 'Moon',
    'YEŞIL VADI': 'GREEN VALLEY', 'YEŞİL VADİ': 'GREEN VALLEY', 'ÇÖL KANYONU': 'DESERT CANYON', 'KARLI DAĞ': 'SNOWY MOUNTAIN', 'BATAKLIK & ORMAN': 'SWAMP & FOREST',
    'ŞANTIYE / KIRIK YOL': 'CONSTRUCTION / BROKEN ROAD', 'ŞANTİYE / KIRIK YOL': 'CONSTRUCTION / BROKEN ROAD', 'VOLKANIK GEÇIT': 'VOLCANIC PASS', 'VOLKANİK GEÇİT': 'VOLCANIC PASS',
    'ANTIK MAĞARA / HARABE': 'ANCIENT CAVE / RUINS', 'ANTİK MAĞARA / HARABE': 'ANCIENT CAVE / RUINS', 'AY & GECE OTOYOLU': 'MOON & NIGHT HIGHWAY',
    'FİNAL': 'FINAL', 'Günün Etabı': 'Daily Stage', '2x altın': '2x gold', '2x alındı': '2x claimed', 'Ücretsiz Dene': 'Try for Free', 'Kendi Aracınla': 'With Your Vehicle',
    'Sonsuz Mod': 'Endless Mode', 'yeni': 'new', 'Her 500 m yeni biyom • her km bonus altın': 'New biome every 500 m • bonus gold every km', 'Başla': 'Start',
    'topla': 'in total', 'Önceki etabı bitir': 'Finish the previous stage', 'Önce önceki etabı bitir': 'Finish the previous stage first',
    'Etap seçimi': 'Stage selection', 'Biyomlar': 'Biomes', 'Apex Climb Garajı': 'Apex Climb Garage', 'Sür •': 'Drive •', 'Kilitli': 'Locked', 'MAKS': 'MAX', 'Kupon': 'Coupon',
    'Kuşan': 'Equip', 'Kuşanıldı': 'Equipped', 'Satın Al': 'Buy',
    'Yeşil Vadi: Ahşap köprüler, başlangıç dostu': 'Green Valley: Wooden bridges, beginner friendly',
    'Çöl Kanyonu: Kum tepeleri, yumuşak kum direnci': 'Desert Canyon: Sand dunes, soft sand drag',
    'Karlı Dağ: Kaygan buz yamaları, düşük tutuş': 'Snowy Mountain: Slippery ice patches, low grip',
    'Bataklık & Orman: Çamur havuzları (büyük lastik + güçlü motor avantajlı)': 'Swamp & Forest: Mud pools (big tires + strong engine help)',
    'Şantiye / Kırık Yol: Esneyen / çöken köprüler, zıplama rampaları': 'Construction / Broken Road: Bending / collapsing bridges, jump ramps',
    'Volkanik Geçit: Sarp bazalt yokuşlar, sıkı yakıt': 'Volcanic Pass: Steep basalt climbs, tight fuel',
    'Antik Mağara / Harabe: Alçak kaya tavanlı tüneller': 'Ancient Cave / Ruins: Tunnels with low rock ceilings',
    'Ay & Gece Otoyolu: Düşük yerçekimi, dev kraterler, hız rampaları': 'Moon & Night Highway: Low gravity, giant craters, speed ramps',
    // Apex araç açıklamaları
    'Hafif, dengeli, affedici. İlk tırmanış için ideal.': 'Light, balanced, forgiving. Ideal for your first climb.',
    'Hafif ve çevik: hızlı ivmelenir, havada seri takla atar. Sürücü açıkta — denge ister.': 'Light and nimble: quick to accelerate, flips fast in the air. Exposed rider — needs balance.',
    'Dev tekerlek, uzun süspansiyon: kayaları ezer geçer.': 'Giant wheels, long suspension: crushes right over rocks.',
    'Uzun yollu yumuşak süspansiyon: çukur ve tümsekleri yutar. Dengeli orta sınıf.': 'Long-travel soft suspension: swallows holes and bumps. Balanced mid-class.',
    'Alçak gövde, yüksek hız. Düzlükte rakipsiz.': 'Low body, high speed. Unbeatable on the flats.',
    'Ön kayak + arka palet: Karlı Dağ ve buz yamalarında rakipsiz tutuş.': 'Front ski + rear track: unmatched grip on Snowy Mountain and ice patches.',
    'Düşük yerçekimi tahriği + havada itici. Taklaların ustası.': 'Low-gravity drive + mid-air thruster. Master of flips.',
    'Çift arka aks, ağır ve devrilmeye dirençli: Bataklık ve Şantiye uzmanı.': 'Twin rear axles, heavy and hard to tip over: Swamp and Construction specialist.',
    'Yüksek hız + yere bastırma kuvveti: sert yokuş, gece otoyolu ve ay rampalarında güçlü.': 'High speed + downforce: strong on steep climbs, the night highway and moon ramps.',
    'Paletli ağır tırmanıcı: en yüksek tutuş ve devrilme direnci. Geç etapların zirve aracı.': 'Tracked heavy climber: best grip and tip resistance. The top pick for late stages.',
    // Apex yükseltmeleri
    'Süspansiyon': 'Suspension', 'Lastikler': 'Tires', 'Yakıt Deposu': 'Fuel Tank', 'Lastik Ebatı': 'Tire Size', 'Takla Kafesi': 'Roll Cage',
    '+%12 tork, +%6 azami hız': '+12% torque, +6% top speed', '+%10 yay/amortisör, +%6 havada kontrol': '+10% springs/dampers, +6% air control',
    '+%9 tutunma': '+9% grip', '+%18 depo': '+18% tank', '+%7 lastik çapı: yerden yükseklik, tümsek geçişi, tutuş': '+7% tire diameter: ground clearance, bump clearing, grip',
    'kask darbesini emen kırılabilir kalkan (Lv.1–5: 1/1/2/2/3 şarj, artan kurtarma)': 'breakable shield that absorbs helmet hits (Lv.1–5: 1/1/2/2/3 charges, stronger recovery)',
    'elle turbo: depo 1.2→3.0 sn, itiş artar; takla / yakıt ile dolar': 'manual turbo: tank 1.2→3.0 s, more thrust; refills with flips / fuel',
    // Otoyol Garajı
    'Turbo Otoyol Garajı': 'Turbo Highway Garage', 'Otoyol Araçları': 'Highway Vehicles',
    // Dükkan: Güç
    'Kalıcı yetenekler her oyunda geçerli. Seviye arttıkça fiyat yükselir.': 'Permanent perks apply in every game. The price rises with each level.',
    'Güçlendirme Süresi': 'Power-up Duration', 'Kombo Koruma Penceresi': 'Combo Guard Window', 'Ateş Dalgası Süresi': 'Fever Duration', 'Altın Çarpanı': 'Gold Multiplier',
    '+%15 güç süresi • Şu an:': '+15% power-up time • Now:', '+0.35 sn kombo süresi • Şu an:': '+0.35 s combo time • Now:', '+1 sn ateş dalgası • Şu an:': '+1 s fever • Now:',
    '+%12 altın • Şu an:': '+12% gold • Now:',
    // Dükkan: Kapsül
    'Standart Kapsül': 'Standard Capsule', 'Nadir Kapsül': 'Rare Capsule',
    'Nadir/Epik kart, şanslıysan Efsanevi • %25 Füzyon Çekirdeği': 'Rare/Epic card, Legendary if you are lucky • 25% Fusion Core',
    'Epik ve üstü garanti • %8 Mitik • %20 2x Füzyon Çekirdeği': 'Epic or better guaranteed • 8% Mythic • 20% 2x Fusion Core',
    'Füzyon Çekirdeği:': 'Fusion Core:', "— Füzyon Lab'da altın yerine harcanır ve yeni karta +5 istatistik verir.": '— spent instead of gold in the Fusion Lab and gives the new card +5 stats.',
    'Kart Güç yükseltmesi': 'Card Power upgrade', 'Koleksiyon ekranında: her kartın altındaki': 'On the Collection screen: use the', 'butonuyla (Güç 1 → 5).': 'button under each card (Power 1 → 5).',
    'Koleksiyona git': 'Go to Collection', 'KAPSÜL AÇILDI': 'CAPSULE OPENED', 'Kuşan & Koleksiyon': 'Equip & Collection',
    // Dükkan: Çark
    'kupon,': 'coupon,', '15 dk 2x altın,': '15 min 2x gold,', 'nadir görünüm.': 'rare skin.', '2x 15dk': '2x 15min', 'Nadir': 'Rare', 'Ücretsiz Çevir': 'Free Spin',
    'Bugünlük çevirmeler bitti — yarın yine gel!': "Today's spins are used up — come back tomorrow!", 'ÇARK ÖDÜLÜ': 'WHEEL PRIZE', 'BONUS ÖDÜL': 'BONUS REWARD',
    // Dükkan: Görünüm
    'Kahramanının oyundaki modeli değişir (kart görselin korunur).': "Changes your hero's in-game model (your card art stays).",
    'Altın modeller yalnızca reklam bonusuyla düşer.': 'Gold models drop only from ad bonuses.', 'Klasik': 'Classic', 'Yalnızca kahraman kartın': 'Your hero card only',
    'Rüzgârda dalgalanan bandana ve atkı': 'Bandana and scarf flowing in the wind', 'Metal zırh, parlayan vizör, jet botlar': 'Metal armor, glowing visor, jet boots',
    'Altın taç, altın çerçeve ve parıltı • yalnızca ödül': 'Gold crown, gold frame and sparkle • reward only', 'Reklam Ödülü': 'Ad Reward',
    'Mat karbon gövde ve kırmızı yarış şeritleri': 'Matte carbon body with red racing stripes', 'Metalik kobalt mavi gövde ve mavi alt ışık': 'Metallic cobalt-blue body with blue underglow',
    'Sırt jeti, alev ve buhar izi': 'Back jet with flame and vapor trail', 'Çırpan zarlı kanatlar': 'Flapping webbed wings', 'Kaya kabuğu ve alev kuyruğu': 'Rock shell and flame tail',
    'Elektrik arkları ve enerji halkası': 'Electric arcs and an energy ring', 'Apex Climb • Araç Boyası': 'Apex Climb • Vehicle Paint',
    'Araç Yükseltme Kuponların:': 'Your Vehicle Upgrade Coupons:', "— Garaj'da altın yerine kullanılır.": '— used instead of gold in the Garage.',
    '2x Altın Çarpanı aktif': '2x Gold Multiplier active', '• kalan': '• left',
    // Dükkan: Tema
    'Arayüz vurgu tonu ve oyun içi parçacık/yazı renkleri değişir.': 'Changes the UI accent color and in-game particle/text colors.',
    // Ödül Yolu
    'Bedava Standart Kapsül': 'Free Standard Capsule', 'EPİK ekipman kartı': 'EPIC gear card',
    'Ödül Yolu basamaklarından unvan aç; üst barda ve skor kartında görünür.': 'Unlock titles from Reward Road steps; they show in the top bar and on score cards.',
    'Al': 'Claim', 'Alındı': 'Claimed', 'Tümü tamamlandı!': 'All complete!',
    // Kartlar & Stüdyo (başlangıç kartları: görünüm katmanı)
    'Siber': 'Cyber', 'Alev': 'Fire', 'Fırtına': 'Storm', 'Harita': 'Map', 'Kozmik': 'Cosmic', 'Su': 'Water', 'Buz': 'Ice',
    'Lazer Miyavlama': 'Laser Meow', 'Espresso Patlaması': 'Espresso Blast', 'Isı Güdümlü Fırlatma': 'Heat-Seeking Launch', 'Yüksek Platformlar': 'High Platforms',
    'Hızlı Plazma Atışı': 'Rapid Plasma Shot', 'Yeni Parkur Düzeni': 'New Parkour Layout',
    '"Mama kabı boşsa arena yanar!"': '"Empty food bowl? The arena burns!"', '"Pazartesi sabahı benden sorulur!"': '"Monday mornings are on me!"',
    '"Kaçabilirsin ama saklanamazsın!"': '"You can run, but you can\'t hide!"', '"Kendi odanda siber parkur!"': '"Cyber parkour in your own room!"', '"Işık hızında darbe!"': '"Strike at light speed!"',
    '"Kapsülden yeni çıktım, hazırım!"': '"Fresh out of the capsule and ready!"', '"Kuşan ve skoru katla!"': '"Equip me and multiply your score!"', '"Keşfedilecek yeni raflar!"': '"New shelves to explore!"',
    'Kuyruk Lazeri': 'Tail Laser', '8-Bit Nefes': '8-Bit Breath', 'Gece Görüşü': 'Night Vision', 'Sekiz Kol Kombosu': 'Eight-Arm Combo', 'Gölge Adımı': 'Shadow Step',
    'Magma Kalkanı': 'Magma Shield', 'Buz Ulumasi': 'Ice Howl', 'Roket Yumruk': 'Rocket Punch', 'Işın Kesiği': 'Beam Slash', 'Çift Atış': 'Double Shot', 'Geri Dönüş': 'Return Strike',
    'Yer Sarsıntısı': 'Ground Quake', 'Yıldız Yağmuru': 'Star Shower', 'Delici Ok': 'Piercing Arrow',
    'FÜZYON (': 'FUSION (', 'Devam Ediyor...': 'In Progress...',
    // Ayarlar & erişilebilirlik
    'Dengeli': 'Balanced',
    'Cihaza göre ayarlanır; Apex Climb yavaşlarsa çözünürlük bir sonraki etapta kendiliğinden düşer (sürüşte donma yok).': 'Adapts to your device; if Apex Climb slows down, resolution drops automatically from the next stage (no stutter while driving).',
    'En akıcı: düşük çözünürlük, az parçacık, ekstra ışık/dekor yok.': 'Smoothest: low resolution, fewer particles, no extra lights/decor.',
    'Akıcılık ve netlik dengesi.': 'A balance of smoothness and sharpness.',
    'En zengin görüntü: tüm efektler + detaylı arazi. Telefonda en fazla 1.35x çözünürlük; kasarsa yalnız çözünürlük (sonraki etapta) düşer, efektler kalır.': 'Richest visuals: all effects + detailed terrain. Up to 1.35x resolution on phones; if it lags, only resolution drops (from the next stage), effects stay.',
    'İkonlar: Microsoft Fluent Emoji (MIT) • game-icons.net — Lorc, Delapouite, Guard13007 ve diğerleri (CC BY 3.0)': 'Icons: Microsoft Fluent Emoji (MIT) • game-icons.net — Lorc, Delapouite, Guard13007 and others (CC BY 3.0)',
    'Dükkan ve Yükseltme': 'Shop & Upgrades', 'Görevler': 'Quests', 'Ses Mikseri': 'Sound Mixer', 'Son Hamleyi Geri Al': 'Undo Last Move', 'Bölüm Haritası (1–50)': 'Level Map (1–50)',
    'Geçiş reklamı kapalı (ödüllü reklam izledin)': 'Interstitial ads off (you watched a rewarded ad)', 'Duraklat': 'Pause', 'Duraklatıldı': 'Paused', 'Ana gezinme': 'Main navigation',
    'Arka plan müziği': 'Background music', 'Müzik: sessize al / aç': 'Music: mute / unmute', 'Apex Climb motor sesi': 'Apex Climb engine sound', 'Motor: sessize al / aç': 'Engine: mute / unmute',
    'Toplama, vuruş, düğme sesleri': 'Pickups, hits and button sounds', 'Efektler: sessize al / aç': 'Effects: mute / unmute', 'Reklam izle: Süper Başlangıç': 'Watch ad: Super Start',
    'Müzik seviyesi': 'Music level', 'Motor seviyesi': 'Engine level', 'Efektler seviyesi': 'Effects level', 'Oyun içi müzik': 'In-game music', 'Grafik kalitesi': 'Graphics quality', 'FPS göster': 'Show FPS',
    // Bölüm Haritası & oyun içi DOM
    'Gökyüzü Seferi': 'Sky Expedition', 'Fizik Yıkım': 'Physics Smash', 'Parkur': 'Parkour', 'Otoyol': 'Highway', 'Gökyüzü': 'Sky', 'Sapan': 'Slingshot', 'Piksel Fırtınası': 'Pixel Storm',
    'Kombo koruması': 'Combo guard',
    'Sol: Kaydır Yürü • Sağ: Dokun Zıpla / Kaydır Dash': 'Left: Swipe to Walk • Right: Tap to Jump / Swipe to Dash',
    '←/→ veya A/D: Yürü • Space: Zıpla • Shift: Dash': '←/→ or A/D: Walk • Space: Jump • Shift: Dash',
    'Basılı Tut: Yüksel • Sağa Kaydır / Çift Dokun: Turbo Dash': 'Hold: Rise • Swipe Right / Double Tap: Turbo Dash', 'Space basılı: Yüksel • Shift: Turbo Dash': 'Hold Space: Rise • Shift: Turbo Dash',
    "Sapanı Çek-Bırak • Havadayken Dokun: 3'lü Bölünme": 'Pull & Release the Slingshot • Tap Mid-Air: Triple Split', "Fareyle Çek-Bırak • Space: 3'lü Bölünme": 'Drag & Release with Mouse • Space: Triple Split',
    'Sağ yarı: GAZ • Sol yarı: FREN — Havada: Gaz arkaya, Fren öne yatırır': 'Right half: GAS • Left half: BRAKE — In the air: Gas tilts back, Brake tilts forward',
    '→ / D: Gaz • ← / A: Fren — Havada yatırarak takla at': '→ / D: Gas • ← / A: Brake — Tilt in the air to flip',
    'Neon Piksel Fırtınasına yakalandın!': 'The Neon Pixel Storm caught you!'
  });

  /* v2.8.1 ek kalıplar (özelden genele; mevcut kalıplardan ÖNCE denenir) */
  const EL_EN = { Siber: 'Cyber', Alev: 'Fire', 'Fırtına': 'Storm', Harita: 'Map', Silah: 'Weapon', Kozmik: 'Cosmic', Su: 'Water', Buz: 'Ice' };
  PATTERNS.unshift(
    [/^(Siber|Alev|Fırtına|Harita|Silah|Kozmik|Su|Buz)\s*•\s*Sv\.\s*(\d+)$/, (m, e, l) => `${EL_EN[e]} • Lv.${l}`],
    [/^(.+?): önceki biyomun finalini bitir veya toplam (\d+)$/, '$1: finish the previous biome final or collect $2'],
    [/^(.+?): önceki biyomun finalini bitir$/, '$1: finish the previous biome final'],
    [/^Etap (\d+): (.+) \((\d+) m\) seçildi$/, 'Stage $1: $2 ($3 m) selected'],
    [/^Etap (\d+) • (.+)$/, 'Stage $1 • $2'],
    [/^Etap (\d+)$/, 'Stage $1'],
    [/^(.+?) • (\d+) m • en iyi (\d+) m$/, '$1 • $2 m • best $3 m'],
    [/^(.+?) Yükseltmeleri$/, '$1 Upgrades'],
    [/^(.+?) Oyna — Seviye (\d+)$/, '$1 — Play Level $2'],
    [/^(.+?) Oyna$/, 'Play $1'],
    [/^Seviye (\d+)\/(\d+)$/, 'Level $1/$2'],
    [/^\+%(\d+) süre$/, '+$1% time'],
    [/^(\+?[\d.]+) sn$/, '$1 s'],
    [/^\+(\d+) Füzyon Çekirdeği$/, '+$1 Fusion Core'],
    [/^Toplam: (\d+) — Füzyon Lab'da bedava ve güçlü füzyon!$/, 'Total: $1 — free, powerful fusion in the Fusion Lab!'],
    [/^Günde 1 ücretsiz çevirme • reklamla günde (\d+) ekstra\. Dilimler: altın paketleri,$/, '1 free spin per day • $1 extra per day with ads. Slices: gold packs,'],
    [/^Reklam İzle • Çevir \((\d+) kaldı\)$/, 'Watch Ad • Spin ($1 left)'],
    [/^Sonraki hedef: (\d+)$/, 'Next goal: $1'],
    [/^Kombo koruması(\s*•)?$/, 'Combo guard$1'],
    [/^\((\d+) kaldı\)$/, '($1 left)'],
    [/^(\d+) Altın$/, '$1 Gold'],
    [/^(\d+) Altın \+ Unvan: (.+)$/, '$1 Gold + Title: $2'],
    [/^EFSANEVİ kart \+ Unvan: (.+)$/, 'LEGENDARY card + Title: $1'],
    [/^Aurora Efsane teması \+ Unvan: (.+)$/, 'Aurora Legend theme + Title: $1'],
    [/^Güç (\d+)\/(\d+)$/, 'Power $1/$2'],
    [/^İstatistik \+(\d+) \(Güç 4: ek kalkan\)$/, 'Stats +$1 (Power 4: extra shield)'],
    [/^İstatistik \+(\d+)$/, 'Stats +$1'],
    [/^Ek kalkan \+1 • istatistik \+(\d+)$/, 'Extra shield +1 • stats +$1'],
    [/^Mıknatıs \+%(\d+) • Altın \+%(\d+)$/, 'Magnet +$1% • Gold +$2%'],
    [/^Skor \+%(\d+)$/, 'Score +$1%'],
    [/^Çekirdek: (\d+)\)$/, 'Core: $1)'],
    [/^Açık: (\d+)\/(\d+) •$/, 'Unlocked: $1/$2 •'],
    [/^(\d+)\/(\d+) • açık bölüme dokun$/, '$1/$2 • tap an open level'],
    [/^Dünya (\d+): (.+)$/, 'World $1: $2'],
    [/^Bölüm (\d+) kilitli$/, 'Level $1 locked'],
    [/^Bölüm (\d+)$/, 'Level $1'],
    [/^(\d+) daha$/, '$1 more'],
    [/^portal için (\d+)$/, '$1 needed for the portal'],
    [/^Kalkan x(\d+)(\s*•)?$/, 'Shield x$1$2'],
    [/^\+(\d+) atış(\s*•)?$/, '+$1 shots$2'],
    [/^Skor x([\d.]+)(\s*•)?$/, 'Score x$1$2'],
    [/^Mıknatıs \+(\d+)%(\s*•)?$/, 'Magnet +$1%$2'],
    [/^Altın x([\d.]+)(\s*•)?$/, 'Gold x$1$2'],
    [/^Güç \+%(\d+)(\s*•)?$/, 'Power +$1%$2'],
    [/^Kombo \+([\d.]+) sn(\s*•)?$/, 'Combo +$1 s$2'],
    [/^Ateş \+([\d.]+) sn(\s*•)?$/, 'Fever +$1 s$2'],
    [/^SV\. (\d+) TAMAMLANDI!$/, 'LV. $1 COMPLETE!'],
    [/^SV\. (\d+) BAŞARISIZ$/, 'LV. $1 FAILED'],
    [/^Bölüm (\d+) Sv\. (\d+) açıldı!( •)?$/, 'World $1 Lv. $2 unlocked!$3'],
    [/^Sv\. (\d+) açıldı!( •)?$/, 'Lv. $1 unlocked!$2'],
    [/^Seviye ödülü \+(\d+)$/, 'Level reward +$1'],
    [/^Sonraki Seviye \(Sv\. (\d+)\)$/, 'Next Level (Lv. $1)'],
    [/^Sonraki oyun: (.+)$/, 'Next game: $1'],
    [/^(\d+) altın daha gerekiyor( — oyna, kazan!)?$/, '$1 more gold needed$2'],
    [/^ — oyna, kazan!$/, ' — play and earn!']
  );

  /* v2.8.1 bölüm planları (chapter kartı, oyun içi kurallar ve ipuçları) */
  Object.assign(EXACT, {
    'ZİKZAK KULE': 'ZIGZAG TOWER', 'İKİZ SÜTUN': 'TWIN PILLARS', 'MERDİVEN KOŞUSU': 'STAIR RUN', 'ADA ATLAMA': 'ISLAND HOP', 'MERKEZİ ASANSÖR': 'CENTRAL ELEVATOR',
    'DAR BACA': 'NARROW CHIMNEY', 'KÖPRÜ GEÇİDİ': 'BRIDGE CROSSING', 'BOSS TIRMANIŞI': 'BOSS CLIMB',
    'Kırmızı diken tuzakları': 'Red spike traps', 'Yeşil trambolinler': 'Green trampolines', 'Hareketli neon platformlar': 'Moving neon platforms',
    'Kaybolan kırılgan platformlar': 'Vanishing fragile platforms', 'Açılıp kapanan lazer bariyerleri': 'Switching laser barriers',
    'Işınlanma portalları (mavi': 'Teleport portals (blue', 'turuncu)': 'orange)',
    'DİKEN TARLASI': 'SPIKE FIELD', 'YAY SIÇRAYIŞI': 'SPRING BOUNCE', 'HAREKETLİ RAYLAR': 'MOVING RAILS', 'KIRILGAN ZEMİN': 'FRAGILE FLOOR', 'LAZER GEÇİDİ': 'LASER PASSAGE', 'IŞINLANMA AĞI': 'TELEPORT NETWORK',
    'Tüm yıldızları topla, portal açılsın': 'Collect all stars to open the portal',
    'TEK KULE': 'SINGLE TOWER', 'PİRAMİT': 'PYRAMID', 'İKİZ HİSAR': 'TWIN FORTS', 'ASMA KÖPRÜ': 'SUSPENSION BRIDGE', 'ZIRHLI SIĞINAK': 'ARMORED BUNKER', 'MERDİVEN KALE': 'STAIR CASTLE',
    'ÇATI KALKANLI EV': 'ROOF-SHIELDED HOUSE', 'TNT ZİNCİR DEPOSU': 'TNT CHAIN DEPOT', 'YÜKSEK SÜTUNLAR': 'TALL PILLARS', 'LABİRENT DUVAR': 'MAZE WALL',
    'UÇAN PLATFORM KALESİ': 'FLOATING PLATFORM FORT', 'DEV BOSS ŞATOSU': 'GIANT BOSS CASTLE',
    'Taş bloklar (4 HP)': 'Stone blocks (4 HP)', 'Kırılmaz çelik kirişler: üstten aşırt': 'Unbreakable steel beams: lob over them', 'Sekme tamponları': 'Bounce bumpers',
    'Buz blokları: kırılınca kayıp hasar verir': 'Ice blocks: slide and deal damage when broken', 'Kalenin önünde gezen kalkan': 'A shield patrolling in front of the castle',
    'TAŞ DUVARLAR': 'STONE WALLS', 'ÇELİK KİRİŞLER': 'STEEL BEAMS', 'SEKME TAMPONU': 'BOUNCE BUMPER', 'BUZ KALESİ': 'ICE CASTLE', 'HAREKETLİ KALKAN': 'MOVING SHIELD',
    'Merkezde 2 HP Boss hedef: ekstra ödül': 'Center 2 HP boss target: extra reward',
    "4 şeritli otoyolda makas at, Turbo doldur ve TİTAN TIR'ı devir": 'Weave through the 4-lane highway, charge Turbo and topple the TITAN TRUCK',
    'Kırılabilir Yol Barikatları (Silah veya Turbo ile dağıt)': 'Breakable Road Barricades (smash with Weapon or Turbo)', 'Hızlı Çakarlı Polis Araçları': 'Fast Police Cruisers',
    'Yoğun Tır & Taksi Konvoyları': 'Dense Truck & Taxi Convoys', 'Aşırı Hızlı Şerit Değiştiren Trafik': 'Speeding Lane-Changing Traffic',
    'TİTAN Zırhlı Tır': 'TITAN Armored Truck', '6x6 SWAT Müdahale': '6x6 SWAT Response', 'Saldırı Helikopteri': 'Attack Helicopter', 'Zırhlı TİTAN Konvoyu': 'Armored TITAN Convoy',
    'SWAT & Hava Desteği': 'SWAT & Air Support', 'TİTAN ZIRHLI TIR': 'TITAN ARMORED TRUCK', '6X6 SWAT MÜDAHALE': '6X6 SWAT RESPONSE', 'SALDIRI HELİKOPTERİ': 'ATTACK HELICOPTER',
    'ZIRHLI TİTAN KONVOYU': 'ARMORED TITAN CONVOY', 'SWAT & HAVA DESTEĞİ': 'SWAT & AIR SUPPORT',
    'BARİKAT HATTI': 'BARRICADE LINE', 'POLİS TAKİBİ': 'POLICE CHASE', 'AĞIR KONVOY': 'HEAVY CONVOY', 'TURBO FIRTINA': 'TURBO STORM',
    'Makas at, Turbo doldur ve hedef mesafeye ulaş': 'Weave, charge Turbo and reach the target distance', 'Yakın geçişlerle Turbo ve cephane doldur': 'Charge Turbo and ammo with near misses',
    'Enerji küreleri + kavisli halka dizileri': 'Energy orbs + curved ring trails', 'Devriye dronları + alev sütunları': 'Patrol drones + flame columns', 'Dar lazer kapıları': 'Narrow laser gates',
    'Meteor yağmuru + rüzgâr bölgeleri': 'Meteor shower + wind zones', 'Uyarılı lazer ışınları + karışık dalgalar': 'Telegraphed laser beams + mixed waves',
    'Tekli atış': 'Single shot', "3'lü yelpaze": 'Triple fan', 'Çift lazer': 'Twin lasers', 'Kalkanlı çekirdek': 'Shielded core', 'Mermi yağmuru': 'Bullet storm',
    'NEON HALKALAR': 'NEON RINGS', 'ALEV KORİDORU': 'FLAME CORRIDOR', 'LAZER KAPILARI': 'LASER GATES', 'METEOR FIRTINASI': 'METEOR STORM', 'KOZMİK IŞINLAR': 'COSMIC BEAMS',
    'Standart fizik': 'Standard physics', 'Hızlı tempo, ısı ve alev tuzakları': 'Fast tempo, heat and fire traps', 'Buzda hafif kayma, kırılgan bloklar': 'Slight sliding on ice, fragile blocks',
    'Rüzgâr, hareketli engeller, dinamik kalkanlar': 'Wind, moving obstacles, dynamic shields', 'Düşük yerçekimi, portallar, hibrit zorluk': 'Low gravity, portals, hybrid difficulty',
    'Gündüz': 'Day', 'Gün Batımı': 'Sunset', 'Uzay': 'Space', 'Final': 'Final',
    // oyun içi tuval metinleri (Juice / rozet / HUD)
    'KOMBO KORUNDU': 'COMBO SAVED', 'KALKAN!': 'SHIELD!', 'KALKAN': 'SHIELD', 'MIKNATIS': 'MAGNET', 'SKOR': 'SCORE', 'YAVAŞ': 'SLOW', 'AĞIR TOP': 'HEAVY BALL',
    'REKORA ÇOK YAKIN!': 'SO CLOSE TO THE RECORD!', 'REKOR!': 'RECORD!', 'ATEŞ DALGASI!': 'FEVER WAVE!',
    'Turbo bitti — iyi yolculuklar!': 'Turbo over — safe travels!', 'SÜPER YAKIT • %100 + İTİŞ': 'SUPER FUEL • 100% + BOOST', 'DEPO DOLDU': 'TANK FULL',
    'FİNİŞ!': 'FINISH!', 'FİNİŞ': 'FINISH', 'KAFES KIRILDI': 'CAGE BROKEN', 'TEMİZ İNİŞ': 'CLEAN LANDING', 'FREN': 'BRAKE', 'GAZ': 'GAS',
    'GÜNEŞLİ GÜNDÜZ': 'SUNNY DAY', 'ALACAKARANLIK KANYON': 'DUSK CANYON', 'TOZLU ÇÖL FIRTINASI': 'DUSTY DESERT STORM', 'KARLI & BUZLU GEÇİT': 'SNOWY & ICY PASS',
    'GÜNEŞLİ': 'SUNNY', 'ALACAKARANLIK': 'DUSK', 'TOZLU ÇÖL': 'DUSTY DESERT', 'YAĞMURLU GECE': 'RAINY NIGHT', 'KARLI & BUZLU': 'SNOWY & ICY',
    'PARA ARACI YAĞMALANDI!': 'CASH TRUCK LOOTED!', '%50 KONTROL NOKTASI! +%22 ZIRH': '50% CHECKPOINT! +22% ARMOR', 'SIÇRAMA!': 'JUMP!', 'SIFIR GEÇİŞ!': 'RAZOR PASS!',
    'FAZ 2 — TAM GÜÇ!': 'PHASE 2 — FULL POWER!', '+1 ATIŞ': '+1 SHOT', 'SİLAH': 'WEAPON', 'FAR': 'FLASH', 'AKTİF': 'ACTIVE',
    'TİTAN ZIRHLI TIR': 'TITAN ARMORED TRUCK', '6x6 SWAT MÜDAHALE ARACI': '6x6 SWAT RESPONSE VEHICLE', 'MEGA TİTAN ZIRHLI TIR': 'MEGA TITAN ARMORED TRUCK',
    'MEGA 6x6 SWAT MÜDAHALE': 'MEGA 6x6 SWAT RESPONSE', 'MEGA SALDIRI HELİKOPTERİ': 'MEGA ATTACK HELICOPTER',
    'MUHTEŞEM ÇEKİLİŞ!': 'AMAZING PULL!', 'Yeni kart!': 'New card!', 'Hemen Kuşan': 'Equip Now'
  });
  PATTERNS.unshift(
    [/^YENİ: (.+)$/, (m, x) => 'NEW: ' + translateStr(x)],
    [/^(Mega )?Boss: (.+)$/, (m, g, x) => (g ? 'Mega ' : '') + 'Boss: ' + translateStr(x)],
    [/^MEGA BOSS — (.+)$/, (m, x) => 'MEGA BOSS — ' + translateStr(x)],
    [/^BÖLÜM (\d+) — (.+)$/, (m, n, x) => `LEVEL ${n} — ${translateStr(x)}`],
    [/^DÜNYA (\d+) • (.+)$/, (m, n, x) => `WORLD ${n} • ${translateStr(x)}`],
    [/^(GÜNEŞLİ OTOBAN|ALACAKARANLIK|TOZLU ÇÖL|YAĞMURLU GECE|KARLI GEÇİT) (\d+)$/, (m, x, n) => ({ 'GÜNEŞLİ OTOBAN': 'SUNNY MOTORWAY', 'ALACAKARANLIK': 'DUSK', 'TOZLU ÇÖL': 'DUSTY DESERT', 'YAĞMURLU GECE': 'RAINY NIGHT', 'KARLI GEÇİT': 'SNOWY PASS' })[x] + ' ' + n],
    [/^(.+?): fotoğraftan (\d+) platform \+ (.+?)(\s*•)?$/, (m, a, n, t, d) => `${translateStr(a)}: ${n} platforms from your photo + ${translateStr(t)}${d || ''}`],
    [/^(.+?) \(Sv\.\s*(\d+)\)$/, (m, a, l) => `${translateStr(a)} (Lv.${l})`],
    [/^(.+?) Oyna — Etap (\d+): (.+)$/, (m, g, n, s) => `${translateStr(g)} — Play Stage ${n}: ${translateStr(s)}`],
    [/^Sv\.\s*(\d+)\s*Oyna\s*·\s*(.+)$/, (m, n, x) => `Play Lv. ${n} · ${translateStr(x)}`],
    [/^(\d+) yıldız$/, '$1 stars'],
    [/^x(\d+) KOMBO$/, 'x$1 COMBO'],
    [/^(\d+)\/(\d+) • Atış: (\d+)$/, '$1/$2 • Shots: $3'],
    [/^(\d+) km\/s( • .+)?$/, '$1 km/h$2'],
    [/^YAKIN GEÇİŞ \+(\d+)$/, 'NEAR MISS +$1'],
    [/^TAKLA x(\d+)$/, 'FLIP x$1'],
    [/^(ARKA|ÖN) TAKLA x(\d+)$/, (m, d, n) => `${d === 'ARKA' ? 'BACKFLIP' : 'FRONTFLIP'} x${n}`],
    [/^HAVA SÜRESİ ([\d.]+) sn$/, 'AIR TIME $1 s'],
    [/^Günün Etabı: 2x altın \(\+(\d+)\)$/, 'Daily Stage: 2x gold (+$1)'],
    [/^KAFES! \((\d+) kaldı\)$/, 'CAGE! ($1 left)'],
    [/^HAVADA MAKAS x(\d+)!$/, 'AIR WEAVE x$1!'],
    [/^(.+) ÖNÜNDE!$/, (m, x) => `${translateStr(x)} AHEAD!`],
    [/^Etap (\d+): (.+?)( • .+)?$/, (m, n, x, r) => `Stage ${n}: ${translateStr(x)}${r ? ' • ' + translateStr(r.slice(3)) : ''}`],
    [/^(Yeşil|Çöl|Karlı|Bataklık|Şantiye|Volkanik|Antik|Ay) (\d+)$/, (m, b, n) => `${EXACT[b]} ${n}`],
    [/^Sonsuz Mod • her (\d+) m yeni biyom$/, 'Endless Mode • new biome every $1 m'],
    [/^Günün Etabı •$/, 'Daily Stage •']
  );

  /* v2.8.1 bildirimler (toast) ve bonus kartları */
  Object.assign(EXACT, {
    'Günlük ücretsiz yükseltme hakkın kullanıldı.': 'Your free daily upgrade has been used.',
    'Reklam tamamlanmadı — Süper Başlangıç verilmedi.': 'Ad not completed — no Super Start.', 'Reklam tamamlanmadı — kapsül açılmadı.': 'Ad not completed — capsule not opened.',
    'Reklam tamamlanmadı — tur sona erdi.': 'Ad not completed — the run has ended.', 'Reklam tamamlanmadı — ödül verilmedi.': 'Ad not completed — no reward given.',
    'Kuponun yok — Günlük Kapsül veya tur sonu bonusundan kazan': 'No coupons — earn them from the Daily Capsule or the end-of-run bonus',
    'Yeterli Altın yok (50 Altın gerekli)!': 'Not enough gold (50 gold needed)!', 'Bugünkü ekstra çevirmeler bitti': "Today's extra spins are used up",
    'Arka plan temizlendi!': 'Background removed!', 'Ücretsiz +1 seviye yükseltme uygulandı!': 'Free +1 level upgrade applied!',
    'Bırakılan öğe bir görsel değil.': 'The dropped item is not an image.',
    'Kamera açılamadı, fotoğraf yükleyebilir veya Rastgele Üret kullanabilirsin.': 'Camera could not be opened; you can upload a photo or use Random Generate.',
    'Lütfen 2 farklı kahraman seç!': 'Please pick 2 different heroes!', 'Lütfen bir görsel dosyası bırak (PNG, JPG, WEBP...).': 'Please drop an image file (PNG, JPG, WEBP...).',
    'Bugünkü ücretsiz deneme kullanıldı — kendi aracınla sürebilirsin': "Today's free trial is used — you can drive your own vehicle",
    'Reklam şu an hazır değil, biraz sonra tekrar dene': 'The ad is not ready yet, try again in a moment',
    'Reklam şu an hazır değil, biraz sonra tekrar dene (internet bağlantını kontrol et)': 'The ad is not ready yet, try again in a moment (check your internet connection)',
    'Devam!': 'Continue!', 'Depo dolu': 'Tank full', 'Can dolu': 'Health full', 'mıknatıs': 'magnet', 'bonus ödül!': 'bonus reward!',
    'Reklamlar ve gizlilik formu yalnızca Android uygulamasında çalışır; tarayıcı sürümünde reklam yok.': 'Ads and the privacy form only work in the Android app; the browser version has no ads.',
    'Gizlilik tercihlerin güncellendi.': 'Your privacy choices were updated.', 'Gizlilik tercihlerin kaydedildi.': 'Your privacy choices were saved.',
    'Bölgende ek gizlilik onayı gerekmiyor. Reklamlar yalnızca isteğe bağlı ödüllü ve oyunlar arası kısa geçiş reklamlarıdır.': 'No extra privacy consent is needed in your region. Ads are only optional rewarded ads and short interstitials between games.',
    'Gizlilik formu şu an açılamadı (internet bağlantını kontrol et).': 'The privacy form could not be opened right now (check your internet connection).',
    'Bakiyene eklendi': 'Added to your balance', 'Ücretsiz Araç Yükseltme Kuponu': 'Free Vehicle Upgrade Coupon', 'Tüm oyunlarda tur altını iki katı': 'Run gold doubled in all games',
    'Garanti ödül': 'Milestone reward', 'Garanti ödül:': 'Milestone reward:', 'Garaj veya': 'Garage or', 'Apex Climb • Garaj veya': 'Apex Climb • Garage or',
    "Görünüm'den kuşan": 'equip it from Skins', 'Tema sekmesinden kuşan': 'equip it from the Themes tab'
  });
  PATTERNS.unshift(
    [/^([\d.,]+) altın daha gerekiyor(!| — oyna, kazan!)?$/, (m, n, t) => `${n} more gold needed${t === '!' ? '!' : t ? ' — play and earn!' : ''}`],
    [/^\+([\d.,]+) altın eklendi — satın alım tamamlanıyor$/, '+$1 gold added — completing purchase'],
    [/^Kupon kullanıldı: (.+?) Lv\. (\d+) \(bedava\)$/, (m, u, l) => `Coupon used: ${translateStr(u)} Lv. ${l} (free)`],
    [/^(.+?): (.+?) Lv\. (\d+)$/, (m, v, u, l) => `${translateStr(v)}: ${translateStr(u)} Lv. ${l}`],
    [/^(.+?) Lv\. (\d+)! \((.+)\)$/, (m, u, l, fx) => `${translateStr(u)} Lv. ${l}! (${translateStr(fx)})`],
    [/^(.+?) boyası açıldı!$/, (m, x) => `${translateStr(x)} paint unlocked!`],
    [/^(.+?) teması açıldı ve kuşanıldı!$/, (m, x) => `${translateStr(x)} theme unlocked and equipped!`],
    [/^(.+?) teması$/, (m, x) => `${translateStr(x)} theme`],
    [/^(.+?) açıldı ve kuşanıldı!$/, (m, x) => `${translateStr(x)} unlocked and equipped!`],
    [/^(.+?) açıldı ve seçildi!$/, (m, x) => `${translateStr(x)} unlocked and selected!`],
    [/^(.+?) kalıcı olarak açıldı!$/, (m, x) => `${translateStr(x)} permanently unlocked!`],
    [/^(.+?) garajına eklendi!$/, (m, x) => `${translateStr(x)} added to your garage!`],
    [/^(.+?) ile 1 turluk test sürüşü başlıyor!$/, (m, x) => `1-run test drive with ${translateStr(x)} starting!`],
    [/^Test sürüşü: (.+?) — 1 tur senin!$/, (m, x) => `Test drive: ${translateStr(x)} — one run is yours!`],
    [/^(.+?) aktif seçildi!$/, (m, x) => `${translateStr(x)} set as active!`],
    [/^(.+?) kuşanıldı!?$/, (m, x) => `${translateStr(x)} equipped!`],
    [/^(.+?) seçildi$/, (m, x) => `${translateStr(x)} selected`],
    [/^(.+?) ilerleme: (\d+)\/(\d+)$/, (m, x, a, b) => `${translateStr(x)} progress: ${a}/${b}`],
    [/^Boya: (.+)$/, (m, x) => `Paint: ${translateStr(x)}`],
    [/^Tema: (.+)$/, (m, x) => `Theme: ${translateStr(x)}`],
    [/^\+(\d+) ek altın \+$/, '+$1 bonus gold +'],
    [/^\+(\d+) Altın ve \+(\d+) XP kazanıldı!$/, '+$1 Gold and +$2 XP earned!'],
    [/^MİTİK (.+?) oluşturuldu!( \(Füzyon Çekirdeği: \+5 istatistik\))?$/, (m, x, c) => `MYTHIC ${translateStr(x)} created!${c ? ' (Fusion Core: +5 stats)' : ''}`],
    [/^(.+?) Güç (\d+)! (.+)$/, (m, x, l, b) => `${translateStr(x)} Power ${l}! ${translateStr(b)}`],
    [/^(Depo dolu|Can dolu) \+$/, (m, x) => `${EXACT[x]} +`],
    [/^(\d+) sn kalkan \+$/, '$1 s shield +'],
    [/^\+([\d.,]+) Altın Paketi$/, '+$1 Gold Pack'],
    [/^Garaj'da bir yükseltmeyi bedava yap • Kuponların: (\d+)$/, 'Upgrade something in the Garage for free • Your coupons: $1'],
    [/^(\d+) Dk 2x Altın Çarpanı$/, '$1 Min 2x Gold Multiplier'],
    [/^Süper Sandık: \+([\d.,]+) Altın$/, 'Super Chest: +$1 Gold'],
    [/^Garanti ödül \+ (.+)$/, (m, x) => `Milestone reward + ${translateStr(x)}`],
    [/^Garanti ödül \(tüm görünümler açık: büyük altın paketi\)$/, 'Milestone reward (all skins owned: big gold pack)'],
    [/^Özel Görünüm: (.+)$/, (m, x) => `Special Skin: ${translateStr(x)}`],
    [/^Özel Araç Boyası: (.+)$/, (m, x) => `Special Vehicle Paint: ${translateStr(x)}`],
    [/^Özel Tema: (.+)$/, (m, x) => `Special Theme: ${translateStr(x)}`],
    [/^(.+?) • Dükkân >$/, (m, x) => `${translateStr(x)} • Shop >`]
  );

  /* v2.8.1 kısmi ad eşleştirmesi: uzundan kısaya (kalıp çıktısında ve serbest metinde) */
  THEME_TR_EN.unshift(
    ['Bataklık & Orman', 'Swamp & Forest'], ['Şantiye / Kırık Yol', 'Construction / Broken Road'], ['Antik Mağara / Harabe', 'Ancient Cave / Ruins'],
    ['Ay & Gece Otoyolu', 'Moon & Night Highway'], ['Fizik Yıkım — Sapan', 'Physics Smash — Slingshot'], ['Formül Hill Climber', 'Formula Hill Climber'],
    ['Buzul Laboratuvarı', 'Glacier Lab'], ['(deneme kullanıldı)', '(trial used)'], ['6x4 Kargo Kamyonu', '6x4 Cargo Truck'], ['TİTAN Çekici Tır', 'TITAN Semi Truck'],
    ['Zırhlı SWAT SUV', 'Armored SWAT SUV'], ['Polis Interceptor', 'Police Interceptor'], ['6x6 Ağır Kamyon', '6x6 Heavy Truck'], ['Fotoğraf Parkuru', 'Photo Parkour'],
    ['Gökyüzü Hücumu', 'Sky Rush'], ['Kozmik Çekirdek', 'Cosmic Core'], ['Volkanik Geçit', 'Volcanic Pass'], ['Fabrika Boyası', 'Factory Paint'], ['Çöl Kamuflajı', 'Desert Camo'],
    ['Altın Kaplama', 'Gold Plating'], ['Arcade Efsanesi', 'Arcade Legend'], ['Çöl Kamyoneti', 'Desert Pickup'], ['Zehirli Orman', 'Toxic Forest'], ['Titan Karbon GT', 'Titan Carbon GT'],
    ['Plazma Çekirdek', 'Plasma Core'], ['Ejder Kanatları', 'Dragon Wings'], ['Varsayılan Neon', 'Default Neon'], ['Prizma Efsane', 'Prism Legend'], ['Aurora Efsane', 'Aurora Legend'],
    ['Pikselli Ejder', 'Pixel Dragon'], ['Kuantum Baykuş', 'Quantum Owl'], ['Turbo Ahtapot', 'Turbo Octopus'], ['Uzay İstasyonu', 'Space Station'], ['Ralli Arabası', 'Rally Car'],
    ['Arcade Avcısı', 'Arcade Hunter'], ['Kızıl Plazma', 'Crimson Plasma'], ['Zümrüt Retro', 'Emerald Retro'], ['Kızıl Volkan', 'Crimson Volcano'], ['Çöl Kanyonu', 'Desert Canyon'],
    ['GT Süper Araç', 'GT Supercar'], ['Yıldız Avcısı', 'Star Hunter'], ['Turbo Otoyol', 'Turbo Highway'], ['Lav Mağarası', 'Lava Cave'], ['Kristal Kule', 'Crystal Tower'],
    ['Altın Efsane', 'Golden Legend'], ['Foton Tabanca', 'Photon Blaster'], ['Plazma Kılıç', 'Plasma Sword'], ['Zırhlı Tank', 'Armored Tank'], ['Arazi Buggy', 'Dune Buggy'],
    ['Gölge Ninja', 'Shadow Ninja'], ['Neon Çaylak', 'Neon Rookie'], ['Altın Siber', 'Gold Cyber'], ['Yıldız Asası', 'Star Staff'], ['Uzay Aracı', 'Space Rover'], ['Kar Kızağı', 'Snow Sled'],
    ['Neon Şehir', 'Neon City'], ['Siber Usta', 'Cyber Master'], ['Robo Tilki', 'Robo Fox'], ['Lav Golemi', 'Lava Golem'], ['Titan Zırh', 'Titan Armor'], ['Jet Paketi', 'Jet Pack'],
    ['Meteor Top', 'Meteor Ball'], ['Şok Çekici', 'Shock Hammer'], ['Tropik Ada', 'Tropical Island'], ['Karlı Dağ', 'Snowy Mountain'], ['Moto Kros', 'Motocross'], ['Holo Kurt', 'Holo Wolf'],
    ['Kobalt GT', 'Cobalt GT'], ['Bumerang X', 'Boomerang X'], ['Neon Gece', 'Neon Night'], ['Neon Yay', 'Neon Bow']
  );
  /* ---------------- v2.8.2 İlk açılış rehberi + ipuçları (ui/walkthrough.js) ---------------- */
  Object.assign(EXACT, {
    'Nasıl Oynanır': 'How to Play', 'Atla': 'Skip', 'İleri': 'Next', 'Başla': 'Start', 'Anladım': 'Got it',
    'Fotoğraf Stüdyosu': 'Photo Studio', 'Fotoğrafını oyun kartına çevir': 'Turn your photo into a game card',
    'Kamerayla çek, galeriden yükle ya da rastgele üret. Kartın türünü seç, oyunlarda hemen kullan.': 'Take a photo, upload one from your gallery or generate one at random. Pick the card type and use it in the games right away.',
    '5 Farklı Arcade Oyunu': '5 Different Arcade Games', 'Tek uygulamada beş oyun': 'Five games in one app',
    'Ana menüden bir oyun seç ve başla. Oynadıkça altın, yıldız ve XP kazanırsın.': 'Pick a game from the main menu and start. You earn gold, stars and XP as you play.',
    'Kart Koleksiyonu': 'Card Collection', 'Kartlarını topla ve güçlendir': 'Collect and power up your cards',
    'Kartlarını altınla yükselt, iki kartı birleştirip yenisini üret. Görevler ve yıldızlar ek ödül verir.': 'Upgrade cards with gold and fuse two cards into a new one. Quests and stars give extra rewards.',
    'Kart Yükseltme': 'Card Upgrades',
    'Oyunu kendine göre ayarla': 'Set the game up your way',
    'Sağ üstteki dişli simgesinden istediğin zaman değiştirebilirsin. Bu rehber de orada.': 'Change these any time from the gear icon at the top right. This guide is there too.',
    'Ses ve Müzik': 'Sound & Music', 'Grafik ve FPS': 'Graphics & FPS', 'Dil: Türkçe / English': 'Language: Türkçe / English',
    "Buradan Stüdyo'ya gir ve ilk oyun kartını oluştur.": 'Open the Studio here and create your first game card.',
    'Fotoğrafın yok mu? Rastgele Üret ile hemen bir karakter dene.': 'No photo? Tap Randomize to try a character right away.',
    // Yardım ve Destek, puanlama kartı, Yenilikler (ui/support.js, core/share.js)
    'Yardım ve Destek': 'Help & Support', 'Yenilikler': "What's New", 'Uygulamayı Paylaş': 'Share App',
    'Uygulamayı Puanla': 'Rate Your App', 'Geri Bildirim Gönder': 'Send Feedback', 'Geri Bildirim': 'Feedback',
    "Fotoğrafını oyun kartına çevir, 5 farklı arcade oyununda yarış! SnapArcade'i sen de dene:": 'Turn your photo into a game card and race through 5 different arcade games! Try SnapArcade:',
    'Bağlantı kopyalandı': 'Link copied', 'Bağlantı kopyalanamadı': 'Could not copy the link',
    'E-posta uygulaması açılamadı. Adresimiz:': 'Could not open an email app. Our address:',
    'Geri bildirim adresi henüz ayarlanmadı.': 'The feedback address is not set up yet.',
    "SnapArcade'i beğendin mi?": 'Enjoying SnapArcade?', 'Puanla': 'Rate', 'Daha Sonra': 'Later', 'Bir Daha Gösterme': "Don't Show Again",
    'Sürüm': 'Version', 'İlk açılış rehberi ve kısa ipuçları': 'First-launch guide and quick tips',
    'Uygulamayı arkadaşlarınla paylaş': 'Share the app with your friends', "Uygulamayı Google Play'de puanla": 'Rate the app on Google Play',
    'Bize tek dokunuşla geri bildirim gönder': 'Send us feedback with one tap'
  });
}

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
  if (!enPackReady) ensureEnPack();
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

/** v2.8.1: ikon belirteçli ({i:...}) metin: belirteçler korunur, aradaki metin parçaları çevrilir (tuval metinleri,
 *  olay anında / oyun kurulumunda bir kez; karede çağrılmaz). */
const TOKEN_SPLIT = /(\{i:[a-z0-9-]+\})/;
export function translateTokens(s) {
  if (curLang === 'tr' || typeof s !== 'string') return s;
  if (s.indexOf('{i:') < 0) return translateStr(s);
  const parts = s.split(TOKEN_SPLIT);
  for (let i = 0; i < parts.length; i += 2) if (parts[i]) parts[i] = translateStr(parts[i]);
  return parts.join('');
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

function translateTextNode(node, force = false) {
  const parent = node.parentElement;
  if (!parent || (!force && shouldSkipEl(parent))) return;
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
    let map = ORIG_ATTR.get(el), last = ATTR_EN.get(el);
    if (!map) { map = {}; ORIG_ATTR.set(el, map); TRACKED_EL.add(el); }
    if (!last) { last = {}; ATTR_EN.set(el, last); }
    if (!(attr in map) || last[attr] !== v) map[attr] = v; // v2.8.1: uygulama özniteliği güncellediyse eski aslı tutma
    const en = translateStr(map[attr]);
    last[attr] = en;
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
    ATTR_EN.delete(el);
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
      } else if (m.type === 'attributes') {
        if (m.target.nodeType === 1) translateAttrs(m.target);
      } else if (m.type === 'childList') {
        for (let j = 0; j < m.addedNodes.length; j++) walkEn(m.addedNodes[j]);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'aria-label', 'placeholder'] });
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

/** v2.8.1: dil oyun sırasında değişirse HUD bir kez çevrilir / geri alınır; sonraki setHudText yeni dilde yeniden yazar. */
function refreshHud() {
  for (const id of ['hudStat1', 'hudStat2', 'hudTimer']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.__hudV = undefined;
    if (curLang === 'en') for (const n of el.childNodes) if (n.nodeType === 3) translateTextNode(n, true);
  }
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
  refreshHud();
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
