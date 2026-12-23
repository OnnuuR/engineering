import { brakeOver, gripForce, kineticEnergy, stoppingDistance, type Approach } from '@/lib/physics/workenergy';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Frenleyen iki özdeş araba (`physics/workenergy.ts`). Üstteki hep 50 km/h ile, alttaki seçilen süratle gelir ve ikisi
 * de aynı çizgide, tutunma sınırında frene basar. Zaman kontrol değildir: fren çizgisinden sonraki yol (x) iki araba
 * için ortaktır, böylece karşılaştırma aynı anda değil aynı noktada yapılır. Duran araba yerinde kalır.
 *
 * Kütle yalnızca kJ değerlerini belirler: sürat ve durma yolu ona bağlı değildir. Üst sınır 80 m, en uzun durma yolunu
 * (90 km/h, μ = 0,40: 79,6 m) içine alır.
 */
export const MASS = 1200;
/** Üstteki arabanın geliş sürati [km/h] */
export const REFERENCE = 50;
const KMH_PER_MS = 3.6;

export const WORK_RANGES = {
  x: { min: 0, max: 80, step: 0.1 },
  v: { min: 30, max: 90, step: 1 },
  mu: { min: 0.4, max: 0.9, step: 0.05 },
} as const satisfies Record<string, NumberRange>;

export interface WorkParams {
  /** Fren çizgisinden sonraki yol [m] */
  x: number;
  /** Alttaki arabanın geliş sürati [km/h] */
  v: number;
  mu: number;
}
type Id = keyof WorkParams;
const DEFAULTS: WorkParams = { x: 0, v: 70, mu: 0.8 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseWorkParams(params: SimParams): WorkParams {
  const read = (id: Id, valid: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || !valid(value)) throw new TypeError(`workenergy: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { x: read('x', (x) => x >= 0), v: read('v', (v) => v > 0), mu: read('mu', (mu) => mu > 0) };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): WorkParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const pick = (id: Id): number => {
    const value = patch[id];
    return settle(isFiniteNumber(value) ? value : base[id], WORK_RANGES[id]);
  };
  return { x: pick('x'), v: pick('v'), mu: pick('mu') };
}

/** İki arabanın fren çizgisindeki hâli; ikisine de aynı kuvvet etkir. */
export function approachesOf({ v, mu }: WorkParams): { upper: Approach; lower: Approach } {
  const force = gripForce(mu, MASS);
  const at = (kmh: number): Approach => ({ mass: MASS, speed: kmh / KMH_PER_MS, force });
  return { upper: at(REFERENCE), lower: at(v) };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const bare = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const workenergySim: SimDefinition = {
  key: 'workenergy',
  params: [
    { id: 'x', kind: 'number', label: 'Fren çizgisinden sonraki yol', symbol: 'x', unit: 'm', digits: 1 },
    { id: 'v', kind: 'number', label: 'Alttaki arabanın geliş sürati', symbol: 'v₁', unit: 'km/h', digits: 0 },
    { id: 'mu', kind: 'number', label: 'Sürtünme katsayısı', symbol: 'μ', unit: '', digits: 2 },
  ],
  quantities: {
    x: number('Fren çizgisinden sonraki yol', 'x', 'm', 1),
    v: number('Alttaki arabanın geliş sürati', 'v₁', 'km/h', 0),
    mu: bare('Sürtünme katsayısı', 'μ', 2),
    reference: number('Üstteki arabanın geliş sürati', 'v₁', 'km/h', 0),
    force: number('Fren kuvveti', 'F', 'kN', 2),
    perMetre: number('Frenin bir metrede aldığı enerji', '', 'kJ', 2),
    startUpper: number('Üsttekinin fren çizgisindeki enerjisi', '', 'kJ', 0),
    startLower: number('Alttakinin fren çizgisindeki enerjisi', '', 'kJ', 0),
    speedUpper: number('Üsttekinin sürati', 'v', 'km/h', 0),
    speedLower: number('Alttakinin sürati', 'v', 'km/h', 0),
    /** Geliş süratinin kalan yüzdesi */
    shareUpper: number('Üsttekinin süratinden kalan', '', '%', 0),
    shareLower: number('Alttakinin süratinden kalan', '', '%', 0),
    energyUpper: number('Üsttekinin kinetik enerjisi', '½mv²', 'kJ', 0),
    energyLower: number('Alttakinin kinetik enerjisi', '½mv²', 'kJ', 0),
    workUpper: number('Frenin üsttekine yaptığı iş', 'U', 'kJ', 0),
    workLower: number('Frenin alttakine yaptığı iş', 'U', 'kJ', 0),
    stopUpper: number('Üsttekinin durma yolu', 'd', 'm', 1),
    stopLower: number('Alttakinin durma yolu', 'd', 'm', 1),
    /** Alttakinin durma yolu / üsttekininki */
    ratio: bare('Durma yollarının oranı', '', 2),
    /** Engel, üstteki arabanın durduğu yerdedir; alttaki oraya varmadan durursa 0 */
    impact: number('Alttakinin engeldeki sürati', '', 'km/h', 0),
    stoppedUpper: flag('Üstteki araba durdu'),
    stoppedLower: flag('Alttaki araba durdu'),
    reaches: flag('Alttaki araba engele varır'),
    passed: flag('Ortak yol engele vardı'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(WORK_RANGES, id)) throw new Error(`workenergy: "${id}" sayısal bir parametre değil`);
    return WORK_RANGES[id as Id];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseWorkParams(params);
    const { upper, lower } = approachesOf(p);
    const [stopUpper, stopLower] = [stoppingDistance(upper), stoppingDistance(lower)];
    const [first, second] = [brakeOver(upper, p.x), brakeOver(lower, p.x)];
    const atObstacle = brakeOver(lower, stopUpper);
    return {
      ...p,
      reference: REFERENCE,
      force: lower.force / 1000,
      perMetre: lower.force / 1000,
      startUpper: kineticEnergy(MASS, upper.speed) / 1000,
      startLower: kineticEnergy(MASS, lower.speed) / 1000,
      speedUpper: first.speed * KMH_PER_MS,
      speedLower: second.speed * KMH_PER_MS,
      shareUpper: (100 * first.speed) / upper.speed,
      shareLower: (100 * second.speed) / lower.speed,
      energyUpper: first.energy / 1000,
      energyLower: second.energy / 1000,
      workUpper: first.work / 1000,
      workLower: second.work / 1000,
      stopUpper,
      stopLower,
      ratio: stopLower / stopUpper,
      impact: atObstacle.speed * KMH_PER_MS,
      stoppedUpper: first.stopped,
      stoppedLower: second.stopped,
      reaches: !atObstacle.stopped,
      passed: p.x >= stopUpper,
    };
  },
};
