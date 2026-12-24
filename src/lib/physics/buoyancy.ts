import { G } from './constants';

/**
 * Su kabında yüzen oyuncak sandal ve sandaldan suya indirilen cisim (saf, SI birimleri). Her parçanın sayfaya dik boyu
 * kabınki kadardır: çizimdeki alanlar bu yüzden hacimle orantılıdır. Cisim kare kesitlidir, düz yüzer.
 *
 * Kaldırma her yerde aynı bağıntıdır, F_k = ρ·g·V_b. V_b cismin yüzünden suyun altında kalan hacimdir: cisim
 * sandaldayken sandalın onun için fazladan batan kısmı, sudayken cismin kendi batan kısmı. Boş sandalın payı sabittir ve
 * hiçbir farka girmez.
 */
/** Suyun yoğunluğu [kg/m³]; tatlı su sitenin öbür sayfalarındaki gibi yuvarlaktır */
export const WATERS = { fresh: 1000, sea: 1025 } as const;
export type WaterId = keyof typeof WATERS;

/** Kap: kare tabanının kenarı ve boş sandal yüzerken suyun derinliği [m] */
export const TANK = { side: 0.4, calm: 0.13 } as const;
/** Sandal: kütlesi [kg], tabanının genişliği, iki yanının eğimi, yüksekliği ve tabanının kalınlığı [m] */
export const BOAT = { mass: 1.5, bottom: 0.2, flare: 1 / 6, height: 0.17, plank: 0.008 } as const;
/** Cismin sandalın kenarını aştığı en az yükseklik [m] */
const CLEARANCE = 0.01;

/**
 * Yolun durakları [%]. Vinç önce sandaldaki cismin ağırlığını alır (`load`), onu sandalın kenarından yukarı çeker (`lift`),
 * suyun üstüne taşır (`over`), yüzeye değdirir (`touch`), sonra suya indirir ve yolun sonunda bırakır.
 */
export const PATH = { load: 15, lift: 30, over: 45, touch: 60, end: 100 } as const;

export interface TankInput {
  /** Cismin hacmi [m³] ve yoğunluğu [kg/m³] */
  volume: number;
  density: number;
  /** Suyun yoğunluğu [kg/m³] */
  fluid: number;
  /** Cismin sandaldan suya yolu [%]: 0 sandalda, 100 suya bırakılmış */
  path: number;
}

/** Cismi kim taşıyor: `boat` sandal (ip gevşek ya da gerilirken), `rope` vinç, `free` su ve gerekirse kabın tabanı */
export type Holder = 'boat' | 'rope' | 'free';

export interface TankState {
  holder: Holder;
  /** Kütle [kg] ve ağırlık [N] */
  mass: number;
  weight: number;
  /** Cismin yüzünden batan hacim [m³]: sandalın fazladan batan kısmı ve cismin kendi batan kısmı */
  boatShare: number;
  bodyShare: number;
  submerged: number;
  /** Suyun cisim için verdiği kaldırma [N] */
  buoyancy: number;
  /** Ağırlığın geri kalanı [N]: ipin çektiği ve kabın tabanının ittiği */
  rope: number;
  floor: number;
  /** Suyun derinliği [m]: şimdi ve cisim bütün ağırlığıyla sandaldayken */
  level: number;
  start: number;
  /** Aynı cismin iki yerde batırdığı hacim [m³]: sandaldayken ve suya bırakılınca */
  inBoat: number;
  inWater: number;
  /** Bırakılınca dibe çöker mi? */
  sinks: boolean;
  /** Cismin kenarı, alt yüzünün kabın tabanından yüksekliği [m] ve sandaldan suya yatay yolu (0-1) */
  side: number;
  bottom: number;
  across: number;
  /** Sandalın alt yüzünün kabın tabanından yüksekliği, batışı ve boşken batışı [m] */
  hull: { bottom: number; draft: number; empty: number };
}

/** Kaldırma kuvveti [N]: batan hacim kadar sıvının ağırlığı */
export const buoyantForce = (fluid: number, submerged: number): number => fluid * G * submerged;

/** Sandalın batışı [m]: iki yanı eğik kesitin alanı (w·d + e·d²), kabın kenarıyla çarpılınca batan hacmi verir. */
export function draftOf(submerged: number): number {
  const area = submerged / TANK.side;
  return (Math.sqrt(BOAT.bottom ** 2 + 4 * BOAT.flare * area) - BOAT.bottom) / (2 * BOAT.flare);
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const between = (from: number, to: number, share: number): number => from + (to - from) * share;

export function solveTank({ volume, density, fluid, path }: TankInput): TankState {
  if (![volume, density, fluid].every((value) => Number.isFinite(value) && value > 0)) throw new RangeError('buoyancy: hacim ve yoğunluklar artı olmalı');
  if (!(path >= 0 && path <= PATH.end)) throw new RangeError(`buoyancy: yol 0 ile ${PATH.end} arasında olmalı (gelen: ${path})`);
  const area = TANK.side ** 2;
  const mass = density * volume;
  const weight = mass * G;
  const inBoat = mass / fluid;
  const sinks = density > fluid;
  const inWater = sinks ? volume : inBoat;
  const side = Math.sqrt(volume / TANK.side);
  const levelAt = (displaced: number): number => TANK.calm + displaced / area;
  const own = BOAT.mass / fluid;
  const empty = draftOf(own);

  /** Yolun iki durağı arasındaki payı (0-1) */
  const leg = (from: number, to: number): number => clamp((path - from) / (to - from), 0, 1);
  const holder: Holder = path <= PATH.load ? 'boat' : path < PATH.end ? 'rope' : 'free';
  const boatShare = holder === 'boat' ? inBoat * (1 - leg(0, PATH.load)) : 0;
  const draft = draftOf(own + boatShare);

  // Cisim suya girdikçe su yükselir: yüzeye göre derinliği, alt yüzünün indiği yoldan hızlı artar.
  const rise = 1 - side / TANK.side;
  const rest = sinks ? 0 : TANK.calm - (inWater / (side * TANK.side)) * rise;
  const deck = TANK.calm - empty + BOAT.plank;
  const clear = TANK.calm - empty + BOAT.height + CLEARANCE;
  const bottom =
    holder === 'boat'
      ? levelAt(boatShare) - draft + BOAT.plank
      : path <= PATH.touch
        ? between(between(deck, clear, leg(PATH.load, PATH.lift)), TANK.calm, leg(PATH.over, PATH.touch))
        : between(TANK.calm, rest, leg(PATH.touch, PATH.end));
  const depth = clamp((TANK.calm - bottom) / rise, 0, side);
  const bodyShare = holder === 'boat' ? 0 : holder === 'free' ? inWater : Math.min(inWater, depth === side ? volume : depth * side * TANK.side);

  const submerged = boatShare + bodyShare;
  const buoyancy = buoyantForce(fluid, submerged);
  const left = submerged === inBoat ? 0 : weight - buoyancy;
  const level = levelAt(submerged);
  return {
    holder,
    mass,
    weight,
    boatShare,
    bodyShare,
    submerged,
    buoyancy,
    rope: holder === 'free' ? 0 : left,
    floor: holder === 'free' ? left : 0,
    level,
    start: levelAt(inBoat),
    inBoat,
    inWater,
    sinks,
    side,
    bottom,
    across: leg(PATH.lift, PATH.over),
    hull: { bottom: level - draft, draft, empty },
  };
}
