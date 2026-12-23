import { describe, expect, it } from 'vitest';
import { arcsOf, balanceOf, classify, inputRange, inputSweep, outputSweep, poseAt, poseFor, resume, transmission, worstTransmission, type Linkage, type Motion } from '@/lib/physics/fourbar';
import { fourbarSim, parseLinkage } from '@/lib/sim/fourbar.sim';

const DEG = Math.PI / 180;
const TURN = 2 * Math.PI;
const link = (a: number, b: number, c: number, d: number): Linkage => ({ a, b, c, d });
/** Izgara: kaydırıcıların ulaştığı boylar, 0,4 cm'de bir (uçlar ve eşitlikler içinde) ve 3-7'lik tam sayılar */
const along = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Math.round((from + i * step) * 10) / 10);
const product = (as: number[], rest: number[]) => as.flatMap((a) => rest.flatMap((b) => rest.flatMap((c) => rest.map((d) => link(a, b, c, d)))));
const GRID = [...product(along(2, 7.6, 0.8), along(3.6, 7.6, 0.8)), ...product(along(2, 7, 1), along(3, 7, 1))];
const at = (q: Linkage) => `${q.a} ${q.b} ${q.c} ${q.d}`;

/** Bağımsız yol: giriş 0-360° taranır, her açıda iki daire kesişiyor mu? */
function turnsByScan({ a, b, c, d }: Linkage, count = 720): boolean {
  for (let i = 0; i < count; i++) {
    const t = (TURN * i) / count;
    const e = Math.hypot(d - a * Math.cos(t), a * Math.sin(t));
    if (e > b + c + 1e-9 || e < Math.abs(b - c) - 1e-9) return false;
  }
  return true;
}

