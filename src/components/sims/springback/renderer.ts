import { SHEETS, type SheetId } from '@/lib/physics/springback';
import { BACKDROP, FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { RING_END, TICK, arc, backArrow, dieBlock, holderBox, loadArrow, polar, sheetLine, thicknessOf, type Arrow, type Layout, type Point } from './geometry';
import { SAMPLE, placeLabels, rowY, type Placed, type RowId, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'steel', text: 'Çelik' },
  { swatch: 'strong', text: 'Yüksek dayanımlı çelik' },
  { swatch: 'aluminium', text: 'Alüminyum' },
  { swatch: 'stack', text: 'Üç sac üst üste: aynı kalıpta sırayla bükülürler' },
  { swatch: 'die', text: 'Kalıbın bükme açısı' },
] as const;

const colorsOf = (theme: Theme): Record<RowId, string> => ({ die: theme.text, steel: theme.staticColor, strong: theme.mark, aluminium: theme.dynamic });
/** Üst üste duran sacların çizgi parçası [px]: üç renk sırayla */
const STRIPE = 9;

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[], dash: number[] = [], offset = 0): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.lineDashOffset = offset;
  path(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

function area(ctx: CanvasRenderingContext2D, fill: string, points: readonly Point[]): void {
  path(ctx, points);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawArrow(ctx: CanvasRenderingContext2D, color: string, arrow: Arrow | null): void {
  if (!arrow) return;
  line(ctx, color, 2, arrow.shaft);
  area(ctx, color, arrow.head);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  const colors = colorsOf(theme);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawProtractor(ctx, l, theme);
  drawTool(ctx, l, s, theme);
  // Kalıbın açısı: sac geri döndükten sonra da yerinde kalan çizgi
  line(ctx, theme.text, 1.5, [l.apex, polar(l, s.die.angle, l.ring + 3)], [5, 4]);
  drawSheets(ctx, l, s, colors);
  drawArrow(ctx, theme.text, loadArrow(l, s));
  if (s.locked) return [];
  drawArrow(ctx, theme.text, backArrow(l, s));

  s.rows.forEach((row, i) => {
    const y = rowY(l, i);
    line(ctx, colors[row.id], row.id === 'die' ? 1.5 : 4, [[l.rows.left, y], [l.rows.left + SAMPLE, y]], row.id === 'die' ? [5, 4] : []);
  });
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { ...colors, text: theme.text, muted: theme.muted };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Kalıbın adı gövdesinin üstündedir: orada zemin rengi hale leke gibi durur.
    if (label.id === 'block') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawProtractor(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme): void {
  const faint = withAlpha(theme.muted, 0.45);
  line(ctx, faint, 1.25, arc(l, 0, RING_END, l.ring, 62));
  for (let degrees = 0; degrees <= 120; degrees += 10) {
    const long = degrees % 30 === 0;
    line(ctx, withAlpha(theme.muted, long ? 0.9 : 0.55), long ? 1.5 : 1, [polar(l, degrees, l.ring), polar(l, degrees, l.ring + (long ? TICK : 5))]);
  }
  // Düz sacın yönü: açının sıfırı
  line(ctx, withAlpha(theme.muted, 0.7), 1, [l.apex, polar(l, 0, l.ring)], [3, 4]);
}

function drawTool(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const shade = (t: number) => mix(parseHex(theme.muted), parseHex(BACKDROP), t);
  const block = dieBlock(l, s.die);
  area(ctx, shade(0.74), block);
  line(ctx, shade(0.4), 1.5, block.slice(0, -1));
  const { left, right, top, bottom } = holderBox(l, s.die);
  ctx.fillStyle = shade(0.58);
  ctx.fillRect(left, top, right - left, bottom - top);
}

function drawSheets(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, colors: Record<RowId, string>): void {
  const width = thicknessOf(l);
  const lines = Object.fromEntries(SHEETS.map((sheet) => [sheet, sheetLine(l, s.die, s.sheets[sheet])])) as Record<SheetId, Point[]>;
  const tip = (sheet: SheetId): Point => lines[sheet].at(-1)!;
  const [near, far] = [tip('steel'), tip('aluminium')];
  const stacked = Math.hypot(near[0] - far[0], near[1] - far[1]) < width;
  for (const [i, sheet] of [...SHEETS].reverse().entries()) {
    const color = colors[sheet];
    const stripes = (points: readonly Point[]) => line(ctx, color, width, points, [STRIPE, 2 * STRIPE], -i * STRIPE);
    if (stacked) stripes(lines[sheet]);
    else {
      // Yatay kol üç sacda da aynı yerdedir: orada üst üste kalırlar.
      stripes(lines.steel.slice(0, 2));
      line(ctx, color, width, [lines.steel[1]!, ...lines[sheet].slice(1)]);
      line(ctx, withAlpha(color, 0.8), 1, [tip(sheet), polar(l, s.sheets[sheet].angle, l.ring)]);
    }
  }
}
