import { tieUnits } from '@/lib/format';
import { FIRST_AMPLITUDE } from '@/lib/sim/freevib.sim';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { A_MAX, FREE_LENGTH, WINDOW, ceilingY, levelY, timeX, type Layout, type Moment, type Scene } from './geometry';
import type { Label } from './labels';

/**
 * Serbest titreşim sahnesinin çizimi. Birinci kütle ve kalın eğrisi mavi, ikinci kütle ve ince eğrisi turuncu,
 * çökme cetveli yeşildir. Beyaz noktalar iki eğrinin de denge çizgisini kestiği anlardır. Kilitliyken yalnızca
 * birinci kütlenin eğrisi vardır; ikinci eğri, noktalar, süre çizgileri ve an çizilmez.
 */
export const LEGEND = [
  { swatch: 'first', text: tieUnits(`Birinci kütle: genliği hep ${FIRST_AMPLITUDE} mm`) },
  { swatch: 'second', text: 'İkinci kütle: genliğini sen seçersin' },
  { swatch: 'node', text: 'Denge konumundan geçiş anı' },
  { swatch: 'ruler', text: 'Statik çökme δ: boş yayın ucundan denge çizgisine' },
] as const;

export interface SceneFrame {
  labels: readonly Label[];
  scene: Scene;
  moment: Moment;
  locked: boolean;
}

type Point = readonly [number, number];
const NODE_RADIUS = 5;

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** `top` ile `bottom` arasında yedi sarımlı yay. */
function spring(ctx: CanvasRenderingContext2D, x: number, top: number, bottom: number, half: number): void {
  const turns = 7;
  const lead = (bottom - top) * 0.06;
  const pitch = (bottom - top - 2 * lead) / (2 * turns);
  const coil = Array.from({ length: 2 * turns }, (_, i): Point => [x + (i % 2 ? half : -half), top + lead + (i + 0.5) * pitch]);
  polyline(ctx, [[x, top], [x, top + lead], ...coil, [x, bottom - lead], [x, bottom]]);
}

function drawGrid(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const [top, bottom] = [levelY(l, A_MAX), levelY(l, -A_MAX)];
  const right = timeX(l, WINDOW);
  ctx.lineWidth = 1;
  ctx.strokeStyle = withAlpha(t.muted, 0.25);
  for (const y of [top, bottom]) line(ctx, l.plot.x, y, right, y);
  for (const time of [WINDOW / 2, WINDOW]) line(ctx, timeX(l, time), top, timeX(l, time), bottom);
  ctx.strokeStyle = t.muted;
  line(ctx, l.plot.x, top, l.plot.x, bottom);
  // Denge çizgisi bütün sahneyi keser: cetvelin alt ucu, iki kütlenin dengesi ve eğrilerin sıfırı aynı yerdedir.
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.2;
  line(ctx, 4, l.eq, right, l.eq);
  ctx.restore();
}

/** Tavan sahnenin tepesinden alt yüzüne dek dolu bir döşemedir. */
function drawCeiling(ctx: CanvasRenderingContext2D, l: Layout, y: number, t: Theme): void {
  ctx.fillStyle = withAlpha(t.muted, 0.12);
  ctx.fillRect(0, 0, l.width, y);
  ctx.strokeStyle = withAlpha(t.muted, 0.6);
  ctx.lineWidth = 1;
  for (let x = 2; x < l.width + 6; x += 9) line(ctx, x, y, x - 5, y - 5);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 3;
  line(ctx, 0, y, l.width, y);
}

