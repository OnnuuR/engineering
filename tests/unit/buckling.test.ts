import { describe, expect, it } from 'vitest';
import { END_FACTORS, FIXED_PINNED_ROOT, MATERIALS, SECTIONS, flatSection, growthFactor, halfWave, modeShape, solveColumn, type EndsId } from '@/lib/physics/buckling';
import { bucklingSim, bucklingText } from '@/lib/sim/buckling.sim';

const ENDS = Object.keys(END_FACTORS) as EndsId[];
const column = (over: Partial<Parameters<typeof solveColumn>[0]> = {}) => solveColumn({ length: 1, k: 1, section: SECTIONS.round, e: 200, yield: 250, ...over });

describe('Euler burkulması: fizik', () => {
  it('elle hesaplanan durumlar', () => {
    // Ø20 mm, L = 1 m, iki ucu mafsallı çelik: I = π·20⁴/64, r = 5 mm.
    const base = column();
    expect(SECTIONS.round.inertia).toBeCloseTo(7853.98, 2);
    expect(base.critical).toBeCloseTo(15.503, 3);
    expect([base.gyration, base.slenderness]).toEqual([5, 200]);
    expect(base.criticalStress).toBeCloseTo(49.348, 3);
    expect(base.crush).toBeCloseTo(78.54, 2);
    expect(base.limit).toBeCloseTo(88.858, 3);
    // 40 × 8 mm lama: I = 40·8³/12; güçlü eksende 25 katı.
    expect([SECTIONS.flat.area, SECTIONS.flat.inertia]).toEqual([320, (40 * 512) / 12]);
    expect(flatSection(8, 40)).toEqual(SECTIONS.flat);
    expect((8 * 40 ** 3) / 12 / SECTIONS.flat.inertia).toBeCloseTo(25, 9);
    expect(column({ section: SECTIONS.flat }).critical).toBeCloseTo(3.369, 3);
  });

  it('değişmezler: 1/L², K oranları, dayanım kritik yükü değiştirmez, sınır narinlikte σ_kr = σ_akma', () => {
    const base = column().critical;
    expect(column({ length: 2 }).critical / base).toBeCloseTo(1 / 4, 12);
    const ratios = ENDS.map((ends) => column({ k: END_FACTORS[ends] }).critical / base);
    [1, 1 / 4, 1 / 0.49, 4].forEach((expected, i) => expect(ratios[i]).toBeCloseTo(expected, 12));
    expect(column({ yield: 500 }).critical).toBe(base);
    expect(column({ yield: 500 }).limit).toBeCloseTo(column().limit / Math.SQRT2, 12);
    expect(column({ e: 70 }).critical / base).toBeCloseTo(0.35, 12);
    for (const { e, yield: strength } of Object.values(MATERIALS)) {
      const { limit, gyration } = column({ e, yield: strength });
      expect(column({ e, yield: strength, length: (limit * gyration) / 1000 }).criticalStress).toBeCloseTo(strength, 9);
    }
  });

  it('burkulma biçimi: denklemi ve uç koşullarını sağlar, en büyük sapma 1, büküm noktaları etkin boyun uçlarında', () => {
    const h = 1e-4;
    const slope = (ends: EndsId, t: number) => (modeShape(ends, t + h) - modeShape(ends, t - h)) / (2 * h);
    const bend = (ends: EndsId, t: number) => (modeShape(ends, t + h) - 2 * modeShape(ends, t) + modeShape(ends, t - h)) / h ** 2;
    const wave: Record<EndsId, number> = { pinned: Math.PI, cantilever: Math.PI / 2, fixedPinned: FIXED_PINNED_ROOT, fixed: 2 * Math.PI };
    expect(Math.tan(FIXED_PINNED_ROOT)).toBeCloseTo(FIXED_PINNED_ROOT, 9);
    for (const ends of ENDS) {
      expect(Math.PI / wave[ends], ends).toBeCloseTo(END_FACTORS[ends], 2);
      expect(modeShape(ends, 0), ends).toBeCloseTo(0, 9);
      expect(Math.max(...Array.from({ length: 1001 }, (_, i) => modeShape(ends, i / 1000))), ends).toBeCloseTo(1, 5);
      if (ends !== 'cantilever') expect(modeShape(ends, 1), ends).toBeCloseTo(0, 9);
      if (ends !== 'pinned') expect(slope(ends, 0), ends).toBeCloseTo(0, 3);
      if (ends === 'fixed') expect(slope(ends, 1)).toBeCloseTo(0, 3);
      // w'' + k²w doğrusal bir işlevdir (uçtaki moment ve yanal tepki): ikinci farkı sıfır.
      const rest = (t: number) => bend(ends, t) + wave[ends] ** 2 * modeShape(ends, t);
      expect(rest(0.2) - 2 * rest(0.5) + rest(0.8), ends).toBeCloseTo(0, 3);
      for (const t of halfWave(ends)) if (t > 0.01 && t < 0.99) expect(Math.abs(bend(ends, t)), `${ends} ${t}`).toBeLessThan(0.3);
      const [from, to] = halfWave(ends);
      expect(to - from, ends).toBeCloseTo(END_FACTORS[ends], 12);
    }
  });

  it('büyüme çarpanı: sonlu farklarla çözülen baştan eğri, iki ucu mafsallı kolonla aynı', () => {
    // EI(w − w₀)'' = −Pw, w₀ = sin πx: Thomas yöntemi, 400 aralık.
    const n = 400;
    const dx = 1 / n;
    for (const ratio of [0.2, 0.9]) {
      const load = ratio * Math.PI ** 2;
      const c: number[] = [];
      const d: number[] = [];
      for (let i = 1; i < n; i++) {
        const w0 = [i - 1, i, i + 1].map((j) => Math.sin(Math.PI * j * dx));
        const rhs = w0[0]! - 2 * w0[1]! + w0[2]!;
        const m = -2 + load * dx ** 2 - (c.at(-1) ?? 0);
        d.push((rhs - (d.at(-1) ?? 0)) / m);
        c.push(1 / m);
      }
      const w: number[] = [];
      for (let i = n - 2; i >= 0; i--) w[i] = d[i]! - c[i]! * (w[i + 1] ?? 0);
      expect(w[n / 2 - 1]! / growthFactor(ratio)).toBeCloseTo(1, 3);
    }
  });
});

