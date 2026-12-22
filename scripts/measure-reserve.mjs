// Adaların (laboratuvar, quiz) ilk ziyaretteki yüksekliğini derlenmiş kavram sayfalarında ölçer ve
// canlanmadan önce ayrılacak yeri src/data/island-reserve.json dosyasına yazar.
// Çalıştırma: pnpm build && pnpm reserve   (çıktı depoya eklenir; CI'da çalışmaz)
// Yalnızca denetim: pnpm reserve --check   (hiçbir şey yazmaz; sözleşme dışı genişlik varsa tablo basıp hata verir)
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import { RESERVE_TOLERANCE, RESERVE_WIDTHS } from '../src/lib/layout/reserve-ladder.ts';

const ROOT = new URL('../', import.meta.url);
const DIST = new URL('dist/', ROOT);
const SRC = new URL('src/', ROOT);
const OUT = new URL('src/data/island-reserve.json', ROOT);
const CHECK = process.argv.includes('--check');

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

/** Aynı anda açık ölçüm sayfası sayısı. */
const WORKERS = 4;

/**
 * Sözleşmenin denetlendiği genişlikler [px]: telefondan küçük masaüstüne (320-800) 8 px aralıkla,
 * ötesi seyrek; ayrıca her kademe ile ondan bir piksel öncesi (alttaki kademenin son genişliği,
 * adanın en yüksek olduğu yer). Kademeler arası yükseklik basamağı bu sayede kaçmaz.
 */
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const SWEEP = [
  ...new Set([...range(320, 800, 8), ...range(880, 1440, 80), ...RESERVE_WIDTHS, ...RESERVE_WIDTHS.slice(1).map((w) => w - 1)]),
].sort((a, b) => a - b);

/** Hata iletisiyle çıkmak için: yığın izi yazılmaz. */
class MeasureError extends Error {}

/** Derlenmiş kavram sayfaları, kimlik sırasıyla: `data-concept-root` taşıyan her `index.html`. */
async function conceptPages() {
  const files = await readdir(DIST, { recursive: true }).catch(() => {
    throw new MeasureError('dist/ bulunamadı. Önce `pnpm build` çalıştır.');
  });
  /** @type {Map<string, string>} kimlik -> sayfanın yolu */
  const pages = new Map();
  let oldestBuild = Infinity;
  for (const file of files.map((name) => name.replaceAll('\\', '/')).filter((name) => /(^|\/)index\.html$/.test(name))) {
    const html = await readFile(new URL(file, DIST), 'utf8');
    if (!html.includes('data-concept-root')) continue;
    const id = /data-concept-id="([^"]+)"/.exec(html)?.[1];
    if (!id) throw new MeasureError(`dist/${file}: kavram sayfasında data-concept-id yok.`);
    if (pages.has(id)) throw new MeasureError(`${id}: iki sayfa aynı kimliği taşıyor.`);
    pages.set(id, `/${file.replace(/index\.html$/, '')}`);
    oldestBuild = Math.min(oldestBuild, (await stat(new URL(file, DIST))).mtimeMs);
  }
  if (pages.size === 0) throw new MeasureError('dist/ içinde kavram sayfası yok. Önce `pnpm build` çalıştır.');
  await assertFresh(oldestBuild);
  return [...pages].sort(([a], [b]) => a.localeCompare(b));
}

/**
 * dist/ kaynaktan eskiyse betik bir önceki derlemenin sayfalarını ölçer ve makul görünen ama yanlış
 * sayılar yazardı. Ölçümün çıktısı olan dosya hariç, src/ altındaki en yeni dosya derlemeden sonra
 * değiştiyse çalışmayı reddeder.
 */
async function assertFresh(oldestBuild) {
  let newest = { time: 0, name: '' };
  for (const name of await readdir(SRC, { recursive: true })) {
    const path = name.replaceAll('\\', '/');
    if (path === 'data/island-reserve.json') continue;
    const info = await stat(new URL(path, SRC));
    if (info.isFile() && info.mtimeMs > newest.time) newest = { time: info.mtimeMs, name: path };
  }
  if (newest.time > oldestBuild) {
    throw new MeasureError(`dist/ eski: src/${newest.name} derlemeden sonra değişti. Önce \`pnpm build\` çalıştır.`);
  }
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
    // Görünüm sözleşmesinin zorunlu kıldığı tek şey `data-sim-stage`tir; çizimin tuval olması gerekmez.
    // Simülasyonsuz sayfada laboratuvarın yerinde sınıflandırma durur (`data-case`, ClassifyLab.svelte).
    await page.locator('.lab :is([data-sim-stage], [data-case])').waitFor({ state: 'attached' });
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

/** `jobs` içindeki işleri en çok `WORKERS` tanesi aynı anda çalışacak biçimde yürütür; sonuçlar sırayı korur. */
async function inParallel(jobs) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, jobs.length) }, async () => {
      while (next < jobs.length) {
        const index = next++;
        results[index] = await jobs[index]();
      }
    }),
  );
  return results;
}

/**
 * Her kavramın her genişlikte, iki yazı tipiyle ölçülmüş ada yükseklikleri [px].
 * @returns {Promise<Map<string, {lab: number, quiz: number}>>} "kimlik|genişlik|yazı tipi" -> yükseklikler
 */
async function measureAll(browser, origin, pages) {
  const keys = [];
  const jobs = [];
  for (const [id, path] of pages) {
    for (const width of SWEEP) {
      for (const [name, family] of Object.entries(FONTS)) {
        keys.push(`${id}|${width}|${name}`);
        jobs.push(async () => {
          const heights = await measure(browser, origin + path, width, family);
          if (!heights) throw new MeasureError(`${id}, ${width} px, ${family}: adaların yüksekliği durulmadı; dosya yazılmadı.`);
          return heights;
        });
      }
    }
  }
  const results = await inParallel(jobs);
  return new Map(keys.map((key, index) => [key, results[index]]));
}

