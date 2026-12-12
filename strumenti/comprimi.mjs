/* Comprime tutto ciò che sta in img/ e aggiorna i riferimenti in data/*.json.
   - jpg/png/webp pesanti -> webp (max 1920 px)
   - gif                  -> mp4 (molto più leggero) + fermo immagine .webp
   - mp4/mov              -> mp4 H.264 (max 1600 px) + fermo immagine .webp
   Uso:  npm run comprimi
   I file già elaborati sono annotati in data/media.json e vengono saltati. */
import { readdir, stat, rename, unlink, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import sharp from 'sharp';
import ffmpeg from 'ffmpeg-static';

const run = promisify(execFile);
const ESCLUSI = new Set(['img/favicon.png']);
const MAX_IMG = 1920, MAX_VIDEO = 1600;

const media = JSON.parse(await readFile('data/media.json', 'utf8').catch(() => '{}'));
const rinominati = {};
const nuovo = {};
let prima = 0, dopo = 0;

const peso = async f => (await stat(f)).size;
async function* file(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.posix.join(dir, e.name);
    if (e.isDirectory()) yield* file(p); else yield p;
  }
}
async function immagine(src) {
  const dest = src.replace(/\.\w+$/, '.webp'), tmp = dest + '.tmp';
  if (dest !== src && await stat(dest).catch(() => 0)) throw new Error(`esiste già ${dest}: rinomina ${src}`);
  const info = await sharp(await readFile(src)).rotate().resize({ width: MAX_IMG, height: MAX_IMG * 2, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78, effort: 6 }).toFile(tmp);
  // se è già webp e il guadagno è minimo, teniamo l'originale per non perdere qualità
  if (dest === src && info.size > await peso(src) * 0.85) {
    await unlink(tmp);
    const m = await sharp(src).metadata();
    return { dest, w: m.width, h: m.height };
  }
  await rename(tmp, dest);
  if (dest !== src) await unlink(src);
  return { dest, w: info.width, h: info.height };
}
async function video(src) {
  const gif = /\.gif$/i.test(src), dest = src.replace(/\.\w+$/, '.mp4'), tmp = dest + '.tmp.mp4';
  if (dest !== src && await stat(dest).catch(() => 0)) throw new Error(`esiste già ${dest}: rinomina ${src}`);
  await run(ffmpeg, ['-y', '-v', 'error', '-i', src, '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', `scale='trunc(min(${MAX_VIDEO},iw)/2)*2':-2:flags=lanczos,fps=${gif ? 25 : 30}`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-pix_fmt', 'yuv420p', '-maxrate', '3500k', '-bufsize', '7000k',
    '-c:a', 'aac', '-b:a', '96k', '-ac', '2', '-movflags', '+faststart', tmp], { maxBuffer: 1e8 });
  if (dest === src && await peso(tmp) > await peso(src) * 0.9) await unlink(tmp);
  else { await rename(tmp, dest); if (dest !== src) await unlink(src); }
  const { stdout } = await run(ffmpeg, ['-v', 'error', '-i', dest, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], { encoding: 'buffer', maxBuffer: 1e8 });
  const poster = dest.replace(/\.mp4$/, '.poster.webp');
  const m = await sharp(stdout).webp({ quality: 70 }).toFile(poster);
  return { dest, w: m.width, h: m.height, poster };
}

const elenco = [];
for await (const f of file('img')) elenco.push(f);
for (const f of elenco) {
  if (ESCLUSI.has(f) || f.endsWith('.poster.webp')) continue;
  const tipo = /\.(jpe?g|png|webp|avif)$/i.test(f) ? immagine : /\.(gif|mp4|mov|webm)$/i.test(f) ? video : null;
  if (!tipo) continue;
  const size = await peso(f);
  if (media[f]?.peso === size) { nuovo[f] = media[f]; continue; }
  try {
    const r = await tipo(f), fine = await peso(r.dest);
    prima += size; dopo += fine;
    nuovo[r.dest] = { w: r.w, h: r.h, ...(r.poster && { poster: r.poster }), peso: fine };
    if (r.dest !== f) rinominati[f] = r.dest;
    console.log(`${(size / 1024).toFixed(0).padStart(7)} KB -> ${(fine / 1024).toFixed(0).padStart(6)} KB  ${r.dest}`);
  } catch (e) { console.error('ERRORE', f, e.message); process.exitCode = 1; }
}
await writeFile('data/media.json', JSON.stringify(Object.fromEntries(Object.entries(nuovo).sort()), null, 1) + '\n');

// aggiorna i percorsi cambiati (es. .gif -> .mp4) nei contenuti
const aggiorna = v => Array.isArray(v) ? v.map(aggiorna)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aggiorna(x)]))
  : rinominati[v] ?? v;
for (const n of ['sito', 'progetti', 'curriculum']) {
  const p = `data/${n}.json`, prec = await readFile(p, 'utf8');
  const succ = JSON.stringify(aggiorna(JSON.parse(prec)), null, 2) + '\n';
  if (succ !== prec) await writeFile(p, succ);
}
console.log(`\nTotale: ${(prima / 1048576).toFixed(1)} MB -> ${(dopo / 1048576).toFixed(1)} MB`);
