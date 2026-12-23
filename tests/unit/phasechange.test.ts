import { describe, expect, it } from 'vitest';
import { SATURATION, heated, saturation, type Phase } from '@/lib/physics/phasechange';
import { P_RANGE, Q_RANGE, parsePhasechangeParams, phasechangeSim } from '@/lib/sim/phasechange.sim';
import type { SimParams } from '@/lib/sim/types';

const range = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const [HEATS, PRESSURES] = [range(Q_RANGE), range(P_RANGE)];

describe('sabit basınçta ısıtılan su', () => {
  it('doyma değerleri buhar tablolarının yayımlanmış değerleridir', () => {
    // [kPa, Td, vf, vg, hf, hg]: doymuş su, basınç tablosu
    const published = [
      [100, 99.61, 0.001043, 1.6941, 417.51, 2675.0],
      [200, 120.21, 0.001061, 0.88578, 504.71, 2706.3],
      [300, 133.52, 0.001073, 0.60582, 561.43, 2724.9],
      [500, 151.83, 0.001093, 0.37483, 640.09, 2748.1],
      [1000, 179.88, 0.001127, 0.19436, 762.51, 2777.1],
    ] as const;
    for (const [p, t, vf, vg, hf, hg] of published) {
      const s = saturation(p);
      expect(Math.abs(s.t - t), `${p} kPa`).toBeLessThan(0.02);
      for (const [mine, theirs] of [[s.vf, vf], [s.vg, vg], [s.hf, hf], [s.hg, hg]] as const) expect(Math.abs(mine / theirs - 1), `${p} kPa ${theirs}`).toBeLessThan(5e-4);
    }
  });

  it('kaynama sıcaklığı, gizli ısı ve özgül hacimler birbirini doğrular (Clapeyron)', () => {
    // dT = T·(vg − vf)/hfg · dP; komşu iki satır arasında ln P üzerinden yamuk kuralı.
    const slope = ({ p, t, vf, vg, hf, hg }: (typeof SATURATION)[number]) => ((t + 273.15) * (vg - vf) * p) / (hg - hf);
    const off = SATURATION.filter(({ p }) => p <= 3400).slice(1).map((b, i) => {
      const a = SATURATION[i]!;
      const rise = ((slope(a) + slope(b)) / 2) * Math.log(b.p / a.p);
      return Math.abs(rise / (b.t - a.t) - 1);
    });
    expect(off.length).toBeGreaterThan(20);
    expect(Math.max(...off)).toBeLessThan(2e-3);
  });

  it('düğümler arasındaki durumlar, paketin doğrudan hesabıyla tutar', () => {
    const direct: ReadonlyArray<[p: number, q: number, phase: Phase, t: number, v: number]> = [
      [100, 200, 'liquid', 67.836, 0.0010214],
      [300, 300, 'liquid', 91.677, 0.001037],
      [1000, 600, 'liquid', 162.088, 0.0011042],
      [200, 560, 'mixture', 120.212, 0.057086],
      [100, 560, 'mixture', 99.606, 0.170959],
      [100, 1460, 'mixture', 99.606, 0.845897],
      [500, 1700, 'mixture', 151.836, 0.203947],
      [100, 2660, 'steam', 133.644, 1.8587734],
      [400, 2720, 'steam', 173.327, 0.5009889],
      [1000, 2700, 'steam', 182.774, 0.1960834],
      [100, 2800, 'steam', 204.32, 2.1927476],
      [1000, 2800, 'steam', 224.044, 0.2191321],
    ];
    for (const [p, q, phase, t, v] of direct) {
      const s = heated(p, q);
      expect(s.phase, `${p} kPa, ${q} kJ/kg`).toBe(phase);
      expect(Math.abs(s.t - t), `${p} kPa, ${q} kJ/kg`).toBeLessThan(0.1);
      expect(Math.abs(s.v / v - 1), `${p} kPa, ${q} kJ/kg`).toBeLessThan(1e-3);
    }
  });

  it('ısı arttıkça v artar, T hiç azalmaz; T yalnızca karışımda sabittir', () => {
    const wrong: string[] = [];
    for (const p of PRESSURES) {
      const { t, vf, vg } = saturation(p);
      for (const [i, q] of HEATS.slice(1).entries()) {
        const [a, b] = [heated(p, HEATS[i]!), heated(p, q)];
        const flat = a.phase === 'mixture' && b.phase === 'mixture';
        if (b.v <= a.v || b.t < a.t || (b.t === a.t) !== flat) wrong.push(`${p} kPa ${q}`);
        // Üç bölge v ile de ayrılır: kubbenin ucu doymuş sıvı ve doymuş buhardır.
        const byVolume = b.v < vf ? 'liquid' : b.v > vg ? 'steam' : 'mixture';
        if (byVolume !== b.phase || (b.phase === 'mixture') !== (b.t === t)) wrong.push(`${p} kPa ${q} ${b.phase}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('kuruluk derecesi kütle payıdır: hacimler toplanınca aynı v, enerjiler toplanınca aynı ısı çıkar', () => {
    let mixtures = 0;
    for (const p of PRESSURES)
      for (const q of HEATS) {
        const { phase, v, steamMass: x, steamVolume } = heated(p, q);
        if (phase !== 'mixture') {
          expect([x, steamVolume]).toEqual(phase === 'liquid' ? [0, 0] : [1, 1]);
          continue;
        }
        mixtures++;
        const { vf, vg, hf, hg } = saturation(p);
        const [water, steam] = [(1 - x) * vf, x * vg];
        expect(water + steam).toBeCloseTo(v, 12);
        expect(1 - water / v).toBeCloseTo(steamVolume, 9);
        // Karışımın entalpisi, başlangıcınkinden q kadar büyüktür (sıvı için c ≈ 4,18 kJ/kg·K).
        expect(Math.abs((1 - x) * hf + x * hg - q - 4.18 * 20)).toBeLessThan(1.5);
        // Hacim payı kütle payından her zaman büyüktür.
        if (x > 0 && x < 1) expect(steamVolume).toBeGreaterThan(x);
      }
    expect(mixtures).toBeGreaterThan(900);
  });

  it('bölgeler arasında süreklidir; ısıtma 20 °C sıvıdan başlar', () => {
    for (const p of PRESSURES) {
      const { t, vf, vg, hf, hg } = saturation(p);
      expect(heated(p, 0)).toMatchObject({ phase: 'liquid', t: 20 });
      // Kaynamanın başladığı ısı, karışımın ortasındaki bir durumdan geriye sayılır.
      const begins = 1460 - heated(p, 1460).steamMass * (hg - hf);
      for (const [q, v] of [[begins, vf], [begins + hg - hf, vg]] as const)
        for (const side of [-1e-3, 1e-3]) {
          const s = heated(p, q + side);
          expect(s.t).toBeCloseTo(t, 2);
          expect(s.v).toBeCloseTo(v, 5);
        }
    }
  });

  it('basınç yükselince kaynama sıcaklığı yükselir, yatay çizgi kısalır; kritik noktada iki uç birleşir', () => {
    for (const [i, b] of SATURATION.slice(1).entries()) {
      const a = SATURATION[i]!;
      expect(b.t).toBeGreaterThan(a.t);
      expect(b.vg - b.vf).toBeLessThan(a.vg - a.vf);
      expect(b.vg / b.vf).toBeLessThan(a.vg / a.vf);
    }
    const top = SATURATION.at(-1)!;
    expect([top.p, top.vg - top.vf, top.hg - top.hf]).toEqual([22064, 0, 0]);
    expect(top.t).toBeCloseTo(373.946, 2);
  });

  it('tablonun dışı hata verir', () => {
    expect(() => heated(150, 0)).toThrow(RangeError);
    expect(() => heated(100, 5000)).toThrow(RangeError);
    expect(() => heated(100, -1)).toThrow(RangeError);
    expect(() => saturation(101)).toThrow('101 kPa tabloda yok');
  });
});

describe('phasechange tanımı', () => {
  const solve = (params: SimParams) => phasechangeSim.solve(params) as Record<string, number>;

  it('sayfanın dayandığı sayılar: 100 ve 1000 kPa', () => {
    const [low, high] = [solve({ p: 100 }), solve({ p: 1000 })] as const;
    expect([low.tsat, low.vf, low.vg, low.ratio].map((value) => Number(value!.toPrecision(4)))).toEqual([99.61, 0.001043, 1.694, 1624]);
    expect([high.tsat, high.vf, high.vg, high.ratio].map((value) => Number(value!.toPrecision(4)))).toEqual([179.9, 0.001127, 0.1943, 172.4]);
    // Kaynama 100 kPa'da 333 kJ/kg'da başlar, 2591'de biter.
    const boiling = HEATS.filter((q) => Number.isFinite(solve({ p: 100, q }).x));
    expect([boiling[0], boiling.at(-1)]).toEqual([340, 2580]);
    // Izgaranın uçları çizimin ölçeğinin içindedir: 224 °C ve 2,19 m³/kg.
    const all = PRESSURES.flatMap((p) => HEATS.map((q) => solve({ p, q })));
    expect(Math.round(Math.max(...all.map(({ t }) => t!)))).toBe(224);
    expect(Math.max(...all.map(({ v }) => v!))).toBeCloseTo(2.193, 3);
  });

  it('kapının durumu: kütlenin onda biri buharken hacmin payı basınca bağlıdır', () => {
    const shown = solve({ p: 100, q: 560 });
    expect([shown.x!.toFixed(2), shown.steamMass!.toFixed(1), shown.steamVolume!.toFixed(1)]).toEqual(['0.10', '10.0', '99.5']);
    // Elle: x = 0,1 iken pay x·vg/(x·vg + (1 − x)·vf)
    const share = (p: number) => { const { vf, vg } = saturation(p); return (0.1 * vg) / (0.1 * vg + 0.9 * vf); };
    expect([100, 200, 1000].map((p) => (100 * share(p)).toFixed(1))).toEqual(['99.4', '98.9', '95.0']);
  });

  it('kuruluk derecesi kubbenin dışında yoktur; diyagram seçimi hiçbir büyüklüğü değiştirmez', () => {
    expect(solve({ p: 100, q: 200 }).x).toBeNaN();
    expect(solve({ p: 100, q: 2700 }).x).toBeNaN();
    for (const q of [200, 560, 2700]) expect(solve({ p: 300, q, diagram: 'pv' })).toEqual(solve({ p: 300, q, diagram: 'tv' }));
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, anlamsız değeri reddeder', () => {
    expect(phasechangeSim.normalize({ q: 9999, p: 149, diagram: 'ts' })).toEqual({ q: 2800, p: 100, diagram: 'tv' });
    const before = phasechangeSim.normalize({ q: 560, p: 300, diagram: 'pv' });
    expect(phasechangeSim.normalize({ q: NaN, p: 351 }, before)).toEqual({ q: 560, p: 400, diagram: 'pv' });
    expect(parsePhasechangeParams({ q: 1677 }).q).toBe(1677);
    for (const params of [{ q: -20 }, { q: '5' }, { p: 0 }, { diagram: 'ts' }] as SimParams[]) expect(() => phasechangeSim.solve(params)).toThrow(TypeError);
    expect(() => phasechangeSim.range('diagram', before)).toThrow('sayısal bir parametre değil');
  });
});
