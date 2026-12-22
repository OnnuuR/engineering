import { describe, expect, it } from 'vitest';
import { validateConcept, type ConceptForValidation, type ValidationContext } from '@/lib/content/validate';
import { isa } from '@/lib/physics/atmosphere';
import { FLUIDS, MACH_LIMIT } from '@/lib/physics/fluids';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import {
  PITOT_ALTITUDE_KM,
  PITOT_CAL_DENSITY,
  PITOT_V1_RANGE,
  indicatedAirspeed,
  parsePitotParams,
  parseVenturiParams,
  toPitotInput,
  venturiSim,
} from '@/lib/sim/venturi.sim';

/**
 * Pitot sondalı sayfanın tanımı (`sim.view.pitot`): üç irtifanın havası, 10-80 m/s, gösterge hızı.
 * İrtifa akışkanları yalnızca bu tanımda geçerlidir; öbür tanımlar onları ayrıştırmada da reddeder.
 */
const pitot = getSim('venturi', { pitot: true });
const ALTITUDES = ['isa0', 'isa3', 'isa6'] as const;
const SPEEDS = Array.from({ length: 71 }, (_, i) => 10 + i);
/** Sayfada ulaşılabilen her durum: 3 irtifa × 71 hız = 213. */
const STATES: SimParams[] = ALTITUDES.flatMap((fluid) => SPEEDS.map((v1) => pitot.normalize({ fluid, v1 })));

