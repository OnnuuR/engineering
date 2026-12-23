import { describe, expect, it } from 'vitest';
import {
  bareResponseAt,
  doublingTimeOf,
  envelopeAt,
  periodOf,
  responseAt,
  reversedStart,
  settlingTimeOf,
  timeConstantOf,
  zeroOf,
  type PoleZero,
} from '@/lib/physics/splane';
import { splaneSim } from '@/lib/sim/splane.sim';

const at = (sigma: number, omega: number, inverse = 0): PoleZero => ({ sigma, omega, inverse });

/**
 * Kapalı çözümden habersiz: durum uzayında RK4. x₁′ = x₂, x₂′ = 1 − ωₙ²x₁ + 2σx₂ ve y = ωₙ²(x₁ − x₂/z); G(s)'nin pay ve
 * paydasından doğrudan yazılır, türev almaz. `[t, y]` örnekleri
 */
function integrate({ sigma, omega, inverse }: PoleZero, until: number, h = 0.001): Array<readonly [number, number]> {
  const square = sigma * sigma + omega * omega;
  const force = (x: number, v: number) => 1 - square * x + 2 * sigma * v;
  const out: Array<readonly [number, number]> = [[0, 0]];
  let [x, v] = [0, 0];
  for (let n = 1; n <= Math.round(until / h); n++) {
    const [a, b] = [v, force(x, v)];
    const [c, d] = [v + (h / 2) * b, force(x + (h / 2) * a, v + (h / 2) * b)];
    const [e, f] = [v + (h / 2) * d, force(x + (h / 2) * c, v + (h / 2) * d)];
    const [g, k] = [v + h * f, force(x + h * e, v + h * f)];
    x += (h / 6) * (a + 2 * c + 2 * e + g);
    v += (h / 6) * (b + 2 * d + 2 * f + k);
    out.push([n * h, square * (x - inverse * v)]);
  }
  return out;
}

const steps = (min: number, max: number, step: number) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const SIGMAS = steps(-3, 0.5, 0.25);
const OMEGAS = steps(1.5, 4, 0.25);
const INVERSES = steps(-0.5, 0.5, 0.1);
const GRID = SIGMAS.flatMap((sigma) => OMEGAS.flatMap((omega) => INVERSES.map((inverse) => at(sigma, omega, inverse))));

