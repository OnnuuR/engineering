import {
  doublingTimeOf,
  periodOf,
  reversedStart,
  settlingTimeOf,
  timeConstantOf,
  zeroOf,
  type PoleZero,
} from '@/lib/physics/splane';
import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * s düzlemi haritası (`physics/splane.ts`): öğrenci bir kutup çiftini ve tek bir sıfırı gezdirir, basamak cevabı değişir.
 *
 * Kutuplar 0,25'lik kare ağda gezer (haritada sürükleme iki yönde aynı adımdadır). Sıfır, tersiyle (1/z) ayarlanır:
 * ortada sıfır yoktur, uçlarda ○ eksenden 2 rad/s uzaktadır. Kazanç son değeri 1'de tuttuğu için sıfır merkeze gelemez
 * (z = 0 iken son değer 0 olurdu); aralık ±2'de kesilir. 0,02'lik adım gösteriyi akıcı kılar. 15 × 11 × 51 = 8415 durum.
 */
const RANGES: Readonly<Record<keyof PoleZero, NumberRange>> = {
  sigma: { min: -3, max: 0.5, step: 0.25 },
  omega: { min: 1.5, max: 4, step: 0.25 },
  inverse: { min: -0.5, max: 0.5, step: 0.02 },
};
const IDS = ['sigma', 'omega', 'inverse'] as const;
const DEFAULTS: PoleZero = { sigma: -1, omega: 3, inverse: -0.5 };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler (ortası tam 0'dır; + 0, −0'ı siler). */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6 + 0;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseSplaneParams(params: SimParams): PoleZero {
  const read = (id: keyof PoleZero): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`splane: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { sigma: read('sigma'), omega: read('omega'), inverse: read('inverse') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): PoleZero {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof PoleZero): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { sigma: next('sigma'), omega: next('omega'), inverse: next('inverse') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

/** Eksi değer okunmaz: işaret düşey eksenin hangi yanında olunduğunu söyler. */
export const sideText = (place: number): string => {
  if (place === 0) return 'tam düşey eksende';
  return `düşey eksenin ${joinValue({ value: formatNumber(Math.abs(place), 2), unit: 'rad/s' })} ${place < 0 ? 'solunda' : 'sağında'}`;
};
const zeroText = (inverse: number): string => (inverse === 0 ? 'sıfır yok' : `sıfır ${sideText(1 / inverse)}`);

export const splaneSim: SimDefinition = {
  key: 'splane',
  params: [
    { id: 'sigma', ...number('Kutbun yatay yeri', 'σ', 'rad/s', 2), valueText: sideText },
    { id: 'omega', ...number('Kutbun düşey yeri', 'ωd', 'rad/s', 2) },
    {
      id: 'inverse',
      ...number('Sıfırın yakınlığı', '1/z', 's', 2),
      valueText: zeroText,
      hint: tieUnits('Ortada (0) sıfır yoktur. Uçlarda ○ düşey eksene en yakındır: sol uçta −2, sağ uçta +2 rad/s.'),
    },
  ],
  quantities: {
    sigma: number('Kutbun yatay yeri', 'σ', 'rad/s', 2),
    omega: number('Kutbun düşey yeri', 'ωd', 'rad/s', 2),
    inverse: number('Sıfırın yakınlığı', '1/z', 's', 2),
    /** Sıfır yoksa NaN */
    zero: number('Sıfırın yeri', 'z', 'rad/s', 2),
    /** Kararsızken bu üç büyüklük yoktur (NaN, "—" yazılır). */
    tau: number('Zarfın zaman sabiti', '1/|σ|', 's', 2),
    settling: number('Oturma süresi', '', 's', 1),
    final: { kind: 'number', label: 'Son değer', symbol: '', digits: 2 },
    period: number('Salınımın periyodu', '', 's', 2),
    /** Ters başlangıcın 0'ın altındaki boyu; sıfır solda ya da yoksa 0 */
    dip: { kind: 'number', label: 'İlk hareket', symbol: '', digits: 2 },
    /** Yalnızca zarf açılırken (σ > 0) */
    doubling: number('Zarfın iki katına çıkma süresi', '', 's', 1),
    unstable: { kind: 'flag', label: 'Kararsız: salınım sönmüyor', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: ['unstable'],
    doubtfulWhen: [],
    affected: ['tau', 'settling', 'final'],
    note: 'Simülasyondaki kutuplar düşey eksenin solunda değil: salınım sönmez, zaman sabiti ve son değer yoktur.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const range = IDS.find((known) => known === id);
    if (!range) throw new Error(`splane: "${id}" sayısal bir parametre değil`);
    return RANGES[range];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseSplaneParams(params);
    const unstable = p.sigma >= 0;
    return {
      ...p,
      zero: zeroOf(p) ?? Number.NaN,
      tau: timeConstantOf(p) ?? Number.NaN,
      settling: settlingTimeOf(p) ?? Number.NaN,
      final: unstable ? Number.NaN : 1,
      period: periodOf(p),
      dip: reversedStart(p)?.depth ?? 0,
      doubling: doublingTimeOf(p) ?? Number.NaN,
      unstable,
    };
  },
};
