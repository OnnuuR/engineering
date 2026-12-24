import { heated, saturation, type Phase } from '@/lib/physics/phasechange';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Sabit basınçta ısıtılan 1 kg su. Öğrenci verilen ısıyı (`q`, 20 °C'den başlayarak) ve basıncı ayarlar; `diagram`
 * yalnızca çizimi değiştirir. Kuruluk derecesi `x` kubbenin dışında tanımsızdır (NaN, "—" yazılır); kütle ve hacim
 * payları her durumda vardır.
 */
export type Diagram = 'tv' | 'pv';
export interface PhasechangeParams {
  q: number;
  p: number;
  diagram: Diagram;
}

export const Q_RANGE: NumberRange = { min: 0, max: 2800, step: 20 };
export const P_RANGE: NumberRange = { min: 100, max: 1000, step: 100 };
const RANGES = { q: Q_RANGE, p: P_RANGE } as const;
const DEFAULTS: PhasechangeParams = { q: 0, p: 100, diagram: 'tv' };

const isDiagram = (value: unknown): value is Diagram => value === 'tv' || value === 'pv';
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz; tablonun dışını fizik modeli reddeder. */
export function parsePhasechangeParams(params: SimParams): PhasechangeParams {
  const p = { ...DEFAULTS, ...params };
  const bad = (id: string): never => {
    throw new TypeError(`phasechange: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  return {
    q: isFiniteNumber(p.q) && p.q >= 0 ? p.q : bad('q'),
    p: isFiniteNumber(p.p) && p.p > 0 ? p.p : bad('p'),
    diagram: isDiagram(p.diagram) ? p.diagram : bad('diagram'),
  };
}

export const PHASE_NAMES: Readonly<Record<Phase, string>> = {
  liquid: 'sıkıştırılmış sıvı',
  mixture: 'su-buhar karışımı',
  steam: 'kızgın buhar',
};

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
/** Birimsiz büyüklük: `unit` alanı yazılmaz. */
const plain = (label: string, symbol: string, digits: number) => ({ kind: 'number', label, symbol, digits }) as const;

export const phasechangeSim: SimDefinition = {
  key: 'phasechange',
  params: [
    { id: 'q', kind: 'number', label: 'Verilen ısı', symbol: 'q', unit: 'kJ/kg', digits: 0 },
    { id: 'p', kind: 'number', label: 'Basınç', symbol: 'P', unit: 'kPa', digits: 0 },
    {
      id: 'diagram',
      kind: 'choice',
      label: 'Diyagram',
      symbol: '',
      options: [
        { value: 'tv', label: 'T-v' },
        { value: 'pv', label: 'P-v' },
      ],
    },
  ],
  quantities: {
    q: number('Verilen ısı', 'q', 'kJ/kg', 0),
    p: number('Basınç', 'P', 'kPa', 0),
    t: number('Sıcaklık', 'T', '°C', 1),
    v: number('Özgül hacim', 'v', 'm³/kg', 3),
    x: plain('Kuruluk derecesi', 'x', 2),
    steamMass: number('Buharın kütle payı', '', '%', 1),
    steamVolume: number('Buharın hacim payı', '', '%', 1),
    tsat: number('Doyma sıcaklığı', 'T_d', '°C', 1),
    vf: number('Doymuş sıvının özgül hacmi', 'v_f', 'm³/kg', 6),
    vg: number('Doymuş buharın özgül hacmi', 'v_g', 'm³/kg', 3),
    ratio: plain('Doymuş buharın hacmi, doymuş sıvınınkinin kaç katı', 'v_g/v_f', 0),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`phasechange: "${id}" sayısal bir parametre değil`);
    return RANGES[id as keyof typeof RANGES];
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'q' | 'p'): number => toRange([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { q: pick('q'), p: pick('p'), diagram: [patch.diagram, previous?.diagram].find(isDiagram) ?? DEFAULTS.diagram };
  },
  solve(params): SimQuantities {
    const { q, p } = parsePhasechangeParams(params);
    const { phase, t, v, steamMass, steamVolume } = heated(p, q);
    const { t: tsat, vf, vg } = saturation(p);
    return {
      q, p, t, v,
      x: phase === 'mixture' ? steamMass : Number.NaN,
      steamMass: 100 * steamMass,
      steamVolume: 100 * steamVolume,
      tsat, vf, vg,
      ratio: vg / vf,
    };
  },
};
