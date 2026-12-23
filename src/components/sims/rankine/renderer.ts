import { DOME } from '@/lib/physics/rankine';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { barLength, entropyX, place, tempY, thickness, type Layout, type Rect } from './geometry';
import { ELEMENTS, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'in', text: 'Alınan ısı qg; ortalama sıcaklığı Tm' },
  { swatch: 'work', text: 'İş: türbinin verdiği wt, pompanın aldığı wp' },
  { swatch: 'out', text: 'Atılan ısı qç' },
  { swatch: 'dome', text: 'Doyma kubbesi: solu sıvı, sağı kızgın buhar, altı karışım' },
] as const;

type Pixel = readonly [x: number, y: number];

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Pixel[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

/** Ucu (x, y)'de, (dx, dy) yönüne bakan dolu üçgen */
const head = (ctx: CanvasRenderingContext2D, color: string, x: number, y: number, dx: number, dy: number, size: number): void =>
  shape(ctx, color, [[x, y], [x - dx * size - dy * size * 0.6, y - dy * size - dx * size * 0.6], [x - dx * size + dy * size * 0.6, y - dy * size + dx * size * 0.6]]);

/** Sağa bakan enerji oku: gövdesinin kalınlığı enerjiyle orantılı */
function flow(ctx: CanvasRenderingContext2D, color: string, x1: number, x2: number, y: number, energy: number): void {
  const half = thickness(energy) / 2;
  const neck = x2 - 11;
  shape(ctx, color, [[x2, y], [neck, y - half - 5], [neck, y - half], [x1, y - half], [x1, y + half], [neck, y + half], [neck, y + half + 5]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const { plot } = l;
  const bottom = plot.y + plot.h;
  ctx.setLineDash([5, 4]);
  line(ctx, theme.loss, 1.5, ...DOME.map((point) => place(l, point)));
  ctx.setLineDash([]);
  if (s.texts) drawCycle(ctx, l, s, theme);
  line(ctx, theme.muted, 1.5, [plot.x, plot.y - 6], [plot.x, bottom], [plot.x + plot.w, bottom]);
  drawScheme(ctx, l, s, theme);
  if (s.texts) drawBars(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, in: theme.dynamic, out: theme.staticColor, work: theme.elevation, bad: theme.bad };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawCycle(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const points = s.path.map((point) => place(l, point));
  const [first, inlet, exit] = [points[0]!, points.at(-2)!, points.at(-1)!];
  shape(ctx, withAlpha(theme.elevation, 0.25), points);
  const mean = tempY(l, s.tm);
  ctx.setLineDash([3, 4]);
  line(ctx, theme.dynamic, 1, [l.plot.x, inlet[1]], inlet);
  line(ctx, theme.dynamic, 1.5, [l.plot.x, mean], [inlet[0], mean]);
  line(ctx, theme.staticColor, 1, [l.plot.x, first[1]], first);
  // Islaklık: 4'ten doymuş buhara kalan yol
  line(ctx, s.wet ? theme.bad : theme.muted, 1.5, exit, [entropyX(l, s.sg), exit[1]]);
  ctx.setLineDash([]);
  line(ctx, theme.dynamic, 2.5, ...points.slice(0, -1));
  line(ctx, theme.elevation, 2.5, inlet, exit);
  line(ctx, theme.staticColor, 2.5, exit, first);
  // Yön: kaynama sağa, türbin aşağı, kondenser sola.
  const boil = points.findIndex(([, y], i) => i > 0 && Math.abs(y - points[i - 1]![1]) < 1e-9);
  const [a, b] = [points[boil - 1]!, points[boil]!];
  head(ctx, theme.dynamic, (a[0] + b[0]) / 2 + 5, a[1], 1, 0, 9);
  head(ctx, theme.elevation, inlet[0], inlet[1] + (exit[1] - inlet[1]) * 0.4 + 5, 0, 1, 9);
  head(ctx, theme.staticColor, first[0] + (exit[0] - first[0]) * 0.5 - 5, exit[1], -1, 0, 9);
  for (const [x, y] of [first, inlet, exit]) {
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = theme.text;
    ctx.fill();
  }
}

function drawScheme(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { boxes, left, right } = l.scheme;
  const { kazan, türbin, kondenser, pompa } = boxes;
  const midX = (r: Rect) => r.x + r.w / 2;
  const midY = (r: Rect) => r.y + r.h / 2;
  // Akışkanın yolu: pompa, kazan, türbin, kondenser
  const pipe = (from: Pixel, to: Pixel, dx: number, dy: number) => {
    line(ctx, theme.muted, 2, from, to);
    head(ctx, theme.muted, to[0], to[1], dx, dy, 8);
  };
  pipe([midX(pompa), pompa.y], [midX(kazan), kazan.y + kazan.h], 0, -1);
  pipe([kazan.x + kazan.w, midY(kazan)], [türbin.x, midY(türbin)], 1, 0);
  pipe([midX(türbin), türbin.y + türbin.h], [midX(kondenser), kondenser.y], 0, 1);
  pipe([kondenser.x, midY(kondenser)], [pompa.x + pompa.w, midY(pompa)], -1, 0);
  for (const name of ELEMENTS) {
    const { x, y, w, h } = boxes[name];
    ctx.fillStyle = theme.surface;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  }
  if (!s.texts) return;
  flow(ctx, theme.dynamic, left, kazan.x - 1, midY(kazan), s.qin);
  flow(ctx, theme.elevation, türbin.x + türbin.w + 1, right, midY(türbin), s.wt);
  flow(ctx, theme.elevation, left, pompa.x - 1, midY(pompa), s.wp);
  flow(ctx, theme.staticColor, kondenser.x + kondenser.w + 1, right, midY(kondenser), s.qout);
}

function drawBars(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, h, pitch } = l.bars;
  ctx.fillStyle = theme.elevation;
  ctx.fillRect(x, y, barLength(l, s.efficiency), h);
  ctx.fillStyle = theme.loss;
  ctx.fillRect(x, y + pitch, barLength(l, s.carnot), h);
}
