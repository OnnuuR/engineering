import { balanceOf, inputRange, type Linkage, type Motion, type Point } from '@/lib/physics/fourbar';
import { LONGEST } from '@/lib/sim/fourbar.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: mekanizmanın kutusu ve terazinin kutusu. İki ölçek de en uzun çubuktan gelir ve hiçbir
 * kontrolle değişmez.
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
  compact: boolean;
  font: number;
  linkage: Rect;
  balance: Rect;
  /** Mekanizmanın ölçeği [px/cm] */
  scale: number;
  /** Terazi kollarının ölçeği [px/cm] */
  armScale: number;
}

/** Terazinin eğimi: her cm fark 8°, 20°'de dayanır (gerçek bir tahterevalli gibi). */
const TILT_PER_CM = (8 * Math.PI) / 180;
export const TILT_STOP = (20 * Math.PI) / 180;
/** Çubukların çizildiği kalınlığın kutudaki payı [px] */
const MARGIN = 7;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const row = font + 12;
  const side = 4;
  /** Kollar en çok iki en uzun çubuk boyundadır. */
  const armFor = (w: number) => (w / 2 - MARGIN) / (2 * LONGEST);
  const reachOf = (arm: number) => Math.ceil(2 * LONGEST * arm * Math.sin(TILT_STOP)) + MARGIN;
  const box = (rect: Rect, balance: Rect): Layout => ({
    width,
    height,
    compact,
    font,
    linkage: rect,
    balance,
    scale: Math.min((rect.w - 2 * MARGIN) / (3 * LONGEST), (rect.h - 2 * MARGIN) / (2 * LONGEST)),
    armScale: armFor(balance.w),
  });
  // Üstte tür, altta aktarma açısı birer satırdır; terazinin altında iki satır yazı vardır.
  if (compact) {
    const w = width - 2 * side;
    const h = 2 * reachOf(armFor(w));
    const top = height - 2 * row - h;
    return box({ x: side, y: row, w, h: top - 2 * row }, { x: side, y: top, w, h });
  }
  const left = Math.round(width * 0.62);
  const w = width - left - side;
  const h = 2 * reachOf(armFor(w));
  return box({ x: side, y: row, w: left - 16 - side, h: height - 2 * row }, { x: left, y: Math.round((height - h - 2 * row) / 2), w, h });
}

export type Project = (point: Point) => Point;

/** Sabit çubuğun ortası kutunun ortasındadır. */
export function projectOf({ linkage: { x, y, w, h }, scale }: Layout, link: Linkage): Project {
  const [x0, y0] = [x + w / 2 - (scale * link.d) / 2, y + h / 2];
  return ([px, py]) => [x0 + scale * px, y0 - scale * py];
}

export type Role = 'a' | 'b' | 'c' | 'd';
export interface Bar {
  role: Role;
  from: Point;
  to: Point;
}

/**
 * Terazinin iki kolu çubukların kendisidir, uç uca: solda en uzun ile en kısa, sağda öbür ikisi. Eğim (artı: sol
 * aşağıda) toplamların farkıyla büyür. `level`: kapı kilitliyken terazi yataydır.
 */
export function balanceBars(l: Layout, link: Linkage, level = false): { pivot: Point; tilt: number; bars: Bar[] } {
  const { balance, armScale } = l;
  const pivot: Point = [balance.x + balance.w / 2, balance.y + balance.h / 2];
  const tilt = level ? 0 : Math.max(-TILT_STOP, Math.min(TILT_STOP, balanceOf(link).excess * TILT_PER_CM));
  const [s, p, q, longest] = (['a', 'b', 'c', 'd'] as const).toSorted((x, y) => link[x] - link[y]) as [Role, Role, Role, Role];
  const place = (distance: number): Point => [pivot[0] + armScale * distance * Math.cos(tilt), pivot[1] - armScale * distance * Math.sin(tilt)];
  const arm = (sign: 1 | -1, inner: Role, outer: Role): Bar[] => [
    { role: inner, from: pivot, to: place(sign * link[inner]) },
    { role: outer, from: place(sign * link[inner]), to: place(sign * (link[inner] + link[outer])) },
  ];
  return { pivot, tilt, bars: [...arm(-1, longest, s), ...arm(1, q, p)] };
}

/** Bir çevrimin süresi [s] ve durağan karenin yeri: giriş ne sınırında ne düz dizilmiş konumdadır. */
export const SECONDS_PER_TURN = 6;
export const restMotion = (link: Linkage): Motion => {
  const range = inputRange(link);
  return { phase: range.full || range.reach < Math.PI / 2 ? 1.1 : Math.acos(1.1 / range.reach), side: 1 };
};
