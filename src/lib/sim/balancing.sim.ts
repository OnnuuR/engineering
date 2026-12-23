import {
  bearingPulls,
  lengthOf,
  singleWeight,
  spinPull,
  twoPlaneWeights,
  unbalance,
  unbalanceMoment,
  type RotorMass,
  type Vector,
} from '@/lib/physics/balancing';
import { tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * İki yataklı, iki diskli rijit rotor (`physics/balancing.ts`). Her diskte aynı kütlede bir fazlalık vardır; öğrenci
 * hızı, iki fazlalığın arasındaki açıyı ve takılacak ağırlığı seçer. Rotor milin ortasına göre bakışık olduğundan iki
 * yatağın çekişi her durumda eşit büyüklüktedir. Hız ekranda d/dk, modelde rad/s'dir.
 */
const RANGES = {
  speed: { min: 0, max: 3000, step: 100 },
  angle: { min: 0, max: 180, step: 15 },
} as const satisfies Record<string, NumberRange>;
type NumberId = keyof typeof RANGES;
export const BALANCING_RANGES: Readonly<Record<NumberId, Readonly<NumberRange>>> = RANGES;

/** Rotorun değişmeyen ölçüleri [mm] ve bir fazlalığın kütlesi [g]; uzaklıklar sol yataktan ölçülür. */
export const ROTOR = { span: 600, left: 100, middle: 300, right: 500, radius: 100, excess: 50 } as const;

const METHODS = ['none', 'one', 'two'] as const;
/** Takılan ağırlık: yok; tek, milin ortasında; iki, disklerde */
export type Method = (typeof METHODS)[number];
export interface BalancingParams {
  /** Dönme hızı [d/dk] */
  speed: number;
  /** İki fazlalığın arasındaki açı [°] */
  angle: number;
  method: Method;
}

const DEFAULTS: BalancingParams = { speed: 0, angle: 180, method: 'none' };
/** 1 d/dk [rad/s] */
const RPM = Math.PI / 30;
/** Bundan küçük dengesizlik (m·r [kg·m]) yuvarlama artığıdır: bir fazlalığınki 0,005'tir. */
const NOTHING = 1e-9;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isMethod = (value: unknown): value is Method => METHODS.some((method) => method === value);
const settle = (value: number, { min, max, step }: NumberRange): number => min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseBalancingParams(params: SimParams): BalancingParams {
  const bad = (id: string): never => {
    throw new TypeError(`balancing: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { speed = DEFAULTS.speed, angle = DEFAULTS.angle, method = DEFAULTS.method } = params;
  return {
    speed: isFiniteNumber(speed) && speed >= 0 ? speed : bad('speed'),
    angle: isFiniteNumber(angle) ? angle : bad('angle'),
    method: isMethod(method) ? method : bad('method'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): BalancingParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: NumberId): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { speed: next('speed'), angle: next('angle'), method: isMethod(patch.method) ? patch.method : base.method };
}

/** Rotorun üstündeki kütle: ne olduğu ve mil boyunca nerede durduğu (çizim ikisini de gösterir) */
export interface PlacedMass extends RotorMass {
  kind: 'excess' | 'weight';
  side: 'left' | 'middle' | 'right';
}

const metres = (mm: number): number => mm / 1000;
const RADIUS = metres(ROTOR.radius);

/**
 * Rotordaki kütleler: iki fazlalık ve seçilen ağırlıklar. Açılar sol diskin fazlalığından ölçülür; sağdakinin açısı saat
 * yönünde artar, bu yüzden eksidir. Fazlalıkların toplamı sıfırsa takılacak tek ağırlık yoktur.
 */
export function massesOf({ angle, method }: BalancingParams): PlacedMass[] {
  const excess = (side: 'left' | 'right', at: number): PlacedMass => ({
    kind: 'excess',
    side,
    mass: ROTOR.excess / 1000,
    radius: RADIUS,
    station: metres(ROTOR[side]),
    angle: at,
  });
  const excesses = [excess('left', 0), excess('right', (-angle * Math.PI) / 180)];
  if (method === 'none') return excesses;
  if (method === 'one') {
    const weight = singleWeight(excesses, metres(ROTOR.middle), RADIUS);
    return weight.mass * RADIUS < NOTHING ? excesses : [...excesses, { ...weight, kind: 'weight', side: 'middle' }];
  }
  const [left, right] = twoPlaneWeights(excesses, [metres(ROTOR.left), metres(ROTOR.right)], RADIUS);
  return [...excesses, { ...left, kind: 'weight', side: 'left' }, { ...right, kind: 'weight', side: 'right' }];
}

/** Milin iki yatağı çekişi [N], sol fazlalığın yönü birinci eksen; yuvarlama artığı sıfır sayılır. */
export function pullsOf(params: BalancingParams): { left: Vector; right: Vector } {
  const omega = params.speed * RPM;
  const { left, right } = bearingPulls(massesOf(params), metres(ROTOR.span), omega);
  const clean = (pull: Vector): Vector => (lengthOf(pull) <= NOTHING * omega ** 2 ? [0, 0] : pull);
  return { left: clean(left), right: clean(right) };
}

/** Σ m·r'nin yönü [rad], sol fazlalıktan ölçülür: rotorun ağır yanı. Statik dengede ağır yan yoktur. */
export function heavySide(params: BalancingParams): number | null {
  const sum = unbalance(massesOf(params));
  return lengthOf(sum) < NOTHING ? null : Math.atan2(sum[1], sum[0]);
}

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const balancingSim: SimDefinition = {
  key: 'balancing',
  params: [
    {
      id: 'speed',
      kind: 'number',
      label: 'Dönme hızı',
      symbol: 'ω',
      unit: 'd/dk',
      digits: 0,
      hint: tieUnits("0 d/dk'da rotor durur: ağır bir yanı varsa o yan alta döner."),
    },
    {
      id: 'angle',
      kind: 'number',
      label: 'İki fazlalığın arasındaki açı',
      symbol: 'φ',
      unit: '°',
      digits: 0,
      hint: '0°: ikisi aynı yanda. 180°: tam karşılıklı.',
      valueText: (value) => `${value}°${value === 0 ? ', aynı yanda' : value === 180 ? ', karşılıklı' : ''}`,
    },
    {
      id: 'method',
      kind: 'choice',
      label: 'Takılan dengeleme ağırlığı',
      symbol: '',
      options: [
        { value: 'none', label: 'Ağırlık yok' },
        { value: 'one', label: 'Tek ağırlık, ortada' },
        { value: 'two', label: 'İki ağırlık, disklerde' },
      ],
      hint: tieUnits('Kütlesini ve takılacağı yanı simülasyon hesaplar; o da eksenden 100 mm uzaktadır. Tek ağırlık kütle merkezini eksene getirir; zaten oradaysa 0 g çıkar.'),
    },
  ],
  quantities: {
    speed: number('Dönme hızı', 'ω', 'd/dk', 0),
    angle: number('İki fazlalığın arasındaki açı', 'φ', '°', 0),
    /** Takılan ağırlıklardan birinin kütlesi; ağırlık yoksa 0 */
    weight: number('Takılan ağırlığın kütlesi', 'm', 'g', 0),
    pull: number('Bir fazlalığın çekişi', 'F', 'N', 1),
    /** Çekişlerin milin ortasına göre momenti: bileşke ortaya taşınınca geriye kalan çift */
    couple: number('Kuvvet çifti', 'M', 'N·m', 1),
    /** İki yatağın çekişi arasındaki açı; çekiş yoksa değeri yoktur */
    spread: number('İki yatağın çekişi arasındaki açı', '', '°', 0),
    bearing: number('Her yataktaki çekiş', 'R', 'N', 1),
    statically: flag('Statik denge var'),
    dynamically: flag('Dinamik denge var'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`balancing: "${id}" sayısal bir parametre değil`);
    return RANGES[id as NumberId];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseBalancingParams(params);
    const omega = p.speed * RPM;
    const masses = massesOf(p);
    const added = masses.find(({ kind }) => kind === 'weight');
    const moment = lengthOf(unbalanceMoment(masses, metres(ROTOR.middle)));
    const { left, right } = pullsOf(p);
    const [r, other] = [lengthOf(left), lengthOf(right)];
    const statically = heavySide(p) === null;
    return {
      speed: p.speed,
      angle: p.angle,
      weight: (added?.mass ?? 0) * 1000,
      pull: spinPull(ROTOR.excess / 1000, RADIUS, omega),
      couple: moment < NOTHING ? 0 : moment * omega ** 2,
      spread: r === 0 ? Number.NaN : (Math.acos(Math.min(1, Math.max(-1, (left[0] * right[0] + left[1] * right[1]) / (r * other)))) * 180) / Math.PI,
      bearing: r,
      statically,
      dynamically: statically && moment < NOTHING,
    };
  },
};