/** Boş yay ve ucundan denge çizgisine inen cetvel: çentikler 10 mm, uzunları 50 mm arayla. */
function drawRuler(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, ceiling: number, t: Theme): void {
  const end = ceiling + FREE_LENGTH * l.scale;
  ctx.strokeStyle = withAlpha(t.text, 0.55);
  ctx.lineWidth = scene.wire;
  spring(ctx, l.free, ceiling, end, 6);
  ctx.strokeStyle = t.elevation;
  ctx.lineWidth = 1;
  for (let mm = 10; mm < scene.sag; mm += 10) line(ctx, l.free, end + mm * l.scale, l.free - (mm % 50 ? 4 : 8), end + mm * l.scale);
  ctx.lineWidth = 2.5;
  line(ctx, l.free, end, l.free, l.eq);
  line(ctx, l.free - 7, end, l.free + 7, end);
  line(ctx, l.free - 7, l.eq, l.free + 7, l.eq);
}

function drawMass(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, index: 0 | 1, x: number, ceiling: number, color: string, t: Theme): void {
  const cx = l.masses[index];
  const hook = levelY(l, x);
  const { w, h } = scene.body;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = scene.wire;
  spring(ctx, cx, ceiling, hook, l.compact ? 7 : 9);
  ctx.fillStyle = t.surface;
  ctx.fillRect(cx - w / 2, hook, w, h);
  ctx.fillStyle = withAlpha(color, 0.3);
  ctx.fillRect(cx - w / 2, hook, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - w / 2, hook, w, h);
}

/** Bir turun boyu eğrilerin üstünde, ilk geçiş (çeyrek tur) altında ölçülür. */
function drawTimes(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, t: Theme): void {
  const y = levelY(l, A_MAX) - 8;
  const [from, to] = [timeX(l, 0), timeX(l, scene.period)];
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 1.5;
  line(ctx, from, y, to, y);
  for (const x of [from, to]) line(ctx, x, y - 4, x, y + 4);
  const [x, node] = scene.nodes[0]!;
  ctx.lineWidth = 1;
  line(ctx, x, node, x, levelY(l, -A_MAX) + l.font + 10);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  const { scene, moment, locked } = frame;
  const ceiling = ceilingY(l, scene.sag);
  const colors = [t.staticColor, t.dynamic] as const;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawGrid(ctx, l, t);

  // Genlikler eşitken iki eğri üst üstedir: kalın mavinin üstünde ince turuncu, ikisi de görünür.
  ctx.lineWidth = 5;
  ctx.strokeStyle = withAlpha(colors[0], 0.75);
  polyline(ctx, scene.first);
  if (!locked) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors[1];
    polyline(ctx, scene.second);
    drawTimes(ctx, l, scene, t);
    // O an: kütleden eğrisindeki noktaya yatay çizgi
    const now = timeX(l, moment.t);
    ctx.lineWidth = 1;
    ctx.strokeStyle = withAlpha(t.text, 0.5);
    line(ctx, now, levelY(l, A_MAX), now, levelY(l, -A_MAX));
    ctx.save();
    ctx.setLineDash([2, 3]);
    ctx.lineWidth = 1.5;
    moment.x.forEach((x, i) => {
      ctx.strokeStyle = colors[i]!;
      line(ctx, l.masses[i]!, levelY(l, x), now, levelY(l, x));
    });
    ctx.restore();
    moment.x.forEach((x, i) => {
      ctx.fillStyle = colors[i]!;
      dot(ctx, now, levelY(l, x), 4.5);
    });
  }

  drawCeiling(ctx, l, ceiling, t);
  drawRuler(ctx, l, scene, ceiling, t);
  drawMass(ctx, l, scene, 0, moment.x[0], ceiling, colors[0], t);
  drawMass(ctx, l, scene, 1, moment.x[1], ceiling, colors[1], t);
  if (!locked) {
    for (const [x, y] of scene.nodes) {
      ctx.fillStyle = t.surface;
      dot(ctx, x, y, NODE_RADIUS + 1.5);
      ctx.fillStyle = t.text;
      dot(ctx, x, y, NODE_RADIUS);
    }
  }

  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = { ruler: t.elevation, text: t.text, muted: t.muted }[label.tone];
    if (label.plain) ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
