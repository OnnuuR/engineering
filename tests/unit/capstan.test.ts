import { describe, expect, it } from 'vitest';
import { solveWrap, tensionRatio, wrapAngle } from '@/lib/physics/capstan';
import { capstanSim, parseCapstanParams, type CapstanParams } from '@/lib/sim/capstan.sim';
import { formatById } from '@/lib/sim/display';

const TURNS = [0.5, 1, 1.5, 2, 2.5, 3];
const MUS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4];
const DIAMETERS = [20, 40, 60];
/** 6 tur × 7 sürtünme katsayısı × 3 çap */
const GRID: CapstanParams[] = TURNS.flatMap((turns) => MUS.flatMap((mu) => DIAMETERS.map((d) => ({ turns, mu, d }))));
const solve = (p: Partial<CapstanParams>) => capstanSim.solve({ ...p }) as Record<string, number>;

/** İkinci yol: halat ince dilimlere bölünür, her dilim çekmeyi μ·T·dβ kadar büyütür; üstel işlev kullanılmaz. */
function pullBySlices(mu: number, angle: number, slices = 40_000): number {
  const step = angle / slices;
  let pull = 100;
  // Orta nokta kuralı: dilimin ortasındaki çekmeyle basılır.
  for (let i = 0; i < slices; i++) pull += mu * step * (pull + (mu * step * pull) / 2);
  return pull;
}

describe('babaya sarılı halat: model', () => {
  it('elle hesaplanan durumlar: sarım açısı, oran, yük, kütle, sürtünme ve değen boy', () => {
    // [tur, μ, çap] → β [rad], T₂/T₁, T₂ [N], kütle [kg], T₂ − T₁ [N], değen boy [m]
    const rows: Array<[[number, number, number], number, number, number, number, number, number]> = [
      [[0.5, 0.3, 40], 3.142, 2.566, 256.6, 26.16, 156.6, 0.628],
      [[1, 0.3, 40], 6.283, 6.586, 658.6, 67.14, 558.6, 1.257],
      [[2, 0.3, 40], 12.566, 43.38, 4337.6, 442.2, 4237.6, 2.513],
      [[3, 0.3, 40], 18.85, 285.7, 28_567.8, 2912.1, 28_467.8, 3.77],
      [[3, 0.1, 60], 18.85, 6.586, 658.6, 67.14, 558.6, 5.655],
      [[0.5, 0.1, 20], 3.142, 1.369, 136.9, 13.96, 36.9, 0.314],
      [[3, 0.4, 20], 18.85, 1881.5, 188_149.6, 19_179.4, 188_049.6, 1.885],
    ];
    for (const [[turns, mu, d], beta, ratio, load, mass, friction, contact] of rows) {
      const q = solve({ turns, mu, d });
      const where = `${turns} tur, μ ${mu}, ${d} cm`;
      const close = (value: number, expected: number) => expect(Math.abs(value / expected - 1), `${where}: ${value} ile ${expected}`).toBeLessThan(6e-4);
      close(q.beta!, beta);
      close(q.ratio!, ratio);
      close(q.load!, load);
      close(q.mass!, mass);
      close(q.friction!, friction);
      close(q.contact!, contact);
      expect(q.hand).toBe(100);
    }
  });

  it('dT = μ·T·dβ dilimleri toplanınca bütün durumlarda aynı yük çıkar', () => {
    const wrong = TURNS.flatMap((turns) => MUS.filter((mu) => Math.abs(pullBySlices(mu, 2 * Math.PI * turns) / solve({ turns, mu }).load! - 1) > 1e-6).map((mu) => [turns, mu]));
    expect(wrong).toEqual([]);
  });

  it('turlar toplanmaz, çarpılır: iki turun oranı bir turun karesi, üç turunki küpüdür; iki ya da üç katı değildir', () => {
    for (const mu of MUS) {
      const [one, two, three] = [1, 2, 3].map((turns) => solve({ turns, mu }).ratio!) as [number, number, number];
      expect(two / one ** 2).toBeCloseTo(1, 9);
      expect(three / one ** 3).toBeCloseTo(1, 9);
      expect(solve({ turns: 0.5, mu }).ratio! ** 2).toBeCloseTo(one, 9);
      expect(two).toBeGreaterThan(1.8 * one);
      expect(solve({ turns: 2.5, mu }).perTurn).toBe(one);
    }
    expect([1, 2].map((turns) => solve({ turns }).ratio!.toFixed(1))).toEqual(['6.6', '43.4']);
    expect(2 * solve({ turns: 1 }).ratio!).toBeCloseTo(13.2, 1);
  });

  it('çap hiçbir çekmeyi değiştirmez, yalnızca değen boyu uzatır; birim boya bastırma 2T/D ile azalır', () => {
    for (const p of GRID) {
      const [q, thin] = [solve(p), solve({ ...p, d: 20 })];
      expect([q.ratio, q.load, q.mass, q.friction, q.perTurn, q.beta], JSON.stringify(p)).toEqual([thin.ratio, thin.load, thin.mass, thin.friction, thin.perTurn, thin.beta]);
      expect(q.contact! / thin.contact!).toBeCloseTo(p.d / 20, 9);
      // Birim boya bastırma çarpı boy: T·β, çap kalmaz.
      expect(((2 * 500) / (p.d / 100)) * q.contact!).toBeCloseTo(500 * q.beta!, 6);
    }
    expect(DIAMETERS.map((d) => formatById(capstanSim, solve({ turns: 2, d }), 'contact').replace(/\s/g, ' '))).toEqual(['1,26 m', '2,51 m', '3,77 m']);
  });

  it('oranı μ ile sarım açısının çarpımı belirler; ızgarada 1,37 ile 1881 arasındadır ve ikisiyle de büyür', () => {
    expect(solve({ turns: 3, mu: 0.1 }).load).toBeCloseTo(solve({ turns: 1, mu: 0.3 }).load!, 6);
    expect(solve({ turns: 3, mu: 0.2 }).load).toBeCloseTo(solve({ turns: 2, mu: 0.3 }).load!, 6);
    expect(GRID).toHaveLength(126);
    const ratios = GRID.map((p) => solve(p).ratio!);
    expect([Math.min(...ratios).toFixed(2), Math.max(...ratios).toFixed(0)]).toEqual(['1.37', '1881']);
    for (const mu of MUS) for (const [i, turns] of TURNS.slice(1).entries()) expect(solve({ turns, mu }).ratio!).toBeGreaterThan(solve({ turns: TURNS[i]!, mu }).ratio!);
    for (const turns of TURNS) for (const [i, mu] of MUS.slice(1).entries()) expect(solve({ turns, mu }).ratio!).toBeGreaterThan(solve({ turns, mu: MUS[i]! }).ratio!);
    expect(tensionRatio(0, wrapAngle(3))).toBe(1);
    expect(solveWrap({ turns: 1, mu: 0.3, diameter: 0.4 }).load).toBe(solve({ turns: 1 }).load);
  });
});

