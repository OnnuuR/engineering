import { describe, expect, it } from 'vitest';
import { saturation, solveRefrigeration, type RefrigerationInput } from '@/lib/physics/refrigeration';
import { ABSORBED, ROOM, parseRefrigerationParams, refrigerationSim, type RefrigerationParams } from '@/lib/sim/refrigeration.sim';

const steps = (id: string): number[] => {
  const { min, max, step } = refrigerationSim.range(id, {});
  return Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
};
const grid: RefrigerationParams[] = steps('ty').flatMap((ty) => steps('tb').flatMap((tb) => steps('eta').map((eta) => ({ ty, tb, eta }))));
const inputOf = ({ ty, tb, eta }: RefrigerationParams): RefrigerationInput => ({ ty, tb, eta: eta / 100 });
const cop = (p: RefrigerationParams) => solveRefrigeration(inputOf(p)).cop;

/**
 * Aynı paketle (CoolProp 8.1.0) tablo ve ara değer kullanılmadan, doğrudan hesaplanan çevrimler. İlk yedisi tablonun
 * düğümlerinde, son altısının dördü düğümlerin arasındadır.
 * [Tb, Ty, η %, alınan ısı, iş, COP, T2, x4, alçak basınç, yüksek basınç]
 */
const DIRECT = [
  [-10, 45, 70, 128.72, 52.3, 2.4614, 65.86, 0.375, 200.6, 1159.9],
  [-10, 45, 100, 128.72, 36.61, 3.5163, 51.67, 0.375, 200.6, 1159.9],
  [-10, 35, 70, 143.66, 44.17, 3.2522, 53.53, 0.3025, 200.6, 887.0],
  [-10, 60, 70, 105.16, 63.41, 1.6584, 83.64, 0.4894, 200.6, 1681.8],
  [-30, 45, 70, 116.38, 78.41, 1.4842, 78.69, 0.4699, 84.4, 1159.9],
  [-30, 60, 70, 92.81, 89.94, 1.0319, 95.96, 0.5772, 84.4, 1681.8],
  [0, 30, 100, 156.88, 20.06, 7.8223, 33.64, 0.2101, 292.8, 770.2],
  [-13, 47, 70, 123.85, 57.47, 2.155, 69.93, 0.4048, 177.9, 1221.3],
  [-2, 30, 85, 155.71, 25.38, 6.1342, 37.64, 0.2219, 272.2, 770.2],
  [-27, 58, 90, 97.93, 65.46, 1.496, 75.31, 0.5499, 97.1, 1603.6],
  [-20, 40, 80, 130.15, 53.1, 2.4509, 58.51, 0.3888, 132.7, 1016.6],
  [-15, 50, 75, 118.0, 58.1, 2.0311, 70.9, 0.4367, 163.9, 1317.9],
  [-18, 33, 95, 141.71, 38.48, 3.6826, 42.42, 0.3302, 144.6, 838.8],
] as const;

describe('R-134a tablosu', () => {
  it('düğümlerin arasında paketin değerlerini verir: basınç %0,05, entalpi 0,04 kJ/kg içinde', () => {
    // [°C, kPa, hf, hg, sg], doğrudan paketten
    for (const [t, p, hf, hg, sg] of [
      [-28, 92.703, 163.344, 381.574, 1.74924], [-13, 177.916, 182.754, 390.848, 1.73554], [-2, 272.17, 197.319, 397.432, 1.72822],
      [32, 815.427, 244.623, 415.781, 1.71381], [47, 1221.305, 266.996, 422.308, 1.70846], [58, 1603.608, 284.266, 426.071, 1.70351],
    ] as const) {
      const got = saturation(t);
      expect(Math.abs(got.p / p - 1), `${t} °C`).toBeLessThan(5e-4);
      for (const [value, want, slack] of [[got.hf, hf, 0.04], [got.hg, hg, 0.04], [got.sg, sg, 1e-4]] as const) expect(Math.abs(value - want), `${t} °C`).toBeLessThan(slack);
    }
  });

  it('tablonun dışı ve anlamsız girdi hata verir', () => {
    const base = { tb: -10, ty: 45, eta: 0.7 };
    for (const bad of [{ tb: -31 }, { ty: 61 }, { ty: 29 }, { tb: Number.NaN }, { eta: 0 }, { eta: 1.2 }, { tb: 50 }, { eta: 0.2 }]) expect(() => solveRefrigeration({ ...base, ...bad }), JSON.stringify(bad)).toThrow(RangeError);
  });
});

