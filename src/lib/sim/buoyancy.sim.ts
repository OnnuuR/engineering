import { tieUnits } from '@/lib/format';
import { BOAT, PATH, TANK, WATERS, solveTank, type TankState, type WaterId } from '@/lib/physics/buoyancy';
import { formatById } from './display';
import type { NumberRange, QuantityMeta, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Oyuncak sandaldan suya indirilen cisim (`physics/buoyancy.ts`). Öğrenci cismi vinçle suya indirir (`path`), hacmini
 * (`v`) ve yoğunluğunu (`rho`) seçer; suyun yoğunluğu "Gelişmiş" altındadır. Kap ve sandal sabittir.
 *
 * Yolun adımı %1'dir: gösterinin ara kareleri de adıma oturur, iri adımda cisim sıçrardı.
 */
export const BUOYANCY_RANGES: Readonly<Record<'path' | 'v' | 'rho', NumberRange>> = {
  path: { min: 0, max: PATH.end, step: 1 },
  v: { min: 1, max: 4, step: 0.5 },
  rho: { min: 200, max: 3000, step: 100 },
};
type NumberId = keyof typeof BUOYANCY_RANGES;

export interface BuoyancyParams {
  /** Cismin sandaldan suya yolu [%] */
  path: number;
  /** Cismin hacmi [L] */
  v: number;
  /** Cismin yoğunluğu [kg/m³] */
  rho: number;
  water: WaterId;
}
const DEFAULTS: BuoyancyParams = { path: 0, v: 3, rho: 2700, water: 'fresh' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isWater = (value: unknown): value is WaterId => typeof value === 'string' && Object.hasOwn(WATERS, value);
const settle = (value: number, { min, max, step }: NumberRange): number =>
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, yanlış tip hata verir. */
export function parseBuoyancyParams(params: SimParams): BuoyancyParams {
  const number = (id: NumberId): number => {
    const value = params[id] ?? DEFAULTS[id];
    if (isFiniteNumber(value)) return value;
    throw new TypeError(`buoyancy: "${id}" sonlu bir sayı olmalı (gelen: ${JSON.stringify(value)})`);
  };
  const water = params.water ?? DEFAULTS.water;
  if (!isWater(water)) throw new TypeError(`buoyancy: bilinmeyen su: ${JSON.stringify(water)}`);
  return { path: number('path'), v: number('v'), rho: number('rho'), water };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): BuoyancyParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  const next = (id: NumberId): number => settle(isFiniteNumber(patch[id]) ? patch[id] : base[id], BUOYANCY_RANGES[id]);
  return { path: next('path'), v: next('v'), rho: next('rho'), water: isWater(patch.water) ? patch.water : base.water };
}

export const solveBuoyancy = ({ path, v, rho, water }: BuoyancyParams): TankState =>
  solveTank({ volume: v / 1000, density: rho, fluid: WATERS[water], path });

/** Cismin nerede olduğu, yalnızca yoldan: kaydırıcı ekran okuyucuya yüzde yerine bunu söyler. */
export function placeText(path: number): string {
  if (path <= 0) return 'cisim sandalda';
  if (path >= PATH.end) return 'cisim suya bırakılmış';
  if (path <= PATH.load) return 'cisim sandalda, ip geriliyor';
  return path <= PATH.touch ? 'cisim ipte, suyun dışında' : 'cisim ipte, suya iniyor';
}

const litres = (label: string, symbol: string): QuantityMeta => ({ kind: 'number', label, symbol, unit: 'L', digits: 2, trimZeros: true });
const newtons = (label: string, symbol: string): QuantityMeta => ({ kind: 'number', label, symbol, unit: 'N', digits: 1 });
const flag = (label: string): QuantityMeta => ({ kind: 'flag', label, symbol: '' });

export const buoyancySim: SimDefinition = {
  key: 'buoyancy',
  params: [
    {
      id: 'path',
      kind: 'number',
      label: 'Cismi sandaldan suya indir',
      symbol: '',
      unit: '%',
      digits: 0,
      hint: 'Başta cisim sandaldadır, sonda suya bırakılmıştır. Arada vincin ipinde asılıdır.',
      valueText: placeText,
    },
    { id: 'rho', kind: 'number', label: 'Cismin yoğunluğu', symbol: 'ρ_c', unit: 'kg/m³', digits: 0 },
    { id: 'v', kind: 'number', label: 'Cismin hacmi', symbol: 'V', unit: 'L', digits: 1 },
    {
      id: 'water',
      kind: 'choice',
      label: 'Suyun yoğunluğu ρ',
      symbol: '',
      options: [
        { value: 'fresh', label: 'Tatlı su' },
        { value: 'sea', label: 'Deniz suyu' },
      ],
      hint: tieUnits(`Tatlı su ${WATERS.fresh}, deniz suyu ${WATERS.sea} kg/m³.`),
    },
  ],
  quantities: {
    path: { kind: 'number', label: 'Cismin sandaldan suya yolu', symbol: '', unit: '%', digits: 0 },
    rho: { kind: 'number', label: 'Cismin yoğunluğu', symbol: 'ρ_c', unit: 'kg/m³', digits: 0 },
    v: litres('Cismin hacmi', 'V'),
    fluid: { kind: 'number', label: 'Suyun yoğunluğu', symbol: 'ρ', unit: 'kg/m³', digits: 0 },
    mass: { kind: 'number', label: 'Cismin kütlesi', symbol: 'm', unit: 'kg', digits: 2, trimZeros: true },
    weight: newtons('Ağırlık', 'W'),
    submerged: litres('Batan hacim', 'V_b'),
    buoyancy: newtons('Kaldırma kuvveti', 'F_k'),
    /** Ağırlığın, kaldırmanın taşımadığı kısmı: ip ya da kabın tabanı taşır */
    rest: newtons('Kalan', 'W − F_k'),
    /** Cisim sandalda değilken kendi hacminin batan payı; sandaldayken gerçek bir okuması yoktur */
    ratio: { kind: 'number', label: 'Batan oran', symbol: 'V_b/V', digits: 2 },
    liftRatio: { kind: 'number', label: 'Kaldırmanın ağırlığa oranı', symbol: 'F_k/W', digits: 2 },
    inBoat: litres('Sandaldayken batırdığı hacim', ''),
    inWater: litres('Suya bırakılınca batan hacmi', ''),
    /** Su, cismin sandalda durduğu ana göre bu kadar alçaktadır; hiçbir durumda yükselmez */
    drop: { kind: 'number', label: 'Suyun alçalması', symbol: '', unit: 'mm', digits: 0 },
    boat: { kind: 'number', label: 'Boş sandalın kütlesi', symbol: '', unit: 'kg', digits: 1 },
    side: { kind: 'number', label: 'Kabın taban kenarı', symbol: '', unit: 'cm', digits: 0 },
    released: flag('Cisim suya bırakılmış'),
    sunk: flag('Cisim dipte'),
    /** İpte, suya tam batmış, dibe değmemiş */
    hanging: flag('Cisim ipte, tamamen suda'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'path' || id === 'v' || id === 'rho') return BUOYANCY_RANGES[id];
    throw new Error(`buoyancy: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const known = parseBuoyancyParams(params);
    const s = solveBuoyancy(known);
    const volume = known.v / 1000;
    const clean = (value: number): number => Math.round(value * 1e9) / 1e9;
    return {
      path: known.path,
      rho: known.rho,
      v: known.v,
      fluid: WATERS[known.water],
      mass: s.mass,
      weight: s.weight,
      submerged: s.submerged * 1000,
      buoyancy: s.buoyancy,
      rest: s.rope + s.floor,
      ratio: s.holder === 'boat' ? Number.NaN : clean(s.bodyShare / volume),
      // Yarısı tam 0,5 çıksın: eşik görevde aranır, kayan nokta artığı onu bir yana itmemeli.
      liftRatio: clean(s.submerged / s.inBoat),
      inBoat: s.inBoat * 1000,
      inWater: s.inWater * 1000,
      drop: (s.start - s.level) * 1000,
      boat: BOAT.mass,
      side: TANK.side * 100,
      released: s.holder === 'free',
      sunk: s.holder === 'free' && s.sinks,
      hanging: s.holder === 'rope' && s.bodyShare === volume,
    };
  },
};

/** Tablonun, tuvalin ve özetin ortak yazımı: sayı yoksa tek tire. */
export function buoyancyText(q: SimQuantities, id: string): string {
  const value = q[id];
  return typeof value === 'number' && !Number.isFinite(value) ? '—' : formatById(buoyancySim, q, id);
}