describe('Euler burkulması: tanım', () => {
  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, geçersizi reddeder', () => {
    expect(bucklingSim.normalize({ load: 200, length: 0.77, ends: 'yok' })).toEqual({ load: 80, length: 0.8, ends: 'pinned', section: 'round', material: 'strong' });
    expect(bucklingSim.normalize({ load: Number.NaN, material: 3 }, { load: 7, length: 1.3, ends: 'fixed', section: 'flat', material: 'steel' })).toEqual({ load: 7, length: 1.3, ends: 'fixed', section: 'flat', material: 'steel' });
    expect(bucklingSim.solve({ load: 200 }).load).toBe(200);
    for (const bad of [{ load: '3' }, { load: -1 }, { length: 0 }, { ends: 'yok' }, { material: 'toString' }]) expect(() => bucklingSim.solve(bad as never)).toThrow(/geçersiz/);
    expect(() => bucklingSim.range('ends', {})).toThrow();
  });

  it('durumlar: bodur kolonda Euler sayısı yok, oran 1,00 yazılınca burkulmuş, bodur kolon ezilme yükünde ezilir', () => {
    const at = (params: object) => bucklingSim.solve(params as never);
    const stub = { length: 0.5, ends: 'fixed', material: 'steel' };
    const q = at({ ...stub, load: 20 });
    expect([q.stocky, q.stands, bucklingText(q, 'slenderness'), bucklingText(q, 'limit')]).toEqual([true, true, '50', '89']);
    for (const id of ['critical', 'criticalStress', 'ratio', 'growth']) expect(bucklingText(q, id), id).toBe('—');
    expect([at({ ...stub, load: 78.5 }).crushed, at({ ...stub, load: 79 }).crushed]).toEqual([false, true]);
    // 15,5 kN ile 15,503 kN tabloda aynıdır: durum "burkuldu"dur.
    expect([at({ load: 15 }).buckled, at({ load: 15.5 }).buckled]).toEqual([false, true]);
    expect(bucklingText(at({ load: 15.5 }), 'ratio')).toBe('1,00');
    expect(bucklingText(at({ load: 14 }), 'growth')).toBe('10,3 kat');
    expect(bucklingText(at({ load: 15 }), 'growth')).toBe('11 kattan çok');
    expect(bucklingText(at({ load: 16 }), 'growth')).toBe('—');
  });
});
