import { describe, expect, it } from 'vitest';
import { CONTINUITY_PROFILE, areaAt, middleBlend, solveContinuity } from '@/lib/physics/continuity';
import { FLUIDS } from '@/lib/physics/fluids';
import { MACH_LIMIT } from '@/lib/physics/venturi';
import { formatById } from '@/lib/sim/display';
import {
  CONTINUITY_A1_CM2,
  CONTINUITY_SLICE_L,
  continuitySim,
  parseContinuityParams,
  type ContinuityParams,
} from '@/lib/sim/continuity.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { modelState } from '@/lib/sim/validity';

const solve = (params: Partial<ContinuityParams> = {}): SimQuantities => continuitySim.solve({ ...params });
const num = (quantities: SimQuantities, id: string): number => quantities[id] as number;

/** Bir akışkanın kaydırıcı aralığındaki her değer: debi ve orta bölüm kesiti adım adım. */
function grid(fluid: ContinuityParams['fluid']): ContinuityParams[] {
  const sweep = (id: 'q' | 'a2') => {
    const { min, max, step } = continuitySim.range(id, { fluid });
    const count = Math.round((max - min) / step);
    return Array.from({ length: count + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
  };
  return sweep('q').flatMap((q) => sweep('a2').map((a2) => ({ fluid, q, a2 })));
}

const WATER = grid('water');
const AIR = grid('air');

describe('süreklilik modeli', () => {
  it('suda her kesitten aynı debi geçer: Q₁ = Q₂ = Q₃ = Q (aralığın her adımında)', () => {
    expect(WATER.length).toBeGreaterThan(2000);
    for (const state of WATER) {
      const r = solve(state);
      for (const id of ['q1', 'q2', 'q3']) {
        expect(Math.abs(num(r, id) - state.q), `${id} ${JSON.stringify(state)}`).toBeLessThanOrEqual(1e-12 * state.q);
      }
    }
  });

  it('her kesitte v = Q/A; hız oranı alan oranına eşittir, çıkış girişle aynıdır', () => {
    for (const state of [...WATER, ...AIR]) {
      const r = solve(state);
      const qSI = state.q * 1e-3;
      expect(num(r, 'v1')).toBeCloseTo(qSI / (CONTINUITY_A1_CM2 * 1e-4), 12);
      expect(num(r, 'v2')).toBeCloseTo(qSI / (state.a2 * 1e-4), 12);
      expect(num(r, 'v3')).toBe(num(r, 'v1'));
      expect(num(r, 'velRatio')).toBeCloseTo(num(r, 'v2') / num(r, 'v1'), 12);
      expect(num(r, 'areaRatio')).toBeCloseTo(CONTINUITY_A1_CM2 / state.a2, 12);
    }
  });

  it('orta bölümün kesiti girişteki hızı hiç değiştirmez', () => {
    for (const states of [WATER, AIR]) {
      const byQ = Map.groupBy(states, (s) => s.q);
      expect(byQ.size).toBeGreaterThan(30);
      for (const [q, same] of byQ) {
        expect(same.length).toBe(71);
        const inlet = new Set(same.map((s) => num(solve(s), 'v1')));
        expect(inlet.size, `${q}`).toBe(1);
      }
    }
  });

  it('kütlesel debi ρQ\'dur', () => {
    for (const state of [...WATER, ...AIR]) {
      const r = solve(state);
      expect(num(r, 'mdot')).toBeCloseTo(FLUIDS[state.fluid].density * state.q * 1e-3, 12);
      expect(num(r, 'rho')).toBe(FLUIDS[state.fluid].density);
    }
  });

  it('su hiçbir ayarda uyarı açmaz; hava ancak orta bölümde Ma > 0,3 iken açar', () => {
    for (const state of WATER) {
      expect(solve(state).compressibilityWarning, JSON.stringify(state)).toBe(false);
      expect(modelState(continuitySim, solve(state))).toBe('ok');
    }
    let raised = 0;
    for (const state of AIR) {
      const r = solve(state);
      const expected = num(r, 'v2') / FLUIDS.air.soundSpeed > MACH_LIMIT;
      expect(r.compressibilityWarning, JSON.stringify(state)).toBe(expected);
      expect(modelState(continuitySim, r)).toBe(expected ? 'doubtful' : 'ok');
      if (expected) raised += 1;
    }
    // Uyarı aralığın içinde görülebilir; hızlı ama sınırın altındaki hava açmaz.
    expect(raised).toBeGreaterThan(0);
    expect(solve({ fluid: 'air', q: 51, a2: 5 }).compressibilityWarning).toBe(false);
    expect(solve({ fluid: 'air', q: 52, a2: 5 }).compressibilityWarning).toBe(true);
  });

  it('havanın en hızlı durumu: 60 L/s, 5 cm²\'de v₂ = 120 m/s, Ma₂ = 0,35', () => {
    const r = solve({ fluid: 'air', q: 60, a2: 5 });
    expect(formatById(continuitySim, r, 'v2')).toBe('120,00\u202fm/s');
    expect(formatById(continuitySim, r, 'mach2')).toBe('0,35');
    expect(formatById(continuitySim, r, 'q2')).toBe('60,00\u202fL/s');
    expect(formatById(continuitySim, r, 'mdot')).toBe('0,072\u202fkg/s');
  });

  it('dilim: 0,2 L, girişte 10 cm; boyların oranı alan oranıdır', () => {
    for (const state of WATER) {
      const r = solve(state);
      expect(num(r, 'slice1') * CONTINUITY_A1_CM2).toBeCloseTo(CONTINUITY_SLICE_L * 1000, 9);
      expect(num(r, 'slice2') * state.a2).toBeCloseTo(CONTINUITY_SLICE_L * 1000, 9);
      expect(num(r, 'slice2') / num(r, 'slice1')).toBeCloseTo(num(r, 'areaRatio'), 12);
    }
    expect(formatById(continuitySim, solve({ a2: 5 }), 'slice2')).toBe('40,0\u202fcm');
  });

  it('sayfanın açılış ve gösteri durumları elle hesaplanan değerleri verir', () => {
    const open = solve();
    expect(['q1', 'q2', 'q3', 'v1', 'v2'].map((id) => formatById(continuitySim, open, id))).toEqual([
      '2,00\u202fL/s',
      '2,00\u202fL/s',
      '2,00\u202fL/s',
      '1,00\u202fm/s',
      '1,00\u202fm/s',
    ]);
    expect(formatById(continuitySim, open, 'mdot')).toBe('2\u202fkg/s');
    const narrow = solve({ a2: 5 });
    expect(formatById(continuitySim, narrow, 'v2')).toBe('4,00\u202fm/s');
    expect(formatById(continuitySim, narrow, 'q2')).toBe('2,00\u202fL/s');
    expect(formatById(continuitySim, solve({ a2: 40 }), 'v2')).toBe('0,50\u202fm/s');
  });

  it('SI karşılıkları çözümlü örneğin satırlarını birim karıştırmadan verir: v = Q/A, ṁ = ρQ', () => {
    // Çözümlü örnek "v₁ = {{qSI}} ÷ {{a1SI}} = {{v1}}" yazar; bölüm m³/s ÷ m² = m/s olmalıdır.
    for (const params of [...WATER, ...AIR]) {
      const q = solve(params);
      expect(num(q, 'qSI'), JSON.stringify(params)).toBeCloseTo(params.q / 1000, 12);
      expect(num(q, 'a1SI')).toBeCloseTo(CONTINUITY_A1_CM2 / 1e4, 12);
      expect(num(q, 'a2SI')).toBeCloseTo(params.a2 / 1e4, 12);
      expect(num(q, 'qSI') / num(q, 'a1SI')).toBeCloseTo(num(q, 'v1'), 9);
      expect(num(q, 'qSI') / num(q, 'a2SI')).toBeCloseTo(num(q, 'v2'), 9);
      expect(num(q, 'rho') * num(q, 'qSI')).toBeCloseTo(num(q, 'mdot'), 9);
    }
    // Gösterinin vardığı durumda örneğin ilk satırı: 2,00 L/s = 0,002 m³/s, 5 cm² = 0,0005 m².
    const narrow = solve({ a2: 5 });
    expect(['qSI', 'a1SI', 'a2SI'].map((id) => formatById(continuitySim, narrow, id))).toEqual([
      '0,002\u202fm³/s',
      '0,002\u202fm²',
      '0,0005\u202fm²',
    ]);
    expect(formatById(continuitySim, solve({ a2: 12.5 }), 'a2SI')).toBe('0,00125\u202fm²');
  });

  it('modelde basınç büyüklüğü yoktur', () => {
    for (const [id, meta] of Object.entries(continuitySim.quantities)) {
      expect(meta.kind, id).not.toBe('pressure');
      expect(meta.unit ?? '', id).not.toMatch(/Pa|bar|atm/);
    }
    expect(continuitySim.highlights).toEqual([]);
  });

  it('fizik fonksiyonu geçersiz girdiyi reddeder', () => {
    const fluid = FLUIDS.water;
    expect(() => solveContinuity({ fluid, flowRate: 0.002, a1: 0.002, a2: 0 })).toThrow(RangeError);
    expect(() => solveContinuity({ fluid, flowRate: -1, a1: 0.002, a2: 0.002 })).toThrow(RangeError);
    // Debi sıfırken hız oranı yine alan oranıdır.
    expect(solveContinuity({ fluid, flowRate: 0, a1: 0.002, a2: 0.0005 }).velRatio).toBe(4);
  });
});

describe('iki yol: hesap ve etkileşim', () => {
  it('solve aralığa sıkıştırmaz: suda 10 L/s girişte 5 m/s verir', () => {
    expect(num(solve({ q: 10 }), 'v1')).toBeCloseTo(5, 12);
    expect(num(solve({ a2: 2 }), 'v2')).toBeCloseTo(10, 12);
  });

  it('normalize sıkıştırır; akışkan değişince debi yeni akışkanın varsayılanına döner', () => {
    expect(continuitySim.normalize({ q: 10, a2: 1 })).toEqual({ fluid: 'water', q: 4, a2: 5 });
    const air = continuitySim.normalize({ fluid: 'air' }, { fluid: 'water', q: 3, a2: 10 });
    expect(air).toEqual({ fluid: 'air', q: 20, a2: 10 });
    expect(continuitySim.normalize({ fluid: 'air', q: 55 }, { fluid: 'water', q: 3, a2: 10 }).q).toBe(55);
    expect(continuitySim.normalize({ fluid: 'water' }, air).q).toBe(2);
    // Aynı akışkanda debi korunur; bozuk değer önceki değerle onarılır.
    expect(continuitySim.normalize({ a2: 12 }, air).q).toBe(20);
    expect(continuitySim.normalize({ q: Number.NaN }, air).q).toBe(20);
  });

  it('yanlış tip hata verir', () => {
    expect(() => parseContinuityParams({ fluid: 'oil' })).toThrow(TypeError);
    expect(() => parseContinuityParams({ q: '2' })).toThrow(TypeError);
    expect(parseContinuityParams({ fluid: 'air' }).q).toBe(20);
  });
});

describe('boru profili', () => {
  it('kesit girişte ve çıkışta A₁, orta bölümde A₂; geçişler tekdüzedir', () => {
    const p = CONTINUITY_PROFILE;
    for (const x of [0, p.station1, p.convergeStart, p.divergeEnd, p.station3, 1]) expect(areaAt(x, 20, 5)).toBe(20);
    for (const x of [p.middleStart, p.station2, p.middleEnd]) expect(areaAt(x, 20, 5)).toBe(5);
    let previous = 0;
    for (let x = p.convergeStart; x <= p.middleStart; x += 0.001) {
      expect(middleBlend(x)).toBeGreaterThanOrEqual(previous);
      previous = middleBlend(x);
    }
    expect(areaAt(0.6, 20, 20)).toBe(20);
  });
});
