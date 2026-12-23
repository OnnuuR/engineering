import type { ImpactParams } from '@/lib/sim/impact.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, withAlpha, type Measure, type Theme } from '../shared/canvas';
import { FLASHES, gapOf, momentumArrows, sceneOf, type Layout, type Scene } from './geometry';
import { sceneLabels, type Label, type Tone } from './labels';
import { canvasTexts } from './text';

/**
 * Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. Turuncu vuran
 * (A), mavi vurulan (B), beyaz aralarındaki açıklıktır; pembe, çarpışmanın değiştiremediği iki şeydir: ortak kütle
 * merkezinin yolu ve toplam momentum. Kapı kilitliyken çarpmadan sonrası çizilmez.
 */
interface State {
  params: ImpactParams;
  q: SimQuantities;
  locked: boolean;
}

type Point = readonly [x: number, y: number];

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: readonly Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, ...points: readonly Point[]): void {
  ctx.fillStyle = color;
  trace(ctx, points);
  ctx.closePath();
  ctx.fill();
}

/** Yatay ok; ucu `to`dadır. Boyu ucundan kısaysa yalnızca küçülmüş uç kalır. */
function arrow(ctx: CanvasRenderingContext2D, color: string, [from, to]: readonly [number, number], y: number): void {
  const length = Math.abs(to - from);
  if (length < 0.5) return;
  const back = to - Math.sign(to - from) * Math.min(9, length);
  if (length > 9) line(ctx, color, 5, [from, y], [back, y]);
  shape(ctx, color, [to, y], [back, y - 5], [back, y + 5]);
}

function disc(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = withAlpha(color, 0.35);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** İki yüzeyin arası: değme noktasından açılan soluk üçgen ve ucunda ölçü çizgisi. */
function drawGap(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, end: 'first' | 'last', theme: Theme): void {
  const { from, to, y } = gapOf(scene, end);
  if (to - from < 1) return;
  shape(ctx, withAlpha(theme.text, 0.08), [l.contact, l.y0], [from, y], [to, y]);
  line(ctx, theme.text, 1.5, [from, y], [to, y]);
  for (const x of [from, to]) line(ctx, theme.text, 1.5, [x, y - 5], [x, y + 5]);
}

/** Uç uca oklar: sıfır çizgisinden başlar, önce de sonra da toplamın çizgisinde biter. */
function drawMomentum(ctx: CanvasRenderingContext2D, l: Layout, { params, locked }: State, theme: Theme): void {
  const { before, afterA, afterB } = momentumArrows(l, params);
  const [top, bottom] = [l.momentum.before - 7, l.momentum.afterB + 6];
  line(ctx, withAlpha(theme.muted, 0.6), 1, [before[0], top], [before[0], bottom]);
  line(ctx, theme.mark, 2, [before[1], top], [before[1], bottom]);
  arrow(ctx, theme.dynamic, before, l.momentum.before);
  if (locked) return;
  arrow(ctx, theme.dynamic, afterA, l.momentum.afterA);
  arrow(ctx, theme.staticColor, afterB, l.momentum.afterB);
}

export const labelsOf = (l: Layout, { params, q, locked }: State, measure: Measure): Label[] =>
  sceneLabels(l, sceneOf(l, params), canvasTexts(q, locked), measure);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, state: State, theme: Theme): void {
  const { params, locked } = state;
  const scene = sceneOf(l, params);
  const { radii } = scene;
  const seen = locked ? scene.flashes.slice(0, FLASHES + 1) : scene.flashes;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  for (const { t, y } of scene.flashes) line(ctx, theme.border, t === 0 ? 2 : 1, [l.axis - 4, y], [l.right, y]);
  drawGap(ctx, l, scene, 'first', theme);
  if (!locked) drawGap(ctx, l, scene, 'last', theme);
  const bodies = [
    { color: theme.dynamic, radius: radii.a, xs: seen.map(({ a }) => a) },
    { color: theme.staticColor, radius: radii.b, xs: seen.map(({ b }) => b) },
  ];
  for (const { color, xs } of bodies) line(ctx, withAlpha(color, 0.8), 1.5, ...seen.map(({ y }, i): Point => [xs[i]!, y]));
  for (const { color, radius, xs } of bodies) seen.forEach(({ y }, i) => disc(ctx, color, xs[i]!, y, radius));
  line(ctx, theme.mark, 2, ...seen.map(({ centre, y }): Point => [centre, y]));
  for (const { centre: x, y } of seen) shape(ctx, theme.mark, [x, y - 4], [x + 4, y], [x, y + 4], [x - 4, y]);
  drawMomentum(ctx, l, state, theme);

  const tones: Record<Tone, string> = { a: theme.dynamic, b: theme.staticColor, gap: theme.text, centre: theme.mark, muted: theme.muted };
  const measure: Measure = (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  ctx.textBaseline = 'middle';
  for (const item of labelsOf(l, state, measure)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = tones[item.tone];
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
