import type { GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { dialScene, sideScene, type Arrow, type Layout, type Point } from './geometry';
import { sceneLabels, type Tone } from './labels';
import type { Phase } from './loop';
import { sceneTexts, type SwatchId } from './text';

/**
 * Çizim: solda ya da üstte yandan bakış, sağda ya da altta saat kadranı. Aynı büyüklük iki bakışta aynı renktedir.
 * Kapı kilitliyken yalnızca direk, mil ve dönen teker çizilir; H oku, dilim, kuvvetler ve değerler yoktur.
 */

/** Oklarla yazıların ortak rengi: açıklama listesindeki anahtarlar (`.swatch--…`) ve değer yazılarının tonları. */
const inkOf = (id: SwatchId | Tone, t: Theme): string =>
  ({ spin: t.mark, momentum: t.staticColor, push: t.dynamic, support: t.elevation, tick: t.text, text: t.text, muted: t.muted })[id];

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number): void {
  trace(ctx, points);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

/**
 * Düz ya da eğri ok: son nokta ucudur. Uç, okun boyunun yarısından uzun olmaz; gövde ucun başladığı yerde biter.
 * Ucun ilk köşesi okun vardığı yerdir.
 */
function arrow(ctx: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number): void {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  if (total < 1) return;
  const head = Math.min(2.7 * width, total * 0.55);
  // Uçtan geriye `head` kadar yürü: ucun tabanının ortası
  let left = head;
  let index = points.length - 1;
  let neck = points[index]!;
  while (index > 0) {
    const previous = points[index - 1]!;
    const step = Math.hypot(neck[0] - previous[0], neck[1] - previous[1]);
    if (step >= left) {
      neck = [neck[0] + ((previous[0] - neck[0]) * left) / step, neck[1] + ((previous[1] - neck[1]) * left) / step];
      break;
    }
    left -= step;
    neck = previous;
    index -= 1;
  }
  const tip = points.at(-1)!;
  const span = Math.hypot(tip[0] - neck[0], tip[1] - neck[1]);
  const [ux, uy] = [(tip[0] - neck[0]) / span, (tip[1] - neck[1]) / span];
  const wing = Math.min(1.6 * width, head);
  line(ctx, [...points.slice(0, index), neck], color, width);
  trace(ctx, [tip, [neck[0] - uy * wing, neck[1] + ux * wing], [neck[0] + uy * wing, neck[1] - ux * wing]]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

const straight = ({ from, to }: Arrow): Point[] => [from, to];

interface Scene {
  params: GyroscopeParams;
  q: SimQuantities;
  phase: Phase;
  locked: boolean;
}

function drawSide(ctx: CanvasRenderingContext2D, l: Layout, { params, phase, locked }: Scene, t: Theme): void {
  const s = sideScene(l, params, phase);
  const { x, y, floor } = l.side;
  const wide = l.compact ? 1 : 1.4;
  const wheel = (part: 'behind' | 'front') => {
    for (const points of s.spokes[part]) line(ctx, points, withAlpha(t.muted, 0.55), 1.2 * wide);
    // Yuvarlak uç: çemberin arkadaki ve öndeki parçaları birleştikleri yerde boşluk bırakmaz.
    ctx.lineCap = 'round';
    for (const points of s.rim[part]) line(ctx, points, t.muted, 4.5 * wide);
    ctx.lineCap = 'butt';
  };
  wheel('behind');
  // Direk ve tabanı: tekerin altı boştur.
  ctx.fillStyle = t.border;
  ctx.fillRect(x - 3 * wide, y, 6 * wide, floor - y);
  ctx.fillRect(x - 26 * wide, floor, 52 * wide, 5 * wide);
  line(ctx, straight(s.axle), t.loss, 4 * wide);
  ctx.fillStyle = t.text;
  ctx.beginPath();
  ctx.arc(x, y, 4.5 * wide, 0, 2 * Math.PI);
  ctx.fill();
  wheel('front');
  arrow(ctx, s.spin, inkOf('spin', t), 3 * wide);
  if (locked) return;
  arrow(ctx, straight(s.support), inkOf('support', t), 3.4 * wide);
  arrow(ctx, straight(s.weight), inkOf('push', t), 3.4 * wide);
  arrow(ctx, straight(s.momentum), inkOf('momentum', t), 4 * wide);
}

function drawDial(ctx: CanvasRenderingContext2D, l: Layout, { params, phase, locked }: Scene, t: Theme): void {
  const d = dialScene(l, params, phase);
  const { x, y } = l.dial;
  const wide = l.compact ? 1 : 1.25;
  if (!locked) {
    trace(ctx, d.wedge);
    ctx.closePath();
    ctx.fillStyle = withAlpha(inkOf('momentum', t), 0.24);
    ctx.fill();
    ctx.strokeStyle = withAlpha(t.muted, 0.4);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, d.radius, 0, 2 * Math.PI);
    ctx.stroke();
    for (const tick of d.ticks) line(ctx, straight(tick), inkOf('tick', t), 1.6 * wide);
  }
  // Üstten teker ince bir çubuktur; H okunun altında kalır.
  line(ctx, straight(d.axle), t.loss, 4 * wide);
  ctx.save();
  ctx.lineCap = 'round';
  line(ctx, straight(d.wheel), withAlpha(t.muted, 0.5), 5 * wide);
  ctx.restore();
  if (!locked) {
    for (const edge of d.edges) line(ctx, straight(edge), withAlpha(inkOf('momentum', t), 0.7), 1.5 * wide);
    arrow(ctx, d.push, inkOf('push', t), 4 * wide);
    if (d.moment) arrow(ctx, straight(d.moment), inkOf('push', t), 3 * wide);
    arrow(ctx, straight(d.hand), inkOf('momentum', t), 4 * wide);
  }
  ctx.fillStyle = t.text;
  ctx.beginPath();
  ctx.arc(x, y, 4 * wide, 0, 2 * Math.PI);
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, theme: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const { box } = l.dial;
  line(ctx, l.compact ? [[0, box.y], [l.width, box.y]] : [[box.x, 0], [box.x, l.height]], theme.border, 1);
  drawSide(ctx, l, scene, theme);
  drawDial(ctx, l, scene, theme);
  ctx.textBaseline = 'middle';
  for (const item of sceneLabels(l, scene.params, sceneTexts(scene.q), scene.locked)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = inkOf(item.tone, theme);
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
