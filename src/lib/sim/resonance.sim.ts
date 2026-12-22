import { amplitudePeak, amplitudeRatio, phaseAngle, resonantRatio } from '@/lib/physics/resonance';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Rezonans: genliği sabit harmonik kuvvetle zorlanan kütle-yay-sönümleyicinin kalıcı rejimi
 * (`physics/resonance.ts`). Öğrenci frekans oranını ve sönüm oranını seçer; m, k ve F₀ sonuca yalnızca
 * F₀/k olarak girer, bu yüzden bütün büyüklükler boyutsuzdur.
 *
 * Sönüm oranı 0,10'da kesilir: ζ = 0'ın kalıcı rejimi yoktur ve en büyük genlik oranı (5,03) sabit
 * çizim ölçeğinde okunur kalır. 69 frekans × 19 sönüm = 1311 durum; hepsinde model geçerlidir.
 */
const R_RANGE: NumberRange = { min: 0.1, max: 3.5, step: 0.05 };
const ZETA_RANGE: NumberRange = { min: 0.1, max: 1, step: 0.05 };
export const RESONANCE_R_RANGE: Readonly<NumberRange> = R_RANGE;
export const RESONANCE_ZETA_RANGE: Readonly<NumberRange> = ZETA_RANGE;

export interface ResonanceParams {
  r: number;
  zeta: number;
}

const DEFAULTS: ResonanceParams = { r: 0.5, zeta: 0.1 };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler (r = 1 tam 1'dir). */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseResonanceParams(params: SimParams): ResonanceParams {
  const r = params.r ?? DEFAULTS.r;
  const zeta = params.zeta ?? DEFAULTS.zeta;
  if (!isFiniteNumber(r)) throw new TypeError(`resonance: "r" sonlu bir sayı olmalı (gelen: ${JSON.stringify(r)})`);
  if (!isFiniteNumber(zeta)) throw new TypeError(`resonance: "zeta" sonlu bir sayı olmalı (gelen: ${JSON.stringify(zeta)})`);
  return { r, zeta };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): ResonanceParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    r: settle(isFiniteNumber(patch.r) ? patch.r : base.r, R_RANGE),
    zeta: settle(isFiniteNumber(patch.zeta) ? patch.zeta : base.zeta, ZETA_RANGE),
  };
}

export const resonanceSim: SimDefinition = {
  key: 'resonance',
  params: [
    { id: 'r', kind: 'number', label: 'Frekans oranı', symbol: 'r', unit: '', digits: 2 },
    { id: 'zeta', kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', unit: '', digits: 2 },
  ],
  quantities: {
    r: { kind: 'number', label: 'Frekans oranı', symbol: 'r', digits: 2 },
    zeta: { kind: 'number', label: 'Sönüm oranı', symbol: 'ζ', digits: 2 },
    ratio: { kind: 'number', label: 'Genlik oranı', symbol: 'M', digits: 2 },
    /** Yer değiştirmenin kuvvetten geri kalışı [°], 0..180 */
    phase: { kind: 'number', label: 'Faz açısı', symbol: 'φ', unit: '°', digits: 0 },
    /** Aynı sönümle r = 1'deki genlik oranı, 1/(2ζ) */
    resonantRatio: { kind: 'number', label: 'r = 1 iken genlik oranı', symbol: '1/(2ζ)', digits: 2 },
    /** Tepenin yeri ve yüksekliği. Tepe yoksa (`hasPeak` yanlış) eğrinin en büyük değeri baştadır: r = 0, M = 1. */
    peakR: { kind: 'number', label: 'Tepenin frekans oranı', symbol: 'r', digits: 2 },
    peakRatio: { kind: 'number', label: 'Tepenin genlik oranı', symbol: 'M', digits: 2 },
    hasPeak: { kind: 'flag', label: 'Genlik eğrisinin tepesi var', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'r') return R_RANGE;
    if (id === 'zeta') return ZETA_RANGE;
    throw new Error(`resonance: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { r, zeta } = parseResonanceParams(params);
    const peak = amplitudePeak(zeta);
    return {
      r,
      zeta,
      ratio: amplitudeRatio({ r, zeta }),
      phase: (phaseAngle({ r, zeta }) * 180) / Math.PI,
      resonantRatio: resonantRatio(zeta),
      peakR: peak?.r ?? 0,
      peakRatio: peak?.ratio ?? 1,
      hasPeak: peak !== null,
    };
  },
};
