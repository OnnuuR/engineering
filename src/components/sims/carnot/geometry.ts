import { TH_RANGE, TL_RANGE, QH_RANGE } from '@/lib/sim/carnot.sim';
import type { CycleState } from '@/lib/physics/carnot';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: solda (telefonda üstte) piston-silindir ve o anki adım, sağda (telefonda altta) T-S
 * diyagramı ve enerji çubukları. Ölçekler tuvalden gelir, duruma bağlı değildir; iki eksen de sıfırı gerçek
 * yerinde tutar: alanların oranı ancak sıcaklık ekseni 0 K'den başlarsa enerjilerin oranıdır.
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
  /** Silindirin ekseni, iç yarı genişliği, tabanı ve tam strok [px]; altındaki kaynak bloğu */
  cylinder: { cx: number; half: number; base: number; stroke: number };
  block: Rect;
  /** Adım yazısının ilk satırı */
  step: { x: number; y: number; align: 'left' | 'center' };
  /** T-S alanı: sol kenar T ekseni, alt kenar 0 K; `left` 1. köşenin x'i, `sx` kJ/K başına piksel */
  plot: Rect & { left: number; sx: number };
  /** Enerji çubukları: `y` üstteki çubuğun üstü, `w` en büyük ısının boyu */
  bars: { x: number; y: number; w: number; h: number; gap: number };
}

export const T_FULL = TH_RANGE.max;
export const Q_FULL = QH_RANGE.max;
export const T_COLD = TL_RANGE.min;
/** Izgaranın en büyük entropi değişimi: 1200 kJ / 550 K [kJ/K] */
export const DS_FULL = QH_RANGE.max / TH_RANGE.min;

const PAD = 10;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const column = compact ? 146 : Math.round(width * 0.4);
  const cx = compact ? 74 : column / 2;
  const half = compact ? 34 : 44;
  const blockHalf = compact ? 64 : 74;
  const base = compact ? 126 : height - 100;
  const top = compact ? 40 : 44;
  const x = (compact ? 0 : column) + (compact ? 65 : 70);
  const y = compact ? 178 : 34;
  const w = width - x - (compact ? 6 : 14);
  const left = compact ? 8 : column + 14;
  return {
    width,
    height,
    compact,
    font,
    cylinder: { cx, half, base, stroke: base - top },
    block: { x: cx - blockHalf, y: base + 3, w: 2 * blockHalf, h: 22 },
    step: compact ? { x: column + 10, y: 52, align: 'left' } : { x: cx, y: base + 44, align: 'center' },
    plot: { x, y, w, h: height - 98 - y, left: x + PAD, sx: (w - 2 * PAD) / DS_FULL },
    bars: { x: left, y: height - 57, w: width - left - (compact ? 8 : 14), h: 12, gap: 3 },
  };
}

/** Sıcaklığın y'si [px]; 0 K alt kenardadır. */
export const tempY = (l: Layout, t: number): number => l.plot.y + l.plot.h * (1 - t / T_FULL);
export const entropyX = (l: Layout, s: number): number => l.plot.left + s * l.plot.sx;
export const barLength = (l: Layout, q: number): number => (q / Q_FULL) * l.bars.w;

/** Üst parça iş (T_L ile T_H arası), alt şerit atılan ısı (0 K ile T_L arası); ikisi birlikte alınan ısı. */
export function areas(l: Layout, s: { th: number; tl: number; ds: number }): { work: Rect; rejected: Rect } {
  const [hot, cold, zero] = [tempY(l, s.th), tempY(l, s.tl), tempY(l, 0)];
  const [x, w] = [entropyX(l, 0), s.ds * l.plot.sx];
  return { work: { x, y: hot, w, h: cold - hot }, rejected: { x, y: cold, w, h: zero - cold } };
}

/** Pistonun alt yüzünün y'si: strok hacimle orantılı, çevrimin en büyük hacmi tam stroktur. */
export const pistonY = (l: Layout, state: Pick<CycleState, 'v'>): number => l.cylinder.base - state.v * l.cylinder.stroke;

/** Bir adımın ekrandaki süresi [s]. Gerçek tersinir çevrim sonsuz yavaştır; hız bir ölçek değildir. */
export const STEP_SECONDS = 2.2;
/** Hareket azaltılmış kare: gaz sıcak kaynağa değerken, ilk adımın ortası */
export const STILL_PROGRESS = 0.5;
