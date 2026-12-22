// Uçtan uca test bütçesinin bekçisi (ADR-0004, ADR-0006). Playwright'ın listesini okur, listelenen
// testleri proje ve dosya başına sayar; toplam, derlenen kavram sayfalarından hesaplanan bütçeyi aşarsa,
// dondurulmamış bir kavram sayfası `SAYFA_BASINA`dan çok test taşırsa, derlenmiş bir kavram sayfasının
// fikstürü yoksa ya da bir test dosyası (uçtan uca, derleme ya da birim) test atlıyorsa hata verir.
// Çalıştırma: pnpm test:budget   (tarayıcı ya da sunucu istemez, ama derlenmiş dist/ ister: bütçe, dist/
// altındaki kavram sayfalarından ve kullandıkları simülasyonlardan hesaplanır; a11y-axe.spec.ts de taranacak
// sayfaları liste sırasında dist/ altından okur. dist/ kaynaktan eskiyse saymadan düşer. CI'da denetim işinde,
// derlemeden sonra koşar)
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

/*
 * Bütçe düz bir sayı değil, içerikten hesaplanan bir formüldür (ADR-0006):
 *
 *   bütçe = TABAN + SIM_BASINA × (simülasyon sayısı) + SAYFA_BASINA × (kavram sayfası sayısı)
 *
 * Sayfa ve simülasyon sayısı elle yazılmaz: derlenen kavram sayfalarından (`dist/`) okunur. Üç sabit
 * yalnızca burada yazılır; README, ADR ve betik ayrışmasın diye belgelerdeki sayılar örnektir.
 */

/**
 * Var olan bir simülasyonu kullanan yeni kavram sayfasının eklediği uçtan uca test sayısı. Ölçüldü:
 * `PAGES` ve `CONCEPTS` üzerinde dönen testler sayfa başına 8 testtir, hepsi masaüstünde (axe yürüyüşü, 1024x768 ve
 * 1280x800'de klavye odağı, %200 yazıda 320 ve 360 px taşması, ayrılan yükseklik süpürmesi, simülasyon
 * açıkken geniş metin aralığı, fikstür denetimi). Sayfaya özgü elle yazılan uçtan uca teste ayrı pay yoktur:
 * sayfanın kendi metin iddiaları `tests/build` içine yazılır.
 */
export const SAYFA_BASINA = 8;

/**
 * Yeni bir simülasyonun, ilk sayfasının `SAYFA_BASINA`sına ek olarak getirdiği uçtan uca test sayısı.
 * Ölçüldü: `SIMS` üzerinde dönen 2 test (görünüm sözleşmesi, geniş ekran düzeni) ve görünümün kendi spec
 * dosyasına 3 test. Süreklilik böyle 13 test ekledi (252'den 265'e: 8 + 2 + 3).
 */
export const SIM_BASINA = 5;

/**
 * Sayfadan bağımsız pay: şablon ve site testleri (164) ve bugünkü üç sayfayla üç simülasyonun formülü
 * aşan kısmı (62), artı 5 test boşluk. Hidrostatik ile Venturi'nin görünüm spec dosyaları (23 ve 35 test)
 * ve Hidrostatik ile Bernoulli'nin kendi spec dosyaları (8 ve 2 test) bütçeden önce yazıldı; yeni sayfalar
 * için ölçü onlar değil, `SAYFA_BASINA` ve `SIM_BASINA`dır. Sınıflandırma ADR-0006'da.
 */
export const TABAN = 231;

const ROOT = new URL('../', import.meta.url);
/** Atlama yasağının tarandığı test klasörleri: uçtan uca, derleme ve birim testleri. */
const TEST_DIRS = ['tests/e2e/', 'tests/build/', 'tests/unit/'];
const PLAYWRIGHT_CLI = fileURLToPath(new URL('node_modules/@playwright/test/cli.js', ROOT));

/**
 * Hiçbir test atlanmaz, kapatılmaz ya da tek başına koşturulmaz. Yakalanan biçimler:
 * `test.skip(`, `test.fixme(`, `it.skip(`, `describe.skip(`, `test.describe.skip(` ve `serial`,
 * `parallel`, `concurrent`, `sequential` ara adlı kardeşleri; `todo`, `skipIf`, `runIf`; koşarken
 * atlayan `test.info().skip(`, `testInfo.skip(`, `testInfo.fixme(`; ve her `.only(`. Yorumdaki yazım
 * da sayılır; kural metinde bile istisna tanımaz.
 */
