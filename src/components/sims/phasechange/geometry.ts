import { SATURATION, heatingPath, saturation, type Phase, type Saturation } from '@/lib/physics/phasechange';
import { Q_RANGE, type Diagram } from '@/lib/sim/phasechange.sim';

/**
 * Sahnenin saf yerleşimi: üstte T-v ya da P-v diyagramı, tam altında v eksenini paylaşan yatay silindir, en altta
 * kütle ve hacim şeritleri. Diyagramın solundaki gösterge (termometre ya da basınç sütunu) düşey ekseni paylaşır.
 * Eksenler doğrusal ve sabittir: v = 0 silindirin kapalı ucu, 0 °C ve 0 kPa diyagramın alt kenarıdır.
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
  /** Diyagram: sol kenar v = 0, sağ kenar `V_FULL` */
  plot: Rect;
  /** Göstergenin tüpü; dikey ölçeği diyagramınkidir */
  gauge: Rect;
  /** Silindirin içi; yatay ölçeği diyagramınkidir */
  cylinder: Rect;
  /** Şeritler tam genişliktir: v ekseniyle hizalı değildirler, payı gösterirler */
  bands: { mass: Rect; volume: Rect };
}

/** [m³/kg]; ızgaranın en büyüğü 2,19'dur. */
export const V_FULL = 2.2;
/** [°C]; ızgaranın en sıcağı 224'tür. */
export const T_FULL = 240;
/** [kPa] */
export const P_FULL = 1100;
export const PISTON_W = 10;

export function computeLayout(width: number, height: number): Layout {
  const font = width < 600 ? 12 : 13;
  const x = width < 600 ? 62 : 66;
  const w = width - x - PISTON_W - 4;
  const band = (y: number): Rect => ({ x: 6, y, w: width - 12, h: 13 });
  const cylinderH = width < 600 ? 42 : 52;
  const cylinder = { x, y: height - 116 - cylinderH, w, h: cylinderH };
  const plot = { x, y: 28, w, h: cylinder.y - 9 - 28 };
  return {
    width,
    height,
    font,
    plot,
    gauge: { x: x - 17, y: plot.y, w: 8, h: plot.h },
    cylinder,
    bands: { mass: band(height - 59), volume: band(height - 21) },
  };
}

export const volumeX = (l: Layout, v: number): number => l.plot.x + (v / V_FULL) * l.plot.w;
/** Düşey eksen: T-v'de sıcaklık [°C], P-v'de basınç [kPa] */
export const levelY = (l: Layout, diagram: Diagram, value: number): number =>
  l.plot.y + l.plot.h * (1 - value / (diagram === 'tv' ? T_FULL : P_FULL));

/** Doyma çizgisinde, verilen alanın `value` olduğu ara durum */
function cut(key: 'p' | 't' | 'vg', value: number): Saturation {
  const i = SATURATION.findIndex((row, k) => k > 0 && (row[key] - value) * (SATURATION[k - 1]![key] - value) <= 0);
  const [a, b] = [SATURATION[i - 1]!, SATURATION[i]!];
  const f = (value - a[key]) / (b[key] - a[key]);
  return Object.fromEntries(Object.keys(a).map((id) => [id, a[id as keyof Saturation] * (1 - f) + b[id as keyof Saturation] * f])) as unknown as Saturation;
}
/** Kubbenin çizime sığan parçası: sağ kenardan (`V_FULL`) düşey eksenin tepesine */
const visible = (top: Saturation): readonly Saturation[] => {
  const right = cut('vg', V_FULL);
  return [right, ...SATURATION.filter(({ p }) => p > right.p && p < top.p), top];
};
const DOME: Readonly<Record<Diagram, readonly Saturation[]>> = { tv: visible(cut('t', T_FULL)), pv: visible(cut('p', P_FULL)) };

interface Curves {
  /** Doyma kubbesinin sıvı ve buhar kolu */
  dome: readonly [liquid: Pixel[], steam: Pixel[]];
  /** Seçilen basınçta 20 °C'den kaydırıcının sonuna kadar bütün yol ve şu ana dek geçilen kısmı */
  isobar: Pixel[];
  passed: Pixel[];
  /** Yatay çizginin uçları: doymuş sıvı ve doymuş buhar */
  ends: readonly [Pixel, Pixel];
  point: Pixel;
}

export function curvesOf(l: Layout, { diagram, p, q }: { diagram: Diagram; p: number; q: number }): Curves {
  const level = (s: { p: number; t: number }): number => levelY(l, diagram, diagram === 'tv' ? s.t : s.p);
  const path = (heat: number): Pixel[] => heatingPath(p, heat).map(({ t, v }) => [volumeX(l, v), level({ p, t })]);
  const passed = path(q);
  const s = saturation(p);
  const rows = DOME[diagram];
  return {
    dome: [
      [[volumeX(l, rows[0]!.vf), l.plot.y + l.plot.h], ...rows.map((row): Pixel => [volumeX(l, row.vf), level(row)])],
      rows.map((row): Pixel => [volumeX(l, row.vg), level(row)]),
    ],
    isobar: path(Q_RANGE.max),
    passed,
    ends: [[volumeX(l, s.vf), level(s)], [volumeX(l, s.vg), level(s)]],
    point: passed.at(-1)!,
  };
}

/** Çizimde kaybolmasın diye var olan bir parça en az bu kadar yer kaplar [px]. */
export const HAIRLINE = 1.5;

/** Silindirin içi: pistonun yüzü, sıvının (yatay silindirde altta) ve buharın kapladığı yer */
export function fillOf(l: Layout, { v, phase, steamVolume }: { v: number; phase: Phase; steamVolume: number }): { face: number; water: Rect | null; steam: Rect | null } {
  const { x, y, h } = l.cylinder;
  const w = Math.max(HAIRLINE, volumeX(l, v) - x);
  const depth = phase === 'liquid' ? h : phase === 'steam' ? 0 : Math.max(HAIRLINE, h * (1 - steamVolume));
  return {
    face: x + w,
    water: depth > 0 ? { x, y: y + h - depth, w, h: depth } : null,
    steam: depth < h ? { x, y, w, h: h - depth } : null,
  };
}

/** Şeridin iki parçası: buhar solda, sıvı su sağda; payı sıfır olmayan parça en az `HAIRLINE` genişliğindedir. */
export function splitOf({ x, y, w, h }: Rect, share: number): { steam: Rect; water: Rect } {
  const steam = share <= 0 ? 0 : share >= 1 ? w : Math.min(w - HAIRLINE, Math.max(HAIRLINE, share * w));
  return { steam: { x, y, w: steam, h }, water: { x: x + steam, y, w: w - steam, h } };
}
