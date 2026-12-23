import { energyTaken, fluctuation, motorPower, speedAfter, spinEnergy, strokePower, type Flywheel } from '@/lib/physics/flywheel';
import { tieUnits } from '@/lib/format';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Presin volanı (`physics/flywheel.ts`). Öğrenci volanın atalet momentini, vuruştan önceki hızı ve bir vuruşun işini
 * seçer; vuruş hep saniyede bir gelir ve 0,1 s sürer. Hız ekranda d/dk, modelde rad/s'dir.
 *
 * Aralıkta makine hiç durmaz: en küçük ve en yavaş volanda en ağır vuruştan sonra da enerjinin %38'i kalır. Atalet
 * momenti birer birer artar: beşer beşer artsaydı gösteri volanı on iki sıçramayla büyütürdü.
 */
const RANGES = {
  inertia: { min: 20, max: 100, step: 1 },
  speed: { min: 200, max: 300, step: 10 },
  work: { min: 1, max: 3, step: 0.5 },
} as const satisfies Record<string, NumberRange>;
type Id = keyof typeof RANGES;
/** Atalet momenti [kg·m²], vuruştan önceki hız [d/dk], bir vuruşun işi [kJ] */
export type FlywheelParams = Record<Id, number>;
export const FLYWHEEL_RANGES: Readonly<Record<Id, Readonly<NumberRange>>> = RANGES;

const DEFAULTS: FlywheelParams = { inertia: 20, speed: 240, work: 2 };
/** 1 d/dk [rad/s] */
const RPM = Math.PI / 30;

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseFlywheelParams(params: SimParams): FlywheelParams {
  const read = (id: Id): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (!isFiniteNumber(value) || value <= 0) throw new TypeError(`flywheel: "${id}" artı bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
    return value;
  };
  return { inertia: read('inertia'), speed: read('speed'), work: read('work') };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): FlywheelParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: Id): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], RANGES[id]);
  return { inertia: next('inertia'), speed: next('speed'), work: next('work') };
}

/** Modelin SI birimleriyle istediği volan */
export const wheelOf = ({ inertia, speed, work }: FlywheelParams): Flywheel => ({ inertia, speed: speed * RPM, work: work * 1000 });

const number = (label: string, symbol: string, unit: string, digits: number) => ({ kind: 'number', label, symbol, unit, digits }) as const;

export const flywheelSim: SimDefinition = {
  key: 'flywheel',
  params: [
    { id: 'inertia', kind: 'number', label: 'Volanın atalet momenti', symbol: 'I', unit: 'kg·m²', digits: 0 },
    {
      id: 'speed',
      kind: 'number',
      label: 'Vuruştan önceki hız',
      symbol: 'ω_max',
      unit: 'd/dk',
      digits: 0,
      hint: 'Volan her vuruşa bu hızla girer.',
    },
    {
      id: 'work',
      kind: 'number',
      label: 'Bir vuruşun işi',
      symbol: 'W',
      unit: 'kJ',
      digits: 1,
      hint: tieUnits('Vuruş saniyede bir gelir ve hep 0,1 s sürer.'),
    },
  ],
  quantities: {
    inertia: number('Volanın atalet momenti', 'I', 'kg·m²', 0),
    speed: number('Vuruştan önceki hız', 'ω_max', 'd/dk', 0),
    work: number('Bir vuruşun işi', 'W', 'kJ', 1),
    stored: number('Vuruştan önce volandaki enerji', 'E', 'kJ', 2),
    taken: number('Vuruşun volandan aldığı enerji', 'ΔE', 'kJ', 2),
    slowest: number('Vuruşun sonundaki hız', 'ω_min', 'd/dk', 1),
    fluctuation: number('Hız dalgalanması', 'δ', '%', 1),
    strokePower: number('Vuruşun gücü', '', 'kW', 0),
    motorPower: number('Motorun gücü', 'P', 'kW', 1),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (!Object.hasOwn(RANGES, id)) throw new Error(`flywheel: "${id}" sayısal bir parametre değil`);
    return RANGES[id as Id];
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const p = parseFlywheelParams(params);
    const wheel = wheelOf(p);
    const slowest = speedAfter(wheel);
    return {
      ...p,
      stored: spinEnergy(wheel.inertia, wheel.speed) / 1000,
      taken: energyTaken(wheel.work) / 1000,
      slowest: slowest / RPM,
      fluctuation: 100 * fluctuation(wheel.speed, slowest),
      strokePower: strokePower(wheel.work) / 1000,
      motorPower: motorPower(wheel.work) / 1000,
    };
  },
};
