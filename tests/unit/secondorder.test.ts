import { describe, expect, it } from 'vitest';
import { overshoot, peakTime, settlingTime, stepAt, stepRateAt, type SecondOrder } from '@/lib/physics/secondorder';
import { secondorderSim } from '@/lib/sim/secondorder.sim';

/** y″ = ωₙ²(1 − y) − 2ζωₙy′ denklemini kapalı çözümden habersiz çözer: RK4, sabit adım. `[t, y, y′]` örnekleri */
function integrate({ zeta, omega }: SecondOrder, until: number, h = 0.001): Array<readonly [number, number, number]> {
  const force = (y: number, v: number) => omega * omega * (1 - y) - 2 * zeta * omega * v;
  const out: Array<readonly [number, number, number]> = [[0, 0, 0]];
  let [y, v] = [0, 0];
  for (let n = 1; n <= Math.round(until / h); n++) {
    const [a, b] = [v, force(y, v)];
    const [c, d] = [v + (h / 2) * b, force(y + (h / 2) * a, v + (h / 2) * b)];
    const [e, f] = [v + (h / 2) * d, force(y + (h / 2) * c, v + (h / 2) * d)];
    const [g, k] = [v + h * f, force(y + h * e, v + h * f)];
    y += (h / 6) * (a + 2 * c + 2 * e + g);
    v += (h / 6) * (b + 2 * d + 2 * f + k);
    out.push([n * h, y, v]);
  }
  return out;
}

const ZETAS = [0.1, 0.2, 0.3, 0.45, 0.5, 0.7, 0.8, 0.95, 1, 1.05, 1.5];
const OMEGAS = [1, 1.7, 3];

