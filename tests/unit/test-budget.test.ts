import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { conceptUrl } from '@/lib/content/paths';
import {
  budgetOf,
  builtPages,
  conceptsOf,
  countListed,
  findForbidden,
  fixturesOf,
  formatCounts,
  formatFormula,
  pagesWithoutFixture,
  perPageCounts,
  readFixtures,
  SAYFA_BASINA,
  SIM_BASINA,
  staleSource,
  TABAN,
  violations,
} from '../../scripts/test-budget.mjs';

/** `playwright test --list --reporter=json` çıktısının biçimi: iç içe suite, her spec'te proje başına bir test. */
const REPORT = {
  suites: [
    {
      specs: [],
      suites: [
        {
          specs: [
            { file: 'b.spec.ts', tests: [{ projectName: 'masaustu' }, { projectName: 'mobil' }] },
            { file: 'b.spec.ts', tests: [{ projectName: 'masaustu' }] },
          ],
          suites: [{ specs: [{ file: 'b.spec.ts', tests: [{ projectName: 'mobil' }] }] }],
        },
      ],
    },
    { specs: [{ file: 'a.spec.ts', tests: [{ projectName: 'masaustu' }] }] },
  ],
};

/** Derlenmiş sayfaların en küçük biçimi: kavram sayfasının kökü şablondaki gibi `data-concept-root` taşır. */
const concept = (sim: string | null, extra = ''): string =>
  `<!doctype html><main><article data-concept-root data-concept-id="x"${sim === null ? '' : ` data-sim="${sim}"`}${extra}>…</article></main>`;

/** Sayfaları ve simülasyonları verilen içerik; adresler önemsizdir. */
const content = (pages: number, sims: number) => ({
  pages: Array.from({ length: pages }, (_, i) => `/k${i}/`),
  sims: Array.from({ length: sims }, (_, i) => `s${i}`),
});

