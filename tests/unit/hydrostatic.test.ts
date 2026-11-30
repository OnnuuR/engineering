import { describe, expect, it } from 'vitest';
import { G, P_ATM } from '@/lib/physics/constants';
import { FLUIDS } from '@/lib/physics/fluids';
import {
  LIQUIDS,
  MERCURY_DENSITY,
  WATER_DENSITY,
  depthForGauge,
  gaugeAtDepth,
  gaugeAtHeight,
  isLiquidId,
  solveSteppedVessel,
  type LiquidId,
  type SteppedVesselInput,
  type SteppedVesselResult,
} from '@/lib/physics/hydrostatic';
import { hydrostaticSim, type HydrostaticParams } from '@/lib/sim/hydrostatic.sim';
import type { ParamValue } from '@/lib/sim/types';
import { controlGrid } from './support/hydrostatic-grid';

const LIQUID_IDS = Object.keys(LIQUIDS) as LiquidId[];

/** "Tam" denen eşitlikler `toBe` ile, ötekiler bu bağıl toleransla sınanır. */
const TOLERANCE = 1e-12;

/** `scale`: beklenen değer sıfırken ya da iki büyük sayının farkı sınanırken hatanın ölçüldüğü büyüklük. */
function expectClose(actual: number, expected: number, scale: number = Math.abs(expected)): void {
  expect(Math.abs(actual - expected), `${actual} ile ${expected}`).toBeLessThanOrEqual(TOLERANCE * scale);
}

// Izgara bilerek kaydırıcılardan geniştir: 0,5 m (gövde dolmamış) ile 25 m, 0,1 ile 6 m² arası.
const LEVELS = [...Array.from({ length: 50 }, (_, index) => (index + 1) / 2), 0.9, 1.1, 6.7, 10.3];
const UPPER_AREAS = [0.1, 0.2, 0.5, 1, 1.5, 1.9, 2, 2.1, 2.5, 3, 4, 4.4, 4.5, 6];
const BASE_AREAS = [0.5, 2, 3];
const BODY_HEIGHT = 1;

const vessel = (fluid: LiquidId, level: number, upperArea: number, rest: Partial<SteppedVesselInput> = {}) =>
  solveSteppedVessel({ density: LIQUIDS[fluid].density, level, baseArea: 2, bodyHeight: BODY_HEIGHT, upperArea, ...rest });

/** Sıvı × yükseklik ızgarasının her noktası için. */
function forEachColumn(check: (fluid: LiquidId, level: number) => void): void {
  for (const fluid of LIQUID_IDS) for (const level of LEVELS) check(fluid, level);
}

describe('sıvı tablosu', () => {
  it('su Venturi tablosundakiyle aynı sayıdır; benzin 750, cıva 13 600 kg/m³', () => {
    expect(LIQUIDS.water.density).toBe(FLUIDS.water.density);
    expect(WATER_DENSITY).toBe(1000);
    expect(LIQUIDS.gasoline.density).toBe(750);
    expect(MERCURY_DENSITY).toBe(13_600);
    for (const id of LIQUID_IDS) expect(LIQUIDS[id].id).toBe(id);
  });

  it('yalnızca tablodaki kimlikler sıvıdır', () => {
    expect(isLiquidId('water')).toBe(true);
    expect(isLiquidId('gasoline')).toBe(true);
    // Cıva yalnızca basınç yükünün birimidir, depoya konmaz; yağ ve hava Venturi'nin akışkanlarıdır.
    for (const other of ['mercury', 'oil', 'air', 'toString', '', 1000, null, undefined]) expect(isLiquidId(other)).toBe(false);
  });
});

