import type { SimQuantities } from '@/lib/sim/types';
import type { WorkParams } from '@/lib/sim/workenergy.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { AXIS_TICKS, roadX, sceneOf, type Bar, type Layout, type Run } from './geometry';
import { sceneLabels, type Label, type Tone } from './labels';
import { obstacleNote, readings } from './text';

/**
 * Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. Turuncu kalan
 * enerji, gri frenin aldığı, beyaz sürat (ok ve çentikler), kırmızı engeldir. Kilitliyken yalnızca yol, arabalar ve
 * engel çizilir.
 */
interface Scene {
  params: WorkParams;
  q: SimQuantities;
  locked: boolean;
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, x1: number, y1: number, x2: number, y2: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

/** Metre başına çubuk: altta kalan enerji, üstte frenin aldığı. Geçilmemiş metrede yalnızca kalacak olan, soluk. */
function drawBars(ctx: CanvasRenderingContext2D, l: Layout, { band, bars, now, ramp }: Run, theme: Theme): void {
  const thin = Math.max(1.5, l.perMetre * 0.6);
  const bar = ({ x, left, full, passed }: Bar, width: number, kept: string, taken: string): void => {
    ctx.fillStyle = kept;
    ctx.fillRect(x - width / 2, band.base - left, width, left);
    if (!passed) return;
    ctx.fillStyle = taken;
    ctx.fillRect(x - width / 2, band.base - full, width, full - left);
  };
  for (const item of bars) bar(item, thin, withAlpha(theme.dynamic, item.passed ? 0.75 : 0.25), withAlpha(theme.loss, 0.5));
  line(ctx, theme.dynamic, 2, ramp[0].x, band.base - ramp[0].left, ramp[1].x, band.base - ramp[1].left);
  bar(now, l.compact ? 5 : 7, theme.dynamic, theme.loss);
}

function drawRoad(ctx: CanvasRenderingContext2D, l: Layout, top: number, theme: Theme): void {
  const right = l.compact ? l.width : l.text.left - 12;
  ctx.fillStyle = withAlpha(theme.border, 0.6);
  ctx.fillRect(0, top, right, l.lane);
  for (const metres of AXIS_TICKS.slice(1)) line(ctx, withAlpha(theme.muted, 0.35), 1, roadX(l, metres), top, roadX(l, metres), top + l.lane);
  line(ctx, theme.text, 2, l.x0, top, l.x0, top + l.lane);
}

/** Sağa giden arabanın yandan görünüşü; ön tamponu `front`tadır. */
function drawCar(ctx: CanvasRenderingContext2D, l: Layout, front: number, ground: number, theme: Theme): void {
  const { length, height } = l.car;
  const at = (along: number, up: number): [number, number] => [front - length * (1 - along), ground - height * up];
  shape(ctx, theme.muted, [at(0, 0.2), at(0, 0.58), at(0.14, 0.64), at(0.28, 1), at(0.6, 1), at(0.76, 0.64), at(0.97, 0.54), at(1, 0.2)]);
  shape(ctx, BACKDROP, [at(0.24, 0.66), at(0.32, 0.9), at(0.57, 0.9), at(0.69, 0.66)]);
  for (const along of [0.21, 0.79]) {
    const [x, y] = at(along, 0.2);
    ctx.fillStyle = BACKDROP;
    ctx.beginPath();
    ctx.arc(x, y, height * 0.24, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = theme.muted;
    ctx.beginPath();
    ctx.arc(x, y, height * 0.12, 0, 2 * Math.PI);
    ctx.fill();
  }
}

/** Sürat: tampondan öne giden ok ve yolda, sürat her 10 km/h düştüğünde bir çentik. */
function drawSpeed(ctx: CanvasRenderingContext2D, l: Layout, { band, now, notches, arrow }: Run, ground: number, theme: Theme): void {
  const bottom = band.base + l.lane - 3;
  for (const { x, passed } of notches) line(ctx, withAlpha(theme.text, passed ? 1 : 0.45), 1.5, x, bottom - (l.compact ? 7 : 8), x, bottom);
  if (arrow < 0.5) return;
  const [from, y] = [now.x + 3, ground - l.car.height * 0.42];
  const to = from + arrow;
  const head = Math.min(l.compact ? 7 : 10, arrow);
  if (arrow > head) line(ctx, theme.text, l.compact ? 2.5 : 3.5, from, y, to - head, y);
  shape(ctx, theme.text, [[to, y], [to - head, y - head * 0.6], [to - head, y + head * 0.6]]);
}

/** Üst şeritte şeritli bariyer; iki bantta da yerini gösteren kesikli çizgi. */
function drawObstacle(ctx: CanvasRenderingContext2D, l: Layout, x: number, ground: number, lowerTop: number, theme: Theme): void {
  ctx.setLineDash([4, 3]);
  line(ctx, theme.bad, 1.5, x, l.upper.base - 16, x, l.upper.base);
  line(ctx, theme.bad, 1.5, x, lowerTop, x, l.lower.base + l.lane);
  ctx.setLineDash([]);
  const [width, height] = l.compact ? [5, 18] : [8, 28];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? theme.bad : theme.text;
    ctx.fillRect(x + 1.5, ground - height + (i * height) / 4, width, height / 4);
  }
}

/** Sahnenin yazıları; alttaki engel yazısı çubukların en yükseğinin üstündedir. */
export function labelsOf(l: Layout, { params, q, locked }: Scene): Label[] {
  const { lower, obstacle } = sceneOf(l, params);
  return sceneLabels(l, { ...readings(q, locked), note: obstacleNote(q, locked), obstacle, noteTop: lower.band.base - lower.ramp[0].left });
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, theme: Theme): void {
  const { params, locked } = scene;
  const { upper, lower, obstacle } = sceneOf(l, params);
  /** Tekerleklerin değdiği yer, şeridin üst kenarından aşağıda */
  const wheels = l.lane - 12;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  for (const run of [upper, lower]) {
    drawRoad(ctx, l, run.band.base, theme);
    if (!locked) drawBars(ctx, l, run, theme);
  }
  drawObstacle(ctx, l, obstacle, l.upper.base + wheels, l.lower.base - (locked ? 16 : lower.ramp[0].left + 2), theme);
  for (const run of [upper, lower]) {
    const ground = run.band.base + wheels;
    if (!locked) drawSpeed(ctx, l, run, ground, theme);
    drawCar(ctx, l, run.now.x, ground, theme);
  }
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, energy: theme.dynamic, obstacle: theme.bad };
  ctx.textBaseline = 'middle';
  for (const item of labelsOf(l, scene)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = tones[item.tone];
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
