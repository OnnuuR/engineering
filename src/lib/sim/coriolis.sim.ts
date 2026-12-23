import {
  centripetalAcceleration,
  coriolisAcceleration,
  coriolisHalves,
  freeRelativeSpeed,
  wallForce,
} from '@/lib/physics/coriolis';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Coriolis ivmesi: sabit açısal hızla dönen tabla ve merkez doğrusunda sabit hızla giden cisim. Zaman
 * kontrol değildir: merkezden uzaklık (r) kaydırıcısı hareketin kendisidir, çizim o ana kadar geçen süreyi
 * ve dönmeyi r ile v'den bulur (`sims/coriolis/geometry.ts`).
 *
 * İvmeler cismin sabit eksenlerdeki ivmesinin parçalarıdır. Oluk kaldırılınca (`guide: free`) diske yatay
 * kuvvet etkimez ve bu parçaların hepsi sıfırdır.
 */
const R_RANGE: NumberRange = { min: 0.1, max: 0.9, step: 0.01 };
const V_RANGE: NumberRange = { min: -0.8, max: 0.8, step: 0.1 };
const OMEGA_RANGE: NumberRange = { min: 0.5, max: 2.25, step: 0.25 };
const MASS_RANGE: NumberRange = { min: 0.1, max: 0.5, step: 0.1 };
export const CORIOLIS_R_RANGE: Readonly<NumberRange> = R_RANGE;
export const CORIOLIS_V_RANGE: Readonly<NumberRange> = V_RANGE;
export const CORIOLIS_OMEGA_RANGE: Readonly<NumberRange> = OMEGA_RANGE;

export type Guide = 'groove' | 'free';
export interface CoriolisParams {
  r: number;
  v: number;
  omega: number;
  guide: Guide;
  mass: number;
}

const DEFAULTS: CoriolisParams = { r: 0.2, v: 0.5, omega: 2, guide: 'groove', mass: 0.2 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isGuide = (value: unknown): value is Guide => value === 'groove' || value === 'free';
const settle = (value: number, { min, max, step }: NumberRange): number =>
  // `+ 0`: eksi sıfır "−0,0" yazılmasın.
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6 + 0;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCoriolisParams(params: SimParams): CoriolisParams {
  const bad = (id: string): never => {
    throw new TypeError(`coriolis: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { r = DEFAULTS.r, v = DEFAULTS.v, omega = DEFAULTS.omega, guide = DEFAULTS.guide, mass = DEFAULTS.mass } = params;
  return {
    r: isFiniteNumber(r) && r >= 0 ? r : bad('r'),
    v: isFiniteNumber(v) ? v : bad('v'),
    omega: isFiniteNumber(omega) && omega > 0 ? omega : bad('omega'),
    guide: isGuide(guide) ? guide : bad('guide'),
    mass: isFiniteNumber(mass) && mass > 0 ? mass : bad('mass'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): CoriolisParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    r: settle(isFiniteNumber(patch.r) ? patch.r : base.r, R_RANGE),
    v: settle(isFiniteNumber(patch.v) ? patch.v : base.v, V_RANGE),
    omega: settle(isFiniteNumber(patch.omega) ? patch.omega : base.omega, OMEGA_RANGE),
    guide: isGuide(patch.guide) ? patch.guide : base.guide,
    mass: settle(isFiniteNumber(patch.mass) ? patch.mass : base.mass, MASS_RANGE),
  };
}

const speedText = (value: number): string => `${Math.abs(value).toFixed(1).replace('.', ',')}\u202fm/s`;

export const coriolisSim: SimDefinition = {
  key: 'coriolis',
  params: [
    { id: 'r', kind: 'number', label: 'Merkezden uzaklık', symbol: 'r', unit: 'm', digits: 2 },
    {
      id: 'v',
      kind: 'number',
      label: 'Merkez doğrusundaki hız (+ dışa)',
      symbol: 'v',
      unit: 'm/s',
      digits: 1,
      valueText: (value) => (value === 0 ? 'sıfır, yer değiştirmiyor' : `${speedText(value)} ${value > 0 ? 'dışa' : 'içe'}`),
    },
    { id: 'omega', kind: 'number', label: 'Tablanın açısal hızı', symbol: 'ω', unit: 'rad/s', digits: 2 },
    {
      id: 'guide',
      kind: 'choice',
      label: 'Cisim',
      symbol: '',
      options: [
        { value: 'groove', label: 'Olukta blok' },
        { value: 'free', label: 'Serbest disk' },
      ],
      hint: 'Serbest disk sürtünmesiz tablada kayar; ona yatay kuvvet etkimez.',
    },
    { id: 'mass', kind: 'number', label: 'Kütle', symbol: 'm', unit: 'kg', digits: 1 },
  ],
  quantities: {
    r: { kind: 'number', label: 'Merkezden uzaklık', symbol: 'r', unit: 'm', digits: 2 },
    v: { kind: 'number', label: 'Merkez doğrusundaki hız', symbol: 'v', unit: 'm/s', digits: 1 },
    omega: { kind: 'number', label: 'Tablanın açısal hızı', symbol: 'ω', unit: 'rad/s', digits: 2 },
    mass: { kind: 'number', label: 'Kütle', symbol: 'm', unit: 'kg', digits: 1 },
    /** Büyüklük (serbest diskte 0, merkezcil de öyle); yönü `along` ve `against` söyler */
    coriolis: { kind: 'number', label: 'Coriolis ivmesi', symbol: '2ωv', unit: 'm/s²', digits: 2 },
    half: { kind: 'number', label: 'Coriolis ivmesinin bir yarısı', symbol: 'ωv', unit: 'm/s²', digits: 2 },
    centripetal: { kind: 'number', label: 'Merkezcil ivme', symbol: 'ω²r', unit: 'm/s²', digits: 2 },
    /** Cisme etkiyen yan kuvvetin büyüklüğü: olukta m·2ωv, serbest diskte 0 */
    sideForce: { kind: 'number', label: 'Yan duvarın kuvveti', symbol: 'N', unit: 'N', digits: 2 },
    /** Serbest diskin tablaya göre hızı; oluktaki blokta |v| */
    relativeSpeed: { kind: 'number', label: 'Tablaya göre hız', symbol: '', unit: 'm/s', digits: 2 },
    along: { kind: 'flag', label: 'Coriolis ivmesi dönme yönünde', symbol: '' },
    against: { kind: 'flag', label: 'Coriolis ivmesi dönmeye ters yönde', symbol: '' },
    grooved: { kind: 'flag', label: 'Cisim olukta', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'r') return R_RANGE;
    if (id === 'v') return V_RANGE;
    if (id === 'omega') return OMEGA_RANGE;
    if (id === 'mass') return MASS_RANGE;
    throw new Error(`coriolis: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { r, v, omega, guide, mass } = parseCoriolisParams(params);
    const grooved = guide === 'groove';
    return {
      r,
      v,
      omega,
      mass,
      coriolis: grooved ? Math.abs(coriolisAcceleration(omega, v)) : 0,
      half: grooved ? Math.abs(coriolisHalves(omega, v).turning) : 0,
      centripetal: grooved ? centripetalAcceleration(omega, r) : 0,
      sideForce: grooved ? Math.abs(wallForce(mass, omega, v)) : 0,
      relativeSpeed: grooved ? Math.abs(v) : freeRelativeSpeed(omega, v, r),
      along: grooved && v > 0,
      against: grooved && v < 0,
      grooved,
    };
  },
};
