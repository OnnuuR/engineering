import { describe, expect, it } from 'vitest';
import { formatNumber, parseUserNumber } from '@/lib/format';
import { evaluateConditions, type Condition } from '@/lib/sim/conditions';
import { formatById } from '@/lib/sim/display';
import {
  HYDRO_BASE_AREA_M2,
  HYDRO_BODY_HEIGHT_M,
  HYDRO_PREVIEW_UPPER_AREA,
  HYDRO_RIM_M,
  HYDRO_THICKNESS_M,
  hydrostaticSim,
  parseHydrostaticParams,
  toVesselInput,
  type HydrostaticParams,
} from '@/lib/sim/hydrostatic.sim';
import type { SimParams, SimQuantities } from '@/lib/sim/types';
import { modelState } from '@/lib/sim/validity';
import { controlGrid, sliderValues } from './support/hydrostatic-grid';

const solve = (params: Partial<HydrostaticParams> = {}): SimQuantities => hydrostaticSim.solve({ ...params });
const printed = (quantities: SimQuantities, id: string): string => formatById(hydrostaticSim, quantities, id);

/** Yazılan değerin birimsiz metni ("58,86 kPa" → "58,86"). */
const numberText = (text: string): string => text.split(/\s/)[0] as string;

/** Yazılan değerin sayısı ("58,86 kPa" → 58,86). */
function printedNumber(text: string): number {
  const value = parseUserNumber(numberText(text));
  if (value === null) throw new Error(`sayı değil: "${text}"`);
  return value;
}

/**
 * hidrostatik-basinc.mdx'teki görevlerin koşulları. Görev, öğrencinin kendi bulduğu durumu sorar;
 * ilk görevin sıvı koşulu kalktığı için benzinli durumlar da sınanır.
 */
const CHALLENGES: Record<string, Condition[]> = {
  'az-su-buyuk-kuvvet': [
    { quantity: 'volume', op: 'lte', value: 3 },
    { quantity: 'forceRatio', op: 'gte', value: 6 },
  ],
  'yarim-kuvvet': [{ quantity: 'forceRatio', op: 'approx', value: 0.5, tolerance: 0.01 }],
  'iki-atmosfer': [
    { quantity: 'fluid', op: 'is', value: 'water' },
    { quantity: 'absRatio', op: 'approx', value: 2, tolerance: 0.002 },
  ],
};

