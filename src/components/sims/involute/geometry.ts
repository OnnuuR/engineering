import { MODULE, contactsAt, flankStarts, gearOutline, involutePoint, pitchDistance, pointOnLine, type GearPair, type Point } from '@/lib/physics/involute';
import { LARGEST } from '@/lib/sim/involute.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. İki pencere aynı düzeni iki sabit ölçekte gösterir: `whole` dişlilerin bütünü, `close`
 * yuvarlanma noktasının çevresi. Ölçekler en büyük çiftten gelir ve hiçbir kontrolle değişmez.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  whole: Rect;
  close: Rect;
  /** px/mm */
  wholeScale: number;
  closeScale: number;
}

/** Yakın pencerenin gösterdiği yükseklik [mm]: en uzun değme yolu (20,3 mm) ve payı */
const CLOSE_SPAN = 27;
/** En büyük çiftin kapladığı en ve boy [mm] */
const WHOLE_WIDTH = MODULE * (LARGEST.z1 + LARGEST.z2) + 2 * MODULE + LARGEST.shift;
const WHOLE_HEIGHT = MODULE * LARGEST.z2 + 2 * MODULE;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const row = font + 12;
  const side = 4;
  const wholeBox = compact
    ? { x: side, y: row, w: width - 2 * side, h: Math.round((height - 3 * row) * 0.42) }
    : { x: side, y: row, w: Math.round(width * 0.45), h: height - 2 * row };
  const close: Rect = compact
    ? { x: side, y: wholeBox.y + wholeBox.h + row, w: width - 2 * side, h: height - 3 * row - wholeBox.h }
    : { x: wholeBox.x + wholeBox.w + 16, y: row, w: width - side - (wholeBox.x + wholeBox.w + 16), h: height - 2 * row };
  return {
    width,
    height,
    compact,
    font,
    whole: wholeBox,
    close,
    wholeScale: Math.min(wholeBox.w / WHOLE_WIDTH, wholeBox.h / WHOLE_HEIGHT),
    closeScale: close.h / CLOSE_SPAN,
  };
}

export type Project = (point: Point) => Point;

/** Bütünün penceresi: 1. dişli sapmayla yer değiştirmez, 2. dişli uzaklaşır. */
export function wholeProject(l: Layout, pair: GearPair): Project {
  const [g1, g2] = pair.gears;
  const { whole, wholeScale: k } = l;
  const x0 = whole.x + (whole.w - k * (g1.tip + pair.nominalCenter + g2.tip + LARGEST.shift)) / 2 + k * g1.tip;
  const y0 = whole.y + whole.h / 2;
  return ([x, y]) => [x0 + k * x, y0 + k * y];
}

/** Yakın pencere: ortasında, 1. dişlinin bölüm dairesinin eksenler doğrusunu kestiği yer durur. */
export function closeProject(l: Layout, pair: GearPair): Project {
  const { close, closeScale: k } = l;
  const x0 = close.x + close.w / 2 - k * pair.gears[0].pitch;
  const y0 = close.y + close.h / 2;
  return ([x, y]) => [x0 + k * x, y0 + k * y];
}

/** Bir anın modeli [mm]: iki pencere de bunu çizer. */
export interface Moment {
  /** Değen noktalar */
  contacts: Point[];
  /** İki dişlinin çevresi (yalnızca `teeth` çiziminde kullanılır) */
  outlines: readonly [Point[], Point[]];
  /** İpin düğümleri ve her birinin iki temel daireye göre çizdiği evolventler */
  knots: ReadonlyArray<{ at: Point; curves: readonly [Point[], Point[]] }>;
}

const CURVE_STEPS = 16;

export function momentAt(pair: GearPair, phase: number): Moment {
  const [g1, g2] = pair.gears;
  const first = pair.start + phase * pair.basePitch;
  const [a1, a2] = flankStarts(pair, first);
  const shiftTo = (points: Point[]): Point[] => points.map(([x, y]) => [x + pair.center, y]);
  const knots: Array<Moment['knots'][number]> = [];
  for (let s = first - Math.floor(first / pair.basePitch) * pair.basePitch; s <= pair.tangentLength; s += pair.basePitch) {
    const [b1, b2] = flankStarts(pair, s);
    const curve = (base: number, start: number, length: number) =>
      Array.from({ length: CURVE_STEPS + 1 }, (_, i) => involutePoint(base, start, (length / base) * (i / CURVE_STEPS)));
    knots.push({ at: pointOnLine(pair, s), curves: [curve(g1.base, b1, s), shiftTo(curve(g2.base, b2, pair.tangentLength - s))] });
  }
  return {
    contacts: contactsAt(pair, phase).map((s) => pointOnLine(pair, s)),
    outlines: [gearOutline(g1, a1), shiftTo(gearOutline(g2, a2))],
    knots,
  };
}

/** Kavrama hattının eksenler doğrusunu kestiği yer [mm] */
export const pitchPoint = (pair: GearPair): Point => pointOnLine(pair, pitchDistance(pair));
