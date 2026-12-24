import { formatNumber, joinValue } from '@/lib/format';
import { mohrCircle, rotateStress } from '@/lib/physics/mohr';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Mohr dairesi: düzlem gerilme durumundaki eleman ve daire. Dört kontrol: elemanın dönme açısı θ ve
 * yükü veren σ_x, σ_y, τ_xy (MPa). Model kesindir (denge bağıntısı): uyarı bölgesi yoktur. Tek özel durum
 * dairenin noktaya inmesidir (σ_x = σ_y, τ_xy = 0): θ_p tanımsızdır ve `NaN` verilir, tablo sözle yazar.
 * 181 açı × 11³ gerilme durumu.
 */
const THETA_RANGE: NumberRange = { min: 0, max: 180, step: 1 };
const SIGMA_RANGE: NumberRange = { min: -100, max: 100, step: 20 };
const TAU_RANGE: NumberRange = { min: -50, max: 50, step: 10 };

/** Kaymanın en büyük olduğu düzlem sayılan pay [MPa]: tabloda σ_{x′} ile C arasında en çok 2 MPa görünür. */
export const SHEAR_PLANE_SLACK = 2.5;

export interface MohrParams {
  theta: number;
  sx: number;
  sy: number;
  txy: number;
}

const DEFAULTS: MohrParams = { theta: 0, sx: 100, sy: 0, txy: 0 };
const IDS = ['theta', 'sx', 'sy', 'txy'] as const;
const RANGES: Readonly<Record<keyof MohrParams, NumberRange>> = { theta: THETA_RANGE, sx: SIGMA_RANGE, sy: SIGMA_RANGE, txy: TAU_RANGE };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const toRange = (value: number, { min, max, step }: NumberRange): number =>
  Math.min(max, Math.max(min, min + Math.round((value - min) / step) * step));

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer olduğu gibi kullanılır, yanlış tip hata verir. */
export function parseMohrParams(params: SimParams): MohrParams {
  const out = { ...DEFAULTS };
  for (const id of IDS) {
    const value = params[id];
    if (value === undefined) continue;
    if (!isFiniteNumber(value)) throw new TypeError(`mohr: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    out[id] = value;
  }
  return out;
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): MohrParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const pick = (id: keyof MohrParams): number => {
    const value = patch[id];
    return toRange(isFiniteNumber(value) ? value : base[id], RANGES[id]);
  };
  return { theta: pick('theta'), sx: pick('sx'), sy: pick('sy'), txy: pick('txy') };
}

const mpa = (value: number): string => joinValue({ value: formatNumber(Math.abs(value), 0), unit: 'MPa' });
/** Kaydırıcıların sözle okunuşu: eksi işaret yerine anlamı söylenir. */
export const thetaText = (theta: number): string => (theta === 0 ? 'döndürülmemiş' : `saat yönünün tersine ${formatNumber(theta, 0)}°`);
export const sigmaText = (sigma: number): string => (sigma === 0 ? 'yük yok' : `${mpa(sigma)} ${sigma > 0 ? 'çekme' : 'basma'}`);
export const tauText = (tau: number): string => (tau === 0 ? 'kayma yok' : `${mpa(tau)}, x yüzünde ${tau > 0 ? 'yukarı' : 'aşağı'}`);

/** Kayan nokta artığı (≈ 1e−15) tam sıfıra oturtulur. */
const snap = (value: number): number => (Math.abs(value) < 1e-9 ? 0 : value);
const stress = (label: string, symbol: string) => ({ kind: 'number', label, symbol, unit: 'MPa', digits: 0 }) as const;

export const mohrSim: SimDefinition = {
  key: 'mohr',
  params: [
    { id: 'theta', kind: 'number', label: 'Elemanın dönme açısı', symbol: 'θ', unit: '°', digits: 0, valueText: thetaText },
    { id: 'sx', kind: 'number', label: 'x yüzünde normal gerilme', symbol: 'σ_x', unit: 'MPa', digits: 0, valueText: sigmaText },
    { id: 'txy', kind: 'number', label: 'Uygulanan kayma gerilmesi', symbol: 'τ_xy', unit: 'MPa', digits: 0, valueText: tauText },
    { id: 'sy', kind: 'number', label: 'y yüzünde normal gerilme', symbol: 'σ_y', unit: 'MPa', digits: 0, valueText: sigmaText },
  ],
  quantities: {
    theta: { kind: 'number', label: 'Elemanın dönme açısı', symbol: 'θ', unit: '°', digits: 0 },
    /** Noktanın dairedeki dönüşü */
    twoTheta: { kind: 'number', label: 'Noktanın dairedeki dönüşü', symbol: '2θ', unit: '°', digits: 0 },
    sx: stress('x yüzünde normal gerilme', 'σ_x'),
    sy: stress('y yüzünde normal gerilme', 'σ_y'),
    txy: stress('Uygulanan kayma gerilmesi', 'τ_xy'),
    txyAbs: stress('Uygulanan kaymanın büyüklüğü', '|τ_xy|'),
    sigmaN: stress('x′ yüzünde normal gerilme', 'σ_{x′}'),
    sigmaT: stress('y′ yüzünde normal gerilme', 'σ_{y′}'),
    tau: stress('x′ yüzünde kayma gerilmesi', 'τ_{x′y′}'),
    tauAbs: stress('x′ yüzündeki kaymanın büyüklüğü', '|τ_{x′y′}|'),
    center: stress('Ortalama gerilme', 'C'),
    radius: stress('Düzlem içi en büyük kayma', 'R'),
    s1: stress('Büyük asal gerilme', 'σ₁'),
    s2: stress('Küçük asal gerilme', 'σ₂'),
    /** Daire noktaysa `NaN` */
    thetaP: { kind: 'number', label: 'σ₁ düzleminin açısı', symbol: 'θ_p', unit: '°', digits: 1 },
    isPoint: { kind: 'flag', label: 'Daire bir noktadır', symbol: '' },
    atMaxShear: { kind: 'flag', label: 'x′ yüzü kaymanın en büyük olduğu düzlemdedir', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    const range = (RANGES as Record<string, NumberRange>)[id];
    if (!range) throw new Error(`mohr: "${id}" sayısal bir parametre değil`);
    return range;
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseMohrParams(params);
    const circle = mohrCircle(p);
    const rotated = rotateStress(p, p.theta);
    const sigmaN = snap(rotated.sigmaN);
    const tau = snap(rotated.tau);
    return {
      ...p,
      twoTheta: 2 * p.theta,
      txyAbs: Math.abs(p.txy),
      sigmaN,
      sigmaT: snap(rotated.sigmaT),
      tau,
      tauAbs: Math.abs(tau),
      center: circle.center,
      radius: circle.radius,
      s1: snap(circle.s1),
      s2: snap(circle.s2),
      thetaP: circle.thetaP ?? Number.NaN,
      isPoint: circle.radius === 0,
      atMaxShear: circle.radius > 0 && Math.abs(sigmaN - circle.center) < SHEAR_PLANE_SLACK,
    };
  },
};
