import { describe, expect, it } from 'vitest';
import { massOf, massWithin, maxShear, polarMoment, shearAt, SHEAR_MODULUS, torqueWithin, twistOf, type Shaft } from '@/lib/physics/torsion';
import { parseTorsionParams, torsionSim, type TorsionParams } from '@/lib/sim/torsion.sim';

const steps = (min: number, count: number, step: number) => Array.from({ length: count }, (_, i) => Math.round((min + i * step) * 100) / 100);
const RATIOS = steps(0, 17, 0.05);
const TORQUES = steps(0, 21, 50);
const DIAMETERS = steps(40, 7, 5);
/** 17 oran × 21 tork × 7 çap */
const GRID: TorsionParams[] = RATIOS.flatMap((k) => TORQUES.flatMap((torque) => DIAMETERS.map((d) => ({ k, torque, d }))));
const solve = (state: Partial<TorsionParams>) => torsionSim.solve({ ...state }) as Record<string, number>;
const mm = (torque: number, d: number, k = 0): Shaft => ({ torque, d: d / 1000, k });
const relative = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-30);

/** Malzemenin `from`-`to` yarıçapları arasının taşıdığı tork: τ·r·(2πr dr) toplamı (orta nokta kuralı) */
function torqueBetween(shaft: Shaft, from: number, to: number, slices = 4000): number {
  const dr = (to - from) / slices;
  let sum = 0;
  for (let i = 0; i < slices; i++) {
    const r = from + (i + 0.5) * dr;
    sum += shearAt(shaft, r) * r * 2 * Math.PI * r * dr;
  }
  return sum;
}

describe('burulma: model', () => {
  it('elle hesaplanan durumlar: J, en büyük gerilme, dönme açısı ve kütle', () => {
    // [tork N·m, dış çap mm, k] → [J mm⁴, τ MPa, φ °, kütle kg]
    const rows: Array<[[number, number, number], [number, number, number, number]]> = [
      [[600, 40, 0], [251_327, 47.75, 1.71, 9.86]],
      [[600, 40, 0.5], [235_619, 50.93, 1.82, 7.4]],
      [[600, 40, 0.8], [148_384, 80.87, 2.9, 3.55]],
      [[600, 60, 0], [1_272_345, 14.15, 0.34, 22.2]],
      [[600, 50, 0.6], [534_071, 28.09, 0.8, 9.86]],
      [[900, 60, 0.5], [1_192_823, 22.64, 0.54, 16.65]],
    ];
    for (const [[torque, d, k], [j, tau, phi, mass]] of rows) {
      const shaft = mm(torque, d, k);
      const where = `${torque} ${d} ${k}`;
      expect(Math.round(polarMoment(shaft) * 1e12), where).toBe(j);
      expect(maxShear(shaft) / 1e6, where).toBeCloseTo(tau, 2);
      expect((twistOf(shaft) * 180) / Math.PI, where).toBeCloseTo(phi, 2);
      expect(massOf(shaft), where).toBeCloseTo(mass, 1);
    }
  });

  it('kesitteki gerilmelerin toplam momenti uygulanan torktur; içeride kalan bölümün payı dördüncü kuvvettir', () => {
    for (const d of [40, 55, 70]) {
      for (const k of [0, 0.25, 0.5, 0.8]) {
        const shaft = mm(600, d, k);
        expect(torqueBetween(shaft, (k * shaft.d) / 2, shaft.d / 2) / 600, `${d} ${k}`).toBeCloseTo(1, 6);
      }
    }
    const solid = mm(600, 40);
    for (const x of [0.25, 0.5, 0.75, 0.8]) {
      expect(torqueBetween(solid, 0, (x * solid.d) / 2) / 600, String(x)).toBeCloseTo(torqueWithin(x), 6);
      expect(massOf({ d: x * solid.d, k: 0 }) / massOf(solid), String(x)).toBeCloseTo(massWithin(x), 12);
    }
    // Yarı çaplı göbek: kütlenin dörtte biri, torkun on altıda biri. Eşit kalınlıktaki dört halka: %0,4, %5,9, %25,4, %68,4.
    expect([massWithin(0.5), torqueWithin(0.5)]).toEqual([1 / 4, 1 / 16]);
    const rings = [0.25, 0.5, 0.75, 1].map((x) => 100 * (torqueWithin(x) - torqueWithin(x - 0.25)));
    expect(rings.map((share) => share.toFixed(1))).toEqual(['0.4', '5.9', '25.4', '68.4']);
  });

  it('gerilme merkezde sıfırdır, yarıçapla doğru orantılı büyür, dış yüzeyde en büyüktür; delikte ve dışarıda yoktur', () => {
    for (const k of [0, 0.3, 0.8]) {
      const shaft = mm(1000, 40, k);
      const [inner, outer] = [(k * shaft.d) / 2, shaft.d / 2];
      expect(shearAt(shaft, 0)).toBe(0);
      expect(shearAt(shaft, outer * 1.001)).toBe(0);
      if (k > 0) expect(shearAt(shaft, inner * 0.999)).toBe(0);
      for (const part of [0, 0.4, 1]) {
        const r = inner + part * (outer - inner);
        expect(shearAt(shaft, r), `${k} ${part}`).toBeCloseTo((maxShear(shaft) * r) / outer, 3);
      }
    }
    expect(shearAt(mm(600, 40), 0.01) / maxShear(mm(600, 40))).toBeCloseTo(0.5, 12);
  });

  it('yüzeyin kayma açısı iki yoldan aynıdır: τ/G ve boyanan çizginin eğimi φ·(d/2)/L; dolu milde T = π·d³·τ/16', () => {
    for (const d of DIAMETERS) {
      for (const k of RATIOS) {
        const shaft = mm(750, d, k);
        expect(relative(maxShear(shaft) / SHEAR_MODULUS, twistOf(shaft) * (shaft.d / 2)), `${d} ${k}`).toBeLessThan(1e-12);
        expect(relative(twistOf(shaft, 3), 3 * twistOf(shaft, 1))).toBeLessThan(1e-12);
      }
      const solid = mm(750, d);
      expect(relative((Math.PI * solid.d ** 3 * maxShear(solid)) / 16, 750)).toBeLessThan(1e-12);
    }
  });

  it('aynı torkta çap iki katına çıkınca (k aynı) gerilme 1/8, dönme 1/16 olur; boy yalnızca dönmeyi değiştirir', () => {
    for (const k of [0, 0.5, 0.8]) {
      const [thin, thick] = [mm(300, 30, k), mm(300, 60, k)];
      expect(maxShear(thick) / maxShear(thin)).toBeCloseTo(1 / 8, 12);
      expect(twistOf(thick) / twistOf(thin)).toBeCloseTo(1 / 16, 12);
    }
  });

  it('kütleler eşitken boşluklu mil hem daha az gerilir hem daha az döner; 50 mm ve k = 0,6 mil, 40 mm dolu mille aynı kütlededir', () => {
    for (const k of RATIOS.slice(1)) {
      const [solid, hollow] = [mm(600, 40), mm(600, 40 / Math.sqrt(1 - k ** 2), k)];
      expect(relative(massOf(solid), massOf(hollow)), String(k)).toBeLessThan(1e-12);
      expect(maxShear(hollow), String(k)).toBeLessThan(maxShear(solid));
      expect(twistOf(hollow), String(k)).toBeLessThan(twistOf(solid));
    }
    expect(massOf(mm(600, 50, 0.6))).toBeCloseTo(massOf(mm(600, 40)), 12);
  });
});