describe('hidrostatik basınç: değişmezler', () => {
  it('serbest yüzeyde gösterge basıncı sıfır, mutlak basınç tam atmosfer basıncıdır', () => {
    forEachColumn((fluid, level) => {
      const column = { density: LIQUIDS[fluid].density, level };
      expect(gaugeAtDepth(column.density, 0)).toBe(0);
      expect(gaugeAtHeight(level, column)).toBe(0);
      // Yüzeyin üstünde sıvı yoktur: çizim orada da sıfır okur.
      expect(gaugeAtHeight(level + 3, column)).toBe(0);
      expect(gaugeAtHeight(0, column)).toBe(vessel(fluid, level, 0.2).bottomGauge);
      // Serbest yüzey gövde tavanının hizasında ya da altında: o hizada basınç atmosfer basıncıdır.
      const atStep = solveSteppedVessel({ ...column, baseArea: 2, bodyHeight: level, upperArea: 0.2 });
      const belowStep = solveSteppedVessel({ ...column, baseArea: 2, bodyHeight: level + 1, upperArea: 0.2 });
      for (const r of [atStep, belowStep]) {
        expect(r.stepGauge).toBe(0);
        expect(r.stepAbsolute).toBe(P_ATM);
      }
    });
  });

  it('derinlikle doğrusaldır: iki kat derinlik iki kat basınç, basınçlar toplanır', () => {
    for (const fluid of LIQUID_IDS) {
      const rho = LIQUIDS[fluid].density;
      for (const d1 of LEVELS) {
        expect(gaugeAtDepth(rho, 2 * d1)).toBe(2 * gaugeAtDepth(rho, d1));
        for (const d2 of [0.3, 1, 7.7]) expectClose(gaugeAtDepth(rho, d1 + d2), gaugeAtDepth(rho, d1) + gaugeAtDepth(rho, d2));
      }
    }
  });

  it('yoğunlukla doğrusaldır: benzinin taban basıncı aynı yükseklikteki suyun 0,75 katıdır', () => {
    for (const level of LEVELS) {
      for (const upperArea of UPPER_AREAS) {
        expectClose(vessel('gasoline', level, upperArea).bottomGauge, 0.75 * vessel('water', level, upperArea).bottomGauge);
      }
    }
  });

  it('kabın şeklinden bağımsızdır: basınçlar ve basınç yükleri her kesit ve her taban için tam aynıdır', () => {
    const shapeFree = ['bottomGauge', 'bottomAbsolute', 'stepGauge', 'waterHead', 'mercuryHead'] as const;
    forEachColumn((fluid, level) => {
      const reference = vessel(fluid, level, 2);
      for (const baseArea of BASE_AREAS) {
        for (const upperArea of UPPER_AREAS) {
          const r = vessel(fluid, level, upperArea, { baseArea });
          for (const key of shapeFree) expect(r[key], key).toBe(reference[key]);
        }
      }
    });
  });

  it('tabandaki kuvvet p × A₁ dir: üst bölüm ne olursa olsun tam aynı kalır, ağırlık ise değişir', () => {
    forEachColumn((fluid, level) => {
      for (const baseArea of BASE_AREAS) {
        const results = UPPER_AREAS.map((upperArea) => vessel(fluid, level, upperArea, { baseArea }));
        for (const r of results) expect(r.bottomForce).toBe(r.bottomGauge * baseArea);
        expect(new Set(results.map((r) => r.bottomForce)).size).toBe(1);
        // Sıvı üst bölüme çıktıysa her kesit başka bir ağırlık demektir.
        expect(new Set(results.map((r) => r.weight)).size).toBe(level > BODY_HEIGHT ? UPPER_AREAS.length : 1);
      }
    });
  });

  it('dik çeperli kapta ve gövdeyi aşmayan sıvıda kuvvet ağırlığa eşittir, çeper kuvveti tam sıfırdır', () => {
    forEachColumn((fluid, level) => {
      const straight = BASE_AREAS.map((area) => vessel(fluid, level, area, { baseArea: area }));
      const shallow = level <= BODY_HEIGHT ? UPPER_AREAS.map((upperArea) => vessel(fluid, level, upperArea)) : [];
      for (const r of [...straight, ...shallow]) {
        expectClose(r.forceRatio, 1);
        expectClose(r.bottomForce, r.weight);
        expect(r.wallForce).toBe(0);
        expectClose(r.volume, r.columnVolume);
      }
    });
  });

  it('kuvvet oranı geometridir: A₁h / V; sıvıya da yerçekimine de bağlı değildir', () => {
    for (const level of LEVELS) {
      for (const upperArea of UPPER_AREAS) {
        const water = vessel('water', level, upperArea);
        expectClose(water.forceRatio, (2 * level) / water.volume);
        expectClose(water.forceRatio, water.columnVolume / water.volume);
        expectClose(vessel('gasoline', level, upperArea).forceRatio, water.forceRatio);
        // Ay, Dünya, Jüpiter
        for (const gravity of [1.62, G, 24.79]) expectClose(vessel('water', level, upperArea, { gravity }).forceRatio, water.forceRatio);
      }
    }
  });

  it('gösterge ile mutlak basınç her hizada atmosfer basıncı kadar ayrılır', () => {
    forEachColumn((fluid, level) => {
      const r = vessel(fluid, level, 0.2);
      expectClose(r.bottomAbsolute - r.bottomGauge, P_ATM, r.bottomAbsolute);
      expectClose(r.stepAbsolute - r.stepGauge, P_ATM, r.stepAbsolute);
      expectClose(r.absoluteRatio, 1 + r.bottomGauge / P_ATM);
      // Atmosfer basıncı gösterge değerlerine girmez: 0,8 atm'lik bir yaylada da aynıdırlar.
      const highland = vessel(fluid, level, 0.2, { atmosphere: 0.8 * P_ATM });
      expect(highland.bottomGauge).toBe(r.bottomGauge);
      expect(highland.bottomForce).toBe(r.bottomForce);
      expectClose(highland.bottomAbsolute, r.bottomAbsolute - 0.2 * P_ATM);
    });
  });

  it('basınç yükü: derinlik → basınç → derinlik aynı yere döner; su ve cıva sütunu yoğunluk oranıyla ölçeklenir', () => {
    forEachColumn((fluid, level) => {
      const rho = LIQUIDS[fluid].density;
      expectClose(depthForGauge(gaugeAtDepth(rho, level), rho), level);
      const r = vessel(fluid, level, 0.2);
      expectClose(r.waterHead, (level * rho) / 1000);
      expectClose(r.mercuryHead * 13_600, level * rho);
      expectClose(r.specificWeight, rho * G);
    });
    expect(depthForGauge(0, WATER_DENSITY)).toBe(0);
  });

  it('ağırlık hacmi izler, basınç izlemez: üst bölüm genişledikçe ağırlık artar', () => {
    forEachColumn((fluid, level) => {
      const results = UPPER_AREAS.map((upperArea) => vessel(fluid, level, upperArea));
      results.forEach((r, index) => {
        const upperArea = UPPER_AREAS[index] as number;
        expectClose(r.mass, LIQUIDS[fluid].density * r.volume);
        expectClose(r.weight, r.mass * G);
        // Gövdenin üstünde kalan hacim yalnızca üst bölümdür.
        const atBodyHeight = vessel(fluid, BODY_HEIGHT, upperArea).volume;
        if (level >= BODY_HEIGHT) expectClose(r.volume - atBodyHeight, upperArea * (level - BODY_HEIGHT), r.volume);
        expect(r.upperLevel).toBe(Math.max(0, level - BODY_HEIGHT));
        const narrower = results[index - 1];
        if (narrower && level > BODY_HEIGHT) expect(r.weight).toBeGreaterThan(narrower.weight);
      });
    });
  });

  it('hacim gövde tavanında süreklidir', () => {
    const step = 1e-9;
    for (const upperArea of UPPER_AREAS) {
      const at = vessel('water', BODY_HEIGHT, upperArea).volume;
      expect(at).toBe(2 * BODY_HEIGHT);
      // Altında gövde (2 m²), üstünde üst bölüm dolar: hacim sıçramaz, yalnızca eğimi değişir.
      expectClose(vessel('water', BODY_HEIGHT - step, upperArea).volume, at - 2 * step);
      expectClose(vessel('water', BODY_HEIGHT + step, upperArea).volume, at + upperArea * step);
    }
  });
});