describe('Pitot tanımı', () => {
  it('ayrı bir tanımdır; kapalı seçenekte ve öbür seçeneklerde taban tanım değişmez', () => {
    expect(pitot).not.toBe(venturiSim);
    expect(pitot).toBe(venturiSim.forView!({ pitot: true }));
    expect(pitot.key).toBe('venturi');
    for (const view of [undefined, {}, { pitot: false }, { probes: true }]) expect(getSim('venturi', view)).toBe(venturiSim);
    expect(getSim('venturi', { meter: true, pitot: false })).not.toBe(pitot);
  });

  it('kontroller: irtifa (üç seçenek) ve gerçek hava hızı 10-80 m/s, adım 1; açılış 6 km, 50 m/s', () => {
    expect(pitot.params.map((p) => p.id)).toEqual(venturiSim.params.map((p) => p.id));
    const fluid = pitot.params.find((p) => p.id === 'fluid');
    expect(fluid?.kind === 'choice' && fluid.options.map((o) => o.value)).toEqual(['isa0', 'isa3', 'isa6']);
    expect(fluid?.label).toBe('İrtifa');
    expect(pitot.params.find((p) => p.id === 'v1')?.label).toBe('Gerçek hava hızı');
    expect(pitot.range('v1', {})).toEqual({ min: 10, max: 80, step: 1 });
    expect(PITOT_V1_RANGE).toEqual({ min: 10, max: 80, step: 1 });
    expect(pitot.defaults()).toEqual({ fluid: 'isa6', v1: 50, a2: 50, p1: 0, loss: false });
    // Kaydırıcı aralığın dışına çıkamaz; irtifa değişince hız yerinde kalır.
    expect(pitot.normalize({ v1: 200 }).v1).toBe(80);
    expect(pitot.normalize({ v1: 2 }).v1).toBe(10);
    expect(pitot.normalize({ fluid: 'isa0' }, { fluid: 'isa6', v1: 67 })).toMatchObject({ fluid: 'isa0', v1: 67, p1: 0 });
  });

  it('boğaz, hattın basıncı ve kayıp sayfada sabittir; ölçme tüpleri ve fark göstergesiyle birlikte açılamaz', () => {
    expect(pitot.viewOptions?.pitot).toEqual({ fixed: ['a2', 'p1', 'loss'], excludes: ['probes', 'meter'] });
    expect(venturiSim.viewOptions?.pitot).toEqual(pitot.viewOptions?.pitot);
  });

  it('akışkan her irtifada havadır: yoğunluk ve ses hızı standart atmosferden', () => {
    for (const id of ALTITUDES) {
      const fluid = toPitotInput(parsePitotParams({ fluid: id })).fluid;
      const state = isa(PITOT_ALTITUDE_KM[id]);
      expect(fluid).toEqual({ id: 'air', density: state.density, vaporPressure: null, soundSpeed: state.soundSpeed, isGas: true });
      expect(pitot.solve({ fluid: id }).rho).toBe(state.density);
      expect(pitot.solve({ fluid: id }).soundSpeed).toBe(state.soundSpeed);
    }
    expect(PITOT_CAL_DENSITY).toBe(isa(0).density);
    // Genel akışkan listesi değişmez: irtifalar yalnızca bu tanımın tablosundadır.
    expect(Object.keys(FLUIDS)).toEqual(['water', 'air', 'oil']);
  });

  it('gösterge hızı V·√(ρ/ρ₀): farkı deniz seviyesi yoğunluğuyla hıza çevirir; deniz seviyesinde gerçek hıza eşittir', () => {
    for (const state of STATES) {
      const q = pitot.solve(state);
      const rho = isa(PITOT_ALTITUDE_KM[state.fluid as keyof typeof PITOT_ALTITUDE_KM]).density;
      const v = state.v1 as number;
      const label = `${String(state.fluid)}, ${v} m/s`;
      expect(q.dyn1 as number, label).toBeCloseTo(0.5 * rho * v * v, 9);
      expect(q.vIndicated as number, label).toBeCloseTo(v * Math.sqrt(rho / isa(0).density), 10);
      expect(q.vIndicated as number, label).toBeCloseTo(indicatedAirspeed(q.dyn1 as number), 12);
      expect(q.vLag as number, label).toBeCloseTo(v - (q.vIndicated as number), 12);
      expect(q.indicatedRatio as number, label).toBeCloseTo(Math.sqrt(rho / isa(0).density), 12);
      if (state.fluid === 'isa0') expect(q.vIndicated as number, label).toBeCloseTo(v, 10);
    }
    // Açılış: 6 km, 50 m/s → fark 825 Pa, gösterge 36,7 m/s; oran 0,73.
    const opening = pitot.solve(pitot.defaults());
    expect(Math.round(opening.dyn1 as number)).toBe(825);
    expect(opening.vIndicated as number).toBeCloseTo(36.69, 2);
    expect(opening.indicatedRatio as number).toBeCloseTo(0.7338, 4);
    expect(indicatedAirspeed(-5)).toBe(0);
  });

  it('her durumda o irtifanın ses hızıyla Ma < 0,3; hiçbir uyarı bayrağı kalkmaz', () => {
    let highest = 0;
    for (const state of STATES) {
      const q = pitot.solve(state);
      const label = `${String(state.fluid)}, ${String(state.v1)} m/s`;
      expect(q.mach2 as number, label).toBeCloseTo((state.v1 as number) / (q.soundSpeed as number), 12);
      expect(q.mach2 as number, label).toBeLessThan(MACH_LIMIT);
      for (const flag of ['compressibilityWarning', 'belowAtmosphere', 'cavitating', 'unphysical']) expect(q[flag], `${label}: ${flag}`).toBe(false);
      expect(q.v2, label).toBe(q.v1);
      highest = Math.max(highest, q.mach2 as number);
    }
    expect(highest).toBeCloseTo(80 / isa(6).soundSpeed, 12);
    expect(highest).toBeLessThan(0.26);
  });

  it('ek büyüklükler yalnızca Pitot tanımındadır; öbür tanımların büyüklük listesi, aralıkları ve varsayılanı değişmez', () => {
    const extra = ['vIndicated', 'vLag', 'indicatedRatio', 'soundSpeed'];
    for (const view of [undefined, { probes: true }, { meter: true }]) {
      const sim = getSim('venturi', view);
      for (const id of extra) expect(sim.quantities[id], id).toBeUndefined();
      expect(sim.defaults()).toEqual({ fluid: 'water', v1: 2, a2: 50, p1: 50_000, loss: false });
      expect(sim.range('v1', {})).toEqual({ min: 0.2, max: 6, step: 0.1 });
      expect(sim.quantities.v1?.label).toBe('Giriş hızı');
      expect(Object.keys(sim.solve({})).sort()).toEqual(Object.keys(sim.quantities).sort());
    }
    expect(Object.keys(pitot.solve({})).sort()).toEqual(Object.keys(pitot.quantities).sort());
    for (const id of extra) expect(pitot.quantities[id], id).toBeDefined();
    expect(pitot.quantities.v1).toMatchObject({ label: 'Gerçek hava hızı', digits: 1 });
  });

  it('irtifa değerleri öbür tanımlarda ayrıştırmada ve onarmada reddedilir; hata iletileri tanımın değerlerini sayar', () => {
    for (const view of [undefined, { probes: true }, { meter: true }]) {
      const sim = getSim('venturi', view);
      for (const id of ALTITUDES) {
        expect(() => sim.solve({ fluid: id })).toThrow('venturi: "fluid" water, air ya da oil olmalı');
        expect(sim.normalize({ fluid: id }).fluid).toBe('water');
        expect(sim.normalize({ fluid: id }, { fluid: 'air' }).fluid).toBe('air');
      }
    }
    expect(() => parseVenturiParams({ fluid: 'isa6' })).toThrow(TypeError);
    for (const id of ['water', 'air', 'oil', 'cıva']) {
      expect(() => pitot.solve({ fluid: id })).toThrow('venturi: "fluid" isa0, isa3 ya da isa6 olmalı');
      expect(() => parsePitotParams({ fluid: id })).toThrow(TypeError);
      expect(pitot.normalize({ fluid: id }).fluid).toBe('isa6');
    }
  });
});

