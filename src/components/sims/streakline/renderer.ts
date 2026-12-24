import type { Point } from '@/lib/physics/streakline';
import type { StreaklineParams } from '@/lib/sim/streakline.sim';
import { withAlpha, writeLabel, type Measure, type Theme } from '../shared/canvas';
import { SCALE_BAR, drawingOf, logBoxes, logX, type Drawing, type Layout } from './geometry';
import { fixedLabels, lineLabels, type Label, type Tone } from './labels';

/**
 * Harita: üç çizgi üç ayrı biçimdedir. Akım çizgileri kesikli ve turuncu (şu anki rüzgâr), ilk topun yörüngesi düz ve
 * pembe, duman nokta dizisi. Çizim sırası kalından inceye: üst üste geldiklerinde de üçü seçilir. Kilitliyken yalnızca
 * soruda verilenler çizilir: rüzgâr günlüğü, pusula, baca ve ölçek.
 */
const colorOf = (tone: Tone, t: Theme): string => ({ text: t.text, muted: t.muted, path: t.mark, stream: t.dynamic })[tone];
/** İlk rüzgârda çıkan topların rengi: aynı beyaz, soluk */
const EARLY_ALPHA = 0.5;

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/** Ucu `tip`te, `dir` yönüne bakan dolu üçgen */
function head(ctx: CanvasRenderingContext2D, [x, y]: Point, [dx, dy]: Point, size: number): void {
  const [bx, by] = [x - dx * size, y - dy * size];
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(bx - dy * size * 0.55, by + dx * size * 0.55);
  ctx.lineTo(bx + dy * size * 0.55, by - dx * size * 0.55);
  ctx.closePath();
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** Rüzgâr günlüğü: iki kutu, içlerinde o sürede esen rüzgârın yönü; o an esen turuncudur, imleç geçen süreyi gösterir. */
function drawLog(ctx: CanvasRenderingContext2D, l: Layout, params: StreaklineParams, t: Theme): void {
  const { y, height } = l.log;
  for (const { from, to, wind, now } of logBoxes(params)) {
    const [left, right] = [logX(l, from), logX(l, to)];
    const color = now ? t.dynamic : t.muted;
    ctx.fillStyle = withAlpha(color, now ? 0.2 : 0.1);
    ctx.fillRect(left, y, right - left, height);
    ctx.strokeStyle = withAlpha(color, now ? 0.9 : 0.45);
    ctx.lineWidth = 1;
    ctx.strokeRect(left, y, right - left, height);
    const [middle, half] = [[(left + right) / 2, y + height / 2] as const, height / 2 - 3];
    const tip: Point = [middle[0] + wind[0] * half, middle[1] + wind[1] * half];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    polyline(ctx, [[middle[0] - wind[0] * half, middle[1] - wind[1] * half], [tip[0] - wind[0] * 5, tip[1] - wind[1] * 5]]);
    head(ctx, tip, wind, 7);
  }
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  polyline(ctx, [[logX(l, params.t), y - 3], [logX(l, params.t), y + height + 3]]);
}

/** Pusula ve ölçek çizgisi */
function drawFrame(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const [x, y] = l.north;
  ctx.strokeStyle = t.muted;
  ctx.fillStyle = t.muted;
  ctx.lineWidth = 1.5;
  polyline(ctx, [[x, y + 20], [x, y + 6]]);
  head(ctx, [x, y], [0, -1], 9);
  const [right, base] = l.scale;
  const left = right - SCALE_BAR * l.metre;
  polyline(ctx, [[left, base - 4], [left, base], [right, base], [right, base - 4]]);
}

function drawStreamlines(ctx: CanvasRenderingContext2D, d: Drawing, t: Theme): void {
  ctx.save();
  ctx.setLineDash([7, 6]);
  for (const { from, to, source } of d.streamlines) {
    ctx.strokeStyle = withAlpha(t.dynamic, source ? 0.9 : 0.4);
    ctx.lineWidth = source ? 2 : 1.25;
    polyline(ctx, [from, to]);
  }
  ctx.restore();
  for (const { arrow, source } of d.streamlines) {
    ctx.fillStyle = withAlpha(t.dynamic, source ? 0.9 : 0.6);
    head(ctx, arrow, d.wind, 8);
  }
}

function drawPath(ctx: CanvasRenderingContext2D, l: Layout, d: Drawing, t: Theme): void {
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = l.compact ? 2 : 2.5;
  polyline(ctx, d.path);
}

function drawSmoke(ctx: CanvasRenderingContext2D, l: Layout, d: Drawing, t: Theme): void {
  const radius = l.compact ? 2.6 : 4;
  // İşaretli top en eskisidir, en sonda ayrıca çizilir.
  for (const { at, early } of d.puffs.slice(1)) {
    ctx.fillStyle = early ? withAlpha(t.text, EARLY_ALPHA) : t.text;
    dot(ctx, at, radius);
  }
  ctx.fillStyle = t.text;
  dot(ctx, d.ball, radius + 3.5);
  ctx.fillStyle = t.mark;
  dot(ctx, d.ball, radius + 2);
}

/** Tepeden görünen baca: halka ve ağzı */
function drawSource(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  ctx.fillStyle = t.loss;
  dot(ctx, [l.x0, l.y0], l.compact ? 6 : 8);
  ctx.fillStyle = t.surface;
  dot(ctx, [l.x0, l.y0], l.compact ? 3 : 4);
}

interface Scene {
  params: StreaklineParams;
  locked: boolean;
}

export const sceneLabels = (l: Layout, { params, locked }: Scene, measure: Measure): Label[] =>
  locked ? fixedLabels(l) : lineLabels(l, drawingOf(l, params), measure, params.t > 0);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, measure: Measure, theme: Theme): void {
  const { params, locked } = scene;
  const drawing = drawingOf(l, params);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const running = !locked && params.t > 0;
  if (!locked) drawStreamlines(ctx, drawing, theme);
  if (running) drawPath(ctx, l, drawing, theme);
  drawSource(ctx, l, theme);
  // Toplar bacanın üstünde: 180°'de ilk top ona geri döner.
  if (running) drawSmoke(ctx, l, drawing, theme);
  drawLog(ctx, l, params, theme);
  drawFrame(ctx, l, theme);
  for (const item of sceneLabels(l, scene, measure)) writeLabel(ctx, item, colorOf(item.tone, theme));
  ctx.restore();
}
