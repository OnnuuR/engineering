import { describe, expect, it } from 'vitest';
import { amplitudeRatio, decibels, phaseShift, straightLine, type LowPass } from '@/lib/physics/bode';
import { amplitudeRatio as resonanceRatio, phaseAngle } from '@/lib/physics/resonance';
import { bodeSim, frequencyAt, parseBodeParams, systemOf, type BodeParams } from '@/lib/sim/bode.sim';
import type { SimParams } from '@/lib/sim/types';

const degrees = (rad: number) => (rad * 180) / Math.PI;
const system = (corner: number, stages: number): LowPass => ({ corner, stages });

/**
 * İkinci yol: sistemin kendi denklemi zamanda çözülür. u = sin ωt verilir, τ·y′ + y = u (art arda ikincide giriş, birincinin
 * çıkışı) RK4 ile adımlanır; geçici cevap sönünce çıkış bir tur boyunca sin ωt ve cos ωt üstüne izdüşürülür. `rest`,
 * o sinüsten artakalandır: başka frekans yoksa sıfırdır.
 */
function march(omega: number, { corner, stages }: LowPass): { ratio: number; phase: number; rest: number } {
  const perTurn = 2000;
  const h = (2 * Math.PI) / omega / perTurn;
  const slope = (t: number, y: number[]) => y.map((value, i) => corner * ((i === 0 ? Math.sin(omega * t) : y[i - 1]!) - value));
  const add = (y: number[], k: number[], by: number) => y.map((value, i) => value + k[i]! * by);
  let y = Array.from({ length: stages }, () => 0);
  const turns = Math.ceil((40 * omega) / corner / (2 * Math.PI));
  const last: number[] = [];
  for (let i = 0; i < (turns + 1) * perTurn; i++) {
    const t = i * h;
    if (i >= turns * perTurn) last.push(y.at(-1)!);
    const k1 = slope(t, y);
    const k2 = slope(t + h / 2, add(y, k1, h / 2));
    const k3 = slope(t + h / 2, add(y, k2, h / 2));
    const k4 = slope(t + h, add(y, k3, h));
    y = y.map((value, n) => value + (h / 6) * (k1[n]! + 2 * k2[n]! + 2 * k3[n]! + k4[n]!));
  }
  const along = (wave: (x: number) => number) => (2 / perTurn) * last.reduce((sum, value, i) => sum + value * wave((2 * Math.PI * i) / perTurn), 0);
  const [a, b] = [along(Math.sin), along(Math.cos)];
  const rest = Math.max(...last.map((value, i) => Math.abs(value - a * Math.sin((2 * Math.PI * i) / perTurn) - b * Math.cos((2 * Math.PI * i) / perTurn))));
  return { ratio: Math.hypot(a, b), phase: Math.atan2(b, a), rest };
}

