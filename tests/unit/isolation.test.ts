import { describe, expect, it } from 'vitest';
import { ISOLATION_LIMIT, baseLag, isolates, transmissibility, transmissibilityPeak } from '@/lib/physics/isolation';
import { ISOLATION_RANGES, REFERENCE_ZETA, isolationSim, parseIsolationParams } from '@/lib/sim/isolation.sim';
import { isClose } from './support/close';

const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const RS = grid(ISOLATION_RANGES.r);
const ZETAS = grid(ISOLATION_RANGES.zeta);
const T = (r: number, zeta: number) => transmissibility({ r, zeta });

/** İkinci yol: X/Y = (1 + i·2ζr)/((1 − r²) + i·2ζr). Bölme elle yapılır; ürünün hiçbir işlevi kullanılmaz. */
function complexRatio(r: number, zeta: number): { trans: number; lag: number } {
  const s = 2 * zeta * r;
  const d = 1 - r * r;
  const [re, im] = [(d + s * s) / (d * d + s * s), (s * d - s) / (d * d + s * s)];
  return { trans: Math.sqrt(re * re + im * im), lag: Math.atan2(-im, re) };
}

/**
 * Üçüncü yol: hareket denklemi (m = k = 1, c = 2ζ) RK4 ile kalıcı rejime dek izlenir; `read`in son turdaki Fourier
 * bileşenleri genliği ve gecikmeyi verir. Zorlama y = cos rt'dir.
 */
