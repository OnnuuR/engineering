import { jumpsOf, motionAt, type Jump } from '@/lib/physics/cam';
import { BASE, driveOf, type CamParams } from '@/lib/sim/cam.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { BACKDROP, FONT, haloText, withAlpha, type Measure, type Theme } from '../shared/canvas';
import { TOP_RADIUS, angleX, curve, directionOf, inUnit, polar, profile, toScreen, valueY, type Layout, type Point, type StripId } from './geometry';
import { sceneLabels, type Tone } from './labels';

/**
 * Kam, izleyici ve bir turun üç şeridi. Yol mavidir: şeritte açık, temel dairenin çevresinde sarılı duran aynı eğridir.
 * Yol eğrisinin köşesi kırmızıdır; şeritlerde hızdaki basamağın ve ivmedeki iğnenin üstünden geçer. Köşede kamın
 * vurduğu yerde dışa bakan çekiç, izleyicinin koptuğu yerde havada duran uç çizilir. Kilitliyken yalnızca yol çizilir.
 */
export const LEGEND = [
  { swatch: 'path', text: 'Yol: şeritte açık, temel dairenin çevresinde sarılı' },
  { swatch: 'speed', text: 'Hız' },
  { swatch: 'accel', text: 'İvme' },
  { swatch: 'spike', text: 'Köşe ve iğne; çekiç: kam vurur, havadaki uç: izleyici kopar' },
  { swatch: 'step', text: 'Basamak: ivme bir anda sıçrar' },
] as const;

type Ctx = CanvasRenderingContext2D;

const colorOf = (tone: Tone, t: Theme): string => ({ s: t.staticColor, v: t.dynamic, a: t.text, spike: t.bad, text: t.text, muted: t.muted })[tone];

