import type { Count, Pose, Trace } from '@/lib/physics/mobility';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { beadX, movingBars, projectOf, tallyOf, type Layout, type Point, type Role } from './geometry';
import type { Label } from './labels';

/**
 * Mekanizma, kalemin izi ve sayım. Çubuk renkleri Dört Çubuk sayfasınınkidir (mavi giriş, turuncu biyel, yeşil çıkış,
 * gri gövde); sonradan eklenen çubuk sarıdır. Sayımda her çubuğun rengi üç boncuğunun üstünde durur; mafsal iki yerde de
 * beyaz halkadır, sayımda iki boncuğu birlikte siler. Kilitliyken iz, motor ve sayım çizilmez.
 */
export const LEGEND = [
  { swatch: 'input', text: 'Giriş çubuğu' },
  { swatch: 'coupler', text: 'Biyel' },
  { swatch: 'output', text: 'Çıkış çubuğu' },
  { swatch: 'added', text: 'Eklenen çubuk' },
  { swatch: 'ground', text: 'Gövde' },
  { swatch: 'pen', text: 'Kalem ve izi' },
  { swatch: 'bead', text: 'Boncuk: bir hareket' },
  { swatch: 'joint', text: 'Mafsal: iki boncuğu siler' },
  { swatch: 'motor', text: 'Motor' },
] as const;

export interface SceneFrame {
  pose: Pose;
  trace: Trace;
  count: Count;
  /** Mekanizmanın gerçekten istediği motor sayısı */
  motors: number;
  labels: readonly Label[];
  locked: boolean;
}

const roleColor = (role: Role, t: Theme): string =>
  ({ input: t.staticColor, coupler: t.dynamic, output: t.elevation, added: t.warn, ground: t.loss })[role];

function line(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function disc(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function ring(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, color: string, width = 2): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function joint(ctx: CanvasRenderingContext2D, at: Point, radius: number, t: Theme): void {
  disc(ctx, at, radius, BACKDROP);
  ring(ctx, at, radius, t.text);
}

function motor(ctx: CanvasRenderingContext2D, [x, y]: Point, radius: number, t: Theme): void {
  disc(ctx, [x, y], radius, t.text);
  ctx.font = `700 ${Math.round(radius * 1.35)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BACKDROP;
  ctx.fillText('M', x, y + 0.5);
}

function drawTrace(ctx: CanvasRenderingContext2D, trace: Trace, project: (p: Point) => Point, t: Theme): void {
  if (trace.kind === 'point') {
    ring(ctx, project(trace.at), 13, withAlpha(t.mark, 0.7));
    return;
  }
  ctx.beginPath();
  for (const loop of trace.kind === 'line' ? [trace.points] : trace.loops) {
    loop.forEach((point, i) => {
      const [x, y] = project(point);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  if (trace.kind === 'area') {
    ctx.fillStyle = withAlpha(t.mark, 0.3);
    ctx.fill();
  }
  ctx.lineWidth = trace.kind === 'area' ? 1.5 : 3;
  ctx.strokeStyle = withAlpha(t.mark, trace.kind === 'area' ? 0.7 : 0.9);
  ctx.stroke();
}

function drawFoot(ctx: CanvasRenderingContext2D, [x, y]: Point, t: Theme): void {
  line(ctx, [[x, y], [x - 9, y + 13], [x + 9, y + 13]]);
  ctx.closePath();
  ctx.fillStyle = t.loss;
  ctx.fill();
}

function drawLinkage(ctx: CanvasRenderingContext2D, l: Layout, { pose, trace, motors, locked }: SceneFrame, t: Theme): void {
  const project = projectOf(l);
  const [input, output] = [project(pose.ring[0]!), project(pose.ring.at(-1)!)];
  if (!locked) drawTrace(ctx, trace, project, t);
  // Motorlar gövdededir: ilki girişi, ikincisi çıkışı döndürür.
  if (!locked) for (const [x, y] of [input, output].slice(0, motors)) motor(ctx, [x, y + 15 + l.motorRadius], l.motorRadius, t);
  drawFoot(ctx, input, t);
  drawFoot(ctx, output, t);
  ctx.lineCap = 'round';
  const bars = [{ role: 'ground', from: input, to: output } as const, ...movingBars(pose).map((bar) => ({ role: bar.role, from: project(bar.from), to: project(bar.to) }))];
  for (const { role, from, to } of bars) {
    line(ctx, [from, to]);
    ctx.strokeStyle = roleColor(role, t);
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  for (const point of [...pose.ring, ...(pose.brace ?? [])]) joint(ctx, project(point), 5, t);
  const pen = project(pose.pen);
  disc(ctx, pen, 7.5, BACKDROP);
  disc(ctx, pen, 6, t.mark);
}

function drawTally(ctx: CanvasRenderingContext2D, l: Layout, { pose, count }: SceneFrame, t: Theme): void {
  const { groups, beads, strikes, rest, empty } = tallyOf(count);
  const { board } = l;
  const roles = movingBars(pose).map(({ role }) => role);
  const at = (index: number): Point => [beadX(l, index), board.beads];
  groups.forEach(([first, last], i) => {
    line(ctx, [[beadX(l, first) - board.radius, board.caps], [beadX(l, last) + board.radius, board.caps]]);
    ctx.strokeStyle = roleColor(roles[i]!, t);
    ctx.lineWidth = 5;
    ctx.stroke();
  });
  for (const index of beads) disc(ctx, at(index), board.radius, rest.includes(index) ? t.text : withAlpha(t.muted, 0.55));
  ctx.setLineDash([3, 3]);
  for (const index of empty) ring(ctx, at(index), board.radius, t.bad, 1.5);
  ctx.setLineDash([]);
  for (const [first, last] of strikes) {
    const reach = board.pitch * 0.42;
    line(ctx, [[beadX(l, first) - reach, board.beads], [beadX(l, last) + reach, board.beads]]);
    ctx.strokeStyle = last >= beads.length ? t.bad : t.text;
    ctx.lineWidth = 2;
    ctx.stroke();
    joint(ctx, [(beadX(l, first) + beadX(l, last)) / 2, board.beads], board.pitch * 0.17, t);
  }
  for (const index of rest) motor(ctx, [beadX(l, index), board.motors], board.motorRadius, t);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  drawLinkage(ctx, l, frame, t);
  if (!frame.locked) drawTally(ctx, l, frame, t);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.fillStyle = label.tone === 'text' ? t.text : t.muted;
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
