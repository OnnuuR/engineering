import { TUBE, lowestPoint } from '@/lib/sim/manometer.sim';
import { BACKDROP, CASING, withAlpha, writeLabel, type Theme } from '../shared/canvas';
import { LIQUID_COLOR, angleMark, axisPath, axisPoint, drawsLength, heightMark, leftStation, lengthMark, rightStation, toPixel, type Layout, type Point, type SceneState } from './geometry';
import { lineEnds, type Placed, type Tone } from './labels';

/**
 * Sahnenin çizimi: tank, boru, sıvı, iki dalgıcı birleştiren yatay çizgi, h ile L ölçüleri ve dalgıçlar. Eğik kolda yüzey
 * borunun eksenine dik çizilir, düzeyi eksendeki nokta söyler: boru olduğundan kalın çizildiği için yatay bir yüzey kolun
 * ağzından taşardı. Öğrenciye bunu tablonun altındaki not söyler. Dalgıcın basıncı okuduğu yer göğsündeki pembe noktadır;
 * nokta her zaman eksendedir.
 */
export interface Diver {
  /** Eksendeki yeri [mm] */
  s: number;
  value: string;
  note: string;
}

const TONES: Readonly<Record<Tone, keyof Theme>> = { text: 'text', muted: 'muted', pressure: 'staticPale', height: 'elevation', length: 'dynamic', warn: 'warn' };
/** Yürüyen dalgıç varken çizginin iki ucunda bekleyen eşlerinin saydamlığı */
const WAITING = 0.5;

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}
function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number): void {
  trace(ctx, points);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
/** Sıvının ve borunun üstünden geçen ince çizgi, koyu kılıfıyla */
function cased(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number): void {
  line(ctx, points, CASING, width + 2.5);
  line(ctx, points, color, width);
}
function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

/** İki ucu oklu ölçü çizgisi; kısa ölçüde oklar birbirine girer, yalnızca çizgi kalır. */
function measure(ctx: CanvasRenderingContext2D, from: Point, to: Point, color: string, width: number): void {
  cased(ctx, [from, to], color, width);
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (long < 16) return;
  const [ux, uy] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  for (const [[x, y], way] of [[from, 1], [to, -1]] as const) {
    line(ctx, [[x + way * 6 * ux + 4 * uy, y + way * 6 * uy - 4 * ux], [x, y], [x + way * 6 * ux - 4 * uy, y + way * 6 * uy + 4 * ux]], color, 2);
  }
}

/** Başlıklı dalgıç; `size` boyudur, göğsündeki nokta `at`tadır. */
export function drawDiver(ctx: CanvasRenderingContext2D, at: Point, size: number, theme: Theme, alpha = 1): void {
  const [x, y] = at;
  const u = size / 10;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  const legs: Point[][] = [[[x - 0.9 * u, y + 2 * u], [x - 1.3 * u, y + 4.6 * u]], [[x + 0.9 * u, y + 2 * u], [x + 1.3 * u, y + 4.6 * u]]];
  // Koyu kılıf dalgıcı açık renkli cıvada da ayırır.
  for (const leg of legs) line(ctx, leg, BACKDROP, 3 * u);
  dot(ctx, [x, y - 2.8 * u], 3 * u, BACKDROP);
  dot(ctx, [x, y + 0.4 * u], 3 * u, BACKDROP);
  for (const leg of legs) line(ctx, leg, theme.text, 1.7 * u);
  dot(ctx, [x, y + 0.4 * u], 2.3 * u, theme.text);
  dot(ctx, [x, y - 2.8 * u], 2.3 * u, theme.text);
  dot(ctx, [x, y - 2.8 * u], 1.3 * u, theme.staticDeep);
  dot(ctx, at, 1.1 * u, theme.mark);
  ctx.restore();
}

function drawTube(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { tilt, fluid } = s.params;
  const end = rightStation(tilt, TUBE.arm);
  /** Sol kolun ağzını tanka bağlayan boyun */
  const neck: Point = [toPixel(l, axisPoint(tilt, 0))[0], l.tank.bottom];
  const { left, right, top, bottom } = l.tank;
  const gas = withAlpha(theme.staticPale, 0.16);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, bottom - top, 10);
  ctx.fillStyle = gas;
  ctx.fill();
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = l.wall;
  ctx.stroke();
  line(ctx, [neck, ...axisPath(l, tilt, 0, end)], theme.muted, l.bore + 2 * l.wall);
  line(ctx, [[neck[0], neck[1] - l.wall], ...axisPath(l, tilt, 0, end)], BACKDROP, l.bore);
  const color = fluid === 'water' ? theme.staticColor : LIQUID_COLOR[fluid];
  const [from, to] = s.spills ? [leftStation(tilt, lowestPoint(tilt)), end] : [s.at.leftSurface, s.at.rightSurface];
  line(ctx, [[neck[0], neck[1] - l.wall], ...axisPath(l, tilt, 0, from)], gas, l.bore);
  line(ctx, axisPath(l, tilt, from, to), color, l.bore);
  if (s.spills) {
    // Gaz dirseği aşar: kabarcıklar kolda yükselir, sıvı ağızdan damlar.
    for (const [i, share] of [0.12, 0.3, 0.52, 0.76].entries()) {
      const [x, y] = toPixel(l, axisPoint(tilt, from + (to - from) * share));
      dot(ctx, [x + (i % 2 ? 2 : -2), y], l.bore * (0.16 + 0.03 * i), withAlpha(theme.staticPale, 0.85));
    }
    const [x, y] = toPixel(l, axisPoint(tilt, end));
    for (const [dx, dy] of [[0.75, 0.25], [1.05, 0.85], [0.9, 1.6]] as const) dot(ctx, [x + dx * l.bore, y + dy * l.bore], l.bore * 0.15, color);
  } else {
    for (const surface of [from, to]) {
      const [[ax, ay], [bx, by]] = [surface - 0.5, surface + 0.5].map((at) => toPixel(l, axisPoint(tilt, at))) as [Point, Point];
      const long = Math.hypot(bx - ax, by - ay);
      const [nx, ny] = [(-(by - ay) / long) * (l.bore / 2), ((bx - ax) / long) * (l.bore / 2)];
      const [x, y] = toPixel(l, axisPoint(tilt, surface));
      line(ctx, [[x - nx, y - ny], [x + nx, y + ny]], theme.text, 2);
    }
  }
  ctx.restore();
}

