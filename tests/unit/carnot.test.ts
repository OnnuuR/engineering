import { describe, expect, it } from 'vitest';
import { GAS, cycleAt, solveCarnot } from '@/lib/physics/carnot';
import { QH_RANGE, TH_RANGE, TL_RANGE, carnotSim, parseCarnotParams } from '@/lib/sim/carnot.sim';
import type { NumberRange } from '@/lib/sim/types';

const steps = ({ min, max, step }: NumberRange) => Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
const grid = steps(TH_RANGE).flatMap((th) => steps(TL_RANGE).flatMap((tl) => steps(QH_RANGE).map((qh) => ({ th, tl, qh }))));

describe('Carnot çevrimi', () => {
  it('elle hesaplanan durum: 600 K, 300 K, 1000 kJ', () => {
    const r = solveCarnot({ th: 600, tl: 300, qh: 1000 });
    expect(r.ds).toBeCloseTo(5 / 3, 12);
    expect([r.w, r.ql, r.efficiency]).toEqual([expect.closeTo(500, 9), expect.closeTo(500, 9), expect.closeTo(0.5, 12)]);
  });

  it('bütün ızgarada: iş ile atılan ısının toplamı alınan ısı, iki kaynağın entropi değişimi eşit, verim ısıdan bağımsız', () => {
    const wrong = grid.filter((input) => {
      const { ds, ql, w, efficiency } = solveCarnot(input);
      const again = solveCarnot({ ...input, qh: 7 }).efficiency;
      return (
        Math.abs(w + ql - input.qh) > 1e-9 || Math.abs((input.th - input.tl) * ds - w) > 1e-9 || Math.abs(ql / input.tl - input.qh / input.th) > 1e-12 ||
        Math.abs(efficiency - again) > 1e-12 || efficiency <= 0 || efficiency >= 1
      );
    });
    expect(grid).toHaveLength(46 * 26 * 7);
    expect(wrong).toEqual([]);
  });

  it('sınırlar: sıcaklıklar eşitlenince iş sıfır, soğuk kaynak 0 K\'ye yaklaşınca verim 1; anlamsız girdi hata verir', () => {
    expect(solveCarnot({ th: 400, tl: 400, qh: 100 })).toMatchObject({ w: 0, efficiency: 0 });
    expect(solveCarnot({ th: 400, tl: 1e-9, qh: 100 }).efficiency).toBeCloseTo(1, 10);
    for (const bad of [{ th: 300, tl: 400, qh: 1 }, { th: 300, tl: 0, qh: 1 }, { th: 300, tl: -27, qh: 1 }, { th: 300, tl: 200, qh: 0 }, { th: Number.NaN, tl: 200, qh: 1 }])
      expect(() => solveCarnot(bad)).toThrow(RangeError);
  });

  it('piston ikinci yoldan: P dV ile toplanan net iş ve eşsıcaklıklı adımın işi T-S alanlarına eşittir', () => {
    for (const input of [{ th: 600, tl: 300, qh: 1000 }, { th: 1000, tl: 200, qh: 600 }, { th: 550, tl: 450, qh: 1200 }]) {
      const { w } = solveCarnot(input);
      const n = 4000;
      const work = [0, 0, 0, 0];
      for (let step = 0; step < 4; step++) {
        for (let i = 0; i < n; i++) {
          const [a, b] = [cycleAt(input, step + i / n), cycleAt(input, step + (i + 1) / n - (i === n - 1 ? 1e-12 : 0))];
          // P = nRT/V; hacim V₃ cinsindendir, P·dV'de V₃ sadeleşir.
          work[step]! += (GAS.nR * ((a.t + b.t) / 2) * (b.v - a.v)) / ((a.v + b.v) / 2);
        }
      }
      expect(work.reduce((sum, x) => sum + x, 0) / w).toBeCloseTo(1, 4);
      expect(work[0]! / input.qh).toBeCloseTo(1, 4);
      // Adyabatlarda iş iç enerjidendir ve birbirini götürür.
      expect(work[1]! + work[3]!).toBeCloseTo(0, 2);
    }
  });

  it('hacim: 1-2 ve 2-3 genişler, 3-4 ve 4-1 sıkışır; en büyük hacim 3. köşede; T·V^(γ−1) sabit; çevrim kapanır', () => {
    for (const input of grid.filter((_, i) => i % 97 === 0)) {
      const v = [0, 1, 2, 3].map((p) => cycleAt(input, p).v) as [number, number, number, number];
      expect(v[0] < v[1] && v[1] < v[2] && v[2] > v[3] && v[3] > v[0]).toBe(true);
      expect(v[2]).toBeCloseTo(1, 12);
      expect(v[1] / v[0]).toBeCloseTo(Math.exp(input.qh / input.th / 2.4), 9);
      expect(input.th * v[1] ** (2 / 3)).toBeCloseTo(input.tl * v[2] ** (2 / 3), 9);
      expect(cycleAt(input, 4)).toEqual(cycleAt(input, 0));
    }
  });
});

describe('Carnot simülasyon tanımı', () => {
  it('°C yalnızca gösterimdir; aralık dışı değer sıkıştırılır, hesap yolunda sıkıştırılmaz', () => {
    const q = carnotSim.solve({ th: 600, tl: 300, qh: 1000 });
    expect([Math.round(q.thC as number), Math.round(q.tlC as number)]).toEqual([327, 27]);
    expect(q.efficiency).toBeCloseTo(50, 10);
    expect(carnotSim.normalize({ th: 9999, tl: 304, qh: Number.NaN }, { th: 600, tl: 300, qh: 800 })).toEqual({ th: 1000, tl: 300, qh: 800 });
    expect(parseCarnotParams({ th: 373 })).toEqual({ th: 373, tl: 450, qh: 1000 });
    expect(() => carnotSim.solve({ tl: 'sıcak' })).toThrow(TypeError);
  });
});