describe('hydrostaticSim sözleşmesi', () => {
  const defaults = hydrostaticSim.defaults();

  it('varsayılanlar dik çeperli depodur: su, 6 m; kuvvet ağırlığa eşit', () => {
    expect(defaults).toEqual({ fluid: 'water', h: 6, a2: 2 } satisfies HydrostaticParams);
    expect(hydrostaticSim.normalize({})).toEqual(defaults);
    const q = solve();
    expect(q).toEqual(hydrostaticSim.solve(defaults));
    expect(printed(q, 'pBottom')).toBe('58,86 kPa');
    expect(printed(q, 'force')).toBe('117,72 kN');
    expect(printed(q, 'weight')).toBe('117,72 kN');
    expect(q.stepForce).toBe(0);
    expect(q.forceAboveWeight).toBe(false);
    expect(q.forceBelowWeight).toBe(false);
  });

  it('her parametrenin varsayılanı vardır', () => {
    for (const param of hydrostaticSim.params) expect(defaults).toHaveProperty(param.id);
    expect(Object.keys(defaults).sort()).toEqual(hydrostaticSim.params.map((param) => param.id).sort());
  });

  it('solve çıktısındaki her büyüklüğün meta verisi vardır (ve tersi)', () => {
    // Okuma tablosu gövde tavanındaki mutlak basıncı da yazar; yazılan her değer tanımlı bir büyüklüktür.
    expect(Object.keys(solve()).sort()).toEqual(Object.keys(hydrostaticSim.quantities).sort());
    expect(hydrostaticSim.quantities).toHaveProperty('pStepAbs');
  });

  it('hem parametre hem büyüklük olan kimlikler (h, a2) iki yerde de aynı sayıdır', () => {
    const shared = hydrostaticSim.params.filter((param) => Object.hasOwn(hydrostaticSim.quantities, param.id));
    expect(shared.map((param) => param.id).sort()).toEqual(['a2', 'h']);
    const states: SimParams[] = [defaults, { fluid: 'gasoline', h: 10.3, a2: 0.1 } satisfies HydrostaticParams];
    for (const state of states) {
      const q = hydrostaticSim.solve(state);
      for (const param of shared) {
        expect(q[param.id], param.id).toBe(state[param.id]);
        // Kaydırıcı ile okuma aynı birim ve basamakla yazılır.
        const quantity = hydrostaticSim.quantities[param.id];
        expect(param.kind === 'number' && [param.unit, param.digits], param.id).toEqual([quantity?.unit, quantity?.digits]);
      }
    }
  });

  it('gövdenin ölçüleri sabittir ve büyüklük olarak da okunur', () => {
    const q = solve({ a2: 0.2 });
    expect([q.a1, q.h1]).toEqual([HYDRO_BASE_AREA_M2, HYDRO_BODY_HEIGHT_M]);
    expect([HYDRO_BASE_AREA_M2, HYDRO_BODY_HEIGHT_M, HYDRO_THICKNESS_M]).toEqual([2, 1, 1]);
    expect(printed(q, 'a1')).toBe('2 m²');
    expect(printed(q, 'h1')).toBe('1 m');
    expect(toVesselInput({ fluid: 'gasoline', h: 8, a2: 0.2 })).toEqual({
      density: 750,
      level: 8,
      baseArea: 2,
      bodyHeight: 1,
      upperArea: 0.2,
    });
  });

  it('iki terim vurgulanır: basınç ve sıvı sütunu; geçerlilik bildirimi yoktur', () => {
    expect(hydrostaticSim.highlights).toEqual([
      { kind: 'static', label: 'basınç' },
      { kind: 'elevation', label: 'sıvı sütunu' },
    ]);
    // Model kaydırıcı aralıklarında tam hidrostatiktir; bayraklar gözlemdir, geçersizlik değil.
    expect(hydrostaticSim.validity).toBeUndefined();
    expect(modelState(hydrostaticSim, solve({ h: 12, a2: 0.1 }))).toBe('ok');
    expect(modelState(hydrostaticSim, solve({ h: 12, a2: 4.5 }))).toBe('ok');
  });

  it('sıvı seçiminin açıklaması modelin sınırını söyler', () => {
    const fluid = hydrostaticSim.params.find((param) => param.id === 'fluid');
    expect(fluid?.kind === 'choice' && fluid.options).toEqual([
      { value: 'water', label: 'Su' },
      { value: 'gasoline', label: 'Benzin' },
    ]);
    // İpucu içerik şemasından geçmez; değer ile birim yine dar bölünemez boşlukla bağlıdır.
    expect(fluid?.hint).toBe('Bu modelde sıvılar yalnızca yoğunluklarıyla ayrılır: su 1000, benzin 750\u202fkg/m³.');
    expect(printed(solve({ fluid: 'gasoline' }), 'rho')).toBe('750 kg/m³');
    expect(printed(solve(), 'rho')).toBe('1000 kg/m³');
    // Sayısal parametrelerde açıklama yoktur: kaydırıcının altında gösterilmezdi.
    for (const param of hydrostaticSim.params) if (param.kind === 'number') expect(param.hint, param.id).toBeUndefined();
  });
});

describe('aralıklar ve çizimin sabitleri', () => {
  it('kaydırıcı aralıkları sabittir: h 1 ile 12 m, A₂ 0,1 ile 4,5 m², adım 0,1', () => {
    expect(hydrostaticSim.range('h', {})).toEqual({ min: 1, max: 12, step: 0.1 });
    expect(hydrostaticSim.range('a2', {})).toEqual({ min: 0.1, max: 4.5, step: 0.1 });
    expect(hydrostaticSim.range('h', { fluid: 'gasoline', a2: 0.1 })).toEqual(hydrostaticSim.range('h', {}));
    expect(() => hydrostaticSim.range('fluid', {})).toThrow(/sayısal bir parametre değil/);
    expect(() => hydrostaticSim.range('toString', {})).toThrow(/sayısal bir parametre değil/);
    expect(sliderValues('h')).toHaveLength(111);
    expect(sliderValues('a2')).toHaveLength(45);
    expect(controlGrid()).toHaveLength(2 * 111 * 45);
  });

  it('kilitli kapının arkasındaki boru bir kaydırıcı adımıdır ve gövdeden dardır', () => {
    expect(sliderValues('a2')).toContain(HYDRO_PREVIEW_UPPER_AREA);
    expect(HYDRO_PREVIEW_UPPER_AREA).toBeLessThan(HYDRO_BASE_AREA_M2);
    expect(hydrostaticSim.normalize({ a2: HYDRO_PREVIEW_UPPER_AREA }).a2).toBe(HYDRO_PREVIEW_UPPER_AREA);
  });

  it('çizilen deponun ağzı en yüksek sıvının üstündedir', () => {
    expect(HYDRO_RIM_M).toBeGreaterThan(hydrostaticSim.range('h', {}).max);
    expect(HYDRO_RIM_M).toBe(12.4);
  });
});