describe('buhar sıkıştırmalı soğutma çevrimi', () => {
  it('ikinci yoldan: paketin tablosuz hesabıyla COP %0,15, sıcaklık 0,1 °C içinde aynıdır', () => {
    for (const [tb, ty, eta, absorbed, work, ratio, t2, x4, low, high] of DIRECT) {
      const r = solveRefrigeration({ tb, ty, eta: eta / 100 });
      const where = `${tb} / ${ty} °C, %${eta}`;
      expect(Math.abs(r.cop / ratio - 1), where).toBeLessThan(0.0015);
      expect(Math.abs(r.absorbed - absorbed), where).toBeLessThan(0.05);
      expect(Math.abs(r.work - work), where).toBeLessThan(0.05);
      expect(Math.abs(r.t2 - t2), where).toBeLessThan(0.1);
      expect(Math.abs(r.x4 - x4), where).toBeLessThan(5e-4);
      expect([Math.abs(r.low / low - 1) < 1e-3, Math.abs(r.high / high - 1) < 1e-3], where).toEqual([true, true]);
    }
  });

  it('elle: −10 / 45 °C, %70; dolaptan alınan 100 kJ için 40,6 kJ iş gerekir, mutfağa 140,6 kJ verilir', () => {
    // 1 kg için: alınan 392,7 − 263,9 = 128,7; iş 36,6/0,70 = 52,3; verilen 181,0 kJ. COP 128,7/52,3 = 2,46.
    const r = solveRefrigeration({ tb: -10, ty: 45, eta: 0.7 });
    expect([r.absorbed, r.work, r.rejected, r.cop].map((value) => value.toFixed(2))).toEqual(['128.72', '52.30', '181.02', '2.46']);
    expect(r.carnot).toBeCloseTo(263.15 / 55, 9);
    const q = refrigerationSim.solve({ tb: -10, ty: 45, eta: 70 });
    expect([q.ql, q.w, q.qh].map((value) => (value as number).toFixed(1))).toEqual(['100.0', '40.6', '140.6']);
  });

  it('bütün ızgarada değişmezler: enerji dengesi, akışkan iki yerde de doğru yanda, Carnot sınırı, kompresör ısıtır', () => {
    expect(grid).toHaveLength(31 * 31 * 7);
    const wrong = grid.filter((p) => {
      const r = solveRefrigeration(inputOf(p));
      const q = refrigerationSim.solve({ ...p }) as Record<string, number>;
      return (
        Math.abs(r.rejected - r.absorbed - r.work) > 1e-9 || Math.abs(q.qh! - q.ql! - q.w!) > 1e-9 || q.ql !== ABSORBED || Math.abs(q.w! / q.ql! - r.work / r.absorbed) > 1e-12 ||
        !(p.tb < ROOM.fridge) || !(p.ty > ROOM.kitchen) || !(r.cop < r.carnot) || !(r.cop > 1) || !(r.t2 > p.ty) || !(r.h2 > r.h1) || !(r.h2 >= r.h2s) ||
        !(r.x4 > 0 && r.x4 < 1) || !(r.low < r.high) || q.lift !== p.ty - p.tb
      );
    });
    expect(wrong).toEqual([]);
  });

  it('COP, buharlaşma sıcaklığı ve kompresör verimiyle artar, yoğuşma sıcaklığıyla azalır; 1 °C yaklaşma yüzde birkaçtır', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const now = cop(p);
      if (p.tb < 0 && !(cop({ ...p, tb: p.tb + 1 }) > now)) wrong.push(`Tb ${JSON.stringify(p)}`);
      if (p.ty < 60 && !(cop({ ...p, ty: p.ty + 1 }) < now)) wrong.push(`Ty ${JSON.stringify(p)}`);
      if (p.eta < 100 && !(cop({ ...p, eta: p.eta + 5 }) > now)) wrong.push(`η ${JSON.stringify(p)}`);
    }
    expect(wrong).toEqual([]);
    const at = { tb: -10, ty: 45, eta: 70 };
    expect(cop({ ...at, ty: 44 }) / cop(at) - 1).toBeCloseTo(0.027, 3);
    // Uçlar: en kötü durumda bile iş, taşınan ısıdan azdır.
    const all = grid.map(cop);
    expect([Math.min(...all), Math.max(...all)].map((value) => value.toFixed(2))).toEqual(['1.03', '7.82']);
  });
});

describe('soğutma simülasyonunun tanımı', () => {
  it('etkileşim yolu aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(refrigerationSim.normalize({ ty: 99, tb: -12.4, eta: Number.NaN }, { ty: 40, tb: -10, eta: 85 })).toEqual({ ty: 60, tb: -12, eta: 85 });
    expect(refrigerationSim.normalize({ eta: 83 })).toEqual({ ty: 60, tb: -10, eta: 85 });
    expect(parseRefrigerationParams({ tb: -12.5 })).toEqual({ ty: 60, tb: -12.5, eta: 70 });
    expect(() => refrigerationSim.solve({ ty: 99 })).toThrow(RangeError);
    expect(() => refrigerationSim.solve({ ty: 'sıcak' })).toThrow(TypeError);
  });

  it('eksi buharlaşma sıcaklığı sözle okunur', () => {
    const tb = refrigerationSim.params.find((param) => param.id === 'tb');
    if (tb?.kind !== 'number' || !tb.valueText) throw new Error('tb sözle okunmalı');
    expect([tb.valueText(-10), tb.valueText(0)]).toEqual(['sıfırın altında 10\u202f°C', '0\u202f°C']);
  });
});
