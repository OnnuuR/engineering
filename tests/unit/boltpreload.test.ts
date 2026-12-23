import { describe, expect, it } from 'vitest';
import { M12, PROOF_LOAD, solveJoint } from '@/lib/physics/boltpreload';
import { BOLT_RANGES, boltpreloadSim, jointOf, parseBoltParams, type BoltParams } from '@/lib/sim/boltpreload.sim';
import type { SimParams } from '@/lib/sim/types';

/**
 * İkinci yol: Φ ve ayrılma formülü kullanılmaz. Baş ile somunun ek açılması Δ, üst parçanın dengesinden ikiye bölmeyle
 * bulunur: cıvata ön yük + Δ ile çeker, parçalar en az sıfır olmak üzere ön yük − oran·Δ ile iter (k_c = 1).
 */
function springs({ load, preload, ratio }: BoltParams): { bolt: number; clamp: number; gap: number } {
  let [low, high] = [0, 100];
  const push = (delta: number) => Math.max(0, preload - ratio * delta);
  for (let i = 0; i < 60; i++) {
    const delta = (low + high) / 2;
    if (preload + delta - push(delta) < load) low = delta;
    else high = delta;
  }
  return { bolt: preload + high, clamp: push(high), gap: Math.max(0, high - preload / ratio) };
}

const steps = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const STATES: BoltParams[] = steps(BOLT_RANGES.ratio).flatMap((ratio) => steps(BOLT_RANGES.preload).flatMap((preload) => steps(BOLT_RANGES.load).map((load) => ({ load, preload, ratio }))));
const solve = (load: number, preload: number, ratio: number) => boltpreloadSim.solve({ load, preload, ratio }) as Record<string, number>;

