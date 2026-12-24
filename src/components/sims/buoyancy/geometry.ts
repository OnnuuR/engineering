import { BOAT, PATH, TANK, type TankState } from '@/lib/physics/buoyancy';
import { BUOYANCY_RANGES, solveBuoyancy, type BuoyancyParams } from '@/lib/sim/buoyancy.sim';
import { COMPACT_STAGE_BELOW } from '../stage';
import type { Box } from '../shared/canvas';

/**
 * Sahnenin saf yerleşimi. Kap, sandal, cisim ve iki ölçü kabı aynı ölçektedir ve hepsinin sayfaya dik boyu aynıdır: çizilen
 * alan hacimle orantılıdır. Uzunluğun da kuvvetin de ölçeği sabittir, hiçbir kontrolle değişmez.
 */
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Uzunluk ölçeği [px/m] ve kuvvet ölçeği [px/N] */
  scale: number;
  force: number;
  /** Kabın iki duvarı ve tabanı */
  tank: { left: number; right: number; floor: number };
  /** Vincin kirişi: üstündeki satır durumun yazısınındır */
  beam: number;
  /** İki ölçü kabının sol kenarları, genişliği ve alabildikleri 12 L'nin boyu [px] */
  cups: { left: readonly [number, number]; width: number; height: number };
}

/** Sandalın ve suya inen cismin kabın sol duvarından uzaklığı [m] */
const PLACES = { boat: 0.138, water: 0.336 } as const;
/** Bütün aralıkta: en ağır cisim [N], batırdığı hacim [m³] ve sandalı aşarken en yüksek noktası [m] */
const HEAVIEST = solveBuoyancy({ path: 0, v: BUOYANCY_RANGES.v.max, rho: BUOYANCY_RANGES.rho.max, water: 'fresh' });
const HIGHEST = solveBuoyancy({ path: PATH.lift, v: BUOYANCY_RANGES.v.max, rho: BUOYANCY_RANGES.rho.max, water: 'fresh' });
const TOP = HIGHEST.bottom + HIGHEST.side;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : width >= 760 ? 15 : 13;
  const ruler = compact ? 25 : 46;
  const beam = font + 16;
  const longest = height * 0.27;
  const cup = compact ? 0.075 : 0.1;
  // Ölçü kapları telefonda bitişiktir; geniş ekranda kalan yeri iki eşit sütunda paylaşır.
  const [gap, apart] = [compact ? 9 : 34, compact ? 7 : 0];
  const across = compact ? (width - ruler - gap - apart - 5) / (TANK.side + 2 * cup) : (width - ruler - gap - 200) / TANK.side;
  // En ağır cisim dipteyken okunun ucu tabanın altına iner; orada bir satır yazıya da yer kalır.
  const below = (scale: number): number => longest - (HEAVIEST.side / 2) * scale + font + 9;
  const upright = (height - beam - 12 - longest - font - 9) / (TOP - HEAVIEST.side / 2);
  const scale = Math.min(across, upright);
  const side = TANK.side * scale;
  const column = compact ? cup * scale + apart : Math.min(170, (width - ruler - gap - side) / 2);
  const spare = compact ? 0 : (width - ruler - side - gap - 2 * column) / 2;
  const left = ruler + spare;
  const cups = left + side + gap;
  const inset = compact ? 0 : (column - cup * scale) / 2;
  return {
    width,
    height,
    compact,
    font,
    scale,
    force: longest / HEAVIEST.weight,
    tank: { left, right: left + side, floor: Math.round(height - below(scale)) },
    beam,
    cups: { left: [cups + inset, cups + column + inset], width: cup * scale, height: (HEAVIEST.inBoat / TANK.side / cup) * scale },
  };
}

/** Kabın sol duvarından uzaklık ve tabandan yükseklik [m], tuvalde [px] */
export const pixelX = ({ tank, scale }: Layout, x: number): number => tank.left + x * scale;
export const pixelY = ({ tank, scale }: Layout, y: number): number => tank.floor - y * scale;
/** Hacmin ölçü kabındaki yüksekliği [px] */
export const cupLevel = ({ cups, scale }: Layout, volume: number): number => ((volume / TANK.side) * scale ** 2) / cups.width;

export interface Arrow {
  tail: Pixel;
  tip: Pixel;
}

/** Sahnenin çizdiği durum: fizik modelden, yazılar tablonun metniyle aynı */
export interface SceneState extends TankState {
  rho: number;
  path: number;
  locked: boolean;
  texts: { header: string; weight: string; buoyancy: string; rest: string; cups: readonly [string, string] };
}

export const sceneOf = (params: BuoyancyParams, locked: boolean, texts: SceneState['texts']): SceneState => ({
  ...solveBuoyancy(params),
  rho: params.rho,
  path: params.path,
  locked,
  texts,
});

/** Cismin kutusu [px] */
export function bodyBox(l: Layout, s: SceneState): Box {
  const middle = pixelX(l, PLACES.boat + (PLACES.water - PLACES.boat) * s.across);
  const half = (s.side / 2) * l.scale;
  return { left: middle - half, right: middle + half, top: pixelY(l, s.bottom + s.side), bottom: pixelY(l, s.bottom) };
}

/** Sandalın, alt yüzünden `low` ile `high` [m] arasında kalan dilimi: sol alttan başlayıp saat yönünde dört köşe */
export function hullSlice(l: Layout, { hull }: SceneState, low: number, high: number): Pixel[] {
  const corner = (rise: number, way: 1 | -1): Pixel => [pixelX(l, PLACES.boat + way * (BOAT.bottom / 2 + BOAT.flare * rise)), pixelY(l, hull.bottom + rise)];
  return [corner(low, -1), corner(high, -1), corner(high, 1), corner(low, 1)];
}

/** İki ok yan yana durur ki biri öbürünün üstüne binmesin. */
const APART = 7;

/**
 * İki kuvvetin okları, aynı sabit ölçekte. Ağırlık cismin ortasından aşağı iner. Kaldırma, onu veren su nereyi itiyorsa
 * oradadır: cisim sandaldayken sandalın altını, sudayken cismin kendisini iter. Kuvvet sıfırsa ok yoktur.
 */
export function arrowsOf(l: Layout, s: SceneState): { weight: Arrow; buoyancy: Arrow | null } {
  const box = bodyBox(l, s);
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const reach = s.buoyancy * l.force;
  const lift = (tail: number): Arrow => ({ tail: [x + APART, tail], tip: [x + APART, tail - reach] });
  return {
    weight: { tail: [x - APART, y], tip: [x - APART, y + s.weight * l.force] },
    buoyancy: s.buoyancy <= 0 ? null : lift(s.holder === 'boat' ? pixelY(l, s.hull.bottom) + 2 + reach : y),
  };
}

/** Vincin ipi: kirişten cismin üstüne; cisim yükünü henüz ya da artık vermiyorsa ip yoktur. */
export function ropeOf(l: Layout, s: SceneState): Arrow | null {
  if (s.path === 0 || s.holder === 'free') return null;
  const box = bodyBox(l, s);
  const x = (box.left + box.right) / 2;
  return { tail: [x, box.top], tip: [x, l.beam] };
}
