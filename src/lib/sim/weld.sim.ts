import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { HAZ_T, MELTING_T, SPEED, coolingTime, halfWidth, type Weld } from '@/lib/physics/weld';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Levhanın üst yüzüne çekilen tek dikiş (`physics/weld.ts`). Öğrenci levhanın kalınlığını, ısı girdisini ve ön ısıtma
 * sıcaklığını seçer; soğuma süresi t₈/₅ ile ITAB'ın genişliği modelden çıkar. Kaynak hızı sabittir. Sertlik bir sayı
 * olarak verilmez: çeliğe bağlıdır; görünüm yalnızca soğuma süresinden gelen bir renk çizer.
 */
export interface WeldParams {
  /** Levhanın kalınlığı t [mm] */
  t: number;
  /** Isı girdisi q/v [kJ/mm] */
  heat: number;
  /** Ön ısıtma sıcaklığı T₀ [°C] */
  t0: number;
}

/** Ön ısıtmasız levhanın sıcaklığı [°C] */
export const COLD = 20;
export const RANGES: Readonly<Record<keyof WeldParams, NumberRange>> = {
  t: { min: 10, max: 30, step: 2 },
  heat: { min: 0.6, max: 1.2, step: 0.1 },
  t0: { min: COLD, max: 150, step: 10 },
};
const DEFAULTS: WeldParams = { t: 10, heat: 1, t0: COLD };
/** Metal hiç 500 °C'nin altına inmezse soğuma süresi yoktur. */
const HOTTEST_START = 500;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; kayan nokta artığı temizlenir. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseWeldParams(params: SimParams): WeldParams {
  const read = (id: keyof WeldParams, fits: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || !fits(value)) throw new TypeError(`weld: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { t: read('t', (v) => v > 0), heat: read('heat', (v) => v > 0), t0: read('t0', (v) => v > -273 && v < HOTTEST_START) };
}

/** Fiziğin girdisi: kJ yerine J */
export const weldOf = ({ t, heat, t0 }: WeldParams): Weld => ({ thickness: t, input: 1000 * heat, start: t0 });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const weldSim: SimDefinition = {
  key: 'weld',
  params: [
    { ...number('Levhanın kalınlığı', 't', 'mm', 0), id: 't', hint: 'Levha yatıktır. Eni ve boyu, ısının kenara varamayacağı kadar büyüktür.' },
    { ...number('Isı girdisi', 'q/v', 'kJ/mm', 1), id: 'heat', hint: tieUnits(`Bir milimetre dikişe giren ısıdır. Kaynak hızı ${SPEED} mm/s, sabittir.`) },
    {
      ...number('Ön ısıtma sıcaklığı', 'T₀', '°C', 0),
      id: 't0',
      hint: tieUnits(`Levhanın kaynaktan önceki sıcaklığıdır. ${COLD} °C'de ön ısıtma yoktur.`),
      valueText: (value) => (value === COLD ? `${COLD}\u202f°C, ön ısıtma yok` : joinValue({ value: formatNumber(value, 0), unit: '°C' })),
    },
  ],
  quantities: {
    t: number('Levhanın kalınlığı', 't', 'mm', 0),
    heat: number('Isı girdisi', 'q/v', 'kJ/mm', 1),
    t0: number('Ön ısıtma sıcaklığı', 'T₀', '°C', 0),
    t85: number("Soğuma süresi, 800 °C'den 500 °C'ye", 't₈/₅', 's', 1),
    trail: number('800 ile 500 °C arasındaki parçanın boyu', '', 'mm', 0),
    haz: number("ITAB'ın genişliği, dikişin bir yanında", '', 'mm', 1),
    bead: number('Dikişin genişliği', '', 'mm', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 't' || id === 'heat' || id === 't0') return RANGES[id];
    throw new Error(`weld: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof WeldParams): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { t: pick('t'), heat: pick('heat'), t0: pick('t0') };
  },
  solve(params): SimQuantities {
    const p = parseWeldParams(params);
    const weld = weldOf(p);
    const [t85, bead, outer] = [coolingTime(weld), halfWidth(weld, MELTING_T), halfWidth(weld, HAZ_T)];
    return { ...p, t85, trail: SPEED * t85, haz: outer - bead, bead: 2 * bead };
  },
};
