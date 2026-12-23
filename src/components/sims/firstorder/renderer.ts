import { START_TEMP, respond } from '@/lib/physics/firstorder';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { GHOST_WATER, TEMP_AXIS, curveOf, hangersOf, tempY, timeX, type Layout, type Pixel } from './geometry';
import { PENNANT, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Beyaz termometre, pembe suyun
 * sıcaklığı ve ondan sarkan kalan fark (PID sayfasında da hedef ve hata pembedir), turuncu τ ve başlangıç teğeti.
 */
export const LEGEND = [
  { swatch: 'temp', text: 'Termometrenin sıcaklığı' },
  { swatch: 'ghost', text: "Aynı termometre 40\u202f°C'lik suda" },
  { swatch: 'gap', text: "Kalan fark: her sarkıt öncekinin %37'si boyunda" },
  { swatch: 'tau', text: 'τ bayrağı ve başlangıç teğeti (kesikli)' },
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
  const { plot } = l;
  const bottom = plot.y + plot.h;
  const right = plot.x + plot.w;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  for (const t of TEMP_AXIS.ticks.slice(1)) line(ctx, withAlpha(theme.muted, 0.18), 1, [], [[plot.x, tempY(l, t)], [right, tempY(l, t)]]);
  line(ctx, theme.muted, 1.5, [], [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  drawThermometer(ctx, l, s, theme);
  line(ctx, theme.mark, 2, [6, 5], [[plot.x, tempY(l, s.water)], [right, tempY(l, s.water)]]);
  if (!s.locked) drawResponse(ctx, l, s, theme);
  ctx.setLineDash([]);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, water: theme.mark, tau: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawResponse(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const bottom = plot.y + plot.h;
  const target = tempY(l, s.water);
  const hangers = hangersOf(l, s.water, s.tau);
  const pole = timeX(l, s.tau);

  if (s.water !== GHOST_WATER) {
    line(ctx, withAlpha(theme.text, 0.45), 2, [], curveOf(l, GHOST_WATER, s.tau));
    disc(ctx, theme.muted, [pole, tempY(l, respond(GHOST_WATER, s.tau, s.tau).temp)], 3.5);
  }
  // Sarkıtın ucundan eksene inen iz: altındaki "2τ, 3τ, 4τ" yazılarına bağlar.
  for (const { x, tip } of hangers.slice(2)) line(ctx, withAlpha(theme.dynamic, 0.45), 1, [2, 3], [[x, tip], [x, bottom]]);
  // Bayrak: direği eksenden grafiğin tepesine çıkar, sarkıt önünden geçer.
  line(ctx, theme.dynamic, 2, [], [[pole, bottom], [pole, plot.y]]);
  shape(ctx, theme.dynamic, [[pole, plot.y], [pole + PENNANT.w, plot.y + PENNANT.h / 2], [pole, plot.y + PENNANT.h]]);
  for (const { x, top, tip, half } of hangers)
    shape(ctx, theme.mark, [[x - half, top], [x + half, top], [x + 0.45 * half, tip], [x - 0.45 * half, tip]]);
  line(ctx, theme.dynamic, 1.75, [4, 4], [[plot.x, bottom], [pole, target]]);
  line(ctx, theme.text, 3, [], curveOf(l, s.water, s.tau));

  // Zaman imleci: eğrideki nokta ile termometrenin yüzeyi aynı yüksekliktedir.
  const at: Pixel = [timeX(l, s.time), tempY(l, respond(s.water, s.tau, s.time).temp)];
  line(ctx, withAlpha(theme.text, 0.55), 1, [2, 4], [at, [l.tube.x - l.tube.half, at[1]]]);
  disc(ctx, BACKDROP, at, 7);
  disc(ctx, theme.text, at, 5);
}

/** Su kabı ve içinde grafiğin ölçeğindeki termometre; dolgusu ve kalan fark çubuğu yalnızca kapı açıkken */
function drawThermometer(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { beaker, tube, plot } = l;
  const floor = beaker.y + beaker.h;
  ctx.fillStyle = withAlpha(theme.staticDeep, 0.4);
  ctx.fillRect(beaker.x, beaker.y + 8, beaker.w, beaker.h - 8);
  line(ctx, theme.muted, 1.5, [], [[beaker.x, beaker.y], [beaker.x, floor], [beaker.x + beaker.w, floor], [beaker.x + beaker.w, beaker.y]]);

  const base = tempY(l, START_TEMP);
  disc(ctx, theme.muted, tube.bulb, tube.radius + 1.5);
  disc(ctx, theme.text, tube.bulb, tube.radius - 1);
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(tube.x - tube.half, plot.y, 2 * tube.half, base - plot.y);
  const target = tempY(l, s.water);
  if (!s.locked) {
    const level = tempY(l, respond(s.water, s.tau, s.time).temp);
    ctx.fillStyle = theme.text;
    ctx.fillRect(tube.x - tube.half, level, 2 * tube.half, base - level);
    ctx.fillStyle = theme.mark;
    ctx.fillRect(tube.x + tube.half + 4, target, 4, level - target);
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tube.x - tube.half, plot.y, 2 * tube.half, base - plot.y);
  line(ctx, theme.mark, 2, [], [[tube.x - tube.half - 5, target], [tube.x + tube.half + 8, target]]);
}
