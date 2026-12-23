import type { Vec } from '@/lib/physics/curvilinear';
import type { CurvilinearParams } from '@/lib/sim/curvilinear.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { GAUGE, ROW, arrowLength, barY, gaugeX, poseOf, roadLine, type Arrow, type Layout, type Pose } from './geometry';
import { bandLabels, carLabels, gaugeLabels, gaugeReadings, radarLabels, type Label, type Tone } from './labels';
import { GAUGES, bandLines, gaugeValue } from './text';

/**
 * Kuş bakışı: yol, araba, radar ve üç gösterge. Arabanın üstünde tek ivme oku vardır; seçili eksenler onun altına
 * iki gölgesiyle çizilir. Kilitliyken yalnızca yol, araba, radar ve boş göstergeler çizilir.
 */
export const LEGEND = [
  { swatch: 'arrow', text: 'Arabanın ivmesi: tek ok' },
  { swatch: 't', text: 'Teğetsel parça' },
  { swatch: 'n', text: 'Normal parça' },
  { swatch: 'r', text: 'Radyal parça' },
  { swatch: 'o', text: 'Enine parça' },
  { swatch: 'reading', text: 'Taralı: radarın r̈ okuması' },
] as const;

const colorOf = (tone: Tone, t: Theme): string => ({ t: t.dynamic, n: t.staticColor, r: t.elevation, θ: t.mark, arrow: t.text, muted: t.muted })[tone];

