// Adaların (laboratuvar, quiz) ilk ziyaretteki yüksekliğini derlenmiş kavram sayfalarında ölçer ve
// canlanmadan önce ayrılacak yeri src/data/island-reserve/<kavram kimliği>.json dosyasına yazar.
// Çalıştırma: pnpm build && pnpm reserve   (yalnızca dosyası olmayan sayfaları ölçer; çıktı depoya eklenir; CI'da çalışmaz)
// Bir sayfayı yeniden ölçmek: pnpm reserve --page <sayfanın adresindeki son ad ya da kavram kimliği>
// Hepsini yeniden ölçmek: pnpm reserve --all   (merdiven değişince; sayfası kalmamış dosyaları da siler)
// Yalnızca denetim: pnpm reserve --check [--page <ad>]   (hiçbir şey yazmaz; sözleşme dışı genişlik varsa tablo basıp hata verir)
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'astro';
import { RESERVE_TOLERANCE, RESERVE_WIDTHS } from '../src/lib/layout/reserve-ladder.ts';
import { MeasureError, modeOf, pagesToMeasure, serialize } from './reserve-pages.mjs';

const ROOT = new URL('../', import.meta.url);
const DIST = new URL('dist/', ROOT);
const SRC = new URL('src/', ROOT);
/** Kavram başına bir ölçüm dosyası */
const OUT = new URL('src/data/island-reserve/', ROOT);
/** Dosyaların ölçüldüğü merdiven; yeni sayfa eklemek bunu değiştirmez. */
const LADDER = new URL('src/data/island-reserve.json', ROOT);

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
 * sayılar yazardı. Ölçümün çıktısı olan dosyalar hariç, src/ altındaki en yeni dosya derlemeden sonra
 * değiştiyse çalışmayı reddeder.
 */
