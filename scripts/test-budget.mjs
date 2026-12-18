// Uçtan uca test bütçesinin bekçisi (ADR-0004). Playwright'ın listesini okur, listelenen testleri
// proje ve dosya başına sayar, toplam bütçeyi aşarsa ya da bir test dosyası (uçtan uca,
// derleme ya da birim) test atlıyorsa hata verir.
// Çalıştırma: pnpm test:budget   (tarayıcı ya da sunucu istemez, ama derlenmiş dist/ ister: a11y-axe.spec.ts
// taranacak sayfaları liste sırasında dist/ altından okur. CI'da denetim işinde, derlemeden sonra koşar)
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Listelenen uçtan uca testlerin üst sınırı (iki projenin toplamı, `playwright test --list`).
 * Bütçe yalnızca burada yazılır. Aşan değişiklik ya test ekleyeceği yeri başka bir testle birleştirir
 * ya da sınırı burada, gerekçesi PR'da yazılarak yükseltir. Yeni bir kavram sayfası 8, yeni bir
 * simülasyonu taşıyan ilk sayfa kendiliğinden 10 test ekler (ADR-0004, "Sonuçlar": 9; ardından geniş ekran düzeni).
 */
export const BUDGET = 270;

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
 * @typedef {{ file: string, tests: ListedTest[] }} ListedSpec
 * @typedef {{ specs?: ListedSpec[], suites?: ListedSuite[] }} ListedSuite
 * @typedef {{ suites?: ListedSuite[], errors?: Array<{ message?: string }> }} ListReport
 * @typedef {{ total: number, projects: Map<string, number>, files: Map<string, Map<string, number>> }} Counts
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
 * Bütçe ve yasak kalıp ihlalleri; boş liste geçer demektir.
 * @param {Counts} counts
 * @param {Array<{ file: string, line: number, text: string }>} forbidden
 * @param {number} [budget]
 * @returns {string[]}
 */
export function violations(counts, forbidden, budget = BUDGET) {
  const found = forbidden.map(
    ({ file, line, text }) => `${file}:${line}: test atlanmaz, kapatılmaz ya da tek başına koşturulmaz: ${text}`,
  );
  if (counts.total > budget) {
    found.push(
      `Listelenen uçtan uca test sayısı bütçeyi aşıyor: ${counts.total} > ${budget}. Yeni denetimi var olan bir ` +
        `teste ekle, derleme testine (tests/build) ya da birim testine taşı; gerçekten gerekiyorsa sınırı ` +
        `scripts/test-budget.mjs içindeki BUDGET'ta, gerekçesiyle yükselt (ADR-0004).`,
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
  if (!existsSync(new URL('dist/', ROOT))) {
    console.error('dist/ yok: önce `pnpm build` çalıştır. a11y-axe.spec.ts taranacak sayfaları liste sırasında dist/ altından okur.');
    process.exit(1);
  }
  const report = listTests();
  const loadErrors = (report.errors ?? []).map((error) => error.message ?? String(error));
  if (loadErrors.length > 0) {
    console.error(`Playwright testleri listelerken hata verdi:\n${loadErrors.join('\n')}`);
    process.exit(1);
  }
  const counts = countListed(report);
  console.log(formatCounts(counts));
  console.log(`\nBütçe: ${counts.total} / ${BUDGET} listelenen test.`);
  const found = violations(counts, await scanSpecs());
  if (found.length > 0) {
    console.error(`\n${found.join('\n')}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
