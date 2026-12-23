import { tieUnits } from '@/lib/format';
import type { Vec } from '@/lib/physics/instantcenter';
import type { InstantcenterParams } from '@/lib/sim/instantcenter.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { exposureOf, lengthOf, momentOf, poseOf, type Instant, type Layout, type Pose, type Segment } from './geometry';
import { WEIGHT, fixedLabels, pointLabels, type Label, type Tone } from './labels';
import { speedTexts, statusLines } from './text';

/**
 * Yerde duran makinenin tek karesi: yol net, teker pozun anlarında üst üste çizilir. Aynı yere yığılan parça net
 * görünür, yayılan parça solar. Kendi boyunca kayan tel hızlı gitse de yayılmaz: sürati uçların izi gösterir. Üstüne C,
 * hıza dik doğrular ve hız okları konur. Kilitliyken teker tek bir anda, bulanıksız ve işaretsizdir.
 */
export const LEGEND = [
  {
    swatch: 'photo',
    text: tieUnits(
      "Teller ve uçları: 1/50 s'lik pozda taradıkları yer (teker yarıçapı 0,50 m). Kendi boyunca kayan tel hızlı gitse de net görünür; süratini ucunun izi gösterir",
    ),
  },
  { swatch: 'speed', text: 'Yere göre hız' },
  { swatch: 'profile', text: 'Kesikli: düşey çaptaki okların uçları' },
  { swatch: 'normal', text: 'Hıza dik doğru' },
  { swatch: 'center', text: 'C: ani dönme merkezi' },
] as const;

const colorOf = (tone: Tone, t: Theme): string => ({ speed: t.dynamic, center: t.mark, hub: t.text, spin: t.muted, state: t.text })[tone];

/** Duran parça pozun sonunda bu opaklığa varır. */
const FULL = 0.95;
/** Pozun `share` kadarını aynı yerde geçiren parçanın opaklığı */
const opacity = (share: number): number => 1 - (1 - FULL) ** share;
/** Anların her `step`'te biri; ilk ve son an içindedir (`INSTANTS` − 1 dörde bölünür). */
const every = (exposure: readonly Instant[], step: 2 | 4): Instant[] => exposure.filter((_, i) => i % step === 0);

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

