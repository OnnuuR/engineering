import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { polar, type Point } from '@/lib/physics/coriolis';
import type { CoriolisParams } from '@/lib/sim/coriolis.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { accelArrows, arrowLength, halvesOf, poseOf, toScreen, type Arrow, type Layout } from './geometry';
import { arrowLabels, bandLabels, observerLabels, panelTitles, spinLabel, type Label, type Tone } from './labels';
import { bandLines, observerLines, panelLines } from './text';

/**
 * Üstten görünüş: tabla, oluk ve cisim. Coriolis oku iki renkli iki eşit yarıdan oluşur; aynı renkler "v
 * döner" ve "ωr değişir" çizimlerindedir. Kilitliyken yalnızca tabla, oluk ve cisim çizilir.
 */
export const LEGEND = [
  { swatch: 'coriolis', text: 'Coriolis ivmesi 2ωv: iki eşit yarı, v döner ve ωr değişir' },
  { swatch: 'later', text: 'Küçük hız okları: soluk şimdiki, beyaz az sonraki' },
  { swatch: 'centripetal', text: 'Merkezcil ivme ω²r' },
  { swatch: 'fixed', text: 'Sabit gözlemcinin gördüğü iz' },
  { swatch: 'table', text: 'Tablanın üstünde kalan iz' },
] as const;

const colorOf = (tone: Tone, t: Theme): string =>
  ({ coriolis: t.text, turning: t.dynamic, growing: t.mark, centripetal: t.staticColor, fixed: t.elevation, table: t.muted, muted: t.muted })[tone];

function polyline(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/** Uç, okun boyundan uzun olmaz; sıfır uzunluktaki ok çizilmez. */
function arrow(ctx: CanvasRenderingContext2D, item: Arrow, color: string, width = 4): void {
  const length = arrowLength(item);
  if (length < 0.5) return;
  const { from, to } = item;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const head = Math.min(2.4 * width, length);
  const wing = Math.min(1.5 * width, head);
  const neck: Point = [to[0] - ux * head, to[1] - uy * head];
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';
  if (length > head) polyline(ctx, [from, neck]);
  ctx.beginPath();
  ctx.moveTo(to[0], to[1]);
  ctx.lineTo(neck[0] - uy * wing, neck[1] + ux * wing);
  ctx.lineTo(neck[0] + uy * wing, neck[1] - ux * wing);
  ctx.closePath();
  ctx.fill();
}

function drawTable(ctx: CanvasRenderingContext2D, l: Layout, lineAngle: number, grooved: boolean, t: Theme): void {
  const { cx, cy, radius } = l.table;
  ctx.fillStyle = withAlpha(t.surface, 0.9);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  // Tablayla dönen işaretler: çevrede on iki çentik, ilki uzun
  for (let i = 0; i < 12; i++) {
    const angle = lineAngle + (i * Math.PI) / 6;
    ctx.strokeStyle = withAlpha(t.muted, i === 0 ? 1 : 0.6);
    polyline(ctx, [toScreen(l, polar(1, angle)), toScreen(l, polar(i === 0 ? 0.9 : 0.95, angle))]);
  }
  if (grooved) {
    // Oluk: merkezden çevreye iki duvar
    const half = BLOCK + 0.012;
    for (const side of [-1, 1]) {
      const wall = (r: number): Point => {
        const [x, y] = polar(r, lineAngle);
        return toScreen(l, [x - side * half * Math.sin(lineAngle), y + side * half * Math.cos(lineAngle)]);
      };
      ctx.strokeStyle = withAlpha(t.muted, 0.75);
      ctx.lineWidth = 1.5;
      polyline(ctx, [wall(0), wall(0.99)]);
    }
  }
  ctx.fillStyle = t.muted;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, 2 * Math.PI);
  ctx.fill();
  // Dönme yönü: sağ altta, saat yönünün tersine
  const r = 1 + 8 / radius;
  const arc = Array.from({ length: 13 }, (_, i) => toScreen(l, polar(r, ((-62 + 2.5 * i) * Math.PI) / 180)));
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  polyline(ctx, arc);
  arrow(ctx, { from: toScreen(l, polar(r, (-34 * Math.PI) / 180)), to: toScreen(l, polar(r, (-29 * Math.PI) / 180)) }, t.muted, 2.6);
}

