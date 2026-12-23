import { LEIDENFROST, PEAK, Q_MAX, Q_MIN, atFlux } from '@/lib/physics/boiling';
import { FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { CURVE, X_AXIS, Y_AXIS, excessX, fluxY, place, vapourOf, type Layout, type Patch, type Pixel } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'curve', text: 'Kaynama eğrisi; kesikli bölümü yaklaşık' },
  { swatch: 'point', text: 'Yüzeyin şu anki noktası' },
  { swatch: 'jump', text: 'Sıçrama: yalnızca gücü ayarlarken' },
] as const;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Pixel[]): void {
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

/** Yatay sıçrama oku: `from`dan `to`ya, ucu `to`da */
function jump(ctx: CanvasRenderingContext2D, color: string, from: Pixel, to: Pixel): void {
  const way = Math.sign(to[0] - from[0]);
  line(ctx, color, 2.5, from, [to[0] - way * 9, to[1]]);
  shape(ctx, color, [to, [to[0] - way * 11, to[1] - 6], [to[0] - way * 11, to[1] + 6]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawPool(ctx, l, s, theme);
  drawPlot(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, point: theme.dynamic, water: theme.staticColor };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawPool(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { water, slab } = l;
  ctx.fillStyle = withAlpha(theme.staticDeep, 0.55);
  ctx.fillRect(water.x, water.y, water.w, water.h);
  line(ctx, theme.staticColor, 1.5, [water.x, water.y], [water.x + water.w, water.y]);
  // Yüzeyin rengi sıcaklığıyla griden turuncuya döner.
  const heat = s.texts ? Math.log(s.excess) / Math.log(1000) : 0;
  ctx.fillStyle = mix(parseHex('#3b4768'), parseHex('#c2410c'), heat * heat);
  ctx.fillRect(slab.x, slab.y, slab.w, slab.h);
  if (!s.texts) return;
  const { bubbles, patches } = vapourOf(l, s.excess, s.flux * 1000, s.regime);
  for (const patch of patches) drawPatch(ctx, slab.y, patch, theme);
  for (const { x, y, r } of bubbles) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(theme.staticPale, 0.35);
    ctx.fill();
    ctx.strokeStyle = theme.staticPale;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

/** Yüzeye yapışık buhar: tabanı yüzeyde, üstü dalgalı */
function drawPatch(ctx: CanvasRenderingContext2D, floor: number, { from, to, height }: Patch, theme: Theme): void {
  const n = Math.max(8, Math.round((to - from) / 6));
  const full = to - from > 120;
  const top = Array.from({ length: n + 1 }, (_, i): Pixel => {
    const t = i / n;
    // Kesintisiz filmin üstü dört kubbeyle dalgalanır, parçanınki iki ucunda yüzeye iner.
    return [from + t * (to - from), floor - (full ? height * (0.75 - 0.25 * Math.cos(8 * Math.PI * t)) : height * Math.sin(Math.PI * t))];
  });
  shape(ctx, withAlpha(theme.staticPale, 0.85), [[from, floor], ...top, [to, floor]]);
}

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const bottom = plot.y + plot.h;
  for (const t of X_AXIS.ticks) line(ctx, withAlpha(theme.muted, 0.18), 1, [excessX(l, t), plot.y], [excessX(l, t), bottom]);
  for (const t of Y_AXIS.ticks) line(ctx, withAlpha(theme.muted, 0.18), 1, [plot.x, fluxY(l, t)], [plot.x + plot.w, fluxY(l, t)]);
  line(ctx, theme.muted, 1.5, [plot.x, plot.y], [plot.x, bottom], [plot.x + plot.w, bottom]);
  if (!s.texts) return;
  const at = place(l, s.excess, s.flux);
  // Öğrencinin sabit tuttuğu büyüklük: sıcaklık dikey, akı yatay çizgidir; nokta onun eğriyi kestiği yerdedir.
  ctx.setLineDash([2, 4]);
  if (s.mode === 'guc') line(ctx, theme.dynamic, 1, [plot.x, at[1]], [plot.x + plot.w, at[1]]);
  else line(ctx, theme.dynamic, 1, [at[0], plot.y], [at[0], bottom]);
  ctx.setLineDash([5, 4]);
  line(ctx, theme.text, 2, ...CURVE.transition.map(([x, y]) => place(l, x, y)));
  ctx.setLineDash([]);
  line(ctx, theme.text, 2.5, ...CURVE.low.map(([x, y]) => place(l, x, y)));
  line(ctx, theme.text, 2.5, ...CURVE.film.map(([x, y]) => place(l, x, y)));
  if (s.mode === 'guc') {
    const [high, low] = [Q_MAX / 1000, Q_MIN / 1000];
    jump(ctx, theme.bad, place(l, PEAK, high), place(l, atFlux(Q_MAX, true).excess, high));
    jump(ctx, theme.bad, place(l, LEIDENFROST, low), place(l, atFlux(Q_MIN, false).excess, low));
  }
  ctx.beginPath();
  ctx.arc(at[0], at[1], 6, 0, Math.PI * 2);
  ctx.fillStyle = theme.dynamic;
  ctx.fill();
}