describe('birinci mertebe sistemin frekans cevabı', () => {
  it('elle hesaplanmış noktalar: açılış, gösteri sonu ve hazır ayarlar', () => {
    // 1/√101, 1/√10001, 1/√2, 1/√1,01 ve kareleri; dB = 20·log₁₀ M; φ = −n·arctan(ω/ωₖ)
    const points: ReadonlyArray<[omega: number, corner: number, stages: number, ratio: number, db: number, phase: number]> = [
      [10, 1, 1, 0.0995037, -20.0432, -84.2894],
      [100, 1, 1, 0.0099995, -40.0004, -89.4271],
      [1, 1, 1, 0.7071068, -3.0103, -45],
      [0.1, 1, 1, 0.9950372, -0.0432, -5.7106],
      [10, 1, 2, 0.0099010, -40.0864, -168.5788],
      [100, 1, 2, 0.00009999, -80.0009, -178.8541],
      [40, 4, 1, 0.0995037, -20.0432, -84.2894],
    ];
    for (const [omega, corner, stages, ratio, db, phase] of points) {
      const s = system(corner, stages);
      expect(amplitudeRatio(omega, s)).toBeCloseTo(ratio, 7);
      expect(decibels(amplitudeRatio(omega, s))).toBeCloseTo(db, 4);
      expect(degrees(phaseShift(omega, s))).toBeCloseTo(phase, 4);
    }
    expect([decibels(1), decibels(0.1), decibels(0.01)].map((db) => Math.round(1e9 * db) / 1e9)).toEqual([0, -20, -40]);
    expect(decibels(0.5)).toBeCloseTo(-6.0206, 4);
  });

  it('zamanda çözülen denklem aynı genliği ve aynı gecikmeyi verir; çıkışta başka frekans yoktur', () => {
    for (const [omega, corner, stages] of [[0.5, 1, 1], [2, 2, 1], [10, 1, 1], [3, 1, 2], [4, 4, 2], [10, 1, 2]] as const) {
      const s = system(corner, stages);
      const { ratio, phase, rest } = march(omega, s);
      const where = `ω=${omega} ωₖ=${corner} n=${stages}`;
      expect(ratio / amplitudeRatio(omega, s), where).toBeCloseTo(1, 5);
      expect(degrees(phase), where).toBeCloseTo(degrees(phaseShift(omega, s)), 3);
      expect(rest / ratio, where).toBeLessThan(1e-5);
    }
  });

  it('iki sistem art arda, sönüm oranı 1 olan ikinci mertebe sistemdir; gecikmesi Rezonans sayfasındakinin eksisidir', () => {
    for (const omega of [0.2, 1, 2.5, 7, 40]) {
      const s = system(2.5, 2);
      expect(amplitudeRatio(omega, s)).toBeCloseTo(resonanceRatio({ r: omega / 2.5, zeta: 1 }), 12);
      expect(phaseShift(omega, s)).toBeCloseTo(-phaseAngle({ r: omega / 2.5, zeta: 1 }), 12);
    }
  });

  it("art arda bağlanınca dB'ler ve fazlar toplanır, genlik oranları çarpılır", () => {
    for (const omega of [0.1, 1.3, 6.3, 100]) {
      const [one, two] = [system(3.2, 1), system(3.2, 2)];
      expect(amplitudeRatio(omega, two)).toBeCloseTo(amplitudeRatio(omega, one) ** 2, 14);
      expect(decibels(amplitudeRatio(omega, two))).toBeCloseTo(2 * decibels(amplitudeRatio(omega, one)), 10);
      expect(phaseShift(omega, two)).toBeCloseTo(2 * phaseShift(omega, one), 12);
    }
  });

  /**
   * Toplama kuralının koşulu, ikinci yoldan: aralarında `gap` metre hava olan iki duvar, dik gelen düzlem dalga. Ses iki
   * duvarın arasında gidip gelir; her turdan geriye r²·e^(−2jkd) kadarı, onun da `echo` payı kalır. r² = −x²/(1 + jx)²,
   * x = ω/ωₖ ile |T| = |t|² / |1 − echo·r²·e^(−2jkd)|.
   */
  it("iki duvarın dB'leri yalnızca arada yankı yokken toplanır: yakında hava yay olur, uzakta yankı kuralı bozar", () => {
    const single = (omega: number) => decibels(amplitudeRatio(omega, system(1, 1)));
    const both = (omega: number, gap: number, echo: number) => {
      const back = (echo * omega ** 2) / (1 + omega ** 2);
      return 2 * single(omega) - 10 * Math.log10(1 + back ** 2 + 2 * back * Math.cos(2 * Math.atan(omega) + (2 * omega * gap) / 343));
    };
    for (const omega of [0.1, 3.2, 10, 100]) for (const gap of [0.1, 30, 300]) expect(both(omega, gap, 0)).toBeCloseTo(decibels(amplitudeRatio(omega, system(1, 2))), 10);
    // 10 cm aralık, transfer matrisiyle hesaplanan değerler: "İki duvarla yokuşta" ayarında −40,1 yerine −25,8 dB
    expect(both(10, 0.1, 1)).toBeCloseTo(-25.8, 1);
    expect(both(100, 0.1, 1)).toBeCloseTo(-51.7, 1);
    // Rezonansta (√(2ρc²/(m″d)) = √(cωₖ/d), ωₖ = 1 rad/s) iki duvar, tek duvardan çok geçirir.
    const omegas = Array.from({ length: 7000 }, (_, i) => 30 + i / 100);
    const peak = omegas.reduce((best, omega) => (both(omega, 0.1, 1) > both(best, 0.1, 1) ? omega : best));
    expect(peak / Math.sqrt(343 / 0.1)).toBeCloseTo(1, 2);
    expect(both(peak, 0.1, 1)).toBeGreaterThan(single(peak) + 30);
    // Uzaklık tek başına yetmez: 30 m'de yankı sürüyorsa 3,2 rad/s'de −21,0 yerine −0,9 dB
    expect([both(3.2, 30, 1), both(3.2, 30, 0)].map((db) => Math.round(10 * db) / 10)).toEqual([-0.9, -21]);
  });

  it('frekans arttıkça genlik küçülür, gecikme büyür; köşenin çok üstünde her dekatta n basamak iner', () => {
    const omegas = Array.from({ length: 301 }, (_, i) => 10 ** (-1 + i / 100));
    for (const stages of [1, 2]) {
      const s = system(1, stages);
      const ratios = omegas.map((omega) => amplitudeRatio(omega, s));
      const phases = omegas.map((omega) => phaseShift(omega, s));
      expect(ratios.every((ratio, i) => ratio > 0 && ratio < (ratios[i - 1] ?? 1))).toBe(true);
      expect(phases.every((phase, i) => phase < (phases[i - 1] ?? 0) && phase > (-stages * Math.PI) / 2)).toBe(true);
      expect(decibels(amplitudeRatio(1000, s)) - decibels(amplitudeRatio(100, s))).toBeCloseTo(-20 * stages, 2);
    }
  });

  it('köşeli çizimin en büyük hatası köşededir: bir sistemde 3,01 dB, ikide 6,02 dB', () => {
    for (const [stages, error] of [[1, 3.0103], [2, 6.0206]] as const) {
      const s = system(2, stages);
      const gap = (omega: number) => straightLine(omega, s) - decibels(amplitudeRatio(omega, s));
      const omegas = Array.from({ length: 201 }, (_, i) => 2 * 10 ** ((i - 100) / 50));
      expect(gap(2)).toBeCloseTo(error, 4);
      for (const omega of omegas) expect(gap(omega)).toBeGreaterThanOrEqual(0);
      expect(omegas.reduce((worst, omega) => (gap(omega) > gap(worst) ? omega : worst))).toBeCloseTo(2, 12);
      expect([straightLine(0.2, s), straightLine(2, s)].map((db) => db + 0)).toEqual([0, 0]);
      expect(straightLine(20, s)).toBeCloseTo(-20 * stages, 12);
    }
  });

  it('anlamsız girdi hata verir', () => {
    for (const [omega, corner, stages] of [[-1, 1, 1], [NaN, 1, 1], [1, 0, 1], [1, -2, 1], [1, 1, 0], [1, 1, 1.5]] as const) {
      expect(() => amplitudeRatio(omega, system(corner, stages))).toThrow(RangeError);
      expect(() => phaseShift(omega, system(corner, stages))).toThrow(RangeError);
    }
  });
});