describe('babaya sarılı halat: tanım', () => {
  it('kaydırıcıların ızgarası 6 tur, 7 sürtünme katsayısı ve 3 çaptır; varsayılan 1 tur, 0,30 ve 40 cm', () => {
    const gridOf = (id: string) => {
      const { min, max, step } = capstanSim.range(id, {});
      return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 100) / 100);
    };
    expect([gridOf('turns'), gridOf('mu'), gridOf('d')]).toEqual([TURNS, MUS, DIAMETERS]);
    expect(capstanSim.normalize({})).toEqual({ turns: 1, mu: 0.3, d: 40 });
    expect(() => capstanSim.range('beta', {})).toThrow('sayısal bir parametre değil');
  });

  it('etkileşim değeri aralığa ve adıma oturur, bozuk değer önceki değerde kalır; hesap yolu kırpmaz ve bozuk değerde hata verir', () => {
    expect(capstanSim.normalize({ turns: 1.7, mu: 0.27, d: 90 })).toEqual({ turns: 1.5, mu: 0.25, d: 60 });
    expect(capstanSim.normalize({ turns: Number.NaN, mu: 'az', d: 20 }, { turns: 3, mu: 0.4, d: 60 })).toEqual({ turns: 3, mu: 0.4, d: 20 });
    expect(MUS.map((mu) => capstanSim.normalize({ mu }).mu)).toEqual(MUS);
    expect(capstanSim.solve({ turns: 4, mu: 0.3, d: 30 }).ratio).toBeCloseTo(6.586 ** 4, 0);
    for (const params of [{ turns: 'iki' }, { turns: -1 }, { mu: Number.NaN }, { mu: -0.1 }, { d: 0 }]) expect(() => parseCapstanParams(params as never)).toThrow(TypeError);
  });

  it('tablonun yazdığı biçim: açı ve boy iki, oran ve çarpan bir basamak; kuvvet ve kütle tam sayı', () => {
    const q = solve({ turns: 2 });
    const shown = Object.fromEntries(['turns', 'mu', 'd', 'beta', 'contact', 'hand', 'load', 'mass', 'friction', 'perTurn', 'ratio'].map((id) => [id, formatById(capstanSim, q, id).replace(/\s/g, ' ')]));
    expect(shown).toEqual({
      turns: '2 tur', mu: '0,30', d: '40 cm', beta: '12,57 rad', contact: '2,51 m', hand: '100 N', load: '4338 N', mass: '442 kg', friction: '4238 N', perTurn: '6,6', ratio: '43,4',
    });
    expect(formatById(capstanSim, solve({ turns: 1.5 }), 'turns').replace(/\s/g, ' ')).toBe('1,5 tur');
  });
});
