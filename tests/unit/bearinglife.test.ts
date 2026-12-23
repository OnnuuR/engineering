import { describe, expect, it } from 'vitest';
import { BALL_EXPONENT, WEIBULL_SLOPE, hoursFor, ratingLife, revolutionsIn, survivorsAt } from '@/lib/physics/bearinglife';
import { BEARINGLIFE_RANGES, RATING, bearinglifeSim, parseBearinglifeParams } from '@/lib/sim/bearinglife.sim';
import type { SimParams } from '@/lib/sim/types';

const gridOf = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [LOADS, SPEEDS, TIMES] = [gridOf(BEARINGLIFE_RANGES.load), gridOf(BEARINGLIFE_RANGES.speed), gridOf(BEARINGLIFE_RANGES.elapsed)];
const solve = (load: number, speed: number, elapsed: number) =>
  bearinglifeSim.solve({ load, speed, elapsed }) as Record<'ratio' | 'life' | 'lifeHours' | 'turned' | 'failed' | 'running', number>;
/** Hesabın elle yazılmış karşılığı: beklenen yorulmuş sayısı, yuvarlanmamış */
const expectedFailed = (load: number, speed: number, elapsed: number) => {
  const hours = ((30 / load) * (30 / load) * (30 / load) * 1e6) / (60 * speed);
  return 100 - 100 * Math.exp(Math.log(0.9) * (elapsed / hours) * Math.sqrt(elapsed / hours));
};

