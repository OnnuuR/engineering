import { MANOMETER_RANGES, TUBE } from '@/lib/sim/manometer.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { angleMark, axisPath, axisPoint, drawsLength, heightMark, lengthMark, rightStation, toPixel, type Layout, type Point, type SceneState } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf). Her yazı gösterdiği şeyin yanındaki en yakın boş yere konur: boruya, ölçü çizgilerine,
 * tanka ve öbür yazılara binmez. Zorunlu yazılar (basınçlar, h ve yatık kolda okunabilen L) her durumda yazılır; öbürleri yer
 * yoksa düşer, değerleri tabloda durur.
 */
export type Tone = 'text' | 'muted' | 'pressure' | 'height' | 'length' | 'warn';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight: 400 | 700;
  tone: Tone;
  box: Box;
}

/** Yazıların arasında kalan boşluk [px] */
const GAP = 2;
type Direction = readonly [x: number, y: number];
const D = Math.SQRT1_2;
const RIGHT: Direction = [1, 0];
const LEFT: Direction = [-1, 0];
const UP: Direction = [0, -1];
const DOWN: Direction = [0, 1];
const UP_RIGHT: Direction = [D, -D];
const UP_LEFT: Direction = [-D, -D];
const DOWN_RIGHT: Direction = [D, D];
const DOWN_LEFT: Direction = [-D, D];
/** Yatay çizginin hemen altında ve üstünde, sağa doğru */
const BELOW_LINE: Direction = [0.9, 0.42];
const ABOVE_LINE: Direction = [0.9, -0.42];

/** Kırık çizgiyi üç pikselde bir kutuya böler; `half` çizginin yarı kalınlığıdır. */
function band(points: readonly Point[], half: number): Box[] {
  return points.slice(1).flatMap((to, i) => {
    const from = points[i]!;
    const parts = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 3));
    return Array.from({ length: parts + 1 }, (_, k): Box => {
      const [x, y] = [from[0] + ((to[0] - from[0]) * k) / parts, from[1] + ((to[1] - from[1]) * k) / parts];
      return { left: x - half, right: x + half, top: y - half, bottom: y + half };
    });
  });
}

/** Yazıların üstüne binmeyeceği şekiller */
function obstacles(l: Layout, s: SceneState, angled: boolean): Box[] {
  const { tilt } = s.params;
  const tube = band(axisPath(l, tilt, 0, rightStation(tilt, TUBE.arm)), l.bore / 2 + l.wall);
  if (s.locked) return [...tube, l.tank];
  if (s.spills) return [...tube, l.tank, l.panel];
  const mark = heightMark(l, s);
  const length = lengthMark(l, s);
  const angle = angled && angleMark(l, tilt);
  const [start, end] = lineEnds(l, s);
  return [
    ...tube,
    l.tank,
    l.panel,
    // Yatay çizgi ve ardından h'nin dibine uzanan hiza çizgisi
    { left: start[0], right: Math.max(end[0], mark ? mark.x + 4 : 0), top: start[1] - 1, bottom: end[1] + 1 },
    ...(mark ? [{ left: mark.x - 4, right: mark.x + 4, top: mark.top, bottom: mark.bottom }, { left: Math.min(mark.from, mark.x), right: Math.max(mark.from, mark.x), top: mark.top - 1, bottom: mark.top + 1 }] : []),
    ...(length && drawsLength(length) ? band(length, 4.5) : []),
    ...(angle ? [...band(angle.base, 1), ...band(angle.arc, 1)] : []),
  ];
}

/** Yatay çizginin iki ucu [px]: soldaki dalgıçtan sağdakine. Açık kolun dışına uzamaz: orada aynı düzeyde havanın basıncı vardır. */
export const lineEnds = (l: Layout, { params, at }: SceneState): [Point, Point] => [toPixel(l, axisPoint(params.tilt, at.leftEnd)), toPixel(l, axisPoint(params.tilt, at.rightEnd))];

/**
 * Yazıların yerleri. Eğim yayı yer kaplar: zorunlu bir yazı onun yüzünden sığmıyorsa yerleşim yaysız yeniden kurulur
 * (`angled`). Yay, θ yazısı yerleşmişse çizilir.
 */
