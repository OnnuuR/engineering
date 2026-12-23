import { tieUnits } from '@/lib/format';
import { decayLength, excessShare, finHeat, idealHeat, type Fin } from '@/lib/physics/fin';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Sıcak duvara takılı kanatçıklar (`physics/fin.ts`). Toplam boy sabitken şerit n eşit parçaya kesilir ve hepsi duvara
 * takılır: metal ve yüzey aynı kalır, yalnızca köke uzaklık değişir. Q bütün parçaların attığı ısıdır.
 *
 * Kalınlık, genişlik ve iki sıcaklık sabittir. k değerleri tipik, yuvarlatılmış değerlerdir.
 */
export const THICKNESS = 0.001;
export const WIDTH = 0.1;
/** Duvarın, yani köklerin ve havanın sıcaklığı [°C] */
export const ROOT = 80;
export const AIR = 20;

export type Material = 'bakir' | 'aluminyum' | 'celik';
/** Isı iletim katsayıları [W/(m·K)] */
export const CONDUCTIVITY: Readonly<Record<Material, number>> = { bakir: 400, aluminyum: 200, celik: 15 };
const MATERIALS: ReadonlyArray<{ value: Material; label: string }> = [
  { value: 'bakir', label: 'Bakır' },
  { value: 'aluminyum', label: 'Alüminyum' },
  { value: 'celik', label: 'Paslanmaz çelik' },
];

export const FIN_RANGES = {
  pieces: { min: 1, max: 4, step: 1 },
  length: { min: 4, max: 20, step: 1 },
  h: { min: 10, max: 100, step: 10 },
} as const satisfies Record<string, NumberRange>;
type NumberId = keyof typeof FIN_RANGES;

export interface FinParams {
  /** Eşit parça sayısı */
  pieces: number;
  /** Parçaların toplam boyu [cm] */
  length: number;
  material: Material;
  /** Isı taşınım katsayısı [W/(m²·K)] */
  h: number;
}
const DEFAULTS: FinParams = { pieces: 1, length: 10, material: 'aluminyum', h: 50 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isMaterial = (value: unknown): value is Material => typeof value === 'string' && Object.hasOwn(CONDUCTIVITY, value);
const settle = (value: number, { min, max, step }: NumberRange): number => min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseFinParams(params: SimParams): FinParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`fin: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const positive = (id: NumberId): number => {
    const value = p[id];
    return isFiniteNumber(value) && value > 0 ? value : bad(id);
  };
  return {
    pieces: Number.isInteger(p.pieces) ? positive('pieces') : bad('pieces'),
    length: positive('length'),
    material: isMaterial(p.material) ? p.material : bad('material'),
    h: positive('h'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): FinParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const pick = (id: NumberId): number => {
    const value = patch[id];
    return settle(isFiniteNumber(value) ? value : base[id], FIN_RANGES[id]);
  };
  return { pieces: pick('pieces'), length: pick('length'), material: isMaterial(patch.material) ? patch.material : base.material, h: pick('h') };
}

/** Duvara takılı tek bir parça; n parçanın hepsi özdeştir. */
export const finOf = ({ pieces, length, material, h }: FinParams): Fin => ({
  length: length / 100 / pieces,
  thickness: THICKNESS,
  width: WIDTH,
  k: CONDUCTIVITY[material],
  h,
});

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const bare = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, digits }) as const;

export const finSim: SimDefinition = {
  key: 'fin',
  params: [
    {
      id: 'pieces',
      kind: 'number',
      label: 'Parça sayısı',
      symbol: 'n',
      unit: '',
      digits: 0,
      hint: 'Şerit eşit parçalara kesilir, hepsi duvara takılır.',
      valueText: (value) => (value === 1 ? 'tek parça' : `${value} parça`),
    },
    { id: 'length', kind: 'number', label: 'Toplam boy', symbol: '', unit: 'cm', digits: 0, hint: 'Bütün parçaların boylarının toplamı.' },
    { id: 'material', kind: 'choice', label: 'Malzeme', symbol: '', options: MATERIALS, hint: tieUnits('k: bakır 400, alüminyum 200, paslanmaz çelik 15 W/(m·K).') },
    { id: 'h', kind: 'number', label: 'Isı taşınım katsayısı', symbol: 'h', unit: 'W/(m²·K)', digits: 0, hint: 'Hava hızlandıkça büyür.' },
  ],
  quantities: {
    pieces: bare('Parça sayısı', 'n', 0),
    length: number('Toplam boy', '', 'cm', 0),
    h: number('Isı taşınım katsayısı', 'h', 'W/(m²·K)', 0),
    k: number('Isı iletim katsayısı', 'k', 'W/(m·K)', 0),
    piece: number('Bir parçanın boyu', 'L', 'cm', 1),
    decay: number('Sönme boyu', 'ℓ', 'cm', 1),
    heat: number('Atılan ısı', 'Q', 'W', 1),
    ideal: number('Her yeri kök sıcaklığında olsa atılacak ısı', '', 'W', 1),
    efficiency: bare('Kanatçık verimi', 'η', 2),
    tip: number('Uç sıcaklığı', '', '°C', 1),
    root: number('Kök sıcaklığı', '', '°C', 0),
    air: number('Hava sıcaklığı', '', '°C', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(FIN_RANGES, id)) throw new Error(`fin: "${id}" sayısal bir parametre değil`);
    return FIN_RANGES[id as NumberId];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseFinParams(params);
    const fin = finOf(p);
    const excess = ROOT - AIR;
    const [heat, ideal] = [p.pieces * finHeat(fin, excess), p.pieces * idealHeat(fin, excess)];
    return {
      pieces: p.pieces,
      length: p.length,
      h: p.h,
      k: fin.k,
      piece: 100 * fin.length,
      decay: 100 * decayLength(fin),
      heat,
      ideal,
      efficiency: heat / ideal,
      tip: AIR + excess * excessShare(fin, fin.length),
      root: ROOT,
      air: AIR,
    };
  },
};
