import { describe, expect, it } from 'vitest';
import { modeOf, pagesToMeasure, serialize } from '../../scripts/reserve-pages.mjs';

const PAGES: [string, string][] = [
  ['me.a.mohr', '/makine/a/mohr-dairesi/'],
  ['me.a.giris', '/makine/a/giris/'],
  ['me.b.giris', '/makine/b/giris/'],
];
const ids = (args: string[], stored: string[]) => pagesToMeasure(modeOf(args), PAGES, stored).map(([id]) => id);

describe('`pnpm reserve` hangi sayfaları ölçer', () => {
  it('bayraksız koşu yalnızca dosyası olmayan sayfaları seçer', () => {
    expect(ids([], ['me.a.mohr', 'me.b.giris'])).toEqual(['me.a.giris']);
    expect(ids([], PAGES.map(([id]) => id))).toEqual([]);
  });

  it('--page dosyası olsa da yalnızca o sayfayı seçer; ad ya da kimlik alır', () => {
    expect(ids(['--page', 'mohr-dairesi'], ['me.a.mohr'])).toEqual(['me.a.mohr']);
    expect(ids(['--page', 'me.b.giris'], [])).toEqual(['me.b.giris']);
  });

  it('--page bilinmeyen ya da iki sayfaya uyan adı reddeder', () => {
    expect(() => ids(['--page', 'yok'], [])).toThrow('"yok" adlı kavram sayfası yok. Sayfalar: mohr-dairesi, giris, giris');
    expect(() => ids(['--page', 'giris'], [])).toThrow('kimliğini ver: me.a.giris, me.b.giris');
  });

  it('--all ve --check her sayfayı seçer', () => {
    for (const flag of ['--all', '--check']) expect(ids([flag], ['me.a.mohr'])).toEqual(PAGES.map(([id]) => id));
  });

  it('--check --page yalnızca o sayfayı denetler; ölçüm dosyası yazılmaz', () => {
    expect(modeOf(['--check', '--page', 'mohr-dairesi']).mode).toBe('check');
    expect(ids(['--check', '--page', 'mohr-dairesi'], ['me.a.mohr'])).toEqual(['me.a.mohr']);
    expect(() => ids(['--check', '--page', 'yok'], [])).toThrow('"yok" adlı kavram sayfası yok');
  });

  it('birlikte verilen, bilinmeyen ya da değersiz bayrak hatadır', () => {
    expect(() => modeOf(['--all', '--check'])).toThrow('birlikte verilemez');
    expect(() => modeOf(['--all', '--page', 'mohr-dairesi'])).toThrow('birlikte verilemez');
    expect(() => modeOf(['--chekc'])).toThrow();
    expect(() => modeOf(['--page'])).toThrow();
  });
});

it('ölçüm dosyasında her ada bir satırdır', () => {
  expect(serialize({ lab: [94, 89], quiz: [84] })).toBe('{\n  "lab": [94, 89],\n  "quiz": [84]\n}\n');
});
