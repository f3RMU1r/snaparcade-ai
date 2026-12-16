#!/usr/bin/env node
/* SnapArcade AI — tools/build.mjs  (`npm run build`)
 * Oyun paketleyicisiz (zero-build) ES modülleriyle çalışır; bu betik "derleme" doğrulamasıdır:
 *   1) js/ altındaki her modül ES modülü olarak sözdizimi denetiminden geçer
 *   2) içe aktarma grafiği: göreli her yol var mı, içe aktarılan her ad hedefte dışa aktarılıyor mu
 *   3) index.html / privacy.html ve css içindeki yerel dosya başvuruları (css, js, fonts) var mı
 *   4) tailwindcss kuruluysa css/tailwind.css yeniden üretilir; değilse depodaki hazır dosya doğrulanır
 * Hata varsa çıkış kodu 1 (Android betiği derlemeyi durdurur). Ağ erişimi gerektirmez.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const notes = [];
const rel = (p) => relative(ROOT, p).replaceAll('\\', '/');

function walk(dir, ext, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

/* 1) Sözdizimi (ES modülü olarak) */
const jsFiles = walk(join(ROOT, 'js'), '.js');
const tmp = mkdtempSync(join(tmpdir(), 'snaparcade-build-'));
try {
  for (const f of jsFiles) {
    const t = join(tmp, rel(f).replaceAll('/', '__') + '.mjs');
    writeFileSync(t, readFileSync(f));
    try { execFileSync(process.execPath, ['--check', t], { stdio: 'pipe' }); }
    catch (e) { errors.push(`Sözdizimi: ${rel(f)}\n${String(e.stderr || e.message).split('\n').slice(0, 6).join('\n')}`); }
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }

/* 2) İçe aktarma grafiği */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const exportsOf = new Map();
function exportNames(file) {
  if (exportsOf.has(file)) return exportsOf.get(file);
  const src = stripComments(readFileSync(file, 'utf8'));
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(',')) { const p = part.trim(); if (p) names.add(p.split(/\s+as\s+/).pop().trim()); }
  }
  if (/export\s+default\b/.test(src)) names.add('default');
  exportsOf.set(file, names);
  return names;
}
let edges = 0;
for (const f of jsFiles) {
  const src = stripComments(readFileSync(f, 'utf8'));
  const re = /(?:import|export)\s+(?:([\w$*\s{},]+?)\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
  for (const m of src.matchAll(re)) {
    const spec = m[2] || m[3];
    const target = resolve(dirname(f), spec);
    edges++;
    if (!existsSync(target)) { errors.push(`İçe aktarma: ${rel(f)} -> '${spec}' bulunamadı`); continue; }
    const clause = m[1];
    if (!clause) continue;
    const named = clause.match(/\{([^}]*)\}/);
    if (!named) continue;
    const exp = exportNames(target);
    for (const part of named[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0].trim();
      if (name && !exp.has(name)) errors.push(`İçe aktarma: ${rel(f)} '${name}' adını ${rel(target)} dışa aktarmıyor`);
    }
  }
}

/* 3) HTML / CSS yerel başvuruları */
for (const html of ['index.html', 'privacy.html']) {
  const p = join(ROOT, html);
  if (!existsSync(p)) { if (html === 'index.html') errors.push('index.html yok'); continue; }
  const src = readFileSync(p, 'utf8');
  for (const m of src.matchAll(/(?:src|href)=["']([^"'#?]+)["']/g)) {
    const u = m[1];
    if (/^(https?:|data:|mailto:|tel:|javascript:|\/\/)/.test(u) || u.startsWith('#')) continue;
    if (/^(css|js|fonts|icons?|img|assets)\//.test(u) && !existsSync(join(ROOT, u))) errors.push(`${html}: '${u}' bulunamadı`);
  }
  if (/cdn\.tailwindcss|fonts\.googleapis/.test(src)) errors.push(`${html}: CDN başvurusu var (çevrimdışı çalışmaz)`);
}
for (const css of walk(join(ROOT, 'css'), '.css')) {
  const src = readFileSync(css, 'utf8');
  for (const m of src.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    const u = m[1];
    if (/^(data:|https?:|#)/.test(u)) continue;
    if (!existsSync(resolve(dirname(css), u))) errors.push(`${rel(css)}: url(${u}) bulunamadı`);
  }
}

/* 4) Tailwind */
const twOut = join(ROOT, 'css', 'tailwind.css');
let twBin = null;
for (const c of [join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss')]) if (existsSync(c)) twBin = c;
if (twBin) {
  try {
    execFileSync(twBin, ['-c', 'tools/tailwind/tailwind.config.cjs', '-i', 'tools/tailwind/input.css', '-o', 'css/tailwind.css', '--minify'],
      { cwd: ROOT, stdio: 'pipe', shell: process.platform === 'win32' });
    notes.push('css/tailwind.css yeniden üretildi');
  } catch (e) { errors.push('Tailwind derlemesi başarısız:\n' + String(e.stderr || e.message).slice(0, 400)); }
} else if (!existsSync(twOut) || statSync(twOut).size < 1000) {
  errors.push('css/tailwind.css yok veya boş (tailwindcss de kurulu değil)');
} else {
  notes.push(`tailwindcss kurulu değil: depodaki hazır css/tailwind.css kullanıldı (${Math.round(statSync(twOut).size / 1024)} KB)`);
}

console.log(`SnapArcade build: ${jsFiles.length} modül, ${edges} içe aktarma denetlendi`);
for (const n of notes) console.log('  • ' + n);
if (errors.length) {
  console.error(`\n✖ ${errors.length} hata:`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log('✔ Derleme doğrulaması başarılı (0 hata)');