function disc(ctx: CanvasRenderingContext2D, [x, y]: Vec, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** Uç, okun boyundan uzun olmaz; sıfır uzunluktaki ok çizilmez. */
function arrow(ctx: CanvasRenderingContext2D, item: Segment, width: number): void {
  const length = lengthOf(item);
  if (length < 0.5) return;
  const { from, to } = item;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const head = Math.min(3.2 * width, length);
  const wing = Math.min(1.7 * width, head);
  const neck: Vec = [to[0] - ux * head, to[1] - uy * head];
  ctx.lineWidth = width;
  if (length > head) polyline(ctx, [from, neck]);
  polygon(ctx, [to, [neck[0] - uy * wing, neck[1] + ux * wing], [neck[0] + uy * wing, neck[1] - ux * wing]]);
}

/** Yol makineye göre durur: çizgisi ve taramaları her karede nettir. */
function drawRoad(ctx: CanvasRenderingContext2D, l: Layout, t: Theme): void {
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  polyline(ctx, [[0, l.road + 1], [l.width, l.road + 1]]);
  ctx.strokeStyle = withAlpha(t.muted, 0.45);
  ctx.lineWidth = 1;
  const step = l.compact ? 12 : 16;
  for (let x = 4; x < l.width; x += step) polyline(ctx, [[x, l.road + 2], [x - step / 2, l.road + 2 + step / 2]]);
}

function drawRim(ctx: CanvasRenderingContext2D, l: Layout, { hub }: Instant, t: Theme): void {
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = l.compact ? 3 : 4;
  ctx.beginPath();
  ctx.arc(hub[0], hub[1], l.radius - ctx.lineWidth / 2, 0, 2 * Math.PI);
  ctx.stroke();
}

/** Teller tek tek boyanır: on altısı tek bir yol olunca tarayıcının boyaması dört kat uzar. */
function drawSpokes(ctx: CanvasRenderingContext2D, l: Layout, { spokes }: Instant, t: Theme): void {
  ctx.strokeStyle = t.text;
  ctx.lineWidth = l.compact ? 2.5 : 3.5;
  for (const spoke of spokes) polyline(ctx, spoke);
}

const tipSize = (l: Layout): number => (l.compact ? 6 : 8.5);

/** Makinenin gördüğü: çember ve teller pozun anlarında üst üste, tel uçları izleriyle. */
function drawPhoto(ctx: CanvasRenderingContext2D, l: Layout, exposure: readonly Instant[], t: Theme): void {
  // Çember yalnızca ileri kayar, uçların izi az bükülür: ikisine daha seyrek anlar yeter.
  const [rims, track] = [every(exposure, 2), every(exposure, 4)];
  ctx.save();
  ctx.globalAlpha = opacity(1 / rims.length);
  for (const instant of rims) drawRim(ctx, l, instant, t);
  ctx.globalAlpha = opacity(1 / exposure.length);
  for (const instant of exposure) drawSpokes(ctx, l, instant, t);
  // Uç, izinin her yerinde kendi boyunun izine oranı kadar süre durur: hızlı ucun izi uzun ve soluktur.
  ctx.lineCap = 'round';
  ctx.lineWidth = tipSize(l);
  exposure[0]!.spokes.forEach((_, i) => {
    const tips = track.map(({ spokes }) => spokes[i]![1]);
    const length = tips.slice(1).reduce((sum, to, k) => sum + lengthOf({ from: tips[k]!, to }), 0);
    ctx.globalAlpha = opacity(Math.min(1, ctx.lineWidth / length));
    polyline(ctx, tips);
  });
  ctx.restore();
}

/** Kapı kilitliyken: teker pozun ortasındaki tek anda, bulanıksız */
function drawStill(ctx: CanvasRenderingContext2D, l: Layout, moment: Instant, t: Theme): void {
  drawRim(ctx, l, moment, t);
  drawSpokes(ctx, l, moment, t);
  ctx.fillStyle = t.text;
  for (const [, tip] of moment.spokes) disc(ctx, tip, tipSize(l) / 2);
}

function drawMarks(ctx: CanvasRenderingContext2D, l: Layout, pose: Pose, t: Theme): void {
  const { arrows, normals, profile, spin, center, below, p } = pose;
  const wide = l.compact ? 3 : 4;
  if (spin.length > 0) {
    ctx.strokeStyle = t.muted;
    ctx.fillStyle = t.muted;
    ctx.lineWidth = 0.7 * wide;
    polyline(ctx, spin.slice(0, -1));
    arrow(ctx, { from: spin.at(-2)!, to: spin.at(-1)! }, 0.7 * wide);
  }
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 1.5;
  for (const { from, to } of normals) polyline(ctx, [from, to]);
  // Dik açı işareti: P'deki ok ile doğru arasında; ikisinden biri kısaysa çizilmez.
  const corner = l.compact ? 8 : 11;
  const [ray, speed] = [normals[1], arrows.p];
  const [rayLength, speedLength] = [lengthOf(ray), lengthOf(speed)];
  if (rayLength > 2 * corner && speedLength > 2 * corner) {
    const u: Vec = [((ray.to[0] - p[0]) / rayLength) * corner, ((ray.to[1] - p[1]) / rayLength) * corner];
    const w: Vec = [((speed.to[0] - p[0]) / speedLength) * corner, ((speed.to[1] - p[1]) / speedLength) * corner];
    polyline(ctx, [[p[0] + u[0], p[1] + u[1]], [p[0] + u[0] + w[0], p[1] + u[1] + w[1]], [p[0] + w[0], p[1] + w[1]]]);
  }
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = withAlpha(t.dynamic, 0.75);
  polyline(ctx, [profile.from, profile.to]);
  ctx.restore();
  ctx.strokeStyle = t.dynamic;
  ctx.fillStyle = t.dynamic;
  for (const item of [arrows.top, arrows.hub, arrows.bottom, arrows.p]) arrow(ctx, item, wide);
  for (const { from } of [arrows.top, arrows.hub, arrows.bottom]) disc(ctx, from, wide);
  ctx.strokeStyle = t.mark;
  ctx.fillStyle = t.mark;
  if (center) {
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(center[0], center[1], l.compact ? 7 : 9, 0, 2 * Math.PI);
    ctx.stroke();
    disc(ctx, center, 2.5);
  } else if (below) {
    // C çizimin altında: yerini ok, uzaklığını durum yazısı söyler.
    arrow(ctx, { from: [l.hub[0], l.floor - 20], to: [l.hub[0], l.floor - 2] }, 3);
  }
}

export interface Scene {
  params: InstantcenterParams;
  q: SimQuantities;
  locked: boolean;
  /** C, doğrular ve oklar çiziliyor mu; kapalıyken fotoğrafın üstünde yalnızca P noktası kalır */
  marked: boolean;
}

/** Sahnenin bütün yazıları; kilitliyken hiçbiri yoktur. */
export function sceneLabels(l: Layout, { params, q, locked, marked }: Scene): Label[] {
  if (locked) return [];
  const labels = [...fixedLabels(l, statusLines(params, q), speedTexts(q)), ...pointLabels(l, poseOf(l, params))];
  return marked ? labels : labels.filter(({ tone }) => tone === 'speed' || tone === 'state');
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, scene: Scene, theme: Theme): void {
  const { params, locked, marked } = scene;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawRoad(ctx, l, theme);
  if (locked) drawStill(ctx, l, momentOf(l, params, 0), theme);
  else {
    drawPhoto(ctx, l, exposureOf(l, params), theme);
    const pose = poseOf(l, params);
    if (marked) drawMarks(ctx, l, pose, theme);
    ctx.fillStyle = theme.dynamic;
    disc(ctx, pose.p, l.compact ? 5 : 6);
  }
  ctx.textBaseline = 'middle';
  for (const item of sceneLabels(l, scene)) {
    ctx.font = `${WEIGHT} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = colorOf(item.tone, theme);
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
