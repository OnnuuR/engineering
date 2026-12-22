import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { axisLine, circleGeometry, elementArrows, onElement, square, type Arrow, type Layout, type Point } from './geometry';
import { TICKS, placeLabels, type LabelState, type Placed, type Tone } from './labels';

export { computeLayout, type Layout } from './geometry';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'normal', text: 'Normal gerilme: ok boyu gerilmeyle orantılı' },
  { swatch: 'shear', text: 'Kayma gerilmesi: yüz boyunca' },
  { swatch: 'angle', text: 'Dönüş: elemanda θ, dairede 2θ; boş halka θ = 0' },
] as const;

export type SceneState = LabelState;

function line(ctx: CanvasRenderingContext2D, [x0, y0]: Point, [x1, y1]: Point): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, r: number, hollow = false): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (hollow) ctx.stroke();
  else ctx.fill();
}

/** Ok: gövde ve dolu uç; kısa okta uç küçülür. */
function arrow(ctx: CanvasRenderingContext2D, a: Arrow): void {
  const length = Math.hypot(a.x1 - a.x0, a.y1 - a.y0);
  if (length < 0.5) return;
  const ux = (a.x1 - a.x0) / length;
  const uy = (a.y1 - a.y0) / length;
  const h = Math.min(8, length * 0.6);
  line(ctx, [a.x0, a.y0], [a.x1 - ux * h * 0.8, a.y1 - uy * h * 0.8]);
  polygon(ctx, [
    [a.x1, a.y1],
    [a.x1 - ux * h - uy * h * 0.55, a.y1 - uy * h + ux * h * 0.55],
    [a.x1 - ux * h + uy * h * 0.55, a.y1 - uy * h - ux * h * 0.55],
  ]);
  ctx.fill();
}

/** Saat yönünün tersine açı yayı; `from` tuval açısıdır (saat yönünde artı). */
function turnArc(ctx: CanvasRenderingContext2D, [x, y]: Point, r: number, from: number, degrees: number): void {
  if (degrees <= 0 || r < 3) return;
  ctx.beginPath();
  ctx.arc(x, y, r, from, from - (Math.min(degrees, 359.9) * Math.PI) / 180, true);
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  const theta = s.locked ? 0 : s.angle;

  drawElement(ctx, l, s, theta, theme);
  drawCircle(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, angle: theme.mark, normal: theme.staticColor, shear: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `400 ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawElement(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theta: number, theme: Theme): void {
  // Döndürülmemiş eleman ve x ekseni: dönüşün başlangıcı
  if (theta > 0) {
    ctx.save();
    ctx.strokeStyle = withAlpha(theme.muted, 0.55);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    polygon(ctx, square(l, 0));
    ctx.stroke();
    ctx.restore();
  }
  polygon(ctx, square(l, theta));
  ctx.fillStyle = withAlpha(theme.staticPale, 0.14);
  ctx.fill();
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 2;
  ctx.stroke();

  if (!s.locked) {
    ctx.strokeStyle = withAlpha(theme.muted, 0.6);
    ctx.lineWidth = 1;
    line(ctx, ...axisLine(l, theta));
    // θ yayı: x ekseninden x′ eksenine, elemanın içinde
    ctx.strokeStyle = theme.mark;
    line(ctx, [l.ex, l.ey], onElement(l, 0, 17, 0));
    ctx.lineWidth = 2;
    turnArc(ctx, [l.ex, l.ey], 13 * l.k, 0, theta);
  }

  ctx.lineWidth = 2.5;
  for (const a of elementArrows(l, s, theta)) {
    const color = a.kind === 'normal' ? theme.staticColor : theme.dynamic;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    arrow(ctx, a);
  }
}

function drawCircle(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  // Ölçek çizgileri ve iki eksen
  const foot = l.bottom - 19;
  const head = l.top + (l.compact ? 24 : 28);
  ctx.lineWidth = 1;
  for (const tick of TICKS) {
    ctx.strokeStyle = tick === 0 ? withAlpha(theme.muted, 0.8) : withAlpha(theme.border, 0.7);
    line(ctx, [l.ox + tick * l.s, head], [l.ox + tick * l.s, foot]);
  }
  ctx.strokeStyle = withAlpha(theme.muted, 0.8);
  line(ctx, [l.left + 6, l.oy], [l.right - 6, l.oy]);
  if (s.locked) return;

  const g = circleGeometry(l, s, s.angle);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 2;
  if (g.r >= 0.5) {
    ctx.beginPath();
    ctx.arc(g.center[0], g.center[1], g.r, 0, Math.PI * 2);
    ctx.stroke();
    // Çap: x′ ve y′ yüzleri dairenin karşılıklı iki ucu
    ctx.strokeStyle = withAlpha(theme.text, 0.6);
    ctx.lineWidth = 1.5;
    line(ctx, g.x, g.y);
    // Noktanın iki bileşeni: eksen boyunca normal, eksene dik kayma
    ctx.lineWidth = 3;
    ctx.strokeStyle = theme.staticColor;
    line(ctx, [l.ox, l.oy], [g.x[0], l.oy]);
    ctx.strokeStyle = theme.dynamic;
    line(ctx, [g.x[0], l.oy], g.x);
    // 2θ yayı: θ = 0 noktasından x′ noktasına
    ctx.strokeStyle = theme.mark;
    ctx.lineWidth = 1;
    if (s.angle > 0) line(ctx, g.center, g.ref);
    ctx.lineWidth = 2;
    turnArc(ctx, g.center, Math.min(24, g.r * 0.5), g.refAngle, 2 * s.angle);
    dot(ctx, g.ref, 5, true);
    ctx.fillStyle = theme.muted;
    dot(ctx, g.center, 3);
  }
  ctx.fillStyle = theme.text;
  dot(ctx, g.y, 4);
  ctx.fillStyle = theme.mark;
  dot(ctx, g.x, 6);
}
