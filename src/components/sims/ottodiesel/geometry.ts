import { AIR, V_MAX, type CycleKind, type Point } from '@/lib/physics/ottodiesel';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: P-v diyagramı, hacim ekseninin altında iki cetvel ve iki verim çubuğu. Ölçekler tuvalden
 * gelir, duruma bağlı değildir; iki eksen de sıfırdan başlar. Cetveller hacim ekseniyle aynı ölçektedir.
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
  /** Dar düzen: çubuklar altta ve yatay; geniş düzende sağda ve dik */
  compact: boolean;
  font: number;
  /** P-v alanı: sol kenar v = 0, sağ kenar alt ölü nokta, alt kenar P = 0 */
  plot: Rect;
  /** İlk cetvelin üstü, cetvelin kalınlığı, iki cetvelin arası; her cetvelin yazısı hemen üstündedir */
  rulers: { y: number; h: number; pitch: number };
  /** Çubuğun bütünü alınan ısıdır (%100) */
  bars: Readonly<Record<CycleKind, Rect>>;
}

export const KINDS: readonly CycleKind[] = ['otto', 'diesel'];
/** Basınç ekseninin tam ölçeği [kPa]; ızgaranın en yükseği 9928'dir (Otto, r = 12, 1200 kJ/kg). */
export const P_FULL = 10_000;
export const P_TICKS: readonly number[] = [0, 2000, 4000, 6000, 8000, 10_000];

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  if (compact) {
    const x = 28;
    const plot = { x, y: 24, w: width - x - 18, h: height - 147 };
    const bar = (i: number): Rect => ({ x: 56, y: height - 42 + 20 * i, w: width - 56 - 62, h: 14 });
    return { width, height, compact, font: 12, plot, rulers: { y: plot.y + plot.h + 20, h: 9, pitch: 29 }, bars: { otto: bar(0), diesel: bar(1) } };
  }
  const split = Math.round(width * 0.66);
  const x = 34;
  const plot = { x, y: 28, w: split - x - 26, h: height - 104 };
  const panel = width - split - 10;
  const w = Math.min(76, Math.round(panel * 0.36));
  const bar = (i: number): Rect => ({ x: split + panel * (0.25 + 0.5 * i) - w / 2, y: plot.y + 20, w, h: plot.h - 20 });
  return { width, height, compact, font: 13, plot, rulers: { y: plot.y + plot.h + 23, h: 11, pitch: 33 }, bars: { otto: bar(0), diesel: bar(1) } };
}

export const place = ({ plot }: Layout, [v, p]: Point): Pixel => [
  plot.x + (v / V_MAX) * plot.w,
  plot.y + plot.h * (1 - p / P_FULL),
];

export type Pixel = readonly [x: number, y: number];
export type Edge = readonly [from: Pixel, to: Pixel];

/**
 * Isının alındığı iki kenardan okun konacağı parçalar. Diesel'in çatısı Otto'nun duvarını kesiyorsa (ya da ona
 * değecek kadar yakınsa) her kenarın uzun parçası, kesmiyorsa bütünü: iki ok üst üste binmez.
 */
export function heatEdges(wall: Edge, roof: Edge): Readonly<Record<CycleKind, Edge>> {
  const [[x, foot], [, top]] = wall;
  const [[start, y], [end]] = roof;
  if (!(x > start && x < end + 8 && y > top && y < foot)) return { otto: wall, diesel: roof };
  const longer = ([from, to]: Edge, at: Pixel): Edge => (Math.hypot(at[0] - from[0], at[1] - from[1]) >= Math.hypot(to[0] - at[0], to[1] - at[1]) ? [from, at] : [at, to]);
  return { otto: longer(wall, [x, y]), diesel: longer(roof, [Math.min(x, end), y]) };
}

export const ruler = ({ plot, rulers }: Layout, kind: CycleKind): Rect => ({
  x: plot.x,
  y: rulers.y + rulers.pitch * KINDS.indexOf(kind),
  w: plot.w,
  h: rulers.h,
});

/** Verim çubuğunun iki payı: işe dönen (sıfırdan başlar) ve atılan ısı (kalanı) */
export function shares({ compact, bars }: Layout, kind: CycleKind, efficiency: number): { work: Rect; lost: Rect } {
  const bar = bars[kind];
  const part = efficiency / 100;
  if (compact) return { work: { ...bar, w: bar.w * part }, lost: { ...bar, x: bar.x + bar.w * part, w: bar.w * (1 - part) } };
  const lost = bar.h * (1 - part);
  return { work: { ...bar, y: bar.y + lost, h: bar.h * part }, lost: { ...bar, h: lost } };
}

/** Isı almanın bittiği köşeden (v₃, P₃) başlayan genişleme eğrisinin `y` yüksekliğindeki x'i; eğri o kadar yükselmiyorsa `null` */
export function expansionX(l: Layout, [v3, p3]: Point, y: number): number | null {
  const p = P_FULL * (1 - (y - l.plot.y) / l.plot.h);
  return p > 0 && p < p3 ? place(l, [Math.min(V_MAX, v3 * (p3 / p) ** (1 / AIR.gamma)), p])[0] : null;
}
