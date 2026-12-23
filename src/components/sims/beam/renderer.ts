import { moment, reactions } from '@/lib/physics/beam';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  ARROW, COMB, atM, atV, atX, crossingOf, faceArc, faceArrow, headingOf, paintedOf, rollerOf, shearLine, type Layout, type Point,
} from './geometry';
import { MOMENT_TICKS, PEN, ROLLER, SHEAR_TICKS, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'plus', text: "Boyanan alan, V'nin artı bölümü" },
  { swatch: 'minus', text: "Boyanan alan, V'nin eksi bölümü" },
  { swatch: 'cut', text: 'Kesim; sağında kalan parça soluk' },
  { swatch: 'load', text: 'Yük; mavi oklar mesnet tepkileri' },
] as const;

/** Kirişin rengi: Serbest Cisim Diyagramı sayfasındaki kolunkidir. */
const WOOD = { fill: '#c9a26b', edge: '#6d5230' } as const;
/** Kesimin sağında kalan parçanın saydamlığı */
const FADED = 0.35;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Point[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

/** Ok ucu: `tip`e varan doğrultuda üçgen */
function head(ctx: CanvasRenderingContext2D, color: string, from: Point, tip: Point, size: number): Point {
  const length = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1;
  const [ux, uy] = [(tip[0] - from[0]) / length, (tip[1] - from[1]) / length];
  const neck: Point = [tip[0] - ux * size, tip[1] - uy * size];
  shape(ctx, color, [tip, [neck[0] - uy * size * 0.5, neck[1] + ux * size * 0.5], [neck[0] + uy * size * 0.5, neck[1] - ux * size * 0.5]]);
  return neck;
}

function arrow(ctx: CanvasRenderingContext2D, color: string, width: number, tail: Point, tip: Point, size = 9): void {
  const fit = Math.min(size, Math.hypot(tip[0] - tail[0], tip[1] - tail[1]) * 0.75);
  const neck = head(ctx, color, tail, tip, fit);
  line(ctx, color, width, [tail, neck]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const paint = { plus: theme.staticColor, minus: theme.mark };

  drawShear(ctx, l, s, theme, paint);
  if (!s.locked) drawMoment(ctx, l, s, theme, paint);
  else line(ctx, withAlpha(theme.muted, 0.6), 1.5, [[l.left, l.momentAxis], [l.right, l.momentAxis]]);
  drawBeam(ctx, l, s, theme);
  if (!s.locked) {
    drawCut(ctx, l, s, theme, paint, labels);
    drawPen(ctx, l, s, theme);
  }

  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, load: theme.dynamic, reaction: theme.staticColor, plus: theme.text, minus: theme.text };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    if (label.id.startsWith('sign')) ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

type Paint = Record<'plus' | 'minus', string>;

function drawShear(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, paint: Paint): void {
  for (const v of SHEAR_TICKS) line(ctx, withAlpha(theme.muted, v === 0 ? 0.6 : 0.16), v === 0 ? 1.5 : 1, [[l.left, atV(l, v)], [l.right, atV(l, v)]]);
  line(ctx, withAlpha(theme.text, s.locked ? 0.85 : 0.5), s.locked ? 2.5 : 1.5, shearLine(l, s.beam));
  if (s.locked) return;
  for (const { sign, area } of paintedOf(l, s.beam, s.x)) {
    shape(ctx, withAlpha(paint[sign], 0.45), area);
    line(ctx, paint[sign], 2.5, area.slice(1, 3));
  }
  // Rulo: boyayan kenar. Tekil yükün altında V'nin iki değerini birden kaplar.
  const { x, plus, minus } = rollerOf(l, s.beam, s.x);
  if (plus > 0) line(ctx, paint.plus, 2 * ROLLER, [[x, l.shearAxis], [x, l.shearAxis - plus]]);
  if (minus > 0) line(ctx, paint.minus, 2 * ROLLER, [[x, l.shearAxis], [x, l.shearAxis + minus]]);
}

function drawMoment(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, paint: Paint): void {
  for (const m of MOMENT_TICKS) line(ctx, withAlpha(theme.muted, m === 0 ? 0.6 : 0.16), m === 0 ? 1.5 : 1, [[l.left, atM(l, m)], [l.right, atM(l, m)]]);
  for (const { sign, curve } of paintedOf(l, s.beam, s.x)) {
    shape(ctx, withAlpha(paint[sign], 0.14), [[curve[0]![0], l.momentAxis], ...curve, [curve.at(-1)![0], l.momentAxis]]);
    line(ctx, paint[sign], 3, curve);
  }
  const crossing = crossingOf(l, s.beam, s.x);
  if (crossing) {
    ctx.setLineDash([2, 4]);
    line(ctx, theme.text, 1.25, [crossing.from, crossing.to]);
    ctx.setLineDash([]);
  }
}

/** Kalem: yüksekliği M, yönü V. */
function drawPen(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const heading = headingOf(l, s.beam, s.x);
  if (heading) arrow(ctx, theme.text, 2, ...heading, 8);
  ctx.beginPath();
  ctx.arc(atX(l, s.x), atM(l, moment(s.beam, s.x)), PEN, 0, Math.PI * 2);
  ctx.fillStyle = theme.text;
  ctx.fill();
  ctx.strokeStyle = BACKDROP;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawBeam(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { beam } = s;
  const { top, bottom, foot } = l.beam;
  const ends = [l.left - 6, l.right + 6] as const;
  const at = s.locked ? ends[1] : atX(l, s.x);
  const solid = (x: number) => s.locked || x <= s.x + 1e-9;
  const alpha = (on: boolean) => (ctx.globalAlpha = on ? 1 : FADED);

  // Mesnetler: solda sabit mafsal (üçgen), sağda kayar mesnet (makara). Tabanları taramalı zemindir.
  ctx.lineWidth = 1.5;
  for (const [x, roller] of [[l.left, false], [l.right, true]] as const) {
    alpha(s.locked || !roller);
    ctx.strokeStyle = theme.muted;
    ctx.fillStyle = theme.surface;
    ctx.beginPath();
    if (roller) ctx.arc(x, (bottom + foot - 4) / 2, (foot - 4 - bottom) / 2, 0, Math.PI * 2);
    else path(ctx, [[x, bottom], [x - 8, foot - 4], [x + 8, foot - 4], [x, bottom]]);
    ctx.fill();
    ctx.stroke();
    line(ctx, theme.muted, 1.5, [[x - 9, foot - 4], [x + 9, foot - 4]]);
    for (let dx = -8; dx <= 6; dx += 4) line(ctx, theme.muted, 1, [[x + dx + 3, foot - 4], [x + dx, foot]]);
  }

  // Kiriş: kesimin solu dolu, sağı soluk.
  for (const [from, to, on] of [[at, ends[1], false], [ends[0], at, true]] as const) {
    if (to - from < 0.5) continue;
    alpha(on);
    ctx.fillStyle = WOOD.fill;
    ctx.fillRect(from, top, to - from, bottom - top);
    ctx.strokeStyle = WOOD.edge;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(from, top, to - from, bottom - top);
  }

  if (beam.spread > 0) {
    const level = top - COMB;
    for (const [from, to, on] of [[l.left, Math.min(at, l.right), true], [Math.min(at, l.right), l.right, false]] as const) {
      if (to - from < 0.5) continue;
      alpha(on);
      line(ctx, theme.dynamic, 1.5, [[from, level], [to, level]]);
    }
    for (let i = 0; i <= beam.length * 2; i++) {
      alpha(solid(i / 2));
      arrow(ctx, theme.dynamic, 1.5, [atX(l, i / 2), level], [atX(l, i / 2), top - 1], 5);
    }
  }
  if (beam.point > 0) {
    // Kesim tam altındayken yük sağ parçadadır: yüzdeki V oku onun solundaki değeri çizer, sol parça dengede kalır.
    alpha(s.locked || beam.at < s.x - 1e-9);
    arrow(ctx, theme.dynamic, 3, [atX(l, beam.at), top - beam.point * ARROW], [atX(l, beam.at), top]);
  }
  // Tepkiler, yüklerle aynı ölçekte: ok mesnedin tabanına alttan basar.
  const { left, right } = reactions(beam);
  for (const [x, force, on] of [[l.left, left, true], [l.right, right, s.locked]] as const) {
    alpha(on);
    arrow(ctx, theme.staticColor, 3, [x, foot + 3 + force * ARROW], [x, foot + 3]);
  }
  ctx.globalAlpha = 1;
}

function drawCut(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, paint: Paint, labels: ReadonlyArray<Placed>): void {
  // Tek kesim çizgisi üç bandı keser; önüne çıkan yazının arkasında durur.
  const x = atX(l, s.x);
  const gaps = labels.filter(({ box }) => box.left - 3 < x && box.right + 3 > x).map(({ box }) => [box.top - 2, box.bottom + 2] as const).sort((a, b) => a[0] - b[0]);
  let from = l.beam.top - COMB - 3;
  const end = l.momentAxis + 5;
  ctx.setLineDash([6, 4]);
  for (const [top, bottom] of [...gaps, [end, end] as const]) {
    if (bottom <= from) continue;
    if (top > from) line(ctx, theme.warn, 1.75, [[x, from], [x, Math.min(top, end)]]);
    from = bottom;
  }
  ctx.setLineDash([]);

  // Kesimin sol yüzü: V oku ve M yayı, koyu kılıfla.
  const face = faceArrow(l, s.beam, s.x);
  if (face) {
    if (Math.abs(face.tip[1] - face.tail[1]) > 12) line(ctx, BACKDROP, 6, [face.tail, face.tip]);
    arrow(ctx, paint[face.tip[1] > face.tail[1] ? 'plus' : 'minus'], 3, face.tail, face.tip, 8);
  }
  if (moment(s.beam, s.x) > 1e-9) {
    const arc = faceArc(l, s.x);
    line(ctx, BACKDROP, 6, arc);
    line(ctx, theme.text, 2.5, arc.slice(0, -2));
    head(ctx, theme.text, arc.at(-3)!, arc.at(-1)!, 8);
  }
}
