import { tieUnits } from '@/lib/format';
import { V1 } from '@/lib/physics/boundarywork';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { NAIL, TILE, barLength, place, pressureY, volumeX, type Layout } from './geometry';
import { isotherm, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'work', text: tieUnits('Karo: 100 kPa × 0,1 m³ = 10 kJ iş') },
  { swatch: 'missing', text: 'Boş karo: en üst yola göre eksik kalan iş' },
  { swatch: 'top', text: 'En üst yol: önce genişle, sonra soğut' },
  { swatch: 'iso', text: 'Sabit sıcaklıktaki yol' },
] as const;

type Pixel = readonly [x: number, y: number];

function trace(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  trace(ctx, points);
  ctx.closePath();
  ctx.fill();
}

function outline(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace(ctx, points);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Ucu (x, y)'de, (dx, dy) yönüne bakan dolu üçgen */
const head = (ctx: CanvasRenderingContext2D, color: string, x: number, y: number, dx: number, dy: number, size: number): void =>
  shape(ctx, color, [[x, y], [x - dx * size - dy * size * 0.6, y - dy * size - dx * size * 0.6], [x - dx * size + dy * size * 0.6, y - dy * size + dx * size * 0.6]]);

/** Görünen bölümü bundan kısa olan parçaya ok konmaz [px]. */
const ARROW_MIN = 14;

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawCylinder(ctx, l, s, theme);
  if (s.texts) drawTiles(ctx, l, s, theme);
  const { plot } = l;
  const bottom = plot.y + plot.h;
  line(ctx, theme.muted, 1.5, [[plot.x, plot.y - 8], [plot.x, bottom], [plot.x + plot.w, bottom]]);
  if (s.texts) drawPaths(ctx, l, s, theme);
  for (const state of [[V1, s.p1], [s.v2, s.p2]] as const) {
    const [x, y] = place(l, state);
    ctx.beginPath();
    ctx.arc(x, y, NAIL, 0, Math.PI * 2);
    ctx.fillStyle = theme.text;
    ctx.fill();
    ctx.strokeStyle = BACKDROP;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  drawBar(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, work: theme.elevation, iso: theme.dynamic, nail: BACKDROP };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Numara çivinin açık renkli başındadır: koyu hale onu lekeye çevirirdi.
    if (label.tone === 'nail') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Yatık silindir, diyagramın hacim ölçeğinde: kesikli piston başlangıçta, dolu piston bitişte. */
function drawCylinder(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { y, h, end } = l.cylinder;
  const [x0, x1, x2] = [volumeX(l, 0), volumeX(l, V1), volumeX(l, s.v2)];
  const middle = y + h / 2;
  ctx.fillStyle = withAlpha(theme.staticPale, 0.18);
  ctx.fillRect(x0, y, x2 - x0, h);
  line(ctx, theme.text, 1, [[x1, y], [x1, y + h]], [3, 3]);
  if (x2 - x1 > 20) {
    line(ctx, theme.muted, 1.5, [[x1 + 5, middle], [x2 - 9, middle]]);
    head(ctx, theme.muted, x2 - 3, middle, 1, 0, 8);
  }
  ctx.fillStyle = theme.muted;
  ctx.fillRect(x2, y, 8, h);
  ctx.fillRect(x2 + 8, middle - 3, end + 8 - x2 - 8, 6);
  line(ctx, theme.text, 2.5, [[end, y - 1.5], [x0 - 1.5, y - 1.5], [x0 - 1.5, y + h + 1.5], [end, y + h + 1.5]]);
}

/** Yolun altındaki karolar dolu, en üst yola göre eksik kalanlar boştur; aralarındaki derzler zemin rengindedir. */
function drawTiles(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  for (const tile of s.missing) outline(ctx, withAlpha(theme.elevation, 0.5), 1, tile.outline.map((state) => place(l, state)));
  for (const tile of s.full) {
    const points = tile.outline.map((state) => place(l, state));
    shape(ctx, withAlpha(theme.elevation, 0.55), points);
    outline(ctx, BACKDROP, 2, points);
  }
}

function drawPaths(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  for (const p of [s.p1, s.p2]) line(ctx, theme.muted, 1, [[l.plot.x, pressureY(l, p)], [volumeX(l, V1), pressureY(l, p)]], [2, 4]);
  line(ctx, theme.muted, 2, ([[V1, s.p1], [s.v2, s.p1], [s.v2, s.p2]] as const).map((state) => place(l, state)), [7, 5]);
  line(ctx, theme.dynamic, 2, isotherm(s).map((state) => place(l, state)), [2, 4]);
  const points = s.path.map((state) => place(l, state));
  line(ctx, theme.text, 3, points);
  // Yön oku, parçanın çivi başlarının dışında kalan bölümünün ortasındadır.
  const [first, last] = [points[0]!, points.at(-1)!];
  const hidden = ([x, y]: Pixel, [nx, ny]: Pixel) => (Math.hypot(x - nx, y - ny) < 1 ? NAIL : 0);
  for (const [i, a] of points.slice(0, -1).entries()) {
    const b = points[i + 1]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [from, to] = [hidden(a, first), length - hidden(b, last)];
    if (to - from < ARROW_MIN) continue;
    const [dx, dy] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const size = Math.min(12, 0.6 * (to - from));
    const tip = (from + to + size) / 2;
    head(ctx, theme.text, a[0] + dx * tip, a[1] + dy * tip, dx, dy, size);
  }
}

/** Aynı karolar uç uca: dolu olanlar bu yolun işi, boş olanlar en üst yola kadar eksik kalan. Derzler her 10 kJ'de. */
function drawBar(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, w, h } = l.bar;
  const at = (work: number) => x + barLength(l, work);
  ctx.fillStyle = withAlpha(theme.muted, 0.12);
  ctx.fillRect(x, y, w, h);
  if (!s.texts) return;
  ctx.fillStyle = withAlpha(theme.elevation, 0.85);
  ctx.fillRect(x, y, barLength(l, s.w), h);
  if (s.wTop - s.w > 0.01) outline(ctx, withAlpha(theme.elevation, 0.5), 1, [[at(s.w), y + 0.5], [at(s.wTop), y + 0.5], [at(s.wTop), y + h - 0.5], [at(s.w), y + h - 0.5]]);
  for (let work = TILE.work; work < s.wTop - 0.01; work += TILE.work) {
    const whole = work < s.w + 0.01;
    line(ctx, whole ? BACKDROP : withAlpha(theme.elevation, 0.5), whole ? 2 : 1, [[at(work), y], [at(work), y + h]]);
  }
  line(ctx, theme.muted, 2, [[at(s.wTop), y - 7], [at(s.wTop), y + h]]);
  line(ctx, theme.dynamic, 2, [[at(s.wIso), y], [at(s.wIso), y + h + 7]]);
}
