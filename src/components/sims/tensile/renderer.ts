import { BACKDROP, FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import type { View } from '@/lib/sim/tensile.sim';
import { BREAK_GAP, GRIP, TICK_ROW, X_AXIS, Y_AXIS, curveBetween, place, profile, strainX, stressY, type Layout, type Pixel } from './geometry';
import { BAND, DOT, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND: Readonly<Record<View, ReadonlyArray<{ swatch: string; text: string }>>> = {
  near: [
    { swatch: 'curve', text: 'Çekerken izlenen eğri' },
    { swatch: 'elastic', text: 'Elastik yol ve çubuğun elastik payı' },
    { swatch: 'permanent', text: 'Kalıcı uzama' },
    { swatch: 'point', text: 'Çubuğun durumu; altındaki ip çubuğun ucuna iner' },
  ],
  whole: [
    { swatch: 'curve', text: 'Çekerken izlenen eğri; çarpı, koptuğu yer' },
    { swatch: 'elastic', text: 'Elastik yol' },
    { swatch: 'permanent', text: 'Kalıcı uzama' },
    { swatch: 'point', text: 'Çubuğun durumu' },
    { swatch: 'outline', text: 'Çubuğun ilk biçimi' },
  ],
};

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: readonly Pixel[]): void {
  if (points.length < 2) return;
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

const metal = (theme: Theme): string => mix(parseHex(theme.muted), parseHex(BACKDROP), 0.4);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawPlot(ctx, l, s, theme);
  if (l.view === 'near') drawEnd(ctx, l, s, theme);
  else drawSpecimen(ctx, l, s, theme);
  drawPoint(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = {
    text: theme.text, muted: theme.muted, point: theme.dynamic, elastic: theme.staticColor, permanent: theme.mark, renewed: theme.elevation,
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

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const end = X_AXIS[l.view].max;
  for (const t of X_AXIS[l.view].ticks) line(ctx, withAlpha(theme.muted, 0.18), 1, [strainX(l, t), plot.y], [strainX(l, t), plot.bottom + 4]);
  for (const t of Y_AXIS.ticks) line(ctx, withAlpha(theme.muted, 0.18), 1, [plot.x, stressY(l, t)], [plot.x + plot.w, stressY(l, t)]);
  line(ctx, theme.muted, 1.5, [plot.x, plot.y], [plot.x, plot.bottom], [plot.x + plot.w, plot.bottom]);

  // İlk rampa ile iniş yolu aynı renkte, aynı kalınlıkta iki şerittir; ikisi de E eğimlidir.
  const strip = l.view === 'near' ? 11 : 6;
  const corner: Pixel = [100 * s.curve.yield.strain, s.curve.yield.stress];
  const at = (strain: number, stress: number): Pixel => place(l, [strain, stress]);
  line(ctx, withAlpha(theme.staticColor, 0.3), strip, at(0, 0), at(...corner));
  if (s.released) {
    line(ctx, withAlpha(theme.staticColor, 0.3), strip, at(s.permanent, 0), at(...s.top));
    ctx.fillStyle = theme.mark;
    ctx.fillRect(plot.x, plot.bottom - BAND, strainX(l, s.permanent) - plot.x, BAND);
  }

  // Gidilmemiş bölüm yalnızca kapı açılınca, soluk çizilir.
  if (s.texts) {
    ctx.setLineDash([4, 4]);
    line(ctx, withAlpha(theme.muted, 0.75), 1.5, ...curveBetween(s.curve, s.top[0], end).map((state) => place(l, state)));
    ctx.setLineDash([]);
  }
  line(ctx, theme.text, 2.5, ...curveBetween(s.curve, 0, s.top[0]).map((state) => place(l, state)));
  if (s.released && s.now) {
    ctx.setLineDash([3, 3]);
    line(ctx, theme.staticColor, 1.5, at(...s.now), at(s.permanent, 0));
    ctx.setLineDash([]);
    line(ctx, theme.staticColor, 3, at(...s.top), at(...s.now));
  }
  if (l.view === 'whole' && s.texts) {
    const [x, y] = at(100 * s.curve.fracture.strain, s.curve.fracture.stress);
    for (const way of [-1, 1]) line(ctx, s.now ? theme.muted : theme.bad, s.now ? 2 : 3, [x - 5, y - 5 * way], [x + 5, y + 5 * way]);
  }
}

/** Akma yakını: çubuğun yalnızca sağ ucu, eksenle aynı ölçekte. */
function drawEnd(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  if (!s.now) return;
  const { top, bottom } = l.bar;
  const [start, left, tip] = [l.plot.x, strainX(l, s.permanent), strainX(l, s.now[0])];
  const fill = (color: string, from: number, to: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(from, top, to - from, bottom - top);
  };
  fill(metal(theme), 0, s.texts ? start : tip);
  if (s.texts) {
    fill(theme.mark, start, left);
    fill(theme.staticColor, left, tip);
  }
  line(ctx, theme.text, 2.5, [tip, top - 2], [tip, bottom + 2]);
  // İlk boy: çubuğun yüksüz, hiç çekilmemiş hâlinde ucunun durduğu yer.
  ctx.setLineDash([3, 3]);
  line(ctx, theme.text, 1.5, [start, l.plot.bottom + 4], [start, bottom + 4]);
  ctx.setLineDash([]);
}

/** Bütün eğri: çubuğun tamamı, uzaması ve incelmesi gerçek oranda. */
function drawSpecimen(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { top, bottom } = l.bar;
  const { x, length } = l.gauge;
  const mid = (top + bottom) / 2;
  const edge = profile(l, s.shape);
  const long = edge.at(-1)![0];
  const half = Math.floor(edge.length / 2);
  const outline = (points: readonly Pixel[], shift: number): Pixel[] => [
    ...points.map(([at, r]): Pixel => [x + shift + at, mid - r]),
    ...points.map(([at, r]): Pixel => [x + shift + at, mid + r]).reverse(),
  ];
  // Kopan çubuk: iki parça, aralarında boşluk; boyun ikisinin de ucundadır.
  const parts: Array<[Pixel[], number]> = s.now ? [[edge, 0]] : [[edge.slice(0, half + 1), 0], [edge.slice(half), BREAK_GAP]];
  for (const [points, shift] of parts) shape(ctx, metal(theme), outline(points, shift));
  const right = x + long + (s.now ? 0 : BREAK_GAP);
  ctx.fillStyle = mix(parseHex(theme.muted), parseHex(BACKDROP), 0.65);
  ctx.fillRect(x - GRIP, top - 2, GRIP, bottom - top + 4);
  ctx.fillRect(right, top - 2, GRIP, bottom - top + 4);
  if (s.necked) {
    // Boyun ve en ince kesit: alttaki gerçek gerilme burada okunur.
    shape(ctx, withAlpha(theme.dynamic, 0.35), outline(edge.slice(1, -1), 0));
    const [at, r] = edge[half]!;
    line(ctx, theme.dynamic, 2.5, [x + at, mid - r], [x + at, mid + r]);
  }
  ctx.setLineDash([3, 3]);
  line(ctx, theme.text, 1, [x, top], [x + length, top], [x + length, bottom], [x, bottom]);
  ctx.setLineDash([]);
}

function drawPoint(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  if (!s.now) return;
  const [x, y] = place(l, s.now);
  // İp: noktadan eksene, akma yakınında oradan çubuğun ucuna. Eksenin bir sayısına denk gelirse onun hizasında kesilir.
  ctx.setLineDash([2, 3]);
  line(ctx, theme.dynamic, 1.5, [x, y], [x, l.plot.bottom]);
  if (l.view === 'near') {
    const hidden = X_AXIS.near.ticks.some((t) => Math.abs(strainX(l, t) - x) < 14);
    line(ctx, theme.dynamic, 1.5, [x, l.plot.bottom + (hidden ? TICK_ROW - 4 : 0)], [x, l.bar.top]);
  }
  ctx.setLineDash([]);
  if (s.released) {
    const [ringX, ringY] = place(l, s.top);
    ctx.beginPath();
    ctx.arc(ringX, ringY, DOT, 0, Math.PI * 2);
    ctx.strokeStyle = theme.elevation;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, DOT, 0, Math.PI * 2);
  ctx.fillStyle = theme.dynamic;
  ctx.fill();
}
