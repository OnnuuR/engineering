import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { PISTON_W, curvesOf, fillOf, levelY, splitOf, volumeX, type Layout, type Pixel, type Rect } from './geometry';
import { LEVEL_TICKS, VOLUME_TICKS, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'path', text: 'Isınan suyun yolu; nokta şu anki durum' },
  { swatch: 'dome', text: 'Doyma kubbesi; sıvı kolu sol kenara yapışık' },
  { swatch: 'steam', text: 'Buhar' },
  { swatch: 'water', text: 'Sıvı su' },
] as const;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: readonly Pixel[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function fill(ctx: CanvasRenderingContext2D, color: string, { x, y, w, h }: Rect): void {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function dot(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

const steamColor = (theme: Theme): string => withAlpha(theme.staticPale, 0.8);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawGrid(ctx, l, s, theme);
  drawGauge(ctx, l, s, theme);
  if (s.texts) drawCurves(ctx, l, s, theme);
  drawCylinder(ctx, l, s, theme);
  for (const [band, share] of [[l.bands.mass, s.steamMass], [l.bands.volume, s.steamVolume]] as const) {
    if (s.texts) {
      const { steam, water } = splitOf(band, share);
      fill(ctx, steamColor(theme), steam);
      fill(ctx, theme.staticDeep, water);
    }
    ctx.strokeStyle = withAlpha(theme.muted, 0.6);
    ctx.lineWidth = 1;
    ctx.strokeRect(band.x, band.y, band.w, band.h);
  }

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, point: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawGrid(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, w, h } = l.plot;
  const faint = withAlpha(theme.muted, 0.16);
  for (const value of LEVEL_TICKS[s.diagram].slice(1)) line(ctx, faint, 1, [x, levelY(l, s.diagram, value)], [x + w, levelY(l, s.diagram, value)]);
  for (const value of VOLUME_TICKS.slice(1)) line(ctx, faint, 1, [volumeX(l, value), y], [volumeX(l, value), y + h]);
  line(ctx, theme.muted, 1.5, [x, y + h], [x + w, y + h]);
}

/** Termometre (T-v) ya da basınç sütunu (P-v): dolu kısmın tepesi durum noktasıyla aynı yüksekliktedir. */
function drawGauge(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, w, h } = l.gauge;
  const bottom = y + h;
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x, y - 3, w, h + 3);
  const bulb: Pixel = [x + w / 2, bottom + 5];
  if (s.diagram === 'tv') dot(ctx, s.texts ? theme.dynamic : theme.muted, bulb, 7);
  if (!s.texts) return;
  const top = curvesOf(l, s).point[1];
  fill(ctx, theme.dynamic, { x: x + 1.5, y: top, w: w - 3, h: bottom - top });
}

function drawCurves(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { dome, isobar, passed, ends, point } = curvesOf(l, s);
  ctx.setLineDash([5, 4]);
  for (const branch of dome) line(ctx, theme.loss, 1.5, ...branch);
  ctx.setLineDash([3, 4]);
  line(ctx, theme.dynamic, 1, [l.gauge.x + l.gauge.w, point[1]], point);
  line(ctx, theme.dynamic, 1, point, [point[0], l.cylinder.y]);
  ctx.setLineDash([]);
  line(ctx, withAlpha(theme.dynamic, 0.5), 1.5, ...isobar);
  line(ctx, theme.dynamic, 3, ...passed);
  for (const end of ends) {
    dot(ctx, theme.text, end, 4);
    dot(ctx, BACKDROP, end, 2.25);
  }
  dot(ctx, theme.dynamic, point, 6);
}

function drawCylinder(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, w, h } = l.cylinder;
  if (s.texts) {
    const { face, water, steam } = fillOf(l, s);
    if (steam) fill(ctx, steamColor(theme), steam);
    if (water) fill(ctx, theme.staticDeep, water);
    // Piston ve kolu: gövdesi zeminden, çerçevesi yazıdan; buharın açık rengine karışmaz.
    fill(ctx, withAlpha(theme.muted, 0.5), { x: face + PISTON_W, y: y + h / 2 - 3, w: l.width - 2 - face - PISTON_W, h: 6 });
    fill(ctx, theme.surface, { x: face, y, w: PISTON_W, h });
    ctx.strokeStyle = theme.text;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(face + 0.75, y + 0.75, PISTON_W - 1.5, h - 1.5);
  }
  // Kapalı uç solda, v = 0'da; sağ uç açıktır.
  line(ctx, theme.muted, 2, [x + w + PISTON_W, y - 1], [x - 1, y - 1], [x - 1, y + h + 1], [x + w + PISTON_W, y + h + 1]);
}
