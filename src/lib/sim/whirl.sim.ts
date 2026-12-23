import { tieUnits } from '@/lib/format';
import { criticalOmega, midStiffness, staticSag, toRpm, whirl } from '@/lib/physics/whirl';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Mil kritik hızı (`physics/whirl.ts`): iki yatak arasında çelik mil, tam ortasında bir yanı biraz ağır 30 kg'lık disk.
 * Öğrenci devir sayısını, mil çapını ve yatak aralığını seçer; diskin kütlesi, malzeme ve sönüm oranı sabittir.
 *
 * Kaçıklığın kendisi verilmez: eğilme ve uzaklıklar onun katı olarak okunur, çünkü hepsi onunla doğru orantılıdır.
 * 121 × 21 × 11 = 27951 durumun hepsinde model geçerlidir: ikinci kritik hız en yumuşak milde de 6000 d/dk'nın üstündedir
 * (iki yarım dalgalı biçimde disk yalnızca yatar, ince diskin jiroskop etkisi de bu yatmayı sertleştirir).
 */
const RANGES = {
  speed: { min: 0, max: 6000, step: 50 },
  diameter: { min: 20, max: 40, step: 1 },
  span: { min: 0.5, max: 1, step: 0.05 },
} as const satisfies Record<string, NumberRange>;
type Id = keyof typeof RANGES;
export type WhirlParams = Record<Id, number>;
export const WHIRL_RANGES: Readonly<Record<Id, Readonly<NumberRange>>> = RANGES;

/** Diskin kütlesi [kg], çeliğin elastisite modülü [Pa] ve sönüm oranı */
export const DISC_MASS = 30;
export const STEEL_MODULUS = 200e9;
export const DAMPING = 0.1;
/** Kritik hıza çok yakın sayılan hız oranları */
// HAKEM: %20'lik pay ders kitaplarında sık geçer; bir makine elemanları kaynağıyla doğrulanmalı.
export const NEAR = { from: 0.8, to: 1.2 } as const;

const DEFAULTS: WhirlParams = { speed: 750, diameter: 30, span: 0.8 };
const IDS = Object.keys(RANGES) as Id[];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa sıkıştırır, adıma oturtur ve kayan nokta artığını temizler. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseWhirlParams(params: SimParams): WhirlParams {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value < 0 || (value === 0 && id !== 'speed')) {
      throw new TypeError(`whirl: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
    }
    return value;
  };
  return { speed: read('speed'), diameter: read('diameter'), span: read('span') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): WhirlParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { speed: next('speed'), diameter: next('diameter'), span: next('span') };
}

const DEGREE = 180 / Math.PI;

export const whirlSim: SimDefinition = {
  key: 'whirl',
  params: [
    {
      id: 'speed',
      kind: 'number',
      label: 'Devir sayısı',
      symbol: 'n',
      unit: 'd/dk',
      digits: 0,
      hint: 'Dönüş 100 kat yavaş; eğilme ve kaçıklık çok büyütülmüş çizilir. Sönüm oranı 0,10.',
    },
    { id: 'diameter', kind: 'number', label: 'Mil çapı', symbol: 'd', unit: 'mm', digits: 0, hint: tieUnits('Mil çelik, E = 200 GPa. Ortasındaki disk 30 kg.') },
    { id: 'span', kind: 'number', label: 'Yatak aralığı', symbol: 'L', unit: 'm', digits: 2 },
  ],
  quantities: {
    speed: { kind: 'number', label: 'Devir sayısı', symbol: 'n', unit: 'd/dk', digits: 0 },
    diameter: { kind: 'number', label: 'Mil çapı', symbol: 'd', unit: 'mm', digits: 0 },
    span: { kind: 'number', label: 'Yatak aralığı', symbol: 'L', unit: 'm', digits: 2 },
    /** Milin ortasını 1 mm eğen kuvvet */
    stiffness: { kind: 'number', label: 'Milin rijitliği', symbol: 'k', unit: 'N/mm', digits: 0 },
    sag: { kind: 'number', label: 'Durgun sehim', symbol: 'δ', unit: 'mm', digits: 3 },
    criticalSpeed: { kind: 'number', label: 'Kritik hız', symbol: 'n_kr', unit: 'd/dk', digits: 0 },
    ratio: { kind: 'number', label: 'Hız oranı', symbol: 'q', digits: 2 },
    bend: { kind: 'number', label: 'Eğilme bölü kaçıklık', symbol: 'y/e', digits: 2 },
    offset: { kind: 'number', label: 'Kütle merkezinin eksene uzaklığı bölü kaçıklık', symbol: 'OG/e', digits: 2 },
    /** Duran milde kavis yoktur (NaN, "—" yazılır) */
    lead: { kind: 'number', label: 'Ağır yanın kavisle açısı', symbol: 'φ', unit: '°', digits: 0 },
    near: { kind: 'flag', label: 'Kritik hıza çok yakın', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const known = IDS.find((name) => name === id);
    if (!known) throw new Error(`whirl: "${id}" sayısal bir parametre değil`);
    return RANGES[known];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseWhirlParams(params);
    const stiffness = midStiffness({ diameter: known.diameter / 1000, span: known.span, modulus: STEEL_MODULUS });
    const criticalSpeed = toRpm(criticalOmega(stiffness, DISC_MASS));
    const ratio = known.speed / criticalSpeed;
    const { bend, lead, offset } = whirl(ratio, DAMPING);
    // Tablonun yazdığı orana bakar: "0,80" yazarken uyarısız kalmasın.
    const shown = Math.round(ratio * 100) / 100;
    return {
      ...known,
      stiffness: stiffness / 1000,
      sag: staticSag(stiffness, DISC_MASS) * 1000,
      criticalSpeed,
      ratio,
      bend,
      offset,
      lead: lead * DEGREE,
      near: shown >= NEAR.from && shown <= NEAR.to,
    };
  },
};
