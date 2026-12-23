import { CLOSED_BAND, RELEASE_ANGLE } from '@/lib/physics/doorcloser';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { WALL, WINDOW, angleY, closedWedge, onDoor, sideOf, timeX, type Layout, type Moment, type Pixel, type Scene, type Side } from './geometry';
import { placeLabels, type Label, type LabelTexts, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Mavi kapının açıldığı yan, pembe öbür
 * yan, yeşil kapanmış sayılan ±5°; yelpaze ile eğri aynı renkleri taşır. Beyaz kanat o andaki yerdir. Kesikli eğri
 * aynı kapının kritik sönümlü hâlidir. Kilitliyken yalnızca 90°'deki kanat, duvar ve boş eksenler çizilir.
 */
export interface SceneFrame {
  scene: Scene;
  moment: Moment;
  texts: LabelTexts | null;
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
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

/** Duvar, menteşe ve pervaz, kapanmış bölge ve kanadın ucunun yolu */
function drawDoorway(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const { hinge, jamb, wallEnd, radius } = l;
  shape(ctx, withAlpha(t.elevation, 0.3), closedWedge(l));
  line(ctx, withAlpha(t.muted, 0.3), 1, Array.from({ length: 61 }, (_, i) => onDoor(l, RELEASE_ANGLE * (1 - i / 30), radius)), [2, 4]);
  line(ctx, t.elevation, 1.5, [[hinge.x, hinge.y], [jamb, hinge.y]], [5, 4]);
  for (const [from, to] of [[0, hinge.x - 4], [jamb, wallEnd]] as const) {
    ctx.fillStyle = withAlpha(t.muted, 0.35);
    ctx.fillRect(from, hinge.y - WALL / 2, to - from, WALL);
    // Duvarın çerçeveye bakan ucu
    const face = from === 0 ? to : from;
    line(ctx, t.muted, 2.5, [[face, hinge.y - WALL / 2 - 2], [face, hinge.y + WALL / 2 + 2]]);
  }
}

function drawAxes(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const { x, w, zero, half } = l.plot;
  const right = x + w;
  ctx.fillStyle = withAlpha(t.elevation, 0.3);
  ctx.fillRect(x, angleY(l, CLOSED_BAND), w, angleY(l, -CLOSED_BAND) - angleY(l, CLOSED_BAND));
  const faint = withAlpha(t.muted, 0.2);
  for (const y of [zero - half, zero + half]) line(ctx, faint, 1, [[x, y], [right, y]]);
  for (let s = 2; s <= WINDOW; s += 2) line(ctx, faint, 1, [[timeX(l, s), zero - half], [timeX(l, s), zero + half]]);
  line(ctx, t.muted, 1.5, [[x, zero - half], [x, zero + half]]);
  line(ctx, t.elevation, 1.5, [[x, zero], [right, zero]], [5, 4]);
}

function drawMotion(ctx: CanvasRenderingContext2D, l: Layout, { scene, moment }: SceneFrame, t: Theme): void {
  const color: Record<Side, string> = { open: t.staticColor, other: t.mark };
  const { plot, hinge } = l;
  const floor = plot.zero + plot.half;

  // Yelpaze: tam saniyelerin çizgisi kalın, aradakiler ince
  for (const { t: at, angle } of scene.traces) line(ctx, color[sideOf(angle)], Number.isInteger(at) ? 2.25 : 1.25, [[hinge.x, hinge.y], onDoor(l, angle)]);

  if (scene.reference) {
    const pale = withAlpha(t.text, 0.55);
    line(ctx, pale, 1.75, scene.reference.points, [3, 4]);
    const x = timeX(l, scene.reference.closing);
    if (scene.reference.closing <= WINDOW) line(ctx, pale, 1.25, [[x, angleY(l, CLOSED_BAND)], [x, floor]], [3, 4]);
  }
  if (scene.closing <= WINDOW) {
    const x = timeX(l, scene.closing);
    line(ctx, t.elevation, 2, [[x, angleY(l, CLOSED_BAND) - 3], [x, floor]]);
  }
  for (const { side, points } of scene.curve) line(ctx, color[side], 2.5, points);
  for (const { t: at, angle } of scene.traces) disc(ctx, color[sideOf(angle)], [timeX(l, at), angleY(l, angle)], Number.isInteger(at) ? 3.25 : 2.25);

  // O an: grafikteki beyaz nokta ile beyaz kanat aynı açıklıktadır.
  const now: Pixel = [timeX(l, moment.t), angleY(l, moment.angle)];
  line(ctx, withAlpha(t.text, 0.35), 1, [[now[0], plot.zero - plot.half], [now[0], floor]]);
  disc(ctx, BACKDROP, now, 6.5);
  disc(ctx, t.text, now, 4.5);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): Label[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawAxes(ctx, l, t);
  drawDoorway(ctx, l, t);
  if (frame.texts) drawMotion(ctx, l, frame, t);
  // Kanat
  const hinge: Pixel = [l.hinge.x, l.hinge.y];
  const tip = onDoor(l, frame.moment.angle);
  line(ctx, BACKDROP, 9, [hinge, tip]);
  line(ctx, t.text, 6, [hinge, tip]);
  disc(ctx, t.muted, hinge, 6);
  disc(ctx, BACKDROP, hinge, 2.5);
  ctx.setLineDash([]);

  const labels = placeLabels(l, frame.scene, frame.texts, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: t.text, muted: t.muted, open: t.staticColor, other: t.mark, closed: t.elevation };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
  return labels;
}
