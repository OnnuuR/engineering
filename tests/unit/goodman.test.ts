import { describe, expect, it } from 'vitest';
import { STEEL, ceilingAt, corner, fatigueSafety, holds, splitCycle, yieldSafety, type Cycle } from '@/lib/physics/goodman';
import { PARTS, goodmanSim, parseGoodmanParams, type GoodmanParams } from '@/lib/sim/goodman.sim';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';

const steps = (id: keyof GoodmanParams): number[] => {
  const { min, max, step } = goodmanSim.range(id, {});
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
};
const [MEANS, AMPLITUDES, LIMITS] = [steps('mean'), steps('amplitude'), steps('endurance')];
const grid: GoodmanParams[] = MEANS.flatMap((mean) => AMPLITUDES.flatMap((amplitude) => LIMITS.map((endurance) => ({ mean, amplitude, endurance }))));

describe('Goodman ölçütü', () => {
  // Elle: tavan = σ_D(1 − σ_m/600); 1/S_yorulma = σ_a/σ_D + σ_m/600; S_akma = 400/(σ_m + σ_a).
  it.each([
    [0, 180, 200, 200, 200 / 180, 400 / 180],
    [250, 50, 200, 350 / 3, 1.5, 4 / 3],
    [150, 100, 200, 150, 4 / 3, 1.6],
    [200, 160, 200, 400 / 3, 15 / 17, 10 / 9],
    [0, 160, 200, 200, 1.25, 2.5],
    [0, 160, 150, 150, 15 / 16, 2.5],
    [270, 50, 250, 137.5, 1 / 0.65, 1.25],
  ])('σ_m = %d, σ_a = %d, σ_D = %d: tavan ve iki emniyet elle hesaba uyar', (mean, amplitude, endurance, ceiling, fatigue, first) => {
    expect(ceilingAt(mean, endurance)).toBeCloseTo(ceiling, 9);
    expect(fatigueSafety({ mean, amplitude }, endurance)).toBeCloseTo(fatigue, 9);
    expect(yieldSafety({ mean, amplitude })).toBeCloseTo(first, 9);
  });

  it('başka bir çelik: çözümlü örnek (σ_ç = 560, σ_akma = 350, σ_D = 160 MPa)', () => {
    const steel = { ultimate: 560, yield: 350 };
    const cycle = splitCycle(200, 40);
    expect(cycle).toEqual({ mean: 120, amplitude: 80 });
    expect(fatigueSafety(cycle, 160, steel)).toBeCloseTo(1.4, 9);
    expect(yieldSafety(cycle, steel)).toBeCloseTo(1.75, 9);
  });

  it('iki uç ile ortalama ve genlik birbirine çevrilir; ters verilen uçlar hata verir', () => {
    expect([PARTS.A, PARTS.B]).toEqual([{ mean: 0, amplitude: 180 }, { mean: 250, amplitude: 50 }]);
    for (const [high, low] of [[180, -180], [300, 200], [70, 70]] as const) {
      const { mean, amplitude } = splitCycle(high, low);
      expect([mean + amplitude, mean - amplitude]).toEqual([high, low]);
    }
    expect(() => splitCycle(100, 200)).toThrow(RangeError);
  });

  it('ikinci yol: emniyet, köşeden geçen ışının engele vardığı kattır', () => {
    // Işın üstünde ikiye bölerek yürünür; tavanın ve duvarın kendi denklemleri burada yazılır.
    const reach = (inside: (times: number) => boolean): number => {
      let [low, high] = [0, 1000];
      for (let i = 0; i < 80; i++) {
        const mid = (low + high) / 2;
        if (inside(mid)) low = mid;
        else high = mid;
      }
      return low;
    };
    for (const { mean, amplitude, endurance } of grid.filter((_, i) => i % 137 === 0)) {
      const ceiling = reach((t) => (t * amplitude) / endurance < 1 - (t * mean) / 600);
      const wall = reach((t) => t * mean + t * amplitude < 400);
      expect(fatigueSafety({ mean, amplitude }, endurance)).toBeCloseTo(ceiling, 9);
      expect(yieldSafety({ mean, amplitude })).toBeCloseTo(wall, 9);
    }
  });

  it('tavan σ_D yüksekliğinde başlar, ortalama arttıkça doğrusal iner, σ_ç’de sıfırdır', () => {
    for (const endurance of LIMITS) {
      expect([ceilingAt(0, endurance), ceilingAt(STEEL.ultimate, endurance)]).toEqual([endurance, 0]);
      for (const mean of MEANS.slice(1)) expect(ceilingAt(mean - 10, endurance) - ceilingAt(mean, endurance)).toBeCloseTo(endurance / 60, 9);
    }
  });

  it('yük k katına çıkınca iki emniyet de k’ye bölünür; başı tavana değen parçanın emniyeti 1’dir', () => {
    for (const { mean, amplitude, endurance } of grid.filter((_, i) => i % 211 === 0)) {
      const doubled: Cycle = { mean: 2 * mean, amplitude: 2 * amplitude };
      expect(fatigueSafety(doubled, endurance)).toBeCloseTo(fatigueSafety({ mean, amplitude }, endurance) / 2, 9);
      expect(yieldSafety(doubled)).toBeCloseTo(yieldSafety({ mean, amplitude }) / 2, 9);
      expect(fatigueSafety({ mean, amplitude: ceilingAt(mean, endurance) }, endurance)).toBeCloseTo(1, 9);
    }
  });

  it('tavan ile akma duvarının köşesi iki doğrunun da üstündedir', () => {
    // Elle: σ_D = 100, 200, 300 için (360; 40), (300; 100), (200; 200).
    for (const [endurance, mean, amplitude] of [[100, 360, 40], [200, 300, 100], [300, 200, 200]] as const) {
      expect(corner(endurance)).toEqual({ mean: expect.closeTo(mean, 9), amplitude: expect.closeTo(amplitude, 9) });
    }
    for (const endurance of LIMITS) {
      const at = corner(endurance);
      expect([ceilingAt(at.mean, endurance), at.mean + at.amplitude]).toEqual([expect.closeTo(at.amplitude, 9), expect.closeTo(STEEL.yield, 9)]);
    }
  });

  it('kapının A parçası B’den, dayanma sınırının bütün aralığında, yorulmaya daha yakındır', () => {
    for (const endurance of LIMITS) expect(fatigueSafety(PARTS.A, endurance)).toBeLessThan(fatigueSafety(PARTS.B, endurance));
  });

  it('ölçütün dışındaki girdi hata verir: basma ortalaması, sıfır genlik, sıfır dayanma sınırı', () => {
    expect(() => fatigueSafety({ mean: -10, amplitude: 50 }, 200)).toThrow('ortalama gerilme eksi olamaz');
    for (const [amplitude, endurance] of [[0, 200], [50, 0], [Number.NaN, 200]] as const) expect(() => fatigueSafety({ mean: 0, amplitude }, endurance)).toThrow(RangeError);
  });
});

