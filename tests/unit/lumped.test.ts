import { describe, expect, it } from 'vitest';
import { biot, halfTime, sphereLength, sphereProfile, timeConstant } from '@/lib/physics/lumped';
import { HEAT_CAPACITY, LUMPED_RANGES, MEDIA, SPHERES, lumpedSim, parseLumpedParams, type LumpedParams } from '@/lib/sim/lumped.sim';
import type { SimParams } from '@/lib/sim/types';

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
const START: LumpedParams = { time: 0, medium: 'hava', d: 4 };
const solve = (patch: Partial<LumpedParams> = {}) => lumpedSim.solve({ ...START, ...patch }) as Record<string, number>;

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

describe('üç kürenin tanımı', () => {
  it('sabitler ve aralıklar; normalize adıma oturtur ve bozuk değeri onarır, hesap yolu kırpmaz', () => {
    expect([SPHERES.map(({ k }) => k), HEAT_CAPACITY, MEDIA]).toEqual([[400, 15, 0.5], 3.6e6, { hava: 10, uflenen: 50, su: 1000 }]);
    expect(LUMPED_RANGES).toEqual({ time: { min: 0, max: 2, step: 0.05 }, d: { min: 1, max: 10, step: 0.5 } });
    expect(lumpedSim.normalize({ time: 0.71, d: 99, medium: 'yag' }, { medium: 'su' })).toEqual({ time: 0.7, medium: 'su', d: 10 });
    expect(lumpedSim.normalize({ d: 'x' }, { ...START, d: 2.5 })).toEqual({ ...START, d: 2.5 });
    expect(parseLumpedParams({ d: 40, time: 5 })).toEqual({ time: 5, medium: 'hava', d: 40 });
    const wrong: SimParams[] = [{ d: 0 }, { time: -1 }, { time: 'x' }, { medium: 'yag' }];
    for (const bad of wrong) expect(() => parseLumpedParams(bad)).toThrow(TypeError);
  });

  it('Bi ve τ elle hesapla: Bi = h·D/(6k), τ = ρ·c·D/(6h)', () => {
    // [ortam, çap cm] → bakır, çelik, patates Bi'si; τ [s]. Ör. 10 × 0,04 / (6 × 0,5) = 0,1333; 3,6e6 × 0,04 / 60 = 2400 s
    const rows: Array<[LumpedParams['medium'], number, number[], number]> = [
      ['hava', 4, [0.0001667, 0.004444, 0.13333], 2400],
      ['uflenen', 4, [0.0008333, 0.022222, 0.66667], 480],
      ['su', 4, [0.0166667, 0.444444, 13.3333], 24],
      ['uflenen', 9, [0.001875, 0.05, 1.5], 1080],
    ];
    for (const [medium, d, bi, tau] of rows) {
      const q = solve({ medium, d, time: 0.5 });
      [q.cuBi, q.ssBi, q.poBi].forEach((value, i) => expect(value! / bi[i]!).toBeCloseTo(1, 3));
      expect([q.tauSec, q.tauMin, q.seconds, q.minutes]).toEqual([tau, tau / 60, tau / 2, tau / 120].map((value) => expect.closeTo(value, 9)));
      expect(q.lc).toBeCloseTo((d * 10) / 6, 9);
    }
    // Ortam kontrolünün görünen ipucu: h değerleri ve "h büyüdükçe τ kısalır".
    const medium = lumpedSim.params.find(({ id }) => id === 'medium')!;
    expect(medium.hint!.replace(/\s/g, ' ')).toBe('Hepsi 20 °C. Yüzeydeki h sırayla 10, 50 ve 1000 W/(m²·K). h büyüdükçe τ, yani zaman sabiti kısalır.');
    expect(medium.kind === 'choice' && medium.options.map(({ value }) => solve({ medium: value as LumpedParams['medium'] }).tauSec)).toEqual([2400, 480, 24].map((tau) => expect.closeTo(tau, 9)));
    // 3 cm'lik patates durgun havada tam sınırdadır: 0,1'in altında sayılmaz.
    expect(solve({ d: 3 }).poBi).toBe(0.1);
  });

  it('hazır durumların merkez ve yüzey sıcaklıkları (betikle ve sonlu hacimle ayrıca hesaplanmış)', () => {
    const rows: Array<[Partial<LumpedParams>, number[]]> = [
      [{ time: 0 }, [80, 80, 80, 80, 80, 80]],
      [{ time: 0.5 }, [56.4, 56.4, 56.6, 56.3, 62.2, 54.8]],
      [{ time: 0.7 }, [49.8, 49.8, 50, 49.8, 55.1, 49]],
      [{ time: 0.5, medium: 'su' }, [57.1, 56.2, 73.1, 51.1, 80, 31.4]],
      [{ time: 2, medium: 'su' }, [28.4, 28.2, 37.3, 29.6, 80, 25.2]],
    ];
    for (const [patch, expected] of rows) {
      const q = solve(patch);
      const found = [q.cuCenter, q.cuSurface, q.ssCenter, q.ssSurface, q.poCenter, q.poSurface];
      expected.forEach((value, i) => expect(Math.abs(found[i]! - value), `${JSON.stringify(patch)} ${i}`).toBeLessThan(0.06));
      for (const [i, { k }] of SPHERES.entries()) {
        if (!patch.time) continue;
        const { center } = shells((MEDIA[patch.medium ?? 'hava'] * 0.04) / 6 / k, patch.time);
        expect(20 + 60 * center).toBeCloseTo(found[2 * i]!, 1);
      }
    }
  });

  it('merkezin farkının yarıya inme süresi: havada dakikalar yakın, suda bakır hızlanır, patates hızlanmaz', () => {
    const [air, water] = [solve(), solve({ medium: 'su' })];
    const half = (q: Record<string, number>) => ['cu', 'ss', 'po'].map((id) => q[`${id}HalfMin`]!);
    expect(half(air).map((v) => v.toFixed(1))).toEqual(['27.7', '28.0', '34.8']);
    // Suda, saniye olarak
    expect(half(water).map((v) => (60 * v).toFixed(0))).toEqual(['17', '31', '420']);
    // h 100 katına çıkınca
    expect(half(air).map((v, i) => Math.round(v / half(water)[i]!))).toEqual([97, 54, 5]);
  });
});
