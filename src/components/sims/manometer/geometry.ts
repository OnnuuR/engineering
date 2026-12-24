import { bendOf, type ManometerLiquid } from '@/lib/physics/manometer';
import { MANOMETER_RANGES, TUBE, readingAt, solveLevels, type ManometerParams } from '@/lib/sim/manometer.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Boru milimetreyle tarif edilir: başlangıç noktası açık kolun dibi, x sağa, y yukarı. Ekrana tek
 * bir ölçekle geçer; ölçek hiçbir kontrolle değişmez. Yalnızca borunun kalınlığı ile dalgıç ölçekli değildir.
 */
export type Point = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Ölçek [px/mm] */
  scale: number;
  /** Açık kolun dibi [px] */
  pivot: Point;
  /** Borunun iç genişliği ve çeperinin kalınlığı [px] */
  bore: number;
  wall: number;
  tank: Box;
  /** Dalgıcın göstergesi */
  panel: Box;
}

const SPACING = 2 * TUBE.bend;
const RAD = Math.PI / 180;
/** En yatık kolda, sol kolun ekseninden açık kolun ucuna yatay uzaklık [mm] */
const REACH = SPACING + TUBE.arm * Math.cos(MANOMETER_RANGES.tilt.min * RAD);

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [font, bore, wall, strip, edge] = compact ? [11, 18, 2, 46, 6] : [13, 24, 2, 58, 16];
  const half = bore / 2 + wall;
  const mouth = edge + strip + (compact ? 8 : 12);
  const foot = half + (compact ? 13 : 18);
  // Sol kolun solunda çizginin sol ucundaki basınç yazar; genişte göstergenin de yeri vardır.
  const room = compact ? 72 : 230;
  const scale = Math.min((width - room - edge - 4) / REACH, (height - mouth - foot) / (TUBE.arm + TUBE.bend));
  const left = width - edge - 4 - REACH * scale;
  const tankHalf = compact ? 52 : 76;
  return {
    width,
    height,
    compact,
    font,
    scale,
    pivot: [left + SPACING * scale, mouth + TUBE.arm * scale],
    bore,
    wall,
    tank: { left: left - tankHalf, right: left + tankHalf, top: edge, bottom: edge + strip },
    panel: compact
      ? { left: left + tankHalf + 8, right: width - edge, top: edge, bottom: edge + strip }
      : { left: edge, right: Math.min(left - 100, edge + 230), top: height * 0.34, bottom: height * 0.34 + 118 },
  };
}

export const toPixel = ({ pivot, scale }: Layout, [x, y]: Point): Point => [pivot[0] + x * scale, pivot[1] - y * scale];
/** Bir yüksekliğin [mm] ekrandaki yeri */
export const heightY = ({ pivot, scale }: Layout, height: number): number => pivot[1] - height * scale;

/** Boru ekseninin üç parçası [mm]: sol kolun düz kısmı, iki kola teğet dirsek yayı, açık kol */
function partsOf(tilt: number) {
  const angle = tilt * RAD;
  const { centre } = bendOf(angle, TUBE.bend);
  return { angle, centre, straight: TUBE.arm - centre, arc: TUBE.bend * (Math.PI / 2 + angle) };
}

/** Eksende sol kolun ağzından `s` mm yürüyünce varılan nokta */
export function axisPoint(tilt: number, s: number): Point {
  const { angle, centre, straight, arc } = partsOf(tilt);
  if (s <= straight) return [-SPACING, TUBE.arm - s];
  if (s < straight + arc) {
    const turn = Math.PI + (s - straight) / TUBE.bend;
    return [TUBE.bend * (Math.cos(turn) - 1), centre + TUBE.bend * Math.sin(turn)];
  }
  const along = s - straight - arc - centre;
  return [along * Math.cos(angle), along * Math.sin(angle)];
}
/** Sol yandaki `height` yüksekliğinin eksendeki yeri; alçak düzeyler dirseğin yayına düşebilir. */
export function leftStation(tilt: number, height: number): number {
  const { centre, straight } = partsOf(tilt);
  return height >= centre ? TUBE.arm - height : straight + TUBE.bend * Math.asin((centre - height) / TUBE.bend);
}
/** Açık kolda, kolun dibinden `along` mm ötedeki yer */
export function rightStation(tilt: number, along: number): number {
  const { centre, straight, arc } = partsOf(tilt);
  return straight + arc + centre + along;
}

/** Eksenin iki yer arasındaki parçası [px]; yayda on iki parçaya bölünür. */
export function axisPath(l: Layout, tilt: number, from: number, to: number): Point[] {
  const { straight, arc } = partsOf(tilt);
  const joints = Array.from({ length: 13 }, (_, i) => straight + (arc * i) / 12).filter((s) => s > from && s < to);
  return [from, ...joints, to].map((s) => toPixel(l, axisPoint(tilt, s)));
}

export interface SceneTexts {
  p: string;
  level: string;
  h: string;
  length: string;
  tilt: string;
}

export interface SceneState {
  params: ManometerParams;
  locked: boolean;
  spills: boolean;
  /** Yüzeylerin ve yatay çizginin eksendeki yerleri [mm] */
  at: { leftSurface: number; rightSurface: number; leftEnd: number; rightEnd: number };
  /** Alçak ve yüksek yüzeyin yüksekliği [mm]; çizgi alçağın düzeyindedir. */
  low: number;
  high: number;
  /** Yüksek yüzeyin düzeyi açık kolun ağzından alçakta: L kol boyunca ölçülebilir */
  readable: boolean;
  texts: SceneTexts;
}

