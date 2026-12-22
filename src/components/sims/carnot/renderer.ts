import type { CycleState } from '@/lib/physics/carnot';
import { FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { T_COLD, T_FULL, areas, barLength, entropyX, pistonY, tempY, type Layout, type Rect } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'in', text: 'Alınan ısı QH: 1-2 çizgisinin altındaki bütün alan' },
  { swatch: 'work', text: 'İş W: çevrimin içi' },
  { swatch: 'out', text: 'Atılan ısı QL: alttaki şerit' },
] as const;

type Point = readonly [x: number, y: number];

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, ...points: Point[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

/** Ucu (x, y)'de, (dx, dy) yönüne bakan dolu üçgen */
function head(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, dx: number, dy: number, size: number): void {
  ctx.fillStyle = color;
  path(ctx, [[x, y], [x - dx * size - dy * size * 0.6, y - dy * size - dx * size * 0.6], [x - dx * size + dy * size * 0.6, y - dy * size + dx * size * 0.6]]);
  ctx.closePath();
  ctx.fill();
}

const fill = (ctx: CanvasRenderingContext2D, color: string, r: Rect) => {
  ctx.fillStyle = color;
  ctx.fillRect(r.x, r.y, r.w, r.h);
};

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, state: CycleState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawCylinder(ctx, l, s, state, theme);
  const { plot } = l;
  const bottom = plot.y + plot.h;
  line(ctx, theme.muted, 1.5, [plot.x, plot.y - 8], [plot.x, bottom], [plot.x + plot.w, bottom]);
  if (s.texts) {
    drawCycle(ctx, l, s, state, theme);
    drawBars(ctx, l, s, theme);
  }
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, in: theme.dynamic, out: theme.staticColor, work: theme.elevation };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawCylinder(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, state: CycleState, theme: Theme): void {
  const { cx, half, base, stroke } = l.cylinder;
  const face = pistonY(l, state);
  const heat = (state.t - T_COLD) / (T_FULL - T_COLD);
  fill(ctx, mix(parseHex(theme.staticColor), parseHex(theme.dynamic), heat), { x: cx - half, y: face, w: 2 * half, h: base - face });
  // Piston ve kolu
  fill(ctx, theme.muted, { x: cx - half, y: face - 9, w: 2 * half, h: 9 });
  fill(ctx, theme.muted, { x: cx - 4, y: base - stroke - 21, w: 8, h: face - 9 - (base - stroke - 21) });
  line(ctx, theme.text, 3, [cx - half - 1.5, base - stroke - 9], [cx - half - 1.5, base + 1.5], [cx + half + 1.5, base + 1.5], [cx + half + 1.5, base - stroke - 9]);

  // Tabana değen blok: kaynak ya da yalıtım. Yalıtılmışken yan duvarlar da kaplıdır.
  const { block } = l;
  const isolated = s.step === 1 || s.step === 3;
  const color = s.step === 0 ? theme.dynamic : s.step === 2 ? theme.staticDeep : theme.muted;
  fill(ctx, withAlpha(color, isolated ? 0.35 : 0.85), block);
  if (isolated) for (const side of [-1, 1]) fill(ctx, withAlpha(theme.muted, 0.35), { x: side < 0 ? cx - half - 11 : cx + half + 3, y: base - stroke - 9, w: 8, h: stroke + 12 });
  else {
    const [from, to, dir, tone] = s.step === 0 ? [base + 4, base - 18, -1, theme.dynamic] : [base - 20, base + 2, 1, theme.staticPale];
    for (const dx of [-half * 0.55, half * 0.55]) {
      line(ctx, theme.text, 5, [cx + dx, from], [cx + dx, to - dir * 6]);
      head(ctx, theme.text, cx + dx, to + dir * 2, 0, dir, 11);
      line(ctx, tone, 2.5, [cx + dx, from], [cx + dx, to - dir * 6]);
      head(ctx, tone, cx + dx, to, 0, dir, 8);
    }
  }
}

function drawCycle(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, state: CycleState, theme: Theme): void {
  const { work, rejected } = areas(l, s);
  fill(ctx, withAlpha(theme.elevation, 0.4), work);
  fill(ctx, withAlpha(theme.staticColor, 0.4), rejected);
  const [x1, x2, hot, cold] = [work.x, work.x + work.w, work.y, rejected.y];
  ctx.setLineDash([3, 4]);
  line(ctx, theme.dynamic, 1, [l.plot.x, hot], [x1, hot]);
  line(ctx, theme.staticColor, 1, [l.plot.x, cold], [x1, cold]);
  line(ctx, theme.muted, 1, [x1, cold], [x1, rejected.y + rejected.h]);
  line(ctx, theme.muted, 1, [x2, cold], [x2, rejected.y + rejected.h]);
  ctx.setLineDash([]);
  line(ctx, theme.text, 2, [x2, hot], [x2, cold]);
  line(ctx, theme.text, 2, [x1, cold], [x1, hot]);
  line(ctx, theme.dynamic, 3, [x1, hot], [x2, hot]);
  line(ctx, theme.staticColor, 3, [x2, cold], [x1, cold]);
  // Yön: 1-2-3-4 saat yönünde. Yatay kenarların okları W ve QL yazılarının sağında ve solundadır.
  head(ctx, theme.dynamic, x1 + work.w * 0.74 + 4, hot, 1, 0, 8);
  head(ctx, theme.staticColor, x1 + work.w * 0.26 - 4, cold, -1, 0, 8);
  head(ctx, theme.text, x2, (hot + cold) / 2 + 4, 0, 1, 8);
  head(ctx, theme.text, x1, (hot + cold) / 2 - 4, 0, -1, 8);
  ctx.beginPath();
  ctx.arc(entropyX(l, state.s), tempY(l, state.t), 5.5, 0, Math.PI * 2);
  ctx.fillStyle = theme.text;
  ctx.fill();
  ctx.strokeStyle = theme.surface;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Üstte alınan ısı, altta onun iki parçası: aynı ölçekte, uç uca eşit boyda. */
function drawBars(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, y, h, gap } = l.bars;
  const second = y + h + gap;
  fill(ctx, theme.dynamic, { x, y, w: barLength(l, s.qh), h });
  fill(ctx, theme.elevation, { x, y: second, w: barLength(l, s.w), h });
  fill(ctx, theme.staticColor, { x: x + barLength(l, s.w), y: second, w: barLength(l, s.ql), h });
}