describe('Pitot seçeneği: içerik doğrulayıcı', () => {
  const ID = 'me.fluid-mechanics.bernoulli.pitot-tube';
  const ctx: ValidationContext = {
    topicIdFromPath: 'makine/akiskanlar-mekanigi/bernoulli',
    topicIdDeclared: 'makine/akiskanlar-mekanigi/bernoulli',
    topicConceptIds: [ID],
    knownConceptIds: new Set([ID]),
    knownMisconceptionIds: new Set(['pitot-reads-speed']),
    knownGateFigures: new Set(),
    knownClassifyFigures: new Set(),
  };
  const sea = { fluid: 'isa0', v1: 50, a2: 50, p1: 0, loss: false };
  const concept = (sim: Partial<NonNullable<ConceptForValidation['sim']>> = {}): ConceptForValidation => ({
    canonical_id: ID,
    tier: 'A',
    status: 'review',
    reviewedBy: [],
    requires: [],
    predict: { options: [{ id: 'az', correct: true }, { id: 'ayni', correct: false }] },
    sim: {
      component: 'venturi',
      defaults: { fluid: 'isa6', v1: 50 },
      primary: ['v1', 'fluid'],
      secondary: [],
      presets: [{ id: 'deniz', values: sea }],
      demo: { param: 'v1', to: 74 },
      challenges: [],
      view: { pitot: true },
      ...sim,
    },
    formulas: [],
    applications: [],
    misconceptions: [],
    latex: [],
    worked: { intro: 'V = {{v1}}', steps: [{ text: '{{vIndicated}}' }], faded: { given: {}, fields: [] } },
  });
  /** Yalnızca çizim seçeneğinin ve akışkanın hataları; kalıbın öbür kuralları bu testin konusu değil. */
  const errorsOf = (c: ConceptForValidation) =>
    validateConcept(c, undefined, ctx).filter((e) => e.startsWith('sim.view') || e.includes('"fluid"') || e.includes('"a2"') || e.includes('"p1"'));

  it('irtifa ve hız kontroldür; boğaz, hat basıncı ve kayıp kontrol olamaz', () => {
    expect(errorsOf(concept())).toEqual([]);
    expect(errorsOf(concept({ secondary: ['a2', 'p1'] }))).toEqual([
      'sim.view.pitot: "a2" bu seçenekle sabit kalmalı, kontrol olamaz',
      'sim.view.pitot: "p1" bu seçenekle sabit kalmalı, kontrol olamaz',
    ]);
  });

  it('ölçme tüpleri ya da fark göstergesiyle birlikte açılamaz', () => {
    expect(errorsOf(concept({ view: { pitot: true, meter: true } }))).toContain(
      'sim.view.pitot: "meter" seçeneğiyle birlikte açılamaz (ikisi de çizimin aynı yerini alır)',
    );
    expect(errorsOf(concept({ view: { pitot: true, probes: true } }))).toContain(
      'sim.view.pitot: "probes" seçeneğiyle birlikte açılamaz (ikisi de çizimin aynı yerini alır)',
    );
  });

  it('irtifa değerleri yalnızca Pitot sayfasında yüklenir; Pitot sayfasında su yüklenmez', () => {
    expect(errorsOf(concept({ view: undefined, primary: ['v1'], defaults: { fluid: 'isa6', v1: 2 }, presets: [] }))).toEqual([
      'sim.defaults: "fluid" = isa6 arayüz aralığının dışında (water olarak kırpılır)',
    ]);
    expect(errorsOf(concept({ defaults: { fluid: 'water', v1: 50 } }))).toEqual([
      'sim.defaults: "fluid" = water arayüz aralığının dışında (isa6 olarak kırpılır)',
    ]);
  });
});
