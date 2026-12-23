import { tieUnits } from '@/lib/format';
import { centreVelocity, collide, kineticEnergy, momentum, spendableEnergy, type Body } from '@/lib/physics/impact';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Duran bir cisme (B) sağa giden bir cismin (A) çarpması (`physics/impact.ts`). A'nın hızı kontrol değildir: bütün hızlar
 * onunla orantılıdır, değiştirmek yalnızca ölçeği oynatırdı. Kütleler gram, momentum kg·m/s, enerji J.
 */
export const STRIKE = 50;
const GRAMS_PER_KG = 1000;

export interface ImpactParams {
  /** Esneklik katsayısı */
  e: number;
  /** Vuranın (A) ve vurulanın (B) kütlesi [g] */
  mA: number;
  mB: number;
}
type Id = keyof ImpactParams;

export const RANGES: Readonly<Record<Id, NumberRange>> = {
  e: { min: 0, max: 1, step: 0.05 },
  mA: { min: 50, max: 400, step: 10 },
  mB: { min: 20, max: 400, step: 10 },
};
const DEFAULTS: ImpactParams = { e: 0, mA: 200, mB: 40 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseImpactParams(params: SimParams): ImpactParams {
  const read = (id: Id, valid: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && valid(value)) return value;
    throw new TypeError(`impact: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { e: read('e', (e) => e >= 0 && e <= 1), mA: read('mA', (m) => m > 0), mB: read('mB', (m) => m > 0) };
}

/** İki cisim, çarpışmadan önce ve sonra; kütleler kg. */
export function bodiesOf({ e, mA, mB }: ImpactParams): { before: [a: Body, b: Body]; after: [a: Body, b: Body] } {
  const before: [Body, Body] = [{ mass: mA / GRAMS_PER_KG, velocity: STRIKE }, { mass: mB / GRAMS_PER_KG, velocity: 0 }];
  return { before, after: collide(...before, e) };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const impactSim: SimDefinition = {
  key: 'impact',
  params: [
    {
      ...number('Esneklik katsayısı', 'e', '', 2),
      id: 'e',
      hint: '0: çarpınca ayrılmazlar. 1: yaklaştıkları hızla ayrılırlar.',
    },
    {
      ...number('Vuranın kütlesi', 'm_A', 'g', 0),
      id: 'mA',
      hint: tieUnits(`A hep ${STRIKE} m/s ile gelir.`),
    },
    {
      ...number('Vurulanın kütlesi', 'm_B', 'g', 0),
      id: 'mB',
      hint: 'B başta hep durur.',
    },
  ],
  quantities: {
    e: { kind: 'number', label: 'Esneklik katsayısı', symbol: 'e', digits: 2 },
    mA: number('Vuranın kütlesi', 'm_A', 'g', 0),
    mB: number('Vurulanın kütlesi', 'm_B', 'g', 0),
    vA: number('Vuranın önceki hızı', 'v_A', 'm/s', 1),
    vB: number('Vurulanın önceki hızı', 'v_B', 'm/s', 1),
    vA2: number('Vuranın sonraki hızı', 'v_A′', 'm/s', 1),
    vB2: number('Vurulanın sonraki hızı', 'v_B′', 'm/s', 1),
    approach: number('Yaklaşma hızı', 'v_A − v_B', 'm/s', 1),
    separation: number('Ayrılma hızı', 'v_B′ − v_A′', 'm/s', 1),
    vCm: number('Kütle merkezinin hızı', '', 'm/s', 1),
    total: number('Toplam momentum', '', 'kg·m/s', 1),
    pA2: number('Vuranın sonraki momentumu', '', 'kg·m/s', 2),
    pB2: number('Vurulanın sonraki momentumu', '', 'kg·m/s', 2),
    energy: number('Önceki kinetik enerji', '', 'J', 1),
    energy2: number('Sonraki kinetik enerji', '', 'J', 1),
    lost: number('Kinetik enerji kaybı', '', '%', 1),
    /** Kütle merkezine göre hareketin payı: e = 0'daki kayıp */
    spendable: number('Bu kütlelerle en büyük kayıp', '', '%', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`impact: "${id}" sayısal bir parametre değil`);
    return RANGES[id as Id];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: Id): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { e: pick('e'), mA: pick('mA'), mB: pick('mB') };
  },
  solve(params): SimQuantities {
    const p = parseImpactParams(params);
    const { before, after } = bodiesOf(p);
    const [energy, energy2] = [kineticEnergy(...before), kineticEnergy(...after)];
    return {
      ...p,
      vA: before[0].velocity,
      vB: before[1].velocity,
      vA2: after[0].velocity,
      vB2: after[1].velocity,
      approach: before[0].velocity - before[1].velocity,
      separation: after[1].velocity - after[0].velocity,
      vCm: centreVelocity(...after),
      total: momentum(...after),
      pA2: momentum(after[0]),
      pB2: momentum(after[1]),
      energy,
      energy2,
      lost: (100 * (energy - energy2)) / energy,
      spendable: (100 * spendableEnergy(...before)) / energy,
    };
  },
};
