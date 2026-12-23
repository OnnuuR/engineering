import { lineOfAction, pointOnLine, type GearPair, type Point } from '@/lib/physics/involute';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { closeProject, pitchPoint, wholeProject, type Layout, type Moment, type Project, type Rect } from './geometry';
import type { Label } from './labels';

/**
 * Dişli çiftinin çizimi. Mavi küçük, yeşil büyük dişli; pembe kavrama hattı (ip), kalın parçası dişlerin değdiği
 * yoldur. Beyaz noktalar değen yerler, turuncu oklar dişin itiş yönüdür (boyu kuvvet değildir). Kilitliyken hat,
 * nokta, ok ve açı yoktur.
 */
export const LEGEND = {
  teeth: [
    { swatch: 'line', text: 'Kavrama hattı; kalın parçası değme yolu' },
    { swatch: 'touch', text: 'Dişlerin değdiği nokta' },
    { swatch: 'push', text: 'Dişin itiş yönü (boyu kuvvet değildir)' },
    { swatch: 'base', text: 'Temel daireler (kesikli)' },
  ],
  rope: [
    { swatch: 'line', text: 'Gergin ip: kavrama hattı' },
    { swatch: 'touch', text: 'Düğüm; aralıkları temel hatve' },
    { swatch: 'first', text: 'Düğümün küçük dişlide çizdiği evolvent' },
    { swatch: 'second', text: 'Düğümün büyük dişlide çizdiği evolvent' },
  ],
} as const;

export interface SceneFrame {
  labels: readonly Label[];
  pair: GearPair;
  view: keyof typeof LEGEND;
  moment: Moment;
  locked: boolean;
}

const colorOf = (tone: Label['tone'], t: Theme): string =>
  ({ first: t.staticColor, second: t.elevation, line: t.mark, text: t.text, muted: t.muted })[tone];

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[], project: Project, close = false): void {
  ctx.beginPath();
  points.forEach((point, i) => {
    const [x, y] = project(point);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  if (close) ctx.closePath();
}

const arcOf = (center: number, radius: number, from = 0, span = 2 * Math.PI): Point[] =>
  Array.from({ length: 121 }, (_, i) => {
    const a = from + (span * i) / 120;
    return [center + radius * Math.cos(a), radius * Math.sin(a)];
  });

/** İpin temel dairelere sarılı kısımları: teğet noktasından geriye */
const WOUND = (4 * Math.PI) / 3;

function dot(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, t: Theme): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = t.text;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = BACKDROP;
  ctx.stroke();
}

/** Hattın üstünde, değme noktasından ileri doğru */
function arrow(ctx: CanvasRenderingContext2D, [x, y]: Point, [dx, dy]: Point, length: number, t: Theme): void {
  const tip: Point = [x + dx * length, y + dy * length];
  const neck: Point = [tip[0] - dx * 9, tip[1] - dy * 9];
  ctx.strokeStyle = t.dynamic;
  ctx.fillStyle = t.dynamic;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(neck[0], neck[1]);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(neck[0] - dy * 6, neck[1] + dx * 6);
  ctx.lineTo(neck[0] + dy * 6, neck[1] - dx * 6);
  ctx.closePath();
  ctx.fill();
}

function drawPair(ctx: CanvasRenderingContext2D, frame: SceneFrame, project: Project, near: boolean, t: Theme): void {
  const { pair, view, moment, locked } = frame;
  const colors = [t.staticColor, t.elevation] as const;
  const centers = [0, pair.center] as const;
  pair.gears.forEach((gear, k) => {
    const color = colors[k]!;
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    if (view === 'teeth') {
      polyline(ctx, moment.outlines[k]!, project, true);
      ctx.fillStyle = withAlpha(color, 0.2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = near ? 2 : 1;
      ctx.stroke();
      ctx.setLineDash([4, 4]);
    }
    polyline(ctx, arcOf(centers[k]!, gear.base), project, true);
    if (view === 'rope') {
      ctx.fillStyle = withAlpha(color, 0.2);
      ctx.fill();
    }
    ctx.strokeStyle = view === 'rope' ? color : t.text;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    if (!near) {
      const [x, y] = project([centers[k]!, 0]);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
  });
  if (locked) return;

  if (view === 'rope') {
    ctx.lineWidth = near ? 3 : 1.5;
    for (const { curves } of moment.knots) {
      curves.forEach((points, k) => {
        polyline(ctx, points, project);
        ctx.strokeStyle = colors[k]!;
        ctx.stroke();
      });
    }
  }
  const { dir } = lineOfAction(pair);
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = near ? 2 : 2.5;
  if (view === 'rope') {
    pair.gears.forEach((gear, k) => {
      polyline(ctx, arcOf(centers[k]!, gear.base, -pair.angle + k * Math.PI, -WOUND), project);
      ctx.stroke();
    });
  }
  polyline(ctx, [pointOnLine(pair, 0), pointOnLine(pair, pair.tangentLength)], project);
  ctx.stroke();
  if (view === 'teeth') {
    if (near) {
      ctx.lineWidth = 5;
      polyline(ctx, [pointOnLine(pair, pair.start), pointOnLine(pair, pair.end)], project);
      ctx.stroke();
      for (const contact of moment.contacts) arrow(ctx, project(contact), dir, 34, t);
    }
    for (const contact of moment.contacts) dot(ctx, project(contact), near ? 6 : 3, t);
  } else {
    for (const { at } of moment.knots) dot(ctx, project(at), near ? 6 : 3, t);
  }
}

/** Kavrama açısı: eksenler doğrusuna dik yönden kavrama hattına, yuvarlanma noktasında */
function drawAngle(ctx: CanvasRenderingContext2D, frame: SceneFrame, project: Project, rect: Rect, t: Theme): void {
  const [x, y] = project(pitchPoint(frame.pair));
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(x, rect.y);
  ctx.lineTo(x, rect.y + rect.h);
  ctx.stroke();
  ctx.setLineDash([]);
  const radius = rect.h * 0.4;
  const arc = Array.from({ length: 13 }, (_, i): Point => {
    const a = (frame.pair.angle * i) / 12;
    return [x - radius * Math.sin(a), y - radius * Math.cos(a)];
  });
  polyline(ctx, arc, (point) => point);
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

function clipped(ctx: CanvasRenderingContext2D, rect: Rect, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  draw();
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  const whole = wholeProject(l, frame.pair);
  const close = closeProject(l, frame.pair);
  clipped(ctx, l.whole, () => drawPair(ctx, frame, whole, false, t));
  clipped(ctx, l.close, () => {
    drawPair(ctx, frame, close, true, t);
    if (!frame.locked) drawAngle(ctx, frame, close, l.close, t);
  });
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(l.close.x, l.close.y, l.close.w, l.close.h);
  // Yakın pencerenin bütündeki yeri
  const [cx, cy] = whole([frame.pair.gears[0].pitch, 0]);
  const k = l.wholeScale / l.closeScale;
  ctx.strokeRect(cx - (l.close.w * k) / 2, cy - (l.close.h * k) / 2, l.close.w * k, l.close.h * k);
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
