import { describe, expect, it } from 'vitest';
import { CURVES, MATERIALS, NECK_FRACTURE, NECK_SHARE, curveOf, diameterRatio, permanentStrain, pullTo, type MaterialId } from '@/lib/physics/tensile';
import { PULL_RANGES, parseTensileParams, tensileSim, tensileText } from '@/lib/sim/tensile.sim';
import type { SimParams } from '@/lib/sim/types';

const IDS = Object.keys(MATERIALS) as MaterialId[];
const range = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const at = (id: MaterialId, percent: number) => pullTo(CURVES[id], percent / 100)!;

describe('çekme deneyinin fiziği', () => {
  // Elle: K = σ_akma(1 + e_a)/ln(1 + e_a)ⁿ; tepe eⁿ - 1'de; kopma ε_b = 0,5'te.
  it.each([
    ['aluminium', 0.4, 416.9, 16.18, 25.85, 351.9],
    ['steel', 0.14, 486.6, 16.18, 25.89, 410.8],
    ['strong', 0.28, 726.6, 10.52, 21.33, 572.1],
  ] as const)('%s: akma uzaması, çekme dayanımı, tepe ve kopma elle hesaba uyar', (id, first, ultimate, peak, end, last) => {
    const c = CURVES[id];
    const { e, yield: limit, n } = MATERIALS[id];
    expect(100 * c.yield.strain).toBeCloseTo(first, 9);
    const strength = (limit * (1 + first / 100)) / Math.log(1 + first / 100) ** n;
    expect(c.peak.stress).toBeCloseTo(strength * n ** n * Math.exp(-n), 6);
    expect([c.peak.stress, 100 * c.peak.strain]).toEqual([expect.closeTo(ultimate, 1), expect.closeTo(peak, 2)]);
    expect([c.fracture.stress, 100 * c.fracture.strain]).toEqual([expect.closeTo(last, 1), expect.closeTo(end, 2)]);
    expect(at(id, first / 2).stress).toBeCloseTo((1000 * e * first) / 200, 9);
  });

  it('eğri akmada ve tepede süreklidir; tepeye kadar artar, sonra azalır', () => {
    for (const id of IDS) {
      const c = CURVES[id];
      for (const { strain, stress } of [c.yield, c.peak, c.fracture]) {
        expect(pullTo(c, strain * (1 - 1e-9))!.stress).toBeCloseTo(stress, 3);
        if (strain < c.fracture.strain) expect(pullTo(c, strain * (1 + 1e-9))!.stress).toBeCloseTo(stress, 3);
      }
      const wrong: number[] = [];
      for (let e = 0; e < c.fracture.strain - 1e-4; e += 1e-4) {
        const rises = pullTo(c, e + 1e-4)!.stress > pullTo(c, e)!.stress;
        if (Math.abs(e - c.peak.strain) > 2e-4 && rises !== e < c.peak.strain) wrong.push(e);
      }
      expect(wrong, id).toEqual([]);
      expect(pullTo(c, c.fracture.strain * 1.0001)).toBeNull();
    }
  });

  it('gerçek gerilme her yerde artar; tepede artış hızı gerilmenin kendisine eşittir', () => {
    for (const id of IDS) {
      const c = CURVES[id];
      const real = (e: number) => {
        const { stress, neck } = pullTo(c, e)!;
        return stress * Math.exp(neck);
      };
      for (let e = 0; e < c.fracture.strain - 1e-3; e += 1e-3) expect(real(e + 1e-3)).toBeGreaterThan(real(e));
      // Considère: dσg/dε = σg; ε = ln(1 + e).
      const [low, high] = [Math.expm1(c.n - 1e-5), Math.expm1(c.n - 1e-6)];
      expect((real(high) - real(low)) / 9e-6 / real(high)).toBeCloseTo(1, 3);
    }
  });

  it('tepeden sonra uzama yalnızca boyundadır: parçaların uzaması toplamı verir, boynun dışı geri çekilir', () => {
    for (const id of IDS) {
      const c = CURVES[id];
      for (const share of [0.1, 0.5, 0.9]) {
        const strain = c.peak.strain + share * (c.fracture.strain - c.peak.strain);
        const { stress, body, neck } = pullTo(c, strain)!;
        expect((1 - NECK_SHARE) * (1 + body) + NECK_SHARE * Math.exp(neck)).toBeCloseTo(1 + strain, 9);
        expect(body).toBeLessThan(c.peak.strain);
        expect((c.peak.stress - stress) / (c.peak.strain - body)).toBeCloseTo(c.modulus, 3);
        expect(neck).toBeGreaterThan(c.n);
        // Kuvvet her kesitte aynıdır: gerçek gerilme × kalan alan = ilk kesite göre gerilme.
        expect(c.strength * neck ** c.n * diameterRatio(neck) ** 2).toBeCloseTo(stress, 6);
      }
      expect(diameterRatio(NECK_FRACTURE)).toBeCloseTo(0.779, 3);
    }
  });

  it('iniş her noktadan ilk rampaya paraleldir; akmadan önce kalıcı uzama yoktur', () => {
    for (const id of IDS) {
      const c = CURVES[id];
      for (let e = 0; e < c.fracture.strain; e += 5e-4) {
        const { stress } = pullTo(c, e)!;
        const left = permanentStrain(c, e, stress);
        if (e <= c.yield.strain) expect(left).toBe(0);
        else expect(stress / (e - left)).toBeCloseTo(c.yield.stress / c.yield.strain, 3);
      }
    }
  });

  it('eksi uzama hata verir; başka bir malzemenin eğrisi de kurulur', () => {
    for (const bad of [-0.01, Number.NaN]) expect(() => pullTo(CURVES.steel, bad)).toThrow(RangeError);
    expect(100 * curveOf({ e: 110, yield: 220, n: 0.2 }).yield.strain).toBeCloseTo(0.2, 9);
  });
});