describe('normalize: etkileşim yolu', () => {
  it('aralık dışını sıkıştırır ve bozuk değerleri onarır', () => {
    expect(hydrostaticSim.normalize({ fluid: 'mercury', h: 25, a2: -5 })).toEqual({ fluid: 'water', h: 12, a2: 0.1 });
    expect(hydrostaticSim.normalize({ h: 0, a2: 99 })).toEqual({ fluid: 'water', h: 1, a2: 4.5 });
    expect(hydrostaticSim.normalize({ h: Number.NaN, a2: Number.POSITIVE_INFINITY, fluid: true })).toEqual({
      fluid: 'water',
      h: 6,
      a2: 2,
    });
    expect(hydrostaticSim.normalize({ h: '8', a2: false })).toEqual({ fluid: 'water', h: 6, a2: 2 });
  });

  it('bozuk değer önceki değerle onarılır, varsayılanla değil', () => {
    const before = hydrostaticSim.normalize({ fluid: 'gasoline', h: 8, a2: 0.5 });
    expect(hydrostaticSim.normalize({ fluid: 'oil', h: Number.NaN, a2: '0,2' }, before)).toEqual(before);
  });

  it('yalnızca verilen alanları değiştirir; sıvı değişince başka hiçbir şey değişmez', () => {
    const before = hydrostaticSim.normalize({ h: 10.3, a2: 0.1 });
    expect(hydrostaticSim.normalize({ a2: 4.4 }, before)).toEqual({ ...before, a2: 4.4 });
    expect(hydrostaticSim.normalize({ fluid: 'gasoline' }, before)).toEqual({ ...before, fluid: 'gasoline' });
  });

  it('adıma oturtmaz: gösteri ara değerler yazar', () => {
    expect(hydrostaticSim.normalize({ a2: 1.2345, h: 6.789 })).toMatchObject({ a2: 1.2345, h: 6.789 });
  });

  it('kontrol ızgarasının her durumunu olduğu gibi bırakır', () => {
    for (const state of controlGrid()) expect(hydrostaticSim.normalize({ ...state })).toEqual(state);
  });
});

