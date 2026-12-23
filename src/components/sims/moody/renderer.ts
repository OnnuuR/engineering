import { LAMINAR_BELOW, TURBULENT_ABOVE } from '@/lib/physics/moody';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  F_AXIS, LAMINAR_LINE, REFERENCE_CURVES, RE_AXIS, eddies, fY, layers, lensY, place, reX, roughnessCurve, stones, type Eddy, type Layout, type Pixel,
} from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'calm', text: 'Çevrintisiz, sakin akış' },
  { swatch: 'stone', text: 'Pürüz' },
  { swatch: 'bare', text: 'Pürüzün sakin tabakadan taşan kısmı' },
  { swatch: 'point', text: 'Bu akışın noktası' },
  { swatch: 'band', text: 'Geçiş bölgesi: tek bir f yok' },
] as const;

const WALL = '#3b4768';

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[]): void {
  path(ctx, points);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

/** Çizimi bir dikdörtgene kırpar. */
function within(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  draw();
  ctx.restore();
}

/** Sağa bakan ok ucu; akış soldan sağadır. */
const head = (ctx: CanvasRenderingContext2D, color: string, x: number, y: number, size: number): void =>
  shape(ctx, color, [[x + size, y], [x - size * 0.6, y - size * 0.75], [x - size * 0.6, y + size * 0.75]]);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawLens(ctx, l, s, theme);
  drawPlot(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, point: theme.dynamic, calm: theme.staticColor, inside: theme.text };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    if (label.tone === 'inside') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Saat yönünde dönen çevrinti: duvardan uzak yanı akışla birlikte sağa gider. */
function drawEddy(ctx: CanvasRenderingContext2D, { x, y, r }: Eddy, color: string): void {
  const [turns, n] = [1.3, r < 16 ? 26 : 52];
  const spiral = Array.from({ length: n + 1 }, (_, i): Pixel => {
    const angle = -Math.PI / 2 - 2 * Math.PI * turns * (1 - i / n);
    const radius = r * (0.3 + (0.7 * i) / n);
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
  line(ctx, color, r < 8 ? 1.25 : 1.75, spiral);
  const size = Math.min(7, r * 0.3);
  if (r >= 8) head(ctx, color, x + size * 0.5, y - r, size);
}

function drawLens(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { lens, wall } = l;
  const floor = lens.y + lens.h;
  const light = theme.staticPale;
  const pebbles = stones(l, s.eps);
  // Sakin akışın üst kenarı: suda alt tabakanın kalınlığı, yağda pencerenin tamamı.
  const edge = s.texts ? Math.max(lens.y, lensY(l, s.sublayer)) : floor;
  ctx.fillStyle = withAlpha(theme.staticColor, 0.34);
  if (s.texts) ctx.fillRect(lens.x, edge, lens.w, floor - edge);
  within(ctx, lens.x, lens.y, lens.w, lens.h, () => {
    for (const { outline } of pebbles) shape(ctx, theme.loss, outline);
  });
  if (s.texts && s.turbulent) {
    within(ctx, lens.x, lens.y, lens.w, edge - lens.y, () => {
      for (const { outline } of pebbles) shape(ctx, theme.bad, outline);
    });
    line(ctx, theme.staticColor, 2, [[lens.x, edge], [lens.x + lens.w, edge]]);
    for (const eddy of eddies(l, s.sublayer, s.eps)) drawEddy(ctx, eddy, light);
  } else if (s.texts) {
    const lines = layers(l, s.eps);
    // Ok uçları duvardan uzaklaştıkça öndedir: akış duvarın dibinde yavaş, yukarıda hızlıdır.
    lines.forEach((points, i) => {
      line(ctx, withAlpha(light, 0.8), 1.25, points);
      const [x, y] = points[Math.floor(points.length * (0.3 + 0.09 * (i + 7 - lines.length)))]!;
      head(ctx, light, x, y, 5);
    });
  }
  ctx.fillStyle = WALL;
  ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
  line(ctx, theme.loss, 2, [[wall.x, wall.y], [wall.x + wall.w, wall.y]]);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(lens.x, lens.y, lens.w, lens.h);
}

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const [bottom, right] = [plot.y + plot.h, plot.x + plot.w];
  const faint = withAlpha(theme.muted, 0.18);
  for (const re of RE_AXIS.ticks) line(ctx, faint, 1, [[reX(l, re), plot.y], [reX(l, re), bottom]]);
  for (const f of F_AXIS.ticks) line(ctx, faint, 1, [[plot.x, fY(l, f)], [right, fY(l, f)]]);
  // Geçiş bölgesi: taralı şerit
  const [from, to] = [reX(l, LAMINAR_BELOW), reX(l, TURBULENT_ABOVE)];
  within(ctx, from, plot.y, to - from, plot.h, () => {
    ctx.fillStyle = withAlpha(theme.muted, 0.1);
    ctx.fillRect(from, plot.y, to - from, plot.h);
    for (let y = plot.y; y < bottom + (to - from); y += 8) line(ctx, withAlpha(theme.muted, 0.45), 1, [[from, y], [to, y - (to - from)]]);
  });
  line(ctx, theme.muted, 1.5, [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  if (!s.texts) return;
  const onPlot = (points: ReadonlyArray<readonly [number, number]>) => points.map(([re, f]) => place(l, re, f));
  for (const { points } of REFERENCE_CURVES) line(ctx, withAlpha(theme.muted, 0.7), 1.25, onPlot(points));
  line(ctx, theme.text, 2.5, onPlot(LAMINAR_LINE));
  line(ctx, theme.text, 2.5, onPlot(roughnessCurve(s.relRough)));
  const [x, y] = place(l, s.re, s.f);
  ctx.setLineDash([2, 4]);
  line(ctx, theme.dynamic, 1.25, [[plot.x, y], [x, y], [x, bottom]]);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, y, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = theme.dynamic;
  ctx.fill();
  ctx.strokeStyle = BACKDROP;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
