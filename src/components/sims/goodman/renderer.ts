import { STEEL } from '@/lib/physics/goodman';
import { PARTS } from '@/lib/sim/goodman.sim';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  HEIGHT, STRESS, barX, ceilingLine, crestY, figureAt, halfWidth, heightY, overhead, place, stressX, wallLine, wave,
  type Figure, type Layout, type Pixel,
} from './geometry';
import { MARK, placeLabels, rayStops, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND: ReadonlyArray<{ swatch: string; text: string }> = [
  { swatch: 'mean', text: 'Ortalama: dalganın orta çizgisi, figürün durduğu yer' },
  { swatch: 'amplitude', text: 'Genlik: ortadan uca, figürün zıpladığı yükseklik' },
  { swatch: 'ceiling', text: 'Goodman tavanı' },
  { swatch: 'wall', text: 'Akma duvarı' },
  { swatch: 'ray', text: 'Işın: önce neye çarparsa geçerli emniyet odur' },
  { swatch: 'ghost', text: 'Soluk figür: sorudaki A parçası, gösteri boyunca' },
];

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
  ctx.setLineDash([]);
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawStrip(ctx, l, s, theme);
  drawAttic(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = {
    text: theme.text, muted: theme.muted, mean: theme.staticColor, amplitude: theme.dynamic, ceiling: theme.elevation, wall: theme.mark,
  };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
    // Emniyet satırının işareti, ışının o engele vardığı noktadakiyle aynıdır.
    if (label.id === 'fatigue') dot(ctx, theme.elevation, [label.x - MARK + 5, label.y], 4);
    if (label.id === 'yield') square(ctx, theme.mark, [label.x - MARK + 5, label.y]);
  }
  return labels;
}

function square(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel): void {
  ctx.fillStyle = color;
  ctx.fillRect(x - 4, y - 4, 8, 8);
}

/** Üstteki şerit: gerilme yatay eksende, zaman aşağı akar. */
function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { top, bottom } = l.strip;
  ctx.fillStyle = withAlpha(theme.muted, 0.07);
  ctx.fillRect(l.left, top, l.right - l.left, bottom - top);
  for (const t of STRESS.ticks) line(ctx, withAlpha(theme.muted, t === 0 ? 0.7 : 0.2), 1, [[stressX(l, t), top], [stressX(l, t), bottom + 4]]);
  if (s.texts) line(ctx, withAlpha(theme.mark, 0.8), 1.5, [[stressX(l, STEEL.yield), top], [stressX(l, STEEL.yield), bottom]], [4, 3]);
  if (s.ghost) line(ctx, withAlpha(theme.muted, 0.6), 1.5, wave(l, PARTS.A).map(({ at }) => at));

  const middle = stressX(l, s.params.mean);
  line(ctx, theme.staticColor, 2, [[middle, top], [middle, bottom]]);
  const points = wave(l, s.params);
  line(ctx, theme.text, 2, points.map(({ at }) => at));
  // Akma dayanımını aşan parçalar
  if (s.yields) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      if (Math.min(a.stress, b.stress) >= STEEL.yield) line(ctx, theme.bad, 3, [a.at, b.at]);
    }
  }
  const crest = crestY(l);
  arrow(ctx, theme.dynamic, [middle, crest], [stressX(l, s.params.mean + s.params.amplitude), crest]);
}

/** Uçlu ok; boyu ucundan kısaysa ucu küçülür. */
function arrow(ctx: CanvasRenderingContext2D, color: string, from: Pixel, to: Pixel): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 1) return;
  const head = Math.min(7, length);
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const base: Pixel = [to[0] - ux * head, to[1] - uy * head];
  line(ctx, color, 2.5, [from, base]);
  shape(ctx, color, [to, [base[0] - uy * head * 0.55, base[1] + ux * head * 0.55], [base[0] + uy * head * 0.55, base[1] - ux * head * 0.55]]);
}

