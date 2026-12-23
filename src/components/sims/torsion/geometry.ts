import { massWithin, maxShear, shearAt, torqueWithin, twistOf, type Shaft } from '@/lib/physics/torsion';
import { RANGES, shaftOf } from '@/lib/sim/torsion.sim';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Milin kesiti, çıkan göbek, yandan görünüş ve iki çubuk: saf geometri. Ekran koordinatı x sağa, y aşağıdır [px].
 * Kesit, göbek ve milin kalınlığı aynı ölçektedir; ölçekler en büyük mil ve en büyük gerilmeden gelir, durumla değişmez.
 */
export type Point = readonly [number, number];

/** Sayfanın sınırladığı en büyük dış yarıçap ve en büyük göbeğin yarıçapı [mm] */
const RIM = RANGES.d.max / 2;
const CORE = RIM * RANGES.k.max;
/** Izgaradaki en büyük gerilmenin (ince cidarlı 40 mm, 1000 N·m) okunun boyu [mm]: ok, en kalın milin karesinin içinde kalır. */
const LONGEST = 33;
const FULL_SHEAR = maxShear(shaftOf({ k: RANGES.k.max, torque: RANGES.torque.max, d: RANGES.d.min }));
/** En uzun gerilme çubuğu, dolu milinkinin katı olarak */
const LONGEST_BAR = 1 / (1 - torqueWithin(RANGES.k.max));
/** Dönme çizimde bu kat büyütülür. */
export const TWIST_ZOOM = 10;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu ve yazı satırının boyu */
  font: number;
  row: number;
  /** 1 m [px]: kesit, göbek ve milin kalınlığı (milin boyu ölçekli değildir) */
  metre: number;
  /** 1 Pa [px]: kayma okları */
  pascal: number;
  /** Kesitin ve çıkan göbeğin merkezi; `rim` ve `coreRim` en büyüklerinin yarıçapı */
  section: Point;
  core: Point;
  rim: number;
  coreRim: number;
  /** Yandan görünüş: duvar, serbest uç ve eksen */
  side: { left: number; right: number; y: number };
  /** Çubukların sol ucu, dolu milin (%100) yeri, kutularının üstü ve kalınlığı */
  bars: { left: number; solid: number; mass: number; stress: number; thickness: number };
  /** Yazı satırlarının orta çizgisi. Göbeğin iki satırı göbekle birlikte iner çıkar (`labels.ts`). */
  rows: { titles: number; side: number; mass: number; stress: number; solid: number };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 13 : 14;
  const row = font + (compact ? 4 : 5);
  const thickness = compact ? 11 : 14;
  const pad = compact ? 8 : 12;
  /** Tork okunun milden taştığı pay */
  const turn = 7;
  const between = compact ? 14 : 24;
  const [rims, cores] = [2 * RIM, 2 * CORE];
  const barRows = 3 * row + 2 * thickness + 13;

  let mm: number;
  let slack: number;
  let top: number;
  if (compact) {
    const fixed = 6 + row + 5 + (2 * row + 4) + 4 + row + turn + turn + barRows + 6;
    mm = Math.min(width - 2 * pad - between, height - fixed) / (rims + cores);
    slack = Math.max(0, height - fixed - (rims + cores) * mm);
    top = 6;
  } else {
    const fixed = 8 + row + 6 + 12 + barRows + 8;
    const sideWidth = Math.max(140, 0.27 * width);
    mm = Math.min((height - fixed - 2 * turn) / rims, (height - fixed - 2 * row - 4) / cores, (width - 2 * pad - 10 - 2 * between - sideWidth) / (rims + cores));
    slack = Math.max(0, height - fixed - Math.max(rims * mm + 2 * turn, cores * mm + 2 * row + 4));
    top = 8 + slack / 2;
  }
  const [rim, coreRim] = [RIM * mm, CORE * mm];
  const titles = top + row / 2;
  const zone = top + row + (compact ? 5 : 6);
  const zoneHeight = Math.max(2 * rim + (compact ? 0 : 2 * turn), 2 * coreRim + 2 * row + 4);
  const sectionY = zone + (compact ? 0 : turn) + rim;
  // En büyük göbeğin altına iki yazı satırı sığar.
  const coreY = Math.min(sectionY, zone + zoneHeight - 2 * row - 4 - coreRim);

  const block = 2 * rim + between + 2 * coreRim;
  const sectionX = compact ? (width - block) / 2 + rim : width - pad - block + rim;
  const wall = pad + 10;
  const end = compact ? width - pad - 5 : sectionX - rim - between;
  const sideTitle = compact ? zone + zoneHeight + 4 + slack / 2 + row / 2 : titles;
  const sideY = compact ? sideTitle + row / 2 + turn + rim : sectionY;

  const barTop = compact ? sideY + rim + turn + slack / 2 : zone + zoneHeight + 12 + slack / 2;
  const mass = barTop + row + 2;
  const stress = mass + thickness + 6 + row + 2;
  return {
    width,
    height,
    compact,
    font,
    row,
    metre: mm * 1000,
    pascal: (LONGEST * mm) / FULL_SHEAR,
    section: [sectionX, sectionY],
    core: [sectionX + rim + between + coreRim, coreY],
    rim,
    coreRim,
    side: { left: wall, right: end, y: sideY },
    bars: { left: pad, solid: pad + (width - 2 * pad) / LONGEST_BAR, mass, stress, thickness },
    rows: {
      titles,
      side: sideTitle,
      mass: barTop + row / 2,
      stress: mass + thickness + 6 + row / 2,
      solid: stress + thickness + 5 + row / 2,
    },
  };
}