describe('kutup çifti ve sıfır', () => {
  it('kapalı çözüm, pay ile paydadan yazılan denklemin sayısal çözümüyle aynıdır; eksende ve sağında da', () => {
    for (const p of [at(-1, 3, -0.5), at(-1, 3, 0.5), at(-1, 3), at(-3, 1.5, 0.4), at(-0.25, 4, -0.3), at(0, 2, 0.5), at(0.25, 2), at(0.5, 4, -0.5)]) {
      const samples = integrate(p, 6);
      for (const n of [0, 60, 262, 416, 1500, 6000]) {
        const [t, y] = samples[n]!;
        expect(responseAt(p, t), `${JSON.stringify(p)} t=${t}`).toBeCloseTo(y, 7);
      }
    }
  });

  it('kutup paydayı, sıfır payı sıfır yapar: ωₙ²(1 − s/z) ve (s − σ)² + ω_d²', () => {
    // Elle, karmaşık sayılarla: s = σ + jω_d için (s − σ)² = (jω_d)² = −ω_d²
    for (const { sigma, omega, inverse } of [at(-1, 3, -0.5), at(0.25, 2, 0.4), at(-2, 4, 0.5)]) {
      const [re, im] = [sigma - sigma, omega];
      expect([re * re - im * im + omega * omega, 2 * re * im]).toEqual([0, 0]);
      expect(1 - zeroOf({ sigma, omega, inverse })! * inverse).toBeCloseTo(0, 12);
    }
    expect(zeroOf(at(-1, 3))).toBeNull();
  });

  it('elle: gösteri sonunda dip 0,26 s’de −0,63; açılışta tepe 1,84, sonda 1,57; en büyük fark 2,09', () => {
    const [open, end] = [at(-1, 3, -0.5), at(-1, 3, 0.5)];
    // y = 1 − e^(−t)(cos 3t + 2 sin 3t), eğimi 5e^(−t)(sin 3t − cos 3t): tan 3t = 1, yani t = π/12
    const dip = reversedStart(end)!;
    expect(dip.time).toBeCloseTo(Math.PI / 12, 9);
    expect(dip.depth).toBeCloseTo(Math.exp(-Math.PI / 12) * (3 / Math.SQRT2) - 1, 9);
    expect([dip.time, dip.depth].map((v) => Math.round(100 * v) / 100)).toEqual([0.26, 0.63]);
    const top = (p: PoleZero) => Math.max(...integrate(p, 8).map(([, y]) => y));
    expect([top(open), top(end), top(at(-1, 3))].map((v) => Math.round(100 * v) / 100)).toEqual([1.84, 1.57, 1.35]);
    const gaps = steps(0, 6, 0.001).map((t) => Math.abs(responseAt(open, t) - responseAt(end, t)));
    expect(Math.max(...gaps)).toBeCloseTo(2.085, 3);
    expect(reversedStart(open)).toBeNull();
    expect(reversedStart(at(-1, 3))).toBeNull();
  });

  it('sıfır son değeri ve zarfın üssünü değiştirmez; yalnızca eğrinin biçimini ve zarfın baştaki boyunu değiştirir', () => {
    for (const [sigma, omega] of [[-1, 3], [-3, 1.5], [-0.25, 4], [0.25, 2]] as const) {
      const shapes = new Set<string>();
      for (const inverse of INVERSES) {
        const p = at(sigma, omega, inverse);
        // Zarf her saniye e^σ ile çarpılır; sıfırın yeri bu orana girmez.
        for (const t of [0, 1.3, 4]) expect(envelopeAt(p, t + 1) / envelopeAt(p, t), JSON.stringify(p)).toBeCloseTo(Math.exp(sigma), 12);
        if (sigma < 0) expect(responseAt(p, 60 / -sigma), JSON.stringify(p)).toBeCloseTo(1, 12);
        shapes.add(responseAt(p, 0.4).toFixed(3));
      }
      expect(shapes.size).toBe(INVERSES.length);
    }
  });

  it('ζ aynıysa sıfırsız aşım aynıdır: −1 ± j2 ve −1,5 ± j3 ikisi de %20,8', () => {
    // Elle: e^(σπ/ω_d) = e^(−π/2)
    for (const [sigma, omega] of [[-1, 2], [-1.5, 3], [-2, 4]] as const) {
      const top = Math.max(...steps(0, 6, 0.001).map((t) => bareResponseAt(at(sigma, omega, 0.5), t)));
      expect(top - 1).toBeCloseTo(Math.exp(-Math.PI / 2), 5);
      expect(Math.round(1000 * (top - 1)) / 10).toBe(20.8);
    }
  });

  it('ızgaranın her durumunda: eğri zarfın içindedir, kararlıysa grafiğin (−1,3 ile 3,3) içinde kalır, kararsızsa dışına çıkar', () => {
    const failures: string[] = [];
    let stable = 0;
    for (const p of GRID) {
      const curve = steps(0, 6, 0.02).map((t) => [t, responseAt(p, t)] as const);
      const [low, high] = [Math.min(...curve.map(([, y]) => y)), Math.max(...curve.map(([, y]) => y))];
      if (curve.some(([t, y]) => Math.abs(y - 1) > envelopeAt(p, t) + 1e-9)) failures.push(`${JSON.stringify(p)} zarfın dışında`);
      const inside = low >= -1.3 && high <= 3.3;
      if (p.sigma <= 0 !== inside) failures.push(`${JSON.stringify(p)} ${low.toFixed(2)}..${high.toFixed(2)}`);
      if (p.sigma < 0) stable += 1;
    }
    expect(failures.slice(0, 5)).toEqual([]);
    expect([GRID.length, stable]).toEqual([15 * 11 * 11, 12 * 11 * 11]);
  });

  it('ızgarada ilk hareket yalnızca sıfır sağdayken aşağıdır; dibi eğriden okunanla aynı, sıfır uzaklaştıkça küçülür', () => {
    const failures: string[] = [];
    for (const p of GRID) {
      const start = reversedStart(p);
      const first = responseAt(p, 0.005);
      if (first < 0 !== p.inverse > 0 || (start === null) !== p.inverse <= 0) failures.push(`${JSON.stringify(p)} ilk hareket ${first}`);
      if (!start) continue;
      // İlk dibe kadar eğri hep iner, hemen sonra çıkar.
      const near = [-0.004, -0.002, 0, 0.002, 0.004].map((d) => responseAt(p, start.time + d));
      if (near.some((y) => y < near[2]! - 1e-9) || Math.abs(near[2]! + start.depth) > 1e-9) failures.push(`${JSON.stringify(p)} dip`);
      if (p.inverse < 0.5 && reversedStart({ ...p, inverse: p.inverse + 0.1 })!.depth <= start.depth) failures.push(`${JSON.stringify(p)} uzaklaşınca küçülmüyor`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('oturma süresi sayısal çözümün banda son girişidir; kararsızken yoktur', () => {
    const failures: string[] = [];
    for (const p of [at(-1, 2), at(-2, 2), at(-1, 4), at(-1, 3, -0.5), at(-1, 3, 0.5), at(-3, 1.5, 0.3), at(-3, 4, -0.1), at(-0.25, 4, 0.5), at(-2.25, 3, 0.5)]) {
      const last = integrate(p, 24).findLast(([, y]) => Math.abs(y - 1) > 0.02)!;
      const settling = settlingTimeOf(p)!;
      if (!(settling > last[0] && settling - last[0] < 0.0011)) failures.push(`${JSON.stringify(p)} ${settling} ${last[0]}`);
    }
    expect(failures).toEqual([]);
    expect([at(-1, 2), at(-2, 2), at(-1, 4)].map((p) => Math.round(10 * settlingTimeOf(p)!) / 10)).toEqual([3.7, 2.1, 3.4]);
    expect([0, 0.25].map((sigma) => settlingTimeOf(at(sigma, 2)))).toEqual([null, null]);
  });

  it('zaman sabiti yalnızca yatay, periyot yalnızca düşey yerden gelir; +0,25’te zarf 2,8 s’de iki katına çıkar', () => {
    for (const omega of OMEGAS) expect([timeConstantOf(at(-2, omega, 0.3)), timeConstantOf(at(-1, omega))]).toEqual([0.5, 1]);
    for (const sigma of SIGMAS) expect([periodOf(at(sigma, 2)), periodOf(at(sigma, 4, -0.5))].map((t) => Math.round(100 * t) / 100)).toEqual([3.14, 1.57]);
    const growing = at(0.25, 2);
    expect(doublingTimeOf(growing)).toBeCloseTo(2.7726, 4);
    expect(envelopeAt(growing, 1 + doublingTimeOf(growing)!) / envelopeAt(growing, 1)).toBeCloseTo(2, 12);
    expect([timeConstantOf(growing), timeConstantOf(at(0, 2)), doublingTimeOf(at(0, 2)), doublingTimeOf(at(-1, 2))]).toEqual([null, null, null, null]);
  });

  it('geçersiz girdiyi reddeder', () => {
    expect(() => responseAt(at(-1, 0), 1)).toThrow(RangeError);
    expect(() => responseAt(at(-1, 3), -1)).toThrow(RangeError);
    expect(() => settlingTimeOf(at(Number.NaN, 3))).toThrow(RangeError);
    expect(() => reversedStart(at(-1, 3, Number.POSITIVE_INFINITY))).toThrow(RangeError);
  });
});

describe('s düzlemi tanımı', () => {
  it('kaydırıcı değerini aralığa ve adıma oturtur, ortası tam sıfırdır; hesap yolu kırpmaz', () => {
    expect(splaneSim.normalize({ sigma: -9, omega: 9, inverse: 3 })).toEqual({ sigma: -3, omega: 4, inverse: 0.5 });
    expect(splaneSim.normalize({ sigma: -1.1, omega: 2.4 }, { sigma: 0, omega: 2, inverse: 0.1 })).toEqual({ sigma: -1, omega: 2.5, inverse: 0.1 });
    expect(splaneSim.normalize({ inverse: 0.004, sigma: 'x' }, { sigma: -2, omega: 2, inverse: 0.1 })).toEqual({ sigma: -2, omega: 2, inverse: 0 });
    expect(splaneSim.solve({ sigma: -5, omega: 6, inverse: 1 }).tau).toBeCloseTo(0.2, 12);
    expect(() => splaneSim.solve({ omega: 'x' })).toThrow(TypeError);
  });

  it('gösteri yalnızca sıfırı taşır: kutuplara bağlı okumalar ve son değer aynı kalır, ilk hareket döner', () => {
    const [before, after] = [-0.5, 0.5].map((inverse) => splaneSim.solve({ sigma: -1, omega: 3, inverse }));
    for (const id of ['tau', 'period', 'final', 'unstable']) expect(after![id], id).toBe(before![id]);
    expect([before!.zero, after!.zero, before!.dip]).toEqual([-2, 2, 0]);
    expect(after!.dip).toBeCloseTo(0.633, 3);
  });

  it('eksende ve sağında geçersizdir: zaman sabiti, oturma süresi ve son değer yoktur; periyot ve ilk hareket kalır', () => {
    for (const sigma of [0, 0.25]) {
      const q = splaneSim.solve({ sigma, omega: 2, inverse: 0.5 });
      expect([q.tau, q.settling, q.final, q.unstable]).toEqual([Number.NaN, Number.NaN, Number.NaN, true]);
      expect(q.period).toBeCloseTo(Math.PI, 12);
      expect(q.dip).toBeGreaterThan(0.3);
    }
    expect(splaneSim.solve({ sigma: 0, omega: 2, inverse: 0 }).doubling).toBeNaN();
    expect(splaneSim.solve({ sigma: 0, omega: 2, inverse: 0 }).zero).toBeNaN();
  });

  it('kaydırıcılar işareti değil yanı söyler', () => {
    const spoken = (id: string, value: number) => {
      const param = splaneSim.params.find((entry) => entry.id === id)!;
      return param.kind === 'number' ? param.valueText?.(value).replace(/\s/g, ' ') : undefined;
    };
    expect([-1, 0, 0.25].map((value) => spoken('sigma', value))).toEqual(['düşey eksenin 1,00 rad/s solunda', 'tam düşey eksende', 'düşey eksenin 0,25 rad/s sağında']);
    expect([-0.5, 0, 0.5].map((value) => spoken('inverse', value))).toEqual(['sıfır düşey eksenin 2,00 rad/s solunda', 'sıfır yok', 'sıfır düşey eksenin 2,00 rad/s sağında']);
    // Hangi ucun ○'yı hangi yana koyduğunu görünür biçimde yalnızca ipucu söyler: sayıları aralığın uçlarından hesaplanır.
    const { min, max } = splaneSim.range('inverse', {});
    const [left, right] = [min, max].map((inverse) => zeroOf(at(-1, 3, inverse))!);
    expect(zeroOf(at(-1, 3, (min + max) / 2))).toBeNull();
    expect(splaneSim.params.find(({ id }) => id === 'inverse')!.hint!.replace(/\s/g, ' ')).toBe(
      `Ortada (${(min + max) / 2}) sıfır yoktur. Uçlarda ○ düşey eksene en yakındır: sol uçta −${-left!}, sağ uçta +${right} rad/s.`,
    );
  });
});
