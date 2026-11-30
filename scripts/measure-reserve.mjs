// Adaların (laboratuvar, quiz) ilk ziyaretteki yüksekliğini derlenmiş kavram sayfalarında ölçer ve
// canlanmadan önce ayrılacak yeri src/data/island-reserve.json dosyasına yazar.
// Çalıştırma: pnpm build && pnpm reserve   (çıktı depoya eklenir; CI'da çalışmaz)
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import { RESERVE_WIDTHS } from '../src/lib/layout/reserve-ladder.ts';

const ROOT = new URL('../', import.meta.url);
const DIST = new URL('dist/', ROOT);
const OUT = new URL('src/data/island-reserve.json', ROOT);

/**
 * Site kendi yazı tipini taşımaz; metnin genişliği, dolayısıyla satır kırılımı ve adanın
 * yüksekliği cihazın yazı tipine bağlıdır. Dar ve geniş birer yazı tipiyle ölçülür.
 */
const FONTS = { narrow: 'Inter', wide: 'DejaVu Sans' };

/**
 * İki ölçümün ortalaması bu oranla küçültülür: fazla ayrılan yer adayla birlikte geri alınır ve
 * çapa hedefini yapışkan çubukların ardına çeker; eksik ayrılan ise hedefi yalnızca biraz aşağıda bırakır.
 */
const SHRINK = 0.98;
const REM = 16;

/** Hata iletisiyle çıkmak için: yığın izi yazılmaz. */
class MeasureError extends Error {}

/** Derlenmiş kavram sayfaları, kimlik sırasıyla: `data-concept-root` taşıyan her `index.html`. */
async function conceptPages() {
  const files = await readdir(DIST, { recursive: true }).catch(() => {
    throw new MeasureError('dist/ bulunamadı. Önce `pnpm build` çalıştır.');
  });
  /** @type {Map<string, string>} kimlik -> sayfanın yolu */
  const pages = new Map();
  for (const file of files.map((name) => name.replaceAll('\\', '/')).filter((name) => /(^|\/)index\.html$/.test(name))) {
    const html = await readFile(new URL(file, DIST), 'utf8');
    if (!html.includes('data-concept-root')) continue;
    const id = /data-concept-id="([^"]+)"/.exec(html)?.[1];
    if (!id) throw new MeasureError(`dist/${file}: kavram sayfasında data-concept-id yok.`);
    if (pages.has(id)) throw new MeasureError(`${id}: iki sayfa aynı kimliği taşıyor.`);
    pages.set(id, `/${file.replace(/index\.html$/, '')}`);
  }
  if (pages.size === 0) throw new MeasureError('dist/ içinde kavram sayfası yok. Önce `pnpm build` çalıştır.');
  return [...pages].sort(([a], [b]) => a.localeCompare(b));
}

/**
 * İki yazı tipi de kurulu mu? Kurulu olmayan aile sıradaki aileye düşer; arkasına eş aralıklı
 * aile konur ve genişlik yalnız eş aralıklı aileninkiyle karşılaştırılır. Eksik yazı tipiyle
 * ölçüm iki kez aynı yazı tipini ölçer ve yanlış bir dosya yazardı.
 */
async function assertFonts(browser) {
  const page = await browser.newPage();
  const widths = await page.evaluate((families) => {
    const probe = document.createElement('span');
    probe.textContent = 'Hidrostatik basınç 0123456789 ağırlığından';
    probe.style.cssText = 'position:absolute;white-space:nowrap;font-size:32px';
    document.body.append(probe);
    return families.map((family) => {
      probe.style.fontFamily = family;
      return probe.getBoundingClientRect().width;
    });
  }, ['monospace', ...Object.values(FONTS).map((family) => `'${family}', monospace`)]);
  await page.close();

  const [fallback, ...named] = widths;
  const missing = Object.values(FONTS).filter((_, index) => named[index] === fallback);
  if (missing.length > 0) {
    throw new MeasureError(`Yazı tipi kurulu değil: ${missing.join(', ')}. Ölçüm için ikisi de gerekir; dosya yazılmadı.`);
  }
}