export function sceneOf(params: ManometerParams, q: SimQuantities, locked: boolean, texts: SceneTexts): SceneState {
  const { left, right, along } = solveLevels(params);
  const [low, high] = [Math.min(left, right) * 1000, Math.max(left, right) * 1000];
  const slope = Math.sin(params.tilt * RAD);
  return {
    params,
    locked,
    spills: q.spills === true,
    at: {
      leftSurface: leftStation(params.tilt, left * 1000),
      rightSurface: rightStation(params.tilt, along * 1000),
      leftEnd: leftStation(params.tilt, low),
      rightEnd: rightStation(params.tilt, low / slope),
    },
    low,
    high,
    readable: Number.isFinite(q.len),
    texts,
  };
}

/** Eksenin `s` yerinde dalgıcın göstergesi [kPa]: gazda gazınki, sıvıda bulunduğu yüksekliğinki, sağdaki yüzeyde sıfır */
export function gaugeAt({ params, at }: SceneState, s: number): number {
  if (s <= at.leftSurface) return params.p;
  return s >= at.rightSurface ? 0 : readingAt(params, axisPoint(params.tilt, s)[1]);
}

/** Bir düşey ölçünün yeri: çubuğun x'i, iki ucu ve yüksek yüzeyden çubuğa uzanan hiza çizgisi [px] */
export interface HeightMark {
  x: number;
  top: number;
  bottom: number;
  /** Hiza çizgisinin yüzeydeki ucu */
  from: number;
}

/**
 * h ölçüsü. Sağdaki yüzey yukarıdayken çubuk onun altındadır: yatık kolda L, h ve çubuğun dibine uzanan hiza çizgisi bir dik
 * üçgen kurar. Dik kolda borunun dışına kayar. Soldaki yüzey yukarıdayken çubuk yatık kolda iki kolun arasında, dikte yine
 * sağdadır.
 */
export function heightMark(l: Layout, s: SceneState): HeightMark | null {
  const { p, tilt } = s.params;
  if (p === 0) return null;
  const half = l.bore / 2 + l.wall;
  const angle = tilt * RAD;
  const beside = half / Math.sin(angle) + (l.compact ? 9 : 14);
  const [top, bottom] = [heightY(l, s.high), heightY(l, s.low)];
  const left = l.pivot[0] - SPACING * l.scale;
  if (p > 0) {
    const [surface] = toPixel(l, axisPoint(tilt, s.at.rightSurface));
    return { x: surface + (tilt > 45 ? beside : 3), top, bottom, from: surface };
  }
  if (tilt <= 55) return { x: left + half + (l.compact ? 9 : 14), top, bottom, from: left };
  const highest = Math.min(s.high / Math.sin(angle), TUBE.arm);
  return { x: toPixel(l, axisPoint(tilt, rightStation(tilt, highest)))[0] + beside, top, bottom, from: left };
}

/** L ölçüsünün yeri: açık kola koşut, üstünde; kol dikse (L = h) ya da ölçülemiyorsa yoktur. Uçları [px] */
export function lengthMark(l: Layout, s: SceneState): [Point, Point] | null {
  const { p, tilt } = s.params;
  const angle = tilt * RAD;
  const slope = Math.sin(angle);
  if (p === 0 || tilt === MANOMETER_RANGES.tilt.max || !s.readable) return null;
  const off = l.bore / 2 + l.wall + (l.compact ? 6 : 9);
  const at = (height: number): Point => {
    const [x, y] = toPixel(l, axisPoint(tilt, rightStation(tilt, height / slope)));
    return [x - off * slope, y - off * Math.cos(angle)];
  };
  return [at(s.low), at(s.high)];
}
/** L'nin oku çizilir mi: 12 pikselden kısa ok okunmaz, o zaman yalnızca yazısı kalır. */
export const drawsLength = ([[ax, ay], [bx, by]]: [Point, Point]): boolean => Math.hypot(bx - ax, by - ay) >= 12;

/**
 * Eğim açısının yeri: köşesi açık kolun alt çeperinde, kolun dibinin hizasındadır; oradan sağa yatay bir çizgi ve çepere
 * uzanan bir yay çizilir. Dik kolda yoktur.
 */
export function angleMark({ pivot, bore, wall, compact }: Layout, tilt: number): { base: [Point, Point]; arc: Point[] } | null {
  if (tilt === MANOMETER_RANGES.tilt.max) return null;
  const [half, radius] = [bore / 2 + wall, compact ? 24 : 32];
  const [x, y] = [pivot[0] + half * Math.sin(tilt * RAD), pivot[1] + half * Math.cos(tilt * RAD)];
  const arc = Array.from({ length: 13 }, (_, i): Point => [x + radius * Math.cos((tilt * RAD * i) / 12), y - radius * Math.sin((tilt * RAD * i) / 12)]);
  return { base: [[x, y], [x + radius + 6, y]], arc };
}

/** Sıvıların düz renkleri; suyunki temadan gelir (`--c-static`), lejant öbür ikisini stilinde yineler. */
export const LIQUID_COLOR: Readonly<Record<Exclude<ManometerLiquid, 'water'>, string>> = { oil: '#d8a13a', mercury: '#9ba8bd' };
