import { driftAt, layerGap, rowGap, unitCell, type Frame, type Letter, type Structure, type Vector } from '@/lib/physics/crystal';
import { LAYERS } from '@/lib/sim/crystal.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte ışık masasının tepeden görünüşü, altında aynı yığının yandan görünüşü (bir bilye sırası
 * boyunca). İki görünüşün yatay ekseni aynı yöndür: katın kayması ikisinde de aynı yana gider. Ölçekler tuvalden gelir,
 * yapıya ve kat sayısına bağlı değildir.
 */
interface Rect {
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
  /** Tepeden görünüş; `r`: bilyenin yarıçapı [px] */
  top: Rect & { r: number };
  /** Yandan görünüş: kat harflerinin sütunu, katların sol kenarı, sağ sınırı, camın yüksekliği, bilyenin yarıçapı ve en yüksek yığının tepesi */
  side: { letters: number; left: number; right: number; base: number; r: number; crown: number };
  /** Başlık satırlarının yüksekliği (yazının ortası) */
  captions: { top: number; side: number };
  /** Birim hücrenin kutusu ve ölçeği [px/R]; anahtar kapalıyken yer ayrılmaz */
  cell: (Rect & { scale: number }) | null;
}

/** Yığının üstünde ışınlara kalan pay [R] */
const RAY = 1.2;
/** Altı katlı sıkı yığının boyu, ışınların payıyla [R] */
const STACK_HEIGHT = 2 + (LAYERS.max - 1) * layerGap('sph') + RAY;
/** Altı katta YMK'nin tepesi bu kadar yana kayar [R]; sütun sayısı kayma sığacak biçimde seçilir. */
const DRIFT = driftAt('ymk', LAYERS.max - 1);
/** Kat harflerinin sütununun eni [px] */
const LETTERS = 20;
/** En geniş ve en yüksek birim hücrenin (altıgen prizma) çizimdeki boyları [R] */
const CELL_W = 6.1;
const CELL_H = 5.2;

export function computeLayout(width: number, height: number, cell: boolean): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 600 ? 12 : 13;
  const base = height - 9;
  if (compact) {
    const r = Math.min(16, Math.max(11, width * 0.0425));
    const crown = base - STACK_HEIGHT * r;
    const caption = crown - 9;
    const top = { x: 4, y: 24, w: width - 8, h: caption - 13 - 24 };
    const box = cell ? { x: width * 0.63, y: crown + 2, w: width * 0.37 - 4, h: height - 20 - crown - 2 } : null;
    return {
      width, height, compact, font,
      top: { ...top, r: Math.min(top.w / 11, top.h / 6.5) },
      side: { letters: 4, left: 4 + LETTERS, right: box ? box.x - 6 : width - 4, base, r, crown },
      captions: { top: 12, side: caption },
      cell: box && { ...box, scale: Math.min(box.w / CELL_W, box.h / CELL_H) },
    };
  }
  const split = Math.round(width * 0.56);
  const top = { x: 4, y: 24, w: split - 8, h: height - 28 };
  const letters = split + 8;
  const left = letters + LETTERS;
  const right = width - 4;
  // Birim hücre açılınca yandan görünüş küçülüp ona yer açar; kapalıyken sütunu doldurur.
  const r = cell ? (height - 62) / (STACK_HEIGHT + 8.4) : Math.min((height - 33) / STACK_HEIGHT, (right - left) / (2 + DRIFT + 3 * rowGap('ymk')));
  const crown = base - STACK_HEIGHT * r;
  const caption = cell ? crown - 9 : 12;
  const box = cell ? { x: letters, y: 24, w: right - letters, h: caption - 12 - 24 } : null;
  return {
    width, height, compact, font,
    top: { ...top, r: Math.min(top.w / 11, top.h / 7) },
    side: { letters, left, right, base, r, crown },
    captions: { top: 12, side: caption },
    cell: box && { ...box, scale: Math.min(box.w / CELL_W, box.h / CELL_H) },
  };
}

/** Tepeden görünüşün penceresi [R]; ortasında ilk katın bir bilyesi durur. */
export function topFrame({ top: { w, h, r } }: Layout): Frame {
  return { left: -w / 2 / r, right: w / 2 / r, top: -h / 2 / r, bottom: h / 2 / r };
}
export const topPlace = ({ top: { x, y, w, h, r } }: Layout, [u, v]: readonly [number, number]): Pixel => [x + w / 2 + u * r, y + h / 2 + v * r];

/** Yandan görünüşte bir kattaki bilye sayısı: altı kat YMK de sığar. Sıkı katlı iki yapıda aynıdır. */
export function sideColumns({ side: { left, right, r } }: Layout, structure: Structure): number {
  return Math.floor(((right - left) / r - 2 - (structure === 'hmk' ? driftAt('hmk', 1) : DRIFT)) / rowGap(structure) + 1e-9) + 1;
}
/** Yandan görünüşte, kattaki `column` numaralı bilyenin merkezi */
export const sidePlace = ({ side }: Layout, structure: Structure, layer: number, column: number): Pixel => [
  side.left + (1 + driftAt(structure, layer) + column * rowGap(structure)) * side.r,
  side.base - (1 + layer * layerGap(structure)) * side.r,
];

/** Eğik çizim: derinlik (y) sağa ve yukarı açılır. */
const oblique = ([x, y, z]: Vector): Pixel => [x + 0.36 * y, -(z + 0.24 * y)];
/** Birim hücredeki bilyelerin çizilen yarıçapı [R]: aralarındaki boşluk görünsün diye küçüktür. */
export const CELL_BALL = 0.36;

interface CellDrawing {
  /** Arkadan öne */
  balls: Array<{ at: Pixel; letter: Letter }>;
  edges: Array<readonly [Pixel, Pixel]>;
  planes: Array<{ corners: Pixel[]; letter: Letter }>;
}
/** Birim hücrenin kutusuna ortalanmış çizimi; ölçek üç yapıda aynıdır. */
export function cellDrawing({ cell }: Layout, structure: Structure): CellDrawing {
  if (!cell) return { balls: [], edges: [], planes: [] };
  const { atoms, edges, planes } = unitCell(structure);
  const flat = atoms.map(({ at }) => oblique(at));
  const middle = [0, 1].map((axis) => {
    const values = flat.map((p) => p[axis as 0 | 1]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  }) as [number, number];
  const place = (at: Vector): Pixel => {
    const [u, v] = oblique(at);
    return [cell.x + cell.w / 2 + (u - middle[0]) * cell.scale, cell.y + cell.h / 2 + (v - middle[1]) * cell.scale];
  };
  return {
    balls: [...atoms].sort((p, q) => q.at[1] - p.at[1] || p.at[2] - q.at[2]).map(({ at, letter }) => ({ at: place(at), letter })),
    edges: edges.map(([p, q]) => [place(p), place(q)] as const),
    planes: planes.map(({ corners, letter }) => ({ corners: corners.map(place), letter })),
  };
}
