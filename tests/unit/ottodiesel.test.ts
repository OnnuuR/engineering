import { describe, expect, it } from 'vitest';
import { V_MAX, cycleCurves, solveCycle, type CycleKind, type CycleResult } from '@/lib/physics/ottodiesel';
import { ottodieselSim, parseOttoDieselParams } from '@/lib/sim/ottodiesel.sim';

const RATIOS: Readonly<Record<CycleKind, number[]>> = {
  otto: Array.from({ length: 7 }, (_, i) => 6 + i),
  diesel: Array.from({ length: 13 }, (_, i) => 10 + i),
};
const HEATS = Array.from({ length: 9 }, (_, i) => 400 + 100 * i);
/** Kontrollerin bütün durumları, çevrim çevrim */
const grid = (['otto', 'diesel'] as const).flatMap((kind) => RATIOS[kind].flatMap((r) => HEATS.map((q) => ({ kind, r, q, cycle: solveCycle(kind, { r, q }) }))));

/** İkinci yol: verimin kapalı formülü, sabitler elle yazılı */
const closed = (r: number, cutoff: number): number => 1 - r ** -0.4 * (cutoff === 1 ? 1 : (cutoff ** 1.4 - 1) / (1.4 * (cutoff - 1)));
/** Üçüncü yol: kapalı eğri boyunca ∮P dv, köşelerin arasında P·v^1,4 sabit; Simpson kuralı */
function loopWork({ corners: [c1, c2, c3, c4] }: CycleResult): number {
  const under = (a: { v: number; p: number }, b: { v: number; p: number }): number => {
    const n = 2000;
    const h = (b.v - a.v) / n;
    const p = (i: number) => a.p * (a.v / (a.v + i * h)) ** 1.4;
    return (Array.from({ length: n + 1 }, (_, i) => p(i) * (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2)).reduce((x, y) => x + y) * h) / 3;
  };
  return under(c1, c2) + ((c2.p + c3.p) / 2) * (c3.v - c2.v) + under(c3, c4);
}