const FORBIDDEN =
  /\b(?:test|it|describe)(?:\.describe)?(?:\.(?:serial|parallel|concurrent|sequential))?\.(?:skip|fixme|todo|skipIf|runIf)\s*\(|\b(?:info\(\)|testInfo)\.(?:skip|fixme)\s*\(|\.only\s*\(/;

/**
 * @typedef {{ projectName: string }} ListedTest
 * @typedef {{ file: string, title?: string, tests: ListedTest[] }} ListedSpec
 * @typedef {{ title?: string, specs?: ListedSpec[], suites?: ListedSuite[] }} ListedSuite
 * @typedef {{ suites?: ListedSuite[], errors?: Array<{ message?: string }> }} ListReport
 * @typedef {{ total: number, projects: Map<string, number>, files: Map<string, Map<string, number>> }} Counts
 * @typedef {{ pages: string[], sims: string[] }} Content
 * @typedef {{ pages: number, sims: number, base: number, perSim: number, perPage: number, limit: number }} Budget
 */

/**
 * `playwright test --list --reporter=json` çıktısındaki testleri sayar. Bir testin her projedeki
 * kopyası ayrı sayılır (`--list` de böyle sayar). Projeler ve dosyalar ada göre sıralıdır.
 * @param {ListReport} report
 * @returns {Counts}
 */
export function countListed(report) {
  /** @type {Map<string, number>} */
  const projects = new Map();
  /** @type {Map<string, Map<string, number>>} */
  const files = new Map();
  let total = 0;
  /** @param {ListedSuite} suite */
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        total += 1;
        projects.set(test.projectName, (projects.get(test.projectName) ?? 0) + 1);
        const perFile = files.get(spec.file) ?? new Map();
        perFile.set(test.projectName, (perFile.get(test.projectName) ?? 0) + 1);
        files.set(spec.file, perFile);
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  const byName = (/** @type {[string, unknown]} */ [a], /** @type {[string, unknown]} */ [b]) => a.localeCompare(b, 'en');
  return { total, projects: new Map([...projects].sort(byName)), files: new Map([...files].sort(byName)) };
}

/** Kavram sayfasının kök öğesi; şablon (`[concept].astro`) bunu `data-concept-root` ile işaretler. */
const CONCEPT_ROOT = /<[a-z][\w-]*\s[^>]*\bdata-concept-root\b[^>]*>/;
const SIM_ATTRIBUTE = /\sdata-sim="([^"]*)"/;

/**
 * Derlenen sayfalardan kavram sayfalarını ve kullandıkları farklı simülasyon kimliklerini çıkarır.
 * Kavram sayfası, kök öğesinde `data-concept-root` taşıyan sayfadır; simülasyonu aynı öğenin `data-sim`
 * özniteliğidir. Simülasyonu olmayan (boş ya da öznitelik yok) sayfa sayfa sayılır, simülasyon eklemez.
 * Sayfalar ve simülasyonlar sıralıdır.
 * @param {Array<{ path: string, html: string }>} built
 * @returns {Content}
 */
export function conceptsOf(built) {
  const pages = [];
  const sims = new Set();
  for (const { path, html } of built) {
    const root = CONCEPT_ROOT.exec(html)?.[0];
    if (root === undefined) continue;
    pages.push(path);
    const sim = SIM_ATTRIBUTE.exec(root)?.[1];
    if (sim) sims.add(sim);
  }
  return { pages: pages.sort(), sims: [...sims].sort() };
}

/** Kavram fikstürleri sayfa başına bir dosyadadır. Bütçenin kaynağı değildir; yalnızca denetimlerin karşılığıdır. */
const FIXTURE_DIR = 'tests/e2e/support/pages/';
/** Dondurulmuş fikstürlerin adlarını taşıyan dosya; sayfa listelerini dizinden kurar. */
const CONCEPTS_FILE = 'tests/e2e/support/concepts.ts';

/**
 * Fikstür dosyalarının metninden her sayfanın kısa adı (`key`) ile adresi (`url`), adres sırasıyla; `source`tan
 * (`concepts.ts`) dondurulmuş fikstürler (`FIXTURES` ve `TEMPLATE_FIXTURE`). Dosyalar TypeScript'tir ve
 * `@playwright/test`i içe aktarır; bekçi onları yüklemez, metinlerinden okur. Okunamayan her parça hata
 * fırlatır: ayrıştırma sessizce boş dönerse aşağıdaki denetimler hiçbir şey denetlemeden geçerdi.
 * @param {string} source
 * @param {Array<{ file: string, source: string }>} pages dosya adı (`<slug>.ts`) ve metni
 * @returns {{ concepts: Array<{ key: string, url: string }>, frozen: string[] }}
 */
export function fixturesOf(source, pages) {
  /** @param {string} file @param {string} what */
  const unreadable = (file, what) => new Error(`${file}: ${what} okunamadı; scripts/test-budget.mjs içindeki fixturesOf'u güncelle.`);
  /** @param {string} file @param {string} text @param {RegExp} pattern @param {string} what */
  const need = (file, text, pattern, what) => {
    const match = pattern.exec(text);
    if (!match?.[1]) throw unreadable(file, what);
    return match[1];
  };
  if (pages.length === 0) throw unreadable(FIXTURE_DIR, 'fikstür dosyaları');
  const fixtures = pages.map(({ file, source: text }) => {
    const where = `${FIXTURE_DIR}${file}`;
    const [match, ...rest] = text.matchAll(/^export const (\w+): (?:Concept|Classify)Fixture = \{\n([\s\S]*?)\n\};/gm);
    const [, name = '', body = ''] = match ?? [];
    if (!name || rest.length > 0) throw unreadable(where, 'tek fikstür');
    // Yalnızca fikstürün birinci düzeydeki alanları (iki boşluk girinti); iç içe nesnelerdeki adlar karışmaz.
    const field = (/** @type {string} */ key) => need(where, body, new RegExp(`^  ${key}: '([^']+)',$`, 'm'), `${name}.${key}`);
    const url = field('url');
    // Kopyalanıp adresi değiştirilmeyen fikstür, dosyasının adından anlaşılır.
    if (!url.endsWith(`/${file.replace(/\.ts$/, '')}/`)) throw new Error(`${where}: dosya adı sayfanın adresiyle (${url}) aynı değil.`);
    return { name, key: field('key'), url };
  });
  const frozen = [
    ...need(CONCEPTS_FILE, source, /export const FIXTURES\b[^=]*=[^[]*\[([^\]]*)\]/, 'FIXTURES listesi').split(','),
    need(CONCEPTS_FILE, source, /export const TEMPLATE_FIXTURE\b[^=]*=\s*(\w+);/, 'TEMPLATE_FIXTURE'),
  ].map((name) => {
    const fixture = fixtures.find((entry) => entry.name === name.trim());
    if (!fixture) throw unreadable(FIXTURE_DIR, `${name.trim()} fikstürü`);
    return fixture.key;
  });
  return {
    concepts: fixtures.map(({ key, url }) => ({ key, url })).sort((a, b) => (a.url < b.url ? -1 : 1)),
    frozen: [...new Set(frozen)].sort(),
  };
}

/** Depodaki fikstürler. */
export async function readFixtures() {
  const directory = new URL(FIXTURE_DIR, ROOT);
  const files = (await readdir(directory)).filter((file) => file.endsWith('.ts'));
  const pages = await Promise.all(files.map(async (file) => ({ file, source: await readFile(new URL(file, directory), 'utf8') })));
  return fixturesOf(await readFile(new URL(CONCEPTS_FILE, ROOT), 'utf8'), pages);
}

/**
 * Listelenen her testin proje adı ve başlık yolu (dosya kökünden teste, describe başlıklarıyla).
 * @param {ListReport} report
 * @returns {Array<{ projectName: string, titles: string[] }>}
 */
export function listedTitles(report) {
  /** @type {Array<{ projectName: string, titles: string[] }>} */
  const found = [];
  /** @param {ListedSuite & { title?: string }} suite @param {string[]} path */
  const walk = (suite, path) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) found.push({ projectName: test.projectName, titles: [...path, spec.title ?? ''] });
    }
    for (const child of suite.suites ?? []) walk(child, [...path, child.title ?? '']);
  };
  // En dıştaki suite dosyanın kendisidir; başlığı dosya adıdır, sayfa adı taşımaz.
  for (const suite of report.suites ?? []) walk({ ...suite, title: undefined }, []);
  return found;
}

