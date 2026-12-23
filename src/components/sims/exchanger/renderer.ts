import { formatNumber } from '@/lib/format';
import type { Arrangement } from '@/lib/physics/exchanger';
import { AREA_FULL, COLD_IN, HOT_IN } from '@/lib/sim/exchanger.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  CELL, CELL_HEAT, CHANNEL, KINDS, atArea, atDegrees, channelArrow, downstream, heatArrows, outletLine, outletTip, stripsOf, type Layout, type Point,
} from './geometry';
import { layoutFor, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'hot', text: 'Sıcak su' },
  { swatch: 'cold', text: 'Soğuk su' },
  { swatch: 'heat', text: `İki şeridin arası: geçen ısı (bir kare ${formatNumber(CELL_HEAT, 0)}\u202fkW)` },
  { swatch: 'arrow', text: 'Isı sıcak sudan soğuk suya geçer' },
  { swatch: 'line', text: 'Sıcak suyun çıkış sıcaklığı' },
] as const;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Point[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

/** Gövdesi ve üçgen ucu olan ok; ilk köşe ucudur. */
function arrow(ctx: CanvasRenderingContext2D, color: string, width: number, [from, to]: readonly [Point, Point], length: number, half: number): void {
  const reach = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [dx, dy] = [(to[0] - from[0]) / reach, (to[1] - from[1]) / reach];
  const head = Math.min(length, reach);
  const neck: Point = [to[0] - dx * head, to[1] - dy * head];
  if (reach > head) line(ctx, color, width, [from, neck]);
  shape(ctx, color, [to, [neck[0] - dy * half, neck[1] + dx * half], [neck[0] + dy * half, neck[1] - dx * half]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, width: number, height: number, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, width, height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const measure = (text: string, size: number, weight: number) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  const l = layoutFor(width, height, measure);
  const labels = placeLabels(l, s, measure);
  for (const kind of KINDS) {
    if (!s.locked) drawHeat(ctx, l, s, kind, theme);
    drawGrid(ctx, l, kind, theme);
    drawChannels(ctx, l, s, kind, theme);
    drawStrips(ctx, l, s, kind, theme);
  }
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, hot: theme.bad, cold: theme.staticColor, heat: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** İki şeridin arası: rengi ısının rengidir, büyüklüğü U ile çarpılınca geçen ısıdır. */
function drawHeat(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, kind: Arrangement, theme: Theme): void {
  const { hot, cold } = stripsOf(l, kind, s.exchanger);
  shape(ctx, withAlpha(theme.dynamic, 0.26), [...hot, ...[...cold].reverse()]);
}

function drawGrid(ctx: CanvasRenderingContext2D, l: Layout, kind: Arrangement, theme: Theme): void {
  const [x0, x1] = [atArea(l, kind, 0), atArea(l, kind, AREA_FULL)];
  const { top, bottom } = l.panels[kind];
  const faint = withAlpha(theme.muted, 0.22);
  for (let t = COLD_IN; t <= HOT_IN; t += CELL.degrees) line(ctx, faint, 1, [[x0, atDegrees(l, kind, t)], [x1, atDegrees(l, kind, t)]]);
  for (let i = 0; i <= Math.round(AREA_FULL / CELL.area); i++) line(ctx, faint, 1, [[atArea(l, kind, i * CELL.area), top], [atArea(l, kind, i * CELL.area), bottom]]);
}

/** Duvarın iki yanındaki kanallar: üstte sıcak, altta soğuk su, içlerinde akış yönü. Boyları alanla uzar. */
function drawChannels(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, kind: Arrangement, theme: Theme): void {
  const p = l.panels[kind];
  const [x0, xA] = [atArea(l, kind, 0), atArea(l, kind, s.exchanger.area)];
  for (const [stream, top, color] of [['hot', p.hotChannel, theme.bad], ['cold', p.coldChannel, theme.staticColor]] as const) {
    ctx.fillStyle = withAlpha(color, 0.24);
    ctx.fillRect(x0, top, xA - x0, CHANNEL);
    arrow(ctx, color, 2, channelArrow(l, kind, stream, s.exchanger.area), 8, 4.5);
  }
  line(ctx, theme.text, 2, [[x0, p.coldChannel], [xA, p.coldChannel]]);
}

/** Şeritler girişte noktayla başlar, çıkışta ok ucuyla biter. Kilitliyken yalnızca giriş noktaları durur. */
function drawStrips(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, kind: Arrangement, theme: Theme): void {
  const strips = stripsOf(l, kind, s.exchanger);
  const colors = { hot: theme.bad, cold: theme.staticColor } as const;
  if (!s.locked) {
    ctx.setLineDash([5, 4]);
    line(ctx, withAlpha(theme.bad, 0.85), 1.5, outletLine(l, kind, s.exchanger));
    ctx.setLineDash([]);
    for (const pair of heatArrows(l, kind, s.exchanger)) arrow(ctx, withAlpha(theme.dynamic, 0.9), 1.25, pair, 6, 3);
    for (const stream of ['cold', 'hot'] as const) line(ctx, colors[stream], 3, strips[stream]);
  }
  for (const stream of ['cold', 'hot'] as const) {
    if (!s.locked) shape(ctx, colors[stream], outletTip(kind, stream, strips));
    const [x, y] = downstream(kind, stream, strips)[0]!;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = colors[stream];
    ctx.fill();
    ctx.strokeStyle = BACKDROP;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
