import { STEP, TARGET_TEMP, integralLimit, isStable, overshoot, respond, settlingTime, steadyError, type Gains } from '@/lib/physics/pid';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * PID: sıcaklığı 20 °C'den 120 °C'ye çıkarılan fırının basamak cevabı (`physics/pid.ts`). Öğrenci yalnızca üç
 * kazancı seçer; süreç, hedef ve benzetim süresi sabittir.
 *
 * Aralıklar: K_p sıfırdan başlamaz (kontrolsüz fırının anlatacağı yoktur); K_i 4'e çıkar ki K_p = 4 iken kararlılık
 * sınırı (3,13) kaydırıcının içinde kalsın. 10 × 41 × 13 = 5330 durum.
 */
const KP_RANGE: NumberRange = { min: 1, max: 10, step: 1 };
const KI_RANGE: NumberRange = { min: 0, max: 4, step: 0.1 };
const KD_RANGE: NumberRange = { min: 0, max: 12, step: 1 };
const RANGES: Readonly<Record<keyof Gains, NumberRange>> = { kp: KP_RANGE, ki: KI_RANGE, kd: KD_RANGE };
const IDS = ['kp', 'ki', 'kd'] as const;

const DEFAULTS: Gains = { kp: 1, ki: 0, kd: 0 };

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler. */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parsePidParams(params: SimParams): Gains {
  const read = (id: keyof Gains): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`pid: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { kp: read('kp'), ki: read('ki'), kd: read('kd') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): Gains {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof Gains): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { kp: next('kp'), ki: next('ki'), kd: next('kd') };
}

export const pidSim: SimDefinition = {
  key: 'pid',
  params: [
    { id: 'kp', kind: 'number', label: 'Oransal kazanç', symbol: 'K_p', unit: '', digits: 0 },
    { id: 'ki', kind: 'number', label: 'İntegral kazancı', symbol: 'K_i', unit: 'dk⁻¹', digits: 1 },
    { id: 'kd', kind: 'number', label: 'Türev kazancı', symbol: 'K_d', unit: 'dk', digits: 0 },
  ],
  quantities: {
    kp: { kind: 'number', label: 'Oransal kazanç', symbol: 'K_p', digits: 0 },
    ki: { kind: 'number', label: 'İntegral kazancı', symbol: 'K_i', unit: 'dk⁻¹', digits: 1 },
    kd: { kind: 'number', label: 'Türev kazancı', symbol: 'K_d', unit: 'dk', digits: 0 },
    /** Kararsızken bu beş büyüklük yoktur (NaN, "—" yazılır); oturma süresi benzetim boyunca oturmayan cevapta da yoktur. */
    steadyError: { kind: 'number', label: 'Kalıcı hata', symbol: 'e_∞', unit: '°C', digits: 1 },
    finalTemp: { kind: 'number', label: 'Son sıcaklık', symbol: 'T', unit: '°C', digits: 1 },
    /** Oturunca ısıtıcıyı açık tutan kontrol sinyali: son sıcaklığın başlangıçtan farkı */
    holdingSignal: { kind: 'number', label: 'Oturunca kontrol sinyali', symbol: 'u', unit: '°C', digits: 1 },
    overshoot: { kind: 'number', label: 'Aşım', symbol: '', unit: '%', digits: 0 },
    settling: { kind: 'number', label: 'Oturma süresi', symbol: '', unit: 'dk', digits: 0 },
    /** Aynı K_p ve K_d ile salınımın sönmediği en küçük K_i */
    integralLimit: { kind: 'number', label: 'Kararlılık sınırı', symbol: 'K_i', unit: 'dk⁻¹', digits: 2 },
    unstable: { kind: 'flag', label: 'Kararsız: salınım sönmüyor', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: ['unstable'],
    doubtfulWhen: [],
    affected: ['steadyError', 'finalTemp', 'holdingSignal', 'overshoot', 'settling'],
    note: 'Simülasyondaki kazançlarla sistem kararsız: sıcaklık hiçbir değerde oturmaz, kalıcı hatası hesaplanamaz.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const range = IDS.find((known) => known === id);
    if (!range) throw new Error(`pid: "${id}" sayısal bir parametre değil`);
    return RANGES[range];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const gains = parsePidParams(params);
    const error = steadyError(gains);
    const response = error === null ? null : respond(gains);
    return {
      ...gains,
      steadyError: error ?? Number.NaN,
      finalTemp: error === null ? Number.NaN : TARGET_TEMP - error,
      holdingSignal: error === null ? Number.NaN : STEP - error,
      overshoot: response ? overshoot(response) : Number.NaN,
      settling: (response && settlingTime(response, error!)) ?? Number.NaN,
      integralLimit: integralLimit(gains),
      unstable: !isStable(gains),
    };
  },
};