describe('test bütçesi', () => {
  it('testleri her projedeki kopyasıyla, iç içe gruplar dahil sayar', () => {
    const counts = countListed(REPORT);
    expect(counts.total).toBe(5);
    expect([...counts.projects]).toEqual([
      ['masaustu', 3],
      ['mobil', 2],
    ]);
    expect([...counts.files.keys()]).toEqual(['a.spec.ts', 'b.spec.ts']);
    expect(Object.fromEntries(counts.files.get('b.spec.ts') ?? [])).toEqual({ masaustu: 2, mobil: 2 });
  });

  it('tablo dosya ve proje başına sayar, olmayan projeyi 0 yazar', () => {
    const lines = formatCounts(countListed(REPORT)).split('\n');
    expect(lines[0]).toMatch(/^dosya\s+masaustu\s+mobil\s+toplam$/);
    expect(lines[1]).toMatch(/^a\.spec\.ts\s+1\s+0\s+1$/);
    expect(lines[2]).toMatch(/^b\.spec\.ts\s+2\s+2\s+4$/);
    expect(lines.at(-1)).toMatch(/^toplam\s+3\s+2\s+5$/);
  });

  it('atlanan, kapatılan ve tek başına koşturulan testi satırıyla bulur', () => {
    // Bekçi bu dosyayı da tarar; örnek satırlardaki açılan ayraç `\u0028` ile yazılır ki dosyanın
    // kendi metni kalıba uymasın. Dizenin değeri gerçek ayracı taşır.
    const source = [
      "test('geçer', async () => {});",
      "test.skip\u0028isMobile, 'telefonda yok');",
      "  test.fixme\u0028'sonra', async () => {});",
      "test.describe.skip\u0028'grup', () => {});",
      "test.only\u0028'yalnız bu', async () => {});",
      "test.describe.only\u0028'yalnız bu grup', () => {});",
      'const latest = items.skip;',
      "test('adında skip geçer', async () => {});",
      "it.skip\u0028'birim', () => {});",
      "describe.skip\u0028'birim grubu', () => {});",
      "it.todo\u0028'sonra yazılır');",
      "it.skipIf\u0028process.env.CI)('yerelde', () => {});",
      "describe.concurrent.skip\u0028'grup', () => {});",
      "  test.info().skip\u0028isMobile, 'telefonda yok');",
      "  testInfo.fixme\u0028true, 'sonra');",
      "  testInfo.skip\u0028);",
      "it('geçer', () => { expect(info.skipped).toBe(0); });",
    ].join('\n');
    expect(findForbidden(source).map(({ line }) => line)).toEqual([2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16]);
  });

  it('kavram sayfalarını kök öğeden, farklı simülasyonları data-sim özniteliğinden sayar', () => {
    const found = conceptsOf([
      { path: '/b/', html: concept('venturi') },
      { path: '/a/', html: concept('hydrostatic', ' data-sim-defaults="{}"') },
      { path: '/c/', html: concept('venturi') },
      { path: '/d/', html: concept(null) },
      { path: '/e/', html: concept('') },
      { path: '/', html: '<main><section data-sim="venturi">konu sayfası</section></main>' },
      { path: '/f/', html: '<script>document.querySelector("[data-concept-root]")</script>' },
    ]);
    // Simülasyonsuz sayfa sayfa sayılır, simülasyon eklemez; kökü olmayan sayfa hiç sayılmaz.
    expect(found).toEqual({ pages: ['/a/', '/b/', '/c/', '/d/', '/e/'], sims: ['hydrostatic', 'venturi'] });
    expect(conceptsOf([])).toEqual({ pages: [], sims: [] });
  });

  it('formül TABAN + SIM_BASINA × simülasyon + SAYFA_BASINA × sayfa; sabitler bugünkü içerikte 270 verir', () => {
    expect(budgetOf(content(3, 3)).limit).toBe(TABAN + 3 * SIM_BASINA + 3 * SAYFA_BASINA);
    expect(budgetOf(content(3, 3)).limit).toBe(270);
    const one = { base: 100, perSim: 5, perPage: 8 };
    expect(budgetOf(content(4, 3), one)).toEqual({ pages: 4, sims: 3, base: 100, perSim: 5, perPage: 8, limit: 147 });
  });

  it('sabitler ölçülen sayılardır: var olan simülasyonda sayfa 8, yeni simülasyonun ilk sayfası 13 test ekler', () => {
    // Birbirini dengeleyen değişiklik (ör. SAYFA_BASINA 7 ve TABAN 234) toplamı 270'te tutar; sabitler
    // bu yüzden tek tek sabitlenir. Değiştirmek ADR-0006'daki ölçümü yinelemeyi ister.
    expect(SAYFA_BASINA).toBe(8);
    expect(SIM_BASINA).toBe(5);
    expect(TABAN).toBe(231);
    expect(budgetOf(content(4, 3)).limit - budgetOf(content(3, 3)).limit).toBe(8);
    expect(budgetOf(content(4, 4)).limit - budgetOf(content(3, 3)).limit).toBe(13);
  });

  it('sıfır sayfada bütçe TABAN kadardır', () => {
    const empty = budgetOf(content(0, 0));
    expect(empty.limit).toBe(TABAN);
    expect(formatFormula(empty)).toBe(`TABAN ${TABAN} + SIM_BASINA ${SIM_BASINA} × 0 simülasyon + SAYFA_BASINA ${SAYFA_BASINA} × 0 sayfa = ${TABAN}`);
  });

  it('formül satırı üç terimi, sayfa ve simülasyon sayısını yazar', () => {
    expect(formatFormula(budgetOf(content(4, 3), { base: 100, perSim: 5, perPage: 8 }))).toBe(
      'TABAN 100 + SIM_BASINA 5 × 3 simülasyon + SAYFA_BASINA 8 × 4 sayfa = 147',
    );
  });

  it('tam sınırda geçer, bir fazlasında kalır; ileti formülü ve aşımı yazar', () => {
    const counts = countListed(REPORT); // 5 test
    const at = budgetOf(content(1, 1), { base: 2, perSim: 1, perPage: 2 }); // 5
    const below = budgetOf(content(1, 1), { base: 1, perSim: 1, perPage: 2 }); // 4
    expect(violations(counts, [], at)).toEqual([]);
    const [message, ...rest] = violations(counts, [], below);
    expect(rest).toEqual([]);
    expect(message).toContain('bütçeyi 1 test aşıyor: 5 > 4');
    expect(message).toContain('TABAN 1 + SIM_BASINA 1 × 1 simülasyon + SAYFA_BASINA 2 × 1 sayfa = 4');
    expect(violations(countListed({ suites: [] }), [], budgetOf(content(0, 0), { base: 0 }))).toEqual([]);
  });

  it('yasak satır, bütçe tutsa da ileti olarak döner', () => {
    const counts = countListed(REPORT);
    const hit = { file: 'tests/e2e/x.spec.ts', line: 3, text: 'test.fixme\u0028…)' };
    const found = violations(counts, [hit], budgetOf(content(3, 3)));
    expect(found).toEqual([expect.stringMatching(/^tests\/e2e\/x\.spec\.ts:3: /)]);
  });

  it('fikstür dosyalarından sayfaları adres sırasıyla, kısa ad ve adresle, listelerden dondurulmuşları okur', () => {
    const page = (name: string, type = 'ConceptFixture') => ({
      file: `${name}.ts`,
      source: [
        `export const ${name.toUpperCase()}: ${type} = {`,
        `  key: '${name}',`,
        `  url: '/x/${name}/',`,
        "  quiz: {",
        "    key: 'iç içe',",
        "  },",
        "};",
        "export const yardimci = () => {};",
      ].join('\n'),
    });
    const [a, b, c, d] = [page('a'), page('b'), page('c'), page('d', 'ClassifyFixture')];
    const lists = [
      "export const FIXTURES: readonly [ConceptFixture, ...ConceptFixture[]] = Object.freeze([A, B] as const);",
      "export const TEMPLATE_FIXTURE: ConceptFixture = B;",
    ].join('\n');
    expect(fixturesOf(lists, [d, b, a, c])).toEqual({
      concepts: [
        { key: 'a', url: '/x/a/' },
        { key: 'b', url: '/x/b/' },
        { key: 'c', url: '/x/c/' },
        // Simülasyonsuz sayfa da sayılır.
        { key: 'd', url: '/x/d/' },
      ],
      frozen: ['a', 'b'],
    });
    // Okunamayan parça sessizce boş dönmez: denetimler hiçbir şey denetlemeden geçerdi.
    const edited = (from: string, to: string) => [a, b, { ...c, source: c.source.replace(from, to) }];
    expect(() => fixturesOf(lists, [])).toThrow(/fikstür dosyaları okunamadı/);
    expect(() => fixturesOf(lists, edited("  url: '/x/c/',\n", ''))).toThrow(/c\.ts: C\.url okunamadı/);
    expect(() => fixturesOf(lists, edited('ConceptFixture', 'BaskaFixture'))).toThrow(/c\.ts: tek fikstür okunamadı/);
    expect(() => fixturesOf(lists, edited('', `${d.source}\n`))).toThrow(/c\.ts: tek fikstür okunamadı/);
    expect(() => fixturesOf(lists, edited('/x/c/', '/x/a/'))).toThrow(/c\.ts: dosya adı sayfanın adresiyle/);
    // Dondurulmuş sayfanın dosyası silinemez, listesi adını yitiremez.
    expect(() => fixturesOf(lists, [a, c])).toThrow(/B fikstürü okunamadı/);
    expect(() => fixturesOf(lists.replace('FIXTURES', 'LISTE'), [a, b])).toThrow(/FIXTURES listesi okunamadı/);
  });

  it('her sayfada koşan döngüler PAGES üzerindedir: CONCEPTS üzerinde dönen test simülasyonsuz sayfayı sessizce atlardı', () => {
    const directory = path.resolve('tests/e2e');
    const files = readdirSync(directory, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.spec.ts'));
    const sources = files.map((file) => ({ file, source: readFileSync(path.join(directory, file), 'utf8') }));
    // Yalnızca simülasyonu sınayan bir döngü gerekirse adı burada, gerekçesiyle anılır.
    const looping = (list: string) => sources.filter(({ source }) => new RegExp(`\\bof ${list}\\b|\\b${list}\\.(?:forEach|map|flatMap)\\b`).test(source)).map(({ file }) => file);
    expect(looping('CONCEPTS')).toEqual([]);
    expect(looping('PAGES').length).toBeGreaterThanOrEqual(4);
  });

  it('gerçek fikstürler okunur: içerikteki her kavram bir kez, Hidrostatik ve Bernoulli dondurulmuş', async () => {
    const fixtures = await readFixtures();
    const written = readdirSync(path.resolve('src/content/concepts'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.mdx') && !/^status: draft$/m.test(readFileSync(path.resolve('src/content/concepts', file), 'utf8')))
      .map((file) => conceptUrl(file.replace(/\.mdx$/, '').split(path.sep).join('/')));
    expect(written.length).toBeGreaterThan(0);
    expect(fixtures.concepts.map(({ url }) => url)).toEqual(written.sort());
    expect(new Set(fixtures.concepts.map(({ key }) => key)).size).toBe(written.length);
    expect(fixtures.concepts.every(({ url }) => /^\/makine\/[\w/-]+\/$/.test(url))).toBe(true);
    expect(fixtures.frozen).toEqual(['bernoulli', 'hidrostatik']);
  });

  it('fikstür dosyaları listeyi (`concepts`) içe aktarmaz: liste onları yükler, dönen içe aktarma yüklemeyi kilitler', () => {
    // Kilitlenen yükleme çıktı vermeden biter; bekçinin gördüğü tek şey boş bir JSON olurdu.
    const directory = path.resolve('tests/e2e/support/pages');
    const looping = readdirSync(directory).filter((file) => /from '[^']*\/concepts(?:\.ts)?'/.test(readFileSync(path.join(directory, file), 'utf8')));
    expect(looping).toEqual([]);
  });

  it('sayfa başına: dondurulmamış sayfanın başlığında kısa adı geçen testler, describe başlığı dahil', () => {
    const spec = (title: string, projects = ['masaustu']) => ({
      file: 'x.spec.ts',
      title,
      tests: projects.map((projectName) => ({ projectName })),
    });
    const report = {
      suites: [
        {
          title: 'x.spec.ts',
          specs: [
            spec('yeni: fikstür derlenmiş sayfayı tarif eder', ['masaustu', 'mobil']),
            spec('eski: şablon testi'),
            spec('yenilik: başka bir kısa ad'),
            spec('YeniView: görünüm sözleşmesi'),
            spec('yeni sayfa adı burada önek değil'),
          ],
          suites: [
            { title: 'kavram sayfası: yeni', specs: [spec('kapılar ihlalsizdir')] },
            { title: 'taşma', specs: [spec('yeni: 320 px'), spec('eski: 320 px')] },
          ],
        },
      ],
    };
    const fixtures = {
      concepts: [
        { key: 'eski', url: '/eski/' },
        { key: 'yeni', url: '/yeni/' },
        { key: 'bos', url: '/bos/' },
      ],
      frozen: ['eski'],
    };
    expect(perPageCounts(report, fixtures)).toEqual([
      { key: 'yeni', tests: 4 },
      { key: 'bos', tests: 0 },
    ]);
  });

  it('sayfa başına sınırda geçer, bir fazlasında kalır; hiç testi olmayan sayfa eşlemenin koptuğunu söyler', () => {
    const counts = countListed({ suites: [] });
    const budget = budgetOf(content(1, 1), { base: 0, perSim: 0, perPage: 2 });
    expect(violations(counts, [], budget, { perPage: [{ key: 'yeni', tests: 2 }] })).toEqual([]);
    const [over, ...rest] = violations(counts, [], budget, { perPage: [{ key: 'yeni', tests: 3 }] });
    expect(rest).toEqual([]);
    expect(over).toContain('yeni: sayfa başına 3 test, SAYFA_BASINA 2 sınırını 1 test aşıyor');
    expect(violations(counts, [], budget, { perPage: [{ key: 'yeni', tests: 0 }] })).toEqual([
      expect.stringContaining('yeni: başlığında kısa adı geçen hiç test yok'),
    ]);
  });

  it('fikstürü olmayan derlenmiş kavram sayfası hatadır, bütçe tutsa da', () => {
    const fixtures = { concepts: [{ key: 'a', url: '/a/' }], frozen: [] };
    const built = { pages: ['/a/', '/b/'], sims: ['s'] };
    expect(pagesWithoutFixture(built, fixtures)).toEqual(['/b/']);
    expect(pagesWithoutFixture({ pages: ['/a/'], sims: [] }, fixtures)).toEqual([]);
    const found = violations(countListed({ suites: [] }), [], budgetOf(built), { unfixtured: ['/b/'] });
    expect(found).toEqual([expect.stringMatching(/^\/b\/: derlenmiş kavram sayfasının fikstürü yok/)]);
  });
});

describe('test bütçesi: dist/ okuma', () => {
  let root = '';
  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
  });
  const write = (relative: string, text = '') => {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };
  const url = () => pathToFileURL(`${root}${path.sep}`);

  it('iç içe klasörlerdeki her index.html sayfadır, adresi klasöründen gelir', async () => {
    root = mkdtempSync(path.join(tmpdir(), 'butce-'));
    write('dist/index.html', 'kök');
    write('dist/a/b/c/index.html', concept('venturi'));
    write('dist/tekrar/index.html', 'tekrar');
    write('dist/404.html', 'yok');
    write('dist/a/b/c/x.html', 'başka');
    const pages = await builtPages(new URL('dist/', url()));
    expect(pages.map(({ path: page }) => page).sort()).toEqual(['/', '/a/b/c/', '/tekrar/']);
    expect(conceptsOf(pages)).toEqual({ pages: ['/a/b/c/'], sims: ['venturi'] });
  });

  it('derlemeden sonra değişen ya da silinen kaynak dist/i eski yapar', async () => {
    root = mkdtempSync(path.join(tmpdir(), 'butce-'));
    const old = new Date('2026-01-01T00:00:00Z');
    const built = new Date('2026-01-02T00:00:00Z');
    const later = new Date('2026-01-03T00:00:00Z');
    const page = write('src/content/a/sayfa.mdx');
    write('src/content/a/kalan.mdx');
    const config = write('astro.config.ts');
    for (const file of [page, path.join(root, 'src/content/a/kalan.mdx'), config]) utimesSync(file, old, old);
    for (const dir of ['src/content/a', 'src/content', 'src']) utimesSync(path.join(root, dir), old, old);
    utimesSync(write('dist/index.html'), built, built);
    expect(await staleSource(url())).toBeNull();

    utimesSync(config, later, later);
    expect(await staleSource(url())).toBe('astro.config.ts');
    utimesSync(config, old, old);

    // Silinen sayfa klasörünün değişme zamanını ilerletir.
    rmSync(page);
    utimesSync(path.join(root, 'src/content/a'), later, later);
    expect(await staleSource(url())).toBe('src/content/a');
  });
});
