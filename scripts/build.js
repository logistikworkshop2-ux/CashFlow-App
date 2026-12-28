#!/usr/bin/env node
/**
 * Build 1 file HTML: gabungkan src/index.html + src/styles.css + src/app.js
 * menjadi dist/index.html.
 *
 * Pemakaian:
 *   node scripts/build.js
 *   API_URL="https://script.google.com/macros/s/XXXX/exec" node scripts/build.js
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'src');
const distDir = path.join(root, 'dist');

const apiUrl = String(process.env.API_URL || '').trim();
const driveUrl = String(process.env.DRIVE_URL || '').trim();
// SUPABASE_ANON_KEY sengaja tidak ditanam ke file publik. Edge Function `api`
// memakai verify_jwt = false, jadi header Authorization tidak diperlukan.
// File hasil build aman diunggah ke repo publik (tanpa kunci apa pun).

const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
const js = fs.readFileSync(path.join(srcDir, 'app.js'), 'utf8');

if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) {
  console.error('Placeholder /*__CSS__*/ atau /*__JS__*/ tidak ditemukan di src/index.html');
  process.exit(1);
}
if (js.includes('</script')) {
  console.error('src/app.js tidak boleh berisi tag </script> mentah.');
  process.exit(1);
}

let out = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

// Inline library export dari folder vendor agar laporan PDF/Excel tetap jalan tanpa CDN.
const vendorLibs = [
  { url: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', file: 'xlsx.full.min.js' },
  { url: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', file: 'jspdf.umd.min.js' },
  { url: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js', file: 'jspdf.plugin.autotable.min.js' },
  { url: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js', file: 'pdf.min.js' }
];
let inlined = 0;
for (const lib of vendorLibs) {
  const vpath = path.join(root, 'vendor', lib.file);
  if (!fs.existsSync(vpath)) continue;
  const re = new RegExp('<script src="' + lib.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*></script>');
  if (!re.test(out)) continue;
  const code = fs.readFileSync(vpath, 'utf8').replace(/<\/script/gi, '<\\/script');
  out = out.replace(re, () => '<script>/* ' + lib.file + ' (inline) */\n' + code + '\n</script>');
  inlined++;
}
if (inlined < vendorLibs.length) {
  console.warn('Peringatan: hanya ' + inlined + '/' + vendorLibs.length + ' library vendor di-inline; sisanya dari CDN.');
}

// Worker pdf.js di-inline sebagai teks (blob worker dibuat saat runtime).
const workerPath = path.join(root, 'vendor', 'pdf.worker.min.js');
if (fs.existsSync(workerPath) && out.includes('/*__PDF_WORKER__*/')) {
  const workerCode = fs.readFileSync(workerPath, 'utf8');
  if (/<\/script/i.test(workerCode)) {
    console.error('pdf.worker.min.js berisi tag </script>; tidak dapat di-inline sebagai teks.');
    process.exit(1);
  }
  out = out.replace('/*__PDF_WORKER__*/', () => workerCode);
} else {
  console.warn('Peringatan: worker pdf.js tidak di-inline; pratinjau PDF akan memakai pesan + unduh.');
}

if (!html.includes('API_URL: ""') || !html.includes('DRIVE_URL: ""') || !html.includes('SUPABASE_ANON_KEY: ""')) {
  console.error('Tempat konfigurasi API_URL/DRIVE_URL/SUPABASE_ANON_KEY tidak ditemukan di src/index.html');
  process.exit(1);
}
out = out.replace('API_URL: ""', 'API_URL: ' + JSON.stringify(apiUrl))
         .replace('DRIVE_URL: ""', 'DRIVE_URL: ' + JSON.stringify(driveUrl));

fs.mkdirSync(distDir, { recursive: true });
const outPath = path.join(distDir, 'index.html');
fs.writeFileSync(outPath, out);

// Salinan untuk GitHub Pages (Settings > Pages > folder /docs).
const docsDir = path.join(root, 'docs');
fs.mkdirSync(docsDir, { recursive: true });
fs.writeFileSync(path.join(docsDir, 'index.html'), out);
fs.writeFileSync(path.join(docsDir, '.nojekyll'), '');

const mode = apiUrl ? 'PRODUKSI (API_URL=' + apiUrl + ')' : 'DEMO (tanpa API_URL)';
console.log('Build selesai: dist/index.html + docs/index.html (' + (Buffer.byteLength(out) / 1024).toFixed(1) + ' KB) — mode ' + mode + ' — library inline: ' + inlined + '/' + vendorLibs.length + ' — DRIVE_URL=' + (driveUrl || '(kosong)'));
