import { tieUnits } from '@/lib/format';
import { CARBIDE, HOUR, bestLife, bestSpeed, cutMinutes, partsPerHour, toolLife } from '@/lib/physics/toollife';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Takım ömrü ve bir saatte çıkan parça (`physics/toollife.ts`): karbür uç, çelik parça. Öğrenci kesme hızını ve uç
 * değiştirme süresini seçer. Takım malzemesi kontrol değildir: sayfanın "16'da biri" sözü yalnızca n = 0,25'te
 * doğrudur. Hız aralığı, sabitlerin geçerli sayıldığı aralıktır; bu yüzden uyarı yoktur.
 */
export interface ToollifeParams {
  /** Kesme hızı v [m/dk] */
  speed: number;
  /** Uç değiştirme süresi t_d [dk] */
  change: number;
}

/** Parça başına kesme yolu [m] */
export const PATH = 120;
export const RANGES: Readonly<Record<keyof ToollifeParams, NumberRange>> = {
  speed: { min: 100, max: 500, step: 10 },
  change: { min: 1, max: 10, step: 1 },
};
const DEFAULTS: ToollifeParams = { speed: 250, change: 4 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseToollifeParams(params: SimParams): ToollifeParams {
  const read = (id: keyof ToollifeParams): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && value > 0) return value;
    throw new TypeError(`toollife: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return { speed: read('speed'), change: read('change') };
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const toollifeSim: SimDefinition = {
  key: 'toollife',
  params: [
    {
      ...number('Kesme hızı', 'v', 'm/dk', 0),
      id: 'speed',
      hint: tieUnits(`Karbür uç, çelik parça: C = ${CARBIDE.constant} m/dk, n = 0,25. Parça başına kesme yolu ${PATH} m; ilerleme ve kesme derinliği sabit.`),
    },
    {
      ...number('Uç değiştirme süresi', 't_d', 'dk', 0),
      id: 'change',
      hint: 'Bu sürede tezgâh kesmez. Şerit, uzun bir vardiyanın ortalama bir saatidir.',
    },
  ],
  quantities: {
    speed: number('Kesme hızı', 'v', 'm/dk', 0),
    change: number('Uç değiştirme süresi', 't_d', 'dk', 0),
    life: number('Takım ömrü', 'T', 'dk', 1),
    cutTime: number('Saatte kesmeye giden süre', '', 'dk', 1),
    changeTime: number('Saatte uç değiştirmeye giden süre', '', 'dk', 1),
    // Birimsiz: tuval ile tablo aynı metni yazar, adı "parça" der.
    parts: { kind: 'number', label: 'Saatte çıkan parça', symbol: 'P', digits: 1 },
    bestSpeed: number('En çok parçayı veren hız', '', 'm/dk', 0),
    bestLife: number('En çok parçayı veren ömür', '3·t_d', 'dk', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'speed' || id === 'change') return RANGES[id];
    throw new Error(`toollife: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof ToollifeParams): number => toRange([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { speed: pick('speed'), change: pick('change') };
  },
  solve(params): SimQuantities {
    const { speed, change } = parseToollifeParams(params);
    const life = toolLife(speed);
    const cutTime = cutMinutes(life, change);
    return {
      speed, change, life, cutTime, changeTime: HOUR - cutTime,
      parts: partsPerHour(speed, change, PATH), bestSpeed: bestSpeed(change), bestLife: bestLife(change),
    };
  },
};
