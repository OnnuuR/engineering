import { peakTime, settlingTime, stepAt, type SecondOrder } from '@/lib/physics/secondorder';
import { STRING_HEIGHT, TARGET_HEIGHT } from '@/lib/sim/secondorder.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: gökyüzünde drone'un izi, yatayda zaman. İki eksen de sabittir (en büyük tepe 1,73 m) ve
 * düşey eksen kalkış yüksekliğinden başlar.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Pixel = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  /** Yazı boyu [px] */
  font: number;
  plot: Rect;
  /** Drone'un yarı genişliği ve yarı yüksekliği [px]; ortası izin üstündedir */
  drone: { half: number; tall: number };
  /** Eksenin altındaki üç yazı satırının ortası */
  rows: { settling: number; seconds: number; name: number };
}

export const HEIGHT_AXIS = { max: 1.8, ticks: [0, 0.5, 1.5] } as const;
export const TIME_AXIS = { max: 8, ticks: [0, 2, 4, 6, 8] } as const;
/** Soluk karşılaştırma izinin doğal açısal frekansı: sayfanın açılışındaki değer [rad/s] */
export const GHOST_OMEGA = 1;
/** İzin örnekleri arasındaki süre [s]: en hızlı salınımda da dönem başına yüz nokta */
const SAMPLE = 0.02;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const x = compact ? 56 : 66;
  const drone = compact ? { half: 13, tall: 6 } : { half: 17, tall: 8 };
  const head = 2 * font + 6;
  const foot = 3 * font + 24;
  const plot: Rect = { x, y: head, w: width - x - drone.half - 4, h: height - head - foot };
  const settling = plot.y + plot.h + 7 + font / 2;
  const seconds = settling + font + 5;
  return { width, height, font, plot, drone, rows: { settling, seconds, name: seconds + font + 3 } };
}

export const timeX = (l: Layout, seconds: number): number => l.plot.x + (l.plot.w * seconds) / TIME_AXIS.max;
export const heightY = (l: Layout, metres: number): number => l.plot.y + l.plot.h * (1 - metres / HEIGHT_AXIS.max);

const at = (l: Layout, system: SecondOrder, time: number): Pixel => [timeX(l, time), heightY(l, TARGET_HEIGHT * stepAt(system, time))];

/** Drone'un izi, kalkıştan eksenin sonuna */
export const traceOf = (l: Layout, system: SecondOrder): Pixel[] =>
  Array.from({ length: Math.round(TIME_AXIS.max / SAMPLE) + 1 }, (_, i) => at(l, system, i * SAMPLE));

/** İzin tepesi; tepe yoksa (ζ ≥ 1) ya da eksenin dışındaysa `null`. */
export function peakOf(l: Layout, system: SecondOrder): Pixel | null {
  const time = peakTime(system);
  return time === null || time > TIME_AXIS.max ? null : at(l, system, time);
}

/** Oturma bayrağının yeri; süre eksenin dışındaysa `null`. */
export function settlingX(l: Layout, system: SecondOrder): number | null {
  const time = settlingTime(system);
  return time > TIME_AXIS.max ? null : timeX(l, time);
}

/** İzin ipin üstünde kalan parçaları. Her parça ip çizgisinde başlar; iz inerken de orada biter. */
export function capsOf(l: Layout, trace: readonly Pixel[]): Pixel[][] {
  const string = heightY(l, STRING_HEIGHT);
  const caps: Pixel[][] = [];
  trace.forEach(([x, y], i) => {
    const before = trace[i - 1];
    if (before && y < string !== before[1] < string) {
      const cross: Pixel = [before[0] + ((x - before[0]) * (string - before[1])) / (y - before[1]), string];
      if (y < string) caps.push([cross]);
      else caps.at(-1)?.push(cross);
    }
    if (y < string) caps.at(-1)?.push([x, y]);
  });
  return caps;
}