describe('burulma: tanım', () => {
  it('kaydırıcıların ızgarası 17 oran, 21 tork ve 7 çaptır; en büyük gerilme 134,8 MPa, kaymada akmanın altındadır; en büyük dönme 4,83°', () => {
    const gridOf = (id: string) => {
      const { min, max, step } = torsionSim.range(id, {});
      return steps(min, Math.round((max - min) / step) + 1, step);
    };
    expect([gridOf('k'), gridOf('torque'), gridOf('d')]).toEqual([RATIOS, TORQUES, DIAMETERS]);
    expect(GRID).toHaveLength(2499);
    const all = GRID.map(solve);
    const top = (id: string) => Math.max(...all.map((q) => q[id]!));
    expect(top('tau')).toBeCloseTo(134.8, 1);
    expect(top('tau')).toBeLessThan(250 / Math.sqrt(3));
    expect(top('phi')).toBeCloseTo(4.83, 2);
  });

  it('dolu mille karşılaştırma yalnızca orana bağlıdır: k = 0,5 iken kütle %75, gerilme %107; k = 0,8 iken %36 ve %169', () => {
    const wrong = GRID.filter((state) => {
      const q = solve(state);
      const [mass, core] = [100 * (1 - state.k ** 2), 100 * state.k ** 4];
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
      const ratio = state.torque === 0 ? Number.isNaN(q.tauPercent!) : near(q.tauPercent!, 100 / (1 - state.k ** 4)) && near((100 * q.tau!) / q.tauSolid!, q.tauPercent!);
      return !ratio || !near(q.massPercent!, mass) || !near((100 * q.mass!) / q.massSolid!, mass) || !near(q.coreMass!, 100 - mass) || !near(q.coreTorque!, core);
    });
    expect(wrong).toEqual([]);
    const rounded = (k: number) => [solve({ k }).massPercent, solve({ k }).tauPercent].map((value) => Math.round(value!));
    expect([rounded(0), rounded(0.5), rounded(0.8)]).toEqual([[100, 100], [75, 107], [36, 169]]);
    // Dolu mil sütunu aynı torku ve aynı dış çapı taşır.
    const [q, solid] = [solve({ torque: 850, d: 55, k: 0.7 }), solve({ torque: 850, d: 55, k: 0 })];
    for (const id of ['tau', 'phi', 'inertia', 'mass']) expect(q[`${id}Solid`], id).toBe(solid[id]);
    expect(q.bore).toBeCloseTo(38.5, 9);
  });

  it('etkileşim değeri aralığa ve adıma oturur, bozuk değer önceki değerde kalır; hesap yolu kırpmaz ve bozuk değerde hata verir', () => {
    expect(torsionSim.normalize({ k: 0.93, torque: 1234, d: 51 })).toEqual({ k: 0.8, torque: 1000, d: 50 });
    expect(torsionSim.normalize({ k: Number.NaN, d: 'kalın' }, { k: 0.35, torque: 150, d: 65 })).toEqual({ k: 0.35, torque: 150, d: 65 });
    expect(RATIOS.map((k) => torsionSim.normalize({ k }).k)).toEqual(RATIOS);
    expect(solve({ torque: 2000, d: 40, k: 0 }).tau).toBeCloseTo(159.15, 2);
    for (const params of [{ k: 1 }, { k: -0.1 }, { d: 0 }, { torque: -50 }, { torque: 'çok' }, { d: Number.NaN }]) expect(() => parseTorsionParams(params as never), JSON.stringify(params)).toThrow(TypeError);
    expect(() => torsionSim.range('boy', {})).toThrow(/sayısal bir parametre değil/);
  });

  it('oranın sıfırı sözle okunur', () => {
    const { valueText } = torsionSim.params.find((param) => param.id === 'k') as { valueText: (value: number) => string };
    expect([valueText(0), valueText(0.5)]).toEqual(['0, dolu mil', '0,50']);
  });
});