/**
 * `PAGES` ve `CONCEPTS` üzerinde dönen testler başlığa fikstürün kısa adını yazar: `sureklilik: …` ya da describe
 * başlığında `kavram sayfası: sureklilik`. Bir test, başlık yolunun bir parçası bu adla başlıyor ya da
 * bitiyorsa o sayfanındır. Kısa ad dosya ya da test adı değiştirilmeden, fikstürün kendisinden gelir.
 * @param {string} key
 * @returns {RegExp}
 */
function keyPattern(key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|: )${escaped}(?::|$)`);
}

/**
 * Dondurulmamış her kavram sayfasının (`PAGES`te olup `FIXTURES` ve `TEMPLATE_FIXTURE`te olmayan) başlığında
 * kısa adı geçen test sayısı, her projedeki kopyasıyla. Bu sayı `PAGES` ve `CONCEPTS` döngülerinin sayfa başına çarpanıdır:
 * şablona sayfa başına dönen bir test eklenince bütün yeni sayfalarda birden büyür. Dondurulmuş sayfalar
 * şablon testlerini de taşır (ADR-0006), onlar ölçülmez.
 * @param {ListReport} report
 * @param {{ concepts: Array<{ key: string }>, frozen: string[] }} fixtures
 * @returns {Array<{ key: string, tests: number }>}
 */
export function perPageCounts(report, fixtures) {
  const titles = listedTitles(report);
  return fixtures.concepts
    .filter(({ key }) => !fixtures.frozen.includes(key))
    .map(({ key }) => {
      const pattern = keyPattern(key);
      return { key, tests: titles.filter((test) => test.titles.some((title) => pattern.test(title))).length };
    });
}

/**
 * Derlenmiş kavram sayfalarından fikstürü (`PAGES`te adresi) olmayanlar. Böyle bir sayfa bütçeyi
 * `SAYFA_BASINA` kadar büyütür ama sayfa başına testlerin hiçbiri ona koşmaz.
 * @param {Content} content
 * @param {{ concepts: Array<{ url: string }> }} fixtures
 * @returns {string[]}
 */
export function pagesWithoutFixture(content, fixtures) {
  const urls = new Set(fixtures.concepts.map(({ url }) => url));
  return content.pages.filter((page) => !urls.has(page));
}

/**
 * Bütçe formülü: `TABAN + SIM_BASINA × simülasyon + SAYFA_BASINA × sayfa`, terimleriyle.
 * @param {Content} content
 * @param {{ base?: number, perSim?: number, perPage?: number }} [constants]
 * @returns {Budget}
 */
export function budgetOf(content, { base = TABAN, perSim = SIM_BASINA, perPage = SAYFA_BASINA } = {}) {
  const pages = content.pages.length;
  const sims = content.sims.length;
  return { pages, sims, base, perSim, perPage, limit: base + perSim * sims + perPage * pages };
}

/**
 * Formülün üç terimi, sayılarıyla; örnek: `TABAN 231 + SIM_BASINA 5 × 3 simülasyon + SAYFA_BASINA 8 × 3 sayfa = 270`.
 * @param {Budget} budget
 * @returns {string}
 */
export function formatFormula(budget) {
  const { base, perSim, sims, perPage, pages, limit } = budget;
  return `TABAN ${base} + SIM_BASINA ${perSim} × ${sims} simülasyon + SAYFA_BASINA ${perPage} × ${pages} sayfa = ${limit}`;
}

/**
 * Kaynakta atlanan, kapatılan ya da tek başına koşturulan testin satırları (1'den sayılır).
 * @param {string} source
 * @returns {Array<{ line: number, text: string }>}
 */
export function findForbidden(source) {
  return source
    .split('\n')
    .map((text, index) => ({ line: index + 1, text: text.trim() }))
    .filter(({ text }) => FORBIDDEN.test(text));
}

/**
 * Proje başına ve dosya başına sayım tablosu.
 * @param {Counts} counts
 * @returns {string}
 */
export function formatCounts(counts) {
  const projects = [...counts.projects.keys()];
  const rows = [...counts.files].map(([file, perFile]) => [
    file,
    ...projects.map((project) => String(perFile.get(project) ?? 0)),
    String([...perFile.values()].reduce((sum, n) => sum + n, 0)),
  ]);
  const header = ['dosya', ...projects, 'toplam'];
  const footer = ['toplam', ...projects.map((project) => String(counts.projects.get(project))), String(counts.total)];
  const table = [header, ...rows, footer];
  const widths = header.map((_, column) => Math.max(...table.map((row) => (row[column] ?? '').length)));
  const line = (/** @type {string[]} */ row) =>
    row.map((cell, column) => (column === 0 ? cell.padEnd(widths[0] ?? 0) : cell.padStart(widths[column] ?? 0))).join('  ');
  return [line(header), ...rows.map(line), line(footer)].join('\n');
}

/**
 * Bütçe, sayfa başına sınır, fikstür ve yasak kalıp ihlalleri; boş liste geçer demektir. Toplam bütçeye,
 * bir sayfanın testleri `SAYFA_BASINA`ya eşitse geçer.
 * @param {Counts} counts
 * @param {Array<{ file: string, line: number, text: string }>} forbidden
 * @param {Budget} budget
 * @param {{ perPage?: Array<{ key: string, tests: number }>, unfixtured?: string[] }} [checks]
 * @returns {string[]}
 */
export function violations(counts, forbidden, budget, { perPage = [], unfixtured = [] } = {}) {
  const found = forbidden.map(
    ({ file, line, text }) => `${file}:${line}: test atlanmaz, kapatılmaz ya da tek başına koşturulmaz: ${text}`,
  );
  for (const page of unfixtured) {
    found.push(
      `${page}: derlenmiş kavram sayfasının fikstürü yok. ${FIXTURE_DIR}<slug>.ts dosyasını yaz; ` +
        `yazılmazsa bütçe SAYFA_BASINA (${budget.perPage}) kadar büyür ama sayfa başına testlerin hiçbiri ona koşmaz.`,
    );
  }
  for (const { key, tests } of perPage) {
    if (tests === 0) {
      found.push(
        `${key}: başlığında kısa adı geçen hiç test yok. Sayfa başına testler başlığa \`${key}: \` yazmıyorsa ` +
          `sayfa başına denetim hiçbir şey ölçmez; scripts/test-budget.mjs içindeki eşlemeyi (keyPattern) güncelle.`,
      );
    } else if (tests > budget.perPage) {
      found.push(
        `${key}: sayfa başına ${tests} test, SAYFA_BASINA ${budget.perPage} sınırını ${tests - budget.perPage} test ` +
          `aşıyor. PAGES ya da CONCEPTS üzerinde dönen yeni test her sayfada çoğalır: denetimi var olan bir sayfa başına teste ` +
          `ekle, şablon testiyse FIXTURES ya da TEMPLATE_FIXTURE üzerinde döndür; gerçekten gerekiyorsa SAYFA_BASINA'yı ` +
          `gerekçesiyle yükselt (ADR-0006).`,
      );
    }
  }
  if (counts.total > budget.limit) {
    found.push(
      `Listelenen uçtan uca test sayısı bütçeyi ${counts.total - budget.limit} test aşıyor: ${counts.total} > ` +
        `${budget.limit} (${formatFormula(budget)}). Yeni denetimi var olan bir teste ekle, derleme testine ` +
        `(tests/build) ya da birim testine taşı; gerçekten gerekiyorsa scripts/test-budget.mjs içindeki sabiti ` +
        `(TABAN, SIM_BASINA ya da SAYFA_BASINA) gerekçesiyle yükselt (ADR-0006).`,
    );
  }
  return found;
}

