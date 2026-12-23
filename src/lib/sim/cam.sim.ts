import { tieUnits } from '@/lib/format';
import { LAWS, largestStep, motionAt, peakOf, type Drive, type Law } from '@/lib/physics/cam';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Kam ve sivri uçlu izleyici (`physics/cam.ts`). Öğrenci hareket yasasını, kamın açısal hızını ve kam açısını seçer.
 * Kalkış, yükselme açısı ve temel daire sabittir: üç yasa aynı işi yapar, farkları yalnızca hız ve ivmededir. Zaman
 * kontrol değildir: hareketi kam açısı ilerletir, her durumun tek bir karesi vardır.
 */
export interface CamParams {
  law: Law;
  /** Kamın açısal hızı [d/dk] */
  speed: number;
  /** Kam açısı [°] */
  theta: number;
}

/** Kalkış h ve temel daire yarıçapı r_b [mm] */
export const LIFT = 20;
export const BASE = 40;
const CAM_RANGES: Readonly<Record<'speed' | 'theta', NumberRange>> = {
  speed: { min: 200, max: 400, step: 20 },
  theta: { min: 0, max: 360, step: 1 },
};
const DEFAULTS: CamParams = { law: 'constant', speed: 300, theta: 0 };
export const LAW_NAMES: Readonly<Record<Law, string>> = { constant: 'sabit hız', harmonic: 'harmonik', cycloidal: 'sikloid' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isLaw = (value: unknown): value is Law => LAWS.some((known) => known === value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCamParams(params: SimParams): CamParams {
  const bad = (id: string): never => {
    throw new TypeError(`cam: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { law = DEFAULTS.law, speed = DEFAULTS.speed, theta = DEFAULTS.theta } = params;
  return {
    law: isLaw(law) ? law : bad('law'),
    speed: isFiniteNumber(speed) && speed > 0 ? speed : bad('speed'),
    theta: isFiniteNumber(theta) ? theta : bad('theta'),
  };
}

export const driveOf = ({ law, speed }: Pick<CamParams, 'law' | 'speed'>): Drive => ({ law, lift: LIFT / 1000, omega: (speed * 2 * Math.PI) / 60 });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const camSim: SimDefinition = {
  key: 'cam',
  params: [
    {
      id: 'law',
      kind: 'choice',
      label: 'Hareket yasası',
      symbol: '',
      options: [
        { value: 'constant', label: 'Sabit hız' },
        { value: 'harmonic', label: 'Harmonik' },
        { value: 'cycloidal', label: 'Sikloid' },
      ],
      hint: tieUnits(`Üçünde de kalkış h = ${LIFT} mm, yükselme açısı β = 90°, temel daire yarıçapı r_b = ${BASE} mm.`),
    },
    { ...number('Kamın açısal hızı', 'ω', 'd/dk', 0), id: 'speed', hint: 'Tur boyunca değişmez. Kam saat yönünün tersine döner.' },
    { ...number('Kam açısı', 'θ', '°', 0), id: 'theta', hint: "İzleyici 30°'ye dek altta bekler, 120°'ye dek çıkar, 180°'ye dek üstte bekler, 270°'ye dek iner." },
  ],
  quantities: {
    speed: number('Kamın açısal hızı', 'ω', 'd/dk', 0),
    theta: number('Kam açısı', 'θ', '°', 0),
    lift: number('Kalkış', 'h', 'mm', 1),
    s: number('Yol', 's', 'mm', 1),
    v: number('Hız', 'v', 'm/s', 3),
    /** Yol eğrisinin köşesinde sonlu değildir */
    a: number('İvme', 'a', 'm/s²', 1),
    vMax: number('En büyük hız', '', 'm/s', 3),
    /** İğnesi olan yasada sonlu değildir: üst sınır koyan görev koşulu o yasada sağlanmaz */
    aMax: number('En büyük ivme', '', 'm/s²', 1),
    /** İğnede sonsuz, hiç sıçramayan ivmede sıfır */
    jump: number('İvmedeki en büyük sıçrama', '', 'm/s²', 1),
    smooth: { kind: 'flag', label: 'İvme hiç sıçramıyor', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'speed' || id === 'theta') return CAM_RANGES[id];
    throw new Error(`cam: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: keyof typeof CAM_RANGES): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], CAM_RANGES[id]);
    return { law: [patch.law, previous?.law].find(isLaw) ?? DEFAULTS.law, speed: pick('speed'), theta: pick('theta') };
  },
  solve(params): SimQuantities {
    const known = parseCamParams(params);
    const drive = driveOf(known);
    const { s, v, a } = motionAt(drive, known.theta);
    const peak = peakOf(drive);
    const jump = largestStep(drive);
    return { speed: known.speed, theta: known.theta, lift: LIFT, s: s * 1000, v, a, vMax: peak.v, aMax: peak.a, jump, smooth: jump === 0 };
  },
};
