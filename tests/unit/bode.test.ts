import { describe, expect, it } from 'vitest';
import { amplitudeRatio, decibels, phaseShift, straightLine, type LowPass } from '@/lib/physics/bode';
import { amplitudeRatio as resonanceRatio, phaseAngle } from '@/lib/physics/resonance';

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