describe('ideal Otto ve Diesel çevrimi', () => {
  it('elle hesaplanan köşeler: r = 10, 800 kJ/kg', () => {
    // 10^0,4 = 2,51189; 10^1,4 = 25,1189; cp = 1,4 × 0,718 = 1,0052 kJ/kg·K; v₁ = 0,2872 × 300 / 100
    expect(V_MAX).toBeCloseTo(0.8616, 4);
    const [otto, diesel] = [solveCycle('otto', { r: 10, q: 800 }), solveCycle('diesel', { r: 10, q: 800 })];
    const want = {
      otto: [[0.8616, 100, 300], [0.08616, 2511.89, 753.57], [0.08616, 6225.9, 1867.77], [0.8616, 247.86, 743.57]],
      diesel: [[0.8616, 100, 300], [0.08616, 2511.89, 753.57], [0.17715, 2511.89, 1549.43], [0.8616, 274.33, 822.98]],
    };
    for (const [cycle, corners] of [[otto, want.otto], [diesel, want.diesel]] as const)
      cycle.corners.forEach(({ v, p, t }, i) => [v, p, t].forEach((got, k) => expect(Math.abs(got / corners[i]![k]! - 1), `${i + 1}. köşe`).toBeLessThan(1e-4)));
    expect([otto.w, otto.qout, 100 * otto.efficiency].map((x) => x.toFixed(1))).toEqual(['481.5', '318.5', '60.2']);
    expect([diesel.w, diesel.qout, 100 * diesel.efficiency].map((x) => x.toFixed(1))).toEqual(['424.5', '375.5', '53.1']);
    expect([otto.cutoff, diesel.cutoff.toFixed(3)]).toEqual([1, '2.056']);
  });

  it('verim, kapalı formülle ve ∮P dv ile aynıdır; enerji dengesi ve ideal gaz bağıntısı her köşede tutar', () => {
    expect(loopWork(solveCycle('otto', { r: 10, q: 800 }))).toBeCloseTo(481.51, 1);
    expect(loopWork(solveCycle('diesel', { r: 10, q: 800 }))).toBeCloseTo(424.5, 1);
    const wrong = grid.filter(({ r, q, cycle }) => {
      const { corners, cutoff, w, qout, efficiency } = cycle;
      const gas = corners.every(({ v, p, t }) => Math.abs((p * v) / (0.2872 * t) - 1) < 1e-9);
      return !gas || Math.abs(closed(r, cutoff) - efficiency) > 1e-9 || Math.abs(loopWork(cycle) - w) > 0.01 || Math.abs(q - w - qout) > 1e-9 || !(qout > 0);
    });
    expect(wrong).toEqual([]);
  });

  it('tek fark ısıtmadadır: Otto\'da hacim, Diesel\'de basınç sabit; öbür üç adım aynı türdendir', () => {
    for (const { kind, r, q, cycle } of grid) {
      const [c1, c2, c3, c4] = cycle.corners;
      if (kind === 'otto') expect([c3.v, c3.p > c2.p]).toEqual([c2.v, true]);
      else expect([c3.p, c3.v > c2.v]).toEqual([c2.p, true]);
      expect(c3.t).toBeCloseTo(c2.t + q / (kind === 'otto' ? 0.718 : 1.0052), 6);
      expect([c4.v, c1.v / c2.v]).toEqual([c1.v, expect.closeTo(r, 9)]);
      const { compression, expansion } = cycleCurves(cycle);
      for (const [curve, from, to] of [[compression, c1, c2], [expansion, c3, c4]] as const) {
        expect(curve[0]).toEqual([from.v, from.p]);
        expect(curve.at(-1)).toEqual([expect.closeTo(to.v, 9), expect.closeTo(to.p, 6)]);
        for (const [v, p] of curve) expect(p * v ** 1.4).toBeCloseTo(from.p * from.v ** 1.4, 6);
      }
    }
  });

  it('Otto verimi yalnızca r\'ye bağlıdır; Diesel verimi ısıyla düşer; ikisi de r ile artar', () => {
    const eta = (kind: CycleKind, r: number, q: number) => solveCycle(kind, { r, q }).efficiency;
    for (const q of HEATS) {
      for (const r of RATIOS.otto) {
        expect(eta('otto', r, q)).toBeCloseTo(eta('otto', r, 400), 12);
        if (r > 6) expect(eta('otto', r, q)).toBeGreaterThan(eta('otto', r - 1, q));
      }
      for (const r of RATIOS.diesel) {
        if (r > 10) expect(eta('diesel', r, q)).toBeGreaterThan(eta('diesel', r - 1, q));
        if (q > 400) expect(eta('diesel', r, q)).toBeLessThan(eta('diesel', r, q - 100));
      }
      // Aynı oran ve aynı ısıda Otto öndedir (6 ile 22 arasında).
      for (let r = 6; r <= 22; r++) expect(eta('otto', r, q)).toBeGreaterThan(eta('diesel', r, q));
    }
    expect([6, 8, 10, 12].map((r) => (100 * eta('otto', r, 800)).toFixed(1))).toEqual(['51.2', '56.5', '60.2', '63.0']);
    expect([400, 800, 1200].map((q) => (100 * eta('diesel', 10, q)).toFixed(1))).toEqual(['56.4', '53.1', '50.1']);
    expect((100 * eta('diesel', 18, 800)).toFixed(1)).toBe('63.9');
    // Otto 10'dayken Diesel ilk kez 15'te öne geçer.
    expect(RATIOS.diesel.find((r) => eta('diesel', r, 800) > eta('otto', 10, 800))).toBe(15);
  });

  it('en yüksek basınç 10 MPa\'nın altındadır; bozuk girdi hata verir', () => {
    const top = grid.reduce((a, b) => (b.cycle.corners[2].p > a.cycle.corners[2].p ? b : a));
    expect([top.kind, top.r, top.q, Math.round(top.cycle.corners[2].p)]).toEqual(['otto', 12, 1200, 9928]);
    for (const input of [{ r: 1, q: 800 }, { r: 10, q: 0 }, { r: Number.NaN, q: 800 }, { r: 10, q: Infinity }]) expect(() => solveCycle('otto', input)).toThrow(RangeError);
  });
});

describe('Otto-Diesel simülasyon tanımı', () => {
  it('etkileşim yolu aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(ottodieselSim.normalize({ ro: 40, rd: 11.4, q: Number.NaN }, { ro: 9, rd: 12, q: 500 })).toEqual({ ro: 12, rd: 11, q: 500 });
    expect(ottodieselSim.normalize({ q: 849 }, {})).toEqual({ ro: 10, rd: 16, q: 800 });
    expect(parseOttoDieselParams({ rd: 24 })).toEqual({ ro: 10, rd: 24, q: 800 });
    expect(() => ottodieselSim.solve({ rd: 'çok' })).toThrow(TypeError);
    expect(() => ottodieselSim.solve({ ro: 0.5 })).toThrow(RangeError);
  });

  it('sıkışma sonundaki sıcaklık °C, basınç MPa; "Diesel önde" bayrağı tablonun yazdığı değerlere bakar', () => {
    const solved = ottodieselSim.solve({ ro: 10, rd: 18, q: 800 }) as Record<string, number>;
    expect([solved.t2O, solved.t2D].map((x) => x!.toFixed(0))).toEqual(['480', '680']);
    expect([solved.p3O, solved.p3D].map((x) => x!.toFixed(2))).toEqual(['6.23', '5.72']);
    // r = 12'ye karşı 17: ikisi de "63,0" yazılır, hiçbiri önde sayılmaz.
    const tie = ottodieselSim.solve({ ro: 12, rd: 17, q: 800 }) as Record<string, number | boolean>;
    expect(tie.etaD as number).toBeGreaterThan(tie.etaO as number);
    expect(tie.ahead).toBe(false);
    expect([18, 16].map((rd) => ottodieselSim.solve({ ro: 12, rd, q: 800 }).ahead)).toEqual([true, false]);
  });
});
