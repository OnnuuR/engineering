import { STEEL, ceilingAt, corner, type Cycle } from '@/lib/physics/goodman';
import type { GoodmanParams } from '@/lib/sim/goodman.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Üstte gerilmenin dalgası (zaman aşağı akar), altta Goodman diyagramı bir çatı katı olarak.
 * İkisi aynı yatay gerilme eksenindedir: dalganın orta çizgisi figürün durduğu yerin tam üstüne düşer, dalganın
 * ortadan uca genişliği figürün zıpladığı gerilmedir. Bütün ölçekler sabittir ve kaydırıcıların uçlarını alır.
 */
export type Pixel = readonly [x: number, y: number];

/** Yatay eksen: en küçük gerilme (0 − 250) ile en büyük gerilme (400 + 250) arası */
export const STRESS = { min: -250, max: 650, ticks: [-200, 0, 200, 400, 600] } as const;
/** Düşey eksen (genlik): dayanma sınırının üst ucu 300, figür en çok 250 */
export const HEIGHT = { max: 320, ticks: [100, 200, 300] } as const;

/** Dalganın şeritteki çevrim sayısı */
const CYCLES = 3;

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  left: number;
  right: number;
  /** Dalganın şeridi */
  strip: { top: number; bottom: number };
  /** Çatı katı: `bottom` zemin, `top` düşey eksenin ucu */
  attic: { top: number; bottom: number };
}

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const top = 22;
  const bottom = top + Math.round((height - top) * 0.2);
  return {
    width,
    height,
    compact,
    font: compact ? 12 : 13,
    left: 8,
    right: width - 8,
    strip: { top, bottom },
    // Arada üç satır yazı durur: şeridin sayıları, şeridin ekseninin adı, düşey eksenin adı.
    attic: { top: bottom + 56, bottom: height - 40 },
  };
}

export const stressX = (l: Layout, stress: number): number => l.left + ((stress - STRESS.min) * (l.right - l.left)) / (STRESS.max - STRESS.min);
export const heightY = (l: Layout, amplitude: number): number => l.attic.bottom - (amplitude * (l.attic.bottom - l.attic.top)) / HEIGHT.max;
/** Çatı katında bir nokta: ortalama ve genlik */
export const place = (l: Layout, { mean, amplitude }: Cycle): Pixel => [stressX(l, mean), heightY(l, amplitude)];

/** Goodman tavanı: sol duvarda σ_D, zeminde σ_ç; akma duvarını `corner`da keser. */
export function ceilingLine(l: Layout, endurance: number): { from: Pixel; corner: Pixel; to: Pixel } {
  return { from: place(l, { mean: 0, amplitude: endurance }), corner: place(l, corner(endurance)), to: place(l, { mean: STEEL.ultimate, amplitude: 0 }) };
}

/** Akma duvarı: σ_m + σ_a = σ_akma; çatı katının üst kenarından zemine */
export function wallLine(l: Layout, endurance: number): { top: Pixel; corner: Pixel; foot: Pixel } {
  return {
    top: place(l, { mean: STEEL.yield - HEIGHT.max, amplitude: HEIGHT.max }),
    corner: place(l, corner(endurance)),
    foot: place(l, { mean: STEEL.yield, amplitude: 0 }),
  };
}

/** Köşeden başa giden ışının tavana ve duvara vardığı noktalar: emniyet katı kadar uzakta */
export function rayHits({ mean, amplitude }: Cycle, safety: { fatigue: number; yield: number }): { ceiling: Cycle; wall: Cycle } {
  const reach = (times: number): Cycle => ({ mean: mean * times, amplitude: amplitude * times });
  return { ceiling: reach(safety.fatigue), wall: reach(safety.yield) };
}

/** Zıplamanın tepesindeki figür: başının üstü `top`tadır; küçük genlikte zemine sığacak kadar küçülür. */
export interface Figure {
  x: number;
  top: number;
  size: number;
}

export function figureAt(l: Layout, cycle: Cycle): Figure {
  const [x, top] = place(l, cycle);
  return { x, top, size: Math.min(l.compact ? 25 : 34, l.attic.bottom - top) };
}

/** Figürün yarı genişliği (kollar) ve genlik okunun figürden uzaklığı */
export const halfWidth = ({ size }: Figure): number => 0.34 * size;
export const barX = (l: Layout, { x }: Figure): number => x + (l.compact ? 14 : 19);

/** Dalga: zaman aşağı akar, gerilme yatay eksendedir. Her köşe noktasının gerilmesi de verilir. */
export function wave(l: Layout, { mean, amplitude }: Cycle, perCycle = 24): Array<{ at: Pixel; stress: number }> {
  const { top, bottom } = l.strip;
  return Array.from({ length: CYCLES * perCycle + 1 }, (_, i) => {
    const stress = mean + amplitude * Math.sin((2 * Math.PI * i) / perCycle);
    return { at: [stressX(l, stress), top + ((bottom - top) * i) / (CYCLES * perCycle)], stress };
  });
}

/** Dalganın genlik okunun durduğu yükseklik: ilk tepe */
export const crestY = (l: Layout): number => l.strip.top + (l.strip.bottom - l.strip.top) / (4 * CYCLES);

/** Tavanın figürün üstündeki noktası */
export const overhead = (l: Layout, { mean, endurance }: GoodmanParams): Pixel => place(l, { mean, amplitude: ceilingAt(mean, endurance) });
