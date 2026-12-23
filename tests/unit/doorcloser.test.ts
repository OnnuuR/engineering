import { describe, expect, it } from 'vitest';
import {
  angleAt, closingTime, criticalDamping, dampedAngular, dampingFromPeaks, overswing, peakRatio, peaksOf, regimeOf, shapeAt, swingTime, type Door,
} from '@/lib/physics/doorcloser';
import { DOORCLOSER_RANGES, doorcloserSim, parseDoorcloserParams } from '@/lib/sim/doorcloser.sim';

const steps = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const ZETAS = steps(DOORCLOSER_RANGES.zeta);
const WNS = steps(DOORCLOSER_RANGES.wn);
const H = 1e-3;

/**
 * İkinci yol: J·θ″ = −kθ − cθ′ denklemi fiziksel büyüklüklerle (J = 5,4 kg·m²) RK4 ile izlenir. Kapalı çözüm, ζ'nın üç
 * hâli ve tepe formülleri burada kullanılmaz. `v0` ilk açısal hızdır [°/s].
 */
function integrate({ zeta, wn }: Door, until: number, v0 = 0): number[] {
  const inertia = 5.4;
  const k = inertia * wn * wn;
  const c = zeta * 2 * Math.sqrt(k * inertia);
  const accel = (theta: number, v: number) => (-k * theta - c * v) / inertia;
  let [theta, v] = [90, v0];
  const track = [theta];
  for (let i = 0; i < Math.round(until / H); i++) {
    const a1 = accel(theta, v);
    const [v2, a2] = [v + (H / 2) * a1, accel(theta + (H / 2) * v, v + (H / 2) * a1)];
    const [v3, a3] = [v + (H / 2) * a2, accel(theta + (H / 2) * v2, v + (H / 2) * a2)];
    const [v4, a4] = [v + H * a3, accel(theta + H * v3, v + H * a3)];
    theta += (H / 6) * (v + 2 * v2 + 2 * v3 + v4);
    v += (H / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    track.push(theta);
  }
  return track;
}
/** İzden: ±5° bandına son giriş anı */
const lastEntry = (track: number[]): number => {
  for (let i = track.length - 1; i > 0; i--) if (Math.abs(track[i - 1]!) > 5 && Math.abs(track[i]!) <= 5) return i * H;
  throw new Error('kapı bu sürede banda girmedi');
};

describe('sönümlü kapı modeli', () => {
  it('kapalı çözüm hareket denkleminin sayısal çözümüdür: üç rejimde, her anda', () => {
    for (const zeta of [0.1, 0.2, 0.5, 0.9, 1, 1.02, 1.5, 3]) {
      for (const wn of [1, 2, 3]) {
        const track = integrate({ zeta, wn }, 10);
        for (let i = 0; i <= 10_000; i += 250) expect(Math.abs(angleAt({ zeta, wn }, i * H) - track[i]!), `ζ ${zeta} ωₙ ${wn} t ${i * H}`).toBeLessThan(1e-6);
      }
    }
  });

  it('kapanma süresi, taşma ve tepeler sayısal izden okunanlarla aynıdır', () => {
    for (const [zeta, until] of [[0.1, 16], [0.2, 10], [0.3, 10], [0.5, 10], [0.66, 6], [0.68, 6], [0.8, 6], [0.98, 6], [1, 6], [1.2, 6], [2, 8], [3, 10]] as const) {
      const door = { zeta, wn: 2 };
      const track = integrate(door, until);
      expect(Math.abs(closingTime(door) - lastEntry(track)), `ζ ${zeta} kapanma`).toBeLessThan(1.5 * H);
      expect(overswing(zeta), `ζ ${zeta} taşma`).toBeCloseTo(Math.max(0, -Math.min(...track)), 3);
      const tops = track.flatMap((theta, i) => (i > 0 && i < track.length - 1 && theta > track[i - 1]! && theta >= track[i + 1]! && theta > 0.01 ? [{ t: i * H, theta }] : []));
      const upper = peaksOf(door, until).filter(({ angle }) => angle > 0.01);
      expect(tops, `ζ ${zeta} tepeler`).toHaveLength(upper.length);
      upper.forEach(({ t, angle }, i) => {
        expect(Math.abs(t - tops[i]!.t)).toBeLessThan(1.5 * H);
        expect(angle).toBeCloseTo(tops[i]!.theta, 3);
        // Aynı yandaki her tepe öncekinin aynı oranıdır; araları eşittir.
        expect(tops[i]!.theta / (i === 0 ? 90 : tops[i - 1]!.theta)).toBeCloseTo(peakRatio(zeta)!, 3);
        expect(tops[i]!.t - (i === 0 ? 0 : tops[i - 1]!.t)).toBeCloseTo(swingTime(door)!, 2);
      });
    }
  });

  it('ζ ≥ 1: kapı öbür yana hiç geçmez, açıklık hep azalır ve her anda ζ ile artar; ζ < 1: geçer', () => {
    const failures: string[] = [];
    const over = ZETAS.filter((zeta) => zeta >= 1);
    for (let s = 0.1; s <= 30; s += 0.1) {
      for (const [i, zeta] of over.entries()) {
        const here = shapeAt(zeta, s);
        if (here <= 0) failures.push(`ζ ${zeta} s ${s}: geçti`);
        if (here >= shapeAt(zeta, s - 0.1)) failures.push(`ζ ${zeta} s ${s}: azalmadı`);
        if (i > 0 && here <= shapeAt(over[i - 1]!, s)) failures.push(`ζ ${zeta} s ${s}: ζ ile artmadı`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
    for (const zeta of ZETAS) {
      // Öbür yandaki tepe, eğrinin kendisinden
      const bottom = zeta < 1 ? 90 * shapeAt(zeta, Math.PI / Math.sqrt(1 - zeta * zeta)) : 0;
      expect(overswing(zeta), `ζ ${zeta}`).toBeCloseTo(-bottom, 9);
      expect(overswing(zeta) > 0, `ζ ${zeta}`).toBe(zeta < 1);
      expect(regimeOf(zeta)).toBe(zeta < 1 ? 'under' : zeta > 1 ? 'over' : 'critical');
    }
  });

  it('öbür yana geçmeyenlerin en çabuk kapananı ζ = 1; bandın içinde kalmaya en çabuk giren ise ζ = 0,68', () => {
    const seconds = new Map(ZETAS.map((zeta) => [zeta, closingTime({ zeta, wn: 2 })]));
    const crossing = ZETAS.filter((zeta) => zeta >= 1);
    crossing.slice(1).forEach((zeta, i) => expect(seconds.get(zeta)!).toBeGreaterThan(seconds.get(crossing[i]!)!));
    expect([...seconds].reduce((best, entry) => (entry[1] < best[1] ? entry : best))[0]).toBe(0.68);
    expect(ZETAS.filter((zeta) => seconds.get(zeta)! < seconds.get(1)!)).toEqual(steps({ min: 0.68, max: 0.98, step: 0.02 }));
    expect(overswing(0.68)).toBeLessThan(5);
    expect(overswing(0.66)).toBeGreaterThan(5);
  });

  it('ωₙ yalnızca zamanı ölçekler: bütün süreler ωₙ ile ters orantılı, taşma ve oran ondan bağımsız', () => {
    for (const zeta of [0.1, 0.4, 0.7, 1, 1.6, 3]) {
      const base = closingTime({ zeta, wn: 1 });
      for (const wn of WNS) {
        expect(closingTime({ zeta, wn }) * wn).toBeCloseTo(base, 9);
        for (const t of [0.3, 1.7, 4]) expect(angleAt({ zeta, wn }, t)).toBeCloseTo(angleAt({ zeta, wn: 1 }, wn * t), 9);
        if (zeta < 1) expect(swingTime({ zeta, wn })! * wn).toBeCloseTo(swingTime({ zeta, wn: 1 })!, 9);
      }
    }
    // Hafif sönüm tempoyu neredeyse değiştirmez: ζ = 0,1'de %0,5.
    expect(100 * (1 - dampedAngular({ zeta: 0.1, wn: 2 })! / 2)).toBeCloseTo(0.501, 3);
    expect([dampedAngular({ zeta: 1, wn: 2 }), swingTime({ zeta: 2, wn: 2 }), peakRatio(1)]).toEqual([null, null, null]);
  });

  it('tepelerin oranından sönüm oranı geri bulunur; kritik sönüm 2√(kJ)', () => {
    for (const zeta of ZETAS.filter((value) => value < 0.98)) expect(dampingFromPeaks(peakRatio(zeta)!)).toBeCloseTo(zeta, 9);
    expect(-Math.log(peakRatio(0.1)!)).toBeCloseTo(0.631, 3);
    expect(criticalDamping(21.6, 5.4)).toBeCloseTo(21.6, 9);
  });

  it('itilerek bırakılan kapı sınırda: kritik sönümde ancak kapanma yönünde ωₙθ₀ = 180°/s\'den hızlı itilirse geçer', () => {
    // Sınırın hemen üstünde geçiş çok geç ve çok küçüktür: işaret aranır, büyüklük değil.
    const crosses = (v0: number) => Math.min(...integrate({ zeta: 1, wn: 2 }, 12, v0)) < -1e-9;
    expect([0, -170, -179, -190, -270].map(crosses)).toEqual([false, false, false, true, true]);
  });

  it('elle hesaplanan durumlar', () => {
    const angles = (zeta: number, times: number[]) => times.map((t) => Math.round(angleAt({ zeta, wn: 2 }, t)));
    // ζ = 1, t = 1: 90·3·e⁻² = 36,5. ζ = 3, t = 5: 90·1,0303·e^(−0,3431 × 5) = 16,7.
    expect(angles(1, [0, 0.5, 1, 1.5, 2, 2.5])).toEqual([90, 66, 37, 18, 8, 4]);
    expect(angles(3, [0, 0.5, 1, 1.5, 2, 2.5, 5])).toEqual([90, 78, 66, 55, 47, 39, 17]);
    expect(angles(0.2, [0, 0.5, 1, 1.5, 2, 3])).toEqual([90, 54, -11, -46, -35, 23]);
    expect([1, 3, 0.68, 0.7].map((zeta) => closingTime({ zeta, wn: 2 }).toFixed(2))).toEqual(['2.31', '8.51', '1.39', '1.43']);
    expect([0.1, 0.2, 0.5, 0.7, 0.9].map((zeta) => overswing(zeta).toFixed(1))).toEqual(['65.6', '47.4', '14.7', '4.1', '0.1']);
    expect([0.1, 0.2].map((zeta) => (100 * peakRatio(zeta)!).toFixed(0))).toEqual(['53', '28']);
  });

  it('anlamsız girdiyi reddeder', () => {
    expect(() => angleAt({ zeta: 0, wn: 2 }, 1)).toThrow(RangeError);
    expect(() => closingTime({ zeta: 1, wn: -1 })).toThrow(RangeError);
    expect(() => angleAt({ zeta: 1, wn: 2 }, -1)).toThrow(RangeError);
    expect(() => overswing(Number.NaN)).toThrow(RangeError);
  });
});

describe('sönümlü kapının tanımı', () => {
  it('aralıklar 0,1-3 ve 1-3 rad/s; normalize adıma oturtur, bozuk değer önceki değerle onarılır; hesap yolu kırpmaz', () => {
    expect(DOORCLOSER_RANGES).toEqual({ zeta: { min: 0.1, max: 3, step: 0.02 }, wn: { min: 1, max: 3, step: 0.1 } });
    expect(doorcloserSim.normalize({ zeta: 0.995, wn: 2.34 })).toEqual({ zeta: 1, wn: 2.3 });
    expect(doorcloserSim.normalize({ zeta: 9, wn: 0 })).toEqual({ zeta: 3, wn: 1 });
    expect(doorcloserSim.normalize({ zeta: 'x' }, { zeta: 0.68, wn: 1.4 })).toEqual({ zeta: 0.68, wn: 1.4 });
    expect(() => parseDoorcloserParams({ wn: 'x' })).toThrow(TypeError);
    expect(doorcloserSim.solve({ zeta: 5, wn: 4 }).zeta).toBe(5);
  });

  it('büyüklükler: gösteri sonu, açılış ve sınır; tepesi olmayan kapıda oran ve salınım süresi yoktur', () => {
    const at = (zeta: number) => {
      const q = doorcloserSim.solve({ zeta, wn: 2 }) as Record<string, number>;
      return ['over', 'ratio', 'swing', 'closing', 'critical', 'relative'].map((id) => Number(q[id]!.toFixed(2)));
    };
    expect(at(3)).toEqual([0, NaN, NaN, 8.51, 2.31, 3.69]);
    expect(at(0.2)).toEqual([47.4, 27.73, 3.21, 6.82, 2.31, 2.95]);
    expect(at(1)).toEqual([0, NaN, NaN, 2.31, 2.31, 1]);
  });
});
