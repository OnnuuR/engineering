import { biot, halfTime, sphereLength, sphereProfile, timeConstant } from '@/lib/physics/lumped';
import { formatNumber, tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Yan yana soğuyan üç küre: bakır, paslanmaz çelik, patates (`physics/lumped.ts`). Çapları, ortamları ve hacimce ısı
 * sığaları aynıdır, yalnızca ısı iletim katsayıları (k) başkadır; zaman sabiti τ bu yüzden ortaktır. Süre τ'nun katıdır:
 * aynı kaydırıcı durgun havadaki saatlere de akan sudaki saniyelere de yeter. Sabitler tipik, yuvarlatılmış değerlerdir.
 */
export const SPHERES = [
  { id: 'cu', name: 'Bakır', k: 400 },
  { id: 'ss', name: 'Çelik', k: 15 },
  { id: 'po', name: 'Patates', k: 0.5 },
] as const;
export type SphereId = (typeof SPHERES)[number]['id'];

/** Hacimce ısı sığası ρ·c [J/(m³·K)] */
export const HEAT_CAPACITY = 3.6e6;
/** Kürelerin başlangıç sıcaklığı ve ortamın sıcaklığı [°C] */
export const START = 80;
export const AMBIENT = 20;
/** Ortamlar ve yüzeydeki ısı taşınım katsayısı h [W/(m²·K)] */
export const MEDIA = { hava: 10, uflenen: 50, su: 1000 } as const;
export type Medium = keyof typeof MEDIA;

export const LUMPED_RANGES = {
  time: { min: 0, max: 2, step: 0.05 },
  d: { min: 1, max: 10, step: 0.5 },
} as const satisfies Record<string, NumberRange>;

export interface LumpedParams {
  /** Geçen süre, zaman sabitinin katı (süre/τ) */
  time: number;
  medium: Medium;
  /** Kürelerin çapı [cm] */
  d: number;
}
const DEFAULTS: LumpedParams = { time: 0, medium: 'hava', d: 4 };

const isMedium = (value: unknown): value is Medium => typeof value === 'string' && Object.hasOwn(MEDIA, value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseLumpedParams(params: SimParams): LumpedParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`lumped: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    time: isFiniteNumber(p.time) && p.time >= 0 ? p.time : bad('time'),
    medium: isMedium(p.medium) ? p.medium : bad('medium'),
    d: isFiniteNumber(p.d) && p.d > 0 ? p.d : bad('d'),
  };
}

const celsius = (theta: number): number => AMBIENT + (START - AMBIENT) * theta;
export const biotOf = (p: LumpedParams, k: number): number => biot(MEDIA[p.medium], sphereLength(p.d / 100), k);
/** Bir kürenin kesiti: `rho` = r/R uzaklığındaki sıcaklık [°C] */
export function temperatureOf(p: LumpedParams, k: number): (rho: number) => number {
  const theta = sphereProfile(biotOf(p, k), p.time);
  return (rho) => celsius(theta(rho));
}

const number = (label: string, symbol: string, unit: string | undefined, digits: number, trimZeros = false) =>
  ({ kind: 'number', label, symbol, digits, ...(unit ? { unit } : {}), ...(trimZeros ? { trimZeros } : {}) }) as const;

export const lumpedSim: SimDefinition = {
  key: 'lumped',
  params: [
    {
      id: 'time',
      kind: 'number',
      label: 'Geçen süre',
      symbol: '',
      unit: 'τ',
      digits: 2,
      valueText: (value) => `${formatNumber(value, 2)} zaman sabiti`,
    },
    {
      id: 'medium',
      kind: 'choice',
      label: 'Ortam',
      symbol: '',
      options: [
        { value: 'hava', label: 'Durgun hava' },
        { value: 'uflenen', label: 'Üflenen hava' },
        { value: 'su', label: 'Akan su' },
      ],
      hint: tieUnits(`Hepsi ${AMBIENT} °C. Yüzeydeki h sırayla ${Object.values(MEDIA).slice(0, 2).join(', ')} ve ${MEDIA.su} W/(m²·K). h büyüdükçe τ, yani zaman sabiti kısalır.`),
    },
    { id: 'd', kind: 'number', label: 'Kürelerin çapı', symbol: 'D', unit: 'cm', digits: 1 },
  ],
  quantities: {
    time: number('Geçen süre', '', 'τ', 2),
    d: number('Kürelerin çapı', 'D', 'cm', 1, true),
    h: number('Isı taşınım katsayısı', 'h', 'W/(m²·K)', 0),
    lc: number('Karakteristik uzunluk', 'Lc', 'mm', 1, true),
    minutes: number('Geçen süre', '', 'dk', 1, true),
    seconds: number('Geçen süre', '', 's', 1, true),
    tauMin: number('Zaman sabiti', 'τ', 'dk', 1, true),
    tauSec: number('Zaman sabiti', 'τ', 's', 1, true),
    cuBi: number('Bakırın Biot sayısı', 'Bi', undefined, 5),
    cuCenter: number('Bakırın merkez sıcaklığı', '', '°C', 1),
    cuSurface: number('Bakırın yüzey sıcaklığı', '', '°C', 1),
    cuHalfMin: number('Bakırın merkezindeki farkın yarıya inme süresi', '', 'dk', 1),
    cuHalfSec: number('Bakırın merkezindeki farkın yarıya inme süresi', '', 's', 0),
    ssBi: number('Çeliğin Biot sayısı', 'Bi', undefined, 3),
    ssCenter: number('Çeliğin merkez sıcaklığı', '', '°C', 1),
    ssSurface: number('Çeliğin yüzey sıcaklığı', '', '°C', 1),
    ssHalfMin: number('Çeliğin merkezindeki farkın yarıya inme süresi', '', 'dk', 1),
    ssHalfSec: number('Çeliğin merkezindeki farkın yarıya inme süresi', '', 's', 0),
    poBi: number('Patatesin Biot sayısı', 'Bi', undefined, 2),
    poCenter: number('Patatesin merkez sıcaklığı', '', '°C', 1),
    poSurface: number('Patatesin yüzey sıcaklığı', '', '°C', 1),
    poHalfMin: number('Patatesin merkezindeki farkın yarıya inme süresi', '', 'dk', 1),
    poHalfSec: number('Patatesin merkezindeki farkın yarıya inme süresi', '', 's', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(LUMPED_RANGES, id)) throw new Error(`lumped: "${id}" sayısal bir parametre değil`);
    return LUMPED_RANGES[id as keyof typeof LUMPED_RANGES];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'time' | 'd') => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], LUMPED_RANGES[id]);
    return { time: pick('time'), medium: [patch.medium, previous?.medium].find(isMedium) ?? DEFAULTS.medium, d: pick('d') };
  },
  solve(params): SimQuantities {
    const p = parseLumpedParams(params);
    const h = MEDIA[p.medium];
    const length = sphereLength(p.d / 100);
    const tau = timeConstant(HEAT_CAPACITY, length, h);
    const spheres = SPHERES.flatMap(({ id, k }): Array<[string, number]> => {
      const at = temperatureOf(p, k);
      const half = halfTime(biotOf(p, k)) * tau;
      return [[`${id}Bi`, biotOf(p, k)], [`${id}Center`, at(0)], [`${id}Surface`, at(1)], [`${id}HalfMin`, half / 60], [`${id}HalfSec`, half]];
    });
    return {
      time: p.time, d: p.d, h, lc: length * 1000,
      minutes: (p.time * tau) / 60, seconds: p.time * tau, tauMin: tau / 60, tauSec: tau,
      ...Object.fromEntries(spheres),
    };
  },
};