describe('Bode simülasyonunun tanımı', () => {
  const steps = (id: 'logOmega' | 'logCorner') => {
    const { min, max, step } = bodeSim.range(id, {});
    return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round(10 * (min + i * step)) / 10);
  };
  const valueText = (id: string, value: number) => {
    const param = bodeSim.params.find((entry) => entry.id === id);
    return param?.kind === 'number' ? param.valueText?.(value).replace('\u202f', ' ') : undefined;
  };

  it('kaydırıcı dekat başına on eşit adımdır; durduğu yerlerde frekans iki anlamlı basamaklı yuvarlak sayıdır', () => {
    const decade = [1, 1.3, 1.6, 2, 2.5, 3.2, 4, 5, 6.3, 7.9];
    expect(steps('logCorner').map(frequencyAt)).toEqual([...decade, 10]);
    expect(steps('logOmega').map(frequencyAt)).toEqual([0.1, 0.13, 0.16, 0.2, 0.25, 0.32, 0.4, 0.5, 0.63, 0.79, ...decade, ...decade.map((value) => 10 * value), 100]);
    // Yuvarlama eğride göz ucuyla görülmeyecek kadardır: 0,014 dekat.
    for (const exponent of steps('logOmega')) expect(Math.abs(Math.log10(frequencyAt(exponent)) - exponent)).toBeLessThan(0.015);
    // Arası yalnızca gösteride: 10ˣ
    expect(frequencyAt(1.25)).toBeCloseTo(17.783, 3);
    expect(frequencyAt(0.999)).toBeCloseTo(9.977, 3);
    expect([valueText('logOmega', 1), valueText('logOmega', -0.9), valueText('logCorner', 0.1), valueText('logOmega', 2)]).toEqual(['10 rad/s', '0,13 rad/s', '1,3 rad/s', '100 rad/s']);
    // İki komşu adım hiçbir yerde aynı yazıyı göstermez.
    expect(new Set(steps('logOmega').map((exponent) => valueText('logOmega', exponent))).size).toBe(31);
  });

  it('682 durumun hepsinde çözüm sonludur; τ köşenin tersi, iniş dB değerinin eksisidir', () => {
    const states: BodeParams[] = steps('logOmega').flatMap((logOmega) => steps('logCorner').flatMap((logCorner) => (['bir', 'iki'] as const).map((walls) => ({ logOmega, logCorner, walls }))));
    expect(states).toHaveLength(682);
    const wrong = states.filter((state) => {
      const q = bodeSim.solve({ ...state }) as Record<string, number>;
      const x = q.omega! / q.corner!;
      const ratio = 1 / Math.sqrt(1 + x * x) ** (state.walls === 'iki' ? 2 : 1);
      return !(
        Object.values(q).every(Number.isFinite) && Math.abs(q.tau! * q.corner! - 1) < 1e-12 && q.drop === -q.db! && q.relative === x &&
        Math.abs(q.ratio! / ratio - 1) < 1e-12 && Math.abs(10 ** (q.db! / 20) / ratio - 1) < 1e-12 && q.phase! < 0 && q.drop! > 0 && q.drop! < 80.01
      );
    });
    expect(wrong).toEqual([]);
    expect(systemOf({ logOmega: 1, logCorner: 0.6, walls: 'iki' })).toEqual({ corner: 4, stages: 2 });
  });

  it('etkileşim değeri aralığa ve adıma oturur; gösterinin oynattığı frekans ara adımda durabilir', () => {
    expect(bodeSim.normalize({})).toEqual({ logOmega: 1, logCorner: 0, walls: 'bir' });
    expect(bodeSim.normalize({ logOmega: 9, logCorner: -3, walls: 'iki' })).toEqual({ logOmega: 2, logCorner: 0, walls: 'iki' });
    expect(bodeSim.normalize({ logOmega: 1.4567, logCorner: 0.4567 })).toEqual({ logOmega: 1.46, logCorner: 0.5, walls: 'bir' });
    expect(bodeSim.normalize({ logOmega: Number.NaN, walls: 'üç' }, { logOmega: 0.3, logCorner: 0.7, walls: 'iki' })).toEqual({ logOmega: 0.3, logCorner: 0.7, walls: 'iki' });
    for (const exponent of steps('logOmega')) expect(bodeSim.normalize({ logOmega: exponent }).logOmega).toBe(exponent);
  });

  it('duvar sayısının ipucu toplama kuralının koşulunu söyler: uzak ve yankısız', () => {
    expect(bodeSim.params.find(({ id }) => id === 'walls')?.hint).toBe('İki duvar birbirinden uzaktır, aralarında yankı yoktur: ikincinin girişi, birincinin çıkışıdır.');
  });

  it('hesap yolu eksik parametreyi tamamlar, bozuk olanı reddeder', () => {
    expect(parseBodeParams({ logCorner: 0.6 })).toEqual({ logOmega: 1, logCorner: 0.6, walls: 'bir' });
    for (const bad of [{ logOmega: '1' }, { logCorner: Number.NaN }, { walls: 'üç' }, { walls: 2 }] as SimParams[]) expect(() => bodeSim.solve(bad)).toThrow(TypeError);
    expect(() => bodeSim.range('walls', {})).toThrow(/sayısal bir parametre değil/);
  });
});
