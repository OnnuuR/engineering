import { BEND_CENTER, RADAR, motionAt, pathAt, type Motion, type Vec } from '@/lib/physics/curvilinear';
import type { CurvilinearParams } from '@/lib/sim/curvilinear.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: kuş bakışı yol ve üç gösterge (v̇, r̈, arabanın ivmesi). Arabanın üstündeki okların ve
 * göstergelerin ölçeği tektir ve kutunun boyundan başka hiçbir şeye bağlı değildir: `accel` [px/(m/s²)].
 * Dünya eksenlerinde y yukarıdır; ekrana `toScreen` çevirir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** (0; 0) noktasının ekrandaki yeri ve yolun ölçeği [px/m] */
  x0: number;
  y0: number;
  metre: number;
  /** Okların ve göstergelerin ortak ölçeği [px/(m/s²)] */
  accel: number;
  /** Arabanın üstündeki eksen çizgisinin boyu [px] */
  axis: number;
  /** Göstergeler: ölçeğin başı ve sıfırı, ilk adın orta yüksekliği (satır aralığı `ROW`dadır) */
  gauge: { left: number; zero: number; top: number };
  /** Bileşen değerlerinin iki satırı: ilkinin orta yüksekliği */
  band: { x: number; y: number };
}

/** Göstergelerin ortak ölçeği [m/s²]: kaydırıcıların bütün durumlarında r̈ −5,37 ile 13,01 arasındadır. */
export const GAUGE = { min: -6, max: 14, ticks: [-5, 0, 5, 10] } as const;
/** Bir göstergenin satırı [px]: ad, altında çubuk */
export const ROW = { pitch: 30, bar: 14, height: 9 } as const;
/** Üç göstergenin, ilk adın ortasından bölme sayılarının altına boyu [px] */
const GAUGE_BLOCK = 2 * ROW.pitch + ROW.bar + 22;

/** Yolun kaydırıcının ulaştığı kısmı [m]: x −40'tan 80'e, y 0'dan 40'a */
const ROAD = { left: 40, width: 120, height: 40 } as const;
/** Yukarı bakan en uzun parça [m/s²]: virajın sonunda gaz verilirken enine ivme */
const HIGHEST = 5.45;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const small = width < 300;
  const font = compact ? (small ? 11 : 12) : 13;
  // Telefonda göstergenin sağında değer sütununa yer kalır; geniş ekranda gösterge yolun sol üstündedir.
  const accel = compact ? clamp((width - 124) / 20, 6.8, 12) : clamp(width / 60, 10, 14);
  const axis = compact ? (small ? 22 : 27) : clamp(width / 20, 30, 42);
  const left = compact ? 10 : 16;
  const gauge = { left, zero: left - GAUGE.min * accel, top: compact ? height - GAUGE_BLOCK - 4 : 18 };
  const floor = compact ? gauge.top - 10 : height;
  // Yolun dört yanında oklara ve eksen adlarına kalan pay
  const side = { left: 4 * accel + 14, right: axis + 20, top: HIGHEST * accel + 22, bottom: axis + (compact ? 20 : 26) };
  const metre = Math.min((width - side.left - side.right) / ROAD.width, (floor - side.top - side.bottom) / ROAD.height);
  const slack = width - side.left - side.right - ROAD.width * metre;
  return {
    width,
    height,
    compact,
    font,
    x0: side.left + slack / 2 + ROAD.left * metre,
    y0: floor - side.bottom,
    metre,
    accel,
    axis,
    gauge,
    band: compact ? { x: left, y: 14 } : { x: left, y: gauge.top + GAUGE_BLOCK + 14 },
  };
}

export const toScreen = (l: Layout, [x, y]: Vec): Vec => [l.x0 + x * l.metre, l.y0 - y * l.metre];

/** Göstergede bir ivmenin ekrandaki yeri [px] ve satırın iki yüksekliği */
export const gaugeX = (l: Layout, value: number): number => l.gauge.zero + value * l.accel;
export const nameY = (l: Layout, row: number): number => l.gauge.top + row * ROW.pitch;
export const barY = (l: Layout, row: number): number => nameY(l, row) + ROW.bar;

/** Yolun çizilen hâli [px]: tuvalin sol kenarından girer, virajdan sonra tuvalin üstünden çıkar. */
export function roadLine(l: Layout): Vec[] {
  const bend = Array.from({ length: 33 }, (_, i) => toScreen(l, pathAt(80 + (20 * Math.PI * i) / 32).at));
  const end = bend.at(-1)!;
  return [[-20, l.y0], ...bend, [end[0], -20]];
}

export interface Arrow {
  from: Vec;
  to: Vec;
}
export type AxisId = 't' | 'n' | 'r' | 'θ';

/** Arabanın üstündeki bir eksen: birim vektörü (ekranda), okun ondaki gölgesi [m/s²] ve çizimleri */
export interface AxisMark {
  id: AxisId;
  dir: Vec;
  value: number;
  line: Arrow;
  shadow: Arrow;
}

export interface Pose {
  motion: Motion;
  car: Vec;
  /** Arabanın gidiş yönü (ekranda birim vektör) */
  heading: Vec;
  /** Arabanın ivmesi: tek ok */
  arrow: Arrow;
  /** Seçili takımın iki ekseni; ikisi ve gölgeleri okla birlikte dikdörtgen kurar */
  axes: readonly [AxisMark, AxisMark];
  radar: Vec;
  /** Virajda ve n-t seçiliyken eğrilik merkezi; yoksa null */
  center: Vec | null;
}

const flip = ([x, y]: Vec): Vec => [x, -y];
const step = ([x, y]: Vec, [dx, dy]: Vec, length: number): Vec => [x + dx * length, y + dy * length];

export function poseOf(l: Layout, { s, v, at, axes }: CurvilinearParams): Pose {
  const motion = motionAt(s, v, at);
  const car = toScreen(l, motion.at);
  const mark = (id: AxisId, unit: Vec, value: number): AxisMark => {
    const dir = flip(unit);
    return {
      id,
      dir,
      value,
      line: { from: step(car, dir, -0.35 * l.axis), to: step(car, dir, l.axis) },
      shadow: { from: car, to: step(car, dir, value * l.accel) },
    };
  };
  return {
    motion,
    car,
    heading: flip(motion.tangent),
    arrow: { from: car, to: step(car, flip(motion.acceleration), l.accel) },
    axes:
      axes === 'nt'
        ? [mark('t', motion.tangent, at), mark('n', motion.normal, motion.normalPart)]
        : [mark('r', motion.out, motion.radial), mark('θ', motion.across, motion.transverse)],
    radar: toScreen(l, RADAR),
    center: axes === 'nt' && motion.curvature > 0 ? toScreen(l, BEND_CENTER) : null,
  };
}

export const arrowLength = ({ from, to }: Arrow): number => Math.hypot(to[0] - from[0], to[1] - from[1]);
