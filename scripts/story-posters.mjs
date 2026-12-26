// Canlı anlatımı olan sayfaların küçük resimleri: listelerde (ders, konu) kavramın yanında kendi sahnesinden bir kare durur.
// Çalıştırma: pnpm build && pnpm posters [<sayfa> ...]   (çıktı: src/assets/posters/<sayfa>.webp; depoya eklenir, sonra yeniden derlenir)
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import sharp from 'sharp';
import { conceptPages } from './dist-pages.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const OUT = new URL('../src/assets/posters/', import.meta.url);
const WIDTH = 480;
/** Aynı anda açılan sayfa sayısı */
const AT_ONCE = 4;

const wanted = process.argv.slice(2);
const slugOf = (path) => path.split('/').filter(Boolean).at(-1);
await mkdir(OUT, { recursive: true });
const pages = (await conceptPages()).filter(([, path]) => wanted.length === 0 || wanted.includes(slugOf(path)));
const server = await preview({ root: ROOT, logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
  const shoot = async ([, path]) => {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.port}${path}`);
    if ((await page.locator('#izle').count()) > 0) {
      // Karenin alındığı adımı sayfa söyler (`story` içinde `poster: true`); söylemezse üçüncüsüdür.
      const step = Number(await page.locator('#izle').getAttribute('data-poster'));
      await page.locator('.story-bars button').nth(step - 1).click();
      await page.waitForTimeout(2600);
      const shot = await page.locator('.story-scene > svg').screenshot();
      const file = fileURLToPath(new URL(`${slugOf(path)}.webp`, OUT));
      const { size } = await sharp(shot).resize({ width: WIDTH }).webp({ quality: 78 }).toFile(file);
      console.log(`${file} (${Math.round(size / 1024)} KB)`);
    }
    await page.close();
  };
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next = pages.shift(); next; next = pages.shift()) await shoot(next); }));
} finally {
  await browser.close();
  await server.stop();
}
