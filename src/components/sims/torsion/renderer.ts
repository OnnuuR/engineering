import type { Shaft } from '@/lib/physics/torsion';
import { BACKDROP, FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { barsOf, endMark, paintLine, RINGS, RING_SHARES, shearArrows, shearProfile, torqueArc, type Layout, type Point } from './geometry';
import type { Label } from './labels';

/**
 * Burulan milin çizimi. Mavi: halkanın dolu milde taşıdığı tork payı; turuncu: kayma gerilmesi; pembe: boya çizgisi
 * ve dönme; gri: kütle; beyaz: tork. Kilitliyken kesit tek renktir; oklar, delik, göbek ve çubuklar çizilmez.
 */
export interface SceneFrame {
  shaft: Shaft;
  labels: readonly Label[];
  locked: boolean;
}

/** Halkanın rengi, içten dışa: çeliğin renginden maviye, taşıdığı payla orantılı */
export const ringColors = (t: Theme): string[] =>
  RING_SHARES.map((share) => mix(parseHex(t.border), parseHex(t.staticColor), (0.9 * share) / Math.max(...RING_SHARES)));

/** Açıklama listesindeki renk anahtarı: aynı dört renk yan yana */
export const ringSwatch = (t: Theme): string =>
  `linear-gradient(90deg, ${ringColors(t).map((color, i) => `${color} ${25 * i}% ${25 * (i + 1)}%`).join(', ')})`;

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function disc(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

function circle(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.stroke();
}

/** Okun ucu `to` noktasındadır; uç okun boyunu aşmaz, sıfır boylu ok çizilmez. */
function arrow(ctx: CanvasRenderingContext2D, from: Point, to: Point, width: number, longest: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 0.5) return;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const head = Math.min(longest, 0.75 * length);
  const neck: Point = [to[0] - ux * head, to[1] - uy * head];
  ctx.lineWidth = width;
  polyline(ctx, [from, neck]);
  polygon(ctx, [to, [neck[0] - uy * head * 0.5, neck[1] + ux * head * 0.5], [neck[0] + uy * head * 0.5, neck[1] - ux * head * 0.5]]);
}

/** Merkezden dış yarıçapın `upTo` katına kadar olan malzeme, halka halka: dıştaki önce boyanır. */
function rings(ctx: CanvasRenderingContext2D, center: Point, radius: number, upTo: number, colors: readonly string[]): void {
  for (let i = RINGS.length - 1; i >= 0; i--) {
    if ((RINGS[i - 1] ?? 0) < upTo) disc(ctx, center, Math.min(RINGS[i]!, upTo) * radius, colors[i]!);
  }
}

function drawSection(ctx: CanvasRenderingContext2D, l: Layout, { shaft, locked }: SceneFrame, t: Theme): void {
  const radius = (shaft.d / 2) * l.metre;
  const bore = shaft.k * radius;
  if (locked) {
    disc(ctx, l.section, radius, t.border);
    circle(ctx, l.section, radius, t.muted);
    return;
  }
  const colors = ringColors(t);
  rings(ctx, l.section, radius, 1, colors);
  circle(ctx, l.section, radius, t.muted);
  if (bore < 0.5) return;
  disc(ctx, l.section, bore, BACKDROP);
  circle(ctx, l.section, bore, t.muted);
  rings(ctx, l.core, radius, shaft.k, colors);
  circle(ctx, l.core, bore, t.muted);
  // Göbeğin çıktığı yön: kesitin kenarından göbeğe
  const reach = Math.sqrt(radius ** 2 - (l.core[1] - l.section[1]) ** 2);
  const [from, to] = [l.section[0] + reach + 5, l.core[0] - bore - 5];
  if (to - from < 12) return;
  ctx.strokeStyle = t.muted;
  ctx.fillStyle = t.muted;
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1.5;
  polyline(ctx, [[from, l.core[1]], [to - 7, l.core[1]]]);
  ctx.restore();
  polygon(ctx, [[to, l.core[1]], [to - 7, l.core[1] - 4], [to - 7, l.core[1] + 4]]);
}

function drawShear(ctx: CanvasRenderingContext2D, l: Layout, shaft: Shaft, t: Theme): void {
  if (shaft.torque === 0) return;
  for (const side of [-1, 1] as const) {
    const [inner, outer] = shearProfile(l, shaft, side);
    ctx.fillStyle = withAlpha(t.dynamic, 0.18);
    polygon(ctx, [[l.section[0], inner[1]], inner, outer, [l.section[0], outer[1]]]);
    ctx.strokeStyle = withAlpha(t.dynamic, 0.7);
    ctx.lineWidth = 1;
    polyline(ctx, [inner, outer]);
  }
  ctx.strokeStyle = t.dynamic;
  ctx.fillStyle = t.dynamic;
  for (const { from, to } of shearArrows(l, shaft)) arrow(ctx, from, to, l.compact ? 2 : 2.5, l.compact ? 7.5 : 10);
}

/** Boya çizgisinin serbest uçtaki ucu: kesitte yarıçap boyunca çizilir, noktalı çizgi tork yokkenki yeridir. */
function drawEndMark(ctx: CanvasRenderingContext2D, l: Layout, shaft: Shaft, t: Theme): void {
  const [inner, outer] = [(shaft.k * shaft.d) / 2, shaft.d / 2];
  const still = { ...shaft, torque: 0 };
  ctx.save();
  ctx.strokeStyle = withAlpha(t.mark, 0.8);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 3]);
  polyline(ctx, [endMark(l, still, inner), endMark(l, still, outer)]);
  ctx.restore();
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 3;
  polyline(ctx, [endMark(l, shaft, inner), endMark(l, shaft, outer)]);
}

