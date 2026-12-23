import type { Arc, Linkage, Point, Pose } from '@/lib/physics/fourbar';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { balanceBars, projectOf, type Layout, type Role } from './geometry';
import { LOW_TRANSMISSION, type Label } from './labels';

/**
 * Dört çubuk mekanizmasının çizimi. Mavi giriş, turuncu biyel, yeşil çıkış, gri sabit çubuk; terazide de aynı renk
 * aynı çubuktur. İki ucun yolu kendi renginde yaydır: tam turda daire, salınımda iki ucu çentikli dilim. Kilitliyken
 * yol, aktarma açısı ve terazinin eğimi çizilmez.
 */
export const LEGEND = [
  { swatch: 'input', text: 'Giriş çubuğu (motor)' },
  { swatch: 'coupler', text: 'Biyel' },
  { swatch: 'output', text: 'Çıkış çubuğu' },
  { swatch: 'ground', text: 'Sabit çubuk' },
  { swatch: 'path', text: 'Ucun yolu: daire tam tur, çentikli yay salınım' },
] as const;

export interface SceneFrame {
  labels: readonly Label[];
  link: Linkage;
  pose: Pose;
  arcs: { input: Arc; output: Arc };
  locked: boolean;
}

const roleColor = (role: Role, t: Theme): string => ({ a: t.staticColor, b: t.dynamic, c: t.elevation, d: t.loss })[role];
const toneColor = (tone: Label['tone'], t: Theme): string =>
  ({ input: t.staticColor, output: t.elevation, text: t.text, muted: t.muted, bad: t.bad })[tone];

function line(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function joint(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = BACKDROP;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/** Mafsaldan çubuk boyu uzaktaki yol; açı matematikteki gibi yukarı doğru artar. */
const arcPoints = ([x, y]: Point, radius: number, from: number, to: number): Point[] => {
  const count = Math.max(2, Math.ceil(Math.abs(to - from) / 0.05));
  return Array.from({ length: count + 1 }, (_, i): Point => {
    const a = from + ((to - from) * i) / count;
    return [x + radius * Math.cos(a), y - radius * Math.sin(a)];
  });
};

function drawPath(ctx: CanvasRenderingContext2D, pivot: Point, radius: number, arc: Arc, color: string): void {
  const points = arcPoints(pivot, radius, arc.from, arc.to);
  line(ctx, arc.full ? points : [pivot, ...points, pivot]);
  ctx.fillStyle = withAlpha(color, 0.1);
  ctx.fill();
  line(ctx, points);
  ctx.strokeStyle = withAlpha(color, 0.6);
  ctx.lineWidth = 2;
  ctx.stroke();
  if (arc.full) return;
  // Sınırlar: yolun iki ucunda çubuk doğrultusunda çentik
  ctx.lineWidth = 4;
  ctx.strokeStyle = color;
  for (const angle of [arc.from, arc.to]) {
    line(ctx, [radius - 7, radius + 7].map((r): Point => [pivot[0] + r * Math.cos(angle), pivot[1] - r * Math.sin(angle)]));
    ctx.stroke();
  }
}

/** Gövde: iki sabit mafsalın altında taranmış ayak */
function drawFoot(ctx: CanvasRenderingContext2D, [x, y]: Point, t: Theme): void {
  line(ctx, [[x, y], [x - 9, y + 13], [x + 9, y + 13]]);
  ctx.closePath();
  ctx.fillStyle = t.loss;
  ctx.fill();
}

/** Aktarma açısı: çıkış çubuğu ile biyel (geniş açıda biyelin uzantısı) arasındaki dar açı */
function drawTransmission(ctx: CanvasRenderingContext2D, A: Point, B: Point, D: Point, mu: number, t: Theme): void {
  const heading = (to: Point) => Math.atan2(-(to[1] - B[1]), to[0] - B[0]);
  const obtuse = mu > Math.PI / 2;
  const from = heading(D);
  const raw = heading(A) + (obtuse ? Math.PI : 0) - from;
  const span = raw - 2 * Math.PI * Math.round(raw / (2 * Math.PI));
  const radius = 24;
  // Yazıdaki tam dereceyle aynı yuvarlama: yazı ile renk ayrışmaz.
  const color = Math.round((Math.abs(span) * 180) / Math.PI) < LOW_TRANSMISSION ? t.bad : t.text;
  if (obtuse) {
    ctx.setLineDash([3, 4]);
    line(ctx, [B, [B[0] + (radius + 10) * Math.cos(from + span), B[1] - (radius + 10) * Math.sin(from + span)]]);
    ctx.strokeStyle = t.muted;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const arc = arcPoints(B, radius, from, from + span);
  line(ctx, [B, ...arc, B]);
  ctx.fillStyle = withAlpha(color, 0.3);
  ctx.fill();
  line(ctx, arc);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawLinkage(ctx: CanvasRenderingContext2D, l: Layout, { link, pose, arcs, locked }: SceneFrame, t: Theme): void {
  const project = projectOf(l, link);
  const [O, D, A, B] = [project([0, 0]), project([link.d, 0]), project(pose.A), project(pose.B)] as const;
  if (!locked) {
    drawPath(ctx, D, l.scale * link.c, arcs.output, t.elevation);
    drawPath(ctx, O, l.scale * link.a, arcs.input, t.staticColor);
  }
  drawFoot(ctx, O, t);
  drawFoot(ctx, D, t);
  ctx.lineCap = 'round';
  for (const [role, from, to] of [['d', O, D], ['c', D, B], ['b', A, B], ['a', O, A]] as const) {
    line(ctx, [from, to]);
    ctx.strokeStyle = roleColor(role, t);
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  if (!locked) drawTransmission(ctx, A, B, D, pose.mu, t);
  for (const point of [O, D, A, B]) joint(ctx, point, 5, t.text);
}

function drawBalance(ctx: CanvasRenderingContext2D, l: Layout, { link, locked }: SceneFrame, t: Theme): void {
  const { pivot, bars } = balanceBars(l, link, locked);
  line(ctx, [pivot, [pivot[0] - 13, pivot[1] + 26], [pivot[0] + 13, pivot[1] + 26]]);
  ctx.closePath();
  ctx.fillStyle = t.muted;
  ctx.fill();
  for (const { role, from, to } of bars) {
    line(ctx, [from, to]);
    ctx.strokeStyle = roleColor(role, t);
    ctx.lineWidth = 9;
    ctx.stroke();
  }
  for (const { from, to } of bars) for (const point of [from, to]) joint(ctx, point, 4, t.text);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  drawLinkage(ctx, l, frame, t);
  drawBalance(ctx, l, frame, t);
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = toneColor(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
