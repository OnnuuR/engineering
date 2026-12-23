import { naturalAngular, naturalFrequency, peakSpeed, period, staticDeflection, type MassSpring } from '@/lib/physics/freevib';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Serbest titreşim: aynı tavana asılı iki özdeş kütle-yay (`physics/freevib.ts`). Kütle ile yay ikisinde ortaktır;
 * birincisi hep 20 mm, ikincisi öğrencinin seçtiği kadar çekilir ve ikisi birlikte bırakılır.
 *
 * Aralıklar: en hızlı salınım saniyede 3,18 turdur (1 kg, 400 N/m) ve en büyük statik çökme 196 mm'dir (4 kg,
 * 200 N/m); ikisi de sabit çizim ölçeğine sığar. 51 × 31 × 21 = 33 201 durum, hepsinde model geçerlidir.
 */
const RANGES = {
  a: { min: 10, max: 60, step: 1 },
  m: { min: 1, max: 4, step: 0.1 },
  k: { min: 200, max: 400, step: 10 },
} as const satisfies Record<string, NumberRange>;
type Id = keyof typeof RANGES;
export type FreevibParams = Record<Id, number>;
export const FREEVIB_RANGES: Readonly<Record<Id, Readonly<NumberRange>>> = RANGES;

/** Birinci kütlenin genliği [mm]: karşılaştırmanın sabit yanı */
export const FIRST_AMPLITUDE = 20;

const DEFAULTS: FreevibParams = { a: 20, m: 2, k: 200 };
const IDS = Object.keys(RANGES) as Id[];

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler. */
const settle = (value: number, { min, max, step }: NumberRange): number => {
  const n = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Math.round((min + n * step) * 1e6) / 1e6;
};

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseFreevibParams(params: SimParams): FreevibParams {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value)) throw new TypeError(`freevib: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { a: read('a'), m: read('m'), k: read('k') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): FreevibParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { a: next('a'), m: next('m'), k: next('k') };
}

export const freevibSim: SimDefinition = {
  key: 'freevib',
  params: [
    { id: 'a', kind: 'number', label: 'İkinci kütlenin genliği', symbol: 'A₂', unit: 'mm', digits: 0 },
    { id: 'm', kind: 'number', label: 'Kütle', symbol: 'm', unit: 'kg', digits: 1 },
    { id: 'k', kind: 'number', label: 'Yay katsayısı', symbol: 'k', unit: 'N/m', digits: 0 },
  ],
  quantities: {
    a: { kind: 'number', label: 'İkinci kütlenin genliği', symbol: 'A₂', unit: 'mm', digits: 0 },
    m: { kind: 'number', label: 'Kütle', symbol: 'm', unit: 'kg', digits: 1 },
    k: { kind: 'number', label: 'Yay katsayısı', symbol: 'k', unit: 'N/m', digits: 0 },
    omega: { kind: 'number', label: 'Doğal açısal frekans', symbol: 'ωₙ', unit: 'rad/s', digits: 2 },
    freq: { kind: 'number', label: 'Doğal frekans', symbol: 'fₙ', unit: 'Hz', digits: 2 },
    period: { kind: 'number', label: 'Periyot', symbol: 'T', unit: 's', digits: 3 },
    /** Kütle asılı ve durgunken yayın uzaması */
    sag: { kind: 'number', label: 'Statik çökme', symbol: 'δ', unit: 'mm', digits: 1 },
    /** Bırakıldıktan sonra denge konumundan ilk geçiş; iki kütlede de aynı an */
    arrival: { kind: 'number', label: 'Dengeden ilk geçiş', symbol: 'T/4', unit: 's', digits: 3 },
    speed1: { kind: 'number', label: 'Birinci kütlenin en büyük hızı', symbol: 'v₁', unit: 'm/s', digits: 2 },
    speed2: { kind: 'number', label: 'İkinci kütlenin en büyük hızı', symbol: 'v₂', unit: 'm/s', digits: 2 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const known = IDS.find((candidate) => candidate === id);
    if (!known) throw new Error(`freevib: "${id}" sayısal bir parametre değil`);
    return RANGES[known];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { a, m, k } = parseFreevibParams(params);
    const system: MassSpring = { m, k };
    const T = period(system);
    return {
      a,
      m,
      k,
      omega: naturalAngular(system),
      freq: naturalFrequency(system),
      period: T,
      sag: staticDeflection(system) * 1000,
      arrival: T / 4,
      speed1: peakSpeed(system, FIRST_AMPLITUDE / 1000),
      speed2: peakSpeed(system, a / 1000),
    };
  },
};