describe('solve: hesap yolu', () => {
  it('normalize sıkıştırır, solve SIKIŞTIRMAZ: içerikteki değer olduğu gibi çözülür', () => {
    expect(hydrostaticSim.normalize({ h: 25 }).h).toBe(12);
    const q = solve({ h: 25 });
    expect(q.h).toBe(25);
    // 1000 × 9,81 × 25 = 245 250 Pa
    expect(q.pBottom).toBeCloseTo(245.25, 10);
    expect(printed(q, 'pBottom')).toBe('245,25 kPa');
    // Kesit de sıkıştırılmaz: 6 m² ile V = 2 + 6 × 5 = 32 m³; gövde dolmadan da çözülür.
    expect(solve({ a2: 6 }).volume).toBeCloseTo(32, 10);
    expect(solve({ h: 0.5, a2: 0.1 })).toMatchObject({ hUpper: 0, pStep: 0, stepForce: 0, volume: 1 });
  });

  it('eksik parametre varsayılanla tamamlanır', () => {
    expect(parseHydrostaticParams({})).toEqual(hydrostaticSim.defaults());
    expect(parseHydrostaticParams({ fluid: 'gasoline' })).toEqual({ fluid: 'gasoline', h: 6, a2: 2 });
    expect(parseHydrostaticParams({ h: 25, a2: 6 })).toEqual({ fluid: 'water', h: 25, a2: 6 });
  });

  it('sayfanın anlattığı durumlar metindeki sayıları basamağına kadar yazar', () => {
    const story: Array<{ state: HydrostaticParams; prints: Record<string, string> }> = [
      {
        // Dik çeperli depo
        state: { fluid: 'water', h: 6, a2: 2 },
        prints: {
          pBottom: '58,86 kPa',
          pBottomAbs: '160,2 kPa',
          pStep: '49,05 kPa',
          absRatio: '1,58',
          gradient: '9,81 kPa',
          waterHead: '6,00 m',
          mercuryHead: '441 mm',
          volume: '12 m³',
          columnVolume: '12 m³',
          mass: '12 ton',
          force: '117,72 kN',
          weight: '117,72 kN',
          forceRatio: '1,00',
          stepForce: '0,00 kN',
          equivalentMass: '12 ton',
        },
      },
      {
        // Gösterinin bittiği durum: boru
        state: { fluid: 'water', h: 6, a2: 0.2 },
        prints: {
          a2: '0,2 m²',
          hUpper: '5,0 m',
          stepArea: '1,8 m²',
          pBottom: '58,86 kPa',
          volume: '3 m³',
          force: '117,72 kN',
          weight: '29,43 kN',
          forceRatio: '4,00',
          stepForce: '88,29 kN',
          mass: '3 ton',
          equivalentMass: '12 ton',
        },
      },
      {
        state: { fluid: 'water', h: 12, a2: 0.2 },
        prints: {
          pBottom: '117,72 kPa',
          pBottomAbs: '219,0 kPa',
          volume: '4,2 m³',
          mass: '4,2 ton',
          force: '235,44 kN',
          weight: '41,20 kN',
          forceRatio: '5,71',
          stepForce: '194,24 kN',
        },
      },
      {
        state: { fluid: 'water', h: 6, a2: 4 },
        prints: {
          pBottom: '58,86 kPa',
          volume: '22 m³',
          force: '117,72 kN',
          weight: '215,82 kN',
          forceRatio: '0,55',
          stepForce: '98,10 kN',
          stepArea: '2,0 m²',
        },
      },
      {
        // 8 m benzin, 6 m su kadar basar
        state: { fluid: 'gasoline', h: 8, a2: 2 },
        prints: {
          pBottom: '58,86 kPa',
          waterHead: '6,00 m',
          gradient: '7,36 kPa',
          volume: '16 m³',
          mass: '12 ton',
          force: '117,72 kN',
          weight: '117,72 kN',
          forceRatio: '1,00',
          stepForce: '0,00 kN',
        },
      },
      {
        // "Sıra sende". Kenardaki değer okuldaki gibi yukarı yuvarlanır: 73,575 kPa
        state: { fluid: 'gasoline', h: 10, a2: 0.2 },
        prints: { pBottom: '73,58 kPa', force: '147,15 kN', volume: '3,8 m³', weight: '27,96 kN', forceRatio: '5,26' },
      },
      {
        state: { fluid: 'water', h: 10.3, a2: 2 },
        prints: { pBottom: '101,04 kPa', pBottomAbs: '202,4 kPa', absRatio: '2,00', mercuryHead: '757 mm', waterHead: '10,30 m' },
      },
      {
        state: { fluid: 'water', h: 8, a2: 0.5 },
        prints: { force: '156,96 kN', weight: '53,96 kN', volume: '5,5 m³', mass: '5,5 ton' },
      },
    ];
    for (const { state, prints } of story) {
      const q = hydrostaticSim.solve({ ...state });
      const actual = Object.fromEntries(Object.keys(prints).map((id) => [id, printed(q, id).replace(' ', ' ')]));
      expect(actual, JSON.stringify(state)).toEqual(prints);
    }
  });

  it('görevlerin cevabını sayfa hazır vermez: hazır ayarlar, "Sıra sende" ve quiz durumu hiçbir görevi sağlamaz', () => {
    const given: Record<string, SimParams> = {
      'sayfa açılışı': { fluid: 'water', h: 6, a2: 2 },
      'gösterinin sonu': { fluid: 'water', h: 6, a2: 0.2 },
      'Dik çeperli depo': { fluid: 'water', h: 6, a2: 2 },
      'Depo ve ince boru': { fluid: 'water', h: 12, a2: 0.2 },
      'Geniş hazne': { fluid: 'water', h: 6, a2: 4 },
      'Akaryakıt tankı': { fluid: 'gasoline', h: 8, a2: 2 },
      'Sıra sende': { fluid: 'gasoline', h: 10, a2: 0.2 },
      'quiz q2': { fluid: 'water', h: 8, a2: 0.5 },
    };
    for (const [name, state] of Object.entries(given)) {
      const context = { ...state, ...hydrostaticSim.solve({ ...state }) };
      for (const [id, conditions] of Object.entries(CHALLENGES)) {
        expect(evaluateConditions(conditions, context), `${name} -> ${id}`).toBe(false);
      }
    }
    // İlk görevin çözümleri iki sıvıda da aynıdır: 0,1 m², 8,2 ile 11,0 m arası (sıvı başına 29 durum).
    const solutions = controlGrid().filter((state) =>
      evaluateConditions(CHALLENGES['az-su-buyuk-kuvvet'] ?? [], { ...state, ...hydrostaticSim.solve({ ...state }) }),
    );
    expect(solutions).toHaveLength(58);
    expect(new Set(solutions.map((state) => state.a2))).toEqual(new Set([0.1]));
    expect(Math.min(...solutions.map((state) => state.h))).toBe(8.2);
    expect(Math.max(...solutions.map((state) => state.h))).toBe(11);
  });

  it('yaklaşık hedefli görevi tamamlayan her durum hedefin kendisini yazar', () => {
    // Yaklaşık hedefli görevlerde kabul edilen her durum hedefin kendisini yazar: "F/W = 0,50"
    // diyen görev 0,51'de, "2 atm" diyen görev 2,01'de tamamlanmaz.
    const accepted = (id: string) =>
      controlGrid().filter((state) => evaluateConditions(CHALLENGES[id] ?? [], { ...state, ...hydrostaticSim.solve({ ...state }) }));
    const half = accepted('yarim-kuvvet');
    expect(new Set(half.map((state) => printed(solve(state), 'forceRatio')))).toEqual(new Set(['0,50']));
    // İpucu "4,7 m'nin altında en geniş üst bölüm bile yetmez" der.
    expect(Math.min(...half.map((state) => state.h))).toBe(4.7);
    const twoAtm = accepted('iki-atmosfer');
    expect(new Set(twoAtm.map((state) => printed(solve(state), 'absRatio')))).toEqual(new Set(['2,00']));
    // Tamamlanma iletisi "yaklaşık 10,3 m su" ve "yaklaşık 760 mm cıva" der; ekranda 757 mm yazar.
    expect(new Set(twoAtm.map((state) => state.h))).toEqual(new Set([10.3]));
    expect(new Set(twoAtm.map((state) => printed(solve(state), 'mercuryHead').replace('\u202f', ' ')))).toEqual(new Set(['757 mm']));
  });

  it('bayraklar anlatılan durumlarda beklenen yöndedir', () => {
    expect(solve({ a2: 0.2 })).toMatchObject({ forceAboveWeight: true, forceBelowWeight: false });
    expect(solve({ h: 12, a2: 0.2 })).toMatchObject({ forceAboveWeight: true, forceBelowWeight: false });
    expect(solve({ a2: 4 })).toMatchObject({ forceAboveWeight: false, forceBelowWeight: true });
    expect(solve({ fluid: 'gasoline', h: 8 })).toMatchObject({ forceAboveWeight: false, forceBelowWeight: false });
  });
});

