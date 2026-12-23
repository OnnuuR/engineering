import { DT, HORIZON, START_TEMP, TARGET_TEMP, type Response } from '@/lib/physics/pid';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Solda aynı zaman ekseninde iki grafik: üstte ölçülen sıcaklık, altta üç katkı. Sağda
 * oynatma çizgisinin anı: üstte fırın ve termometresi, altta üç çubuk. Termometre üstteki, çubuklar alttaki
 * grafiğin düşey ölçeğini kullanır. Ölçekler sabittir; eksenin dışına çıkan eğri kırpılır, ölçek büyümez.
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
  /** Yazı boyu [px] */
  font: number;
  temp: Rect;
  parts: Rect;
  /** Fırının gövdesi; termometrenin ekseni ve ısıtıcının (zikzak) ekseni */
  oven: Rect;
  tube: number;
  heater: number;
  /** P, I, D çubuklarının eksenleri ve yarı genişliği */
  bars: readonly [number, number, number];
  barHalf: number;
}

/** Sıcaklık ekseni [°C] ve katkı ekseni [°C] */
export const TEMP_AXIS = { min: START_TEMP, max: 170 } as const;
export const PART_AXIS = { min: -200, max: 400 } as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const side = compact ? Math.round(Math.max(76, width * 0.24)) : Math.round(width * 0.2);
  const x = compact ? 48 : 54;
  const right = width - 8;
  const w = right - side - (compact ? 10 : 24) - x;
  /** Grafiğin üstündeki ad satırı, altta zaman sayıları ve eksenin adı */
  const head = font + 14;
  const foot = 2 * font + 16;
  const free = height - 2 * head - foot - 6;
  const tempH = Math.round(free * 0.6);
  const temp: Rect = { x, y: head, w, h: tempH };
  const parts: Rect = { x, y: head + tempH + 6 + head, w, h: free - tempH };
  const oven: Rect = { x: right - side, y: temp.y, w: side, h: temp.h };
  const pitch = side / 3;
  return {
    width,
    height,
    compact,
    font,
    temp,
    parts,
    oven,
    tube: oven.x + side * 0.66,
    heater: oven.x + side * 0.27,
    bars: [oven.x + pitch * 0.5, oven.x + pitch * 1.5, oven.x + pitch * 2.5],
    barHalf: Math.min(16, pitch * 0.34),
  };
}

const along = (rect: Rect, value: number, { min, max }: { min: number; max: number }): number => rect.y + rect.h * (1 - (value - min) / (max - min));
export const timeX = (rect: Rect, minutes: number): number => rect.x + (minutes / HORIZON) * rect.w;
export const tempY = (l: Layout, celsius: number): number => along(l.temp, celsius, TEMP_AXIS);
export const partY = (l: Layout, value: number): number => along(l.parts, value, PART_AXIS);

type Points = ReadonlyArray<readonly [number, number]>;
export interface Curves {
  temp: Points;
  p: Points;
  i: Points;
  d: Points;
}

export function curvesOf(l: Layout, response: Response): Curves {
  const line = (values: Float64Array, rect: Rect, y: (value: number) => number): Points => {
    const points: Array<readonly [number, number]> = [];
    for (let n = 0; n < values.length; n += 2) points.push([timeX(rect, n * DT), y(values[n]!)]);
    return points;
  };
  const part = (values: Float64Array) => line(values, l.parts, (value) => partY(l, value));
  return { temp: line(response.temp, l.temp, (value) => tempY(l, value)), p: part(response.p), i: part(response.i), d: part(response.d) };
}

/** Oynatma çizgisinin gösterdiği an */
export interface Moment {
  /** [dk] */
  time: number;
  temp: number;
  /** Hedef eksi ölçülen sıcaklık [°C] */
  error: number;
  p: number;
  i: number;
  d: number;
}

export function momentAt(response: Response, time: number): Moment {
  const n = Math.min(response.temp.length - 1, Math.max(0, Math.round(time / DT)));
  const temp = response.temp[n]!;
  return { time, temp, error: TARGET_TEMP - temp, p: response.p[n]!, i: response.i[n]!, d: response.d[n]! };
}
