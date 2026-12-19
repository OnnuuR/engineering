import { describe, expect, it } from 'vitest';
import {
  budgetOf,
  conceptsOf,
  countListed,
  findForbidden,
  formatCounts,
  formatFormula,
  SAYFA_BASINA,
  SIM_BASINA,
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
});
