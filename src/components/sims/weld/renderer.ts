import { COOLING, MELTING_T } from '@/lib/physics/weld';
import { tieUnits } from '@/lib/format';
import { FONT, haloText, mix, parseHex, withAlpha, type Box, type Theme } from '../shared/canvas';
import { ARROW, PAD, cometOf, quickness, sectionOf, stripX, topX, trailOf, type Layout, type Point } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'liquid', text: tieUnits(`${MELTING_T} °C'nin üstü: erimiş metal`) },
  { swatch: 'hot', text: tieUnits(`${COOLING.from} °C'nin üstü`) },
  { swatch: 'band', text: tieUnits(`${COOLING.from} ile ${COOLING.to} °C arası: boyu, soğuma süresi × kaynak hızı`) },
  { swatch: 'bead', text: 'Dikiş: eriyip katılaşan metal' },
  { swatch: 'haz', text: 'ITAB: rengi soğuma süresinden gelir, sertlik değeri değildir' },
] as const;

/** Çeliğin ve kor metalin renkleri: temanın terim renkleri değildir. */
export const STEEL = { fill: '#27314b', edge: '#5d6b8c' } as const;
export const GLOW = { liquid: '#fffbe8', hot: '#ffd84d' } as const;

/** ITAB'ın rengi: 0 yumuşak uç (mavi), 1 sert uç (pembe) */
const hardnessColor = (theme: Theme, quick: number): string => mix(parseHex(theme.staticColor), parseHex(theme.mark), quick);

/** Renk ölçeğinin basamak sayısı */
const STEPS = 48;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function area(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, edge?: string): void {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (!edge) return;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

const block = (ctx: CanvasRenderingContext2D, { left, right, top, bottom }: Box, fill: string): void => {
  ctx.fillStyle = fill;
  ctx.fillRect(left, top, right - left, bottom - top);
};

function plate(ctx: CanvasRenderingContext2D, box: Box): void {
  block(ctx, box, STEEL.fill);
  for (const y of [box.top, box.bottom]) line(ctx, STEEL.edge, 1.25, [[box.left, y], [box.right, y]]);
}

/** Uçları çentikli yatay ölçü çizgisi */
function measure(ctx: CanvasRenderingContext2D, color: string, left: number, right: number, y: number): void {
  line(ctx, color, 1.75, [[left, y], [right, y]]);
  for (const x of [left, right]) line(ctx, color, 1.75, [[x, y - 4], [x, y + 4]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const section = sectionOf(l, s.weld);
  plate(ctx, l.top.plate);
  plate(ctx, section.plate);
  if (s.locked) {
    drawArc(ctx, l);
    return [];
  }

  const quick = quickness(s.t85);
  const haz = hardnessColor(theme, quick);
  const trail = trailOf(l, s.weld);
  for (const strip of trail.haz) block(ctx, strip, haz);
  block(ctx, trail.bead, theme.loss);
  const comet = cometOf(l, s.weld);
  area(ctx, comet.band, theme.dynamic);
  area(ctx, comet.hot, GLOW.hot);
  area(ctx, comet.liquid, GLOW.liquid);
  drawArc(ctx, l);
  measure(ctx, theme.dynamic, topX(l, -s.behind.to), topX(l, -s.behind.from), l.top.span);

  const rim = withAlpha(theme.text, 0.7);
  area(ctx, section.haz, haz, rim);
  area(ctx, section.bead, theme.loss, rim);
  const { axis, scale, surface } = l.section;
  measure(ctx, theme.text, axis + s.bead * scale, axis + s.outer * scale, surface - 4);

  drawStrip(ctx, l, theme, quick);
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  // Kaynak yönü: ark sağa ilerler, kuyruk solda kalır.
  const [tip, y] = [l.width - PAD, l.top.title];
  line(ctx, theme.muted, 1.75, [[tip - ARROW, y], [tip, y]]);
  line(ctx, theme.muted, 1.75, [[tip - 5, y - 4], [tip, y], [tip - 5, y + 4]]);

  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, band: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Ark: parlak baş. Altındaki sıcaklık modelden okunmaz; boyu temsilîdir. */
function drawArc(ctx: CanvasRenderingContext2D, l: Layout): void {
  const { arc, axis, scale } = l.top;
  const r = Math.max(4, 2 * scale);
  for (const [radius, alpha] of [[2.4 * r, 0.22], [1.6 * r, 0.4], [r, 1]] as const) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(arc, axis, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Renk ölçeği: solda çabuk, sağda yavaş soğuyanın rengi; işaret bu durumdadır. */
function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme, quick: number): void {
  const { left, right, top, bottom } = l.strip;
  const step = (right - left) / STEPS;
  // Basamaklar bir piksel bindirilir: aralarından zemin görünmez.
  for (let i = 0; i < STEPS; i++) block(ctx, { left: left + i * step, right: Math.min(right, left + (i + 1) * step + 1), top, bottom }, hardnessColor(theme, 1 - (i + 0.5) / STEPS));
  const x = stripX(l, quick);
  area(ctx, [[x - 6, top - 9], [x + 6, top - 9], [x, top - 1]], theme.text);
  line(ctx, theme.text, 2, [[x, top], [x, bottom]]);
}
