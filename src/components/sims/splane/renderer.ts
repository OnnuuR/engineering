import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  MARK,
  RESPONSE_AXIS,
  TIME_AXIS,
  bareCurveOf,
  curveOf,
  dipOf,
  envelopeOf,
  mapX,
  mapY,
  polesOf,
  responseY,
  settlingX,
  timeX,
  zeroPlace,
  type Layout,
  type Pixel,
} from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Turuncu kutbun işidir (yeri, zarf, oturma
 * süresi), mavi sıfırınkidir (yeri ve cevaba kattığı pay). Pembe son değer ve turuncu süre dersin öbür sayfalarıyla aynıdır.
 */
export const LEGEND = [
  { swatch: 'pole', text: 'Kutuplar (×), zarf (kesikli) ve oturma süresi' },
  { swatch: 'zero', text: 'Sıfır (○) ve cevaptaki payı' },
  { swatch: 'curve', text: 'Basamak cevabı' },
  { swatch: 'bare', text: 'Aynı kutuplar, sıfır yok' },
  { swatch: 'final', text: 'Kararlı sistemin son değeri: 1' },
] as const;

/** Uçurumun kenarındaki dişlerin aralığı ve boyu [px]: haritalardaki yar işareti gibi aşağı yanı, sağı gösterirler. */
const TOOTH = { gap: 11, reach: 5.5 };

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[], points: readonly Pixel[]): void {
  ctx.setLineDash(dash);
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

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** Verilen dikdörtgene kırpılmış çizim */
function clipped(ctx: CanvasRenderingContext2D, [x, y, w, h]: readonly [number, number, number, number], draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  draw();
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawMap(ctx, l, s, theme);
  drawAxes(ctx, l, theme);
  if (!s.locked) drawResponse(ctx, l, s, theme);
  ctx.setLineDash([]);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = {
    muted: theme.muted,
    calm: theme.elevation,
    cliff: theme.bad,
    pole: theme.dynamic,
    zero: theme.staticColor,
    final: theme.mark,
  };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Uçurumlu harita: solda düz yeşil kara, sağda taralı kırmızı boşluk, aralarında düşey eksen */
function drawMap(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { map } = l;
  const [axis, ground] = l.origin;
  const [right, bottom] = [map.x + map.w, map.y + map.h];
  ctx.fillStyle = withAlpha(theme.elevation, 0.13);
  ctx.fillRect(map.x, map.y, axis - map.x, map.h);
  ctx.fillStyle = withAlpha(theme.bad, 0.1);
  ctx.fillRect(axis, map.y, right - axis, map.h);
  clipped(ctx, [axis, map.y, right - axis, map.h], () => {
    for (let x = axis - map.h; x < right; x += 10) line(ctx, withAlpha(theme.bad, 0.28), 1.5, [], [[x, bottom], [x + map.h, map.y]]);
  });
  const grid = withAlpha(theme.muted, 0.16);
  for (let n = Math.ceil((map.x - axis) / l.unit); mapX(l, n) < right; n++) if (n !== 0) line(ctx, grid, 1, [], [[mapX(l, n), map.y], [mapX(l, n), bottom]]);
  for (let n = Math.ceil((ground - bottom) / l.unit); mapY(l, n) > map.y; n++) if (n !== 0) line(ctx, grid, 1, [], [[map.x, mapY(l, n)], [right, mapY(l, n)]]);

  line(ctx, theme.muted, 1.5, [], [[map.x, ground], [right, ground]]);
  for (let y = map.y + 3; y + TOOTH.gap <= bottom; y += TOOTH.gap)
    shape(ctx, theme.bad, [[axis, y], [axis + TOOTH.reach, y + TOOTH.gap / 2 - 1], [axis, y + TOOTH.gap - 2]]);
  line(ctx, theme.text, 2.5, [], [[axis, map.y], [axis, bottom]]);

  const poles = polesOf(l, s);
  const [px, py] = poles[0];
  // Yatay kılavuz eksene uzaklığı, düşey olan yüksekliği gösterir.
  line(ctx, theme.dynamic, 1.5, [3, 4], [[px, py], [axis, py]]);
  line(ctx, theme.dynamic, 1.5, [3, 4], [[px, py], [px, ground]]);
  const zero = zeroPlace(l, s);
  if (zero !== null && typeof zero !== 'string') {
    disc(ctx, BACKDROP, zero, MARK + 2.5);
    ctx.setLineDash([]);
    ctx.strokeStyle = theme.staticColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(zero[0], zero[1], MARK - 0.5, 0, 2 * Math.PI);
    ctx.stroke();
  }
  const arm = MARK - 1;
  for (const [x, y] of poles)
    for (const [color, width] of [[BACKDROP, 6.5], [theme.dynamic, 3]] as const)
      for (const side of [-1, 1]) line(ctx, color, width, [], [[x - arm, y - side * arm], [x + arm, y + side * arm]]);
}

function drawAxes(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme): void {
  const { plot, map } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  // Harita ile grafiğin sınırı: telefonda yatay, geniş ekranda düşey
  if (map.w === l.width) line(ctx, theme.border, 1, [], [[0, map.h], [l.width, map.h]]);
  else line(ctx, theme.border, 1, [], [[map.w, 0], [map.w, l.height]]);
  const grid = withAlpha(theme.muted, 0.16);
  for (const value of RESPONSE_AXIS.ticks) if (value > 1 || value < 0) line(ctx, grid, 1, [], [[plot.x, responseY(l, value)], [right, responseY(l, value)]]);
  for (const time of TIME_AXIS.ticks.slice(1)) line(ctx, grid, 1, [], [[timeX(l, time), plot.y], [timeX(l, time), bottom]]);
  line(ctx, theme.muted, 1.5, [], [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  line(ctx, theme.muted, 1.5, [], [[plot.x, responseY(l, 0)], [right, responseY(l, 0)]]);
  line(ctx, theme.mark, 2, [6, 5], [[plot.x, responseY(l, 1)], [right, responseY(l, 1)]]);
}

function drawResponse(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const curve = curveOf(l, s);
  const flag = settlingX(l, s);
  if (flag !== null) {
    const top = responseY(l, 1);
    line(ctx, theme.dynamic, 2, [], [[flag, plot.y + plot.h], [flag, top]]);
    shape(ctx, theme.dynamic, [[flag, top + 5], [flag + 9, top + 10], [flag, top + 15]]);
  }
  clipped(ctx, [plot.x, plot.y, plot.w, plot.h], () => {
    if (s.inverse !== 0) {
      const bare = bareCurveOf(l, s);
      shape(ctx, withAlpha(theme.staticColor, 0.3), [...curve, ...[...bare].reverse()]);
      line(ctx, withAlpha(theme.text, 0.5), 2, [], bare);
    }
    for (const side of [1, -1] as const) line(ctx, theme.dynamic, 1.5, [5, 4], envelopeOf(l, s, side));
    line(ctx, theme.text, 3, [], curve);
  });
  const dip = dipOf(l, s);
  if (!dip) return;
  disc(ctx, BACKDROP, dip, 5);
  disc(ctx, theme.staticColor, dip, 3.5);
}
