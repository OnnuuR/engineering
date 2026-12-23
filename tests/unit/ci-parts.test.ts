import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * CI'ın uçtan uca parçaları (`.github/workflows/ci.yml`, `matrix.include`). Eksik bir satır ya da tutmayan bir payda
 * hiçbir işi kırmaz: o parçanın testleri sessizce koşulmaz. Bekçi budur.
 */
const WORKFLOW = readFileSync('.github/workflows/ci.yml', 'utf8');
const PARTS = [...WORKFLOW.matchAll(/^ +- \{ parca: ([^,]+), secim: (--grep|--grep-invert) ('?)(\S+)\3 --shard=(\d+)\/(\d+) \}$/gm)].map(
  ([, name, mode, , pattern, part, total]) => ({ name: name!, mode: mode!, pattern: pattern!, part: Number(part), total: Number(total) }),
);
/** Ayrı koşan gruplar: seçtikleri kalıp ve parçalarının adı */
const PICKED = { 'a11y-axe': 'axe ', 'ayrılan.yer': 'yer ' } as const;
/** Geri kalanını koşan grubun dışladığı kalıp: seçilenlerin hepsi */
const REST = Object.keys(PICKED).join('|');

describe('CI: uçtan uca testlerin parçaları', () => {
  it('her satır tanınır; parçanın adı grubunu ve sırasını söyler', () => {
    expect(PARTS).toHaveLength(WORKFLOW.match(/^ +- \{ parca:/gm)!.length);
    for (const { name, pattern, part, total } of PARTS) expect(name).toBe(`${PICKED[pattern as keyof typeof PICKED] ?? ''}${part}/${total}`);
  });

  it('gruplar bütün testleri tam bir kez kapsar: her kalıbı bir grup seçer, son grup hepsini dışlar; her grubun parçaları eksiksizdir', () => {
    const groups = Map.groupBy(PARTS, ({ mode, pattern }) => `${mode} ${pattern}`);
    expect([...groups.keys()].sort()).toEqual([...Object.keys(PICKED).map((pattern) => `--grep ${pattern}`), `--grep-invert ${REST}`].sort());
    for (const [key, group] of groups) {
      expect(new Set(group.map(({ total }) => total)), key).toEqual(new Set([group.length]));
      expect(group.map(({ part }) => part), key).toEqual(group.map((_, index) => index + 1));
    }
    // İki kalıba birden uyan test iki grupta koşardı: axe'ın dosyasında öbür kalıba uyan bir ad yoktur.
    expect(readFileSync('tests/e2e/a11y-axe.spec.ts', 'utf8')).not.toMatch(/ayrılan.yer/u);
  });
});
