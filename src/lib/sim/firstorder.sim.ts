import { START_TEMP, respond, timeOf } from '@/lib/physics/firstorder';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Birinci mertebe cevap: 20 °C'den suya daldırılan termometre (`physics/firstorder.ts`). Öğrenci suyun sıcaklığını,
 * termometrenin zaman sabitini ve zaman imlecini oynatır.
 *
 * Aralıklar: su 30-90 °C (kaynamaz, basamak hiç sıfır olmaz), τ 2-12 s, t 0-60 s (en büyük 5τ). Su birer derece
 * artar ki gösteri 5 °C'lik sıçramalarla değil akarak büyüsün. 61 × 11 × 61 = 40 931 durum.
 */
export interface FirstorderParams {
  /** Suyun sıcaklığı [°C] */
  water: number;
  /** Zaman sabiti [s] */
  tau: number;
  /** Daldırmadan beri geçen süre [s] */
  time: number;
}

const RANGES: Readonly<Record<keyof FirstorderParams, NumberRange>> = {
  water: { min: 30, max: 90, step: 1 },
  tau: { min: 2, max: 12, step: 1 },
  time: { min: 0, max: 60, step: 1 },
};
const IDS = ['water', 'tau', 'time'] as const;
const DEFAULTS: FirstorderParams = { water: 40, tau: 5, time: 5 };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseFirstorderParams(params: SimParams): FirstorderParams {
  const read = (id: keyof FirstorderParams): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`firstorder: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { water: read('water'), tau: read('tau'), time: read('time') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): FirstorderParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof FirstorderParams): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { water: next('water'), tau: next('tau'), time: next('time') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const firstorderSim: SimDefinition = {
  key: 'firstorder',
  params: [
    { id: 'water', ...number('Suyun sıcaklığı', 'T_s', '°C', 0) },
    { id: 'tau', ...number('Zaman sabiti', 'τ', 's', 0) },
    { id: 'time', ...number('Geçen süre', 't', 's', 0) },
  ],
  quantities: {
    water: number('Suyun sıcaklığı', 'T_s', '°C', 0),
    tau: number('Zaman sabiti', 'τ', 's', 0),
    time: number('Geçen süre', 't', 's', 0),
    /** Basamağın boyu: suyun sıcaklığının başlangıçtan farkı */
    step: number('Basamak', 'r', '°C', 0),
    temp: number('Sıcaklık', 'T', '°C', 1),
    progress: number('Alınan yol', '', '%', 0),
    remaining: number('Kalan fark', 'r − y', '°C', 1),
    rate: number('Şu anki hız', '', '°C/s', 1),
    initialRate: number('Başlangıç hızı', '', '°C/s', 1),
    /** Yolun yarısının alındığı an: τ·ln 2 */
    half: number('Yarı yol süresi', '', 's', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const range = IDS.find((known) => known === id);
    if (!range) throw new Error(`firstorder: "${id}" sayısal bir parametre değil`);
    return RANGES[range];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseFirstorderParams(params);
    const { temp, share, remaining, rate, initialRate } = respond(p.water, p.tau, p.time);
    return { ...p, step: p.water - START_TEMP, temp, progress: 100 * share, remaining, rate, initialRate, half: timeOf(0.5, p.tau) };
  },
};