describe('düşey denge: paradoksun kendisi', () => {
  /** Modelin kendi ara değerlerine bakmadan, yalnızca girdilerden. */
  function byHand(fluid: LiquidId, level: number, baseArea: number, upperArea: number) {
    const gamma = LIQUIDS[fluid].density * 9.81;
    const upperLevel = Math.max(0, level - BODY_HEIGHT);
    return {
      force: gamma * level * baseArea,
      weight: gamma * (baseArea * Math.min(level, BODY_HEIGHT) + upperArea * upperLevel),
      // Gövde tavanı hizasındaki gösterge basıncı × sıvıya bakan yatay çeperin alanı
      wall: gamma * upperLevel * (baseArea - upperArea),
    };
  }

  const cases: Array<{ name: string; side: -1 | 0 | 1; text: string }> = [
    { name: 'A₂ < A₁', side: 1, text: 'tavan sıvıyı aşağı bastırır, F − W pozitiftir' },
    { name: 'A₂ = A₁', side: 0, text: 'yatay çeper yoktur, F − W sıfırdır' },
    { name: 'A₂ > A₁', side: -1, text: 'basamak sıvıyı taşır, F − W negatiftir' },
  ];

  it.each(cases)('$name: F − W = p(tavan) × (A₁ − A₂); $text', ({ side }) => {
    let checked = 0;
    forEachColumn((fluid, level) => {
      for (const baseArea of BASE_AREAS) {
        for (const upperArea of [...UPPER_AREAS, ...BASE_AREAS]) {
          if (Math.sign(baseArea - upperArea) !== side) continue;
          checked += 1;
          const r = vessel(fluid, level, upperArea, { baseArea });
          const hand = byHand(fluid, level, baseArea, upperArea);
          const scale = Math.max(hand.force, hand.weight);

          // Modelin iki kuvveti, elle bulunan çeper kuvveti kadar ayrılır…
          expectClose(r.bottomForce - r.weight, hand.wall, scale);
          expectClose(hand.force - hand.weight, hand.wall, scale);
          // …ve model aynı farkı çeper tarafından, F ile W'ye bakmadan bulur.
          expectClose(r.wallForce, hand.wall, scale);
          expectClose(r.wallForce, r.stepGauge * (baseArea - upperArea), scale);

          const wet = level > BODY_HEIGHT;
          expect(Math.sign(r.wallForce)).toBe(wet ? side : 0);
          if (wet && side !== 0) expect(Math.sign(r.forceRatio - 1)).toBe(side);
        }
      }
    });
    expect(checked).toBeGreaterThan(100);
  });
});

