// PWA ve Android simgelerini tek bir SVG kaynağından üretir.
// Çalıştırma: pnpm icons   (çıktılar public/icons/ altına yazılır ve depoya eklenir)
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const OUT = new URL('../public/icons/', import.meta.url);
const BG = '#0b1020';

/**
 * @param {number} scale Simgenin tuvale oranı. Maskelenebilir simgede içerik,
 *   Android'in kırptığı güvenli bölgenin (merkezdeki %80'lik daire) içinde kalmalı.
 * @param {number} radius Köşe yarıçapı (512'lik tuvalde). Maskelenebilir simge köşesizdir.
 */
function svg(scale, radius) {
  const inner = 512 * scale;
  const offset = (512 - inner) / 2;
  const k = inner / 64;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="${radius}" fill="${BG}"/>
  <g transform="translate(${offset} ${offset}) scale(${k})" fill="none" stroke-linecap="round" stroke-width="4.5">
    <path d="M6 18h14c8 0 10 8 12 8s4-8 12-8h14M6 46h14c8 0 10-8 12-8s4 8 12 8h14" stroke="#6aa8ff"/>
    <path d="M10 32h44" stroke="#ff9d4d" stroke-dasharray="6 7"/>
  </g>
</svg>`;
}

const targets = [
  { file: 'icon-192.png', size: 192, scale: 0.86, radius: 112 },
  { file: 'icon-512.png', size: 512, scale: 0.86, radius: 112 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.6, radius: 0 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.8, radius: 0 },
];

await mkdir(OUT, { recursive: true });
for (const { file, size, scale, radius } of targets) {
  const png = await sharp(Buffer.from(svg(scale, radius))).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  await writeFile(new URL(file, OUT), png);
  console.log(`${file}  ${size}x${size}  ${(png.length / 1024).toFixed(1)} KiB`);
}
