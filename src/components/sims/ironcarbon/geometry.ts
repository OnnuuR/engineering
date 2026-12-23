import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: diyagramın çelik bölgesi, büyütülmüş bağ çizgisi (tahterevalli) ve şematik mikroyapı.
 * Ölçekler tuvalden gelir, duruma bağlı değildir. Tahterevallinin boyu sabittir: kollar yalnızca ORAN gösterir.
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
  compact: boolean;
  font: number;
  /** Diyagram: sol kenar %0 C, sağ kenar %2,14 C; üst kenar 1000 °C, alt kenar 400 °C */
  plot: Rect;
  /** Tahterevalli: `x1`-`x2` kolların uçları, `y` kolun yüksekliği, `left`-`right` yazıların sınırı */
  beam: { left: number; right: number; x1: number; x2: number; y: number };
  /** Mikroyapı: `cols` tane yan yana, `rows` sıra; kutu tanelerin tam bir döşemesidir */
  micro: Rect & { cols: number; rows: number; radius: number };
}

export const T_TOP = 1000;
export const T_BOTTOM = 400;
export const C_FULL = 2.14;
/** Payı %100 olan kutunun boyu ve bütün kutuların eni [px] */
export const BOX_FULL = 36;
export const BOX_W = 30;
/** Perlit çizgilerinin aralığı [px]; sementit çizgisinin kalınlığı bunun, sementitin perlitteki payı kadarıdır */
export const LAMELLA_PITCH = 8;
const ROOT3 = Math.sqrt(3);

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 600 ? 12 : 13;
  const split = compact ? width : Math.round(width * 0.56);
  const x = compact ? 46 : 52;
  // En ve boyun oranı h/w = (√3/2)·sıra/sütun iken dikdörtgen, altıgen döşemenin tam bir tekrarıdır:
  // görünen alan oranı kırpılan tanelerle birlikte de çekirdeğin payına eşittir.
  const avail = compact ? width - 8 : width - split - 22;
  const cols = compact ? Math.round(avail / 51) : 4;
  const rows = compact ? 2 : 4;
  const w = avail;
  const h = (ROOT3 / 2) * (rows / cols) * w;
  const micro = {
    x: compact ? 4 : split + 14,
    y: compact ? height - h - 22 : Math.round((height - h - 44) / 2) + 14,
    w, h, cols, rows, radius: w / cols / ROOT3,
  };
  const beamY = compact ? micro.y - 64 : height - 48;
  const y = 26;
  const plotBottom = beamY - BOX_FULL - 44;
  return {
    width,
    height,
    compact,
    font,
    plot: { x, y, w: split - (compact ? 6 : 10) - x, h: plotBottom - y },
    beam: { left: 4, right: split - 4, x1: 4 + 2 + BOX_W / 2, x2: split - 4 - 2 - BOX_W / 2, y: beamY },
    micro,
  };
}

export const carbonX = (l: Layout, c: number): number => l.plot.x + (c / C_FULL) * l.plot.w;
export const tempY = (l: Layout, t: number): number => l.plot.y + ((T_TOP - t) / (T_TOP - T_BOTTOM)) * l.plot.h;
export const place = (l: Layout, c: number, t: number): Pixel => [carbonX(l, c), tempY(l, t)];
/** Alaşımın bileşimi, iki ucun arasında aynı oranda: dayanağın yeri */
export const fulcrumX = (l: Layout, left: number, c: number, right: number): number =>
  l.beam.x1 + ((c - left) / (right - left)) * (l.beam.x2 - l.beam.x1);

/** Tepesi yukarıda altıgen */
export const hexagon = ([cx, cy]: Pixel, radius: number): Pixel[] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return [cx + radius * Math.cos(a), cy + radius * Math.sin(a)];
  });

/** Mikroyapı kutusunu örten tanelerin merkezleri; kenarda kalanlar kutuyla kırpılır. */
export function grainCentres({ micro }: Layout): Pixel[] {
  const pitch = micro.radius * ROOT3;
  const centres: Pixel[] = [];
  for (let row = 0; row <= micro.rows; row++)
    for (let col = 0; col <= micro.cols; col++) {
      const x = micro.x + (col + (row % 2 === 0 ? 0 : 0.5)) * pitch;
      centres.push([x, micro.y + row * 1.5 * micro.radius]);
    }
  return centres;
}

/** Çekirdeğin alanı tanenin `core` katı olsun diye yarıçap karekökle küçülür. */
export const coreRadius = (radius: number, core: number): number => radius * Math.sqrt(core);

/** Dışbükey çokgenin içinden geçen, `angle` doğrultusunda, `pitch` aralıklı koşut çizgiler */
export function hatch(polygon: readonly Pixel[], [cx, cy]: Pixel, angle: number, pitch: number): Array<readonly [Pixel, Pixel]> {
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const across = polygon.map(([x, y]) => -(x - cx) * uy + (y - cy) * ux);
  const reach = Math.max(...across.map(Math.abs));
  const lines: Array<readonly [Pixel, Pixel]> = [];
  for (let k = -Math.ceil(reach / pitch); k <= reach / pitch; k++) {
    const offset = (k + 0.5) * pitch;
    const hits: Pixel[] = [];
    polygon.forEach((from, i) => {
      const j = (i + 1) % polygon.length;
      const [a, b] = [across[i]! - offset, across[j]! - offset];
      if (a < 0 === b < 0) return;
      const s = a / (a - b);
      hits.push([from[0] + s * (polygon[j]![0] - from[0]), from[1] + s * (polygon[j]![1] - from[1])]);
    });
    if (hits.length === 2) lines.push([hits[0]!, hits[1]!]);
  }
  return lines;
}
