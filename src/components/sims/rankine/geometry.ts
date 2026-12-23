import type { Point } from '@/lib/physics/rankine';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: T-s diyagramı, dört elemanlı şema ve iki verim çubuğu. Ölçekler tuvalden gelir,
 * duruma bağlı değildir. Sıcaklık ekseni 0 °C'den başlar: burada enerjiler alanla değil, şemadaki okların
 * kalınlığıyla okunur.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Element = 'kazan' | 'türbin' | 'kondenser' | 'pompa';

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** T-s alanı: sol kenar T ekseni, alt kenar 0 °C */
  plot: Rect;
  /** Şemanın sol ve sağ sınırı ile dört elemanı; dış kenarlardaki oklar `arrow` px uzunluğundadır */
  scheme: { left: number; right: number; arrow: number; boxes: Readonly<Record<Element, Rect>> };
  /** Verim çubukları: `x` sıfır, `w` tam ölçeğin (`ETA_FULL`) boyu, `pitch` iki çubuğun arası */
  bars: { left: number; x: number; y: number; w: number; h: number; pitch: number };
}

export const S_FULL = 9;
export const T_FULL = 580;
/** Verim çubuklarının tam ölçeği [%]; ızgaranın en büyük Carnot verimi %62,8'dir. */
export const ETA_FULL = 65;
/** Enerji oklarının ölçeği: 3500 kJ/kg 44 pikseldir (ızgaranın en büyüğü 3429 kJ/kg). */
export const PX_PER_KJ = 44 / 3500;
/** Pompanın oku bu ölçekte bir pikselin yirmide biri kadardır; görünsün diye bu kalınlıkta çizilir. */
export const HAIRLINE = 1;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 600 ? 12 : 13;
  const split = compact ? 0 : Math.round(width * 0.5);
  const x = compact ? 69 : 73;
  const barsY = height - 40;
  const y = 24;
  const plotBottom = compact ? barsY - 214 : barsY - 42;
  const boxW = width < 600 ? 84 : 90;
  const boxH = compact ? 46 : 54;
  const left = compact ? 4 : split + 6;
  const right = width - 4;
  const arrow = Math.min(compact ? 44 : 60, (right - left - 2 * boxW - 22) / 2);
  const top = compact ? barsY - 166 : 52;
  const second = compact ? top + boxH + 34 : barsY - 48 - boxH;
  const [x1, x2] = [left + arrow, right - arrow - boxW];
  const box = (bx: number, by: number): Rect => ({ x: bx, y: by, w: boxW, h: boxH });
  const label = compact ? 66 : 76;
  const barLeft = compact ? 8 : 14;
  return {
    width,
    height,
    compact,
    font,
    plot: { x, y, w: (compact ? width - 4 : split - 12) - x, h: plotBottom - y },
    scheme: { left, right, arrow, boxes: { kazan: box(x1, top), türbin: box(x2, top), kondenser: box(x2, second), pompa: box(x1, second) } },
    bars: { left: barLeft, x: barLeft + label, y: barsY, w: width - barLeft - label - 60, h: 11, pitch: 20 },
  };
}

export const tempY = (l: Layout, t: number): number => l.plot.y + l.plot.h * (1 - t / T_FULL);
export const entropyX = (l: Layout, s: number): number => l.plot.x + (s / S_FULL) * l.plot.w;
export const place = (l: Layout, [s, t]: Point): readonly [number, number] => [entropyX(l, s), tempY(l, t)];
export const barLength = (l: Layout, percent: number): number => (percent / ETA_FULL) * l.bars.w;
/** Bir enerjinin okunun gövde kalınlığı [px] */
export const thickness = (energy: number): number => Math.max(HAIRLINE, energy * PX_PER_KJ);
