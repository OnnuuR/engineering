import { solvePair, type GearPair } from '@/lib/physics/involute';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Evolvent düz dişli çifti (`physics/involute.ts`), modül 4 mm. Öğrenci eksen aralığı sapmasını ve iki diş
 * sayısını seçer; "Gelişmiş" altında takımın kavrama açısı durur.
 *
 * Aralıklar: 20° takımda alt kesmesiz en az diş 17'dir, z₁ 18'den başlar. Sapma 4 mm'de biter: kavrama oranı
 * her çiftte 1'in altına iner, dişler ise hâlâ birbirine uzanır. z₂ hep z₁'den büyüktür.
 */
const RANGES: Readonly<Record<'shift' | 'z1' | 'z2', NumberRange>> = {
  shift: { min: 0, max: 4, step: 0.2 },
  z1: { min: 18, max: 27, step: 1 },
  z2: { min: 28, max: 45, step: 1 },
};
/** Çizimin sabit ölçeği en büyük çiftten gelir. */
export const LARGEST = { z1: RANGES.z1.max, z2: RANGES.z2.max, shift: RANGES.shift.max } as const;

const ANGLES = ['20', '25'] as const;
const VIEWS = ['teeth', 'rope'] as const;
export interface InvoluteParams {
  shift: number;
  z1: number;
  z2: number;
  view: (typeof VIEWS)[number];
  /** Takımın kavrama açısı [°] */
  alpha: (typeof ANGLES)[number];
}
const DEFAULTS: InvoluteParams = { shift: 0, z1: 20, z2: 40, view: 'teeth', alpha: '20' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isAngle = (value: unknown): value is InvoluteParams['alpha'] => ANGLES.some((known) => known === value);
const isView = (value: unknown): value is InvoluteParams['view'] => VIEWS.some((known) => known === value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseInvoluteParams(params: SimParams): InvoluteParams {
  const bad = (id: string): never => {
    throw new TypeError(`involute: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { shift = DEFAULTS.shift, z1 = DEFAULTS.z1, z2 = DEFAULTS.z2, view = DEFAULTS.view, alpha = DEFAULTS.alpha } = params;
  const teeth = (value: unknown): value is number => isFiniteNumber(value) && Number.isInteger(value) && value >= 5;
  return {
    shift: isFiniteNumber(shift) && shift >= 0 ? shift : bad('shift'),
    z1: teeth(z1) ? z1 : bad('z1'),
    z2: teeth(z2) ? z2 : bad('z2'),
    view: isView(view) ? view : bad('view'),
    alpha: isAngle(alpha) ? alpha : bad('alpha'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): InvoluteParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof typeof RANGES): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return {
    shift: next('shift'),
    z1: next('z1'),
    z2: next('z2'),
    view: isView(patch.view) ? patch.view : base.view,
    alpha: isAngle(patch.alpha) ? patch.alpha : base.alpha,
  };
}

export const pairOf = ({ z1, z2, shift, alpha }: InvoluteParams): GearPair => solvePair({ z1, z2, shift, alpha: (Number(alpha) * Math.PI) / 180 });

/** Kavrama oranı aşağı yuvarlanır: 0,998 "1,00" yazılıp "1'in altında" uyarısıyla çelişmesin. */
const floored = (value: number): number => Math.floor(value * 100 + 1e-9) / 100;

const DEGREE = 180 / Math.PI;

export const involuteSim: SimDefinition = {
  key: 'involute',
  params: [
    { id: 'shift', kind: 'number', label: 'Eksen aralığı sapması', symbol: 'Δa', unit: 'mm', digits: 1 },
    { id: 'z1', kind: 'number', label: 'Küçük dişlinin diş sayısı', symbol: 'z₁', unit: '', digits: 0 },
    { id: 'z2', kind: 'number', label: 'Büyük dişlinin diş sayısı', symbol: 'z₂', unit: '', digits: 0 },
    {
      id: 'view',
      kind: 'choice',
      label: 'Çizim',
      symbol: '',
      options: [
        { value: 'teeth', label: 'Dişler' },
        { value: 'rope', label: 'İp ve düğümler' },
      ],
    },
    {
      id: 'alpha',
      kind: 'choice',
      label: 'Takımın kavrama açısı',
      symbol: 'α',
      options: ANGLES.map((value) => ({ value, label: `${value}°` })),
      hint: 'Dişin kesildiği açı. Çalışırken geçerli olan, tablodaki kavrama açısıdır.',
    },
  ],
  quantities: {
    shift: { kind: 'number', label: 'Eksen aralığı sapması', symbol: 'Δa', unit: 'mm', digits: 1 },
    z1: { kind: 'number', label: 'Küçük dişlinin diş sayısı', symbol: 'z₁', digits: 0 },
    z2: { kind: 'number', label: 'Büyük dişlinin diş sayısı', symbol: 'z₂', digits: 0 },
    /** Dişler kesintisiz kavramıyorsa oran yoktur (NaN, "—" yazılır) */
    ratio: { kind: 'number', label: 'Çevrim oranı', symbol: 'i', digits: 2 },
    angle: { kind: 'number', label: 'Kavrama açısı', symbol: 'α′', unit: '°', digits: 1 },
    contactRatio: { kind: 'number', label: 'Kavrama oranı', symbol: 'ε', digits: 2 },
    backlash: { kind: 'number', label: 'Diş boşluğu', symbol: 'j', unit: 'mm', digits: 2 },
    center: { kind: 'number', label: 'Eksen aralığı', symbol: 'a′', unit: 'mm', digits: 1 },
    base1: { kind: 'number', label: 'Küçük dişlinin temel daire yarıçapı', symbol: 'r_b1', unit: 'mm', digits: 2 },
    base2: { kind: 'number', label: 'Büyük dişlinin temel daire yarıçapı', symbol: 'r_b2', unit: 'mm', digits: 2 },
    basePitch: { kind: 'number', label: 'Temel hatve', symbol: 'p_b', unit: 'mm', digits: 2 },
    gapped: { kind: 'flag', label: 'Dişler arada boşta kalıyor', symbol: '' },
  },
  highlights: [],
  validity: {
    invalidWhen: ['gapped'],
    doubtfulWhen: [],
    affected: ['ratio'],
    note: "Simülasyondaki çiftte kavrama oranı 1'in altında: dişler arada boşta kalır, çevrim oranı sabit değildir.",
  },
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'shift' || id === 'z1' || id === 'z2') return RANGES[id];
    throw new Error(`involute: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseInvoluteParams(params);
    const pair = pairOf(known);
    const gapped = pair.contactRatio < 1;
    return {
      shift: known.shift,
      z1: known.z1,
      z2: known.z2,
      ratio: gapped ? Number.NaN : pair.ratio,
      angle: pair.angle * DEGREE,
      contactRatio: floored(pair.contactRatio),
      backlash: pair.backlash,
      center: pair.center,
      base1: pair.gears[0].base,
      base2: pair.gears[1].base,
      basePitch: pair.basePitch,
      gapped,
    };
  },
};