function integrated(r: number, accel: (t: number, x: number, v: number) => number, read: (x: number, v: number) => number, turns: number) {
  const period = (2 * Math.PI) / r;
  const steps = 2000;
  const h = period / steps;
  let [x, v, c, s] = [0, 0, 0, 0];
  for (let i = 0; i < turns * steps; i++) {
    const t = i * h;
    const l1 = accel(t, x, v);
    const k2 = v + (h / 2) * l1;
    const l2 = accel(t + h / 2, x + (h / 2) * v, k2);
    const k3 = v + (h / 2) * l2;
    const l3 = accel(t + h / 2, x + (h / 2) * k2, k3);
    const k4 = v + h * l3;
    const l4 = accel(t + h, x + h * k3, k4);
    x += (h / 6) * (v + 2 * k2 + 2 * k3 + k4);
    v += (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
    if (i >= (turns - 1) * steps) {
      c += (2 / steps) * read(x, v) * Math.cos(r * (t + h));
      s += (2 / steps) * read(x, v) * Math.sin(r * (t + h));
    }
  }
  return { ratio: Math.hypot(c, s), lag: Math.atan2(s, c) };
}

describe('taban uyarımı modeli', () => {
  it('elle hesaplanan değerler: r = 1, 2, 3 ve üç sönüm; ζ = 0,2 eğrisinin tepesi 2,73', () => {
    const rounded = (r: number) => [0.2, 0.5, 1].map((zeta) => T(r, zeta).toFixed(3));
    expect(rounded(3)).toEqual(['0.193', '0.370', '0.608']);
    expect(rounded(1)).toEqual(['2.693', '1.414', '1.118']);
    expect(rounded(2)).toEqual(['0.412', '0.620', '0.825']);
    expect([T(0.2, 0.2), T(3.5, 0.2)].map((value) => value.toFixed(2))).toEqual(['1.04', '0.15']);
    const peak = transmissibilityPeak(0.2);
    expect([peak.ratio.toFixed(2), peak.r.toFixed(2)]).toEqual(['2.73', '0.96']);
  });

  it('karmaşık çözüm bütün ızgarada aynı oranı ve aynı gecikmeyi verir', () => {
    const failures: string[] = [];
    for (const r of RS)
      for (const zeta of ZETAS) {
        const { trans, lag } = complexRatio(r, zeta);
        if (!isClose(T(r, zeta), trans, 10) || !isClose(baseLag({ r, zeta }), lag, 10) || lag <= 0) failures.push(`r ${r}, ζ ${zeta}`);
      }
    expect(failures).toEqual([]);
  });

  it('hareket denkleminin sayısal çözümü de; sabit zemindeki makinenin zemine ilettiği kuvvetin oranı da T\'dir', () => {
    for (const [r, zeta] of [[0.5, 0.2], [1, 0.3], [Math.SQRT2, 0.5], [3, 0.2], [3, 1]] as const) {
      const turns = Math.ceil((16 / zeta) * (r / (2 * Math.PI)));
      const base = integrated(r, (t, x, v) => -2 * zeta * (v + r * Math.sin(r * t)) - (x - Math.cos(r * t)), (x) => x, turns);
      expect(base.ratio, `r ${r}`).toBeCloseTo(T(r, zeta), 4);
      expect(base.lag, `r ${r}`).toBeCloseTo(baseLag({ r, zeta }), 3);
      const force = integrated(r, (t, x, v) => Math.cos(r * t) - 2 * zeta * v - x, (x, v) => x + 2 * zeta * v, turns);
      expect(force.ratio, `r ${r}`).toBeCloseTo(T(r, zeta), 4);
    }
  });

  it('makas: r = √2\'de T her sönümde 1; altında T > 1 ve sönümle azalır, üstünde T < 1 ve sönümle artar', () => {
    for (const zeta of [0.01, ...ZETAS, 5]) expect(T(ISOLATION_LIMIT, zeta)).toBeCloseTo(1, 12);
    const failures: string[] = [];
    for (const r of RS)
      ZETAS.forEach((zeta, i) => {
        const [now, next] = [T(r, zeta), T(r, ZETAS[i + 1] ?? 1.05)];
        const right = r * r > 2 ? now < 1 && next > now : now > 1 && next < now;
        if (!right || isolates(r) !== r * r > 2) failures.push(`r ${r}, ζ ${zeta}`);
      });
    expect(failures).toEqual([]);
    // Sınırlar: durgun zemin aynen geçer, sonsuz sönüm cihazı zemine kilitler.
    expect(T(0, 0.2)).toBe(1);
    for (const r of [0.5, 1, 3]) expect(T(r, 1e6)).toBeCloseTo(1, 6);
  });

  it('tepe taramayla bulunanla aynıdır ve her sönümde r = 1\'in solundadır; sönüm arttıkça alçalır', () => {
    let previous = Infinity;
    for (const zeta of [0.05, ...ZETAS, 3]) {
      let best = { r: 0, ratio: 1 };
      for (let r = 0; r <= 2; r += 0.0005) if (T(r, zeta) > best.ratio) best = { r, ratio: T(r, zeta) };
      const peak = transmissibilityPeak(zeta);
      expect(peak.r).toBeCloseTo(best.r, 3);
      expect(peak.ratio).toBeCloseTo(best.ratio, 4);
      expect(peak.r).toBeLessThan(1);
      expect(peak.ratio).toBeLessThan(previous);
      previous = peak.ratio;
    }
  });

  it('sönümsüz ya da anlamsız girdiyi reddeder', () => {
    expect(() => transmissibility({ r: 1, zeta: 0 })).toThrow(RangeError);
    expect(() => baseLag({ r: -1, zeta: 0.2 })).toThrow(RangeError);
    expect(() => transmissibilityPeak(Number.NaN)).toThrow(RangeError);
  });
});

describe('titreşim yalıtımı tanımı', () => {
  it('aralık 0,10-3,50 ve 0,20-1,00; normalize adıma oturtur, r = 1 tam 1 olur; bozuk değer önceki değerle onarılır', () => {
    expect(ISOLATION_RANGES).toEqual({ r: { min: 0.1, max: 3.5, step: 0.05 }, zeta: { min: 0.2, max: 1, step: 0.05 } });
    expect(RS.length * ZETAS.length).toBe(1173);
    expect(isolationSim.defaults()).toEqual({ r: 3, zeta: 0.2 });
    expect(isolationSim.normalize({ r: 1.01, zeta: 0.37 })).toEqual({ r: 1, zeta: 0.35 });
    expect(isolationSim.normalize({ r: 99, zeta: 0 })).toEqual({ r: 3.5, zeta: 0.2 });
    expect(isolationSim.normalize({ zeta: 'x' }, { r: 2, zeta: 0.4 })).toEqual({ r: 2, zeta: 0.4 });
    expect(() => parseIsolationParams({ r: 'x' })).toThrow(TypeError);
    expect(() => isolationSim.range('m', {})).toThrow();
    // Hesap yolu kırpmaz: çözümlü örneğin 0,10'luk sönümü kaydırıcının dışındadır, ama çözülür.
    expect(isolationSim.solve({ r: 3, zeta: 0.1 }).trans).toBeCloseTo(Math.sqrt(1.36 / 64.36), 12);
  });

  it('büyüklükler: soluk eğri hep ζ = 0,20\'nindir; tepe şimdiki sönümündür; bölgeyi yuvarlanmış T değil r belirler', () => {
    expect(REFERENCE_ZETA).toBe(0.2);
    expect(isolationSim.solve({ r: 3, zeta: 1 })).toEqual({
      r: 3,
      zeta: 1,
      trans: expect.closeTo(0.6083, 4),
      reference: expect.closeTo(0.1931, 4),
      peakR: expect.closeTo(Math.SQRT1_2, 12),
      peakTrans: expect.closeTo(2 / Math.sqrt(3), 12),
      isolates: true,
    });
    const edge = isolationSim.solve({ r: 1.4, zeta: 1 });
    expect((edge.trans as number).toFixed(2)).toBe('1.00');
    expect(edge.isolates).toBe(false);
    expect(isolationSim.solve({ r: 1.45, zeta: 1 }).isolates).toBe(true);
  });
});