describe('sabit değerler', () => {
  type Expected = Partial<Record<keyof SteppedVesselResult, number>>;
  // Her satır elle yapılan hesabın kendisidir: ρ = 1000 ya da 750 kg/m³, g = 9,81 m/s², A₁ = 2 m², h₁ = 1 m.
  const anchors: Array<{ name: string; fluid: LiquidId; level: number; upperArea: number; expected: Expected }> = [
    {
      name: 'su, 6 m: 1000 × 9,81 × 6 = 58,86 kPa; mutlak 160 185 Pa; 6,00 m su; 441 mm cıva',
      fluid: 'water',
      level: 6,
      upperArea: 2,
      expected: {
        specificWeight: 9810,
        bottomGauge: 58_860,
        bottomAbsolute: 58_860 + 101_325,
        absoluteRatio: 160_185 / 101_325,
        waterHead: 58_860 / 9810,
        mercuryHead: 58_860 / (13_600 * 9.81),
      },
    },
    {
      name: 'su, 6 m, dik çeperli (A₂ = 2): V = 2 × 6 = 12 m³; W = 12 000 × 9,81 = F = 58 860 × 2',
      fluid: 'water',
      level: 6,
      upperArea: 2,
      expected: { volume: 12, columnVolume: 12, mass: 12_000, weight: 117_720, bottomForce: 117_720, forceRatio: 1, wallForce: 0 },
    },
    {
      name: 'su, 6 m, boru (A₂ = 0,2): V = 2 + 0,2 × 5 = 3 m³; W = 29 430 N; F/W = 4; tavan 49 050 × 1,8 = 88 290 N',
      fluid: 'water',
      level: 6,
      upperArea: 0.2,
      expected: {
        volume: 3,
        weight: 29_430,
        bottomForce: 117_720,
        forceRatio: 4,
        upperLevel: 5,
        stepGauge: 49_050,
        stepAbsolute: 150_375,
        wallForce: 117_720 - 29_430,
      },
    },
    {
      name: 'su, 6 m, hazne (A₂ = 4): V = 2 + 4 × 5 = 22 m³; W = 215 820 N; basamak 49 050 × (2 − 4) = −98 100 N',
      fluid: 'water',
      level: 6,
      upperArea: 4,
      expected: { volume: 22, weight: 215_820, bottomForce: 117_720, wallForce: 117_720 - 215_820, forceRatio: 6 / 11 },
    },
    {
      name: 'su, 12 m, boru (A₂ = 0,2): p = 117 720 Pa; V = 2 + 0,2 × 11 = 4,2 m³; W = 41 202 N; tavan 107 910 × 1,8',
      fluid: 'water',
      level: 12,
      upperArea: 0.2,
      expected: {
        bottomGauge: 117_720,
        volume: 4.2,
        weight: 41_202,
        bottomForce: 235_440,
        forceRatio: 40 / 7,
        stepGauge: 107_910,
        wallForce: 194_238,
      },
    },
    {
      name: 'su, 10,3 m: 101 043 Pa; mutlak 202 368 Pa, atmosferin 1,9972 katı; 757 mm cıva',
      fluid: 'water',
      level: 10.3,
      upperArea: 2,
      expected: { bottomGauge: 101_043, bottomAbsolute: 202_368, absoluteRatio: 202_368 / 101_325, mercuryHead: 101_043 / 133_416 },
    },
    {
      name: 'su, 10,4 m: 102 024 Pa; mutlak 203 349 Pa, atmosferin 2,0069 katı',
      fluid: 'water',
      level: 10.4,
      upperArea: 2,
      expected: { bottomGauge: 102_024, bottomAbsolute: 203_349, absoluteRatio: 203_349 / 101_325 },
    },
    {
      name: 'benzin, 8 m: 750 × 9,81 × 8 = 58 860 Pa, 6 m suyla aynı',
      fluid: 'gasoline',
      level: 8,
      upperArea: 2,
      expected: { bottomGauge: 58_860, waterHead: 6, volume: 16, weight: 117_720, bottomForce: 117_720 },
    },
    {
      name: 'benzin, 10 m, A₂ = 0,1: 73 575 Pa; F = 147 150 N; V = 2,9 m³; W = 2175 × 9,81 = 21 336,75 N',
      fluid: 'gasoline',
      level: 10,
      upperArea: 0.1,
      expected: { bottomGauge: 73_575, bottomForce: 147_150, volume: 2.9, mass: 2175, weight: 21_336.75, forceRatio: 200 / 29 },
    },
    {
      name: 'su, 1 m, A₂ ne olursa olsun: V = 2 m³; F = W = 9810 × 2 = 19 620 N',
      fluid: 'water',
      level: 1,
      upperArea: 0.7,
      expected: { volume: 2, bottomForce: 19_620, weight: 19_620, wallForce: 0, stepGauge: 0, upperLevel: 0 },
    },
    {
      name: 'su, 0,5 m (gövde dolmamış): V = 1 m³; p = 4905 Pa; F = W = 9810 N',
      fluid: 'water',
      level: 0.5,
      upperArea: 0.1,
      expected: { volume: 1, bottomGauge: 4905, bottomForce: 9810, weight: 9810, stepGauge: 0, stepAbsolute: 101_325, wallForce: 0 },
    },
    {
      name: 'su, 25 m (kaydırıcının dışı): 1000 × 9,81 × 25 = 245 250 Pa',
      fluid: 'water',
      level: 25,
      upperArea: 2,
      expected: { bottomGauge: 245_250 },
    },
    {
      name: 'su, 8,2 m, A₂ = 0,1: V = 2 + 0,72 = 2,72 m³; F = 160 884 N; W = 26 683,2 N; F/W = 6,03',
      fluid: 'water',
      level: 8.2,
      upperArea: 0.1,
      expected: { volume: 2.72, bottomForce: 160_884, weight: 26_683.2, forceRatio: 205 / 34 },
    },
    {
      name: 'su, 6 m, A₂ = 4,4: V = 2 + 22 = 24 m³; W = 235 440 N; F/W = 0,5',
      fluid: 'water',
      level: 6,
      upperArea: 4.4,
      expected: { volume: 24, weight: 235_440, forceRatio: 0.5 },
    },
    {
      name: 'su, 5 m, A₂ = 4,5: V = 2 + 18 = 20 m³; W = 196 200 N; F = 98 100 N; F/W = 0,5',
      fluid: 'water',
      level: 5,
      upperArea: 4.5,
      expected: { volume: 20, weight: 196_200, bottomForce: 98_100, forceRatio: 0.5 },
    },
    {
      name: 'su, 8 m, A₂ = 0,5: F = 1000 × 9,81 × 8 × 2 = 156 960 N; V = 2 + 3,5 = 5,5 m³; W = 53 955 N',
      fluid: 'water',
      level: 8,
      upperArea: 0.5,
      expected: { bottomForce: 156_960, volume: 5.5, weight: 53_955 },
    },
    {
      name: 'su, 12 m, A₂ = 4,5 (en ağır durum): V = 2 + 49,5 = 51,5 m³; W = 505 215 N; p = 117 720 Pa',
      fluid: 'water',
      level: 12,
      upperArea: 4.5,
      expected: { volume: 51.5, weight: 505_215, bottomGauge: 117_720, forceRatio: 48 / 103 },
    },
    {
      name: 'benzin, 1 m (en küçük kuvvet): 750 × 9,81 × 1 × 2 = 14 715 N',
      fluid: 'gasoline',
      level: 1,
      upperArea: 2,
      expected: { bottomForce: 14_715, weight: 14_715 },
    },
  ];

  it.each(anchors)('$name', ({ fluid, level, upperArea, expected }) => {
    const r = vessel(fluid, level, upperArea);
    for (const [key, value] of Object.entries(expected) as Array<[keyof SteppedVesselResult, number]>) {
      if (value === 0) expect(r[key], key).toBe(0);
      else expectClose(r[key], value);
    }
  });

  it('yuvarlanmış hâlleri metindeki sayılardır', () => {
    const still = vessel('water', 6, 2);
    expect(still.absoluteRatio).toBeCloseTo(1.5809, 4);
    expect(still.mercuryHead).toBeCloseTo(0.4412, 4);
    expect(vessel('water', 6, 4).forceRatio).toBeCloseTo(0.5455, 4);
    expect(vessel('water', 12, 0.2).forceRatio).toBeCloseTo(5.714, 3);
    expect(vessel('water', 10.3, 2).absoluteRatio).toBeCloseTo(1.9972, 4);
    expect(vessel('water', 10.3, 2).mercuryHead * 1000).toBeCloseTo(757, 0);
    expect(vessel('water', 10.4, 2).absoluteRatio).toBeCloseTo(2.0069, 4);
    expect(vessel('gasoline', 10, 0.1).forceRatio).toBeCloseTo(6.897, 3);
    expect(vessel('water', 8.2, 0.1).forceRatio).toBeCloseTo(6.029, 3);
  });

  it('1 atm gösterge basıncı 10,33 m su ya da 760 mm cıva eder', () => {
    expectClose(depthForGauge(P_ATM, WATER_DENSITY), 101_325 / 9810);
    expect(depthForGauge(P_ATM, WATER_DENSITY)).toBeCloseTo(10.3287, 4);
    expect(depthForGauge(P_ATM, MERCURY_DENSITY)).toBeCloseTo(0.7595, 4);
  });
});

