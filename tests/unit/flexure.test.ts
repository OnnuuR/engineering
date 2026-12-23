import { describe, expect, it } from 'vitest';
import { curvatureOf, sectionOf, stressAt, type Web } from '@/lib/physics/flexure';
import { formatById } from '@/lib/sim/display';
import { flexureSim, type FlexureParams } from '@/lib/sim/flexure.sim';

const GRID: Web[] = Array.from({ length: 10 }, (_, i) => 10 * (i + 1)).flatMap((b) => Array.from({ length: 101 }, (_, h) => ({ b, h })));
const solve = (p: Partial<FlexureParams>) => flexureSim.solve({ ...p }) as Record<string, number>;

describe('eğilme gerilmesi: fizik', () => {
  it('elle hesaplanan kesitler, M = 1000 N·m', () => {
    // [b, h] → ȳ, I, c ve alt/üst yüzdeki gerilme (elle: levha 100 × 20³/12, gövde bh³/12, paralel eksen)
    const table: ReadonlyArray<[number, number, { y: number; I: number; c: number; bottom: number; top: number }]> = [
      [10, 0, { y: 10, I: 66_666.67, c: 10, bottom: 150, top: 150 }],
      [10, 10, { y: 10.714, I: 88_928.57, c: 19.286, bottom: 216.87, top: 120.48 }],
      [10, 40, { y: 15, I: 420_000, c: 45, bottom: 107.14, top: 35.71 }],
      [10, 100, { y: 30, I: 3_300_000, c: 90, bottom: 27.27, top: 9.09 }],
      [100, 10, { y: 15, I: 225_000, c: 15, bottom: 66.67, top: 66.67 }],
      [100, 20, { y: 20, I: 533_333.33, c: 20, bottom: 37.5, top: 37.5 }],
    ];
    for (const [b, h, expected] of table) {
      const section = sectionOf({ b, h });
      const where = `b ${b}, h ${h}`;
      expect(section.centroid, where).toBeCloseTo(expected.y, 3);
      expect(section.inertia, where).toBeCloseTo(expected.I, 2);
      expect(section.c, where).toBeCloseTo(expected.c, 3);
      expect(stressAt(section, 1000, section.depth), where).toBeCloseTo(expected.bottom, 2);
      expect(stressAt(section, 1000, 0), where).toBeCloseTo(-expected.top, 2);
    }
  });

  it('ikinci yol: gerilmenin toplamı sıfır, momenti M (ince şeritlerle); I üst kenara göre alınıp taşınınca da aynı', () => {
    const failures: string[] = [];
    for (const { b, h } of GRID.filter(({ h }) => h % 10 === 0 || h === 11)) {
      const s = sectionOf({ b, h });
      const moment = 750;
      let [force, turning, largest] = [0, 0, 0];
      const n = 2400;
      for (let i = 0; i < n; i++) {
        const depth = ((i + 0.5) / n) * s.depth;
        // Şeridin genişliği ürünün kesitinden değil, burada yazılan ölçülerden.
        const strip = ((depth < 20 ? 100 : b) * s.depth) / n;
        const stress = stressAt(s, moment, depth);
        force += stress * strip;
        turning += stress * strip * depth;
        largest = Math.max(largest, Math.abs(stress));
      }
      // Kesme sınırı 20 mm'ye düşmeyebilir: pay, bir şeridin payıdır.
      if (Math.abs(force) > largest * 0.1 * s.depth) failures.push(`kuvvet ${b} ${h}: ${force}`);
      if (Math.abs(turning / 1000 / moment - 1) > 0.002) failures.push(`moment ${b} ${h}: ${turning / 1000}`);
      const aboutTop = (100 * 20 ** 3) / 3 + (b * (s.depth ** 3 - 20 ** 3)) / 3;
      if (Math.abs((aboutTop - s.area * s.centroid ** 2) / s.inertia - 1) > 1e-9) failures.push(`I ${b} ${h}`);
    }
    expect(failures).toEqual([]);
  });

  it('dikdörtgen (b = 100): W = bH²/6; yükseklik iki katına çıkınca gerilme dörtte bire iner', () => {
    for (let h = 0; h <= 100; h++) {
      const s = sectionOf({ b: 100, h });
      expect(s.modulus).toBeCloseTo((100 * (20 + h) ** 2) / 6, 6);
      expect(s.centroid).toBeCloseTo(s.depth / 2, 9);
    }
    const bottom = (h: number) => stressAt(sectionOf({ b: 100, h }), 1000, 20 + h);
    for (const h of [0, 10, 20, 40]) expect(bottom(20 + 2 * h) / bottom(h)).toBeCloseTo(1 / 4, 12);
  });

  it('bütün kesitlerde: alt yüz en uzak yüzdür, tarafsız eksen ortanın altına inmez; h ile I ve c büyür; çelik akmaz', () => {
    const failures: string[] = [];
    let largest = { stress: 0, where: '' };
    for (const { b, h } of GRID) {
      const s = sectionOf({ b, h });
      const where = `b ${b}, h ${h}`;
      if (s.c < s.centroid - 1e-9) failures.push(`üst yüz daha uzak: ${where}`);
      if ((b < 100 && h > 0) !== s.depth / 2 - s.centroid > 1e-9) failures.push(`eksen: ${where}`);
      if (h < 100) {
        const next = sectionOf({ b, h: h + 1 });
        if (!(next.inertia > s.inertia && next.c > s.c)) failures.push(`I, c: ${where}`);
      }
      const stress = stressAt(s, 1000, s.depth);
      if (stress > largest.stress) largest = { stress, where };
    }
    expect(failures).toEqual([]);
    expect(largest.where).toBe('b 10, h 11');
    expect(largest.stress).toBeCloseTo(217.53, 2);
  });

  it('eğrilik M/(E·I): yalnız levhada R = 13,3 m; momentle orantılı', () => {
    const plate = sectionOf({ b: 10, h: 0 });
    expect(1 / curvatureOf(plate, 1000) / 1000).toBeCloseTo(40 / 3, 9);
    expect(curvatureOf(plate, 500) / curvatureOf(plate, 1000)).toBeCloseTo(0.5, 12);
    expect(curvatureOf(plate, 0)).toBe(0);
    // Alt yüzün uzaması κ·c, Hooke yasasıyla gerilmesi.
    const s = sectionOf({ b: 10, h: 10 });
    expect(curvatureOf(s, 1000) * s.c * 200_000).toBeCloseTo(stressAt(s, 1000, s.depth), 9);
  });
});

