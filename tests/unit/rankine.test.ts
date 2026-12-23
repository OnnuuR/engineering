import { describe, expect, it } from 'vitest';
import { DOME, cyclePath, saturation, solveRankine, superheated, type RankineInput } from '@/lib/physics/rankine';
import { PB_RANGE, PK_RANGE, T3_RANGE, parseRankineParams, rankineSim } from '@/lib/sim/rankine.sim';
import type { NumberRange } from '@/lib/sim/types';

const steps = ({ min, max, step }: NumberRange) => Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
const grid: RankineInput[] = steps(PB_RANGE).flatMap((pb) => steps(T3_RANGE).flatMap((t3) => steps(PK_RANGE).map((pk) => ({ pb, t3, pk }))));
/** Bağıl fark %0,5'in içinde mi? */
const close = (got: number, want: number) => Math.abs(got - want) <= 0.005 * Math.abs(want);

describe('buhar tablosu', () => {
  it('ders kitabı noktaları %0,5 içinde: 10 kPa doyma ve 3 MPa, 350 °C', () => {
    const s = saturation(10);
    for (const [got, want] of [[s.t, 45.81], [s.hf, 191.81], [s.hg - s.hf, 2392.1], [s.sf, 0.6492], [s.sg, 8.1488], [s.vf, 0.00101]] as const) expect(close(got, want), `${got} ${want}`).toBe(true);
    const h = superheated(3, 350);
    expect([close(h.h, 3116.1), close(h.s, 6.745)]).toEqual([true, true]);
  });

  it('düğümlerin arasında: aynı paketle doğrudan hesaplanan noktalar %0,5 içinde', () => {
    // [kPa, °C, vf, hf, hg, sf, sg] ve [MPa, °C, h, s]; tabloda olmayan basınç ve sıcaklıklar.
    const missed = [
      [12.5, 50.241, 0.0010122, 210.35, 2591.74, 0.7069, 8.0707], [42, 77.034, 0.0010271, 322.5, 2638.04, 1.04, 7.6523],
      [850, 172.943, 0.001118, 732.11, 2770.76, 2.0708, 6.6408], [5500, 269.967, 0.0013029, 1184.92, 2789.72, 2.9759, 5.9307],
    ].filter(([p, ...want]) => {
      const { t, vf, hf, hg, sf, sg } = saturation(p!);
      return ![t, vf, hf, hg, sf, sg].every((got, i) => close(got, want[i]!));
    });
    expect(missed).toEqual([]);
    for (const [p, t, h, s] of [[3.5, 415, 3257.7, 6.8935], [7.5, 385, 3107.5, 6.3442], [12.5, 365, 2900.7, 5.8306], [13.5, 545, 3453, 6.5703]] as const) {
      const got = superheated(p, t);
      expect([close(got.h, h), close(got.s, s)], `${p} MPa ${t} °C`).toEqual([true, true]);
    }
  });

  it('kendi içinde tutarlı: buharlaşma ısısı T·(sg − sf) kadardır; tablonun dışı ve ıslak bölge hata verir', () => {
    for (const p of [5, 10, 45, 75, 1000, 3000, 14000]) {
      const { t, hf, hg, sf, sg } = saturation(p);
      expect((hg - hf) / ((t + 273.15) * (sg - sf)), `${p} kPa`).toBeCloseTo(1, 3);
    }
    for (const bad of [() => saturation(0.5), () => saturation(23000), () => saturation(Number.NaN), () => superheated(2, 400), () => superheated(3, 600), () => superheated(14, 330)]) expect(bad).toThrow(RangeError);
    // Türbin çıkışı kızgın kalsaydı (3 MPa, 550 °C'den 200 kPa'ya) model ıslak bölge bağıntısını kullanmaz.
    expect(() => solveRankine({ pb: 3, t3: 550, pk: 200 })).toThrow(/kızgın/);
  });
});