/** Kesitin eşit kalınlıktaki halkaları: içten dışa sınırları, dış yarıçapın katı olarak */
export const RINGS = [0.25, 0.5, 0.75, 1] as const;
/** Halkaların dolu milde taşıdığı tork payı, içten dışa */
export const RING_SHARES = RINGS.map((outer, i) => torqueWithin(outer) - torqueWithin(RINGS[i - 1] ?? 0));

interface ShearArrow {
  /** Merkezden uzaklığı, dış yarıçapın katı */
  at: number;
  from: Point;
  to: Point;
}

/**
 * Kayma okları: dikey çap üstünde, malzemede kalan halka sınırlarında. Kesite dışarıdan bakılır ve tork saat yönünün
 * tersinedir: tepedeki oklar sola, dipteki oklar sağa bakar. Boyları gerilmeyle orantılıdır.
 */
export function shearArrows(l: Layout, shaft: Shaft): ShearArrow[] {
  const [x, y] = l.section;
  return ([-1, 1] as const).flatMap((side) =>
    RINGS.filter((at) => at >= shaft.k - 1e-9).map((at): ShearArrow => {
      const r = (at * shaft.d) / 2;
      const base: Point = [x, y + side * r * l.metre];
      return { at, from: base, to: [x + side * shearAt(shaft, r) * l.pascal, base[1]] };
    }),
  );
}

/** Gerilme dağılımının dış çizgisi: ok uçlarının üstünde olduğu doğru, iç yüzeyden dış yüzeye. */
export function shearProfile(l: Layout, shaft: Shaft, side: -1 | 1): [inner: Point, outer: Point] {
  const at = (r: number): Point => [l.section[0] + side * shearAt(shaft, r) * l.pascal, l.section[1] + side * r * l.metre];
  return [at((shaft.k * shaft.d) / 2), at(shaft.d / 2)];
}

/** Serbest ucun çizimdeki dönmesi [rad] */
const drawnTwist = (shaft: Shaft): number => TWIST_ZOOM * twistOf(shaft);

/**
 * Yüzeye boydan boya çizilmiş çizginin yandan görünüşü. `start` çizginin duvardaki yeri: 0 bakan yüzün ortası, artı
 * aşağı [rad]. Tork bakan yüzü aşağı döndürür. Çizgi yalnızca bakan yüzdeyken görünür.
 */
export function paintLine(l: Layout, shaft: Shaft, start = 0): Point[] {
  const { left, right, y } = l.side;
  const radius = (shaft.d / 2) * l.metre;
  const twist = drawnTwist(shaft);
  return Array.from({ length: 41 }, (_, i) => i / 40)
    .filter((t) => Math.abs(start + twist * t) <= Math.PI / 2)
    .map((t): Point => [left + t * (right - left), y + radius * Math.sin(start + twist * t)]);
}

/** Aynı çizginin serbest uçtaki ucu, kesitte: baştaki yeri solda (yandan bakılan yüz), tork onu saat yönünün tersine götürür. */
export function endMark(l: Layout, shaft: Shaft, r: number): Point {
  const twist = drawnTwist(shaft);
  return [l.section[0] - r * l.metre * Math.cos(twist), l.section[1] + r * l.metre * Math.sin(twist)];
}

/** Milin serbest ucunu saran tork oku: bakan yüzde yukarıdan aşağı iner, son noktası okun ucudur. */
export function torqueArc(l: Layout, shaft: Shaft): Point[] {
  const { right, y } = l.side;
  const radius = (shaft.d / 2) * l.metre + 5;
  return Array.from({ length: 23 }, (_, i) => ((-80 + 6.5 * i) * Math.PI) / 180).map((angle): Point => [right - 13 * Math.cos(angle), y + radius * Math.sin(angle)]);
}

/** Çubuklar: dolu milinkine (%100) göre kalan kütle ve en büyük gerilme. Tork yokken gerilme çubuğu yoktur. */
export function barsOf(l: Layout, shaft: Shaft): { mass: Box; stress: Box | null } {
  const { left, solid, thickness } = l.bars;
  const bar = (top: number, ratio: number): Box => ({ left, right: left + ratio * (solid - left), top, bottom: top + thickness });
  return { mass: bar(l.bars.mass, 1 - massWithin(shaft.k)), stress: shaft.torque > 0 ? bar(l.bars.stress, maxShear(shaft) / maxShear({ ...shaft, k: 0 })) : null };
}
