import type { PairKind, Vec } from '@/lib/physics/merchant';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { chipShape, circleGeometry, onScene, planeEnd, sceneArrows, toolShape, type Arrow, type ForceId, type Layout, type Point } from './geometry';
import { DEPTH_MARK, NAMES, phiArc, placeLabels, type Placed, type SceneState, type Tone } from './labels';

export { computeLayout, type Layout } from './geometry';
export type { SceneState } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'resultant', text: 'R: takımın talaşa uyguladığı kuvvet' },
  { swatch: 'tool', text: 'Fc kesme yönünde, Ft itme: ona dik' },
  { swatch: 'plane', text: 'Fs kayma düzlemi boyunca, Fn ona dik' },
  { swatch: 'face', text: 'F takım yüzü boyunca sürtünme, N ona dik' },
] as const;

const colorsOf = (theme: Theme): Record<Tone, string> => ({
  text: theme.text, muted: theme.muted, angle: theme.mark, tool: theme.staticColor, plane: theme.dynamic, face: theme.elevation,
});

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, ...points: readonly Point[]): void {
  path(ctx, points);
  ctx.stroke();
}

function area(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, stroke: string): void {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

/** Ok: gövde ve dolu uç; kısa okta uç küçülür. */
function arrow(ctx: CanvasRenderingContext2D, { from, to }: Arrow, color: string, width: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 0.5) return;
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const h = Math.min(8, length * 0.6);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  line(ctx, from, [to[0] - ux * h * 0.8, to[1] - uy * h * 0.8]);
  path(ctx, [
    to,
    [to[0] - ux * h - uy * h * 0.5, to[1] - uy * h + ux * h * 0.5],
    [to[0] - ux * h + uy * h * 0.5, to[1] - uy * h - ux * h * 0.5],
  ]);
  ctx.closePath();
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  const colors = colorsOf(theme);
  const forceColor = (id: ForceId) => colors[NAMES[id][1]];
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  ctx.save();
  ctx.beginPath();
  ctx.rect(l.scene.left, l.scene.top, l.scene.right - l.scene.left, l.scene.bottom - l.scene.top);
  ctx.clip();
  drawCutting(ctx, l, s, theme);
  if (!s.locked) for (const a of sceneArrows(l, s)) arrow(ctx, a, forceColor(a.id), a.id === 'resultant' ? 3 : 2.5);
  ctx.restore();

  ctx.strokeStyle = withAlpha(theme.border, 0.9);
  ctx.lineWidth = 1;
  if (l.compact) line(ctx, [0, l.pane.top], [l.width, l.pane.top]);
  else line(ctx, [l.pane.left, 0], [l.pane.left, l.height]);
  if (!s.locked) drawCircle(ctx, l, s, theme, forceColor);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `400 ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colors[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawCutting(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const p = (point: Vec) => onScene(l, point);
  const metal = withAlpha(theme.muted, 0.3);
  const edge = withAlpha(theme.text, 0.75);
  const end = planeEnd(s);
  ctx.lineWidth = 1.5;
  // İş parçası: kesilmemiş yüzey, kayma düzlemi, kesilmiş yüzey
  area(ctx, [[l.scene.left - 4, p([0, s.depth])[1]], p(end), l.tip, [l.scene.right + 4, l.tip[1]], [l.scene.right + 4, l.scene.bottom + 4], [l.scene.left - 4, l.scene.bottom + 4]], metal, edge);
  // Talaş ve dilimleri
  const chip = chipShape(s);
  area(ctx, chip.outline.map(p), withAlpha(theme.muted, 0.42), edge);
  ctx.strokeStyle = withAlpha(theme.text, 0.4);
  ctx.lineWidth = 1;
  for (const slice of chip.lamellae) line(ctx, ...slice.map(p));
  // Takım
  ctx.lineWidth = 1.5;
  area(ctx, toolShape(s.rake).map(p), theme.surface, edge);
  // Kesici kenarın yolu: kaldırılacak tabakanın altı; φ ondan ölçülür
  ctx.strokeStyle = withAlpha(theme.text, 0.55);
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  line(ctx, l.tip, [l.scene.left, l.tip[1]]);
  ctx.setLineDash([]);
  // t₀ ölçüsü: iki ucu kesikli yol ile yüzeyde
  const mark = l.scene.left + DEPTH_MARK;
  const surface = l.tip[1] - s.depth * l.mm;
  ctx.strokeStyle = withAlpha(theme.text, 0.75);
  line(ctx, [mark, l.tip[1]], [mark, surface]);
  for (const y of [l.tip[1], surface]) line(ctx, [mark - 3, y], [mark + 3, y]);
  // Kayma düzlemi
  ctx.strokeStyle = theme.dynamic;
  ctx.lineWidth = 1.5;
  line(ctx, l.tip, p(end));
  // φ yayı: kesme yönünden (sol) düzleme, saat yönünde
  ctx.strokeStyle = theme.mark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(l.tip[0], l.tip[1], phiArc(l, s), Math.PI, Math.PI + s.cut.phi);
  ctx.stroke();
}

function drawCircle(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, forceColor: (id: ForceId) => string): void {
  const g = circleGeometry(l, s);
  ctx.strokeStyle = withAlpha(theme.text, 0.6);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(l.center[0], l.center[1], g.r, 0, Math.PI * 2);
  ctx.stroke();
  // Dik açı işaretleri
  ctx.lineWidth = 1;
  ctx.strokeStyle = withAlpha(theme.text, 0.7);
  for (const kind of Object.keys(g.corners) as PairKind[]) {
    const [cx, cy] = g.corners[kind];
    const legs = [g.tail, g.tip].map(([x, y]) => ({ x: x - cx, y: y - cy, length: Math.hypot(x - cx, y - cy) }));
    const [a, b] = legs as [(typeof legs)[number], (typeof legs)[number]];
    const mark = Math.min(7, a.length * 0.3, b.length * 0.3);
    if (mark < 3) continue;
    const [ax, ay, bx, by] = [(a.x / a.length) * mark, (a.y / a.length) * mark, (b.x / b.length) * mark, (b.y / b.length) * mark];
    line(ctx, [cx + ax, cy + ay], [cx + ax + bx, cy + ay + by], [cx + bx, cy + by]);
  }
  for (const a of g.arrows) arrow(ctx, a, forceColor(a.id), a.id === 'resultant' ? 3.5 : 2.5);
}
