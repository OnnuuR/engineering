import { describe, expect, it } from 'vitest';
import { amplitudePeak, amplitudeRatio, phaseAngle, resonantRatio } from '@/lib/physics/resonance';
import { RESONANCE_R_RANGE, RESONANCE_ZETA_RANGE, parseResonanceParams, resonanceSim } from '@/lib/sim/resonance.sim';

const deg = (rad: number) => (rad * 180) / Math.PI;
const ZETAS = [0.02, 0.1, 0.2, 0.5, Math.SQRT1_2, 0.8, 1, 2];

/**
 * İkinci yol: hareket denklemi (m = k = 1) RK4 ile kalıcı rejime dek izlenir; son turun Fourier bileşenleri
 * genliği ve fazı verir. Kapalı formülün hiçbir parçasını kullanmaz.
 */
function integrated(r: number, zeta: number): { ratio: number; phase: number } {
  const period = (2 * Math.PI) / r;
  const steps = 2000;
  const h = period / steps;
  const turns = Math.ceil(16 / zeta / period);
  const a = (t: number, x: number, v: number) => Math.cos(r * t) - 2 * zeta * v - x;
  let [x, v, c, s] = [0, 0, 0, 0];
  for (let i = 0; i < turns * steps; i++) {
    const t = i * h;
    const l1 = a(t, x, v);
    const k2 = v + (h / 2) * l1;
    const l2 = a(t + h / 2, x + (h / 2) * v, k2);
    const k3 = v + (h / 2) * l2;
    const l3 = a(t + h / 2, x + (h / 2) * k2, k3);
    const k4 = v + h * l3;
    const l4 = a(t + h, x + h * k3, k4);
    x += (h / 6) * (v + 2 * k2 + 2 * k3 + k4);
    v += (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
    if (i >= (turns - 1) * steps) {
      c += (2 / steps) * x * Math.cos(r * (t + h));
      s += (2 / steps) * x * Math.sin(r * (t + h));
    }
  }
  return { ratio: Math.hypot(c, s), phase: deg(Math.atan2(s, c)) };
}

describe('rezonans modeli', () => {
  it('sınırlar: r = 0 iken M = 1 ve φ = 0; r = 1 iken M = 1/(2ζ) ve φ = 90°; r büyürken M → 0 ve φ → 180°', () => {
    for (const zeta of ZETAS) {
      expect(amplitudeRatio({ r: 0, zeta })).toBe(1);
      expect(phaseAngle({ r: 0, zeta })).toBe(0);
      expect(amplitudeRatio({ r: 1, zeta })).toBeCloseTo(1 / (2 * zeta), 12);
      expect(resonantRatio(zeta)).toBeCloseTo(1 / (2 * zeta), 12);
      expect(deg(phaseAngle({ r: 1, zeta }))).toBeCloseTo(90, 12);
      expect(amplitudeRatio({ r: 1000, zeta })).toBeLessThan(1.1e-6);
      expect(deg(phaseAngle({ r: 1000, zeta }))).toBeGreaterThan(179.7);
    }
  });

  it('faz r ile tekdüze artar; tepe taramayla bulunanla aynıdır, doğal frekansın solunda ve en az onun kadar yüksektir', () => {
    for (const zeta of ZETAS) {
      let previous = -1;
      let best = { r: 0, ratio: 1 };
      for (let r = 0; r <= 4; r += 0.0005) {
        const phase = phaseAngle({ r, zeta });
        expect(phase > previous).toBe(true);
        previous = phase;
        const ratio = amplitudeRatio({ r, zeta });
        if (ratio > best.ratio + 1e-12) best = { r, ratio };
      }
      const peak = amplitudePeak(zeta);
      if (zeta >= Math.SQRT1_2) {
        expect(peak).toBeNull();
        expect(best.r).toBe(0);
      } else {
        expect(peak!.r).toBeCloseTo(best.r, 3);
        expect(peak!.ratio / best.ratio).toBeCloseTo(1, 4);
        expect(peak!.r).toBeLessThan(1);
        expect(peak!.ratio).toBeGreaterThan(resonantRatio(zeta));
      }
    }
  });

  it('hareket denkleminin sayısal çözümü aynı genliği ve fazı verir', () => {
    for (const [r, zeta] of [[0.5, 0.1], [1, 0.2], [3, 0.1], [1.5, 0.3], [0.5, 0.8]] as const) {
      const found = integrated(r, zeta);
      expect(found.ratio).toBeCloseTo(amplitudeRatio({ r, zeta }), 4);
      expect(found.phase).toBeCloseTo(deg(phaseAngle({ r, zeta })), 2);
    }
  });

  it('sönümsüz ya da anlamsız girdiyi reddeder', () => {
    expect(() => amplitudeRatio({ r: 1, zeta: 0 })).toThrow(RangeError);
    expect(() => phaseAngle({ r: -1, zeta: 0.1 })).toThrow(RangeError);
    expect(() => amplitudePeak(Number.NaN)).toThrow(RangeError);
  });
});

describe('rezonans tanımı', () => {
  it('aralık 0,10-3,50 ve 0,10-1,00; normalize adıma oturtur, r = 1 tam 1 olur; bozuk değer önceki değerle onarılır', () => {
    expect([RESONANCE_R_RANGE, RESONANCE_ZETA_RANGE]).toEqual([
      { min: 0.1, max: 3.5, step: 0.05 },
      { min: 0.1, max: 1, step: 0.05 },
    ]);
    expect(resonanceSim.normalize({ r: 1.01, zeta: 0.37 })).toEqual({ r: 1, zeta: 0.35 });
    expect(resonanceSim.normalize({ r: 99, zeta: 0 })).toEqual({ r: 3.5, zeta: 0.1 });
    expect(resonanceSim.normalize({ r: 'x' }, { r: 2, zeta: 0.4 })).toEqual({ r: 2, zeta: 0.4 });
    expect(() => parseResonanceParams({ r: 'x' })).toThrow(TypeError);
    // Hesap yolu kırpmaz: 0,04 kaydırıcının dışındadır, ama çözülür.
    expect(resonanceSim.solve({ r: 1, zeta: 0.04 }).ratio).toBeCloseTo(12.5, 12);
  });

  it('hazır durumların elle doğrulanmış sayıları', () => {
    const at = (r: number, zeta: number) => {
      const q = resonanceSim.solve({ r, zeta });
      return [Number((q.ratio as number).toFixed(4)), Number((q.phase as number).toFixed(1))];
    };
    expect(at(0.5, 0.1)).toEqual([1.3216, 7.6]);
    expect(at(3, 0.1)).toEqual([0.1246, 175.7]);
    expect(at(1, 0.2)).toEqual([2.5, 90]);
    expect(at(0.2, 0.2)).toEqual([1.0381, 4.8]);
    expect(at(0.5, 0.8)).toEqual([0.9119, 46.8]);
    expect(resonanceSim.solve({ r: 1, zeta: 0.8 })).toMatchObject({ hasPeak: false, peakR: 0, peakRatio: 1 });
    expect(resonanceSim.solve({ r: 1, zeta: 0.1 }).peakR).toBeCloseTo(0.98995, 5);
  });
});
