import { START_TEMP, respond } from '@/lib/physics/firstorder';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: solda sıcaklığın zaman grafiği, sağda aynı düşey ölçekte termometre. İki eksen de
 * sabittir; düşey eksen başlangıç sıcaklığından başlar, böylece eksenden yükseklik doğrudan alınan yoldur.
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
  /** Su kabı; termometre ortasındadır */
  beaker: Rect;
  tube: { x: number; half: number; bulb: Pixel; radius: number };
  /** Sarkıtların yarı genişliğinin üst sınırı [px]; küçük τ'da daralırlar. */
  hangerHalf: number;
  /** Eksenin altındaki dört yazı satırının ortası */
  rows: { tau: number; way: number; seconds: number; name: number };
}

export const TEMP_AXIS = { min: START_TEMP, max: 100, ticks: [20, 40, 60, 80, 100] } as const;
export const TIME_AXIS = { max: 60, ticks: [0, 20, 40, 60] } as const;
/** Soluk karşılaştırma eğrisinin suyu: sayfanın açılışındaki küçük basamak */
export const GHOST_WATER = 40;
/** Sarkıtların asıldığı anlar, τ'nun katı olarak */
export const HANGERS = [0, 1, 2, 3, 4] as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const x = compact ? 40 : 50;
  const side = compact ? Math.round(Math.max(40, width * 0.15)) : Math.round(width * 0.13);
  const right = width - 6;
  const head = font + 14;
  const foot = 4 * font + 22;
  const plot: Rect = { x, y: head, w: right - side - (compact ? 10 : 26) - x, h: height - head - foot };
  const bottom = plot.y + plot.h;
  const tau = bottom + 7 + font / 2;
  const way = tau + font + 3;
  const seconds = way + font + 5;
  const center = right - side / 2;
  const radius = compact ? 8 : 10;
  return {
    width,
    height,
    font,
    plot,
    beaker: { x: right - side, y: plot.y + 8, w: side, h: plot.h + 2 * radius + 4 },
    tube: { x: center, half: compact ? 4 : 5, bulb: [center, bottom + radius], radius },
    hangerHalf: compact ? 4.5 : 8,
    rows: { tau, way, seconds, name: seconds + font + 3 },
  };
}

export const timeX = (l: Layout, seconds: number): number => l.plot.x + (l.plot.w * seconds) / TIME_AXIS.max;
export const tempY = (l: Layout, celsius: number): number =>
  l.plot.y + l.plot.h * (1 - (celsius - TEMP_AXIS.min) / (TEMP_AXIS.max - TEMP_AXIS.min));

/** Cevabın eğrisi, saniyede dört noktayla (en kısa τ'da da pürüzsüz) */
export const curveOf = (l: Layout, water: number, tau: number): Pixel[] =>
  Array.from({ length: 4 * TIME_AXIS.max + 1 }, (_, i) => [timeX(l, i / 4), tempY(l, respond(water, tau, i / 4).temp)]);

/** Hedeften eğriye sarkan kalan fark: üstü suyun sıcaklığında, ucu eğridedir. */
export interface Hanger {
  x: number;
  top: number;
  tip: number;
  half: number;
}

export function hangersOf(l: Layout, water: number, tau: number): Hanger[] {
  const half = Math.min(l.hangerHalf, 0.26 * (timeX(l, tau) - l.plot.x));
  return HANGERS.map((k) => ({ x: timeX(l, k * tau), top: tempY(l, water), tip: tempY(l, respond(water, tau, k * tau).temp), half }));
}
