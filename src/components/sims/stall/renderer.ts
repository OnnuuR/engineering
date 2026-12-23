import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  angleMark, criticalX, curveLine, onCurve, onWing, separatedRegion, separationAt, tuftsOf, wingOutline, type Layout, type Point, type Tuft,
} from './geometry';
import { DOT, HEAD, LEVELS, liftTip, placeLabels, type Placed, type SceneState } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'lying', text: 'Yatan iplik: akış yapışık' },
  { swatch: 'raised', text: 'Kalkan iplik: akış kopuk (biçimi şematik)' },
  { swatch: 'point', text: 'Ayrılma noktası' },
  { swatch: 'lift', text: 'Taşıma: ok ve katsayı eğrisi' },
  { swatch: 'weight', text: 'Ağırlık: taşıma okunun yetişeceği çizgi' },
  { swatch: 'wind', text: 'Gelen hava, hızı V' },
] as const;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Point[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Point, radius: number, ring = false): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (!ring) return;
  ctx.strokeStyle = BACKDROP;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/** Kuyruğu `from`da, ucu `to`da olan ok; başı oktan uzun olmaz. */
function arrow(ctx: CanvasRenderingContext2D, color: string, width: number, from: Point, to: Point): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 0.5) return;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const head = Math.min(HEAD.length, length);
  const half = (HEAD.half * head) / HEAD.length;
  const neck: Point = [to[0] - ux * head, to[1] - uy * head];
  if (length > head) line(ctx, color, width, [from, neck]);
  shape(ctx, color, [to, [neck[0] - uy * half, neck[1] + ux * half], [neck[0] + uy * half, neck[1] - ux * half]]);
}

/** `time`: ipliklerin çırpınma anı [s] */
export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, time: number): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });

  drawSeparated(ctx, l, s, theme);
  line(ctx, withAlpha(theme.text, 0.75), 1.5, [[l.wind.x, l.weight], [l.edge - 6, l.weight]], [6, 4]);
  arrow(ctx, theme.dynamic, 3, [l.wind.x, l.wind.y], [l.wind.x + s.speed * l.wind.unit, l.wind.y]);
  drawWing(ctx, l, s, theme, tuftsOf(l, s.alpha, time));
  drawCurve(ctx, l, s, theme);

  const tones = { text: theme.text, muted: theme.muted, wind: theme.dynamic, lift: theme.mark, warn: theme.warn };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Kopuk akış; iz panelin sonuna doğru solar. */
function drawSeparated(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const fade = ctx.createLinearGradient(onWing(l, s.alpha, 0.85, 0)[0], 0, l.edge, 0);
  fade.addColorStop(0, withAlpha(theme.warn, 0.16));
  fade.addColorStop(1, withAlpha(theme.warn, 0));
  ctx.fillStyle = fade;
  path(ctx, separatedRegion(l, s.alpha));
  ctx.closePath();
  ctx.fill();
}

function drawWing(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, tufts: readonly Tuft[]): void {
  const outline = wingOutline(l, s.alpha);
  shape(ctx, theme.surface, outline);
  line(ctx, theme.text, 1.5, outline);
  const { chord, level, arc } = angleMark(l, s.alpha);
  line(ctx, withAlpha(theme.muted, 0.7), 1, chord, [3, 3]);
  line(ctx, withAlpha(theme.muted, 0.7), 1, level, [3, 3]);
  line(ctx, theme.muted, 1.5, arc);

  if (s.lift !== null) {
    arrow(ctx, theme.mark, 4, l.pivot, [l.pivot[0], liftTip(l, s.lift)]);
    disc(ctx, theme.mark, l.pivot, 3);
  }
  // İplikler okun üstündedir: sayfanın fikrini onlar taşır.
  ctx.lineCap = 'round';
  for (const { raised, points } of tufts) {
    const color = raised ? theme.warn : theme.elevation;
    line(ctx, color, 2.5, points);
    disc(ctx, color, points[0]!, 2.5);
  }
  ctx.lineCap = 'butt';
  disc(ctx, theme.warn, separationAt(l, s.alpha), DOT, true);
}

function drawCurve(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { left, right, top, base } = l.curve;
  for (const level of LEVELS) {
    const y = onCurve(l, 0, level)[1];
    line(ctx, withAlpha(theme.muted, 0.2), 1, [[left, y], [right, y]]);
  }
  line(ctx, withAlpha(theme.muted, 0.6), 1.5, [[left, base], [right, base]]);
  if (s.lift === null) return;
  const critical = criticalX(l);
  shape(ctx, withAlpha(theme.warn, 0.14), [[critical, top], [right, top], [right, base], [critical, base]]);
  line(ctx, theme.warn, 1.5, [[critical, top], [critical, base]], [4, 4]);
  line(ctx, theme.mark, 2.5, curveLine(l));
  disc(ctx, theme.mark, onCurve(l, s.alpha), DOT, true);
}
