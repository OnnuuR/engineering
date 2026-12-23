import { tieUnits } from '@/lib/format';
import { hoursFor, ratingLife, revolutionsIn, survivorsAt } from '@/lib/physics/bearinglife';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Bilyalı rulmanın L₁₀ ömrü (`physics/bearinglife.ts`). Öğrenci yükü, devir sayısını ve geçen süreyi seçer; rulman
 * sabittir (C = 30 kN). C/P 3 ile 15 arasında kalır: yük hiçbir durumda C'nin yarısını aşmaz.
 *
 * Yükün adımı 0,1 kN'dur: gösterinin ara kareleri de adıma oturur, iri adımda bayrak ve pano sıçrardı.
 */
export const RATING = 30;
/** Panodaki eş rulman sayısı */
export const BEARINGS = 100;
export const BEARINGLIFE_RANGES: Readonly<Record<'load' | 'speed' | 'elapsed', NumberRange>> = {
  load: { min: 2, max: 10, step: 0.1 },
  speed: { min: 600, max: 3000, step: 120 },
  elapsed: { min: 0, max: 30_000, step: 500 },
};
type ParamId = keyof typeof BEARINGLIFE_RANGES;

export interface BearinglifeParams {
  /** Yük P [kN] */
  load: number;
  /** Devir sayısı n [d/dk] */
  speed: number;
  /** Geçen süre [saat] */
  elapsed: number;
}
const DEFAULTS: BearinglifeParams = { load: 2.5, speed: 1440, elapsed: 20_000 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBearinglifeParams(params: SimParams): BearinglifeParams {
  const read = (id: ParamId, allowed: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && allowed(value)) return value;
    throw new TypeError(`bearinglife: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { load: read('load', (v) => v > 0), speed: read('speed', (v) => v > 0), elapsed: read('elapsed', (v) => v >= 0) };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): BearinglifeParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: ParamId): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], BEARINGLIFE_RANGES[id]);
  return { load: next('load'), speed: next('speed'), elapsed: next('elapsed') };
}

const number = (label: string, symbol: string, unit: string | undefined, digits: number) =>
  ({ kind: 'number', label, symbol, digits, ...(unit === undefined ? {} : { unit }) }) as const;
const LOAD = number('Yük', 'P', 'kN', 1);
const SPEED = number('Devir sayısı', 'n', 'd/dk', 0);
const ELAPSED = number('Geçen süre', 't', 'saat', 0);

export const bearinglifeSim: SimDefinition = {
  key: 'bearinglife',
  params: [
    { id: 'load', ...LOAD, unit: 'kN', hint: tieUnits(`Rulman hep aynı: dinamik yük sayısı C = ${RATING} kN.`) },
    { id: 'speed', ...SPEED, unit: 'd/dk' },
    { id: 'elapsed', ...ELAPSED, unit: 'saat', hint: 'Hiçbir rulman değiştirilmez; hepsi baştan beri bu yükte ve bu hızda çalıştı.' },
  ],
  quantities: {
    load: LOAD,
    speed: SPEED,
    elapsed: ELAPSED,
    rating: number('Dinamik yük sayısı', 'C', 'kN', 0),
    ratio: number('Yük oranı', 'C/P', undefined, 1),
    /** Aynı ömür iki birimde: önce devir hesaplanır, saate sonra çevrilir. */
    life: number('L₁₀ ömrü', '(devir)', 'milyon devir', 0),
    lifeHours: number('L₁₀ ömrü', '(saat)', 'saat', 0),
    turned: number('Şimdiye dek dönülen', '', 'milyon devir', 0),
    /** Beklenen sayılar, en yakın tam sayıya yuvarlanmış */
    failed: number('Yorulmuş rulman', '(beklenen)', undefined, 0),
    running: number('Çalışan rulman', '(beklenen)', undefined, 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (Object.hasOwn(BEARINGLIFE_RANGES, id)) return BEARINGLIFE_RANGES[id as ParamId];
    throw new Error(`bearinglife: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { load, speed, elapsed } = parseBearinglifeParams(params);
    const life = ratingLife(RATING, load);
    const lifeHours = hoursFor(life, speed);
    const failed = Math.round(BEARINGS * (1 - survivorsAt(elapsed / lifeHours)));
    return {
      load,
      speed,
      elapsed,
      rating: RATING,
      ratio: RATING / load,
      life,
      lifeHours,
      turned: revolutionsIn(elapsed, speed),
      failed,
      running: BEARINGS - failed,
    };
  },
};
