import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { amplitudeRatio, decibels, phaseShift, type LowPass } from '@/lib/physics/bode';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Bode diyagramı: yalnızca kütlesiyle direnen bir duvardan geçen dalga (`physics/bode.ts`). Öğrenci girişin
 * frekansını, duvarın köşe frekansını ve art arda duran duvarların sayısını seçer.
 *
 * İki frekans kaydırıcısı logaritmiktir, onluk başına on adımla: parametre `logOmega` = log₁₀ω'dır, ama öğrenci hep
 * ω'yı okur (`valueText`; kaydırıcının yanındaki görünen değeri `BodeView` yazar). 31 × 11 × 2 = 682 durum; model
 * hepsinde geçerlidir.
 */
export type Walls = 'bir' | 'iki';
export interface BodeParams {
  /** log₁₀ω, ω girişin açısal frekansı [rad/s] */
  logOmega: number;
  /** log₁₀ωₖ, ωₖ bir duvarın köşe frekansı [rad/s] */
  logCorner: number;
  walls: Walls;
}

const RANGES = {
  logOmega: { min: -1, max: 2, step: 0.1 },
  logCorner: { min: 0, max: 1, step: 0.1 },
} as const satisfies Record<string, NumberRange>;
type LogId = keyof typeof RANGES;
const DEFAULTS: BodeParams = { logOmega: 1, logCorner: 0, walls: 'bir' };

/** Gösterinin ara adımı [dekat]: kaydırıcının adımıyla top aşağı on sıçrayışta inerdi. Gösteri bitince değer kaydırıcının adımına oturur (`snapParam`). */
const DEMO_STEP = 0.01;

/**
 * Üssün gösterdiği frekans [rad/s]. Kaydırıcının durduğu yerlerde iki anlamlı basamaklı yuvarlak sayıdır (1; 1,3; 1,6;
 * 2; 2,5; 3,2; 4; 5; 6,3; 7,9; 10): model ekranda yazan sayıyla hesaplar, elle yapılan hesap da onu tutar. Adımların
 * arası yalnızca gösteri sırasında görülür ve 10ˣ'tir.
 */
export function frequencyAt(exponent: number): number {
  const steps = exponent / RANGES.logOmega.step;
  const settled = Math.abs(steps - Math.round(steps)) < 1e-6;
  return settled ? Number((10 ** exponent).toPrecision(2)) : 10 ** exponent;
}

export const systemOf = ({ logCorner, walls }: BodeParams): LowPass => ({ corner: frequencyAt(logCorner), stages: walls === 'iki' ? 2 : 1 });

const isWalls = (value: unknown): value is Walls => value === 'bir' || value === 'iki';
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max }: NumberRange, step: number): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBodeParams(params: SimParams): BodeParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`bode: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    logOmega: isFiniteNumber(p.logOmega) ? p.logOmega : bad('logOmega'),
    logCorner: isFiniteNumber(p.logCorner) ? p.logCorner : bad('logCorner'),
    walls: isWalls(p.walls) ? p.walls : bad('walls'),
  };
}

const frequencyText = (exponent: number): string => joinValue({ value: formatNumber(frequencyAt(exponent), 2, true), unit: 'rad/s' });
const number = (label: string, symbol: string, unit: string | undefined, digits: number, trimZeros = false) =>
  ({ kind: 'number', label, symbol, ...(unit === undefined ? {} : { unit }), digits, trimZeros }) as const;

export const bodeSim: SimDefinition = {
  key: 'bode',
  params: [
    {
      id: 'logOmega', kind: 'number', label: 'Girişin açısal frekansı', symbol: 'ω', unit: '', digits: 1, valueText: frequencyText,
      hint: tieUnits('Kaydırıcı logaritmiktir: eşit yol, eşit kat.'),
    },
    {
      id: 'logCorner', kind: 'number', label: 'Köşe frekansı', symbol: 'ωₖ', unit: '', digits: 1, valueText: frequencyText,
      hint: tieUnits('Duvar inceldikçe τ küçülür, köşe frekansı büyür.'),
    },
    {
      id: 'walls',
      kind: 'choice',
      label: 'Art arda duvar',
      symbol: '',
      options: [
        { value: 'bir', label: 'Bir duvar' },
        { value: 'iki', label: 'İki duvar' },
      ],
      // Uzaklık tek başına yetmez: arada yankı sürerse dB'ler uzakta da toplanmaz (`tests/unit/bode.test.ts`).
      hint: tieUnits('İki duvar birbirinden uzaktır, aralarında yankı yoktur: ikincinin girişi, birincinin çıkışıdır.'),
    },
  ],
  quantities: {
    omega: number('Girişin açısal frekansı', 'ω', 'rad/s', 2, true),
    corner: number('Köşe frekansı', 'ωₖ', 'rad/s', 2, true),
    relative: number('Köşeye göre frekans', 'ω/ωₖ', undefined, 2, true),
    tau: number('Bir duvarın zaman sabiti', 'τ', 's', 2),
    ratio: number('Genlik oranı', 'M', undefined, 3),
    db: number('Genlik oranı, desibelle', '', 'dB', 1),
    /** Eğrinin 0 dB'nin altında kaldığı miktar, artı işaretle */
    drop: number('0 dB çizgisinden iniş', '', 'dB', 1),
    phase: number('Faz', 'φ', '°', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`bode: "${id}" sayısal bir parametre değil`);
    return RANGES[id as LogId];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur (gösterinin oynattığı ω'yı ara adıma). */
  normalize(patch, previous) {
    const pick = (id: LogId, step: number): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id], step);
    return {
      logOmega: pick('logOmega', DEMO_STEP),
      logCorner: pick('logCorner', RANGES.logCorner.step),
      walls: [patch.walls, previous?.walls].find(isWalls) ?? DEFAULTS.walls,
    };
  },
  solve(params): SimQuantities {
    const p = parseBodeParams(params);
    const omega = frequencyAt(p.logOmega);
    const system = systemOf(p);
    const ratio = amplitudeRatio(omega, system);
    const db = decibels(ratio);
    return {
      omega, corner: system.corner, relative: omega / system.corner, tau: 1 / system.corner,
      ratio, db, drop: -db, phase: (phaseShift(omega, system) * 180) / Math.PI,
    };
  },
};
