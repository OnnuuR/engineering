import { isolates, transmissibility, transmissibilityPeak } from '@/lib/physics/isolation';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Titreşim yalıtımı: yaylı ve sönümleyicili ayaklar üstündeki cihaz, sarsılan zemin (`physics/isolation.ts`). Öğrenci
 * frekans oranını ve sönüm oranını seçer; zeminin genliği sabittir ve sonuç yalnızca onun katı olarak okunur, bu
 * yüzden bütün büyüklükler boyutsuzdur.
 *
 * Sönüm oranı 0,20'de kesilir: 0,10'da eğrinin tepesi 5,12'ye çıkar ve aynı ölçekte r = 3'ün çubuğu telefonda
 * seçilmez. 69 frekans × 17 sönüm = 1173 durum; hepsinde model geçerlidir.
 */
const RANGES = {
  r: { min: 0.1, max: 3.5, step: 0.05 },
  zeta: { min: 0.2, max: 1, step: 0.05 },
} as const satisfies Record<string, NumberRange>;
type Id = keyof typeof RANGES;
export type IsolationParams = Record<Id, number>;
export const ISOLATION_RANGES: Readonly<Record<Id, Readonly<NumberRange>>> = RANGES;

/** Karşılaştırma eğrisinin (soluk bıçak) sönüm oranı: aralığın alt ucu */
export const REFERENCE_ZETA = RANGES.zeta.min;

const DEFAULTS: IsolationParams = { r: 3, zeta: REFERENCE_ZETA };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler (r = 1 tam 1'dir). */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseIsolationParams(params: SimParams): IsolationParams {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`isolation: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { r: read('r'), zeta: read('zeta') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): IsolationParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { r: next('r'), zeta: next('zeta') };
}

export const isolationSim: SimDefinition = {
  key: 'isolation',
  params: [
    {
      id: 'r',
      kind: 'number',
      label: 'Frekans oranı',
      symbol: 'r',
      unit: '',
      digits: 2,
      hint: "Zeminin frekansı bölü cihazın doğal frekansı. Hızlı sarsıntı da yumuşak yay da r'yi artırır.",
    },
    { id: 'zeta', kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', unit: '', digits: 2 },
  ],
  quantities: {
    r: { kind: 'number', label: 'Frekans oranı', symbol: 'r', digits: 2 },
    zeta: { kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', digits: 2 },
    /** Cihazın genliği bölü zeminin genliği */
    trans: { kind: 'number', label: 'İletilebilirlik', symbol: 'T', digits: 2 },
    /** Aynı frekans oranında, sönüm oranı 0,20 iken (soluk eğri) */
    reference: { kind: 'number', label: 'ζ = 0,20 iken iletilebilirlik', symbol: 'T', digits: 2 },
    /** Şimdiki sönümün eğrisinin tepesi */
    peakR: { kind: 'number', label: 'Tepenin frekans oranı', symbol: 'r', digits: 2 },
    peakTrans: { kind: 'number', label: 'Tepenin iletilebilirliği', symbol: 'T', digits: 2 },
    isolates: { kind: 'flag', label: 'Ayak yalıtım bölgesinde (r > √2)', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id !== 'r' && id !== 'zeta') throw new Error(`isolation: "${id}" sayısal bir parametre değil`);
    return RANGES[id];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { r, zeta } = parseIsolationParams(params);
    const peak = transmissibilityPeak(zeta);
    return {
      r,
      zeta,
      trans: transmissibility({ r, zeta }),
      reference: transmissibility({ r, zeta: REFERENCE_ZETA }),
      peakR: peak.r,
      peakTrans: peak.ratio,
      isolates: isolates(r),
    };
  },
};
