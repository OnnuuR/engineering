import { tieUnits } from '@/lib/format';
import { MATERIALS, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { START } from '@/lib/sim/fatigue.sim';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { ARROW, DECADES, FAINT, LINEAR_AXIS, SPARK, curve, lifeX, linearX, plotFuse, stressY, stripFuse, type Fuse, type Layout, type Pixel } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'now', text: 'Şimdiki fitil: ucu ömrü gösterir' },
  { swatch: 'first', text: tieUnits(`İlk fitil: çelik, ${START.amplitude} MPa`) },
  { swatch: 'curve', text: 'S-N eğrisi: fitillerin bittiği yer' },
  { swatch: 'other', text: 'İnce çizgiler öbür genliklerin fitilleri, noktalı eğri öbür malzeme' },
  { swatch: 'yield', text: 'Akma dayanımı σ_akma' },
  { swatch: 'arrow', text: 'Ok: fitil çizimin dışında sürer' },
] as const;

const OTHER: Readonly<Record<MaterialId, MaterialId>> = { steel: 'aluminium', aluminium: 'steel' };

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}

function dot(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function arrowHead(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, size: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + size, y);
  ctx.lineTo(x, y - size * 0.6);
  ctx.lineTo(x, y + size * 0.6);
  ctx.closePath();
  ctx.fill();
}

/** Fitil: ucunda kıvılcım (parça burada kırılır) ya da sağ kenardan çıkan ok (sonu çizimde yok) */
function drawFuse(ctx: CanvasRenderingContext2D, color: string, width: number, { y, from, to, leaves }: Fuse): void {
  line(ctx, color, width, [[from, y], [to, y]]);
  if (leaves) return arrowHead(ctx, color, to, y, ARROW);
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
    line(ctx, color, 1.5, [[to + 5.5 * dx, y + 5.5 * dy], [to + SPARK * dx, y + SPARK * dy]]);
  }
  dot(ctx, color, to, y, 4);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawPlot(ctx, l, s, theme);
  drawStrip(ctx, l, s, theme);

  const labels = placeLabels(l, s, START, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, first: theme.staticColor, now: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { plot } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  for (let p = DECADES.min + 1; p <= DECADES.max; p++) line(ctx, withAlpha(theme.muted, 0.16), 1, [[lifeX(l, 10 ** p), plot.y], [lifeX(l, 10 ** p), bottom]]);
  line(ctx, theme.muted, 1.5, [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  const first = plotFuse(l, START.material, START.amplitude);
  if (s.locked) return drawFuse(ctx, theme.staticColor, 3, first);

  line(ctx, withAlpha(theme.muted, 0.75), 1.5, curve(l, OTHER[s.material]), [2, 4]);
  const strength = stressY(l, MATERIALS[s.material].yield);
  line(ctx, theme.bad, 1.5, [[plot.x, strength], [right, strength]], [7, 4]);
  for (const amplitude of FAINT[s.material]) {
    const { y, from, to, leaves } = plotFuse(l, s.material, amplitude);
    line(ctx, withAlpha(theme.muted, 0.4), 1, [[from, y], [to, y]]);
    if (leaves) arrowHead(ctx, withAlpha(theme.muted, 0.6), to, y, 5);
  }
  line(ctx, theme.text, 2.5, curve(l, s.material));
  drawFuse(ctx, theme.staticColor, 3, first);
  drawFuse(ctx, theme.dynamic, 4, plotFuse(l, s.material, s.amplitude));
}

function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { strip } = l;
  line(ctx, theme.muted, 1.5, [[strip.x, strip.axis], [strip.x + strip.w, strip.axis]]);
  for (const t of LINEAR_AXIS.ticks) line(ctx, theme.muted, 1.5, [[linearX(l, t), strip.axis], [linearX(l, t), strip.axis + 4]]);
  drawFuse(ctx, theme.staticColor, 3, stripFuse(l, 'first', cyclesToFailure(START.material, START.amplitude)));
  if (!s.locked) drawFuse(ctx, theme.dynamic, 4, stripFuse(l, 'now', cyclesToFailure(s.material, s.amplitude)));
}
