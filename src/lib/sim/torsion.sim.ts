import { formatNumber } from '@/lib/format';
import { massOf, massWithin, maxShear, polarMoment, torqueWithin, twistOf, type Shaft } from '@/lib/physics/torsion';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Burulan çelik mil (1 m). Öğrenci iç çapın dış çapa oranını, torku ve dış çapı seçer. Izgarada en büyük gerilme
 * 134,8 MPa'dır; 250 MPa'da akan çeliğin kaymada akması (yaklaşık 144 MPa) hiç aşılmaz, uyarı bölgesi yoktur. Oran
 * 0,8'de biter: daha ince cidar burulurken buruşabilir. 17 oran × 21 tork × 7 çap.
 */
export const RANGES: Readonly<Record<'k' | 'torque' | 'd', NumberRange>> = {
  k: { min: 0, max: 0.8, step: 0.05 },
  torque: { min: 0, max: 1000, step: 50 },
  d: { min: 40, max: 70, step: 5 },
};

/** Sayfanın birimleri: tork [N·m], dış çap [mm] */
export interface TorsionParams {
  k: number;
  torque: number;
  d: number;
}
const DEFAULTS: TorsionParams = { k: 0, torque: 600, d: 40 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
/** Aralığa ve adıma oturtur; kayan nokta artığı (0,15000000000000002) atılır. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseTorsionParams(params: SimParams): TorsionParams {
  const read = (id: keyof TorsionParams, valid: (value: number) => boolean): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value) && valid(value)) return value;
    throw new TypeError(`torsion: "${id}" geçersiz (gelen: ${JSON.stringify(value)})`);
  };
  return { k: read('k', (k) => k >= 0 && k < 1), torque: read('torque', (torque) => torque >= 0), d: read('d', (d) => d > 0) };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): TorsionParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: keyof TorsionParams): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { k: next('k'), torque: next('torque'), d: next('d') };
}

/** Sayfanın birimlerinden modelinkilere */
export const shaftOf = ({ k, torque, d }: TorsionParams): Shaft => ({ k, torque, d: d / 1000 });

const DEGREE = 180 / Math.PI;
const stress = (label: string) => ({ kind: 'number', label, symbol: '', unit: 'MPa', digits: 1 }) as const;
const angle = (label: string) => ({ kind: 'number', label, symbol: 'φ', unit: '°', digits: 2 }) as const;
const inertia = (label: string) => ({ kind: 'number', label, symbol: 'J', unit: 'cm⁴', digits: 1 }) as const;
const mass = (label: string) => ({ kind: 'number', label, symbol: '', unit: 'kg', digits: 2 }) as const;
const percent = (label: string, digits: number) => ({ kind: 'number', label, symbol: '', unit: '%', digits, trimZeros: true }) as const;

export const torsionSim: SimDefinition = {
  key: 'torsion',
  params: [
    {
      id: 'k',
      kind: 'number',
      label: 'İç çapın dış çapa oranı',
      symbol: 'k',
      unit: '',
      digits: 2,
      hint: '0 dolu mildir. Dış çap değişmez, delik büyür.',
      valueText: (k) => (k === 0 ? '0, dolu mil' : formatNumber(k, 2)),
    },
    { id: 'torque', kind: 'number', label: 'Tork', symbol: 'T', unit: 'N·m', digits: 0 },
    { id: 'd', kind: 'number', label: 'Dış çap', symbol: 'd', unit: 'mm', digits: 0 },
  ],
  quantities: {
    k: { kind: 'number', label: 'İç çapın dış çapa oranı', symbol: 'k', digits: 2 },
    torque: { kind: 'number', label: 'Tork', symbol: 'T', unit: 'N·m', digits: 0 },
    d: { kind: 'number', label: 'Dış çap', symbol: 'd', unit: 'mm', digits: 0 },
    bore: { kind: 'number', label: 'İç çap', symbol: '', unit: 'mm', digits: 2, trimZeros: true },
    tau: stress('En büyük kayma gerilmesi'),
    phi: angle('Dönme açısı'),
    inertia: inertia('Kutupsal atalet momenti'),
    mass: mass('Kütle'),
    /** Aynı torku taşıyan, aynı dış çaplı dolu mil */
    tauSolid: stress('Dolu milde en büyük kayma gerilmesi'),
    phiSolid: angle('Dolu milde dönme açısı'),
    inertiaSolid: inertia('Dolu milde kutupsal atalet momenti'),
    massSolid: mass('Dolu milde kütle'),
    /** O dolu milin yüzdesi olarak. Tork yokken gerilmenin oranı tanımsızdır (NaN, "—" yazılır). */
    massPercent: percent('Kalan kütlenin dolu mile oranı', 0),
    tauPercent: percent('En büyük kayma gerilmesinin dolu mile oranı', 0),
    /** Çıkan göbeğin dolu mildeki payları */
    coreMass: percent('Çıkan göbeğin kütle payı', 0),
    coreTorque: percent('Çıkan göbeğin tork payı', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'k' || id === 'torque' || id === 'd') return RANGES[id];
    throw new Error(`torsion: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const known = parseTorsionParams(params);
    const shaft = shaftOf(known);
    const solid = { ...shaft, k: 0 };
    return {
      ...known,
      bore: known.k * known.d,
      tau: maxShear(shaft) / 1e6,
      phi: twistOf(shaft) * DEGREE,
      inertia: polarMoment(shaft) * 1e8,
      mass: massOf(shaft),
      tauSolid: maxShear(solid) / 1e6,
      phiSolid: twistOf(solid) * DEGREE,
      inertiaSolid: polarMoment(solid) * 1e8,
      massSolid: massOf(solid),
      massPercent: 100 * (1 - massWithin(known.k)),
      tauPercent: known.torque > 0 ? 100 / (1 - torqueWithin(known.k)) : Number.NaN,
      coreMass: 100 * massWithin(known.k),
      coreTorque: 100 * torqueWithin(known.k),
    };
  },
};