describe('kontrol ızgarası: sabit eksenler ve yazılan sayılar', () => {
  const grid = controlGrid();
  const solved = grid.map((state) => ({ state, q: hydrostaticSim.solve({ ...state }) }));

  it('hiçbir durum sabit eksenlerden taşmaz: taban basıncı 125 kPa, kuvvetler 520 kN altında', () => {
    let maxPressure = 0;
    let maxForce = 0;
    for (const { q } of solved) {
      maxPressure = Math.max(maxPressure, q.pBottom as number);
      maxForce = Math.max(maxForce, q.force as number, q.weight as number);
    }
    expect(maxPressure).toBeLessThanOrEqual(125);
    expect(maxForce).toBeLessThanOrEqual(520);
    // En yüksek değerler: su, 12 m (117,72 kPa) ve en geniş haznenin ağırlığı (505,215 kN).
    expect(maxPressure).toBeCloseTo(117.72, 10);
    expect(maxForce).toBeCloseTo(505.215, 10);
  });

  it('yazılan gösterge basıncı + 101,325 kPa, bir ondalığa yuvarlanınca yazılan mutlak basınçtır', () => {
    // Okuma tablosu ve çözümlü örneğin ikinci adımı bu toplamı öğrencinin önüne koyar.
    const sum = (gauge: string, surface: number) => formatNumber(printedNumber(gauge) + surface, 1);
    const misses = { exact: 0, baseRounded: 0, stepRounded: 0 };
    for (const { q } of solved.filter(({ state }) => state.a2 === 2)) {
      const rows = [
        { gauge: printed(q, 'pBottom'), absolute: printed(q, 'pBottomAbs'), rounded: 'baseRounded' as const },
        { gauge: printed(q, 'pStep'), absolute: printed(q, 'pStepAbs'), rounded: 'stepRounded' as const },
      ];
      for (const { gauge, absolute, rounded } of rows) {
        if (sum(gauge, 101.325) !== numberText(absolute)) misses.exact += 1;
        if (sum(gauge, 101.3) !== numberText(absolute)) misses[rounded] += 1;
      }
    }
    // Yüzey satırı "101,3" yazsaydı 222 (sıvı, yükseklik) durumunun bu kadarında toplam tutmazdı.
    expect(misses).toEqual({ exact: 0, baseRounded: 42, stepRounded: 43 });
  });

  it('yazılan oran ile bayraklar çelişmez: oran "1,00" ise ve ancak o zaman bayrak yoktur', () => {
    for (const { state, q } of solved) {
      const flagged = q.forceAboveWeight === true || q.forceBelowWeight === true;
      expect(printed(q, 'forceRatio') === '1,00', JSON.stringify(state)).toBe(!flagged);
    }
  });

  describe('her yazılan değer, tam ondalık hesabın okuldaki kuralla yuvarlanmışıdır', () => {
    type Fraction = readonly [numerator: bigint, denominator: bigint];

    /**
     * Modelden bağımsız, kayan noktasız hesap. h = n/10 m, A₂ = m/10 m², g = 981/100 m/s²,
     * atmosfer basıncı 101 325 Pa; birimler büyüklük tanımlarındaki gibidir (kPa, kN, ton, mm).
     */
    function exactQuantities({ fluid, h, a2 }: HydrostaticParams): Record<string, Fraction> {
      const n = BigInt(Math.round(h * 10));
      const m = BigInt(Math.round(a2 * 10));
      const rho = { water: 1000n, gasoline: 750n }[fluid];
      const g = 981n;
      const upper = n - 10n;
      const stepArea = m > 20n ? m - 20n : 20n - m;
      // V × 100 = A₁h₁ × 100 + (A₂ × 10)((h − h₁) × 10)
      const volume = 200n + m * upper;
      const atmosphere = 101_325_000n;
      return {
        h: [n, 10n],
        a2: [m, 10n],
        a1: [2n, 1n],
        h1: [1n, 1n],
        hUpper: [upper, 10n],
        stepArea: [stepArea, 10n],
        rho: [rho, 1n],
        gradient: [rho * g, 100_000n],
        pBottom: [rho * g * n, 1_000_000n],
        pBottomAbs: [rho * g * n + atmosphere, 1_000_000n],
        pStep: [rho * g * upper, 1_000_000n],
        pStepAbs: [rho * g * upper + atmosphere, 1_000_000n],
        absRatio: [rho * g * n + atmosphere, atmosphere],
        waterHead: [rho * n, 10_000n],
        mercuryHead: [rho * n, 136n],
        volume: [volume, 100n],
        columnVolume: [2n * n, 10n],
        mass: [rho * volume, 100_000n],
        force: [2n * rho * g * n, 1_000_000n],
        weight: [rho * g * volume, 10_000_000n],
        forceRatio: [20n * n, volume],
        stepForce: [rho * g * upper * stepArea, 10_000_000n],
        equivalentMass: [2n * rho * n, 10_000n],
      };
    }

    /** Yarım yukarı yuvarlanmış değer, son basamağın biriminde (58,86 → 5886). */
    function roundedUnits([numerator, denominator]: Fraction, digits: number): bigint {
      return (2n * numerator * 10n ** BigInt(digits) + denominator) / (2n * denominator);
    }

    /** Yazılan metnin değeri, aynı birimde; atılmış sondaki sıfırlar geri eklenir ("4,2 ton", 2 basamak → 420). */
    function printedUnits(text: string, digits: number): bigint {
      const [whole = '', fraction = ''] = numberText(text).split(',');
      return BigInt(whole.replaceAll('.', '') + fraction.padEnd(digits, '0'));
    }

    const numeric = Object.entries(hydrostaticSim.quantities).filter(([, meta]) => meta.kind === 'number');

    it('bağımsız hesap her sayısal büyüklüğü kapsar', () => {
      const exact = exactQuantities({ fluid: 'water', h: 6, a2: 0.2 });
      expect(Object.keys(exact).sort()).toEqual(numeric.map(([id]) => id).sort());
      // Su, 6 m, boru: 58,86 kPa; 29,43 kN; F/W = 4
      expect(roundedUnits(exact.pBottom as Fraction, 2)).toBe(5886n);
      expect(roundedUnits(exact.weight as Fraction, 2)).toBe(2943n);
      expect(roundedUnits(exact.forceRatio as Fraction, 2)).toBe(400n);
      expect(printedUnits('4,2 ton', 2)).toBe(420n);
      expect(printedUnits('12.345,6 kPa', 1)).toBe(123_456n);
    });

    it('9990 durumun hepsinde, her büyüklükte', () => {
      const differences: string[] = [];
      for (const { state, q } of solved) {
        const exact = exactQuantities(state);
        for (const [id, meta] of numeric) {
          const digits = meta.digits ?? 2;
          const text = printed(q, id);
          if (printedUnits(text, digits) !== roundedUnits(exact[id] as Fraction, digits)) {
            differences.push(`${JSON.stringify(state)} ${id}: "${text}"`);
          }
        }
      }
      expect(differences).toEqual([]);
      expect(solved).toHaveLength(9990);
    });
  });

  it('yazılan iki sayının çarpımı ya da farkı, yazılan üçüncü sayıyı her durumda vermez', () => {
    // Bu yüzden metinler öğrenciden yuvarlanmış iki sayıyı çarpmasını istemez: çözümlü örneğin her
    // satırı tam girdilerden hesaplanır. Sayımlar son basamağın biriminde, tam sayılarla yapılır.
    const units = (q: SimQuantities, id: string, digits: number) => Math.round(printedNumber(printed(q, id)) * 10 ** digits);
    const halfUp = (value: number, divisor: number) => Math.floor((value + divisor / 2) / divisor);
    const misses = { pressureTimesArea: 0, forceMinusWeight: 0, stepPressureTimesArea: 0, waterMassTimesG: 0, gasolineMassTimesG: 0 };

    for (const { state, q } of solved) {
      const force = units(q, 'force', 2);
      const weight = units(q, 'weight', 2);
      const stepForce = units(q, 'stepForce', 2);
      // Taban alanı 2 m²: yalnızca (sıvı, yükseklik) çiftine bağlıdır, bir kesitte sayılır.
      if (state.a2 === 2 && units(q, 'pBottom', 2) * HYDRO_BASE_AREA_M2 !== force) misses.pressureTimesArea += 1;
      if (Math.abs(force - weight) !== stepForce) misses.forceMinusWeight += 1;
      // kPa (yüzde bir) × m² (onda bir) binde bir kN verir.
      if (halfUp(units(q, 'pStep', 2) * units(q, 'stepArea', 1), 10) !== stepForce) misses.stepPressureTimesArea += 1;
      // ton (yüzde bir) × 9,81 (yüzde bir) on binde bir kN verir.
      if (halfUp(units(q, 'mass', 2) * 981, 100) !== weight) misses[state.fluid === 'water' ? 'waterMassTimesG' : 'gasolineMassTimesG'] += 1;
    }

    expect(misses).toEqual({
      // Örnek: su, 1,3 m. 12,753 kPa "12,75" yazılır; F = 25,506 kN "25,51".
      pressureTimesArea: 110,
      forceMinusWeight: 2371,
      // Örnek: su, 1,1 m, A₂ = 0,2. 0,98 × 1,8 = 1,76; yazılan 1,77 kN.
      stepPressureTimesArea: 2758,
      waterMassTimesG: 0,
      gasolineMassTimesG: 2514,
    });

    const example = solve({ h: 1.3 });
    expect([printed(example, 'pBottom'), printed(example, 'force')]).toEqual(['12,75 kPa', '25,51 kN']);
    const roof = solve({ h: 1.1, a2: 0.2 });
    expect([printed(roof, 'pStep'), printed(roof, 'stepArea'), printed(roof, 'stepForce')]).toEqual([
      '0,98 kPa',
      '1,8 m²',
      '1,77 kN',
    ]);
  });
});
