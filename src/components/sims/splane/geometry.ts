import { bareResponseAt, envelopeAt, responseAt, reversedStart, settlingTimeOf, zeroOf, type PoleZero } from '@/lib/physics/splane';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: s düzleminin haritası ve basamak cevabının grafiği. Harita iki eksende aynı ölçektedir ki
 * merkeze uzaklık ile düşey eksene uzaklık gözle karşılaştırılabilsin. Grafiğin iki ekseni de sabittir.
 */
interface Rect {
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
  map: Rect;
  /** Haritanın merkezi (s = 0) ve 1 rad/s'nin boyu [px] */
  origin: Pixel;
  unit: number;
  plot: Rect;
  /** Grafiğin üstündeki ve altındaki yazı satırlarının ortası */
  rows: { start: number; settling: number; seconds: number };
}

/** Kutbun çıkabildiği en büyük yükseklik [rad/s] */
const HIGHEST_POLE = 4;
/** ×'in ve ○'nın yarı boyu, üstteki ×'in çevresindeki sürükleme halkasının yarıçapı [px] */
export const MARK = 6.5;
export const GRIP = 13;
/** Cevap ekseni; kararlı bütün durumlar içindedir (birim testi) */
export const RESPONSE_AXIS = { min: -1.3, max: 3.3, ticks: [-1, 0, 1, 2, 3] } as const;
export const TIME_AXIS = { max: 6, ticks: [0, 2, 4, 6] } as const;
/** Eğri örnekleri arasındaki süre [s]: en sık salınımda da periyot başına 78 nokta */
const SAMPLE = 0.02;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 640 ? 12 : 13;
  // Haritanın yazıları en dar telefondaki genişliğe (262 px) sığar; yan yana düzende de ondan dar olmaz.
  const map: Rect = compact ? { x: 0, y: 0, w: width, h: Math.round(height * 0.54) } : { x: 0, y: 0, w: Math.max(262, Math.round(width * 0.46)), h: height };
  // Haritanın üstünde ve altında birer yazı satırı: en yüksekteki kutbun halkası da onlara değmez.
  const unit = (map.h / 2 - font - 4 - GRIP) / HIGHEST_POLE;
  const top = compact ? map.h : 0;
  const x = compact ? 30 : map.w + 34;
  const y = top + font + 14;
  const plot: Rect = { x, y, w: width - x - (compact ? 8 : 12), h: height - y - 2 * font - 14 };
  const settling = plot.y + plot.h + 6 + font / 2;
  return {
    width,
    height,
    font,
    map,
    origin: [Math.round(map.w * 0.6), map.h / 2],
    unit,
    plot,
    rows: { start: top + 7 + font / 2, settling, seconds: settling + font + 3 },
  };
}

export const mapX = (l: Layout, real: number): number => l.origin[0] + real * l.unit;
export const mapY = (l: Layout, imaginary: number): number => l.origin[1] - imaginary * l.unit;
export const timeX = (l: Layout, seconds: number): number => l.plot.x + (l.plot.w * seconds) / TIME_AXIS.max;
export const responseY = (l: Layout, value: number): number =>
  l.plot.y + (l.plot.h * (RESPONSE_AXIS.max - value)) / (RESPONSE_AXIS.max - RESPONSE_AXIS.min);

/** Eşlenik kutuplar: önce üstteki */
export const polesOf = (l: Layout, { sigma, omega }: PoleZero): readonly [Pixel, Pixel] => [
  [mapX(l, sigma), mapY(l, omega)],
  [mapX(l, sigma), mapY(l, -omega)],
];

/** Sıfırın haritadaki yeri. Haritanın dışındaysa hangi yanda olduğu; yoksa `null`. */
export function zeroPlace(l: Layout, system: PoleZero): Pixel | 'left' | 'right' | null {
  const zero = zeroOf(system);
  if (zero === null) return null;
  const x = mapX(l, zero);
  if (x < l.map.x + MARK + 2) return 'left';
  return x > l.map.x + l.map.w - MARK - 2 ? 'right' : [x, l.origin[1]];
}

const sampled = (l: Layout, value: (time: number) => number): Pixel[] =>
  Array.from({ length: Math.round(TIME_AXIS.max / SAMPLE) + 1 }, (_, i) => [timeX(l, i * SAMPLE), responseY(l, value(i * SAMPLE))]);

/** Basamak cevabı, sıfırsız eşi ve son değerin iki yanındaki zarf; hepsi aynı anlarda örneklenir. */
export const curveOf = (l: Layout, system: PoleZero): Pixel[] => sampled(l, (t) => responseAt(system, t));
export const bareCurveOf = (l: Layout, system: PoleZero): Pixel[] => sampled(l, (t) => bareResponseAt(system, t));
export const envelopeOf = (l: Layout, system: PoleZero, side: 1 | -1): Pixel[] => sampled(l, (t) => 1 + side * envelopeAt(system, t));

/** Ters başlangıcın dibi; ilk hareket yukarıysa `null` */
export function dipOf(l: Layout, system: PoleZero): Pixel | null {
  const start = reversedStart(system);
  return start && [timeX(l, start.time), responseY(l, -start.depth)];
}

/** Oturma bayrağının yeri; süre eksenin dışındaysa ya da cevap oturmuyorsa `null` */
export function settlingX(l: Layout, system: PoleZero): number | null {
  const time = settlingTimeOf(system);
  return time === null || time > TIME_AXIS.max ? null : timeX(l, time);
}