/** Bloğun yarı kenarı [m] */
const BLOCK = 0.055;

function drawBody(ctx: CanvasRenderingContext2D, l: Layout, at: Point, out: Point, grooved: boolean, t: Theme): void {
  const [x, y] = toScreen(l, at);
  const half = BLOCK * l.table.radius;
  ctx.fillStyle = t.text;
  ctx.beginPath();
  if (grooved) {
    const corner = (a: number, b: number): Point => [x + half * (a * out[0] - b * out[1]), y - half * (a * out[1] + b * out[0])];
    const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    corners.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
  } else ctx.arc(x, y, half, 0, 2 * Math.PI);
  ctx.fill();
}

function drawHalves(ctx: CanvasRenderingContext2D, l: Layout, params: CoriolisParams, t: Theme): void {
  const h = halvesOf(l, params);
  const ghost = withAlpha(t.text, 0.45);
  arrow(ctx, h.before, ghost, 3);
  arrow(ctx, h.after, t.text, 3);
  arrow(ctx, h.turned, t.dynamic, 4);
  arrow(ctx, h.rimBefore, ghost, 3);
  if (params.v > 0) {
    // Yeni hız = eski boy + büyüyen parça
    ctx.strokeStyle = t.text;
    ctx.lineWidth = 3;
    polyline(ctx, [h.rimAfter.from, h.rimAfter.to]);
  } else arrow(ctx, h.rimAfter, t.text, 3);
  arrow(ctx, h.grown, t.mark, 4);
}

export interface Scene {
  params: CoriolisParams;
  q: SimQuantities;
  locked: boolean;
}

/** Sahnenin bütün yazıları; kilitliyken yalnızca dönme okunun adı. */
export function sceneLabels(l: Layout, { params, q, locked }: Scene): Label[] {
  if (locked) return [spinLabel(l)];
  if (params.guide === 'free') return [spinLabel(l), ...bandLabels(l, bandLines(q)), ...observerLabels(l, observerLines(q))];
  const sign = Math.sign(params.v);
  const pose = poseOf(params);
  const arrows = accelArrows(l, pose, { half: q.half as number, centripetal: q.centripetal as number, sign });
  return [
    spinLabel(l),
    ...bandLabels(l, bandLines(q)),
    ...panelTitles(l, panelLines(q)),
    ...arrowLabels(l, pose, sign, arrows),
  ];
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, theme: Theme): void {
  const { params, q, locked } = scene;
  const grooved = params.guide === 'groove';
  const pose = poseOf(params);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  // Oluk cismin altındadır; serbest diskte tablanın işareti aynı açıyla döner.
  drawTable(ctx, l, -Math.PI / 2 + pose.turn, grooved, theme);
  if (!locked) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.elevation;
    polyline(ctx, pose.fixedTrace.map((point) => toScreen(l, point)));
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.muted;
    polyline(ctx, pose.tableTrace.map((point) => toScreen(l, point)));
    ctx.restore();
  }
  drawBody(ctx, l, pose.at, pose.out, grooved, theme);
  if (!locked && grooved) {
    const arrows = accelArrows(l, pose, { half: q.half as number, centripetal: q.centripetal as number, sign: Math.sign(params.v) });
    arrow(ctx, arrows.centripetal, theme.staticColor, 4);
    // İlk yarının ucu yoktur: iki yarı tek bir ok olarak okunur.
    ctx.strokeStyle = theme.dynamic;
    ctx.lineWidth = 5;
    if (params.v !== 0) polyline(ctx, [arrows.turning.from, arrows.turning.to]);
    arrow(ctx, arrows.growing, theme.mark, 5);
    drawHalves(ctx, l, params, theme);
  }
  ctx.textBaseline = 'middle';
  for (const item of sceneLabels(l, scene)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = colorOf(item.tone, theme);
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
