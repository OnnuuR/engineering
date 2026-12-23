import type { Member } from '@/lib/physics/planetary';
import { RING_TEETH, teethOf, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { BACKDROP, FONT, haloText, withAlpha, type Measure, type Theme } from '../shared/canvas';
import { RIM, gearOutline, polar, poseOf, toScreen, type Layout, type PlanetPose, type Point, type Pose } from './geometry';
import { sceneLabels, type Tone } from './labels';
import { turnsOf } from './text';

/**
 * Önden görülen planet takımı. Beyaz ok planete boyalıdır; soluk izler kolun son dolanmasındaki çeyreklerdir. Yeşil
 * yay kolun turu, pembe yay planetin kola göre turudur: ikisinin toplamı okun döndüğü kadardır. Tutulan üye taralıdır.
 * Kilitliyken iz, yay, dönme oku ve sayı çizilmez.
 */
export const LEGEND = [
  { swatch: 'arrow', text: 'Planete boyalı ok; soluklar son dolanmanın çeyrekleri' },
  { swatch: 'arm', text: 'Kol ve kolun turu' },
  { swatch: 'relative', text: 'Planetin kola göre turu' },
  { swatch: 'sun', text: 'Güneş' },
  { swatch: 'planet', text: 'Planet' },
  { swatch: 'ring', text: 'Çember' },
  { swatch: 'held', text: 'Taralı: tutulan üye' },
] as const;

const colorOf = (tone: Tone, t: Theme): string =>
  ({ sun: t.dynamic, arm: t.elevation, ring: t.muted, planet: t.staticColor, relative: t.mark, text: t.text, muted: t.muted })[tone];

type Ctx = CanvasRenderingContext2D;

function trace(ctx: Ctx, points: readonly Point[], close = false): void {
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}

function polygon(ctx: Ctx, points: readonly Point[], fill: string | null, stroke: string | null, width = 1): void {
  ctx.beginPath();
  trace(ctx, points, true);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function line(ctx: Ctx, points: readonly Point[], color: string, width: number, dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  trace(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}

const TURN = 2 * Math.PI;
const arcPoints = (radius: number, from: number, sweep: number, center?: Point): Point[] => {
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / 0.06));
  return Array.from({ length: steps + 1 }, (_, i) => polar(radius, from + (sweep * i) / steps, center));
};

/**
 * Ucunda ok başı olan yay. `from` açısından `sweep` kadar (artı: saat yönünün tersine) gider ve ucu tam bitiş
 * açısındadır; yay başın dibinde kesilir.
 */
function arcArrow(ctx: Ctx, l: Layout, arc: { radius: number; from: number; sweep: number; center?: Point }, color: string, width: number): void {
  const { radius, from, sweep, center } = arc;
  const { scale } = l.gear;
  const side = Math.sign(sweep);
  const head = Math.min((3.2 * width) / (radius * scale), Math.abs(sweep));
  const neck = from + sweep - side * head;
  if (Math.abs(sweep) > head) line(ctx, arcPoints(radius, from, sweep - side * head * 0.8, center).map((p) => toScreen(l, p)), color, width);
  const wing = (1.7 * width) / scale;
  polygon(ctx, [polar(radius, from + sweep, center), polar(radius + wing, neck, center), polar(radius - wing, neck, center)].map((p) => toScreen(l, p)), color, null);
}

/** Bir çemberin içindeki 45° tarama kirişleri [modül]; `hole` verilirse ortası boş kalır. */
function hatch(radius: number, hole = 0, gap = 2.4): Array<[Point, Point]> {
  const segments: Array<[Point, Point]> = [];
  const at = (along: number, across: number): Point => [(along - across) * Math.SQRT1_2, (along + across) * Math.SQRT1_2];
  for (let across = -Math.floor(radius / gap) * gap; across < radius; across += gap) {
    const outer = Math.sqrt(radius ** 2 - across ** 2);
    if (Math.abs(across) >= hole) segments.push([at(-outer, across), at(outer, across)]);
    else {
      const inner = Math.sqrt(hole ** 2 - across ** 2);
      segments.push([at(-outer, across), at(-inner, across)], [at(inner, across), at(outer, across)]);
    }
  }
  return segments;
}

function drawRing(ctx: Ctx, l: Layout, pose: Pose, held: boolean, t: Theme): void {
  const inner = gearOutline(RING_TEETH, [0, 0], pose.first.ring, true).map((p) => toScreen(l, p));
  const outer = arcPoints(RIM, 0, TURN).map((p) => toScreen(l, p));
  ctx.beginPath();
  trace(ctx, outer, true);
  trace(ctx, inner, true);
  ctx.fillStyle = withAlpha(t.muted, 0.2);
  ctx.fill('evenodd');
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  ctx.stroke();
  if (held) for (const segment of hatch(RIM, RING_TEETH / 2 + 1.25)) line(ctx, segment.map((p) => toScreen(l, p)), withAlpha(t.text, 0.75), 1.5);
}

function drawSun(ctx: Ctx, l: Layout, pose: Pose, teeth: number, held: boolean, t: Theme): void {
  polygon(ctx, gearOutline(teeth, [0, 0], pose.first.sun).map((p) => toScreen(l, p)), withAlpha(t.dynamic, 0.22), t.dynamic, 1);
  if (held) for (const segment of hatch(teeth / 2 - 1.25)) line(ctx, segment.map((p) => toScreen(l, p)), withAlpha(t.text, 0.55), 1.5);
}

/** Boyalı ok: ucu, başı ve gövdesiyle tek çokgen; ilk köşe ucudur. */
function arrowPolygon({ center, arrow }: PlanetPose, radius: number): Point[] {
  const at = (along: number, across: number): Point => {
    const [x, y] = polar(along * radius, arrow, center);
    return [x - across * radius * Math.sin(arrow), y + across * radius * Math.cos(arrow)];
  };
  return [at(0.64, 0), at(0.22, 0.27), at(0.22, 0.1), at(-0.6, 0.1), at(-0.6, -0.1), at(0.22, -0.1), at(0.22, -0.27)];
}

function drawGhost(ctx: Ctx, l: Layout, ghost: PlanetPose, radius: number, t: Theme): void {
  polygon(ctx, arcPoints(radius, 0, TURN, ghost.center).map((p) => toScreen(l, p)), withAlpha(t.staticColor, 0.08), withAlpha(t.staticColor, 0.45), 1);
  polygon(ctx, arrowPolygon(ghost, radius).map((p) => toScreen(l, p)), withAlpha(t.text, 0.42), null);
}

/** Kol: merkezden planetin miline uzanan çubuk [modül] */
const ARM_HALF = 1.5;

function drawArm(ctx: Ctx, l: Layout, pose: Pose, held: boolean, t: Theme): void {
  const { arm } = pose.now;
  const at = (along: number, across: number): Point => {
    const [x, y] = polar(along, arm);
    return toScreen(l, [x - across * Math.sin(arm), y + across * Math.cos(arm)]);
  };
  const reach = pose.radius.orbit;
  polygon(ctx, [at(0, -ARM_HALF), at(reach, -ARM_HALF), at(reach, ARM_HALF), at(0, ARM_HALF)], withAlpha(t.elevation, 0.75), BACKDROP, 1);
  if (held) for (let s = 1; s < reach - 1; s += 2.4) line(ctx, [at(s - 1, -ARM_HALF), at(s + 1, ARM_HALF)], t.text, 1.5);
  for (const along of [0, reach]) {
    ctx.beginPath();
    const [x, y] = at(along, 0);
    ctx.arc(x, y, 2.1 * l.gear.scale, 0, TURN);
    ctx.fillStyle = t.elevation;
    ctx.fill();
  }
}

interface Scene {
  params: PlanetaryParams;
  q: SimQuantities;
  locked: boolean;
}

/** Bu kadar turdan küçük dönme çizilmez: yayın kendisi ok başından kısa kalır. */
const LEAST = 0.02;

export function drawScene(ctx: Ctx, l: Layout, scene: Scene, t: Theme): void {
  const { params, q, locked } = scene;
  const turns = turnsOf(q);
  const pose = poseOf(params, turns);
  const teeth = teethOf(params);
  const { radius, now } = pose;
  const isHeld = (member: Member) => params.held === member;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';

  drawRing(ctx, l, pose, isHeld('ring'), t);
  if (!locked) {
    // Kolun turu: yörünge üstünde, planetin arkasında biten yay (kol yalnızca saat yönünün tersine döner). Bir turdan
    // sonra bütün yörünge.
    const hidden = 2 * Math.asin((radius.planet + 1.6) / (2 * radius.orbit));
    const sweep = Math.min(1, turns.arm) * TURN - (turns.arm >= 1 ? 2 : 1) * hidden;
    if (sweep > 0.05) arcArrow(ctx, l, { radius: radius.orbit, from: now.arm - hidden - sweep, sweep }, t.elevation, 3);
    for (const ghost of pose.ghosts) drawGhost(ctx, l, ghost, radius.planet, t);
  }
  drawSun(ctx, l, pose, teeth.sun, isHeld('sun'), t);
  // Planetin gövdesi opaktır: altında kalan iz okun yanından görünmez.
  const planet = gearOutline(teeth.planet, now.center, pose.first.planet).map((p) => toScreen(l, p));
  polygon(ctx, planet, BACKDROP, null);
  polygon(ctx, planet, withAlpha(t.staticColor, 0.3), t.staticColor, 1);
  drawArm(ctx, l, pose, isHeld('arm'), t);

  if (!locked) {
    // Dönme yönleri: güneşte kolun karşı yanında, çemberin gövdesinde sağ altta.
    if (Math.abs(turns.sun) >= LEAST) {
      const side = Math.sign(turns.sun);
      arcArrow(ctx, l, { radius: radius.sun * 0.66, from: now.arm + Math.PI - side * 1.1, sweep: side * 2.2 }, t.dynamic, 3);
    }
    if (Math.abs(turns.ring) >= LEAST) {
      const side = Math.sign(turns.ring);
      arcArrow(ctx, l, { radius: (RING_TEETH / 2 + 1.25 + RIM) / 2, from: -Math.PI / 4 - side * 0.28, sweep: side * 0.56 }, t.muted, 3);
    }
    // Planetin kola göre turu: kolun uzantısından oka. Tam tur ve fazlası kapalı bir halkadır.
    const relative = turns.planet - turns.arm;
    line(ctx, [toScreen(l, now.center), toScreen(l, polar(radius.planet * 0.8, now.arm, now.center))], t.elevation, 2, [4, 3]);
    if (Math.abs(relative) >= LEAST) {
      const sweep = Math.sign(relative) * Math.min(1, Math.abs(relative)) * TURN;
      arcArrow(ctx, l, { radius: radius.planet * 0.8, from: now.arrow - sweep, sweep, center: now.center }, t.mark, 3);
    }
  }
  polygon(ctx, arrowPolygon(now, radius.planet).map((p) => toScreen(l, p)), t.text, BACKDROP, 1.5);

  ctx.textBaseline = 'middle';
  const measure: Measure = (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  for (const item of sceneLabels(l, params, q, locked, measure)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = colorOf(item.tone, t);
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