const reserveOf = (narrow, wide) => Math.floor((((narrow + wide) / 2) * SHRINK) / REM);

/** Her kavramın, merdivenin her genişliğinde ayrılacak yüksekliği [rem]. */
function reservesFrom(measured, pages) {
  const concepts = {};
  for (const [id] of pages) {
    concepts[id] = { lab: [], quiz: [] };
    for (const width of RESERVE_WIDTHS) {
      const narrow = measured.get(`${id}|${width}|narrow`);
      const wide = measured.get(`${id}|${width}|wide`);
      for (const island of ['lab', 'quiz']) concepts[id][island].push(reserveOf(narrow[island], wide[island]));
    }
  }
  return concepts;
}

/** Bir genişlikte geçerli kademe: genişliği aşmayan en büyük kademe. */
const rungAt = (width) => RESERVE_WIDTHS.findLastIndex((rung) => rung <= width);

/** Ayrılan yüksekliğin, adanın gerçek yüksekliğinden toleransın dışında kaldığı her ölçüm. */
function violations(concepts, measured, pages) {
  const found = [];
  for (const [id] of pages) {
    for (const width of SWEEP) {
      for (const font of Object.keys(FONTS)) {
        for (const island of ['lab', 'quiz']) {
          const reserved = concepts[id][island][rungAt(width)] * REM;
          const actual = measured.get(`${id}|${width}|${font}`)[island];
          const ratio = reserved / actual;
          if (ratio <= 1 - RESERVE_TOLERANCE || ratio >= 1 + RESERVE_TOLERANCE) {
            found.push({ id, island, width, font, reserved, actual, ratio, rung: RESERVE_WIDTHS[rungAt(width)] });
          }
        }
      }
    }
  }
  return found;
}

/** Sözleşme dışı ölçümlerin tablosu ve her kademe aralığı için eklenecek kademenin önerisi. */
function report(found) {
  const cell = (value, size) => String(value).padStart(size);
  console.log(['kavram'.padEnd(52), 'ada'.padEnd(5), 'genişlik', 'kademe', 'yazı tipi'.padEnd(12), 'ayrılan', 'gerçek', 'oran'].join(' '));
  for (const { id, island, width, font, reserved, actual, ratio, rung } of found) {
    console.log(
      [id.padEnd(52), island.padEnd(5), cell(width, 8), cell(rung, 6), FONTS[font].padEnd(12), cell(reserved, 7), cell(actual.toFixed(0), 6), ratio.toFixed(3)].join(' '),
    );
  }
  const firsts = new Map();
  for (const { id, island, width, rung } of found) {
    const key = `${id}|${island}|${rung}`;
    firsts.set(key, Math.min(firsts.get(key) ?? Infinity, width));
  }
  console.log('\nİlk sözleşme dışı genişlik (kademe aralığı başına); orada yeni bir kademe aç:');
  for (const [key, width] of firsts) {
    const [id, island, rung] = key.split('|');
    console.log(`  ${id} ${island}: ${rung} px kademesinde ${width} px`);
  }
  console.log(`\n${found.length} ölçüm ayrılan yerin ±%${RESERVE_TOLERANCE * 100} sözleşmesinin dışında.`);
}

/** Sayı dizileri tek satırda yazılır: dosyada her ada bir satır, her kademe bir sütundur. */
function serialize(data) {
  const json = JSON.stringify(data, null, 2);
  return `${json.replace(/\[[^[\]{}]+\]/g, (list) => list.replace(/\s+/g, ' ').replace('[ ', '[').replace(' ]', ']'))}\n`;
}

/** Depodaki ölçüm dosyası; merdivenle ya da kavram listesiyle uyuşmuyorsa denetlenecek bir şey yoktur. */
async function storedReserves(pages) {
  const stored = JSON.parse(await readFile(OUT, 'utf8'));
  if (JSON.stringify(stored.widths) !== JSON.stringify(RESERVE_WIDTHS)) {
    throw new MeasureError('src/data/island-reserve.json başka bir merdivenle yazılmış. `pnpm reserve` ile yeniden ölç.');
  }
  for (const [id] of pages) {
    if (!stored.concepts[id]) throw new MeasureError(`${id}: src/data/island-reserve.json içinde kayıt yok. \`pnpm reserve\` çalıştır.`);
  }
  return stored.concepts;
}

async function main() {
  const pages = await conceptPages();
  // Port 0: boş bir portu işletim sistemi seçer; çalışan bir önizleme ya da test sunucusuyla çakışmaz.
  const server = await preview({ root: fileURLToPath(ROOT), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  try {
    const browser = await chromium.launch();
    try {
      await assertFonts(browser);
      const measured = await measureAll(browser, `http://127.0.0.1:${server.port}`, pages);
      const concepts = CHECK ? await storedReserves(pages) : reservesFrom(measured, pages);
      if (!CHECK) {
        await writeFile(OUT, serialize({ concepts, widths: RESERVE_WIDTHS }));
        console.log(`${fileURLToPath(OUT)} yazıldı (${pages.length} kavram).`);
      }
      const found = violations(concepts, measured, pages);
      if (found.length > 0) {
        report(found);
        throw new MeasureError(CHECK ? '' : 'Dosya yazıldı, ama sözleşme dışı genişlikler var: merdivene kademe ekle.');
      }
      console.log(`Tüm ölçümler sözleşmenin içinde (${SWEEP.length} genişlik, iki yazı tipi).`);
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
  if (error.message) console.error(error.message);
  process.exitCode = 1;
}