async function assertFresh(oldestBuild) {
  let newest = { time: 0, name: '' };
  for (const name of await readdir(SRC, { recursive: true })) {
    const path = name.replaceAll('\\', '/');
    if (/^data\/island-reserve(\.json$|\/|$)/.test(path)) continue;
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


/**
 * Adaların ilk ziyaretteki (kapı kilitli) yükseklikleri [px], `widths` içindeki her genişlikte. Sayfa bir kez
 * yüklenir, sonra pencere yeniden boyutlandırılır: her genişlikte baştan yüklemek sayfa başına 168 yükleme ve
 * iki dakika tutuyordu. Yerleşim yalnızca o anki genişliğe bağlıdır (CSS ve boyut gözlemcileri), geldiği yola değil.
 */
async function measure(browser, url, widths, family) {
  // Boş depolama: kapı ilk ziyaretteki gibi kilitlidir. Servis çalışanı ölçümü etkilemez, yalnızca yavaşlatır.
  const context = await browser.newContext({
    viewport: { width: widths[0], height: 800 },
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
    const heights = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      heights.push(await page.evaluate(settledHeights, width));
    }
    return heights;
  } finally {
    await context.close();
  }
}

/** Tarayıcıda koşar: pencere `width` genişliğine gelip yükseklikler art arda üç okumada aynı kalınca döner. */
async function settledHeights(width) {
  const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const read = () => ['.lab', '.quiz'].map((selector) => document.querySelector(selector)?.getBoundingClientRect().height ?? 0);
  await document.fonts.ready;
  // Çizim kendi yüksekliğini yerleşimden sonra belirler: iki kare arayla aynı okunana dek beklenir.
  let [lab, quiz] = [0, 0];
  let same = 0;
  for (let attempt = 0; attempt < 40; attempt++) {
    await frames();
    const [nextLab, nextQuiz] = read();
    same = window.innerWidth === width && nextLab > 0 && nextQuiz > 0 && nextLab === lab && nextQuiz === quiz ? same + 1 : 0;
    if (same === 2) return { lab, quiz };
    [lab, quiz] = [nextLab, nextQuiz];
  }
  return null;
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
  const jobs = pages.flatMap(([id, path]) =>
    Object.entries(FONTS).map(([name, family]) => async () => {
      const heights = await measure(browser, origin + path, SWEEP, family);
      const unsettled = heights.findIndex((height) => !height);
      if (unsettled >= 0) throw new MeasureError(`${id}, ${SWEEP[unsettled]} px, ${family}: adaların yüksekliği durulmadı; dosya yazılmadı.`);
      return heights.map((height, index) => [`${id}|${SWEEP[index]}|${name}`, height]);
    }),
  );
  return new Map((await inParallel(jobs)).flat());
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

const fileOf = (id) => new URL(`${id}.json`, OUT);

/** Ölçüm dosyası olan kavramların kimlikleri. */
async function storedIds() {
  const names = await readdir(OUT).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length));
}

/** Depodaki dosyalar başka bir merdivenle ölçüldüyse ne denetlenebilir ne de yanlarına yeni sayfa eklenebilir. */
async function assertLadder() {
  const { widths } = JSON.parse(await readFile(LADDER, 'utf8'));
  if (JSON.stringify(widths) !== JSON.stringify(RESERVE_WIDTHS)) {
    throw new MeasureError('src/data/island-reserve/ başka bir merdivenle yazılmış. `pnpm reserve --all` ile yeniden ölç.');
  }
}

/** Depodaki ölçümler; dosyası olmayan sayfanın denetlenecek bir şeyi yoktur. */
async function storedReserves(pages, stored) {
  const concepts = {};
  for (const [id] of pages) {
    if (!stored.includes(id)) throw new MeasureError(`${id}: src/data/island-reserve/ içinde dosyası yok. \`pnpm reserve\` çalıştır.`);
    concepts[id] = JSON.parse(await readFile(fileOf(id), 'utf8'));
  }
  return concepts;
}

/** Ölçülen her kavramın dosyasını yazar; `all` merdiveni de yazar ve sayfası kalmamış dosyaları siler. */
async function writeReserves(mode, concepts, stored) {
  await mkdir(OUT, { recursive: true });
  for (const [id, reserve] of Object.entries(concepts)) {
    await writeFile(fileOf(id), serialize(reserve));
    console.log(`${fileURLToPath(fileOf(id))} yazıldı.`);
  }
  if (mode !== 'all') return;
  await writeFile(LADDER, serialize({ widths: RESERVE_WIDTHS }));
  for (const id of stored) if (!concepts[id]) await rm(fileOf(id));
}

async function main() {
  const request = modeOf(process.argv.slice(2));
  const check = request.mode === 'check';
  if (request.mode !== 'all') await assertLadder();
  const stored = await storedIds();
  const pages = pagesToMeasure(request, await conceptPages(), stored);
  if (pages.length === 0) {
    console.log('Ölçülmemiş sayfa yok. Yeniden ölçmek için: `pnpm reserve --page <ad>` ya da `pnpm reserve --all`.');
    return;
  }
  // Port 0: boş bir portu işletim sistemi seçer; çalışan bir önizleme ya da test sunucusuyla çakışmaz.
  const server = await preview({ root: fileURLToPath(ROOT), logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  try {
    const browser = await chromium.launch();
    try {
      await assertFonts(browser);
      const measured = await measureAll(browser, `http://127.0.0.1:${server.port}`, pages);
      const concepts = check ? await storedReserves(pages, stored) : reservesFrom(measured, pages);
      if (!check) await writeReserves(request.mode, concepts, stored);
      const found = violations(concepts, measured, pages);
      if (found.length > 0) {
        report(found);
        throw new MeasureError(check ? '' : 'Dosya yazıldı, ama sözleşme dışı genişlikler var: merdivene kademe ekle.');
      }
      console.log(`Tüm ölçümler sözleşmenin içinde (${pages.length} sayfa, ${SWEEP.length} genişlik, iki yazı tipi).`);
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
