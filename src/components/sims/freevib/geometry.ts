import { crossings, displacement, period, staticDeflection, type MassSpring } from '@/lib/physics/freevib';
import { FIRST_AMPLITUDE, FREEVIB_RANGES, type FreevibParams } from '@/lib/sim/freevib.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Solda aynı tavana asılı üç yay: boş yay ve çökme cetveli, birinci kütle, ikinci kütle.
 * Sağda iki kütlenin ortak zaman eksenindeki eğrileri. Düşeyde tek ölçek vardır (mm başına piksel) ve durumla
 * değişmez: kütlenin yeri ile eğrisinin o andaki noktası aynı yüksekliktedir.
 *
 * Denge çizgisi ekranda sabittir: yayın alt ucunun dengedeki yeridir. Boş yayın ucu ile onun arası tam olarak
 * δ'dır; statik çökme değişince tavanın alt yüzü yer değiştirir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu [px] */
  font: number;
  /** Uzunluk ölçeği [px/mm] */
  scale: number;
  /** Denge çizgisi [px] */
  eq: number;
  /** Boş yayın ve cetvelin, birinci ve ikinci kütlenin düşey eksenleri [px] */
  free: number;
  masses: readonly [number, number];
  /** Kütlenin eni ve boyu, 1 kg için [px]; alan kütleyle orantılıdır */
  body: { w: number; h: number };
  /** Zaman ekseni: t = 0'ın yeri ve `WINDOW` saniyenin boyu [px] */
  plot: { x: number; w: number };
}

/** Boş yayın boyu [mm]: 60 mm'lik genlikte, en küçük çökmede (24,5 mm) yay kapanmadan kısalabilir. */
export const FREE_LENGTH = 90;
/** Zaman ekseninin boyu [s]: en yavaş salınımın bir turu sığar, en hızlısının üç turu görünür. */
export const WINDOW = 1;
export const A_MAX = FREEVIB_RANGES.a.max;
const { m: MASS, k: STIFFNESS } = FREEVIB_RANGES;
/** Aralığın en büyük statik çökmesi [mm] */
const SAG_MAX = staticDeflection({ m: MASS.max, k: STIFFNESS.min }) * 1000;

/** Tavanın en ince hâli [px]: "yavaş gösterim" yazısı her durumda onun üstündedir. */
const CEILING_MIN = 22;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const body = compact ? { w: 15, h: 19 } : { w: 20, h: 21 };
  const foot = font + 10;
  const bodyMax = body.h * Math.sqrt(MASS.max);
  const scale = (height - CEILING_MIN - bodyMax - foot) / (FREE_LENGTH + SAG_MAX + A_MAX);
  const ruler = compact ? 28 : 64;
  const pitch = compact ? Math.min(44, Math.max(36, width * 0.13)) : Math.min(84, width * 0.1);
  const x = ruler + 2 * pitch + (compact ? 8 : 24);
  return {
    width,
    height,
    compact,
    font,
    scale,
    eq: CEILING_MIN + (FREE_LENGTH + SAG_MAX) * scale,
    free: compact ? 12 : 26,
    masses: [ruler + pitch / 2, ruler + 1.5 * pitch],
    body,
    // Sağda yer değiştirme eksenin sayıları durur ("−60").
    plot: { x, w: width - (compact ? 38 : 46) - x },
  };
}

/** Denge çizgisinden `mm` yukarısı */
export const levelY = (l: Layout, mm: number): number => l.eq - mm * l.scale;
export const timeX = (l: Layout, t: number): number => l.plot.x + (t / WINDOW) * l.plot.w;
export const ceilingY = (l: Layout, sag: number): number => levelY(l, FREE_LENGTH + sag);

type Point = readonly [number, number];
export interface Scene {
  /** Statik çökme [mm] */
  sag: number;
  /** Bir turun süresi [s] */
  period: number;
  /** Kütlenin çizilen eni ve boyu [px] */
  body: { w: number; h: number };
  /** Yay telinin kalınlığı [px], yay katsayısıyla orantılı */
  wire: number;
  first: Point[];
  second: Point[];
  /** İki eğrinin de denge çizgisini kestiği noktalar */
  nodes: Point[];
}

const SAMPLES = 200;
const systemOf = ({ m, k }: FreevibParams): MassSpring => ({ m, k });

export function sceneOf(l: Layout, params: FreevibParams): Scene {
  const system = systemOf(params);
  const curve = (amplitude: number): Point[] =>
    Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const t = (i / SAMPLES) * WINDOW;
      return [timeX(l, t), levelY(l, displacement(system, amplitude, t))] as const;
    });
  const side = Math.sqrt(params.m);
  return {
    sag: staticDeflection(system) * 1000,
    period: period(system),
    body: { w: l.body.w * side, h: l.body.h * side },
    wire: params.k / 125,
    first: curve(FIRST_AMPLITUDE),
    second: curve(params.a),
    nodes: crossings(system, WINDOW).map((t) => [timeX(l, t), l.eq] as const),
  };
}

export interface Moment {
  /** Bırakılmadan beri geçen süre [s] */
  t: number;
  /** İki kütlenin yer değiştirmesi [mm], yukarı artı */
  x: readonly [number, number];
}

export function momentAt(params: FreevibParams, t: number): Moment {
  const system = systemOf(params);
  return { t, x: [displacement(system, FIRST_AMPLITUDE, t), displacement(system, params.a, t)] };
}
