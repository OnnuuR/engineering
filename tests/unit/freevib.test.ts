import { describe, expect, it } from 'vitest';
import { crossings, displacement, naturalAngular, naturalFrequency, peakSpeed, period, staticDeflection, type MassSpring } from '@/lib/physics/freevib';
import { FIRST_AMPLITUDE, FREEVIB_RANGES, freevibSim, parseFreevibParams } from '@/lib/sim/freevib.sim';

const steps = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const SYSTEMS: MassSpring[] = steps(FREEVIB_RANGES.m).flatMap((m) => steps(FREEVIB_RANGES.k).map((k) => ({ m, k })));

/**
 * İkinci yol: hareket mutlak koordinatta, ağırlık ve yayın gerçek uzaması ayrı ayrı yazılarak RK4 ile izlenir. Denge
 * konumundan ölçme, ağırlığın düşmesi ve kapalı çözüm burada kullanılmaz; bırakıldıktan sonraki ilk geçişi verir.
 */
function firstCrossing({ m, k }: MassSpring, amplitude: number, g = 9.81): { t: number; v: number } {
  const free = 0.09;
  const rest = -(free + (m * g) / k);
  const accel = (y: number) => (k * (-y - free) - m * g) / m;
  const h = 2e-5;
  let [y, v] = [rest - amplitude, 0];
  for (let t = 0; t < 1; t += h) {
    const l1 = accel(y);
    const k2 = v + (h / 2) * l1;
    const l2 = accel(y + (h / 2) * v);
    const k3 = v + (h / 2) * l2;
    const l3 = accel(y + (h / 2) * k2);
    const k4 = v + h * l3;
    const l4 = accel(y + h * k3);
    const next = y + (h / 6) * (v + 2 * k2 + 2 * k3 + k4);
    const speed = v + (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
    if (next >= rest) return { t: t + (h * (rest - y)) / (next - y), v: speed };
    [y, v] = [next, speed];
  }
  throw new Error('denge konumundan geçmedi');
}

describe('serbest titreşim modeli', () => {
  it('hareket denkleminin sayısal çözümü: ilk geçiş kaydırıcının her genliğinde T/4, oradaki hız A·ωₙ', () => {
    const amplitudes = steps(FREEVIB_RANGES.a).map((mm) => mm / 1000);
    expect(amplitudes).toHaveLength(51);
    for (const system of [{ m: 2, k: 200 }, { m: 1, k: 400 }, { m: 4, k: 200 }]) {
      for (const amplitude of amplitudes) {
        const found = firstCrossing(system, amplitude);
        expect(found.t, JSON.stringify({ ...system, amplitude })).toBeCloseTo(period(system) / 4, 6);
        expect(found.v).toBeCloseTo(peakSpeed(system, amplitude), 4);
      }
    }
  });

  it('√(k/m) ile √(g/δ) bütün aralıkta aynıdır; yerçekimi çökmeyi değiştirir, tempoyu değiştirmez', () => {
    for (const system of SYSTEMS) {
      for (const g of [9.81, 1.62]) expect(Math.sqrt(g / staticDeflection(system, g)) / naturalAngular(system)).toBeCloseTo(1, 12);
    }
    const system = { m: 2, k: 200 };
    expect(staticDeflection(system, 9.81 / 6)).toBeCloseTo(staticDeflection(system) / 6, 12);
    expect(firstCrossing(system, 0.03, 9.81 / 6).t).toBeCloseTo(period(system) / 4, 6);
  });

  it('enerji korunur: her anda ½kx² + ½mv² = ½kA²; bir tur sonra başa döner', () => {
    const [A, h] = [0.06, 1e-6];
    for (const system of [{ m: 2, k: 200 }, { m: 1, k: 400 }]) {
      for (let t = 0; t <= 1; t += 0.037) {
        const x = displacement(system, A, t);
        const v = (displacement(system, A, t + h) - displacement(system, A, t - h)) / (2 * h);
        expect((system.k * x * x + system.m * v * v) / (system.k * A * A)).toBeCloseTo(1, 6);
      }
      expect(displacement(system, A, 0)).toBe(-A);
      expect(displacement(system, A, period(system))).toBeCloseTo(-A, 12);
    }
  });

  it('geçiş anları eğrinin işaret değiştirdiği anlardır; arada başka geçiş yoktur', () => {
    for (const system of SYSTEMS.filter((_, i) => i % 7 === 0)) {
      const found = crossings(system, 1);
      const scanned: number[] = [];
      for (let i = 1; i <= 20_000; i++) {
        const [a, b] = [displacement(system, 1, (i - 1) / 20_000), displacement(system, 1, i / 20_000)];
        if (Math.sign(a) !== Math.sign(b)) scanned.push(i / 20_000);
      }
      expect(found).toHaveLength(scanned.length);
      found.forEach((t, i) => expect(Math.abs(t - scanned[i]!)).toBeLessThan(1e-4));
    }
  });

  it('karekök: dört kat kütle frekansı yarıya indirir, iki kat kütle indirmez; dört kat yay iki katına çıkarır', () => {
    const base = naturalFrequency({ m: 1, k: 100 });
    expect(naturalFrequency({ m: 4, k: 100 }) / base).toBeCloseTo(0.5, 12);
    expect(naturalFrequency({ m: 2, k: 100 }) / base).toBeCloseTo(Math.SQRT1_2, 12);
    expect(naturalFrequency({ m: 1, k: 400 }) / base).toBeCloseTo(2, 12);
  });

  it('anlamsız girdiyi reddeder', () => {
    expect(() => naturalAngular({ m: 0, k: 200 })).toThrow(RangeError);
    expect(() => period({ m: 1, k: -1 })).toThrow(RangeError);
    expect(() => staticDeflection({ m: Number.NaN, k: 200 })).toThrow(RangeError);
  });
});

describe('serbest titreşim tanımı', () => {
  it('aralıklar 10-60 mm, 1-4 kg ve 200-400 N/m; normalize adıma oturtur, bozuk değer önceki değerle onarılır', () => {
    expect(FREEVIB_RANGES).toEqual({ a: { min: 10, max: 60, step: 1 }, m: { min: 1, max: 4, step: 0.1 }, k: { min: 200, max: 400, step: 10 } });
    expect(freevibSim.normalize({ a: 33.4, m: 2.34, k: 317 })).toEqual({ a: 33, m: 2.3, k: 320 });
    expect(freevibSim.normalize({ a: 0, m: 99, k: 1 })).toEqual({ a: 10, m: 4, k: 200 });
    expect(freevibSim.normalize({ m: 'x' }, { a: 50, m: 3, k: 300 })).toEqual({ a: 50, m: 3, k: 300 });
    expect(() => parseFreevibParams({ k: 'x' })).toThrow(TypeError);
    // Hesap yolu kırpmaz: 12 kg kaydırıcının dışındadır, ama çözülür.
    expect(freevibSim.solve({ m: 12, k: 7357.5 }).freq).toBeCloseTo(3.9409, 4);
  });

  it('hazır durumların elle doğrulanmış sayıları', () => {
    const at = (m: number, k: number) => {
      const q = freevibSim.solve({ a: 60, m, k }) as Record<string, number>;
      return [q.omega!, q.freq!, q.period!, q.arrival!, q.sag!, q.speed1!, q.speed2!].map((value) => Number(value.toFixed(3)));
    };
    expect(FIRST_AMPLITUDE).toBe(20);
    expect(at(2, 200)).toEqual([10, 1.592, 0.628, 0.157, 98.1, 0.2, 0.6]);
    expect(at(1, 400)).toEqual([20, 3.183, 0.314, 0.079, 24.525, 0.4, 1.2]);
    expect(at(4, 400)).toEqual([10, 1.592, 0.628, 0.157, 98.1, 0.2, 0.6]);
    expect(at(4, 200)).toEqual([7.071, 1.125, 0.889, 0.222, 196.2, 0.141, 0.424]);
  });
});