describe('ön yüklü bağlantının modeli', () => {
  it('bütün ızgarada iki yayın ikiye bölmeyle bulunan dengesiyle aynıdır; her durumda F_c = F_p + P', () => {
    expect(STATES).toHaveLength(41 * 41 * 9);
    const wrong = STATES.filter((p) => {
      const [found, other] = [jointOf(p), springs(p)];
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
      const balanced = near(found.bolt, found.clamp + p.load) && found.clamp >= 0 && found.bolt >= Math.max(p.preload, p.load) - 1e-9;
      return !(balanced && near(found.bolt, other.bolt) && near(found.clamp, other.clamp) && near(found.gap, other.gap));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('elle hesaplanan durumlar', () => {
    // [P, F_ön, oran] → [F_c, F_p, ayrılma]. Ör. oran 4: Φ = 1/5; 20 + 10/5 = 22, 20 − 8 = 12, 20 × 5/4 = 25
    const rows: Array<[[number, number, number], [number, number, number]]> = [
      [[10, 20, 4], [22, 12, 25]],
      [[20, 20, 4], [24, 4, 25]],
      [[10, 5, 4], [10, 0, 6.25]],
      [[10, 20, 1], [25, 15, 40]],
      [[10, 20, 9], [21, 11, 200 / 9]],
      [[10, 30, 4], [32, 22, 37.5]],
      [[24, 20, 4], [24.8, 0.8, 25]],
      [[16, 24, 3], [28, 12, 32]],
      [[12, 18, 5], [20, 8, 21.6]],
      [[40, 40, 1], [60, 20, 80]],
    ];
    for (const [[load, preload, ratio], [bolt, clamp, separation]] of rows) {
      const q = solve(load, preload, ratio);
      expect([q.bolt, q.clamp, q.separation], `${load}, ${preload}, ${ratio}`).toEqual([bolt, clamp, separation].map((value) => expect.closeTo(value, 9)));
      expect([q.added, q.relief]).toEqual([expect.closeTo(bolt - preload, 9), expect.closeTo(preload - clamp, 9)]);
    }
    expect(Math.max(...STATES.map((p) => jointOf(p).bolt))).toBe(60);
  });

  it('ayrılmadan önce cıvataya dış yükün %10’u ile %50’si arasında bir pay düşer; payı ön yük değil rijitlik belirler, ayrılmayı ön yük geciktirir', () => {
    const wrong = STATES.filter(({ load, preload, ratio }) => {
      const q = jointOf({ load, preload, ratio });
      if (q.share !== jointOf({ load: 0, preload: 1, ratio }).share || Math.abs(q.share * (1 + ratio) - 1) > 1e-12) return true;
      if (Math.abs(jointOf({ load, preload: 2 * preload, ratio }).separation - 2 * q.separation) > 1e-9) return true;
      if (load === 0 || q.gap > 0) return false;
      const part = (q.bolt - preload) / load;
      return part < 0.1 - 1e-9 || part > 0.5 + 1e-9;
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    for (const ratio of steps(BOLT_RANGES.ratio).slice(1)) expect(solve(10, 20, ratio).share).toBeLessThan(solve(10, 20, ratio - 1).share!);
  });

  it('ayrılma sınırında basma tam sıfırdır, boşluk yoktur; bir adım sonra boşluk açılır ve çekme dış yükün kendisidir', () => {
    const edge = STATES.filter(({ load, preload, ratio }) => load > 0 && preload * (ratio + 1) === load * ratio);
    expect(edge.length).toBeGreaterThan(50);
    for (const p of edge) {
      expect([jointOf(p).clamp, jointOf(p).gap, jointOf(p).bolt], JSON.stringify(p)).toEqual([0, 0, p.load]);
      const { gap, bolt, clamp } = jointOf({ ...p, load: p.load + 1 });
      expect([gap, bolt, clamp]).toEqual([1, p.load + 1, 0]);
    }
    expect(boltpreloadSim.solve({ load: 25, preload: 20, ratio: 4 }).open).toBe(false);
    expect(boltpreloadSim.solve({ load: 26, preload: 20, ratio: 4 }).open).toBe(true);
  });

  it('dış yük 0 ile 10 kN arasında gidip gelirken çekmenin genliği: ön yüksüz 5, az sıkılı 2,5, sıkılı 1 kN', () => {
    const amplitude = (preload: number) => (solve(10, preload, 4).bolt! - solve(0, preload, 4).bolt!) / 2;
    expect([0, 5, 20].map(amplitude)).toEqual([5, 2.5, 1].map((value) => expect.closeTo(value, 9)));
  });

  it('kuvvetler yalnızca rijitliklerin oranına bağlıdır; anlamsız girdi hata verir', () => {
    const joint = { preload: 24, load: 16, boltStiffness: 300, partStiffness: 900 };
    const { share, bolt, clamp, separation } = solveJoint(joint);
    expect([share, bolt, clamp, separation]).toEqual([0.25, 28, 12, 32]);
    expect(solveJoint({ ...joint, boltStiffness: 3, partStiffness: 9 }).bolt).toBe(28);
    for (const bad of [{ preload: -1 }, { load: Number.NaN }, { boltStiffness: 0 }, { partStiffness: -2 }]) expect(() => solveJoint({ ...joint, ...bad })).toThrow(RangeError);
  });

  it('M12, 8.8 kalite cıvatanın kalıcı uzama sınırı 84,3 mm² × 580 MPa = 48,9 kN', () => {
    expect(M12).toEqual({ area: 84.3, proof: 580 });
    expect(PROOF_LOAD).toBeCloseTo(48.894, 9);
    const yields = STATES.filter((p) => boltpreloadSim.solve({ ...p }).yields);
    expect(yields.every((p) => springs(p).bolt > 48.894)).toBe(true);
    // Uyarı yalnızca parçalar sıkılıyken çıkar (ayrılınca F_c = P ≤ 40) ve tablonun yazdığı sayıyla çelişmez.
    expect(yields.every((p) => jointOf(p).clamp > 0)).toBe(true);
    expect(STATES.filter((p) => Math.abs(jointOf(p).bolt - PROOF_LOAD) < 0.06)).toEqual([]);
    // 29 + 40/2 = 49 kN sınırın üstünde, 28 + 20 = 48 kN altındadır.
    expect([[40, 29, 1], [40, 28, 1], [10, 20, 4]].map(([load, preload, ratio]) => boltpreloadSim.solve({ load: load!, preload: preload!, ratio: ratio! }).yields)).toEqual([true, false, false]);
  });
});

describe('bağlantının tanımı', () => {
  it('aralıklar ve açılış; normalize adıma oturtur ve bozuk değeri onarır, hesap yolu kırpmaz', () => {
    expect(BOLT_RANGES).toEqual({ load: { min: 0, max: 40, step: 1 }, preload: { min: 0, max: 40, step: 1 }, ratio: { min: 1, max: 9, step: 1 } });
    expect(boltpreloadSim.normalize({})).toEqual({ load: 0, preload: 20, ratio: 4 });
    expect(boltpreloadSim.normalize({ load: 9.6, preload: 99, ratio: 0 })).toEqual({ load: 10, preload: 40, ratio: 1 });
    expect(boltpreloadSim.normalize({ load: 'x' }, { load: 7, preload: 5, ratio: 3 })).toEqual({ load: 7, preload: 5, ratio: 3 });
    expect(parseBoltParams({ load: 100, ratio: 2.5 })).toEqual({ load: 100, preload: 20, ratio: 2.5 });
    const wrong: SimParams[] = [{ load: -1 }, { preload: 'x' }, { ratio: 0 }, { ratio: Number.NaN }];
    for (const bad of wrong) expect(() => parseBoltParams(bad)).toThrow(TypeError);
    expect(() => boltpreloadSim.range('share', {})).toThrow('sayısal bir parametre değil');
  });

  it('rijitlik oranı sözle okunur; ipucu oranın ne olduğunu söyler', () => {
    const ratio = boltpreloadSim.params.find(({ id }) => id === 'ratio')!;
    expect(ratio.hint).toBe('Parçaların rijitliği, cıvatanınkinin kaç katı? Yumuşak conta oranı küçültür.');
    expect(ratio.kind === 'number' && [1, 4].map((value) => ratio.valueText?.(value))).toEqual(['parçalar ile cıvata eşit rijitlikte', 'parçalar cıvatadan 4 kat rijit']);
  });
});
