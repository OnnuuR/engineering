import { Q_MAX, Q_MIN, T_MELT, T_SAT, atExcess, atFlux, staysOnFilm, type Regime } from '@/lib/physics/boiling';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Havuz kaynaması. Öğrenci ya yüzeyin sıcaklığını (`dt`) ya da ısıtıcının gücünü (`q`, metrekare başına) ayarlar; öbürü
 * eğriden çıkar. `film` kontrol değildir: güç kipinde aynı akının iki kararlı noktasından hangisinde durulduğunu, yani
 * geçmişi taşır (histerezis). Güç kipine geçince ısıtıcı baştan açılır: çekirdekli kolda, `START_FLUX` akıda.
 */
export type Mode = 'sicaklik' | 'guc';
export interface BoilingParams {
  mode: Mode;
  /** Sıcaklık fazlası [°C] */
  dt: number;
  /** Isı akısı [kW/m²] */
  q: number;
  film: boolean;
}

export const DT_RANGE: NumberRange = { min: 1, max: 250, step: 1 };
export const Q_RANGE: NumberRange = { min: 10, max: 1500, step: 10 };
const RANGES = { dt: DT_RANGE, q: Q_RANGE } as const;
export const START_FLUX = 100;
const DEFAULTS: BoilingParams = { mode: 'sicaklik', dt: 50, q: START_FLUX, film: false };

const isMode = (value: unknown): value is Mode => value === 'sicaklik' || value === 'guc';
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBoilingParams(params: SimParams): BoilingParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`boiling: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    mode: isMode(p.mode) ? p.mode : bad('mode'),
    dt: isFiniteNumber(p.dt) && p.dt > 0 ? p.dt : bad('dt'),
    q: isFiniteNumber(p.q) && p.q > 0 ? p.q : bad('q'),
    film: isBoolean(p.film) ? p.film : bad('film'),
  };
}

export const solvePoint = (p: BoilingParams) => (p.mode === 'guc' ? atFlux(p.q * 1000, p.film) : atExcess(p.dt));

export const REGIME_NAMES: Readonly<Record<Regime, string>> = {
  convection: 'doğal taşınım',
  nucleate: 'çekirdekli kaynama',
  transition: 'geçiş kaynaması',
  film: 'film kaynaması',
};

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const boilingSim: SimDefinition = {
  key: 'boiling',
  params: [
    {
      id: 'mode',
      kind: 'choice',
      label: 'Neyi ayarlıyorsun?',
      symbol: '',
      options: [
        { value: 'sicaklik', label: 'Yüzeyin sıcaklığını' },
        { value: 'guc', label: 'Isıtıcının gücünü' },
      ],
    },
    { id: 'dt', kind: 'number', label: 'Sıcaklık fazlası', symbol: 'ΔT_e', unit: '°C', digits: 0 },
    { id: 'q', kind: 'number', label: 'Isıtıcının verdiği akı', symbol: 'q', unit: 'kW/m²', digits: 0 },
    { id: 'film', kind: 'toggle', label: 'Yüzey film kolunda', symbol: '' },
  ],
  quantities: {
    excess: number('Sıcaklık fazlası', 'ΔT_e', '°C', 0),
    surface: number('Yüzey sıcaklığı', 'T_y', '°C', 0),
    water: number('Suyun sıcaklığı', 'T_d', '°C', 0),
    flux: number('Isı akısı', 'q', 'kW/m²', 0),
    critical: number('Kritik ısı akısı', 'q_k', 'kW/m²', 0),
    lowest: number('En düşük akı', 'q_m', 'kW/m²', 0),
    onFilm: flag('Film kaynaması'),
    melted: flag('Bakırın erime sıcaklığı aşıldı'),
  },
  highlights: [],
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['melted'],
    affected: [],
    note: 'Simülasyondaki yüzey bakırın erime sıcaklığının üstünde; çizimdeki sıcaklık kaba bir hesaptır.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`boiling: "${id}" sayısal bir parametre değil`);
    return RANGES[id as keyof typeof RANGES];
  },
  /** ETKİLEŞİM yolu: aralığa oturtur, kip değişince ısıtıcıyı baştan açar, sıçramayı `film`e yazar. */
  normalize(patch, previous) {
    const mode = [patch.mode, previous?.mode].find(isMode) ?? DEFAULTS.mode;
    const restart = previous !== undefined && previous.mode !== mode;
    const before = restart ? { ...previous, q: DEFAULTS.q, film: false } : previous;
    const pick = (id: 'dt' | 'q'): number => toRange([patch[id], before?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    const q = pick('q');
    const film = staysOnFilm(q * 1000, [patch.film, before?.film].find(isBoolean) ?? false);
    return { mode, dt: pick('dt'), q, film };
  },
  solve(params): SimQuantities {
    const { excess, flux, regime } = solvePoint(parseBoilingParams(params));
    const surface = T_SAT + excess;
    return {
      excess, surface, water: T_SAT, flux: flux / 1000, critical: Q_MAX / 1000, lowest: Q_MIN / 1000,
      onFilm: regime === 'film', melted: surface > T_MELT,
    };
  },
};
