import { HAND_PULL, solveWrap, type Wrap } from '@/lib/physics/capstan';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Halat babası: el boştaki ucu 100 N ile çeker, öğrenci tur sayısını, sürtünme katsayısını ve babanın çapını seçer.
 * Büyüklükler kaymanın eşiğini verir; model her durumda geçerlidir, uyarı bölgesi yoktur. 6 × 7 × 3 = 126 durum.
 */
export const RANGES: Readonly<Record<'turns' | 'mu' | 'd', NumberRange>> = {
  turns: { min: 0.5, max: 3, step: 0.5 },
  mu: { min: 0.1, max: 0.4, step: 0.05 },
  d: { min: 20, max: 60, step: 20 },
};
type Id = keyof typeof RANGES;
/** Kontrollerdeki durum; çap burada santimetredir. */
export type CapstanParams = Record<Id, number>;
const DEFAULTS: CapstanParams = { turns: 1, mu: 0.3, d: 40 };
const IDS = Object.keys(RANGES) as Id[];

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Kayan nokta artığı (0,30000000000000004) atılır. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e9) / 1e9;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCapstanParams(params: SimParams): CapstanParams {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value < 0 || (id === 'd' && value === 0)) {
      throw new TypeError(`capstan: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
    }
    return value;
  };
  return { turns: read('turns'), mu: read('mu'), d: read('d') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): CapstanParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? (patch[id] as number) : base[id], RANGES[id]);
  return { turns: next('turns'), mu: next('mu'), d: next('d') };
}

export const wrapOf = ({ turns, mu, d }: CapstanParams): Wrap => ({ turns, mu, diameter: d / 100 });

const force = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'N', digits: 0 }) as const;

export const capstanSim: SimDefinition = {
  key: 'capstan',
  params: [
    { id: 'turns', kind: 'number', label: 'Tur sayısı', symbol: '', unit: 'tur', digits: 1 },
    {
      id: 'mu',
      kind: 'number',
      label: 'Sürtünme katsayısı',
      symbol: 'μ',
      unit: '',
      digits: 2,
      hint: 'Yağlı yüzeyde küçülür.',
    },
    { id: 'd', kind: 'number', label: 'Babanın çapı', symbol: 'D', unit: 'cm', digits: 0 },
  ],
  quantities: {
    turns: { kind: 'number', label: 'Tur sayısı', symbol: '', unit: 'tur', digits: 1, trimZeros: true },
    mu: { kind: 'number', label: 'Sürtünme katsayısı', symbol: 'μ', digits: 2 },
    d: { kind: 'number', label: 'Babanın çapı', symbol: 'D', unit: 'cm', digits: 0 },
    beta: { kind: 'number', label: 'Sarım açısı', symbol: 'β', unit: 'rad', digits: 2 },
    contact: { kind: 'number', label: 'Babaya değen halat', symbol: '', unit: 'm', digits: 2 },
    hand: force('Elin çekmesi', 'T₁'),
    load: force('Kaymadan tutulan en büyük yük', 'T₂'),
    mass: { kind: 'number', label: 'Ağırlığı yük kadar olan kütle', symbol: '', unit: 'kg', digits: 0 },
    friction: force('Babanın en büyük sürtünmesi', 'T₂ − T₁'),
    perTurn: { kind: 'number', label: 'Bir turun çarpanı', symbol: '', digits: 1 },
    ratio: { kind: 'number', label: 'Çekmelerin oranı', symbol: 'T₂/T₁', digits: 1 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (IDS.includes(id as Id)) return RANGES[id as Id];
    throw new Error(`capstan: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const state = parseCapstanParams(params);
    const { angle, ratio, perTurn, load, mass, friction, contact } = solveWrap(wrapOf(state));
    return { ...state, beta: angle, contact, hand: HAND_PULL, load, mass, friction, perTurn, ratio };
  },
};
