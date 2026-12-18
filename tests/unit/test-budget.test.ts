import { describe, expect, it } from 'vitest';
import { countListed, findForbidden, formatCounts, violations } from '../../scripts/test-budget.mjs';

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
    const source = [
      "test('geçer', async () => {});",
      "test.skip(isMobile, 'telefonda yok');",
      "  test.fixme('sonra', async () => {});",
      "test.describe.skip('grup', () => {});",
      "test.only('yalnız bu', async () => {});",
      "test.describe.only('yalnız bu grup', () => {});",
      'const latest = items.skip;',
      "test('adında skip geçer', async () => {});",
    ].join('\n');
    expect(findForbidden(source).map(({ line }) => line)).toEqual([2, 3, 4, 5, 6]);
  });

  it('bütçe toplamı tutar; aşan sayı ve yasak satır ileti olarak döner', () => {
    const counts = countListed(REPORT);
    expect(violations(counts, [], 5)).toEqual([]);
    expect(violations(counts, [])).toEqual([]);
    expect(violations(counts, [], 4)).toEqual([expect.stringContaining('5 > 4')]);
    const hit = { file: 'tests/e2e/x.spec.ts', line: 3, text: 'test.fixme(…)' };
    expect(violations(counts, [hit], 5)).toEqual([expect.stringMatching(/^tests\/e2e\/x\.spec\.ts:3: /)]);
  });
});