describe('tensile tanımı', () => {
  type Solved = Record<string, number> & Record<'yielded' | 'necked' | 'broken', boolean>;
  const start = tensileSim.normalize({});
  const solve = (patch: SimParams) => tensileSim.solve({ ...start, ...patch }) as unknown as Solved;

  it.each([
    ['aluminium', 337.4, 0.48, 1.02],
    ['steel', 393.9, 0.2, 1.3],
    ['strong', 654.0, 0.33, 1.17],
  ])('%s: yüzde 1,5 uzamadan bırakılınca geri dönen ve kalan', (material, held, back, left) => {
    const loaded = solve({ material });
    const free = solve({ material, release: 100 });
    expect(loaded.stress).toBeCloseTo(held, 1);
    expect([loaded.strain, loaded.elastic, loaded.recovered]).toEqual([expect.closeTo(1.5, 9), expect.closeTo(back, 2), expect.closeTo(0, 9)]);
    expect([free.stress, free.elastic, free.recovered]).toEqual([0, 0, expect.closeTo(back, 2)]);
    expect([free.strain, free.permanent, loaded.permanent]).toEqual([expect.closeTo(left, 2), expect.closeTo(left, 2), free.permanent]);
  });

  it('nokta inişte E eğimli doğru üstündedir; yeniden akma bıraktığı gerilmededir', () => {
    for (const material of IDS)
      for (const pull of [0.1, 0.14, 0.4, 0.7, 1.5, 12, 20]) {
        const top = solve({ material, pull });
        expect(top.reyield).toBeCloseTo(top.yielded ? top.stress! : MATERIALS[material].yield, 6);
        for (const release of [1, 40, 99]) {
          const q = solve({ material, pull, release });
          expect((top.stress! - q.stress!) / (top.strain! - q.strain!)).toBeCloseTo(CURVES[material].modulus / 100, 4);
          expect([q.reyield, q.permanent]).toEqual([top.reyield, top.permanent]);
        }
      }
  });

  it('akma uzaması üç malzemede de kaydırıcının bir adımıdır ve orada kalıcı uzama yoktur', () => {
    for (const [material, first] of [['aluminium', 0.4], ['steel', 0.14], ['strong', 0.28]] as const) {
      expect(range(PULL_RANGES.near)).toContain(first);
      expect(solve({ material, pull: first })).toMatchObject({ yielded: false, permanent: 0, reyield: MATERIALS[material].yield });
      expect(solve({ material, pull: first + 0.02 })).toMatchObject({ yielded: true });
    }
  });

  it('kopan numunede yük kalmaz: elastik pay geri döner, uzama kalıcı uzamadır; yeniden akma tanımsızdır', () => {
    const last = solve({ view: 'whole', pull: 25.5 });
    for (const release of [0, 60]) {
      const gone = solve({ view: 'whole', pull: 26, release });
      expect([last.necked, last.broken, gone.necked, gone.broken]).toEqual([true, false, false, true]);
      expect([gone.stress, gone.elastic, gone.trueStress]).toEqual([0, 0, 0]);
      expect([gone.permanent, gone.strain]).toEqual([expect.closeTo(25.34, 2), gone.permanent]);
      expect([gone.reyield, tensileText(gone, 'reyield'), tensileText(gone, 'stress')]).toEqual([Number.NaN, '—', '0\u202fMPa']);
    }
    expect(range(PULL_RANGES.whole).filter((pull) => solve({ material: 'strong', pull }).broken)[0]).toBe(21.5);
  });

  it('bakış değişince deney baştan başlar, malzeme kalır; başka değişiklik öbür kontrole dokunmaz', () => {
    const moved = tensileSim.normalize({ pull: 0.8, release: 60, material: 'steel' }, start);
    expect(moved).toEqual({ view: 'near', pull: 0.8, release: 60, material: 'steel' });
    expect(tensileSim.normalize({ view: 'whole' }, moved)).toEqual({ view: 'whole', pull: 1.5, release: 0, material: 'steel' });
    expect(tensileSim.normalize({ view: 'near' }, moved)).toEqual(moved);
    expect(tensileSim.normalize({ pull: 0.9 }, moved)).toEqual({ ...moved, pull: 0.9 });
    for (const view of ['near', 'whole'] as const) expect(range(PULL_RANGES[view])).toContain(1.5);
  });

  it('yeniden çekmenin yolu görünen bir ipucunda yazar ve modele uyar: aynı çubuk, bıraktığı gerilmeye çıkar', () => {
    const climb = [100, 60, 20, 0].map((release) => solve({ release }));
    expect(climb.map(({ stress }) => Math.round(stress!))).toEqual([0, 135, 270, 337]);
    expect(climb.map(({ permanent }) => permanent!.toFixed(2))).toEqual(['1.02', '1.02', '1.02', '1.02']);
    // Kalıcı uzama küçülmez: daha az çekilmiş çubuk başka bir çubuktur.
    expect(solve({ pull: 1 }).permanent).toBeLessThan(climb[0]!.permanent!);
    const way = climb[1]!.stress! > climb[0]!.stress! ? 'azalt' : 'artır';
    expect(tensileSim.params.find(({ id }) => id === 'view')?.hint).toBe(
      `Aynı çubuğu yeniden çekmek için yükün bırakılan payını ${way}. Bakışı değiştirmek ya da çekmeyi azaltmak, yeni bir çubukla başlamaktır.`,
    );
    // Kaydırıcının altında ipucu gösterilmez (`ParamControls`): oraya yazılan metin ekrana çıkmazdı.
    for (const param of tensileSim.params) if (param.kind === 'number') expect(param.hint, param.id).toBeUndefined();
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; anlamsız girdi çözülmez', () => {
    const broken = { view: 'yok', pull: 9, release: -4, material: 7 } as unknown as SimParams;
    expect(tensileSim.normalize(broken)).toEqual({ view: 'near', pull: 2, release: 0, material: 'aluminium' });
    expect(tensileSim.normalize({ view: 'whole', pull: 12.3, release: 33.4 }).pull).toBe(12.5);
    expect(tensileSim.normalize({ pull: Number.NaN }, start).pull).toBe(1.5);
    expect(parseTensileParams({ pull: 9 }).pull).toBe(9);
    for (const params of [{ view: 'x' }, { pull: -1 }, { release: 101 }, { material: 'bakır' }] as SimParams[]) expect(() => tensileSim.solve(params)).toThrow(TypeError);
    expect(() => tensileSim.range('view', start)).toThrow('sayısal bir parametre değil');
  });
});
