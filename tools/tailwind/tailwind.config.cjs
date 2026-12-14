// Tailwind CDN yerine yerel derleme (internetsiz çalışma / Android paketi için).
// HTML veya JS'de yeni Tailwind sınıfı kullanınca css/tailwind.css'i yeniden üretin (repo kökünden):
//   npx tailwindcss@3.4 -c tools/tailwind/tailwind.config.cjs -i tools/tailwind/input.css -o css/tailwind.css --minify
// Ayarlar CDN'in varsayılanlarıyla aynıdır (özel tema yok).
module.exports = {
  content: ['./index.html', './js/**/*.js']
};
