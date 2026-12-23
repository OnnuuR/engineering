import { tieUnits } from '@/lib/format';
import { MATERIALS, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Yorulma ve S-N eğrisi: malzeme ve gerilme genliği verilir, ömür eğriden okunur. Genliğin aralığı malzemeye bağlıdır;
 * ikisinde de akma dayanımının altında ve 10³ çevrimin çok üstünde kalır. Malzeme değişince genlik yeni aralığa oturur.
 */
export interface FatigueParams {
  material: MaterialId;
  /** Gerilme genliği [MPa] */
  amplitude: number;
}

export const AMPLITUDE_RANGES: Readonly<Record<MaterialId, NumberRange>> = {
  steel: { min: 200, max: 390, step: 1 },
  aluminium: { min: 95, max: 220, step: 1 },
};
/** Milin devri: süre, ömrün bu hızdaki karşılığıdır [çevrim/dk]. */
export const SPEED = 3000;
/** Sayfanın açılış durumu; çizimdeki ilk fitil de budur ve malzeme değişince yerinde kalır. */
export const START: Readonly<FatigueParams> = { material: 'steel', amplitude: 350 };

const isMaterial = (value: unknown): value is MaterialId => typeof value === 'string' && Object.hasOwn(MATERIALS, value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseFatigueParams(params: SimParams): FatigueParams {
  const { material, amplitude } = { ...START, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`fatigue: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    material: isMaterial(material) ? material : bad('material'),
    amplitude: isFiniteNumber(amplitude) && amplitude > 0 ? amplitude : bad('amplitude'),
  };
}

const number = (label: string, symbol: string, unit: string) => ({ kind: 'number', label, symbol, unit, digits: 0 }) as const;

export const fatigueSim: SimDefinition = {
  key: 'fatigue',
  params: [
    { id: 'amplitude', kind: 'number', label: 'Gerilme genliği', symbol: 'σ_a', unit: 'MPa', digits: 0 },
    {
      id: 'material',
      kind: 'choice',
      label: 'Malzeme',
      symbol: '',
      options: [
        { value: 'steel', label: 'Çelik' },
        { value: 'aluminium', label: 'Alüminyum' },
      ],
      hint: tieUnits('Kaydırıcı iki malzemede de akma dayanımının altında kalır.'),
    },
  ],
  quantities: {
    amplitude: number('Gerilme genliği', 'σ_a', 'MPa'),
    life: number('Ömür', 'N', 'bin çevrim'),
    minutes: number(tieUnits(`${SPEED} d/dk'da süre`), 't', 'dk'),
    limit: number('Dayanma sınırı', 'σ_D', 'MPa'),
    yield: number('Akma dayanımı', 'σ_akma', 'MPa'),
    ultimate: number('Çekme dayanımı', 'σ_ç', 'MPa'),
    endless: { kind: 'flag', label: 'Ömür bitmez', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...START }),
  range(id, params) {
    if (id !== 'amplitude') throw new Error(`fatigue: "${id}" sayısal bir parametre değil`);
    return AMPLITUDE_RANGES[isMaterial(params.material) ? params.material : START.material];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, genliği malzemenin aralığına oturtur. */
  normalize(patch, previous) {
    const material = [patch.material, previous?.material].find(isMaterial) ?? START.material;
    const amplitude = [patch.amplitude, previous?.amplitude].find(isFiniteNumber) ?? START.amplitude;
    return { material, amplitude: toRange(amplitude, AMPLITUDE_RANGES[material]) };
  },
  solve(params): SimQuantities {
    const { material, amplitude } = parseFatigueParams(params);
    const { ultimate, yield: yieldStrength, anchor, plateau } = MATERIALS[material];
    const cycles = cyclesToFailure(material, amplitude);
    return {
      amplitude,
      life: cycles / 1000,
      minutes: cycles / SPEED,
      limit: plateau ? anchor.stress : Number.NaN,
      yield: yieldStrength,
      ultimate,
      endless: cycles === Number.POSITIVE_INFINITY,
    };
  },
};