describe('eğilme gerilmesi: tanım', () => {
  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, geçersizi reddeder', () => {
    expect(flexureSim.normalize({ h: 140, b: 34, moment: 480 })).toEqual({ h: 100, b: 30, moment: 500 });
    expect(flexureSim.normalize({ h: Number.NaN, b: 'x' as never }, { h: 7, b: 40, moment: 250 })).toEqual({ h: 7, b: 40, moment: 250 });
    expect(solve({ h: 140, b: 34, moment: 1480 })).toMatchObject({ h: 140, b: 34, moment: 1480, depth: 160 });
    for (const bad of [{ h: '3' }, { b: -1 }, { moment: Number.NaN }]) expect(() => flexureSim.solve(bad as never)).toThrow(/geçersiz/);
    expect(() => flexureSim.range('depth', {})).toThrow(/sayısal bir parametre değil/);
  });

  it('büyüklükler: yön adda, sayı eksi değil; gerilme momentle orantılı; tablo yazımı', () => {
    const shown = solve({ h: 10, b: 10, moment: 1000 });
    const text = (id: string) => formatById(flexureSim, shown, id).replace(/\s/g, ' ');
    expect(['tension', 'compression', 'centroid', 'middle', 'offset', 'c', 'inertia', 'modulus', 'area', 'depth'].map(text)).toEqual([
      '216,9 MPa', '120,5 MPa', '10,7 mm', '15,0 mm', '4,3 mm', '19,3 mm', '88.929 mm⁴', '4611 mm³', '2100 mm²', '30 mm',
    ]);
    const half = solve({ h: 10, b: 10, moment: 500 });
    expect([half.tension! / shown.tension!, half.compression! / shown.compression!]).toEqual([expect.closeTo(0.5, 12), expect.closeTo(0.5, 12)]);
    expect([solve({ moment: 0 }).tension, solve({ moment: 0 }).compression]).toEqual([0, 0]);
  });
});
