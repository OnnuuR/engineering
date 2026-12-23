import { describe, expect, it } from 'vitest';
import { CEMENTITE_IN_PEARLITE, a3, acm, ferriteLimit, pearliteAt, phasesAt, sharesAt, structureAt, type Alloy } from '@/lib/physics/ironcarbon';
import { C_RANGE, T_RANGE, ironcarbonSim, parseIroncarbonParams } from '@/lib/sim/ironcarbon.sim';

const temps = Array.from({ length: 301 }, (_, i) => 400 + 2 * i);
const carbons = Array.from({ length: 108 }, (_, i) => i / 50);
const grid: Alloy[] = temps.flatMap((t) => carbons.map((c) => ({ c, t })));
const percent = (value: number) => Number((100 * value).toFixed(1));

describe('demir-karbon diyagramı', () => {
  it('sınırlar ders kitabı noktalarından geçer: 912 °C/%0, 727 °C/%0,022 ve %0,76, 1147 °C/%2,14', () => {
    expect([a3(912), a3(727), acm(727), acm(1147)].map((c) => Number(c.toFixed(9)))).toEqual([0, 0.76, 0.76, 2.14]);
    expect([ferriteLimit(20), ferriteLimit(727), ferriteLimit(912)].map((c) => Number(c.toFixed(9)))).toEqual([0, 0.022, 0]);
    // Ferrit sınırı 727 °C'nin iki yanından da aynı değere varır.
    expect(ferriteLimit(726.999)).toBeCloseTo(0.022, 6);
  });

  it('bölgeler: beş durumun kararlı fazları', () => {
    const names = (c: number, t: number) => phasesAt({ c, t }).map(({ phase }) => phase).join('+');
    expect([[0, 700], [0, 912], [0, 1000], [0.02, 726], [0.4, 920], [0.4, 728], [0.4, 726], [0.76, 728], [0.76, 726], [1.2, 728], [1.2, 726], [1.2, 1000]].map(([c, t]) => names(c!, t!))).toEqual([
      'ferrit', 'östenit', 'östenit', 'ferrit', 'östenit', 'ferrit+östenit', 'ferrit+sementit', 'östenit', 'ferrit+sementit', 'östenit+sementit', 'ferrit+sementit', 'östenit',
    ]);
  });

  it('elle kaldıraç: %0,40 C, 727 °C\'nin hemen altı ve üstü', () => {
    // 727 °C'nin kendi değerleriyle, kâğıtta: (0,76 − 0,40)/0,738 = 0,488; (6,70 − 0,40)/6,678 = 0,943.
    const below = { c: 0.4, t: 726 };
    expect(percent(1 - pearliteAt(below))).toBe(percent((0.76 - 0.4) / (0.76 - 0.022)));
    expect(percent(pearliteAt(below))).toBe(51.2);
    expect(sharesAt(below).ferrit).toBeCloseTo((6.7 - 0.4) / (6.7 - 0.022), 4);
    expect(sharesAt(below).sementit).toBeCloseTo(0.0566, 4);
    expect(CEMENTITE_IN_PEARLITE).toBeCloseTo(0.738 / 6.678, 12);
    // Üstte 0,005'ten az fark: östenitin payı perlitin payına varır.
    expect(Math.abs(sharesAt({ c: 0.4, t: 728 }).östenit - pearliteAt(below))).toBeLessThan(0.005);
    expect(Math.abs(sharesAt({ c: 1.2, t: 728 }).östenit - pearliteAt({ c: 1.2, t: 726 }))).toBeLessThan(0.002);
    expect([pearliteAt({ c: 0.76, t: 726 }), pearliteAt({ c: 0, t: 726 }), pearliteAt({ c: 0.02, t: 400 })]).toEqual([1, 0, 0]);
  });

  it('değişmezler: karbon korunur, paylar 0 ile 1 arasında ve toplamları 1, uçlar alaşımı arasına alır', () => {
    const wrong = grid.filter(({ c, t }) => {
      const phases = phasesAt({ c, t });
      const shares = sharesAt({ c, t });
      const all = Object.values(shares);
      const carbon = phases.reduce((sum, end) => sum + end.c * shares[end.phase], 0);
      const between = phases.length === 1 || (phases[0].c <= c && phases[1]!.c >= c && phases[0].c < phases[1]!.c);
      return !(between && Math.abs(carbon - c) < 1e-12 && all.every((x) => x >= 0 && x <= 1) && Math.abs(all.reduce((a, b) => a + b) - 1) < 1e-12);
    });
    expect(wrong).toEqual([]);
  });

  it('perlit: kapanan karbon dengesi ikinci yoldan aynı ferrit payını verir; 727 °C\'nin altında payı değişmez', () => {
    for (const c of carbons.filter((value) => value > 0.022)) {
      const p = pearliteAt({ c, t: 726 });
      const { shell, core, coreKind } = structureAt({ c, t: 726 });
      expect([shell, core, coreKind]).toEqual([c > 0.76 ? 'sementit' : 'ferrit', p, 'perlit']);
      const cementite = p * CEMENTITE_IN_PEARLITE + (c > 0.76 ? 1 - p : 0);
      expect(cementite, `%${c}`).toBeCloseTo(sharesAt({ c, t: 726 }).sementit, 4);
      expect(pearliteAt({ c, t: 400 })).toBe(p);
    }
  });

  it('modelin dışı hata verir', () => {
    for (const bad of [{ c: -0.1, t: 700 }, { c: 2.2, t: 700 }, { c: 0.4, t: 10 }, { c: 0.4, t: 1200 }, { c: Number.NaN, t: 700 }]) expect(() => phasesAt(bad)).toThrow(RangeError);
  });
});