function drawAttic(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { params } = s;
  const origin = place(l, { mean: 0, amplitude: 0 });
  const end = place(l, { mean: STEEL.ultimate, amplitude: 0 });
  const [roof, wall] = [ceilingLine(l, params.endurance), wallLine(l, params.endurance)];
  const figure = figureAt(l, params);
  // Yalnızca iki sınırın altında kalan yer aydınlıktır.
  if (s.texts) shape(ctx, withAlpha(theme.elevation, 0.13), [origin, roof.from, roof.corner, wall.foot]);
  for (const t of HEIGHT.ticks) line(ctx, withAlpha(theme.muted, 0.16), 1, [[origin[0], heightY(l, t)], [end[0], heightY(l, t)]]);
  for (const t of STRESS.ticks) if (t > 0) line(ctx, withAlpha(theme.muted, 0.5), 1, [[stressX(l, t), origin[1]], [stressX(l, t), origin[1] + 4]]);
  line(ctx, theme.muted, 1.5, [[origin[0], l.attic.top], origin]);
  line(ctx, theme.muted, 3, [origin, end]);

  if (s.texts) {
    // Dalganın orta çizgisi yukarıdan figüre iner; tavanın yazılan yüksekliği bu düşeydedir.
    line(ctx, withAlpha(theme.staticColor, 0.6), 1, [[figure.x, l.attic.top], [figure.x, figure.top]], [2, 4]);
    // Çatı katını sınırlayan parçalar kalın, ötekinin arkasında kalan uzantılar ince ve kesik.
    line(ctx, withAlpha(theme.elevation, 0.75), 1.5, [roof.corner, roof.to], [4, 4]);
    line(ctx, withAlpha(theme.mark, 0.75), 1.5, [wall.top, wall.corner], [4, 4]);
    line(ctx, theme.elevation, 5, [roof.from, roof.corner]);
    line(ctx, theme.mark, 5, [wall.corner, wall.foot]);
  }
  if (s.ghost) drawFigure(ctx, l, figureAt(l, PARTS.A), withAlpha(theme.muted, 0.75));

  // Ortalama zeminde yürünen yol, genlik zıplanan yüksekliktir.
  if (figure.x > origin[0]) line(ctx, theme.staticColor, 4, [origin, [figure.x, origin[1]]]);
  arrow(ctx, theme.dynamic, [barX(l, figure), origin[1]], [barX(l, figure), figure.top]);
  if (s.texts) drawRay(ctx, l, s, theme);
  drawFigure(ctx, l, figure, s.fatigues && s.texts ? theme.bad : theme.text);
}

/** Köşeden başa giden ışın: ilk engele dek düz, ondan sonra kesik; tavanın üstünde kalan parçası uyarı renginde. */
function drawRay(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { ceiling, wall, end } = rayStops(s);
  const first = wall && s.safety.yield < s.safety.fatigue ? wall : ceiling;
  const [origin, near, far] = [place(l, { mean: 0, amplitude: 0 }), place(l, first), place(l, end)];
  line(ctx, theme.text, 1.5, [origin, near]);
  if (end !== first) line(ctx, theme.text, 1.5, [near, far], [4, 4]);
  if (s.fatigues) line(ctx, theme.bad, 2.5, [near, place(l, s.params)]);
  dot(ctx, theme.elevation, place(l, ceiling), 5);
  if (wall) square(ctx, theme.mark, place(l, wall));
  // Tavanın figürün tam üstündeki yeri; figür tavanın içinden geçerken işaret gövdesine binerdi.
  const [x, y] = overhead(l, s.params);
  const figure = figureAt(l, s.params);
  if (y - 1 < figure.top || y - 13 > figure.top + figure.size) shape(ctx, theme.elevation, [[x, y - 3], [x - 5, y - 11], [x + 5, y - 11]]);
}

/** Zıplayan çöp adam: başının üstü `top`tadır; altında kalan boşluk zıplamanın izidir. */
function drawFigure(ctx: CanvasRenderingContext2D, l: Layout, f: Figure, color: string): void {
  const { x, top, size } = f;
  const at = (dx: number, down: number): Pixel => [x + dx * size, top + down * size];
  const half = halfWidth(f) / size;
  const stroke = Math.max(1, size * 0.09);
  const floor = l.attic.bottom - 2;
  // Zemindeki gölge ve ayakların altındaki iz
  line(ctx, color, 2, [[x - 0.3 * size, floor], [x + 0.3 * size, floor]]);
  if (floor - top - size > 8) for (const dx of [-0.16, 0.16]) line(ctx, color, 1, [at(dx, 1.12), [x + dx * size, floor - 4]], [2, 4]);
  dot(ctx, color, at(0, 0.17), 0.17 * size);
  line(ctx, color, stroke, [at(0, 0.3), at(0, 0.66)]);
  line(ctx, color, stroke, [at(-half, 0.22), at(-0.14, 0.46), at(0, 0.4), at(0.14, 0.46), at(half, 0.22)]);
  line(ctx, color, stroke, [at(-0.18, 1), at(-0.24, 0.8), at(0, 0.64), at(0.24, 0.8), at(0.18, 1)]);
}
