import { forest, type Point } from '@/lib/physics/dislocation';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { STRESS_AXIS, movingRope, place, restingRope, scaleBar, slipped, stressX, treeSize, type Layout, type Pixel } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'rope', text: 'İp: yürüyen dislokasyon; çizimin altından üstüne ilerler' },
  { swatch: 'slip', text: 'Boyalı yer: kaymış bölge; üstteki kat burada bir atom adımı ileride' },
  { swatch: 'tree', text: 'Ağaç: düzlemi delip geçen öbür dislokasyonlar' },
  { swatch: 'trace', text: 'İnce çizgi ve ok: geçen ipin izi' },
  { swatch: 'stress', text: 'Uygulanan gerilme' },
  { swatch: 'strength', text: 'Akma dayanımı: gerilme onu aşınca ip geçer' },
] as const;

/** Geçen ipin izleri ve son yeri, pencerenin üst kenarı [µm] */
const TRACES = [0.2, 0.4, 0.6, 0.8] as const;
const LAST = 0.99;

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawPlane(ctx, l, s, theme);
  if (!s.locked) drawBars(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, ink: BACKDROP, rope: theme.mark, stress: theme.dynamic, strength: theme.elevation };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Renkli çubuğun içindeki koyu yazının halesi olmaz: hale de koyudur.
    if (label.tone === 'ink') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Kayma düzlemi tepeden: kaymış bölge, ağaçlar, geçtiyse ipin izleri, ip ve ölçek çubuğu */
function drawPlane(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { pane } = l;
  const trees = forest(s.density, l.span);
  const front = LAST * s.sweep;
  const drawn = (points: readonly Point[]): Pixel[] => points.map((point) => place(l, point));
  const rope = s.passes ? movingRope(l, trees, s.density, front) : restingRope(l, trees, s.stress);
  ctx.save();
  ctx.beginPath();
  ctx.rect(pane.x, pane.y, pane.w, pane.h);
  ctx.clip();
  ctx.fillStyle = withAlpha(theme.muted, 0.05);
  ctx.fillRect(pane.x, pane.y, pane.w, pane.h);
  ctx.fillStyle = withAlpha(theme.mark, 0.24);
  path(ctx, slipped(l, rope));
  ctx.closePath();
  ctx.fill();

  const passed = s.passes ? TRACES.filter((at) => at < front - 0.04) : [];
  for (const at of passed) line(ctx, withAlpha(theme.mark, 0.4), 1.5, drawn(movingRope(l, trees, s.density, at)));
  const size = treeSize(l, s.density);
  ctx.fillStyle = theme.loss;
  for (const tree of trees) {
    const [x, y] = place(l, tree);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Oklar ipin ilerlediği yöne, yukarı bakar.
  for (const at of passed) {
    const [x, y] = place(l, [l.span / 2, at]);
    const arrow: Pixel[] = [[x - 8, y + 4], [x, y - 4], [x + 8, y + 4]];
    line(ctx, BACKDROP, 7, arrow);
    line(ctx, theme.mark, 3, arrow);
  }
  line(ctx, BACKDROP, 5, drawn(rope));
  line(ctx, theme.mark, 3, drawn(rope));
  ctx.restore();

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(pane.x, pane.y, pane.w, pane.h);
  const { box, bar } = scaleBar(l);
  ctx.fillStyle = withAlpha(BACKDROP, 0.85);
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.fillStyle = theme.text;
  ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
}

/** İki çubuk ortak eksendedir: gerilmeninki dayanımınkinden uzunsa ip geçer. */
function drawBars(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  for (const [bar, value, color] of [[l.stress, s.stress, theme.dynamic], [l.strength, s.strength, theme.elevation]] as const) {
    ctx.fillStyle = withAlpha(theme.muted, 0.14);
    ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
    ctx.fillStyle = color;
    ctx.fillRect(bar.x, bar.y, stressX(l, value) - bar.x, bar.h);
  }
  const foot = l.strength.y + l.strength.h;
  for (const t of STRESS_AXIS.ticks) line(ctx, theme.muted, 1, [[stressX(l, t), foot], [stressX(l, t), foot + 4]]);
}
