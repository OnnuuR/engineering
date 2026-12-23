import { HOUR, partsPerHour } from '@/lib/physics/toollife';
import { PATH, RANGES } from '@/lib/sim/toollife.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Üstte bir saatin akışı ve altında aynı dakikaların toplamı; ikisinin dakika ekseni ortaktır.
 * Altta solda çıkan parçalar onar onar yığılır, sağda hız-parça eğrisi durur; ikisinin dikey ölçeği ortaktır, yani
 * yığının boyu ile eğrideki noktanın yüksekliği aynı sayıdır. Ölçekler sabittir, durumla değişmez.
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
  compact: boolean;
  font: number;
  /** Saatin akışı */
  strip: Rect;
  /** Aynı saatin toplamı: solda kesme, sağda uç değiştirme */
  total: Rect;
  /** Yığın: sol kenarı, tabanı, sütun ve satır adımı, karenin kenarı */
  stack: { x: number; base: number; pitch: number; row: number; size: number };
  plot: Rect;
}

const PAD = 8;
/** Yığın, dar tuvalde genişliğin bu oranını aşmaz. */
const STACK_SHARE = 0.33;
/** Yığın ile grafiğin arasında dikey eksenin sayıları, sağ kenarda noktanın payı [px] */
const TICK_ROOM = 38;
const RIGHT = 16;
/** Bir satırdaki parça */
export const PER_ROW = 10;

export const PARTS_AXIS = { max: 150, ticks: [0, 50, 100, 150] } as const;
export const SPEED_AXIS = { max: 500, ticks: [0, 100, 200, 300, 400, 500], compactTicks: [0, 250, 500] } as const;
export const MINUTE_TICKS = [0, 15, 30, 45, 60] as const;

export function computeLayout(width: number, height: number): Layout {
  const strip: Rect = { x: PAD, y: 24, w: width - 2 * PAD, h: 32 };
  const total: Rect = { ...strip, y: strip.y + strip.h + 4, h: 18 };
  const y = total.y + total.h + 62;
  const h = height - 36 - y;
  const row = (h * PER_ROW) / PARTS_AXIS.max;
  const pitch = Math.min(row, (STACK_SHARE * width) / PER_ROW);
  const x = PAD + PER_ROW * pitch + TICK_ROOM;
  return {
    width, height, compact: width < COMPACT_STAGE_BELOW, font: width < 600 ? 12 : 13, strip, total,
    stack: { x: PAD, base: y + h, pitch, row, size: pitch - Math.max(1.5, pitch * 0.16) },
    plot: { x, y, w: width - x - RIGHT, h },
  };
}

export const minuteX = (l: Layout, minute: number): number => l.strip.x + (l.strip.w * minute) / HOUR;
export const speedX = (l: Layout, speed: number): number => l.plot.x + (l.plot.w * speed) / SPEED_AXIS.max;
export const partsY = (l: Layout, parts: number): number => l.plot.y + l.plot.h * (1 - parts / PARTS_AXIS.max);

/** Yığının kareleri, alttan üste ve soldan sağa; yarım kalan parça karenin o kadarıdır. */
export function stackSquares({ stack }: Layout, parts: number): Rect[] {
  const { x, base, pitch, row, size } = stack;
  return Array.from({ length: Math.ceil(parts - 1e-6) }, (_, i) => ({
    x: x + (i % PER_ROW) * pitch + (pitch - size) / 2,
    y: base - (Math.floor(i / PER_ROW) + 1) * row + (row - size) / 2,
    w: size * Math.min(1, parts - i),
    h: size,
  }));
}

/** Yığının en üst satırının tepesi */
export const stackTop = ({ stack }: Layout, parts: number): number => stack.base - Math.ceil((parts - 1e-6) / PER_ROW) * stack.row;

/** Hız aralığında saatte çıkan parça, verilen uç değiştirme süresi için */
export function partsCurve(l: Layout, change: number): Pixel[] {
  const { min, max } = RANGES.speed;
  const n = 100;
  return Array.from({ length: n + 1 }, (_, i) => {
    const speed = min + ((max - min) * i) / n;
    return [speedX(l, speed), partsY(l, partsPerHour(speed, change, PATH))];
  });
}

/** Uç hiç aşınmasaydı: saatin tamamı kesme, parça hızla orantılı; ölçeğin tepesinde biter. */
export const wearFreeLine = (l: Layout): readonly [Pixel, Pixel] => [
  [speedX(l, 0), partsY(l, 0)],
  [speedX(l, (PARTS_AXIS.max * PATH) / HOUR), partsY(l, PARTS_AXIS.max)],
];
