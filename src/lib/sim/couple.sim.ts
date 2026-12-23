import { formatNumber, joinValue } from '@/lib/format';
import { FORCE, solvePlate, type Plate } from '@/lib/physics/couple';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Moment ve kuvvet çifti: duvara tek cıvatayla tutturulmuş levha. Öğrenci cıvatanın yerini, çiftin kolunu ve
 * soldaki kuvvetin olup olmadığını seçer. Model her durumda geçerlidir (denge bağıntısı): uyarı bölgesi yoktur.
 * Kolun adımı cıvatanınkinin iki katıdır; böylece cıvata her kolda etki çizgisinin tam üstüne gelebilir.
 * 25 cıvata yeri × 5 kol × 2.
 */
export const RANGES: Readonly<Record<'x' | 'd', NumberRange>> = {
  x: { min: -0.6, max: 0.6, step: 0.05 },
  d: { min: 0.2, max: 0.6, step: 0.1 },
};
const DEFAULTS: Plate = { x: 0, d: 0.4, pair: true };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Kayan nokta artığı (0,30000000000000004) atılır; −0 yazılmaz. */
const clean = (value: number): number => Math.round(value * 1e9) / 1e9 + 0;
const settle = (value: number, { min, max, step }: NumberRange): number =>
  clean(min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step);

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCoupleParams(params: SimParams): Plate {
  const bad = (id: string): never => {
    throw new TypeError(`couple: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { x = DEFAULTS.x, d = DEFAULTS.d, pair = DEFAULTS.pair } = params;
  return {
    x: isFiniteNumber(x) ? x : bad('x'),
    d: isFiniteNumber(d) && d > 0 ? d : bad('d'),
    pair: typeof pair === 'boolean' ? pair : bad('pair'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): Plate {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof typeof RANGES): number => {
    const value = patch[id];
    return settle(isFiniteNumber(value) ? value : base[id], RANGES[id]);
  };
  return { x: next('x'), d: next('d'), pair: typeof patch.pair === 'boolean' ? patch.pair : base.pair };
}

/** Cıvatanın yeri sözle: eksi işaret yerine yanı söylenir. */
export function placeText(x: number): string {
  if (x === 0) return 'tam ortada';
  return `ortanın ${joinValue({ value: formatNumber(Math.abs(x), 2), unit: 'm' })} ${x > 0 ? 'sağında' : 'solunda'}`;
}

const metres = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'm', digits: 2 }) as const;
const moment = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'N·m', digits: 1, trimZeros: true }) as const;

export const coupleSim: SimDefinition = {
  key: 'couple',
  params: [
    { id: 'x', kind: 'number', label: 'Cıvatanın yeri', symbol: 'x', unit: 'm', digits: 2, valueText: placeText },
    { id: 'd', kind: 'number', label: 'Çiftin kolu', symbol: 'd', unit: 'm', digits: 2 },
    {
      id: 'pair',
      kind: 'toggle',
      label: 'Soldaki kuvvet de etkiyor',
      symbol: '',
      hint: 'Kapalıyken yalnızca sağdaki kuvvet kalır, ortadan d/2 uzakta.',
    },
  ],
  quantities: {
    x: metres('Cıvatanın yeri', 'x'),
    d: metres('Çiftin kolu', 'd'),
    force: { kind: 'number', label: 'Her kuvvetin büyüklüğü', symbol: 'F', unit: 'N', digits: 0 },
    resultant: { kind: 'number', label: 'Kuvvetlerin bileşkesi', symbol: 'R', unit: 'N', digits: 0 },
    armRight: metres('Sağdaki kuvvetin moment kolu', ''),
    /** Soldaki kuvvet yokken kolu ve momenti de yoktur (`NaN`) */
    armLeft: metres('Soldaki kuvvetin moment kolu', ''),
    mRight: moment('Sağdaki kuvvetin cıvataya göre momenti', ''),
    mLeft: moment('Soldaki kuvvetin cıvataya göre momenti', ''),
    m: moment('Kuvvetlerin cıvataya göre toplam momenti', 'M'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'x' || id === 'd') return RANGES[id];
    throw new Error(`couple: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const plate = parseCoupleParams(params);
    const { right, left, resultant, moment: total } = solvePlate(plate);
    return {
      x: plate.x,
      d: plate.d,
      force: FORCE,
      resultant,
      armRight: clean(right.arm),
      armLeft: left ? clean(left.arm) : Number.NaN,
      mRight: clean(right.moment),
      mLeft: left ? clean(left.moment) : Number.NaN,
      m: clean(total),
    };
  },
};
