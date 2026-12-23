import { MARGIN, SHRINKAGE, cavityPlace, cylinder, modulus, plate, solidFraction, solidificationTime, type Shape } from '@/lib/physics/casting';
import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Kum kalıpta levha ve besleyici (`physics/casting.ts`). Öğrenci geçen süreyi ilerletir (`time`), besleyicinin çapını (`d`)
 * ve levhanın kalınlığını (`t`) seçer; çekme boşluğunun levhada mı besleyicide mi açılacağını iki katılaşma modülünün
 * oranı belirler.
 */
const RANGES: Readonly<Record<'time' | 'd' | 't', NumberRange>> = {
  time: { min: 0, max: 12, step: 0.1 },
  /** 0: besleyici yok */
  d: { min: 0, max: 12, step: 0.5 },
  t: { min: 2, max: 5, step: 0.5 },
};

export interface CastingParams {
  /** Döküldükten sonra geçen süre [dk] */
  time: number;
  /** Besleyicinin çapı ve boyu [cm] */
  d: number;
  /** Levhanın kalınlığı [cm] */
  t: number;
}
const DEFAULTS: CastingParams = { time: 0, d: 8, t: 2 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; kayan nokta artığı temizlenir. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCastingParams(params: SimParams): CastingParams {
  const read = (id: keyof CastingParams, fits: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || !fits(value)) throw new TypeError(`casting: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { time: read('time', (v) => v >= 0), d: read('d', (v) => v >= 0), t: read('t', (v) => v > 0) };
}

const number = (label: string, symbol: string, unit: string | undefined, digits: number) =>
  ({ kind: 'number', label, symbol, digits, ...(unit === undefined ? {} : { unit }) }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

/** Kayan nokta artığı eşikleri ve tabloyu ayırmasın: 1e-9'a yuvarlanır. */
const clean = (value: number): number => Math.round(value * 1e9) / 1e9;
/** Tablonun yazdığı süre: 0,1 dk'ya yuvarlanmış. Kaydırıcı da bu adımdadır; parça, yazılan süreye gelince katıdır. */
const printed = (minutes: number): number => Math.round(clean(minutes * 10)) / 10;

function part(shape: Shape, elapsed: number) {
  const m = modulus(shape);
  const minutes = solidificationTime(m);
  const fraction = elapsed >= printed(minutes) - 1e-9 ? 1 : solidFraction(elapsed, minutes);
  return { ...shape, modulus: m, minutes, solid: 100 * fraction };
}

export const castingSim: SimDefinition = {
  key: 'casting',
  params: [
    { id: 'time', kind: 'number', label: 'Geçen süre', symbol: '', unit: 'dk', digits: 1 },
    {
      id: 'd',
      kind: 'number',
      label: 'Besleyicinin çapı',
      symbol: 'D',
      unit: 'cm',
      digits: 1,
      hint: tieUnits('Boyu çapına eşittir; 0 cm iken besleyici yoktur.'),
      valueText: (value) => (value === 0 ? 'besleyici yok' : joinValue({ value: formatNumber(value, 1), unit: 'cm' })),
    },
    { id: 't', kind: 'number', label: 'Levhanın kalınlığı', symbol: 't', unit: 'cm', digits: 1, hint: tieUnits('Eni ve boyu 20 cm, sabittir.') },
  ],
  quantities: {
    time: number('Geçen süre', '', 'dk', 1),
    d: number('Besleyicinin çapı', 'D', 'cm', 1),
    t: number('Levhanın kalınlığı', 't', 'cm', 1),
    plateVolume: number('Levhanın hacmi', 'V', 'cm³', 0),
    plateSurface: number('Levhanın soğuyan yüzeyi', 'A', 'cm²', 0),
    plateModulus: number('Levhanın katılaşma modülü', 'M', 'cm', 2),
    plateTime: number('Levhanın katılaşma süresi', 't_s', 'dk', 1),
    plateSolid: number('Levhanın katı payı', '', '%', 0),
    riserVolume: number('Besleyicinin hacmi', 'V', 'cm³', 0),
    riserSurface: number('Besleyicinin soğuyan yüzeyi', 'A', 'cm²', 0),
    riserModulus: number('Besleyicinin katılaşma modülü', 'M', 'cm', 2),
    riserTime: number('Besleyicinin katılaşma süresi', 't_s', 'dk', 1),
    riserSolid: number('Besleyicinin katı payı', '', '%', 0),
    ratio: number('Modül oranı, besleyici / levha', '', undefined, 2),
    timeRatio: number('Süre oranı, besleyici / levha', '', undefined, 2),
    gap: number('İki katılaşma süresinin farkı', '', 'dk', 1),
    shrink: number('Levhada eksilen hacim', '', 'cm³', 0),
    needed: number('Yeterli besleyicinin en küçük çapı', 'D', 'cm', 1),
    done: flag('Bütün metal katı'),
    sound: flag('Besleyicinin payı yeterli'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'time' || id === 'd' || id === 't') return RANGES[id];
    throw new Error(`casting: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof CastingParams): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { time: pick('time'), d: pick('d'), t: pick('t') };
  },
  solve(params): SimQuantities {
    const p = parseCastingParams(params);
    const slab = part(plate(p.t), p.time);
    // Besleyici yoksa bütün büyüklükleri sıfırdır; görünüm onları yazmaz.
    const riser = part(cylinder(p.d), p.time);
    const ratio = clean(riser.modulus / slab.modulus);
    return {
      ...p,
      plateVolume: slab.volume,
      plateSurface: slab.surface,
      plateModulus: clean(slab.modulus),
      plateTime: clean(slab.minutes),
      plateSolid: slab.solid,
      riserVolume: riser.volume,
      riserSurface: riser.surface,
      riserModulus: clean(riser.modulus),
      riserTime: clean(riser.minutes),
      riserSolid: riser.solid,
      ratio,
      timeRatio: clean(riser.minutes / slab.minutes),
      gap: clean(Math.abs(riser.minutes - slab.minutes)),
      shrink: clean(SHRINKAGE * slab.volume),
      // Boyu çapına eşit silindirin modülü D/6'dır.
      needed: clean(6 * MARGIN * slab.modulus),
      done: slab.solid === 100 && riser.solid === 100,
      sound: cavityPlace(ratio) === 'riser',
    };
  },
};