/**
 * Listeyi Playwright'tan alır. Bir spec dosyası yüklenemezse Playwright sıfırdan farklı kodla çıkar,
 * ama raporu yine yazar; hata raporun `errors` alanından okunur.
 * @returns {ListReport}
 */
function listTests() {
  const run = () =>
    execFileSync(process.execPath, [PLAYWRIGHT_CLI, 'test', '--list', '--reporter=json'], {
      cwd: fileURLToPath(ROOT),
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  let stdout;
  try {
    stdout = run();
  } catch (error) {
    stdout = /** @type {{ stdout?: string }} */ (error).stdout;
    if (!stdout) throw error;
  }
  const report = JSON.parse(stdout);
  if ((report.errors ?? []).length === 0 && !Array.isArray(report.suites)) {
    throw new Error('Playwright listesi beklenen biçimde değil: `suites` yok.');
  }
  return report;
}

/**
 * `dist/` altındaki bütün `index.html` dosyaları, iç içe klasörler dahil, adresleriyle (`/makine/…/`).
 * @param {URL} [dist]
 * @returns {Promise<Array<{ path: string, html: string }>>}
 */
export async function builtPages(dist = new URL('dist/', ROOT)) {
  const files = (await readdir(dist, { recursive: true }))
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name === 'index.html' || name.endsWith('/index.html'))
    .sort();
  return Promise.all(
    files.map(async (file) => ({
      path: `/${file.slice(0, -'index.html'.length)}`,
      html: await readFile(new URL(file, dist), 'utf8'),
    })),
  );
}

/**
 * Değişince derlemenin de yinelenmesi gereken kaynaklar. `tests/build/support/dist.ts` içindeki listeyle aynıdır;
 * bekçi TypeScript yüklemediği için orada yazılı kural burada yinelenir.
 */
const SOURCES = ['src', 'integrations', 'public', 'astro.config.ts'];

/**
 * `dist/index.html`den sonra değişen ilk kaynak dosyası ya da klasörü (köke göre); yoksa `null`. Eski
 * `dist/`ten sayılan sayfalar bütçeyi yanlış verir: silinen sayfa bütçede kalır, eklenen sayfa eksik kalır.
 * Silinen bir dosya klasörünün değişme zamanını ilerletir, o yüzden klasörler de sayılır.
 * @param {URL} [root]
 * @returns {Promise<string | null>}
 */
export async function staleSource(root = ROOT) {
  const built = (await stat(new URL('dist/index.html', root))).mtimeMs;
  for (const source of SOURCES) {
    const target = new URL(source, root);
    if (!existsSync(target)) continue;
    const info = await stat(target);
    const entries = info.isDirectory()
      ? (await readdir(target, { recursive: true })).map((name) => `${source}/${name.replaceAll('\\', '/')}`)
      : [source];
    for (const entry of entries) {
      if ((await stat(new URL(entry, root))).mtimeMs > built) return entry;
    }
  }
  return null;
}

/** @returns {Promise<Array<{ file: string, line: number, text: string }>>} */
async function scanSpecs() {
  const found = [];
  for (const dir of TEST_DIRS) {
    const base = new URL(dir, ROOT);
    const files = (await readdir(base, { recursive: true }))
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => /\.[cm]?[jt]sx?$/.test(name))
      .sort();
    for (const file of files) {
      const source = await readFile(new URL(file, base), 'utf8');
      found.push(...findForbidden(source).map((hit) => ({ file: `${dir}${file}`, ...hit })));
    }
  }
  return found;
}

