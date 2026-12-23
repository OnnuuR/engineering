import { COOLING, HAZ_T, MELTING_T, halfWidth, isotherm, sectionEdge, widestAt, type Weld } from '@/lib/physics/weld';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Üstte levhanın üstten görünüşü: ark sağa ilerler, kuyruğu ve bıraktığı iz solundadır. Altta
 * dikişe dik kesit, en altta soğuma süresinin renk şeridi. Ölçekler yalnızca tuvalin boyundan gelir: milimetre her
 * durumda aynı pikseldir.
 */
export type Point = readonly [x: number, y: number];

/** En uzun kuyruk ve en geniş yarısı [mm]: 10 mm levha, 1,2 kJ/mm, 150 °C */
export const LONGEST = 254;
export const WIDEST = 18.5;
/** Arkın önünde görünen levha [mm] */
const AHEAD = 10;
/** Kesitteki en kalın levha [mm] */
const THICKEST = 30;
/** Kenar payı ve kaynak yönünü gösteren okun boyu [px] */
export const PAD = 8;
export const ARROW = 26;
/** Renk şeridinin iki ucu [s]: bütün ayarların süreleri arasında kalır. */
export const STRIP = { shortest: 1.8, longest: 37 } as const;

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Üstten bakış: milimetre başına piksel, arkın yeri, dikişin ekseni, levha; başlık, ölçü çizgisi ve yazısı */
  top: { scale: number; arc: number; axis: number; plate: Box; title: number; span: number; caption: number };
  /** Kesit: milimetre başına piksel, dikişin ekseni, üst yüz; başlık ve adların satırı */
  section: { scale: number; axis: number; surface: number; title: number; names: number };
  /** Renk şeridi ve altındaki adlar */
  strip: Box & { names: number };
}

export function computeLayout(width: number, height: number): Layout {
  const scale = (width - 2 * PAD) / (LONGEST + AHEAD);
  const plate = { left: 0, right: width, top: 24, bottom: 34 + 2 * WIDEST * scale };
  const [span, caption, title, names, surface] = [9, 22, 46, 66, 83].map((below) => plate.bottom + below) as [number, number, number, number, number];
  const strip = { left: PAD, right: width - PAD, top: height - 32, bottom: height - 22, names: height - 11 };
  return {
    width,
    height,
    font: width < COMPACT_STAGE_BELOW ? 12 : 13,
    top: { scale, arc: width - PAD - AHEAD * scale, axis: (plate.top + plate.bottom) / 2, plate, title: 12, span, caption },
    // Şeridin işareti ile en kalın levhanın altı arasında boşluk kalır.
    section: { scale: (strip.top - 15 - surface) / THICKEST, axis: width / 2, surface, title, names },
    strip,
  };
}

/** Üstten bakışta, arka göre `x` mm önde (artı) ya da arkada (eksi) olan nokta */
export const topX = (l: Layout, x: number): number => l.top.arc + x * l.top.scale;

/** Eş sıcaklık eğrisinin içi: üst yarı ve aynadaki eşi */
function warmer(l: Layout, weld: Weld, t: number): Point[] {
  const upper = isotherm(weld, t);
  const at = ([x, y]: readonly [number, number], side: 1 | -1): Point => [topX(l, x), l.top.axis - side * y * l.top.scale];
  return [...upper.map((point) => at(point, 1)), ...upper.slice(1, -1).reverse().map((point) => at(point, -1))];
}

/** Kuyruk: 500, 800 ve 1500 °C'den sıcak bölgeler. İlk ikisinin arası, süresi ölçülen parçadır. */
export const cometOf = (l: Layout, weld: Weld): { band: Point[]; hot: Point[]; liquid: Point[] } => ({
  band: warmer(l, weld, COOLING.to),
  hot: warmer(l, weld, COOLING.from),
  liquid: warmer(l, weld, MELTING_T),
});

/** Kuyruğun ardında kalan iz: ortada dikiş, iki yanında ITAB. Ön uçları kuyruğun altında kalır. */
export function trailOf(l: Layout, weld: Weld): { bead: Box; haz: readonly [Box, Box] } {
  const [bead, outer] = [halfWidth(weld, MELTING_T), halfWidth(weld, HAZ_T)].map((y) => y * l.top.scale) as [number, number];
  const strip = (t: number, top: number, bottom: number): Box => ({ left: 0, right: topX(l, widestAt(weld, t)), top: l.top.axis + top, bottom: l.top.axis + bottom });
  return { bead: strip(MELTING_T, -bead, bead), haz: [strip(HAZ_T, -outer, -bead), strip(HAZ_T, bead, outer)] };
}

/** Kesit: levha, dikişin ve ITAB'ın dış sınırları. Sınırlar ince levhada alt yüze varabilir. */
export function sectionOf(l: Layout, weld: Weld): { plate: Box; haz: Point[]; bead: Point[] } {
  const { scale, axis, surface } = l.section;
  const within = (t: number): Point[] => {
    const edge = sectionEdge(weld, t);
    const at = ([y, z]: readonly [number, number], side: 1 | -1): Point => [axis + side * y * scale, surface + z * scale];
    return [...edge.map((point) => at(point, 1)), ...edge.slice().reverse().map((point) => at(point, -1))];
  };
  return { plate: { left: 0, right: l.width, top: surface, bottom: surface + weld.thickness * scale }, haz: within(HAZ_T), bead: within(MELTING_T) };
}

/**
 * Soğuma süresinin renk şeridindeki yeri: 0 en uzun (yumuşak uç), 1 en kısa (sert uç). Sertlik süreyle değil, sürenin
 * logaritmasıyla değişir; şerit de öyle bölünür. Bir sertlik değeri değildir.
 */
export function quickness(t85: number): number {
  const { shortest, longest } = STRIP;
  return Math.min(1, Math.max(0, Math.log(longest / t85) / Math.log(longest / shortest)));
}

/** Şeritte işaretin yeri: sert uç solda */
export const stripX = (l: Layout, quick: number): number => l.strip.right - quick * (l.strip.right - l.strip.left);