describe('ikinci mertebe cevap', () => {
  it('kapalı çözüm ve hızı, üç sönüm bölgesinde de denklemin sayısal çözümüyle aynıdır', () => {
    // ζ = −0,1: kararsız kutup çiftinin büyüyen salınımı da aynı kapalı biçimdir.
    for (const zeta of [-0.1, ...ZETAS])
      for (const omega of OMEGAS) {
        const samples = integrate({ zeta, omega }, 8);
        for (const n of [0, 137, 900, 2500, 8000]) {
          const [t, y, v] = samples[n]!;
          expect(stepAt({ zeta, omega }, t), `${zeta}/${omega}/${t}`).toBeCloseTo(y, 7);
          expect(stepRateAt({ zeta, omega }, t), `${zeta}/${omega}/${t} hız`).toBeCloseTo(v, 7);
        }
      }
  });

  it('elle: ζ = 0,3, 0,5 ve 0,7 iken aşım %37,2, %16,3 ve %4,6; ζ = 0,6 iken e^(−0,75π)', () => {
    expect([0.3, 0.5, 0.7].map((zeta) => Math.round(1000 * overshoot(zeta)) / 10)).toEqual([37.2, 16.3, 4.6]);
    expect(overshoot(0.6)).toBeCloseTo(0.09478, 5);
    // ω_d = 2,5 × 0,8 = 2 rad/s: tepe zamanı π/2
    expect(peakTime({ zeta: 0.6, omega: 2.5 })).toBeCloseTo(1.5708, 4);
    expect([1, 1.2].map((zeta) => [overshoot(zeta), peakTime({ zeta, omega: 2 })])).toEqual([[0, null], [0, null]]);
  });

  it('tepe ve oturma süresi, sayısal çözümün kaydından okunanla aynıdır', () => {
    for (const zeta of ZETAS) {
      const samples = integrate({ zeta, omega: 2 }, 24);
      const top = samples.reduce((best, sample) => (sample[1] > best[1] ? sample : best));
      const last = samples.findLast(([, y]) => Math.abs(y - 1) > 0.02)!;
      expect(settlingTime({ zeta, omega: 2 }), `${zeta}`).toBeGreaterThan(last[0]);
      expect(settlingTime({ zeta, omega: 2 }) - last[0], `${zeta}`).toBeLessThan(0.0011);
      expect(1 + overshoot(zeta), `${zeta}`).toBeCloseTo(Math.max(1, top[1]), 6);
      if (zeta < 1) expect(Math.abs(peakTime({ zeta, omega: 2 })! - top[0]), `${zeta}`).toBeLessThan(0.02);
    }
    // ωₙ = 2 rad/s: hafif sönüm de aşırı sönüm de geciktirir.
    expect([0.2, 0.7, 1.5].map((zeta) => Math.round(10 * settlingTime({ zeta, omega: 2 })) / 10)).toEqual([9.8, 3, 5.3]);
  });

  it('ωₙ yalnızca zamanı ölçekler: iki katına çıkınca tepe aynı yükseklikte kalır, süreler yarılanır', () => {
    for (const zeta of ZETAS) {
      const [slow, fast] = [{ zeta, omega: 1.3 }, { zeta, omega: 2.6 }];
      for (const t of [0.2, 1, 3.1, 7]) expect(stepAt(fast, t)).toBeCloseTo(stepAt(slow, 2 * t), 12);
      expect(settlingTime(fast)).toBeCloseTo(settlingTime(slow) / 2, 9);
      if (zeta < 1) {
        expect(peakTime(fast)).toBeCloseTo(peakTime(slow)! / 2, 12);
        expect(stepAt(fast, peakTime(fast)!)).toBeCloseTo(stepAt(slow, peakTime(slow)!), 12);
        expect(stepAt(fast, peakTime(fast)!) - 1).toBeCloseTo(overshoot(zeta), 12);
      }
    }
  });

  it('4/(ζωₙ) kabadır: ζ = 0,8 iken gerçek süreden %33 uzun, ζ = 1,5 iken %75 kısadır', () => {
    const rough = (zeta: number) => Math.round(100 * (4 / zeta / settlingTime({ zeta, omega: 1 }) - 1));
    expect([rough(0.8), rough(1.5)]).toEqual([33, -75]);
  });

  it('aralığın en sert köşesinde ivme 9 m/s²’yi, aşağı ivme 6,7 m/s²’yi geçmez', () => {
    let [up, down] = [0, 0];
    for (const zeta of [0.1, 0.5, 1, 1.5])
      for (const [, y, v] of integrate({ zeta, omega: 3 }, 6)) {
        const a = 9 * (1 - y) - 2 * zeta * 3 * v;
        up = Math.max(up, a);
        down = Math.min(down, a);
      }
    expect(up).toBeCloseTo(9, 9);
    expect(down).toBeCloseTo(-6.7, 2);
  });

  it('geçersiz girdiyi reddeder', () => {
    expect(() => stepAt({ zeta: 0.3, omega: 0 }, 1)).toThrow(RangeError);
    expect(() => stepAt({ zeta: 0.3, omega: 2 }, -1)).toThrow(RangeError);
    expect(() => stepAt({ zeta: -1, omega: 2 }, 1)).toThrow(RangeError);
    expect(() => overshoot(0)).toThrow(RangeError);
    expect(() => settlingTime({ zeta: Number.NaN, omega: 2 })).toThrow(RangeError);
  });
});

describe('ikinci mertebe tanımı', () => {
  it('kaydırıcı değerini aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(secondorderSim.normalize({ omega: 9, zeta: 0.52 })).toEqual({ omega: 3, zeta: 0.5 });
    expect(secondorderSim.normalize({ omega: 1.609 }, { omega: 2, zeta: 1 })).toEqual({ omega: 1.6, zeta: 1 });
    expect(secondorderSim.normalize({ zeta: 'x' }, { omega: 2.5, zeta: 0.7 })).toEqual({ omega: 2.5, zeta: 0.7 });
    expect(secondorderSim.solve({ omega: 10, zeta: 0.6 }).peakTime).toBeCloseTo(Math.PI / 8, 9);
    expect(() => secondorderSim.solve({ omega: 'x' })).toThrow(TypeError);
  });

  it('gösteri ωₙ’yi iki katına çıkarınca aşım ve en yüksek nokta aynı, süreler yarıdır', () => {
    const [before, after] = [1, 2].map((omega) => secondorderSim.solve({ omega, zeta: 0.3 }));
    expect(before!.peak).toBeCloseTo(1.3723, 4);
    expect([after!.peak, after!.overshoot]).toEqual([before!.peak, before!.overshoot]);
    expect(Number(after!.peakTime) / Number(before!.peakTime)).toBeCloseTo(0.5, 12);
    expect(Number(after!.settling) / Number(before!.settling)).toBeCloseTo(0.5, 9);
  });
});
