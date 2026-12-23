import type { CycleKind, Point } from '@/lib/physics/ottodiesel';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { KINDS, P_TICKS, heatEdges, place, ruler, shares, type Edge, type Layout, type Pixel, type Rect } from './geometry';
import { placeLabels, type CycleScene, type Placed, type SceneState } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'in', text: "Alınan ısı qg: Otto'da dik duvar, Diesel'de düz çatı" },
  { swatch: 'work', text: 'Net iş wnet: siluetin alanı; çubuktaki payı verimdir' },
  { swatch: 'out', text: 'Atılan ısı qç' },
  { swatch: 'air', text: 'Cetvel: en büyük hacim r eşit dilimdir, hava ilkine sıkışır' },
  { swatch: 'dashed', text: 'Kesikli çizgi Diesel, sürekli çizgi Otto' },
] as const;

/** Diesel'in izentropik eğrileri kesiklidir; Otto'nunkiler sürekli */
const DASH: Readonly<Record<CycleKind, readonly number[]>> = { otto: [], diesel: [7, 4] };
/** Eğrilerdeki okların yeri, en büyük hacmin oranı: üçü ayrı düşeylerde durur */
const ARROW_AT = { compression: 0.37, otto: 0.3, diesel: 0.46 } as const;
/** Bundan kısa kenara ısı oku sığmaz [px] */
const MIN_EDGE = 16;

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

/** `from` ile `to`nun ortasında, `from`dan `to`ya bakan dolu üçgen */
function head(ctx: CanvasRenderingContext2D, color: string, from: Pixel, to: Pixel): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const [x, y] = [(from[0] + to[0]) / 2 + dx * 6, (from[1] + to[1]) / 2 + dy * 6];
  shape(ctx, color, [[x, y], [x - dx * 11 - dy * 6, y - dy * 11 + dx * 6], [x - dx * 11 + dy * 6, y - dy * 11 - dx * 6]]);
}

const block = (ctx: CanvasRenderingContext2D, color: string, { x, y, w, h }: Rect): void => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const { plot } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  for (const p of P_TICKS.slice(1)) {
    const y = place(l, [0, p])[1];
    line(ctx, withAlpha(theme.muted, 0.16), 1, [plot.x, y], [right, y]);
  }
  if (s.cycles) {
    for (const kind of KINDS) shape(ctx, withAlpha(theme.elevation, 0.24), outline(l, s.cycles[kind]));
    for (const kind of KINDS) drawRuler(ctx, l, kind, s.cycles[kind], theme);
    for (const kind of KINDS) drawCycle(ctx, l, kind, s.cycles[kind], theme);
    drawArrows(ctx, l, s.cycles, theme);
  }
  line(ctx, theme.muted, 1.5, [plot.x, plot.y - 4], [plot.x, bottom], [right, bottom]);
  for (const kind of KINDS) {
    if (s.cycles) {
      const { work, lost } = shares(l, kind, s.cycles[kind].efficiency);
      block(ctx, theme.elevation, work);
      block(ctx, theme.staticColor, lost);
    } else {
      const { x, y, w, h } = l.bars[kind];
      ctx.strokeStyle = theme.muted;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    }
  }

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = theme[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Siluet: sıkıştırma, ısı alma, genişleme ve ısı atmanın çevrelediği alan */
const outline = (l: Layout, { compression, expansion }: CycleScene): Pixel[] => [...compression, ...expansion].map((point) => place(l, point));

function drawCycle(ctx: CanvasRenderingContext2D, l: Layout, kind: CycleKind, { compression, expansion, corners }: CycleScene, theme: Theme): void {
  const [c1, c2, c3, c4] = corners.map((corner) => place(l, corner)) as [Pixel, Pixel, Pixel, Pixel];
  ctx.setLineDash([...DASH[kind]]);
  line(ctx, theme.text, 2, ...compression.map((point) => place(l, point)));
  line(ctx, theme.text, 2, ...expansion.map((point) => place(l, point)));
  ctx.setLineDash([]);
  line(ctx, theme.dynamic, 4, c2, c3);
  line(ctx, theme.staticColor, 6, c4, c1);
}

/** Çevrimin yönü: ısı duvarda yukarı, çatıda sağa; genişleme aşağı; ortak sıkıştırma eğrisinde tek ok yukarı */
function drawArrows(ctx: CanvasRenderingContext2D, l: Layout, { otto, diesel }: NonNullable<SceneState['cycles']>, theme: Theme): void {
  const edge = ({ corners }: CycleScene): Edge => [place(l, corners[1]), place(l, corners[2])];
  const heated = heatEdges(edge(otto), edge(diesel));
  for (const kind of KINDS) {
    const [from, to] = heated[kind];
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) >= MIN_EDGE) head(ctx, theme.dynamic, from, to);
  }
  const along = (curve: readonly Point[], share: number) => {
    const points = curve.map((point) => place(l, point));
    const x = l.plot.x + share * l.plot.w;
    const i = points.findIndex((point, k) => k > 0 && (points[k - 1]![0] - x) * (point[0] - x) <= 0);
    head(ctx, theme.text, points[i - 1]!, points[i]!);
  };
  along(otto.expansion, ARROW_AT.otto);
  along(diesel.expansion, ARROW_AT.diesel);
  along(otto.compression, ARROW_AT.compression);
}

/** En büyük hacim r eşit dilime bölünür; dolu ilk dilim, sıkışmış havanın yeridir. Kılavuz onu çevrimin 2. köşesine bağlar. */
function drawRuler(ctx: CanvasRenderingContext2D, l: Layout, kind: CycleKind, { r, corners }: CycleScene, theme: Theme): void {
  const { x, y, w, h } = ruler(l, kind);
  const [edge, top] = place(l, corners[1]);
  ctx.setLineDash([2, 3]);
  line(ctx, theme.muted, 1, [edge, top], [edge, y]);
  ctx.setLineDash([]);
  block(ctx, theme.text, { x, y, w: edge - x, h });
  for (let i = 2; i < r; i++) line(ctx, theme.muted, 1, [x + (w * i) / r, y], [x + (w * i) / r, y + h]);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
}