/** Adaların ilk ziyaretteki (kapı kilitli) yüksekliği [px]. */
async function measure(browser, url, width, family) {
  // Boş depolama: kapı ilk ziyaretteki gibi kilitlidir. Servis çalışanı ölçümü etkilemez, yalnızca yavaşlatır.
  const context = await browser.newContext({
    viewport: { width, height: 800 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    // Yazı tipi ailesinin tek kaynağı global.css içindeki `--font` değişkenidir.
    await page.addStyleTag({ content: `:root { --font: '${family}'; }` });
    await page.locator('.lab canvas').waitFor({ state: 'attached' });
    await page.locator('.quiz').waitFor({ state: 'visible' });
    return await page.evaluate(async () => {
      const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const read = () =>
        ['.lab', '.quiz'].map((selector) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0);
      await document.fonts.ready;
      // Çizim kendi yüksekliğini ilk yerleşimden sonra belirler: iki kare arayla aynı okunana dek beklenir.
      let [lab, quiz] = [0, 0];
      for (let attempt = 0; attempt < 30; attempt++) {
        await frames();
        const [nextLab, nextQuiz] = read();
        if (nextLab > 0 && nextQuiz > 0 && nextLab === lab && nextQuiz === quiz) return { lab, quiz };
        [lab, quiz] = [nextLab, nextQuiz];
      }
      return null;
    });
  } finally {
    await context.close();
  }
}

const reserveOf = (narrow, wide) => Math.floor((((narrow + wide) / 2) * SHRINK) / REM);

/** Sayı dizileri tek satırda yazılır: dosyada her ada bir satır, her kademe bir sütundur. */
function serialize(data) {
  const json = JSON.stringify(data, null, 2);
  return `${json.replace(/\[[^[\]{}]+\]/g, (list) => list.replace(/\s+/g, ' ').replace('[ ', '[').replace(' ]', ']'))}\n`;
}

const row = (width, island, narrow, wide, reserve) =>
  [String(width).padEnd(10), island.padEnd(6), narrow.padStart(8), wide.padStart(10), reserve.padStart(10)].join('');

/** Her kavramın, merdivenin her genişliğinde ayrılacak yüksekliği [rem]. */
async function reserves(browser, origin, pages) {
  const concepts = {};
  for (const [id, path] of pages) {
    const reserve = { lab: [], quiz: [] };
    console.log(`\n${id}\n${row('genişlik', 'ada', 'dar px', 'geniş px', 'ayrılan')}`);
    for (const width of RESERVE_WIDTHS) {
      const narrow = await measure(browser, origin + path, width, FONTS.narrow);
      const wide = await measure(browser, origin + path, width, FONTS.wide);
      if (!narrow || !wide) throw new MeasureError(`${id}, ${width} px: adaların yüksekliği durulmadı; dosya yazılmadı.`);
      for (const island of ['lab', 'quiz']) {
        const rem = reserveOf(narrow[island], wide[island]);
        reserve[island].push(rem);
        console.log(row(width, island, narrow[island].toFixed(1), wide[island].toFixed(1), `${rem} rem`));
      }
    }
    concepts[id] = reserve;
  }
  return concepts;
}

async function main() {
  const pages = await conceptPages();
  // Port 0: boş bir portu işletim sistemi seçer; çalışan bir önizleme ya da test sunucusuyla çakışmaz.
  const server = await preview({ root: fileURLToPath(ROOT), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  try {
    const browser = await chromium.launch();
    try {
      await assertFonts(browser);
      const concepts = await reserves(browser, `http://127.0.0.1:${server.port}`, pages);
      await writeFile(OUT, serialize({ concepts, widths: RESERVE_WIDTHS }));
      console.log(`\n${fileURLToPath(OUT)} yazıldı (${pages.length} kavram).`);
    } finally {
      await browser.close();
    }
  } finally {
    await server.stop();
  }
}

try {
  await main();
} catch (error) {
  if (!(error instanceof MeasureError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
