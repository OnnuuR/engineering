import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { ARROW, EXAGGERATION, GAUGE_FULL, columnLine, effectiveSpan, gaugeY, onColumn, type Layout, type Point } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

export { computeLayout, type Layout } from './geometry';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'load', text: 'Yük P; göstergede dolu kısım, üst uç 80\u202fkN' },
  { swatch: 'length', text: 'Etkin boy KL: yarım dalganın boyu; konsolda yarısı görünür' },
  { swatch: 'column', text: `Kolon: yana sapması ${EXAGGERATION} kat büyütülmüş` },
  { swatch: 'axis', text: 'Kesitte kesikli çizgi: en küçük I\'nın ekseni' },
] as const;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, ...points: Point[]): void {
  path(ctx, points);
  ctx.stroke();
}

function circle(ctx: CanvasRenderingContext2D, [x, y]: Point, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function arrow(ctx: CanvasRenderingContext2D, [x0, y0]: Point, [x1, y1]: Point): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
  const h = Math.min(8, length * 0.6);
  line(ctx, [x0, y0], [x1 - ux * h * 0.8, y1 - uy * h * 0.8]);
  path(ctx, [[x1, y1], [x1 - ux * h - uy * h * 0.55, y1 - uy * h + ux * h * 0.55], [x1 - ux * h + uy * h * 0.55, y1 - uy * h - ux * h * 0.55]]);
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawSection(ctx, l, s, theme);
  drawSupports(ctx, l, s, theme);
  drawEffective(ctx, l, s, theme);
  drawColumn(ctx, l, s, theme);
  drawGauge(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = {
    text: theme.text, muted: theme.muted, load: theme.dynamic, critical: theme.mark, crush: theme.muted, length: theme.elevation, warn: theme.bad,
  };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `400 ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Kesit üstten: sağ, kolonun eğildiği yöndür; kesikli çizgi en küçük atalet momentinin ekseni. */
function drawSection(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, s: k } = l.section;
  ctx.fillStyle = withAlpha(theme.staticColor, 0.45);
  ctx.strokeStyle = theme.staticPale;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (s.section === 'round') ctx.arc(x, y, 10 * k, 0, Math.PI * 2);
  else ctx.rect(x - 4 * k, y - 20 * k, 8 * k, 40 * k);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  line(ctx, [x, y - 21 * k], [x, y + 21 * k]);
  ctx.setLineDash([]);
}

/** Tarama çizgili zemin ya da ankastre bloğu */
function hatch(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, down: 1 | -1): void {
  line(ctx, [x - half, y], [x + half, y]);
  for (let dx = -half; dx < half; dx += 6) line(ctx, [x + dx + (down > 0 ? 5 : 0), y], [x + dx + (down > 0 ? 0 : 5), y + 6 * down]);
}

function drawSupports(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const top = l.base - s.length * l.s;
  ctx.strokeStyle = theme.muted;
  ctx.fillStyle = theme.muted;
  ctx.lineWidth = 1.5;
  if (s.ends === 'pinned') {
    path(ctx, [[l.axis, l.base], [l.axis - 9, l.base + 11], [l.axis + 9, l.base + 11]]);
    ctx.closePath();
    ctx.stroke();
    hatch(ctx, l.axis, l.base + 11, 15, 1);
  } else {
    ctx.fillRect(l.axis - 9, l.base - 3, 18, 7);
    hatch(ctx, l.axis, l.base + 4, 17, 1);
  }
  if (s.ends === 'cantilever') return;
  // Üst uç yalnızca aşağı kayabilir: iki yanında kılavuz.
  for (const side of [-1, 1]) line(ctx, [l.axis + side * 13, top - 9], [l.axis + side * 13, top + 9]);
  if (s.ends === 'fixed') ctx.fillRect(l.axis - 11, top - 5, 22, 9);
  else for (const side of [-1, 1]) line(ctx, [l.axis + side * 4, top], [l.axis + side * 13, top]);
}

function drawEffective(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const span = effectiveSpan(l, s);
  ctx.strokeStyle = theme.elevation;
  ctx.lineWidth = 2;
  line(ctx, [l.dim, span.top], [l.dim, span.bottom]);
  line(ctx, [l.dim - 5, span.top], [l.dim + 5, span.top]);
  if (!span.open) {
    line(ctx, [l.dim - 5, span.bottom], [l.dim + 5, span.bottom]);
    return;
  }
  // Konsol: dalganın öbür yarısı mesnedin altında sürer.
  ctx.setLineDash([3, 3]);
  line(ctx, [l.dim, span.bottom], [l.dim, span.bottom + 15]);
  ctx.setLineDash([]);
}

function drawColumn(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  // Yüklenmemiş düz kolonun ekseni
  ctx.strokeStyle = withAlpha(theme.muted, 0.6);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  line(ctx, [l.axis, l.base], [l.axis, l.base - s.length * l.s]);
  ctx.setLineDash([]);

  ctx.strokeStyle = s.buckled || s.crushed ? theme.bad : theme.staticColor;
  ctx.lineWidth = s.section === 'round' ? 8 : 4;
  line(ctx, ...columnLine(l, s));

  ctx.fillStyle = theme.elevation;
  if (!s.stocky) for (const mark of effectiveSpan(l, s).marks) {
    circle(ctx, mark, 3.5);
    ctx.fill();
  }
  if (s.load <= 0) return;
  const [x, y] = onColumn(l, s, 1);
  ctx.strokeStyle = theme.dynamic;
  ctx.fillStyle = theme.dynamic;
  ctx.lineWidth = 3;
  arrow(ctx, [x, y - ARROW - 5], [x, y - 5]);
}

function drawGauge(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { left, right, top, bottom } = l.bar;
  const fill = gaugeY(l, s.load);
  ctx.fillStyle = withAlpha(theme.muted, 0.14);
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.fillStyle = theme.dynamic;
  ctx.fillRect(left, fill, right - left, bottom - fill);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(left, top, right - left, bottom - top);
  if (s.locked) return;
  const mark = (load: number, color: string) => {
    const y = gaugeY(l, load);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3;
    line(ctx, [left - 3, y], [right + 4, y]);
    // Ölçeğin üstündeki değer: çizgi üst uçta durur, ucu yukarıyı gösterir.
    if (load > GAUGE_FULL) {
      path(ctx, [[left - 3, y - 2], [right + 3, y - 2], [(left + right) / 2, y - 11]]);
      ctx.fill();
    }
  };
  mark(s.crush, theme.muted);
  if (!s.stocky) mark(s.critical, theme.mark);
}
