import { tieUnits } from '@/lib/format';
import { FLUIDS } from '@/lib/physics/fluids';
import { pipeFlow, type PipeFlow, type PipeFluid } from '@/lib/physics/moody';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Boru akışı ve Moody diyagramı. Boru sabittir (iç çap 50 mm, boy 10 m); öğrenci akışkanı, hızı ve duvarın pürüzünü
 * seçer. Aralıklar geçiş bölgesine hiç düşmez: yağda Re 250-2000 (laminer), suda 25.000-200.000 (türbülanslı).
 */
export type PipeFluidKey = 'su' | 'yag';
export interface MoodyParams {
  fluid: PipeFluidKey;
  /** Kesitteki ortalama hız [m/s] */
  v: number;
  /** Duvar pürüzünün boyu [mm] */
  eps: number;
}

/** İç çap ve boy [m] */
export const PIPE = { diameter: 0.05, length: 10 } as const;
/** Yağın viskozitesi temsilîdir: yaklaşık oda sıcaklığında bir hidrolik yağ. */
export const PIPE_FLUIDS: Readonly<Record<PipeFluidKey, PipeFluid>> = {
  su: { density: FLUIDS.water.density, viscosity: 1e-6 },
  yag: { density: FLUIDS.oil.density, viscosity: 1e-4 },
};

export const V_RANGE: NumberRange = { min: 0.5, max: 4, step: 0.1 };
export const EPS_RANGE: NumberRange = { min: 0, max: 0.3, step: 0.005 };
const RANGES = { v: V_RANGE, eps: EPS_RANGE } as const;
const DEFAULTS: MoodyParams = { fluid: 'yag', v: 1, eps: 0.045 };

const isFluid = (value: unknown): value is PipeFluidKey => value === 'su' || value === 'yag';
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseMoodyParams(params: SimParams): MoodyParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`moody: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    fluid: isFluid(p.fluid) ? p.fluid : bad('fluid'),
    v: isFiniteNumber(p.v) && p.v > 0 ? p.v : bad('v'),
    eps: isFiniteNumber(p.eps) && p.eps >= 0 && p.eps < PIPE.diameter * 500 ? p.eps : bad('eps'),
  };
}

export const flowOf = ({ fluid, v, eps }: MoodyParams): PipeFlow => pipeFlow(v, PIPE_FLUIDS[fluid], { ...PIPE, roughness: eps / 1000 });

const number = (label: string, symbol: string, unit: string | undefined, digits: number, trimZeros = false) =>
  ({ kind: 'number', label, symbol, ...(unit === undefined ? {} : { unit }), digits, trimZeros }) as const;

export const moodySim: SimDefinition = {
  key: 'moody',
  params: [
    {
      id: 'fluid',
      kind: 'choice',
      label: 'Borudan akan',
      symbol: '',
      options: [
        { value: 'su', label: 'Su' },
        { value: 'yag', label: 'Yağ' },
      ],
      hint: tieUnits('Yağın kinematik viskozitesi (ν) suyunkinin 100 katıdır.'),
    },
    { id: 'v', kind: 'number', label: 'Akış hızı', symbol: 'V', unit: 'm/s', digits: 1 },
    { id: 'eps', kind: 'number', label: 'Duvarın pürüzü', symbol: 'ε', unit: 'mm', digits: 3 },
  ],
  quantities: {
    diameter: number('İç çap', 'D', 'mm', 0),
    length: number('Boru boyu', 'L', 'm', 0),
    v: number('Akış hızı', 'V', 'm/s', 1),
    eps: number('Duvarın pürüzü', 'ε', 'mm', 3, true),
    re: number('Reynolds sayısı', 'Re', undefined, 0),
    relRough: number('Bağıl pürüz', 'ε/D', undefined, 4, true),
    f: number('Sürtünme katsayısı', 'f', undefined, 4, true),
    /** Laminer akışta sonsuz: genel biçimlendirici "—", görünüm "tüm kesit" yazar. */
    sublayer: number('Viskoz alt tabaka', '', 'mm', 3),
    head: number('Yük kaybı', 'hL', 'm', 2),
    dp: number('Basınç farkı', 'Δp', 'kPa', 1),
    turbulent: { kind: 'flag', label: 'Akış türbülanslı', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`moody: "${id}" sayısal bir parametre değil`);
    return RANGES[id as keyof typeof RANGES];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'v' | 'eps'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { fluid: [patch.fluid, previous?.fluid].find(isFluid) ?? DEFAULTS.fluid, v: pick('v'), eps: pick('eps') };
  },
  solve(params): SimQuantities {
    const p = parseMoodyParams(params);
    const { re, turbulent, f, head, drop, sublayer } = flowOf(p);
    return {
      diameter: PIPE.diameter * 1000, length: PIPE.length, v: p.v, eps: p.eps, re, relRough: p.eps / 1000 / PIPE.diameter,
      f, sublayer: sublayer * 1000, head, dp: drop / 1000, turbulent,
    };
  },
};
