import { STRING_HEIGHT, TARGET_HEIGHT } from '@/lib/sim/secondorder.sim';
import { SETTLE_BAND } from '@/lib/physics/secondorder';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { GHOST_OMEGA, HEIGHT_AXIS, capsOf, heightY, peakOf, settlingX, traceOf, type Layout, type Pixel } from './geometry';
import { placeLabels, type Placed, type SceneState, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Pembe hedef ve ondan sapma, turuncu süre:
 * dersin öbür sayfalarıyla aynı. Kırmızı yalnızca ipin ve izin onun üstünde kalan parçasınındır.
 */
export const LEGEND = [
  { swatch: 'trace', text: "Drone'un izi" },
  { swatch: 'over', text: "İp ve izin ipi geçen parçası (ip drone'u durdurmaz)" },
  { swatch: 'target', text: 'Hedef, ±%2 bandı ve aşım' },
  { swatch: 'settling', text: 'Oturma süresinin bayrağı' },
  { swatch: 'ghost', text: 'Aynı ζ, ωₙ = 1\u202frad/s' },
] as const;

/** Tepe noktasının yarıçapı [px]: ζ = 0,5'te tepe ipin telefonda 5 px altındadır, nokta ipe değmez. */
const PEAK_DOT = 3.5;

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[], points: readonly Pixel[]): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  const { plot } = l;
  const bottom = plot.y + plot.h;
  const right = plot.x + plot.w;
  const target = heightY(l, TARGET_HEIGHT);
  const string = heightY(l, STRING_HEIGHT);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  for (const m of HEIGHT_AXIS.ticks.slice(1)) line(ctx, withAlpha(theme.muted, 0.18), 1, [], [[plot.x, heightY(l, m)], [right, heightY(l, m)]]);
  line(ctx, theme.muted, 1.5, [], [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  const band = SETTLE_BAND * (bottom - target);
  ctx.fillStyle = withAlpha(theme.mark, 0.22);
  ctx.fillRect(plot.x, target - band, plot.w, 2 * band);
  line(ctx, theme.mark, 2, [6, 5], [[plot.x, target], [right, target]]);
  if (!s.locked) drawGhost(ctx, l, s, theme);
  line(ctx, theme.bad, 1.5, [], [[plot.x, string], [l.width, string]]);
  if (s.locked) drawDrone(ctx, l, [plot.x + l.drone.half + 4, bottom - l.drone.tall], theme);
  else drawFlight(ctx, l, s, theme);
  ctx.setLineDash([]);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, target: theme.mark, string: theme.bad, settling: theme.dynamic };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Aynı ζ ile açılıştaki tempo: soluk iz, tepesi ve iki tepeyi birleştiren yatay kılavuz */
function drawGhost(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  if (s.omega === GHOST_OMEGA) return;
  const slow = { zeta: s.zeta, omega: GHOST_OMEGA };
  line(ctx, withAlpha(theme.text, 0.45), 2, [], traceOf(l, slow));
  const [here, there] = [peakOf(l, s), peakOf(l, slow)];
  if (!here || !there) return;
  line(ctx, theme.muted, 1, [2, 4], [here, there]);
  disc(ctx, theme.muted, there, 3);
}

function drawFlight(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const target = heightY(l, TARGET_HEIGHT);
  const string = heightY(l, STRING_HEIGHT);
  const trace = traceOf(l, s);

  // Oturma bayrağı: direği zaman ekseninden hedefe çıkar; iz o andan sonra bandın içindedir.
  const flag = settlingX(l, s);
  if (flag !== null) {
    line(ctx, theme.dynamic, 2, [], [[flag, l.plot.y + l.plot.h], [flag, target]]);
    shape(ctx, theme.dynamic, [[flag, target + 6], [flag + 10, target + 11.5], [flag, target + 17]]);
  }

  line(ctx, theme.text, 3, [], trace);
  for (const cap of capsOf(l, trace)) {
    shape(ctx, withAlpha(theme.bad, 0.35), [...cap, [cap.at(-1)![0], string]]);
    line(ctx, theme.bad, 3.5, [], cap);
  }
  // Aşım, ipten değil hedeften tepeye ölçülür.
  const peak = peakOf(l, s);
  if (peak) {
    line(ctx, theme.mark, 3, [], [[peak[0], target], peak]);
    disc(ctx, BACKDROP, peak, PEAK_DOT + 1);
    disc(ctx, theme.mark, peak, PEAK_DOT);
  }
  drawDrone(ctx, l, trace.at(-1)!, theme);
}

/** Yandan görünen drone: gövde, kollar, iki pervane ve ayaklar; ortası verilen noktadadır. */
function drawDrone(ctx: CanvasRenderingContext2D, l: Layout, [x, y]: Pixel, theme: Theme): void {
  const { half, tall } = l.drone;
  const arm = half - 5;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(x - half, y - tall, 2 * half, 2 * tall - 1);
  line(ctx, theme.muted, 1.5, [], [[x - 5, y + 2], [x - 6, y + tall]]);
  line(ctx, theme.muted, 1.5, [], [[x + 5, y + 2], [x + 6, y + tall]]);
  line(ctx, theme.text, 2, [], [[x - arm, y - 1], [x + arm, y - 1]]);
  for (const side of [-1, 1]) {
    line(ctx, theme.text, 1.5, [], [[x + side * arm, y - 1], [x + side * arm, y - tall + 1]]);
    line(ctx, theme.muted, 1.5, [], [[x + side * arm - 5, y - tall + 1], [x + side * arm + 5, y - tall + 1]]);
  }
  ctx.fillStyle = theme.text;
  ctx.fillRect(x - 6, y - 2, 12, 5);
}
