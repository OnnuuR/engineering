import { TARGET_TEMP } from '@/lib/physics/pid';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { PART_AXIS, TEMP_AXIS, partY, tempY, timeX, type Curves, type Layout, type Moment, type Rect } from './geometry';
import type { Label } from './labels';

/**
 * PID sahnesinin çizimi. P mavi ve düz, I turuncu ve uzun kesikli, D yeşil ve kısa kesiklidir; hedef ve hata
 * pembedir. Eksenin dışına çıkan eğri grafiğin kenarında kırpılır, çubuğun ucu kesik çizilir. Kilitliyken eğri,
 * çubuk, hata çizgisi ve termometrenin dolgusu yoktur.
 */
export const LEGEND = [
  { swatch: 'temp', text: 'Ölçülen sıcaklık' },
  { swatch: 'target', text: 'Hedef (kesikli) ve hata: çizgi ile hedefin arası' },
  { swatch: 'p', text: 'P: şimdiki hata' },
  { swatch: 'i', text: 'I: birikmiş hata' },
  { swatch: 'd', text: 'D: hatanın gidişi' },
] as const;

export interface SceneFrame {
  labels: readonly Label[];
  /** `null`: kapı kilitli */
  live: { curves: Curves; moment: Moment } | null;
}

const colorOf = (tone: Label['tone'], t: Theme): string =>
  ({ p: t.staticColor, i: t.dynamic, d: t.elevation, target: t.mark, text: t.text, muted: t.muted })[tone];

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function polyline(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

const clamp = (value: number, { min, max }: { min: number; max: number }): number => Math.min(max, Math.max(min, value));

function drawAxes(ctx: CanvasRenderingContext2D, rect: Rect, base: number, levels: readonly number[], t: Theme): void {
  ctx.lineWidth = 1;
  ctx.strokeStyle = withAlpha(t.muted, 0.25);
  for (const y of levels) line(ctx, rect.x, y, rect.x + rect.w, y);
  ctx.strokeStyle = t.muted;
  line(ctx, rect.x, rect.y, rect.x, rect.y + rect.h);
  line(ctx, rect.x, base, rect.x + rect.w, base);
}

/** Yalnızca grafiğin içinde çizer. */
function clipped(ctx: CanvasRenderingContext2D, rect: Rect, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  draw();
  ctx.restore();
}

function drawOven(ctx: CanvasRenderingContext2D, l: Layout, moment: Moment | null, t: Theme): void {
  const { oven, tube, heater } = l;
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  ctx.fillStyle = withAlpha(t.muted, 0.08);
  ctx.fillRect(oven.x, oven.y, oven.w, oven.h);
  ctx.strokeRect(oven.x, oven.y, oven.w, oven.h);

  // Isıtıcı: teli kontrol sinyaliyle kızarır.
  const u = moment ? clamp((moment.p + moment.i + moment.d) / 200, { min: 0, max: 1 }) : 0;
  const top = oven.y + oven.h * 0.2;
  const zig = (oven.h * 0.6) / 10;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  const coil = Array.from({ length: 11 }, (_, i) => [heater + (i % 2 ? 6 : -6), top + i * zig] as const);
  ctx.strokeStyle = withAlpha(t.muted, 0.6);
  polyline(ctx, coil);
  if (u > 0) {
    ctx.strokeStyle = withAlpha(t.bad, u);
    polyline(ctx, coil);
  }

  // Termometre: grafiğin düşey ölçeğinde
  const bottom = tempY(l, TEMP_AXIS.min) - 3;
  const ceiling = tempY(l, TEMP_AXIS.max) + 8;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(tube - 6, ceiling, 12, bottom - ceiling);
  if (moment) {
    const level = Math.max(ceiling, Math.min(bottom, tempY(l, moment.temp)));
    ctx.fillStyle = t.text;
    ctx.fillRect(tube - 4, level, 8, bottom - level);
  }
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tube - 6, ceiling, 12, bottom - ceiling);
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 2;
  line(ctx, tube - 11, tempY(l, TARGET_TEMP), tube + 11, tempY(l, TARGET_TEMP));
}

function drawBars(ctx: CanvasRenderingContext2D, l: Layout, moment: Moment | null, t: Theme): void {
  const zero = partY(l, 0);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  line(ctx, l.oven.x, zero, l.oven.x + l.oven.w, zero);
  if (!moment) return;
  for (const [k, value, color] of [[0, moment.p, t.staticColor], [1, moment.i, t.dynamic], [2, moment.d, t.elevation]] as const) {
    const x = l.bars[k];
    const end = partY(l, clamp(value, PART_AXIS));
    ctx.fillStyle = color;
    ctx.fillRect(x - l.barHalf, Math.min(zero, end), 2 * l.barHalf, Math.abs(end - zero));
    if (value > PART_AXIS.max || value < PART_AXIS.min) {
      // Çubuk eksene sığmıyor: ucuna yakın eğik kesik
      const cut = end + (value > 0 ? 10 : -10);
      ctx.strokeStyle = BACKDROP;
      ctx.lineWidth = 3;
      line(ctx, x - l.barHalf - 1, cut + 3, x + l.barHalf + 1, cut - 3);
    }
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  const { live } = frame;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  drawAxes(ctx, l.temp, tempY(l, TEMP_AXIS.min), [tempY(l, TEMP_AXIS.max)], t);
  drawAxes(ctx, l.parts, partY(l, 0), [PART_AXIS.max, 200, PART_AXIS.min].map((value) => partY(l, value)), t);
  drawOven(ctx, l, live?.moment ?? null, t);
  drawBars(ctx, l, live?.moment ?? null, t);
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.mark;
  line(ctx, l.temp.x, tempY(l, TARGET_TEMP), l.temp.x + l.temp.w, tempY(l, TARGET_TEMP));
  ctx.restore();
  if (live) {
    const { curves, moment } = live;
    ctx.lineJoin = 'round';
    clipped(ctx, l.parts, () => {
      ctx.lineWidth = 2.5;
      for (const [points, color, dash] of [[curves.p, t.staticColor, []], [curves.i, t.dynamic, [12, 4]], [curves.d, t.elevation, [4, 4]]] as const) {
        ctx.setLineDash([...dash]);
        ctx.strokeStyle = color;
        polyline(ctx, points);
      }
    });
    clipped(ctx, l.temp, () => {
      ctx.lineWidth = 3;
      ctx.strokeStyle = t.text;
      polyline(ctx, curves.temp);
    });
    // Oynatma çizgisi iki grafiği birden keser; hata, eğri ile hedefin arasıdır.
    const x = timeX(l.temp, moment.time);
    ctx.strokeStyle = withAlpha(t.text, 0.5);
    ctx.lineWidth = 1;
    line(ctx, x, l.temp.y, x, l.temp.y + l.temp.h);
    line(ctx, x, l.parts.y, x, l.parts.y + l.parts.h);
    const y = tempY(l, clamp(moment.temp, TEMP_AXIS));
    ctx.strokeStyle = t.mark;
    ctx.lineWidth = 4;
    if (Math.abs(moment.error) > 0.5) line(ctx, x, y, x, tempY(l, TARGET_TEMP));
    // Kırpılan eğrinin noktası yoktur.
    if (moment.temp >= TEMP_AXIS.min && moment.temp <= TEMP_AXIS.max) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 2 * Math.PI);
      ctx.fillStyle = t.text;
      ctx.fill();
    }
  }
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
