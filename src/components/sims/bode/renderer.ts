import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  OMEGA_TICKS, RULER, RUNGS, crestOf, curveOf, dbY, omegaX, straightOf, wallsOf, waveOf,
  type Layout, type Pixel, type Rect,
} from './geometry';
import { BALL, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Dersin öbür sayfalarındaki gibi giriş
 * pembe, sistemin çıkışı beyaz, zaman sabitinden gelen (köşe) turuncudur.
 */
export const LEGEND = [
  { swatch: 'output', text: 'Genlik eğrisi, çıkış dalgası ve çıkış çubuğu' },
  { swatch: 'input', text: 'Giriş dalgası, çıkıştaki soluk eşi ve giriş çubuğu' },
  { swatch: 'corner', text: 'Köşe frekansı ve köşeli yaklaşık çizim (kesikli)' },
  { swatch: 'wall', text: 'Duvar: kalınlığı zaman sabitiyle orantılı' },
] as const;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[], points: readonly Pixel[]): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawLadder(ctx, l, theme);
  if (s.texts) drawCurve(ctx, l, s, theme);
  drawWaves(ctx, l, s, theme);
  drawBars(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, input: theme.mark, corner: theme.dynamic };
  // "2 tur" yazısının iki yanı: panelin açı aralığını gösteren ölçü çizgisi.
  const turns = labels.find(({ id }) => id === 'turns')!;
  for (const [end, near] of [[l.input.x, turns.box.left - 5], [l.input.x + l.input.w, turns.box.right + 5]] as const) {
    line(ctx, withAlpha(theme.muted, 0.6), 1, [], [[end, turns.y], [near, turns.y]]);
    line(ctx, withAlpha(theme.muted, 0.6), 1, [], [[end, turns.y - 4], [end, turns.y + 4]]);
  }
  ctx.setLineDash([]);
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** İki ray ve eşit aralıklı basamaklar; dikey çizgiler dekatlardır. */
function drawLadder(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme): void {
  const { plot } = l;
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;
  for (const omega of OMEGA_TICKS.slice(1, -1)) line(ctx, withAlpha(theme.muted, 0.16), 1, [], [[omegaX(l, omega), plot.y], [omegaX(l, omega), bottom]]);
  for (const rung of RUNGS) line(ctx, withAlpha(theme.muted, 0.42), 3, [], [[plot.x, dbY(l, rung)], [right, dbY(l, rung)]]);
  for (const x of [plot.x, right]) line(ctx, theme.muted, 4, [], [[x, plot.y - 5], [x, bottom + 5]]);
}

function drawCurve(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const right = plot.x + plot.w;
  const bottom = plot.y + plot.h;
  const ball: Pixel = [omegaX(l, s.omega), dbY(l, s.db)];
  const [start, corner, end] = straightOf(l, s.system) as [Pixel, Pixel, Pixel];
  line(ctx, withAlpha(theme.dynamic, 0.6), 1.5, [2, 4], [corner, [corner[0], bottom]]);
  line(ctx, theme.dynamic, 2, [6, 4], [start, corner, end]);
  line(ctx, theme.text, 3, [], curveOf(l, s.system));
  // Topun okunduğu üç yer: solda dB, sağda kat, altta ω.
  line(ctx, withAlpha(theme.text, 0.6), 1.25, [2, 4], [[plot.x, ball[1]], [right, ball[1]]]);
  if (ball[0] > plot.x + 4 && ball[0] < right - 4) line(ctx, withAlpha(theme.text, 0.6), 1.25, [2, 4], [ball, [ball[0], bottom]]);
  disc(ctx, theme.dynamic, corner, 4.5);
  disc(ctx, BACKDROP, ball, BALL + 2);
  disc(ctx, theme.text, ball, BALL);
}

/** Bir panelin açı ekseni */
const axis = (ctx: CanvasRenderingContext2D, { x, y, w, h }: Rect, theme: Theme): void =>
  line(ctx, withAlpha(theme.muted, 0.6), 1, [], [[x, y + h / 2], [x + w, y + h / 2]]);

function drawWaves(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { input, output } = l;
  axis(ctx, input, theme);
  axis(ctx, output, theme);
  line(ctx, theme.mark, 2.5, [], waveOf(input, 1, 0));
  if (s.texts) {
    // Girişin soluk eşi aynı açı ekseninde: iki tepenin arası gecikmedir.
    line(ctx, withAlpha(theme.mark, 0.4), 1.5, [], waveOf(output, 1, 0));
    line(ctx, theme.text, 2.5, [], waveOf(output, s.ratio, s.phase));
    const from = crestOf(output, 1, 0);
    const to = crestOf(output, s.ratio, s.phase);
    const y = output.y - 5;
    line(ctx, withAlpha(theme.text, 0.6), 1.25, [2, 3], [[to[0], y], to]);
    if (to[0] - from[0] > 7) {
      line(ctx, theme.text, 1.75, [], [[from[0], y], [to[0] - 5, y]]);
      shape(ctx, theme.text, [[to[0], y], [to[0] - 7, y - 4], [to[0] - 7, y + 4]]);
    }
    disc(ctx, theme.text, to, 3.5);
  }
  for (const wall of wallsOf(l, s.system)) drawWall(ctx, wall, theme);
}

/** Tuğla örgüsü; ince duvarda yalnızca gövde */
function drawWall(ctx: CanvasRenderingContext2D, { x, y, w, h }: Rect, theme: Theme): void {
  ctx.fillStyle = theme.loss;
  ctx.fillRect(x, y, w, h);
  if (w < 9) return;
  const rows = Math.round(h / 9);
  for (let i = 1; i < rows; i++) line(ctx, BACKDROP, 1, [], [[x, y + (i * h) / rows], [x + w, y + (i * h) / rows]]);
  for (let i = 0; i < rows; i++) {
    const joint = x + w * (i % 2 === 0 ? 0.35 : 0.7);
    line(ctx, BACKDROP, 1, [], [[joint, y + (i * h) / rows], [joint, y + ((i + 1) * h) / rows]]);
  }
}

function drawBars(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, w, h, input, output } = l.bars;
  ctx.fillStyle = theme.mark;
  ctx.fillRect(x, input, w, h);
  line(ctx, theme.muted, 1.5, [], [[x, input - 3], [x, output + h + 3]]);
  if (!s.texts) return;
  for (const { ratio } of RULER) line(ctx, theme.muted, 1, [], [[x + w * ratio, output + h + 1], [x + w * ratio, output + h + 6]]);
  ctx.fillStyle = theme.text;
  ctx.fillRect(x, output, w * s.ratio, h);
}