describe('rulman ömrünün fiziği', () => {
  it('elle: C, L₁₀ ömrünü 1 milyon devir yapan yüktür; C = 35 kN, P = 7 kN, 1000 d/dk: 125 milyon devir, 2083 saat', () => {
    expect(ratingLife(30, 30)).toBe(1);
    expect(ratingLife(35, 7)).toBe(5 * 5 * 5);
    expect(hoursFor(125, 1000)).toBeCloseTo(125e6 / 60_000, 9);
    expect(hoursFor(125, 1000)).toBeCloseTo(2083.33, 2);
    // 1440 d/dk günde 24 × 60 × 1440 = 2.073.600 devir eder.
    expect(revolutionsIn(24, 1440)).toBeCloseTo(2.0736, 12);
  });

  it.each([
    // yük, hız, süre -> C/P, milyon devir, saat, dönülen milyon devir, yorulmuş
    [2.5, 1440, 20_000, 12, 1728, 20_000, 1728, 10],
    [5, 1440, 20_000, 6, 216, 2500, 1728, 91],
    [5, 1440, 2500, 6, 216, 2500, 216, 10],
    [2.5, 2880, 20_000, 12, 1728, 10_000, 3456, 26],
    [2.5, 2880, 10_000, 12, 1728, 10_000, 1728, 10],
    [10, 3000, 500, 3, 27, 150, 90, 47],
    [2, 600, 30_000, 15, 3375, 93_750, 1080, 2],
  ])('P %f kN, n %i d/dk, %i saat', (load, speed, elapsed, ratio, life, hours, turned, failed) => {
    const q = solve(load, speed, elapsed);
    expect([q.ratio, q.life, q.lifeHours, q.turned].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([ratio, life, hours, turned]);
    expect(Math.round(expectedFailed(load, speed, elapsed))).toBe(failed);
    expect([q.failed, q.running]).toEqual([failed, 100 - failed]);
  });

  it('küp: yük iki katına çıkınca ömür sekizde birine, üç katına çıkınca yirmi yedide birine iner', () => {
    expect(BALL_EXPONENT).toBe(3);
    for (const load of [1, 2.5, 4.3]) {
      expect(ratingLife(30, load) / ratingLife(30, 2 * load)).toBeCloseTo(2 * 2 * 2, 9);
      expect(ratingLife(30, load) / ratingLife(30, 3 * load)).toBeCloseTo(27, 9);
      // Ömrü iki katına çıkaran yük, küpü yarım olan orandır.
      expect(ratingLife(30, 0.793700526 * load) / ratingLife(30, load)).toBeCloseTo(2, 6);
    }
  });

  it('hız devir ömrünü değiştirmez, saatle ömrü ters orantılı kısaltır', () => {
    for (const load of LOADS) {
      const slow = solve(load, 600, 1000);
      for (const speed of SPEEDS) {
        const q = solve(load, speed, 1000);
        expect(q.life).toBe(slow.life);
        expect(q.lifeHours * speed).toBeCloseTo(slow.lifeHours * 600, 3);
        // İki yol aynı ömrü verir: saat, o hızda dönülen devre geri çevrilir.
        expect(revolutionsIn(q.lifeHours, speed)).toBeCloseTo(q.life, 6);
      }
    }
  });

  it('dağılım: L₁₀ anında pay eğimden bağımsız %10; ötesi eğime bağlı', () => {
    expect(WEIBULL_SLOPE).toBe(1.5);
    for (const slope of [1, 10 / 9, WEIBULL_SLOPE, 2]) {
      expect(survivorsAt(1, slope)).toBeCloseTo(0.9, 12);
      expect(survivorsAt(0, slope)).toBe(1);
    }
    const failedAt = (lives: number, slope: number) => Math.round(100 * (1 - survivorsAt(lives, slope)));
    expect([failedAt(8, 1.5), failedAt(8, 10 / 9)]).toEqual([91, 65]);
    // İkinci yol: %99'un ve yarının sağlam vardığı ömürler elle, (ln 0,99 / ln 0,9)^(2/3) ve (ln 0,5 / ln 0,9)^(2/3).
    expect(survivorsAt(Math.cbrt((0.01005034 / 0.10536052) ** 2))).toBeCloseTo(0.99, 6);
    expect(survivorsAt(Math.cbrt((0.69314718 / 0.10536052) ** 2))).toBeCloseTo(0.5, 6);
  });

  it('bütün ızgarada: yük, hız ya da süre artınca yorulmuş sayısı azalmaz; L₁₀ aşılınca en az 10, aşılmadan en çok 10', () => {
    const wrong: string[] = [];
    const pick = (list: number[], every: number) => list.filter((_, i) => i % every === 0 || i === list.length - 1);
    for (const load of pick(LOADS, 4)) for (const speed of pick(SPEEDS, 4)) for (const elapsed of pick(TIMES, 5)) {
      const q = solve(load, speed, elapsed);
      const where = `${load} ${speed} ${elapsed}`;
      if (q.failed !== Math.round(expectedFailed(load, speed, elapsed))) wrong.push(`${where}: ${q.failed}`);
      if (elapsed <= q.lifeHours ? q.failed > 10 : q.failed < 10) wrong.push(`${where}: L₁₀'un yanlış yanı`);
      if (q.failed + q.running !== 100) wrong.push(`${where}: toplam`);
      if ((elapsed === 0) !== (q.turned === 0) || (elapsed === 0 && q.failed !== 0)) wrong.push(`${where}: başlangıç`);
      const more = [solve(load + 0.5, speed, elapsed), solve(load, speed + 240, elapsed), solve(load, speed, elapsed + 500)];
      if (more.some((next) => next.failed < q.failed)) wrong.push(`${where}: azaldı`);
    }
    expect(wrong).toEqual([]);
  });

  it('anlamsız girdi hata verir', () => {
    expect(() => ratingLife(30, 0)).toThrow(RangeError);
    expect(() => ratingLife(-1, 2)).toThrow(RangeError);
    expect(() => hoursFor(100, 0)).toThrow(RangeError);
    for (const params of [{ load: 0 }, { load: '3' }, { speed: -600 }, { elapsed: -1 }, { elapsed: Number.NaN }] as unknown as SimParams[])
      expect(() => bearinglifeSim.solve(params)).toThrow(TypeError);
  });
});

describe('bearinglife tanımı', () => {
  it("yük bütün aralıkta C'nin yarısını aşmaz; saatle ömür 150 ile 93.750 saat arasındadır", () => {
    expect(RATING).toBe(30);
    expect(Math.max(...LOADS)).toBeLessThanOrEqual(RATING / 2);
    const hours = LOADS.flatMap((load) => SPEEDS.map((speed) => solve(load, speed, 0).lifeHours));
    expect([Math.min(...hours), Math.max(...hours)].map(Math.round)).toEqual([150, 93_750]);
    // Sabit tutulan dinamik yük sayısı ve geçen sürenin hep aynı yükle ve hızla geçtiği kontrolün altında yazar.
    expect(bearinglifeSim.params.map(({ hint }) => hint?.replace(/\s/g, ' '))).toEqual([
      'Rulman hep aynı: dinamik yük sayısı C = 30 kN.',
      undefined,
      'Hiçbir rulman değiştirilmez; hepsi baştan beri bu yükte ve bu hızda çalıştı.',
    ]);
    expect(() => bearinglifeSim.range('rating', {})).toThrow('sayısal bir parametre değil');
  });

  it('kontrol aralığa ve adıma oturur, bozuk değer onarılır; hesap yolu kırpmaz', () => {
    expect(bearinglifeSim.normalize({})).toEqual({ load: 2.5, speed: 1440, elapsed: 20_000 });
    expect(bearinglifeSim.normalize({ load: 0.4, speed: 1450, elapsed: 99_999 })).toEqual({ load: 2, speed: 1440, elapsed: 30_000 });
    expect(bearinglifeSim.normalize({ load: Number.NaN }, { load: 7.26, speed: 3000, elapsed: 1240 })).toEqual({ load: 7.3, speed: 3000, elapsed: 1000 });
    expect(parseBearinglifeParams({ load: 40, speed: 750, elapsed: 123 })).toEqual({ load: 40, speed: 750, elapsed: 123 });
  });
});