describe('geçersiz girdi', () => {
  const valid: SteppedVesselInput = { density: 1000, level: 6, baseArea: 2, bodyHeight: 1, upperArea: 0.2 };

  it('sıfır ya da negatif yükseklik, yoğunluk, alan, gövde yüksekliği, yerçekimi ve atmosfer basıncı RangeError verir', () => {
    expect(() => solveSteppedVessel(valid)).not.toThrow();
    const positive = ['density', 'level', 'baseArea', 'bodyHeight', 'upperArea', 'gravity', 'atmosphere'] as const;
    for (const key of positive) {
      for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(() => solveSteppedVessel({ ...valid, [key]: bad }), `${key} = ${bad}`).toThrow(RangeError);
      }
    }
  });

  it('tek nokta fonksiyonları da sonlu ve anlamlı girdi ister', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => gaugeAtDepth(bad, 1), `ρ = ${bad}`).toThrow(RangeError);
      expect(() => gaugeAtDepth(1000, 1, bad), `g = ${bad}`).toThrow(RangeError);
      expect(() => depthForGauge(1000, bad), `ρ = ${bad}`).toThrow(RangeError);
      expect(() => depthForGauge(1000, 1000, bad), `g = ${bad}`).toThrow(RangeError);
      expect(() => gaugeAtHeight(1, { density: 1000, level: bad }), `h = ${bad}`).toThrow(RangeError);
      expect(() => gaugeAtHeight(1, { density: bad, level: 6 }), `ρ = ${bad}`).toThrow(RangeError);
    }
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => gaugeAtDepth(1000, bad), `derinlik = ${bad}`).toThrow(RangeError);
      expect(() => depthForGauge(bad, 1000), `basınç = ${bad}`).toThrow(RangeError);
    }
    expect(() => gaugeAtHeight(Number.NaN, { density: 1000, level: 6 })).toThrow(RangeError);
  });

  it('simülasyon: sıfır ya da negatif değer RangeError, bilinmeyen sıvı ve yanlış tip TypeError verir', () => {
    const solve = (params: Partial<Record<keyof HydrostaticParams, ParamValue>>) => hydrostaticSim.solve(params);
    expect(() => solve({ h: 0 })).toThrow(RangeError);
    expect(() => solve({ h: -2 })).toThrow(RangeError);
    expect(() => solve({ a2: 0 })).toThrow(RangeError);
    expect(() => solve({ a2: -0.1 })).toThrow(RangeError);
    expect(() => solve({ fluid: 'mercury' })).toThrow(TypeError);
    expect(() => solve({ fluid: 'oil' })).toThrow(TypeError);
    expect(() => solve({ fluid: true })).toThrow(TypeError);
    expect(() => solve({ h: '6' })).toThrow(TypeError);
    expect(() => solve({ a2: Number.NaN })).toThrow(TypeError);
    expect(() => solve({ a2: Number.POSITIVE_INFINITY })).toThrow(TypeError);
    expect(() => solve({ h: true })).toThrow(TypeError);
  });
});

