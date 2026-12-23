import { sampleHour } from '@/lib/physics/toollife';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { MINUTE_TICKS, PARTS_AXIS, minuteX, partsCurve, partsY, speedX, stackSquares, wearFreeLine, type Layout, type Pixel } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'cut', text: 'Uç kesiyor; dolan üçgen uçtaki aşınmadır, sınıra varınca uç değişir' },
  { swatch: 'change', text: 'Uç değişiyor' },
  { swatch: 'now', text: 'Çıkan parça: her kare bir parça, nokta aynı sayı' },
  { swatch: 'curve', text: 'Eğri: bu uç değiştirme süresinde her hızın verdiği parça' },
  { swatch: 'best', text: 'Bayrak: en çok parçayı veren hız' },
  { swatch: 'free', text: 'Kesik çizgi: uç hiç aşınmasaydı' },
] as const;

/** Bayrak direğinin boyu [px]: eğride ve adının yanındaki küçük işarette */
const POLE = 20;
const ICON = 12;

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}

function area(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, r: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Bayrak: direğin dibi `[x, y]`, flama tepede sağa bakar. */
function flag(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, pole: number): void {
  line(ctx, color, 1.5, [[x, y], [x, y - pole]]);
  area(ctx, color, [[x, y - pole], [x + pole * 0.55, y - pole * 0.75], [x, y - pole * 0.5]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawHour(ctx, l, s, theme);
  if (!s.locked) drawParts(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { cut: theme.elevation, change: theme.bad, now: theme.dynamic, best: theme.mark, muted: theme.muted, ink: BACKDROP };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Renkli çubuğun içindeki koyu yazının halesi olmaz: hale de koyudur.
    if (label.tone === 'ink') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
    if (label.id === 'best') flag(ctx, theme.mark, [label.box.left - ICON, label.y + ICON / 2], ICON);
  }
  return labels;
}

/** Saatin akışı (her kesme bölümünde aşınma üçgeni) ve altında aynı dakikaların toplamı */
function drawHour(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { strip, total } = l;
  const bottom = strip.y + strip.h;
  const bar = (color: string, from: number, to: number, y: number, h: number): void => {
    ctx.fillStyle = color;
    ctx.fillRect(minuteX(l, from), y, minuteX(l, to) - minuteX(l, from), h);
  };
  for (const { kind, from, to, worn } of sampleHour(s.life, s.change)) {
    bar(kind === 'cut' ? withAlpha(theme.elevation, 0.4) : theme.bad, from, to, strip.y, strip.h);
    if (kind === 'cut') area(ctx, theme.elevation, [[minuteX(l, from), bottom], [minuteX(l, to), bottom - strip.h * worn], [minuteX(l, to), bottom]]);
  }
  bar(theme.elevation, 0, s.cut, total.y, total.h);
  bar(theme.bad, s.cut, 60, total.y, total.h);
  const foot = total.y + total.h;
  for (const t of MINUTE_TICKS) line(ctx, theme.muted, 1, [[minuteX(l, t), foot], [minuteX(l, t), foot + 4]]);
}

/** Parça yığını ve hız-parça eğrisi */
function drawParts(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot, stack } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  for (const t of PARTS_AXIS.ticks) if (t > 0) line(ctx, withAlpha(theme.muted, 0.2), 1, [[stack.x, partsY(l, t)], [right, partsY(l, t)]]);
  line(ctx, theme.muted, 1.5, [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  ctx.fillStyle = theme.dynamic;
  for (const { x, y, w, h } of stackSquares(l, s.parts)) ctx.fillRect(x, y, w, h);

  line(ctx, withAlpha(theme.muted, 0.85), 1.5, wearFreeLine(l), [5, 5]);
  const now: Pixel = [speedX(l, s.speed), partsY(l, s.parts)];
  line(ctx, withAlpha(theme.dynamic, 0.6), 1, [[plot.x, now[1]], now, [now[0], bottom]], [3, 3]);
  line(ctx, theme.text, 2.5, partsCurve(l, s.change));
  flag(ctx, theme.mark, [speedX(l, s.best.speed), partsY(l, s.best.parts)], POLE);
  dot(ctx, BACKDROP, now, 8);
  dot(ctx, theme.dynamic, now, 6);
}