describe('Rankine çevrimi', () => {
  it('ders kitabı çevrimi: 3 MPa, 350 °C; 75 kPa\'da %26,0, 10 kPa\'da %33,4', () => {
    const warm = solveRankine({ pb: 3, t3: 350, pk: 75 });
    expect(warm.wp).toBeCloseTo(3.03, 2);
    expect(warm.wt).toBeCloseTo(713, 0);
    expect(warm.x4).toBeCloseTo(0.886, 3);
    expect(100 * warm.efficiency).toBeCloseTo(26, 1);
    const cold = solveRankine({ pb: 3, t3: 350, pk: 10 });
    expect(100 * cold.efficiency).toBeCloseTo(33.4, 1);
    expect(cold.x4).toBeCloseTo(0.813, 3);
  });

  it('ikinci yoldan: IF97\'nin kendi izentropik pompası ve türbiniyle hesaplanan çevrim', () => {
    // v·ΔP yaklaşıklığı ve tablo kullanılmadan, aynı paketle: [MPa, °C, kPa, wp, wt, x4, η %]
    for (const [pb, t3, pk, wp, wt, x4, eta] of [[3, 350, 75, 3.032, 713.03, 0.8861, 26.02], [14, 550, 5, 14.027, 1459.99, 0.769, 43.695], [8, 480, 10, 8.058, 1240.2, 0.8016, 39.12]] as const) {
      const r = solveRankine({ pb, t3, pk });
      expect(Math.abs(r.wp - wp)).toBeLessThan(0.05);
      expect(Math.abs(r.wt - wt)).toBeLessThan(0.3);
      expect(r.x4).toBeCloseTo(x4, 3);
      expect(100 * r.efficiency).toBeCloseTo(eta, 1);
    }
  });

  it('bütün ızgarada değişmezler: enerji dengesi, 1 − Tk/Tm, Carnot sınırı, ıslak çıkış, pompa payı', () => {
    expect(grid).toHaveLength(12 * 21 * 15);
    const wrong = grid.filter((p) => {
      const r = solveRankine(p);
      return (
        Math.abs(r.qin - r.qout - (r.wt - r.wp)) > 1e-9 || Math.abs(1 - (r.tk + 273.15) / (r.tm + 273.15) - r.efficiency) > 5e-4 ||
        !(r.efficiency < r.carnot) || !(r.tm < p.t3) || !(r.x4 > 0.6 && r.x4 < 1) || !(r.wp / r.wt < 0.02) || !(p.t3 > saturation(1000 * p.pb).t)
      );
    });
    expect(wrong).toEqual([]);
    // "Yüzde birden az" yalnızca basınç düşükken doğrudur; kapı 3 MPa'yı sorar.
    expect(Math.max(...grid.filter(({ pb }) => pb === 3).map(solveRankine).map((r) => r.wp / r.wt))).toBeLessThan(0.0045);
    expect(Math.max(...grid.map(solveRankine).map((r) => r.wp / r.wt))).toBeCloseTo(0.0185, 3);
  });

  it('üç kol verimi artırır; kuruluğu kızdırma artırır, basınç ve soğuk kondenser azaltır', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const r = solveRankine(p);
      const check = (name: string, next: RankineInput, drier: boolean) => {
        const n = solveRankine(next);
        if (!(n.efficiency > r.efficiency) || n.x4 > r.x4 !== drier) wrong.push(`${name} ${JSON.stringify(p)}`);
      };
      if (p.pk > 5) check('kondenser', { ...p, pk: p.pk - 5 }, false);
      if (p.t3 < 550) check('kızdırma', { ...p, t3: p.t3 + 10 }, true);
      if (p.pb < 14) check('basınç', { ...p, pb: p.pb + 1 }, false);
    }
    expect(wrong).toEqual([]);
  });

  it('T-s yolu: sıcaklık 1\'den 3\'e azalmaz, entropi artar; yolun içindeki alan net iştir; kubbe kritik noktada kapanır', () => {
    for (const p of [{ pb: 3, t3: 350, pk: 75 }, { pb: 14, t3: 550, pk: 5 }, { pb: 8, t3: 480, pk: 10 }]) {
      const path = cyclePath(p);
      const r = solveRankine(p);
      const rise = path.slice(0, -1);
      expect(rise.every(([s, t], i) => i === 0 || (s > rise[i - 1]![0] && t >= rise[i - 1]![1]))).toBe(true);
      expect(path.at(-1)).toEqual([r.s3, r.tk]);
      const area = path.reduce((sum, [s, t], i) => sum + ((path[(i + 1) % path.length]![0] - s) * (path[(i + 1) % path.length]![1] + t)) / 2, 0);
      expect(area / (r.wt - r.wp)).toBeGreaterThan(0.97);
      expect(area / (r.wt - r.wp)).toBeLessThan(1.03);
    }
    const top = DOME.reduce((a, b) => (b[1] > a[1] ? b : a));
    expect(top[1]).toBeCloseTo(373.95, 1);
    expect(top[0]).toBeCloseTo(4.41, 2);
  });
});

describe('Rankine simülasyon tanımı', () => {
  it('etkileşim yolu aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(rankineSim.normalize({ pb: 99, t3: 354, pk: Number.NaN }, { pb: 3, t3: 350, pk: 20 })).toEqual({ pb: 14, t3: 350, pk: 20 });
    expect(parseRankineParams({ pk: 12.5 })).toEqual({ pb: 3, t3: 350, pk: 12.5 });
    expect(() => rankineSim.solve({ pb: 99 })).toThrow(RangeError);
    expect(() => rankineSim.solve({ pb: 'çok' })).toThrow(TypeError);
  });
});
