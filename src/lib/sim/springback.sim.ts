import { SHEETS, THICKNESS, bendNumber, dieFor, elasticShare, keptShare, unload, type SheetId } from '@/lib/physics/springback';
import { MATERIALS } from '@/lib/physics/tensile';
import { tieUnits } from '@/lib/format';
import type { NumberRange, QuantityMeta, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Tek kalıpta sırayla bükülen üç sac (`physics/springback.ts`). Öğrenci yükü bırakır (`release`), kalıbın bükme yarıçapını
 * (`radius`) ve açısını (`die`) seçer. Aralıkların içinde x en çok 0,08, dış yüzün uzaması en çok %10'dur.
 */
const RANGES: Readonly<Record<keyof SpringbackParams, NumberRange>> = {
  release: { min: 0, max: 100, step: 1 },
  radius: { min: 10, max: 40, step: 2 },
  die: { min: 80, max: 120, step: 1 },
};

export interface SpringbackParams {
  /** Yükün bırakılan payı [%] */
  release: number;
  /** Kalıbın bükme yarıçapı R_k [mm], sacın orta çizgisinde */
  radius: number;
  /** Kalıbın bükme açısı θ_k [°], düz durumdan */
  die: number;
}
const DEFAULTS: SpringbackParams = { release: 0, radius: 30, die: 90 };

export const SHEET_NAMES: Readonly<Record<SheetId, string>> = { steel: 'çelik', strong: 'yüksek dayanımlı çelik', aluminium: 'alüminyum' };

/** Her sacın büyüklükleri; kimlikleri sacın kimliği ile bu ekten oluşur (`steelAngle`). */
const SHEET_QUANTITIES = {
  Modulus: { label: 'elastisite modülü', symbol: 'E', unit: 'GPa', digits: 0 },
  Yield: { label: 'akma dayanımı', symbol: 'σ_akma', unit: 'MPa', digits: 0 },
  Share: { label: 'elastik pay', symbol: 'σ_akma/E', unit: '%', digits: 2 },
  Radius: { label: 'bükme yarıçapı', symbol: 'R', unit: 'mm', digits: 1 },
  Angle: { label: 'bükme açısı', symbol: 'θ', unit: '°', digits: 1 },
  Back: { label: 'geri yaylanma', symbol: 'θ_k − θ', unit: '°', digits: 1 },
  /** Yükün tamamı kalkınca 90° bükülü kalan sacın kalıbı */
  Die: { label: '90° için kalıbın açısı', symbol: 'θ_k', unit: '°', digits: 1 },
} as const;
export type SheetQuantity = keyof typeof SHEET_QUANTITIES;
export const sheetQuantity = (sheet: SheetId, quantity: SheetQuantity): string => `${sheet}${quantity}`;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; kayan nokta artığı temizlenir. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;
/** Kayan nokta artığı eşikleri ve tabloyu ayırmasın: 1e-9'a yuvarlanır. */
const clean = (value: number): number => Math.round(value * 1e9) / 1e9;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseSpringbackParams(params: SimParams): SpringbackParams {
  const read = (id: keyof SpringbackParams, fits: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || !fits(value)) throw new TypeError(`springback: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { release: read('release', (v) => v >= 0 && v <= 100), radius: read('radius', (v) => v > 0), die: read('die', (v) => v > 0 && v < 180) };
}

function sheetState(sheet: SheetId, { release, radius, die }: SpringbackParams): Record<SheetQuantity, number> {
  const share = elasticShare(sheet);
  const kept = keptShare(bendNumber(share, radius));
  const now = unload({ angle: die, radius }, kept, release / 100);
  return {
    Modulus: MATERIALS[sheet].e,
    Yield: MATERIALS[sheet].yield,
    Share: clean(100 * share),
    Radius: clean(now.radius),
    Angle: clean(now.angle),
    Back: clean(die - now.angle),
    Die: clean(dieFor(90, kept)),
  };
}

const eachSheet = <T>(value: (sheet: SheetId, quantity: SheetQuantity) => T): Record<string, T> =>
  Object.fromEntries(
    SHEETS.flatMap((sheet) => (Object.keys(SHEET_QUANTITIES) as SheetQuantity[]).map((quantity) => [sheetQuantity(sheet, quantity), value(sheet, quantity)])),
  );

export const springbackSim: SimDefinition = {
  key: 'springback',
  params: [
    { id: 'release', kind: 'number', label: 'Yükün bırakılan payı', symbol: '', unit: '%', digits: 0 },
    {
      id: 'radius',
      kind: 'number',
      label: 'Kalıbın bükme yarıçapı',
      symbol: 'R_k',
      unit: 'mm',
      digits: 0,
      hint: tieUnits(`Sacın orta çizgisinde ölçülür. Sacın kalınlığı t = ${THICKNESS} mm, sabittir.`),
    },
    { id: 'die', kind: 'number', label: 'Kalıbın bükme açısı', symbol: 'θ_k', unit: '°', digits: 0 },
  ],
  quantities: {
    radius: { kind: 'number', label: 'Kalıbın bükme yarıçapı', symbol: 'R_k', unit: 'mm', digits: 0 },
    die: { kind: 'number', label: 'Kalıbın bükme açısı', symbol: 'θ_k', unit: '°', digits: 0 },
    thickness: { kind: 'number', label: 'Sacın kalınlığı', symbol: 't', unit: 'mm', digits: 0 },
    ...eachSheet((sheet, quantity): QuantityMeta => {
      const meta = SHEET_QUANTITIES[quantity];
      return { ...meta, kind: 'number', label: `${SHEET_NAMES[sheet]}: ${meta.label}` };
    }),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'release' || id === 'radius' || id === 'die') return RANGES[id];
    throw new Error(`springback: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof SpringbackParams): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { release: pick('release'), radius: pick('radius'), die: pick('die') };
  },
  solve(params): SimQuantities {
    const p = parseSpringbackParams(params);
    const states = Object.fromEntries(SHEETS.map((sheet) => [sheet, sheetState(sheet, p)])) as Record<SheetId, Record<SheetQuantity, number>>;
    return { radius: p.radius, die: p.die, thickness: THICKNESS, ...eachSheet((sheet, quantity) => states[sheet][quantity]) };
  },
};