function drawSide(ctx: CanvasRenderingContext2D, l: Layout, shaft: Shaft, t: Theme): void {
  const { left, right, y } = l.side;
  const radius = (shaft.d / 2) * l.metre;
  const [steel, light, dark] = [parseHex(t.border), parseHex(t.loss), parseHex(t.surface)];
  // Duvar: mil sol ucundan tutulur.
  ctx.strokeStyle = withAlpha(t.muted, 0.6);
  ctx.lineWidth = 1;
  for (let at = y - l.rim; at < y + l.rim; at += 8) polyline(ctx, [[left, at], [left - 7, at + 7]]);
  const body = ctx.createLinearGradient(0, y - radius, 0, y + radius);
  body.addColorStop(0, mix(steel, dark, 0.3));
  body.addColorStop(0.35, mix(steel, light, 0.45));
  body.addColorStop(1, mix(steel, dark, 0.8));
  ctx.fillStyle = body;
  ctx.fillRect(left, y - radius, right - left, 2 * radius);
  // Yüzeyin öbür boyuna çizgileri: boya çizgisiyle birlikte dolanırlar.
  ctx.strokeStyle = withAlpha(t.text, 0.16);
  ctx.lineWidth = 1;
  for (const step of [-4, -3, -2, -1, 1, 2]) {
    const line = paintLine(l, shaft, (step * Math.PI) / 6);
    if (line.length > 1) polyline(ctx, line);
  }
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1.5;
  polyline(ctx, [[left, y - radius], [right, y - radius], [right, y + radius], [left, y + radius]]);
  ctx.lineWidth = 3;
  polyline(ctx, [[left, y - l.rim], [left, y + l.rim]]);

  ctx.save();
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = withAlpha(t.mark, 0.8);
  ctx.lineWidth = 1.5;
  polyline(ctx, paintLine(l, { ...shaft, torque: 0 }));
  ctx.restore();
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 3;
  polyline(ctx, paintLine(l, shaft));

  if (shaft.torque === 0) return;
  const arc = torqueArc(l, shaft);
  ctx.strokeStyle = t.text;
  ctx.fillStyle = t.text;
  ctx.lineWidth = 3;
  polyline(ctx, arc.slice(0, -3));
  arrow(ctx, arc.at(-4)!, arc.at(-1)!, 3, 13);
}

function drawBars(ctx: CanvasRenderingContext2D, l: Layout, shaft: Shaft, t: Theme): void {
  const { mass, stress } = barsOf(l, shaft);
  ctx.fillStyle = t.loss;
  ctx.fillRect(mass.left, mass.top, mass.right - mass.left, mass.bottom - mass.top);
  if (stress) {
    ctx.fillStyle = t.dynamic;
    ctx.fillRect(stress.left, stress.top, stress.right - stress.left, stress.bottom - stress.top);
  }
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  for (const top of [l.bars.mass, l.bars.stress]) polyline(ctx, [[l.bars.solid, top - 2], [l.bars.solid, top + l.bars.thickness + 3]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawSection(ctx, l, frame, t);
  drawSide(ctx, l, frame.shaft, t);
  if (!frame.locked) {
    drawEndMark(ctx, l, frame.shaft, t);
    drawShear(ctx, l, frame.shaft, t);
    drawBars(ctx, l, frame.shaft, t);
  }
  ctx.textBaseline = 'middle';
  const tones = { text: t.text, muted: t.muted, torque: t.staticColor, stress: t.dynamic, twist: t.mark, mass: t.loss };
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