function polyline(ctx: CanvasRenderingContext2D, points: readonly Vec[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Vec[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

/** Uç, okun boyundan uzun olmaz; sıfır uzunluktaki ok çizilmez. */
function arrow(ctx: CanvasRenderingContext2D, item: Arrow, color: string, width: number): void {
  const length = arrowLength(item);
  if (length < 0.5) return;
  const { from, to } = item;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const head = Math.min(3 * width, length);
  const wing = Math.min(1.7 * width, head);
  const neck: Vec = [to[0] - ux * head, to[1] - uy * head];
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  if (length > head) polyline(ctx, [from, neck]);
  polygon(ctx, [to, [neck[0] - uy * wing, neck[1] + ux * wing], [neck[0] + uy * wing, neck[1] - ux * wing]]);
}

function dashed(ctx: CanvasRenderingContext2D, lines: readonly Arrow[], color: string, dash: number[]): void {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  for (const { from, to } of lines) polyline(ctx, [from, to]);
  ctx.restore();
}

function drawRoad(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  const line = roadLine(l);
  const width = l.compact ? 16 : 26;
  ctx.strokeStyle = withAlpha(t.muted, 0.7);
  ctx.lineWidth = width + 3;
  polyline(ctx, line);
  ctx.strokeStyle = t.border;
  ctx.lineWidth = width;
  polyline(ctx, line);
  ctx.save();
  ctx.setLineDash(l.compact ? [7, 7] : [12, 11]);
  ctx.strokeStyle = withAlpha(t.muted, 0.6);
  ctx.lineWidth = 1.5;
  polyline(ctx, line);
  ctx.restore();
}

/** Radar: arabaya dönen çanak ve ölçtüğü uzaklık boyunca ışın. */
function drawRadar(ctx: CanvasRenderingContext2D, { radar, car }: Pose, t: Theme): void {
  const reach = Math.hypot(car[0] - radar[0], car[1] - radar[1]);
  const dir: Vec = [(car[0] - radar[0]) / reach, (car[1] - radar[1]) / reach];
  ctx.strokeStyle = withAlpha(t.elevation, 0.65);
  ctx.lineWidth = 1.5;
  polyline(ctx, [radar, car]);
  // Çanağın sırtı arabadan uzak yandadır.
  const back = Math.atan2(-dir[1], -dir[0]);
  const focus: Vec = [radar[0] + dir[0] * 5, radar[1] + dir[1] * 5];
  ctx.strokeStyle = t.elevation;
  ctx.lineWidth = 3;
  polyline(
    ctx,
    Array.from({ length: 13 }, (_, i) => {
      const angle = back + ((i - 6) / 6) * 1.25;
      return [focus[0] + 10 * Math.cos(angle), focus[1] + 10 * Math.sin(angle)] as const;
    }),
  );
  ctx.fillStyle = t.elevation;
  ctx.beginPath();
  ctx.arc(focus[0], focus[1], 2.5, 0, 2 * Math.PI);
  ctx.fill();
}

function drawCar(ctx: CanvasRenderingContext2D, l: Layout, { car, heading }: Pose, t: Theme): void {
  const [length, half] = l.compact ? [11, 5] : [17, 7.5];
  const point = (along: number, side: number): Vec => [car[0] + heading[0] * along - heading[1] * side, car[1] + heading[1] * along + heading[0] * side];
  ctx.fillStyle = t.staticPale;
  polygon(ctx, [point(-length, -half), point(0.7 * length, -half), point(length, -0.55 * half), point(length, 0.55 * half), point(0.7 * length, half), point(-length, half)]);
  ctx.fillStyle = t.border;
  polygon(ctx, [point(0.15 * length, -0.75 * half), point(0.5 * length, -0.6 * half), point(0.5 * length, 0.6 * half), point(0.15 * length, 0.75 * half)]);
}

/** Seçili eksenler, okun iki gölgesi ve en üstte tek ok. */
function drawAcceleration(ctx: CanvasRenderingContext2D, l: Layout, pose: Pose, t: Theme): void {
  const { axes, center, car } = pose;
  if (center) {
    dashed(ctx, [{ from: car, to: center }], withAlpha(t.muted, 0.9), [4, 4]);
    ctx.fillStyle = t.muted;
    ctx.beginPath();
    ctx.arc(center[0], center[1], 3, 0, 2 * Math.PI);
    ctx.fill();
  }
  for (const { line } of axes) arrow(ctx, line, t.muted, 1.5);
  for (const { id, shadow } of axes) {
    if (arrowLength(shadow) < 0.5) continue;
    ctx.strokeStyle = colorOf(id, t);
    ctx.lineWidth = l.compact ? 7 : 9;
    polyline(ctx, [shadow.from, shadow.to]);
  }
  // Gölge, okun ucundan eksene inen dikmedir; parçalardan biri yoksa ok zaten eksenin üstündedir.
  if (axes.every(({ shadow }) => arrowLength(shadow) > 2)) {
    dashed(ctx, axes.map(({ shadow }) => ({ from: pose.arrow.to, to: shadow.to })), t.muted, [3, 3]);
  }
  arrow(ctx, pose.arrow, t.text, l.compact ? 3 : 3.5);
}

function drawGauges(ctx: CanvasRenderingContext2D, l: Layout, q: SimQuantities, locked: boolean, t: Theme): void {
  const [left, zero, right] = [GAUGE.min, 0, GAUGE.max].map((value) => gaugeX(l, value)) as [number, number, number];
  GAUGES.forEach(({ id, tone }, i) => {
    const y = barY(l, i) - ROW.height / 2;
    ctx.fillStyle = withAlpha(t.border, 0.75);
    ctx.fillRect(left, y, right - left, ROW.height);
    if (locked) return;
    const end = gaugeX(l, q[id] as number);
    const [x, width] = [Math.min(zero, end), Math.abs(end - zero)];
    if (width < 0.5) return;
    const color = colorOf(tone, t);
    if (id !== 'rDotDot') {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, ROW.height);
      return;
    }
    // Taralı: r̈ ivmenin bir parçası değildir, radyal parçayla karışmaz.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, ROW.height);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    for (let at = x - ROW.height; at < x + width; at += 6) polyline(ctx, [[at, y + ROW.height], [at + ROW.height, y]]);
    ctx.restore();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, width, ROW.height);
  });
  // Sıfır her satırda ayrı çizilir: adların içinden geçmesin.
  const bottom = barY(l, GAUGES.length - 1) + ROW.height / 2;
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  for (const tick of GAUGE.ticks) polyline(ctx, [[gaugeX(l, tick), bottom], [gaugeX(l, tick), bottom + 4]]);
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 1.5;
  GAUGES.forEach((_, i) => polyline(ctx, [[zero, barY(l, i) - ROW.height / 2 - 2], [zero, barY(l, i) + ROW.height / 2 + 2]]));
}

export interface Scene {
  params: CurvilinearParams;
  q: SimQuantities;
  locked: boolean;
}

/** Sahnenin bütün yazıları; kilitliyken yalnızca göstergelerin adları, bölmeleri ve radarın adı. */
export function sceneLabels(l: Layout, { params, q, locked }: Scene): Label[] {
  const pose = poseOf(l, params);
  const fixed = [...gaugeLabels(l, GAUGES), ...radarLabels(l, pose.radar, locked ? null : `r = ${gaugeValue(q, 'r')}`)];
  if (locked) return fixed;
  return [
    ...fixed,
    ...gaugeReadings(l, GAUGES.map(({ id, tone }) => ({ id, tone, text: gaugeValue(q, id) }))),
    ...bandLabels(l, bandLines(q, params.axes)),
    ...carLabels(l, pose, (q.total as number) < 0.005),
  ];
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, theme: Theme): void {
  const { params, q, locked } = scene;
  const pose = poseOf(l, params);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawRoad(ctx, l, theme);
  drawRadar(ctx, pose, theme);
  drawCar(ctx, l, pose, theme);
  if (!locked) drawAcceleration(ctx, l, pose, theme);
  drawGauges(ctx, l, q, locked, theme);
  ctx.textBaseline = 'middle';
  for (const item of sceneLabels(l, scene)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = colorOf(item.tone, theme);
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