describe('dört çubuk: sınıflama', () => {
  it('tür ile taranarak bulunan dönebilirlik bütün ızgarada tutar', () => {
    const wrong: string[] = [];
    const seen = new Set<string>();
    for (const q of GRID) {
      const kind = classify(q);
      seen.add(kind);
      const [input, output] = [turnsByScan(q), turnsByScan(link(q.c, q.b, q.a, q.d))];
      // Biyelin girişe ve çıkışa göre dönebilirliği: zincir o çubuğa oturan gözlemciden okunur.
      const coupler = turnsByScan(link(q.b, q.c, q.d, q.a)) || turnsByScan(link(q.b, q.a, q.d, q.c));
      const expected = {
        'crank-rocker': input && !output,
        'rocker-crank': !input && output,
        'double-crank': input && output,
        'double-rocker': !input && !output && coupler,
        'triple-rocker': !input && !output && !coupler,
        'change-point': input || output || coupler,
      }[kind];
      if (!expected) wrong.push(`${at(q)}: ${kind}`);
      if (inputRange(q).full !== input) wrong.push(`${at(q)}: aralık`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(seen.size).toBe(6);
  });

  it('aynı dört çubuk (3, 6, 5, 7 cm; bu sırayla) başka çubuk sabitlenince başka tür olur', () => {
    expect(classify(link(3, 6, 5, 7))).toBe('crank-rocker');
    expect(classify(link(6, 5, 7, 3))).toBe('double-crank');
    expect(classify(link(7, 3, 6, 5))).toBe('double-rocker');
    expect(classify(link(5, 7, 3, 6))).toBe('rocker-crank');
    expect(classify(link(3, 6, 3, 7))).toBe('triple-rocker');
    expect(classify(link(3, 6, 4, 7))).toBe('change-point');
    expect(balanceOf(link(3, 6, 5, 7))).toEqual({ shortest: 3, longest: 7, extremes: 10, middles: 11, excess: -1 });
    // 0,2'lik adımların toplamı ikili sayıda tam tutmaz; eşitlik yine eşitliktir.
    expect(classify(link(3.2, 6.6, 4.4, 7.8))).toBe('change-point');
  });
});

describe('dört çubuk: hareket', () => {
  it('çubuk boyları her anda korunur; uçlar sıçramaz; aktarma açısı köşegenden (kosinüs teoremi) çıkar', () => {
    const wrong: string[] = [];
    const steps = 360;
    for (const q of GRID.filter((_, i) => i % 5 === 0)) {
      for (const side of [1, -1] as const) {
        let before = poseAt(q, { phase: 0, side });
        for (let i = 1; i <= 2 * steps; i++) {
          const pose = poseAt(q, { phase: (TURN * i) / steps, side });
          const { A, B, mu } = pose;
          const error = Math.max(Math.abs(Math.hypot(...A) - q.a), Math.abs(Math.hypot(B[0] - A[0], B[1] - A[1]) - q.b), Math.abs(Math.hypot(B[0] - q.d, B[1]) - q.c));
          // a = d ve b = c iken A, D'nin üstünden geçer; orada tek örnekte yön tanımsızdır.
          const kite = Math.hypot(A[0] - q.d, A[1]) < 1e-6 || Math.hypot(before.A[0] - q.d, before.A[1]) < 1e-6;
          if (error > 1e-6) wrong.push(`${at(q)} ${i}: boy ${error}`);
          const jump = Math.max(Math.hypot(A[0] - before.A[0], A[1] - before.A[1]), Math.hypot(B[0] - before.B[0], B[1] - before.B[1]));
          // Hızlı geçiş ile sıçrama ince adımda ayrılır: sürekli yol elliye bölününce adımları küçülür.
          if (!kite && jump > 0.8) {
            const fine = Array.from({ length: 51 }, (_, k) => poseAt(q, { phase: (TURN * (i - 1 + k / 50)) / steps, side }).B);
            const largest = Math.max(...fine.slice(1).map((p, k) => Math.hypot(p[0] - fine[k]![0], p[1] - fine[k]![1])));
            if (largest > jump / 4) wrong.push(`${at(q)} ${side} ${i}: sıçrama ${jump.toFixed(2)}`);
          }
          const [u, v] = [[A[0] - B[0], A[1] - B[1]], [q.d - B[0], -B[1]]] as const;
          const cos = (u[0]! * v[0]! + u[1]! * v[1]!) / (q.b * q.c);
          if (Math.abs(Math.cos(mu) - cos) > 1e-6) wrong.push(`${at(q)} ${i}: açı`);
          before = pose;
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kapalı biçim ile hareketin gezdiği yaylar aynıdır; en küçük aktarma açısı taramayla tutar', () => {
    const wrong: string[] = [];
    for (const q of GRID.filter((_, i) => i % 7 === 0)) {
      if (classify(q) === 'change-point') continue;
      const { input, output } = arcsOf(q, { phase: 0, side: 1 }, 1440);
      if (Math.abs(input.to - input.from - inputSweep(q)) > 2e-3) wrong.push(`${at(q)}: giriş ${input.to - input.from} ${inputSweep(q)}`);
      if (Math.abs(output.to - output.from - outputSweep(q)) > 2e-3) wrong.push(`${at(q)}: çıkış ${output.to - output.from} ${outputSweep(q)}`);
      let least = Infinity;
      for (let i = 0; i < 720; i++) least = Math.min(least, transmission(poseAt(q, { phase: (TURN * i) / 720, side: 1 }).mu));
      if (Math.abs(least - worstTransmission(q)) > 1e-3) wrong.push(`${at(q)}: μ ${least} ${worstTransmission(q)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('salınan giriş sınırında biyel ile çıkış düz dizilir (ölü konum)', () => {
    for (const q of [link(3, 6, 3, 7), link(7, 3, 6, 5), link(5, 7, 3, 6)]) {
      const range = inputRange(q);
      if (range.full) throw new Error('giriş salınmalı');
      for (const theta of [range.middle - range.reach, range.middle + range.reach]) expect(transmission(poseFor(q, theta, 1).mu)).toBeLessThan(1e-6);
    }
  });

  it('boy değişince hareket en yakın konumdan sürer', () => {
    const from = link(3, 6, 5, 7);
    for (const phase of [0.4, 1.3, 2.4, 4.8, 6]) {
      for (const side of [1, -1] as const) {
        const pose = poseAt(from, { phase, side });
        const near = link(3, 6, 4.8, 7);
        const next = poseAt(near, resume(near, pose));
        expect(Math.hypot(next.A[0] - pose.A[0], next.A[1] - pose.A[1])).toBeLessThan(1e-9);
        expect(Math.hypot(next.B[0] - pose.B[0], next.B[1] - pose.B[1])).toBeLessThan(0.5);
        const swinging = link(3, 6, 3, 7);
        const caught = poseAt(swinging, resume(swinging, pose));
        const range = inputRange(swinging);
        if (range.full) throw new Error('salınmalı');
        const angle = Math.atan2(pose.A[1], pose.A[0]);
        expect(Math.atan2(caught.A[1], caught.A[0])).toBeCloseTo(Math.max(-range.reach, Math.min(range.reach, angle)), 6);
        if (Math.abs(angle) < range.reach) expect(caught.side).toBe(pose.side);
        // Salınımdan dönmeye geri dönüş
        const back: Motion = resume(from, caught);
        expect(poseAt(from, back)).toMatchObject({ side: caught.side });
      }
    }
  });
});

describe('dört çubuk: elle hesaplanan sayılar ve tanım', () => {
  it('3, 6, 5, 7: giriş tam döner, çıkış 74° salınır, en küçük aktarma açısı 41,4°', () => {
    const q = fourbarSim.solve({ a: 3, b: 6, c: 5, d: 7 });
    // En yakın köşegen 7 − 3 = 4: cos μ = (36 + 25 − 16)/60 = 0,75. En uzak 10: (61 − 100)/60 = −0,65 → 49,5°.
    expect(q.transmission).toBeCloseTo(Math.acos(0.75) / DEG, 9);
    expect(q.inputSweep).toBe(360);
    // Çıkışın uçları: biyel ile giriş düz (9) ve katlı (3). cos ψ = (25 + 49 − 81)/70 ve (25 + 49 − 9)/70
    expect(q.outputSweep).toBeCloseTo((Math.acos(-0.1) - Math.acos(65 / 70)) / DEG, 9);
    expect(q).toMatchObject({ extremes: 10, middles: 11, outputCrank: false, changePoint: false });
  });

  it('3, 6, 3, 7: giriş 246° salınır', () => {
    const q = fourbarSim.solve({ a: 3, b: 6, c: 3, d: 7 });
    // Köşegen en çok 6 + 3 = 9 olabilir: cos θ = (9 + 49 − 81)/42
    expect(q.inputSweep).toBeCloseTo((2 * Math.acos(-23 / 42)) / DEG, 9);
    expect(q).toMatchObject({ extremes: 10, middles: 9, transmission: 0 });
  });

  it('kaydırıcıların ulaştığı her zincir kurulur; solve kırpmaz, kurulamayanı reddeder; normalize adıma oturtur', () => {
    const lengths = ['a', 'b', 'c', 'd'].map((id) => fourbarSim.range(id, {}));
    const shortest = lengths.map(({ min }) => min);
    for (const [i, { max }] of lengths.entries()) expect(max).toBeLessThan(shortest.reduce((sum, min, k) => (k === i ? sum : sum + min), 0));
    expect(fourbarSim.solve({ a: 40, b: 100, c: 80, d: 110 }).extremes).toBe(150);
    expect(() => parseLinkage({ a: 1, b: 2, c: 2, d: 5 })).toThrow(TypeError);
    expect(() => parseLinkage({ a: 0 })).toThrow(TypeError);
    expect(() => parseLinkage({ b: 'uzun' })).toThrow(TypeError);
    expect(fourbarSim.normalize({ a: 3.29, c: 99, d: Number.NaN })).toEqual({ a: 3.2, b: 6, c: 7.6, d: 7 });
    expect(() => fourbarSim.range('e', {})).toThrow();
  });
});
