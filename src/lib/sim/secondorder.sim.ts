import { overshoot, peakTime, settlingTime, type SecondOrder } from '@/lib/physics/secondorder';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * İkinci mertebe cevap: "1 m yüksel" denen drone (`physics/secondorder.ts`). Öğrenci doğal açısal frekansı ve sönüm
 * oranını seçer; istenen yükselme ve onun üstündeki gergin ip sabittir. İp yalnızca işarettir, hareketi etkilemez.
 *
 * ωₙ 3 rad/s'de kesilir: en büyük ivme ωₙ²r = 9 m/s²'dir (itki ağırlığın 1,92 katı), aşağı yöndeki en büyük ivme
 * 6,7 m/s² ile g'nin altında kalır. ωₙ 0,02'lik adımla artar ki gösteri eğriyi sıçratmadan sıkıştırsın.
 * 101 × 29 = 2929 durum; hepsinde model geçerlidir.
 */
const RANGES: Readonly<Record<keyof SecondOrder, NumberRange>> = {
  omega: { min: 1, max: 3, step: 0.02 },
  zeta: { min: 0.1, max: 1.5, step: 0.05 },
};
const IDS = ['omega', 'zeta'] as const;
const DEFAULTS: SecondOrder = { omega: 1, zeta: 0.3 };

/** İstenen yükselme (basamak) ve ipin yüksekliği, ikisi de kalkış yüksekliğinden [m] */
export const TARGET_HEIGHT = 1;
export const STRING_HEIGHT = 1.2;

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler (ζ = 1 tam 1'dir). */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseSecondorderParams(params: SimParams): SecondOrder {
  const read = (id: keyof SecondOrder): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`secondorder: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { omega: read('omega'), zeta: read('zeta') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): SecondOrder {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof SecondOrder): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { omega: next('omega'), zeta: next('zeta') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const secondorderSim: SimDefinition = {
  key: 'secondorder',
  params: [
    { id: 'omega', ...number('Doğal açısal frekans', 'ωₙ', 'rad/s', 2) },
    { id: 'zeta', ...number('Sönüm oranı', 'ζ', '', 2) },
  ],
  quantities: {
    omega: number('Doğal açısal frekans', 'ωₙ', 'rad/s', 2),
    zeta: { kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', digits: 2 },
    /** Kalkış yüksekliğinden; ζ ≥ 1 iken drone hedefi geçmez, en yüksek nokta hedefin kendisidir. */
    peak: number('En yüksek nokta', '', 'm', 2),
    /** Son değere göre: kazanç 1 olduğundan son değer hedeftir. ζ ≥ 1 iken 0. */
    overshoot: number('Aşım', '', '%', 0),
    /** ζ ≥ 1 iken tepe yoktur (NaN) */
    peakTime: number('Tepe zamanı', '', 's', 2),
    /** Son değerin ±%2 bandına son giriş */
    settling: number('Oturma süresi', '', 's', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const range = IDS.find((known) => known === id);
    if (!range) throw new Error(`secondorder: "${id}" sayısal bir parametre değil`);
    return RANGES[range];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseSecondorderParams(params);
    const share = overshoot(p.zeta);
    return { ...p, peak: TARGET_HEIGHT * (1 + share), overshoot: 100 * share, peakTime: peakTime(p) ?? Number.NaN, settling: settlingTime(p) };
  },
};