async function main() {
  if (!existsSync(new URL('dist/index.html', ROOT))) {
    console.error('dist/ yok: önce `pnpm build` çalıştır. a11y-axe.spec.ts taranacak sayfaları liste sırasında dist/ altından okur.');
    process.exit(1);
  }
  const stale = await staleSource();
  if (stale !== null) {
    console.error(`dist/ eski: ${stale} son derlemeden sonra değişti. Önce \`pnpm build\`, sonra \`pnpm test:budget\` çalıştır.`);
    process.exit(1);
  }
  const report = listTests();
  const loadErrors = (report.errors ?? []).map((error) => error.message ?? String(error));
  if (loadErrors.length > 0) {
    console.error(`Playwright testleri listelerken hata verdi:\n${loadErrors.join('\n')}`);
    process.exit(1);
  }
  const counts = countListed(report);
  const content = conceptsOf(await builtPages());
  const budget = budgetOf(content);
  const fixtures = await readFixtures();
  const perPage = perPageCounts(report, fixtures);
  console.log(formatCounts(counts));
  console.log(`\nBütçe: ${formatFormula(budget)}`);
  console.log(`  sayfalar: ${content.pages.join(', ') || '(yok)'}`);
  console.log(`  simülasyonlar: ${content.sims.join(', ') || '(yok)'}`);
  console.log(`Listelenen: ${counts.total} / ${budget.limit} test (${budget.limit - counts.total} pay).`);
  console.log(
    `Sayfa başına (dondurulmamış sayfalar, sınır SAYFA_BASINA ${budget.perPage}): ` +
      (perPage.map(({ key, tests }) => `${key} ${tests}`).join(', ') || '(yok)'),
  );
  const found = violations(counts, await scanSpecs(), budget, {
    perPage,
    unfixtured: pagesWithoutFixture(content, fixtures),
  });
  if (found.length > 0) {
    console.error(`\n${found.join('\n')}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