describe('simülasyonun iki bayrağı', () => {
  const grid = controlGrid();

  it('kontrol ızgarasında ikisi birlikte kalkmaz; oran 1 ± 0,005 içindeyken hiçbiri kalkmaz', () => {
    for (const state of grid) {
      const q = hydrostaticSim.solve({ ...state });
      // Geometriden, modele bakmadan: F/W = A₁h / (A₁h₁ + A₂(h − h₁))
      const ratio = (2 * state.h) / (2 + state.a2 * (state.h - 1));
      expect(q.forceAboveWeight, JSON.stringify(state)).toBe(ratio > 1.005);
      expect(q.forceBelowWeight, JSON.stringify(state)).toBe(ratio < 0.995);
      expect(q.forceAboveWeight && q.forceBelowWeight).toBe(false);
    }
  });

  it('bayraksız durumlar: dik çeperli depo, gövdeyi aşmayan sıvı ve farkın yazılamayacak kadar küçük olduğu iki durum', () => {
    const quiet = grid.filter((state) => {
      const q = hydrostaticSim.solve({ ...state });
      return !q.forceAboveWeight && !q.forceBelowWeight;
    });
    const expected = grid.filter(({ h, a2 }) => a2 === 2 || h === 1 || (h === 1.1 && (a2 === 1.9 || a2 === 2.1)));
    expect(quiet).toEqual(expected);
    // Sıvı başına 111 dik çeperli durum, 1 m'de 44 başka kesit ve o iki durum.
    expect(quiet).toHaveLength(2 * (111 + 44 + 2));

    // O iki durumda fark gerçektir ama oran 1,00 yazılır: su için |F − W| = 0,10 kN.
    const narrow = hydrostaticSim.solve({ fluid: 'water', h: 1.1, a2: 1.9 } satisfies HydrostaticParams);
    const wide = hydrostaticSim.solve({ fluid: 'water', h: 1.1, a2: 2.1 } satisfies HydrostaticParams);
    expect(narrow.forceRatio).toBeCloseTo(1.0046, 4);
    expect(wide.forceRatio).toBeCloseTo(0.9955, 4);
    expectClose(narrow.stepForce as number, 0.0981);
    expectClose(wide.stepForce as number, 0.0981);
  });
});
