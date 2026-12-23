import { balanceOf, classify, inputSweep, outputSweep, worstTransmission, type Linkage } from '@/lib/physics/fourbar';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Dört çubuk mekanizması (`physics/fourbar.ts`). Öğrenci giriş, çıkış ve sabit çubuğun boyunu seçer; biyel
 * "Gelişmiş" altındadır.
 *
 * Aralıklar her durumda kurulabilen bir zincir verir: en uzun çubuk (7,6 cm) öbür üçünün en küçük toplamından
 * (2 + 3 + 3 = 8 cm) kısadır.
 */
const RANGES: Readonly<Record<keyof Linkage, NumberRange>> = {
  a: { min: 2, max: 7.6, step: 0.2 },
  b: { min: 3, max: 7.6, step: 0.2 },
  c: { min: 3, max: 7.6, step: 0.2 },
  d: { min: 3, max: 7.6, step: 0.2 },
};
/** Çizimin sabit ölçekleri en uzun çubuktan gelir. */
export const LONGEST = RANGES.d.max;

const DEFAULTS: Linkage = { a: 3, b: 6, c: 5, d: 7 };
const IDS = ['a', 'b', 'c', 'd'] as const;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, kurulamayan zincir hata verir. */
export function parseLinkage(params: SimParams): Linkage {
  const length = (id: keyof Linkage): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value <= 0) throw new TypeError(`fourbar: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
    return value;
  };
  const link: Linkage = { a: length('a'), b: length('b'), c: length('c'), d: length('d') };
  const { longest, extremes, middles } = balanceOf(link);
  if (extremes + middles <= 2 * longest) throw new TypeError('fourbar: en uzun çubuk öbür üçünün toplamından kısa olmalı');
  return link;
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): Linkage {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof Linkage): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { a: next('a'), b: next('b'), c: next('c'), d: next('d') };
}

const DEGREE = 180 / Math.PI;

export const fourbarSim: SimDefinition = {
  key: 'fourbar',
  params: [
    { id: 'a', kind: 'number', label: 'Giriş çubuğu', symbol: 'a', unit: 'cm', digits: 1 },
    { id: 'c', kind: 'number', label: 'Çıkış çubuğu', symbol: 'c', unit: 'cm', digits: 1 },
    { id: 'd', kind: 'number', label: 'Sabit çubuk', symbol: 'd', unit: 'cm', digits: 1 },
    { id: 'b', kind: 'number', label: 'Biyel', symbol: 'b', unit: 'cm', digits: 1, hint: 'Giriş ile çıkışı birbirine bağlayan çubuk.' },
  ],
  quantities: {
    a: { kind: 'number', label: 'Giriş çubuğu', symbol: 'a', unit: 'cm', digits: 1 },
    b: { kind: 'number', label: 'Biyel', symbol: 'b', unit: 'cm', digits: 1 },
    c: { kind: 'number', label: 'Çıkış çubuğu', symbol: 'c', unit: 'cm', digits: 1 },
    d: { kind: 'number', label: 'Sabit çubuk', symbol: 'd', unit: 'cm', digits: 1 },
    extremes: { kind: 'number', label: 'En kısa + en uzun', symbol: 's + l', unit: 'cm', digits: 1 },
    middles: { kind: 'number', label: 'Öbür ikisinin toplamı', symbol: 'p + q', unit: 'cm', digits: 1 },
    /** Tam tur 360°'dir. */
    inputSweep: { kind: 'number', label: 'Girişin dönebildiği açı', symbol: '', unit: '°', digits: 0 },
    outputSweep: { kind: 'number', label: 'Çıkışın dönebildiği açı', symbol: '', unit: '°', digits: 0 },
    transmission: { kind: 'number', label: 'En küçük aktarma açısı', symbol: 'μ', unit: '°', digits: 1 },
    outputCrank: { kind: 'flag', label: 'Giriş salınırken çıkış tam dönüyor', symbol: '' },
    changePoint: { kind: 'flag', label: 'Toplamlar eşit: değişim noktası var', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: [],
    doubtfulWhen: ['changePoint'],
    affected: [],
    note: 'Simülasyondaki zincirde iki toplam eşit: çubuklar düz dizildiği anda hareketin hangi yola sapacağını uzunluklar söylemez.',
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const known = IDS.find((entry) => entry === id);
    if (known) return RANGES[known];
    throw new Error(`fourbar: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const link = parseLinkage(params);
    const { extremes, middles } = balanceOf(link);
    const kind = classify(link);
    return {
      ...link,
      extremes,
      middles,
      inputSweep: inputSweep(link) * DEGREE,
      outputSweep: outputSweep(link) * DEGREE,
      transmission: worstTransmission(link) * DEGREE,
      outputCrank: kind === 'rocker-crank',
      changePoint: kind === 'change-point',
    };
  },
};
