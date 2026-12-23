import { describe, expect, it } from 'vitest';
import { biot, halfTime, sphereLength, sphereProfile, timeConstant } from '@/lib/physics/lumped';

/**
 * İkinci yol: kürenin ısı denklemi `n` kabukta sonlu hacimle ve örtük adımlarla çözülür; seriyi, köklerini ve katsayılarını
 * kullanmaz. Boyutsuz: R = 1, süre Fourier sayısıdır, yüzeyde −dθ/dρ = 3·Bi·θ. İki adım boyundan Richardson ile iyileştirilir.
 */
function shells(bi: number, x: number, n = 160, steps = 400): { center: number; surface: number } {
  const run = (count: number): [number, number] => {
    const dt = x / (9 * bi) / count;
    const volume = Array.from({ length: n }, (_, i) => (((i + 1) / n) ** 3 - (i / n) ** 3) / 3);
    const link = Array.from({ length: n + 1 }, (_, i) => (i === n ? 1 / (0.5 / n + 1 / (3 * bi)) : (i / n) ** 2 * n));
    const t = volume.map(() => 1);
    for (let step = 0; step < count; step++) {
      // Üç köşegenli sistem: Thomas algoritması
      const b = volume.map((v, i) => v + dt * (link[i]! + link[i + 1]!));
      const d = volume.map((v, i) => v * t[i]!);
      for (let i = 1; i < n; i++) {
        const m = (-dt * link[i]!) / b[i - 1]!;
        b[i] = b[i]! + m * dt * link[i]!;
        d[i] = d[i]! - m * d[i - 1]!;
      }
      t[n - 1] = d[n - 1]! / b[n - 1]!;
      for (let i = n - 2; i >= 0; i--) t[i] = (d[i]! + dt * link[i + 1]! * t[i + 1]!) / b[i]!;
    }
    // Yüzey sıcaklığı, yüzeyden çıkan akıdan
    return [t[0]!, (link[n]! * t[n - 1]!) / (3 * bi)];
  };
  const [coarse, fine] = [run(steps), run(2 * steps)];
  return { center: 2 * fine[0] - coarse[0], surface: 2 * fine[1] - coarse[1] };
}

describe('soğuyan kürenin seri çözümü', () => {
  it('sonlu hacim çözümüyle aynı merkez ve yüzey sıcaklığını verir', () => {
    for (const [bi, x] of [[0.0833, 0.3], [0.1333, 0.7], [0.4444, 0.5], [1.111, 1], [3.333, 2], [13.33, 0.5]] as const) {
      const [at, found] = [sphereProfile(bi, x), shells(bi, x)];
      expect(at(0), `merkez ${bi}, ${x}`).toBeCloseTo(found.center, 3);
      expect(at(1), `yüzey ${bi}, ${x}`).toBeCloseTo(found.surface, 3);
    }
  });

  it('enerji dengesi: ortalama sıcaklık, yüzeyden çıkan ısı kadar azalır (dθ_ort/dx = −θ_yüzey)', () => {
    /** Hacim ortalaması: 3∫θρ²dρ, Simpson */
    const mean = (bi: number, x: number) => {
      const at = sphereProfile(bi, x);
      const n = 400;
      return Array.from({ length: n + 1 }, (_, i) => at(i / n) * (i / n) ** 2 * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2)).reduce((a, b) => a + b) / n;
    };
    for (const bi of [1e-4, 0.02, 0.1, 0.5, 5, 33]) {
      for (const x of [0.2, 0.7, 1.5]) {
        const step = 1e-3;
        const slope = (mean(bi, x + step) - mean(bi, x - step)) / (2 * step);
        expect(slope, `Bi ${bi}, x ${x}`).toBeCloseTo(-sphereProfile(bi, x)(1), 4);
      }
    }
  });

  it('sınırlar: başta her yer θ = 1; Bi sıfıra giderken e^(−x); merkez en sıcak yerdir ve hiç ısınmaz', () => {
    expect([0, 0.5, 1].map(sphereProfile(2, 0))).toEqual([1, 1, 1]);
    for (const x of [0.1, 1, 3]) for (const rho of [0, 0.7, 1]) expect(sphereProfile(1e-5, x)(rho)).toBeCloseTo(Math.exp(-x), 4);
    const rising: string[] = [];
    for (const bi of [0.00004, 0.1, 1, 33.4]) {
      let before = 1;
      for (let i = 1; i <= 40; i++) {
        const at = sphereProfile(bi, i * 0.05);
        for (let r = 0; r < 50; r++) if (at((r + 1) / 50) > at(r / 50) + 1e-12) rising.push(`${bi} ${i} ${r}`);
        if (at(0) > before + 1e-12 || at(1) < 0) rising.push(`${bi} ${i}`);
        before = at(0);
      }
    }
    expect(rising).toEqual([]);
  });

  it('Bi = 0,1 iken merkez ile yüzey arasındaki fark, başlangıç farkının en çok %12,3’üdür', () => {
    const drops = Array.from({ length: 300 }, (_, i) => sphereProfile(0.1, (i + 1) / 100)).map((at) => at(0) - at(1));
    expect(Math.max(...drops)).toBeCloseTo(0.123, 3);
  });

  it('yarıya inme süresi: Bi küçükken ln 2; h iki katına çıkınca küçük Bi’de yarıya, büyük Bi’de biraz iner', () => {
    expect(halfTime(1e-5)).toBeCloseTo(Math.LN2, 4);
    for (const bi of [0.01, 0.5, 13]) expect(shells(bi, halfTime(bi)).center).toBeCloseTo(0.5, 3);
    const doubled = (bi: number) => halfTime(2 * bi) / 2 / halfTime(bi);
    expect([0.001, 0.01, 8].map((bi) => Number(doubled(bi).toFixed(2)))).toEqual([0.5, 0.51, 0.96]);
  });

  it('anlamsız girdiyi reddeder', () => {
    expect(() => sphereLength(0)).toThrow(RangeError);
    expect(() => biot(10, 0.01, 0)).toThrow(RangeError);
    expect(() => timeConstant(3.6e6, 0.01, Number.NaN)).toThrow(RangeError);
    expect(() => sphereProfile(0, 1)).toThrow(RangeError);
    expect(() => sphereProfile(1, -0.1)).toThrow(RangeError);
  });
});