describe('ironcarbon tanımı', () => {
  it('normalize aralığa ve adıma oturtur, 727 °C\'ye uğramaz; solve kırpmaz', () => {
    expect(ironcarbonSim.normalize({ t: 727, c: 0.409 })).toEqual({ t: 728, c: 0.4 });
    expect(ironcarbonSim.normalize({ t: 2000, c: -1 })).toEqual({ t: 1000, c: 0 });
    expect(ironcarbonSim.normalize({ c: Number.NaN }, { t: 726, c: 1.2 })).toEqual({ t: 726, c: 1.2 });
    expect((T_RANGE.max - T_RANGE.min) / T_RANGE.step + 1).toBe(301);
    expect(Math.round((C_RANGE.max - C_RANGE.min) / C_RANGE.step) + 1).toBe(108);
    for (const c of carbons) expect(ironcarbonSim.normalize({ c }).c).toBe(c);
    expect(ironcarbonSim.solve({ c: 0.8, t: 20 }).cementite).toBeCloseTo(11.94, 2);
    expect(() => ironcarbonSim.solve({ t: 1200 })).toThrow(RangeError);
    expect(() => parseIroncarbonParams({ c: 'çok' })).toThrow(TypeError);
    expect(() => ironcarbonSim.range('x', {})).toThrow();
  });

  it('büyüklükler yüzdedir: gösteri sonu ve tek fazlı durum', () => {
    const q = ironcarbonSim.solve({ c: 0.4, t: 700 }) as Record<string, number>;
    expect(Object.fromEntries(Object.entries(q).map(([id, value]) => [id, Number(value.toFixed(2))]))).toEqual({
      t: 700, c: 0.4, left: 0.02, right: 6.7, ferrite: 94.33, austenite: 0, cementite: 5.67, before: 48.78, pearlite: 51.22,
    });
    expect(ironcarbonSim.solve({ c: 0.4, t: 920 })).toEqual({ t: 920, c: 0.4, left: 0.4, right: 0.4, ferrite: 0, austenite: 100, cementite: 0, before: 0, pearlite: 0 });
  });
});
