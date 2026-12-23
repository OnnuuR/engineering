import { MATERIALS, amplitudeAt, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte S-N diyagramı (çevrim ekseni logaritmik, genlik ekseni doğrusal ve sıfırdan başlar),
 * altta iki fitilin aynı ömrü doğrusal ölçekte gösterdiği şerit. Eksenler sabittir, durumla değişmez.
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
  font: number;
  plot: Rect;
  /** Doğrusal şerit: iki fitilin ve eksen çizgisinin yüksekliği */
  strip: { x: number; w: number; first: number; now: number; axis: number };
}

/** Çevrim ekseni 10⁴ ile 10⁹ arasıdır. */
export const DECADES = { min: 4, max: 9 } as const;
/** [MPa] */
export const STRESS_AXIS = { max: 420, ticks: [0, 100, 200, 300, 400] } as const;
/** [çevrim] */
export const LINEAR_AXIS = { max: 600_000, ticks: [0, 200_000, 400_000, 600_000] } as const;
/** Eksenin sağında okların payı [px] */
export const ARROW = 10;
/** Fitilin ucundaki kıvılcımın yarıçapı [px] */
export const SPARK = 9;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const x = compact ? 38 : 52;
  const w = width - x - ARROW - 8;
  const axis = height - 38;
  const now = axis - 12;
  const first = now - 38;
  const y = 26;
  return { width, height, font: width < 600 ? 12 : 13, plot: { x, y, w, h: first - 67 - y }, strip: { x, w, first, now, axis } };
}

export const lifeX = (l: Layout, cycles: number): number =>
  l.plot.x + (l.plot.w * (Math.log10(cycles) - DECADES.min)) / (DECADES.max - DECADES.min);
export const stressY = (l: Layout, stress: number): number => l.plot.y + l.plot.h * (1 - stress / STRESS_AXIS.max);
export const linearX = (l: Layout, cycles: number): number => l.strip.x + (l.strip.w * cycles) / LINEAR_AXIS.max;

export interface Fuse {
  y: number;
  from: number;
  to: number;
  /** Sağ kenardan okla çıkar: sonu eksenin dışındadır ya da hiç yoktur. */
  leaves: boolean;
}

/** Diyagramdaki fitil: yüksekliği genlik, ucu ömürdür. */
export function plotFuse(l: Layout, material: MaterialId, amplitude: number): Fuse {
  const { plot } = l;
  const end = lifeX(l, cyclesToFailure(material, amplitude));
  const leaves = end > plot.x + plot.w;
  return { y: stressY(l, amplitude), from: plot.x, to: leaves ? plot.x + plot.w : end, leaves };
}

/** Şeritteki fitil: boyu çevrim sayısıyla orantılıdır. */
export function stripFuse(l: Layout, row: 'first' | 'now', cycles: number): Fuse {
  const { x, w } = l.strip;
  const leaves = cycles > LINEAR_AXIS.max;
  return { y: l.strip[row], from: x, to: leaves ? x + w : linearX(l, cycles), leaves };
}

/** Soluk çizilen öbür fitillerin genlikleri [MPa]; çelikte 300 eğrinin düzlüğüdür. */
export const FAINT: Readonly<Record<MaterialId, readonly number[]>> = {
  steel: [200, 220, 240, 260, 280, 320, 340, 360, 380],
  aluminium: [100, 120, 140, 160, 180, 200, 220],
};

/** S-N eğrisi: akma dayanımından ya da eksenin başından 10⁹ çevrime */
export function curve(l: Layout, material: MaterialId): Pixel[] {
  const { yield: top, anchor, plateau } = MATERIALS[material];
  const from = Math.max(DECADES.min, Math.log10(cyclesToFailure(material, top)));
  const to = plateau ? Math.log10(anchor.life) : DECADES.max;
  const n = 40;
  const slope = Array.from({ length: n + 1 }, (_, i): Pixel => {
    const cycles = 10 ** (from + ((to - from) * i) / n);
    return [lifeX(l, cycles), stressY(l, amplitudeAt(material, cycles))];
  });
  return plateau ? [...slope, [l.plot.x + l.plot.w, stressY(l, anchor.stress)]] : slope;
}
