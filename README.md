# snaparcade-ai
Camera-to-Game 2D HTML5 Arcade Prototype

## Çalıştırma
Derleme adımı yok (zero-build ES Modules). Dosyaları bir HTTP sunucusundan açın
(`file://` ile ES modülleri yüklenmez), örneğin:

```
python3 -m http.server 8000
# http://localhost:8000/
```

GitHub Pages ve Capacitor klasörü doğrudan sunabilir.

Oyun %100 internetsiz çalışır: Tailwind derlenmiş `css/tailwind.css` olarak, fontlar `fonts/`
klasöründe yereldir (CDN / Google Fonts yok). Tek isteğe bağlı çevrim içi özellik, kullanıcı kendi
Gemini API anahtarını girerse stüdyodaki AI kart analizidir; internet yoksa yerel üretim kullanılır.

HTML/JS'de yeni bir Tailwind sınıfı kullanırsanız CSS'i yeniden üretin (repo kökünden):

```
npx tailwindcss@3.4 -c tools/tailwind/tailwind.config.cjs -i tools/tailwind/input.css -o css/tailwind.css --minify
```

## Klasör yapısı
```
index.html              HTML iskeleti (satır içi onclick yok: data-action delegasyonu)
css/styles.css          özel CSS
css/tailwind.css        derlenmiş Tailwind (tools/tailwind/ ile üretilir)
css/fonts.css, fonts/   yerel fontlar: Outfit, Space Grotesk, Press Start 2P (OFL)
js/main.js              giriş noktası, olay delegasyonu, açılış
js/config/worlds.js     5 Dünya, seviye şablonları, Mulberry32 PRNG
js/core/state.js        state, kayıt (localStorage), 3.0 taşıma, görevler
js/core/storage.js      IndexedDB görsel deposu, görsel önbelleği
js/core/audio.js        synthwave müzik, SFX, Ses Mikseri
js/core/engine.js       tuval, HiDPI, letterbox, ParticlePool, döngü, girdi
js/core/polyfills.js    eski Safari roundRect yedeği
js/studio/studio.js     stüdyo, Sobel platform analizi, kart üretimi, füzyon
js/ui/ui.js             sekmeler, bölüm haritası, ödül modalı, koleksiyon, görevler
js/games/registry.js    oyun kayıt defteri (GAMES)
js/games/*.js           platformer, survivor, sky, smash
```

## Yeni oyun eklemek
1. `js/games/<oyun>.js` içinde `create<Oyun>Game(W, H, opts)` yazın
   (`update(dt)`, `draw(g, w, h)` ve isteğe bağlı `onKeyDown`, `onBlur` döndürsün).
2. `js/games/registry.js` içindeki `GAMES` nesnesine bir kayıt ekleyin.
3. Seviyeli olacaksa `js/config/worlds.js` içindeki `LEVEL_MODES` ve `LEVEL_BLUEPRINTS`'e ekleyin,
   oyunlar sekmesine bir kart ve `data-action="launchGame"` butonu koyun.

## Olay delegasyonu
HTML öğeleri `data-action="fonksiyon"` (tıklama), `data-change`, `data-input` taşır;
argümanlar `data-args='[...]'` (JSON). Fonksiyon `js/main.js` içindeki `ACTIONS` listesinde olmalıdır.
