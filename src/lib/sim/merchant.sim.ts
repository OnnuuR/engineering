import { solveCut, type Cut } from '@/lib/physics/merchant';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Dik kesme ve Merchant dairesi (`physics/merchant.ts`), kesme genişliği 3 mm. Öğrenci talaş açısını, takım
 * yüzündeki sürtünme katsayısını ve kesilmemiş talaş kalınlığını seçer; "Gelişmiş" altında malzemenin kayma
 * dayanımı durur.
 *
 * Aralıklar modelin geçerli kaldığı yerde biter: kayma açısı her durumda 21° ile 45° arasındadır (φ + β − α =
 * 90° − φ, 90°'ye yaklaşmaz) ve β > α olduğundan itme kuvveti hiç yön değiştirmez.
 */
export const WIDTH = 3;
const RANGES: Readonly<Record<'rake' | 'mu' | 'depth', NumberRange>> = {
  rake: { min: -5, max: 20, step: 1 },
  mu: { min: 0.4, max: 0.9, step: 0.05 },
  depth: { min: 0.2, max: 0.5, step: 0.05 },
};
const STRENGTHS = ['200', '300', '400'] as const;

export interface MerchantParams {
  /** Talaş açısı α [°] */
  rake: number;
  mu: number;
  /** Kesilmemiş talaş kalınlığı t₀ [mm] */
  depth: number;
  /** Malzemenin kayma dayanımı τ [MPa] */
  tau: (typeof STRENGTHS)[number];
}
const DEFAULTS: MerchantParams = { rake: 0, mu: 0.8, depth: 0.5, tau: '400' };
/** En büyük kuvvetlerin durumu: çizimin sabit ölçeği buradan gelir. */
export const LARGEST: MerchantParams = { rake: RANGES.rake.min, mu: RANGES.mu.max, depth: RANGES.depth.max, tau: '400' };

const RADIAN = Math.PI / 180;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isStrength = (value: unknown): value is MerchantParams['tau'] => STRENGTHS.some((known) => known === value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseMerchantParams(params: SimParams): MerchantParams {
  const bad = (id: string): never => {
    throw new TypeError(`merchant: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { rake = DEFAULTS.rake, mu = DEFAULTS.mu, depth = DEFAULTS.depth, tau = DEFAULTS.tau } = params;
  return {
    rake: isFiniteNumber(rake) && Math.abs(rake) < 45 ? rake : bad('rake'),
    mu: isFiniteNumber(mu) && mu > 0 ? mu : bad('mu'),
    depth: isFiniteNumber(depth) && depth > 0 ? depth : bad('depth'),
    tau: isStrength(tau) ? tau : bad('tau'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): MerchantParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof typeof RANGES): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { rake: next('rake'), mu: next('mu'), depth: next('depth'), tau: isStrength(patch.tau) ? patch.tau : base.tau };
}

export const cutOf = ({ rake, mu, depth, tau }: MerchantParams): Cut => solveCut({ rake: rake * RADIAN, mu, depth, width: WIDTH, tau: Number(tau) });

const force = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'N', digits: 0 }) as const;
const angle = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: '°', digits: 1 }) as const;

export const merchantSim: SimDefinition = {
  key: 'merchant',
  params: [
    {
      id: 'rake',
      kind: 'number',
      label: 'Talaş açısı',
      symbol: 'α',
      unit: '°',
      digits: 0,
      valueText: (value) => (value < 0 ? `eksi ${Math.abs(value)}°` : `${value}°`),
    },
    { id: 'mu', kind: 'number', label: 'Takım yüzünde sürtünme katsayısı', symbol: 'μ', unit: '', digits: 2 },
    { id: 'depth', kind: 'number', label: 'Kesilmemiş talaş kalınlığı', symbol: 't₀', unit: 'mm', digits: 2 },
    {
      id: 'tau',
      kind: 'choice',
      label: 'Malzemenin kayma dayanımı',
      symbol: 'τ',
      options: STRENGTHS.map((value) => ({ value, label: `${value}\u202fMPa` })),
      hint: 'Kaymayı başlatan gerilme. Bütün kuvvetleri aynı oranda değiştirir, açılara dokunmaz.',
    },
  ],
  quantities: {
    rake: { kind: 'number', label: 'Talaş açısı', symbol: 'α', unit: '°', digits: 0 },
    mu: { kind: 'number', label: 'Takım yüzünde sürtünme katsayısı', symbol: 'μ', digits: 2 },
    depth: { kind: 'number', label: 'Kesilmemiş talaş kalınlığı', symbol: 't₀', unit: 'mm', digits: 2 },
    cutting: force('Kesme kuvveti', 'F_c'),
    thrust: force('İtme kuvveti', 'F_t'),
    shear: force('Kayma kuvveti', 'F_s'),
    planeNormal: force('Kayma düzlemine dik kuvvet', 'F_n'),
    friction: force('Sürtünme kuvveti', 'F'),
    normal: force('Takım yüzüne dik kuvvet', 'N'),
    resultant: force('Bileşke (dairenin çapı)', 'R'),
    beta: angle('Sürtünme açısı', 'β'),
    phi: angle('Kayma açısı', 'φ'),
    chip: { kind: 'number', label: 'Talaş kalınlığı', symbol: 't_c', unit: 'mm', digits: 2 },
    ratio: { kind: 'number', label: 'Talaş oranı', symbol: 'r', digits: 2 },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'rake' || id === 'mu' || id === 'depth') return RANGES[id];
    throw new Error(`merchant: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseMerchantParams(params);
    const { beta, phi, plane: _plane, ...rest } = cutOf(known);
    return { rake: known.rake, mu: known.mu, depth: known.depth, ...rest, beta: beta / RADIAN, phi: phi / RADIAN };
  },
};
