import { angularMomentum, axleAt, precessionRate, weightMoment, WHEEL_WEIGHT, type Spin } from '@/lib/physics/gyroscope';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Tek ucundan mafsala oturan, hızlı dönen teker: öğrenci tekerin dönme hızını, mafsala uzaklığını ve dönme yönünü
 * seçer. Tekerin kendisi sabittir (2,5 kg; kütlesi 0,28 m yarıçaplı çemberinde). Yavaş teker aralıkta yoktur: orada
 * mil yatay kalmaz. 41 × 16 × 2 = 1312 durum; hepsinde dolanma hızı dönme hızının yüzde 7'sinin altındadır.
 */
const OMEGA_RANGE: NumberRange = { min: 20, max: 60, step: 1 };
const D_RANGE: NumberRange = { min: 0.05, max: 0.2, step: 0.01 };
export const GYROSCOPE_OMEGA_RANGE: Readonly<NumberRange> = OMEGA_RANGE;
export const GYROSCOPE_D_RANGE: Readonly<NumberRange> = D_RANGE;

export interface GyroscopeParams {
  omega: number;
  d: number;
  spin: Spin;
}

const DEFAULTS: GyroscopeParams = { omega: 30, d: 0.15, spin: 'out' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isSpin = (value: unknown): value is Spin => value === 'out' || value === 'in';
/** Kayan nokta artığı (0,15000000000000002) atılır. */
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e9) / 1e9;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseGyroscopeParams(params: SimParams): GyroscopeParams {
  const bad = (id: string): never => {
    throw new TypeError(`gyroscope: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { omega = DEFAULTS.omega, d = DEFAULTS.d, spin = DEFAULTS.spin } = params;
  return {
    omega: isFiniteNumber(omega) && omega > 0 ? omega : bad('omega'),
    d: isFiniteNumber(d) && d > 0 ? d : bad('d'),
    spin: isSpin(spin) ? spin : bad('spin'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): GyroscopeParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    omega: settle(isFiniteNumber(patch.omega) ? patch.omega : base.omega, OMEGA_RANGE),
    d: settle(isFiniteNumber(patch.d) ? patch.d : base.d, D_RANGE),
    spin: isSpin(patch.spin) ? patch.spin : base.spin,
  };
}

/** Milin işaretli dolanma hızı [rad/s]: üstten bakınca saat yönünün tersi artı. Çizim yönü de buradan alır. */
export function signedRate({ omega, d, spin }: GyroscopeParams): number {
  const axle = axleAt(0);
  return precessionRate(angularMomentum(axle, omega, spin), weightMoment(axle, d));
}

export const gyroscopeSim: SimDefinition = {
  key: 'gyroscope',
  params: [
    { id: 'omega', kind: 'number', label: 'Tekerin dönme hızı', symbol: 'ω', unit: 'rad/s', digits: 0 },
    { id: 'd', kind: 'number', label: 'Mafsaldan tekere uzaklık', symbol: 'd', unit: 'm', digits: 2 },
    {
      id: 'spin',
      kind: 'choice',
      label: 'Tekerin dönme yönü',
      symbol: '',
      options: [
        { value: 'out', label: 'H oku tekere doğru' },
        { value: 'in', label: 'H oku tekerin tersine' },
      ],
      hint: 'Sağ elinin parmaklarını tekerin döndüğü yönde kıvır: başparmağın H okunu gösterir.',
    },
  ],
  quantities: {
    omega: { kind: 'number', label: 'Tekerin dönme hızı', symbol: 'ω', unit: 'rad/s', digits: 0 },
    d: { kind: 'number', label: 'Mafsaldan tekere uzaklık', symbol: 'd', unit: 'm', digits: 2 },
    weight: { kind: 'number', label: 'Tekerin ağırlığı', symbol: '', unit: 'N', digits: 1 },
    moment: { kind: 'number', label: 'Ağırlığın momenti', symbol: 'M', unit: 'N·m', digits: 2 },
    /** Büyüklük; yönü `clockwise` söyler */
    rate: { kind: 'number', label: 'Dolanma hızı', symbol: 'Ω', unit: 'rad/s', digits: 2 },
    sweep: { kind: 'number', label: 'Bir saniyede dolandığı açı', symbol: '', unit: '°', digits: 1 },
    turn: { kind: 'number', label: 'Bir turun süresi', symbol: '', unit: 's', digits: 1 },
    clockwise: { kind: 'flag', label: 'Üstten bakınca saat yönünde dolanıyor', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'omega') return OMEGA_RANGE;
    if (id === 'd') return D_RANGE;
    throw new Error(`gyroscope: "${id}" sayısal bir parametre değil`);
  },
  normalize: (patch, previous) => ({ ...applyPatch(patch, previous) }),
  solve(params): SimQuantities {
    const state = parseGyroscopeParams(params);
    const signed = signedRate(state);
    const rate = Math.abs(signed);
    return {
      omega: state.omega,
      d: state.d,
      weight: WHEEL_WEIGHT,
      moment: Math.hypot(...weightMoment(axleAt(0), state.d)),
      rate,
      sweep: (rate * 180) / Math.PI,
      turn: (2 * Math.PI) / rate,
      clockwise: signed < 0,
    };
  },
};