function trace(ctx: Ctx, points: readonly Point[], close = false): void {
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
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

function polygon(ctx: Ctx, points: readonly Point[], fill: string | null, stroke: string | null = null, width = 1): void {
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

function dot(ctx: Ctx, [x, y]: Point, radius: number, color: string): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

const circle = (radius: number): Point[] => Array.from({ length: 180 }, (_, i) => polar(radius, (i * Math.PI) / 90));

/** Kamın üstünde bir köşenin yerel eksenleri [mm]: `out` merkezden dışa, `side` kamın çevresi boyunca saat yönünde */
const localAt = (l: Layout, angle: number, radius: number) => (out: number, side: number): Point => {
  const [cos, sin] = polar(1, angle);
  return toScreen(l, [(radius + out) * cos + side * sin, (radius + out) * sin - side * cos]);
};

/** Dönme yönünü gösteren yayın yarıçapı [mm]; yay merkezin altından sağa, saat yönünün tersine gider. */
const TURNING = 12;
function drawTurning(ctx: Ctx, l: Layout, t: Theme): void {
  const [from, to] = [(-150 * Math.PI) / 180, (-35 * Math.PI) / 180];
  const points = Array.from({ length: 24 }, (_, i) => polar(TURNING, from + ((to - from) * i) / 23));
  line(ctx, points.map((p) => toScreen(l, p)), t.muted, 2);
  const head = localAt(l, to, TURNING);
  // `side` saat yönüdür: ok başının ucu eksi yandadır.
  polygon(ctx, [head(0, -4.6), head(-2.6, 0), head(2.6, 0)], t.muted);
}

function drawCam(ctx: Ctx, l: Layout, { law, theta }: CamParams, path: number, t: Theme): void {
  const { cx, cy, scale } = l.cam;
  const outline = profile(law, theta).map((p) => toScreen(l, p));
  const base = circle(BASE).map((p) => toScreen(l, p));
  polygon(ctx, base, withAlpha(t.muted, 0.14));
  ctx.beginPath();
  trace(ctx, outline, true);
  trace(ctx, base, true);
  ctx.fillStyle = withAlpha(t.staticColor, 0.3);
  ctx.fill('evenodd');
  ctx.setLineDash([4, 4]);
  polygon(ctx, base, null, t.muted);
  ctx.setLineDash([]);
  polygon(ctx, outline, null, t.staticColor, 2.5);
  drawTurning(ctx, l, t);
  line(ctx, [[cx, cy], toScreen(l, [0, BASE])], t.muted, 1.5);
  if (path > 0) line(ctx, [toScreen(l, [0, BASE]), toScreen(l, [0, BASE + path])], t.staticColor, 4);
  dot(ctx, [cx, cy], 5 * scale, t.muted);
  dot(ctx, [cx, cy], 2 * scale, BACKDROP);
}

/** Köşe: yukarı iğnede yüzü köşeye dayanmış, dışa vuran çekiç; aşağı iğnede kamdan ayrılmış izleyici ucu */
function drawCorner(ctx: Ctx, l: Layout, jump: Jump, theta: number, t: Theme): void {
  const at = localAt(l, directionOf(jump.angle, theta), BASE + jump.to.s * 1000);
  if (jump.to.v > jump.from.v) {
    polygon(ctx, [at(-7.2, 3), at(-7.2, 17), at(-4.3, 17), at(-4.3, 3)], t.bad);
    polygon(ctx, [at(0, -3.4), at(0, 3.4), at(-11, 3.4), at(-11, -3.4)], t.bad, BACKDROP, 1);
  } else {
    polygon(ctx, [at(3, 0), at(7.5, 3), at(12, 3), at(12, -3), at(7.5, -3)], withAlpha(t.bad, 0.25), t.bad, 1.5);
  }
  dot(ctx, at(0, 0), Math.max(3, 1.7 * l.cam.scale), t.bad);
}

/** İzleyicinin çubuğu, ucu ve çubuğu düşey tutan sabit yatak */
const ROD = { half: 4, taper: 9 } as const;
const GUIDE = { from: TOP_RADIUS + 14, to: TOP_RADIUS + 21, inner: 5.2, outer: 14 } as const;

function drawFollower(ctx: Ctx, l: Layout, path: number, t: Theme): void {
  const tip = BASE + path;
  for (const side of [-1, 1]) {
    const corners = ([[GUIDE.inner, GUIDE.from], [GUIDE.outer, GUIDE.from], [GUIDE.outer, GUIDE.to], [GUIDE.inner, GUIDE.to]] as const).map(([x, y]) => toScreen(l, [side * x, y]));
    polygon(ctx, corners, withAlpha(t.muted, 0.35), t.muted, 1);
  }
  const [left, right] = [-ROD.half, ROD.half].map((x) => toScreen(l, [x, tip + ROD.taper])) as [Point, Point];
  polygon(ctx, [toScreen(l, [0, tip]), right, [right[0], -2], [left[0], -2], left], t.text, BACKDROP, 1.5);
}

/** Vuruşun ışınları: köşe izleyicinin altına yeni geldiyse */
const STRIKE = 6;
function drawStrike(ctx: Ctx, l: Layout, path: number, t: Theme): void {
  for (const angle of [12, 42, 138, 168]) {
    const ray = [6, 12].map((radius): Point => {
      const [x, y] = polar(radius, (angle * Math.PI) / 180);
      return toScreen(l, [x, BASE + path + 2 + y]);
    });
    line(ctx, ray, t.bad, 2.5);
  }
}

/** Şeridin kenarında kesilen iğne: ok başı eğrinin orada bitmediğini söyler. */
function drawSpike(ctx: Ctx, l: Layout, { angle, from, to }: Jump, t: Theme): void {
  const strip = l.strips.a;
  const x = angleX(strip, angle);
  const way = to.v > from.v ? -1 : 1;
  const edge = way < 0 ? strip.y : strip.y + strip.h;
  line(ctx, [[x, strip.zero], [x, edge - way * 7]], t.bad, 2.5);
  polygon(ctx, [[x, edge], [x - 5, edge - way * 10], [x + 5, edge - way * 10]], t.bad);
}

const STRIPS: ReadonlyArray<readonly [StripId, ReadonlyArray<number>]> = [['s', []], ['v', [-1, 1]], ['a', [-50, 50]]];

function drawStrips(ctx: Ctx, l: Layout, params: CamParams, jumps: readonly Jump[], locked: boolean, t: Theme): void {
  const drive = driveOf(params);
  const now = motionAt(drive, params.theta);
  for (const [id, grid] of STRIPS) {
    const strip = l.strips[id];
    const { x, y, w, h, zero } = strip;
    ctx.fillStyle = withAlpha(t.muted, 0.08);
    ctx.fillRect(x, y, w, h);
    if (locked && id !== 's') continue;
    for (const value of grid) line(ctx, [[x, valueY(strip, value)], [x + w, valueY(strip, value)]], withAlpha(t.muted, 0.2), 1);
    line(ctx, [[x, zero], [x + w, zero]], withAlpha(t.muted, 0.6), 1);
    // Kam açısının çizgisi eğrilerin altından geçer.
    const here = angleX(strip, params.theta);
    line(ctx, [[here, y], [here, y + h]], withAlpha(t.text, 0.55), 1);
    const points = curve(l, id, drive);
    if (id === 's') polygon(ctx, points, withAlpha(t.staticColor, 0.3));
    line(ctx, points, colorOf(id, t), 2.5);
    for (const jump of jumps) {
      const at = angleX(strip, jump.angle);
      const [before, after] = [valueY(strip, inUnit(jump.from, id)), valueY(strip, inUnit(jump.to, id))];
      if (jump.kind === 'step') {
        if (id === 'a') line(ctx, [[at, before], [at, after]], t.warn, 4);
        continue;
      }
      if (id === 'a') drawSpike(ctx, l, jump, t);
      else line(ctx, [[at, id === 's' ? after : y], [at, y + h]], withAlpha(t.bad, 0.7), 1.5, [4, 3]);
      if (id === 's') dot(ctx, [at, after], 4, t.bad);
    }
    // O andaki değer; iğnenin değeri yoktur.
    const value = inUnit(now, id);
    if (!Number.isFinite(value)) continue;
    dot(ctx, [here, valueY(strip, value)], 5.5, BACKDROP);
    dot(ctx, [here, valueY(strip, value)], 4, colorOf(id, t));
  }
}

export function drawScene(ctx: Ctx, l: Layout, params: CamParams, q: SimQuantities, locked: boolean, t: Theme): void {
  const path = q.s as number;
  const jumps = locked ? [] : jumpsOf(driveOf(params));
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawCam(ctx, l, params, path, t);
  const corners = jumps.filter(({ kind }) => kind === 'spike');
  for (const corner of corners) drawCorner(ctx, l, corner, params.theta, t);
  drawFollower(ctx, l, path, t);
  if (corners.some(({ angle, from, to }) => to.v > from.v && params.theta >= angle && params.theta <= angle + STRIKE)) drawStrike(ctx, l, path, t);
  drawStrips(ctx, l, params, jumps, locked, t);

  ctx.textBaseline = 'middle';
  const measure: Measure = (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  for (const label of sceneLabels(l, params, q, locked, measure)) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
