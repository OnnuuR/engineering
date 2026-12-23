import type { LayerKind } from '@/lib/physics/boundarylayer';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  GRIT, KINDS, PLATE, atRise, atX, climbOf, combsOf, edgeLine, hillLine, reverseLine, thicknessBar, type Layout, type Point,
} from './geometry';
import { DOT, LEVELS, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'speed', text: 'Hız; kalın ok yüzeyin dibi' },
  { swatch: 'back', text: 'Geri akış (biçimi şematik)' },
  { swatch: 'edge', text: 'Tabakanın kenarı (büyütülmüş)' },
  { swatch: 'mark', text: 'Ayrılma noktası ve tepedeki yeri' },
  { swatch: 'grit', text: 'Zımpara şeridi' },
] as const;

const SAND = '#c9a26b';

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

/** Yatay hız oku: ucu akışın gittiği yöndedir. Bir pikselden kısası noktadır: orada hız sıfır sayılır. */
function tooth(ctx: CanvasRenderingContext2D, color: string, width: number, [x, y]: Point, length: number, size: number): void {
  if (Math.abs(length) < 1) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, width * 0.75, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const tip = x + length;
  const neck = tip - Math.sign(length) * Math.min(size, Math.abs(length));
  shape(ctx, color, [[tip, y], [neck, y - size * 0.5], [neck, y + size * 0.5]]);
  if (neck !== x) line(ctx, color, width, [[x, y], [neck, y]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });

  drawHill(ctx, l, s, theme);
  for (const kind of KINDS) drawDrop(ctx, l, s, kind, theme, labels);
  for (const kind of KINDS) drawStrip(ctx, l, s, kind, theme);

  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, mark: theme.warn, pressure: theme.staticColor };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, kind: LayerKind, theme: Theme): void {
  const { plate } = l.strips[kind];
  // Geri akan bölge: tavanı, hızın yeniden sıfır olduğu yüksekliktir.
  const back = reverseLine(l, kind, s.flow);
  if (back.length > 0) shape(ctx, withAlpha(theme.mark, 0.22), [[back[0]![0], plate], ...back, [l.right, plate]]);
  ctx.setLineDash([5, 4]);
  line(ctx, withAlpha(theme.text, 0.5), 1.25, edgeLine(l, kind));
  ctx.setLineDash([]);

  shape(ctx, theme.muted, [[l.left, plate], [l.right, plate], [l.right, plate + PLATE], [l.left + PLATE, plate + PLATE]]);
  if (kind === 'turbulent') {
    const end = atX(l, GRIT);
    const step = (end - l.left) / 4;
    for (let i = 0; i < 4; i++) shape(ctx, SAND, [[l.left + i * step, plate], [l.left + (i + 0.5) * step, plate - 5], [l.left + (i + 1) * step, plate]]);
  }

  const dot = climbOf(l, kind, s.flow);
  if (dot) line(ctx, theme.warn, 3, [[dot[0], plate], [dot[0], plate + PLATE]]);

  // Kalınlık yasası basınç sabitken geçerlidir: ölçü yalnızca o zaman çizilir.
  if (s.flow.slope === 0) {
    const bar = thicknessBar(l, kind);
    line(ctx, theme.muted, 1.25, bar);
    for (const [x, y] of bar) line(ctx, theme.muted, 1.25, [[x - 3, y], [x + 3, y]]);
  }

  for (const { x, teeth, profile } of combsOf(l, kind, s.flow)) {
    line(ctx, withAlpha(theme.text, 0.35), 1, [[x, plate], [x, teeth.at(-1)!.from[1]]]);
    line(ctx, withAlpha(theme.dynamic, 0.45), 1, profile);
    for (const [i, { from, length }] of teeth.entries()) {
      const color = length < 0 ? theme.mark : theme.dynamic;
      if (i === 0) tooth(ctx, color, 3, from, length, 8);
      else tooth(ctx, withAlpha(color, 0.75), 1.25, from, length, 5);
    }
  }
}

function drawHill(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  for (const level of LEVELS) line(ctx, withAlpha(theme.muted, 0.2), 1, [[l.left, atRise(l, level)], [l.right, atRise(l, level)]]);
  const curve = hillLine(l, s.flow);
  shape(ctx, withAlpha(theme.staticColor, 0.22), [[l.left, l.hill.base], ...curve, [l.right, l.hill.base]]);
  line(ctx, withAlpha(theme.muted, 0.6), 1.5, [[l.left, l.hill.base], [l.right, l.hill.base]]);
  line(ctx, theme.staticColor, 2.5, curve);
}

/** Ayrılma noktası: levhadaki işaret ve oradan tepeye inen kesik çizgi; önüne çıkan yazının arkasında durur. */
function drawDrop(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, kind: LayerKind, theme: Theme, labels: ReadonlyArray<Placed>): void {
  const dot = climbOf(l, kind, s.flow);
  if (!dot) return;
  const [x, end] = dot;
  const gaps = labels.filter(({ box }) => box.left - 3 < x && box.right + 3 > x).map(({ box }) => [box.top - 2, box.bottom + 2] as const).sort((a, b) => a[0] - b[0]);
  let from = l.strips[kind].plate + PLATE;
  ctx.setLineDash([4, 4]);
  for (const [top, bottom] of [...gaps, [end, end] as const]) {
    if (bottom <= from) continue;
    if (top > from) line(ctx, withAlpha(theme.warn, 0.8), 1.5, [[x, from], [x, Math.min(top, end)]]);
    from = bottom;
  }
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(x, end, DOT, 0, Math.PI * 2);
  ctx.fillStyle = theme.warn;
  ctx.fill();
  ctx.strokeStyle = BACKDROP;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