function drawMeasures(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, angled: boolean): void {
  const [start, end] = lineEnds(l, s);
  const mark = heightMark(l, s);
  const angle = angled && angleMark(l, s.params.tilt);
  if (angle) {
    line(ctx, angle.base, theme.muted, 1);
    line(ctx, angle.arc, theme.muted, 1.5);
  }
  if (mark) {
    // h'nin hiza çizgileri: üstte yüksek yüzeyden, altta sağdaki dalgıçtan çubuğa. Yatay çizginin kendisi dalgıçta biter.
    ctx.save();
    ctx.setLineDash([3, 3]);
    line(ctx, [[mark.from, mark.top], [mark.x, mark.top]], withAlpha(theme.elevation, 0.8), 1);
    if (mark.x > end[0]) line(ctx, [end, [mark.x, end[1]]], withAlpha(theme.elevation, 0.8), 1);
    ctx.restore();
  }
  cased(ctx, [start, end], theme.staticPale, 1.75);
  if (mark) measure(ctx, [mark.x, mark.bottom], [mark.x, mark.top], theme.elevation, l.compact ? 3 : 4);
  const length = lengthMark(l, s);
  if (length && drawsLength(length)) measure(ctx, length[0], length[1], theme.dynamic, 2);
}

function drawPanel(ctx: CanvasRenderingContext2D, l: Layout, { value, note }: Diver, theme: Theme): void {
  const { left, right, top, bottom } = l.panel;
  ctx.beginPath();
  ctx.roundRect(left, top, right - left, bottom - top, 10);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const height = bottom - top;
  const at = (share: number): number => top + share * height;
  const write = (text: string, x: number, y: number, size: number, color: string, weight = 400): void =>
    writeLabel(ctx, { text, x, y, align: 'left', size, weight, maxWidth: right - x - 6 }, color, false);
  if (l.compact) {
    drawDiver(ctx, [left + 14, at(0.5)], 20, theme);
    write(value, left + 27, at(0.34), 16, theme.staticPale, 700);
    write(note, left + 27, at(0.74), 10.5, theme.muted);
  } else if (right - left < 180) {
    // Dar sütunda dalgıcın resmi yazının yanına değil üstüne gelir.
    drawDiver(ctx, [left + 20, at(0.2)], 24, theme);
    write('dalgıç', left + 36, at(0.2), 12, theme.muted);
    write(value, left + 12, at(0.54), 22, theme.staticPale, 700);
    write(note, left + 12, at(0.82), 11, theme.muted);
  } else {
    drawDiver(ctx, [left + 26, at(0.52)], 34, theme);
    write('dalgıcın göstergesi', left + 52, at(0.2), 12, theme.muted);
    write(value, left + 52, at(0.5), 28, theme.staticPale, 700);
    write(note, left + 52, at(0.8), 13, theme.muted);
  }
}

export interface Drawing {
  labels: readonly Placed[];
  /** Yürüyen dalgıç; hareket azaltılmışsa yoktur, o zaman çizginin iki ucundaki eşler tam görünür. */
  walker: Diver | null;
  /** Göstergede yazan: yürüyen dalgıcınki ya da durağan karede iki ucun ortak basıncı */
  panel: Diver | null;
}

/** Sahneyi çizer; aynı durum ve aynı dalgıç yeri aynı kareyi verir. */
export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, { labels, walker, panel }: Drawing): void {
  ctx.clearRect(0, 0, l.width, l.height);
  drawTube(ctx, l, s, theme);
  if (!s.locked && !s.spills) {
    drawMeasures(ctx, l, s, theme, labels.some(({ id }) => id === 'tilt'));
    const size = l.bore - 1;
    for (const place of [s.at.leftEnd, s.at.rightEnd]) drawDiver(ctx, toPixel(l, axisPoint(s.params.tilt, place)), size, theme, walker ? WAITING : 1);
    if (walker) drawDiver(ctx, toPixel(l, axisPoint(s.params.tilt, walker.s)), size, theme);
  }
  if (panel) drawPanel(ctx, l, panel, theme);
  // Tankın içindeki yazıların halesi açık zeminde leke olurdu.
  for (const label of labels) writeLabel(ctx, label, theme[TONES[label.tone]], !['tank', 'p'].includes(label.id));
}