export function placeLabels(l: Layout, s: SceneState, measure: Measure, angled = true): Placed[] {
  const { font, tank } = l;
  const { tilt, p } = s.params;
  const small = font - 1;
  const placed: Placed[] = [];
  const blocks = obstacles(l, s, angled);
  let cramped = false;
  const make = (id: string, text: string, [x, y]: Point, align: Placed['align'], tone: Tone, size = font, weight: Placed['weight'] = 700, width = measure(text, size, weight)): Placed => ({
    id, text, x, y, align, tone, size, weight, box: textBox(x, y, width, size, align, 'middle'),
  });
  const free = ({ box }: Placed): boolean =>
    box.left >= 1 && box.right <= l.width - 1 && box.top >= 1 && box.bottom <= l.height - 1 &&
    !blocks.some((other) => overlaps(other, box, 1)) && !placed.some((other) => overlaps(other.box, box, GAP + 1, GAP));
  /**
   * Çapalardan uzaklaşarak, yönleri sırayla deneyerek bulunan ilk boş yer: yakın yer uzak yerden önce gelir. Zorunlu yazı
   * sığmazsa bir ve iki punto küçüğüyle yeniden denenir; öbürü düşer.
   */
  const near = (id: string, text: string, anchors: readonly Point[], ways: readonly Direction[], tone: Tone, options: { from?: number; to?: number; size?: number; must?: boolean; weight?: Placed['weight'] } = {}): boolean => {
    const { from = 6, to = 40, size = font, must = false, weight = 700 } = options;
    for (const at of must ? [size, size - 1, size - 2] : [size]) {
      const width = measure(text, at, weight);
      for (let far = from; far <= to; far += 2) {
        for (const [ax, ay] of anchors) {
          for (const [dx, dy] of ways) {
            const label = make(id, text, [ax + dx * far, ay + dy * far], dx > 0.3 ? 'left' : dx < -0.3 ? 'right' : 'center', tone, at, weight, width);
            if (free(label)) return placed.push(label) > 0;
          }
        }
      }
    }
    cramped ||= must;
    return must && placed.push(make(id, text, anchors[0]!, 'left', tone)) > 0;
  };
  /** Bir ölçü çizgisinin üstündeki yerler, ortasından uçlarına doğru */
  const along = ([a, b]: readonly [Point, Point]): Point[] => [0.5, 0.65, 0.35, 0.8, 0.2, 0.95].map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);

  // Tank: adı ve gazın basıncı, kutunun içinde.
  const middle = (tank.left + tank.right) / 2;
  const step = (tank.bottom - tank.top) / 4;
  placed.push(make('tank', 'gaz tankı', [middle, tank.top + 1.1 * step], 'center', 'muted', small, 400));
  if (!s.locked) placed.push(make('p', `p ${s.texts.p}`, [middle, tank.bottom - 1.2 * step], 'center', 'pressure'));

  const mouth = toPixel(l, axisPoint(tilt, rightStation(tilt, TUBE.arm)));
  const half = l.bore / 2 + l.wall;
  const steep = tilt > 45;
  if (s.spills) {
    const [ways, options] = [steep ? [RIGHT, DOWN_RIGHT, LEFT, UP] : [UP, UP_LEFT, DOWN, LEFT], { from: half + 4, to: 120 }] as const;
    if (!near('spill', 'sıvı taşıyor', [mouth], ways, 'warn', options)) near('spill', 'taşıyor', [mouth], ways, 'warn', { ...options, must: true });
  }
  if (s.locked || s.spills) {
    near('air', 'hava', [mouth], steep ? [RIGHT, UP_RIGHT, LEFT] : [UP, UP_LEFT, LEFT], 'muted', { from: half + 3, size: small, weight: 400 });
    return placed;
  }

  // Çizginin iki ucunda aynı basınç, dalgıçların yanında: solda borunun solunda, sağda borunun sağında ya da altında.
  const [start, end] = lineEnds(l, s);
  near('left', s.texts.level, [[start[0] - half, start[1]]], [LEFT, DOWN_LEFT, UP_LEFT], 'pressure', { from: 3, to: 30, must: true });
  near('right', s.texts.level, [end], tilt === MANOMETER_RANGES.tilt.max ? [RIGHT] : [BELOW_LINE, DOWN, DOWN_RIGHT, RIGHT, ABOVE_LINE, DOWN_LEFT], 'pressure', { from: half + 3, to: half + 30, must: true });

  const mark = heightMark(l, s);
  if (mark) near('h', `h ${s.texts.h}`, along([[mark.x + 1, mark.bottom], [mark.x + 1, mark.top]]), p < 0 && tilt <= 55 ? [RIGHT, UP_RIGHT, UP, DOWN_RIGHT] : [RIGHT, UP_RIGHT, DOWN_RIGHT, DOWN, DOWN_LEFT], 'height', { from: 5, to: 150, must: true });
  const line = lengthMark(l, s);
  if (line && !near('length', `L ${s.texts.length}`, along(line), [UP_LEFT, UP, LEFT], 'length', { from: 5, to: 22 })) {
    // Dike yakın kolda iki kolun arası yazıya dardır: L, h yazısının altına ya da üstüne, orası da doluysa kolun öbür yanına geçer.
    const { left, right, top, bottom } = placed.find(({ id }) => id === 'h')!.box;
    near('length', `L ${s.texts.length}`, [[(left + right) / 2, (top + bottom) / 2], ...along(line)], [DOWN, UP, RIGHT, DOWN_RIGHT], 'length', { from: font + GAP, to: 150, must: true });
  }
  if (p > 0) near('zero', '0,0\u202fkPa', [toPixel(l, axisPoint(tilt, s.at.rightSurface))], steep ? [RIGHT, UP_RIGHT] : [UP_RIGHT, UP, UP_LEFT], 'pressure', { from: half + 3, to: half + 34, size: small });
  const angle = angled && angleMark(l, tilt);
  if (angle) {
    near('tilt', `θ ${s.texts.tilt}`, [angle.arc[6]!], [RIGHT, DOWN_RIGHT, DOWN], 'muted', { from: 4, to: 34, size: small });
  }
  near('air', 'hava', [mouth], steep ? [RIGHT, UP_RIGHT] : [UP, UP_LEFT, DOWN], 'muted', { from: half + 3, size: small, weight: 400 });
  return cramped && angled ? placeLabels(l, s, measure, false) : placed;
}
