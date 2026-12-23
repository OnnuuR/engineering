import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * CI'ın uçtan uca parçaları (`.github/workflows/ci.yml`, `matrix.include`). Eksik bir satır ya da tutmayan bir payda
 * hiçbir işi kırmaz: o parçanın testleri sessizce koşulmaz. Bekçi budur.
 */
const WORKFLOW = readFileSync('.github/workflows/ci.yml', 'utf8');
const PARTS = [...WORKFLOW.matchAll(/^ +- \{ parca: ([^,]+), secim: (--grep|--grep-invert) (\S+) --shard=(\d+)\/(\d+) \}$/gm)].map(
  ([, name, mode, pattern, part, total]) => ({ name: name!, mode: mode!, pattern: pattern!, part: Number(part), total: Number(total) }),
);

describe('CI: uçtan uca testlerin parçaları', () => {
  it('her satır tanınır ve parçanın adı seçimiyle aynıdır', () => {
    expect(PARTS).toHaveLength(WORKFLOW.match(/^ +- \{ parca:/gm)!.length);
    for (const { name, mode, part, total } of PARTS) expect(name).toBe(`${mode === '--grep' ? 'axe ' : ''}${part}/${total}`);
  });

  it('iki grup bütün testleri tam bir kez kapsar: aynı kalıbı biri seçer, öbürü dışlar; ikisinin de parçaları eksiksizdir', () => {
    expect(new Set(PARTS.map(({ pattern }) => pattern)).size).toBe(1);
    for (const mode of ['--grep', '--grep-invert']) {
      const group = PARTS.filter((entry) => entry.mode === mode);
      expect(new Set(group.map(({ total }) => total)), mode).toEqual(new Set([group.length]));
      expect(group.map(({ part }) => part), mode).toEqual(group.map((_, index) => index + 1));
    }
  });
});
