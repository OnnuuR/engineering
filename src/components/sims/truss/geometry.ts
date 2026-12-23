import { directionOf, findForce, forcesOf, HEIGHT, LOAD, PANEL, SPAN, type Bar, type BarKind, type Found, type Point } from '@/lib/physics/truss';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Üstte bütün köprü, altta kesimin iki yanı büyütülmüş durur. Ekran koordinatı: x sağa, y
 * aşağı [px]. Ölçekler yalnızca tuvalin boyundan gelir: bir çerçevede bütün kuvvet oklarının kN başına boyu aynıdır.
 */
export type Px = readonly [x: number, y: number];

export interface Frame {
  /** Sol mesnedin x'i ve alt başlığın y'si */
  left: number;
  base: number;
  /** Metre ve kN başına piksel */
  scale: number;
  unit: number;
}
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Bütün köprü */
  over: Frame;
  /** Moment kollarının satırları (y): yükün ve sol tepkinin */
  arms: { load: number; left: number };
  /** Büyütme: kesimin yeri sabittir, köprü altından kayar. `shift`: sağ parçanın ayrıldığı uzaklık */
  zoom: { box: Box; cut: number; base: number; scale: number; unit: number; shift: number };
  /** Denge denkleminin satırları */
  sums: { x: number; width: number; rows: readonly [number, number, number]; size: number };
}

/** Mesnedin çubuğun altındaki boyu ve okun uçtan uzaklığı [px] */
export const FOOT = 12;
export const CLEAR = 3;
/** Çapraz kuvvetlerinin en büyük düşey bileşeni [kN] ve okun başlığa uzaklığı [px] */
const STEEPEST = 18;
const SPARE = 7;
/** Üstteki köprüde aranan çubukların kN başına kalınlığı [px] */
const THICKNESS = 0.25;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const side = compact ? 14 : 30;
  const scale = Math.min((width - 2 * side) / SPAN, compact ? Infinity : height * 0.1);
  const [load, left, top] = compact ? [10, 24, 42] : [14, 31, 53];
  const over: Frame = { left: (width - SPAN * scale) / 2, base: top + HEIGHT * scale, scale, unit: compact ? 1.2 : 1.6 };

  const box: Box = {
    left: compact ? 6 : 10,
    right: compact ? width - 6 : Math.round(width * 0.62),
    top: over.base + CLEAR + LOAD * over.unit + (compact ? 11 : 10),
    bottom: height - (compact ? 6 : 10),
  };
  // Büyütmede dikeyde 2 m'lik yükseklik ile yükün oku alt alta durur. Okların birimi yükseklikten çıkar: en büyük çapraz
  // kuvvetinin düşeyi (18 kN) yarım yüksekliği, yani bir metreyi aşmaz.
  const room = box.bottom - box.top - (compact ? 23 : 28) - 12;
  const zoomScale = Math.min((room + (LOAD * SPARE) / STEEPEST) / (HEIGHT + LOAD / STEEPEST), compact ? width * 0.17 : Infinity);
  const unit = Math.min(3, (zoomScale - SPARE) / STEEPEST);
  const base = box.bottom - LOAD * unit - 12;
  const cut = compact ? box.left + 8 + 0.75 * PANEL * zoomScale : box.left + 0.43 * (box.right - box.left);
  // Telefonda denklem alt başlığın altında, yükün okunun sağındadır; geniş ekranda büyütmenin yanında.
  const x = compact ? cut - 0.25 * PANEL * zoomScale + 8 : box.right + 18;
  const first = compact ? base + 13 + unit * 2 : (box.top + box.bottom) / 2 - 34;
  const step = compact ? 10 + unit * 2.7 : 32;
  return {
    width,
    height,
    compact,
    font: compact ? 12 : 13,
    over,
    arms: { load, left },
    zoom: { box, cut, base, scale: zoomScale, unit, shift: 1.2 * zoomScale },
    sums: { x, width: (compact ? box.right - 4 : width - 10) - x, rows: [first, first + step, first + 2 * step], size: compact ? 12 : Math.min(16, Math.max(12, 2 + width / 60)) },
  };
}

/** Büyütmenin çerçevesi: kesim (x) ekranda hep aynı yerdedir. */
export const zoomFrame = ({ zoom }: Layout, x: number): Frame => ({ left: zoom.cut - x * zoom.scale, base: zoom.base, scale: zoom.scale, unit: zoom.unit });

/** Metre yerinden piksele; `shift` ayrılan sağ parçanın kaymasıdır. */
export const place = (f: Frame, p: Point, shift = 0): Px => [f.left + p.x * f.scale + shift, f.base - p.y * f.scale];

/** Çubuğun x'teki noktası */
export const onBar = ({ from, to }: Bar, x: number): Point => ({ x, y: from.y + ((to.y - from.y) * (x - from.x)) / (to.x - from.x) });

export interface Arrow {
  tail: Px;
  tip: Px;
}

/**
 * Kesilen çubuğun sol parçaya uyguladığı kuvvet. Çekmede kesik uçtan dışarı, çubuk boyunca; basmada dışarıdan kesik uca.
 * Ok iki durumda da kesimin aynı yanındadır.
 */
export function barArrow(f: Frame, x: number, { bar, force }: Pick<Found, 'bar' | 'force'>): Arrow {
  const u = directionOf(bar);
  const end = place(f, onBar(bar, x));
  const at = (distance: number): Px => [end[0] + u.x * distance, end[1] - u.y * distance];
  const [near, far] = [at(CLEAR), at(CLEAR + Math.abs(force) * f.unit)];
  return force >= 0 ? { tail: near, tip: far } : { tail: far, tip: near };
}

/** Yük alt düğümden aşağı asılıdır; tepki mesnedin tabanına alttan basar. */
export const loadArrow = (f: Frame, a: number): Arrow => {
  const [x, y] = place(f, { x: a, y: 0 });
  return { tail: [x, y + CLEAR], tip: [x, y + CLEAR + LOAD * f.unit] };
};
export const reactionArrow = (f: Frame, at: number, force: number): Arrow => {
  const [x, y] = place(f, { x: at, y: 0 });
  return { tail: [x, y + FOOT + CLEAR + force * f.unit], tip: [x, y + FOOT + CLEAR] };
};

const KINDS: readonly BarKind[] = ['top', 'diagonal', 'bottom'];

/** x'teki kesimin bütün kuvvetleri; aranan çubuk ve öbür ikisi ayrı */
export function forcesAt(x: number, a: number, seek: BarKind): { sought: Found; others: Found[] } {
  return { sought: findForce(x, a, seek), others: KINDS.filter((kind) => kind !== seek).map((kind) => findForce(x, a, kind)) };
}

/** Üstteki köprüde aranan türdeki çubukların kalınlığı kuvvetle orantılıdır. */
export const mapOf = (seek: BarKind, a: number) => forcesOf(seek, a).map(({ bar, force }) => ({ bar, force, width: Math.abs(force) * THICKNESS }));

/** Büyütmede görünen düğüm: oku ve yazısı kutunun içinde kalır. */
export const inZoom = (l: Layout, x: number, node: number): boolean => zoomFrame(l, x).left + node * l.zoom.scale >= l.zoom.box.left + 7;