describe('goodman tanımı', () => {
  type Solved = Record<string, number> & Record<'fatigues' | 'yields', boolean>;
  const solve = (params: SimParams) => goodmanSim.solve(params) as unknown as Solved;

  it('geçerli emniyet ikisinin küçüğüdür; uçlar ortalama ile genliğin toplamı ve farkıdır', () => {
    const wrong: string[] = [];
    for (const state of grid) {
      const q = solve({ ...state });
      const right = q.safety === Math.min(q.fatigueSafety!, q.yieldSafety!) && q.peak === state.mean + state.amplitude && q.trough === state.mean - state.amplitude;
      if (!right) wrong.push(JSON.stringify(state));
    }
    expect(grid).toHaveLength(41 * 25 * 21);
    expect(wrong).toEqual([]);
  });

  it('hüküm tabloda yazan sayıyla çelişmez: "1,00" ve üstü yeter, altı yetmez', () => {
    const wrong: string[] = [];
    let close = 0;
    for (const state of grid) {
      const q = solve({ ...state });
      for (const [id, flag] of [['fatigueSafety', q.fatigues], ['yieldSafety', q.yields]] as const) {
        const printed = Number(formatById(goodmanSim, q, id).replace(',', '.'));
        if (flag !== printed < 1) wrong.push(`${id} ${JSON.stringify(state)}`);
        // Hamı 1'in altında olup "1,00" yazılan durumlar gerçekten vardır; denetim boş geçmez.
        if (printed === 1 && q[id]! < 1 - 1e-9) close += 1;
      }
    }
    expect(wrong).toEqual([]);
    expect(close).toBeGreaterThan(20);
    expect([holds(0.995), holds(0.9949)]).toEqual([true, false]);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz', () => {
    expect(goodmanSim.normalize({})).toEqual({ mean: 0, amplitude: 50, endurance: 200 });
    expect(goodmanSim.normalize({ mean: 900, amplitude: 0, endurance: 304 })).toEqual({ mean: 400, amplitude: 10, endurance: 300 });
    const before = { mean: 120, amplitude: 80, endurance: 150 };
    expect(goodmanSim.normalize({ mean: Number.NaN, amplitude: 84 }, before)).toEqual({ mean: 120, amplitude: 80, endurance: 150 });
    expect(goodmanSim.normalize({ endurance: 'yok' }, before)).toEqual(before);
    expect(solve({ mean: 450, amplitude: 40, endurance: 90 }).peak).toBe(490);
    expect(parseGoodmanParams({ mean: 33 })).toEqual({ mean: 33, amplitude: 50, endurance: 200 });
  });

  it('anlamsız girdi çözülmez; ızgaranın her durumu çözülür', () => {
    for (const params of [{ mean: -1 }, { amplitude: 0 }, { endurance: 0 }, { mean: 'x' }] as SimParams[]) expect(() => goodmanSim.solve(params)).toThrow(TypeError);
    expect(() => goodmanSim.range('steel', {})).toThrow('sayısal bir parametre değil');
    expect(grid.every((state) => Object.values(solve({ ...state })).every((value) => typeof value === 'boolean' || Number.isFinite(value)))).toBe(true);
  });

  it('kaydırıcının altında görünmeyen ipucu alanı boştur', () => {
    // `ParamControls` sayısal parametrenin ipucunu göstermez: oraya yazılan metin ekrana çıkmazdı.
    for (const param of goodmanSim.params) expect(param.hint, param.id).toBeUndefined();
  });
});
