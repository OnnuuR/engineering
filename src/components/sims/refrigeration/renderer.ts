import { ABSORBED, ROOM } from '@/lib/sim/refrigeration.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { CAR, FLOOR, SCALE, intakeArrow, outletArrow, tempY, workArrow, type BlockArrow, type Layout, type Pixel, type Span } from './geometry';
import { placeLabels, valveY, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'heat', text: `Dolaptan alınan ısı QL: hep ${ABSORBED}\u202fkJ` },
  { swatch: 'work', text: 'Kompresörün işi W' },
  { swatch: 'both', text: 'Mutfağa verilen ısı QH: iki şerit birlikte' },
  { swatch: 'cold', text: 'Akışkan (R-134a) dolaptan soğuk' },
  { swatch: 'hot', text: 'Akışkan mutfaktan sıcak' },
] as const;

function polygon(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, from: Pixel, to: Pixel): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(...from);
  ctx.lineTo(...to);
  ctx.stroke();
}

const bar = (ctx: CanvasRenderingContext2D, color: string, { left, right }: Span, from: number, to: number) => {
  ctx.fillStyle = color;
  ctx.fillRect(left, Math.min(from, to), right - left, Math.abs(to - from));
};

/** Blok ok tek parçadır; ilk köşesi ucudur. */
function block(ctx: CanvasRenderingContext2D, color: string, { left, right, from, neck, tip, base }: BlockArrow): void {
  polygon(ctx, color, [tip, [base.left, neck], [left, neck], [left, from], [right, from], [right, neck], [base.right, neck]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';
  line(ctx, theme.muted, 1.5, [l.axis.x, l.axis.top - 8], [l.axis.x, l.axis.bottom]);
  for (const t of SCALE.ticks) line(ctx, theme.muted, 1.5, [l.axis.x - 3, tempY(l, t)], [l.axis.x, tempY(l, t)]);
  const [cold, warm] = [tempY(l, ROOM.fridge), tempY(l, ROOM.kitchen)];
  bar(ctx, theme.muted, l.fridge, cold - FLOOR, cold);
  bar(ctx, theme.muted, l.kitchen, warm, warm + FLOOR);
  if (s.texts) drawCycle(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, heat: theme.staticColor, work: theme.elevation, ink: BACKDROP };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Okun içindeki simge koyudur ve açık renkli gövdenin üstünde durur: hale onu silerdi.
    if (label.tone === 'ink') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

function drawCycle(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const [low, high] = [tempY(l, s.tb), tempY(l, s.ty)];
  // Asansör boşluğu: alınan ısının yükü, akışkanla birlikte yukarı çıkar.
  const load = 0.5 * ABSORBED * l.perKilojoule;
  bar(ctx, withAlpha(theme.staticColor, 0.16), { left: l.shaftX - load, right: l.shaftX + load }, high, low);

  // Kısılma vanası: akışkan basıncını yitirip aşağı iner.
  const middle = valveY(l, s);
  line(ctx, theme.muted, 3, [l.valveX, high], [l.valveX, low - 7]);
  polygon(ctx, theme.muted, [[l.valveX, low], [l.valveX - 5, low - 9], [l.valveX + 5, low - 9]]);
  for (const side of [-1, 1]) polygon(ctx, theme.text, [[l.valveX, middle], [l.valveX - 7, middle + 10 * side], [l.valveX + 7, middle + 10 * side]]);

  block(ctx, theme.staticColor, intakeArrow(l, s));
  block(ctx, theme.elevation, workArrow(l, s));
  // Mutfağa dökülen ok: solda alınan ısı, sağında iş. Baş da aynı yerden ikiye ayrılır.
  const outlet = outletArrow(l, s);
  block(ctx, theme.staticColor, outlet);
  const { split, right, from, neck, tip, base } = outlet;
  const edge = neck + ((tip[1] - neck) * (base.right - split)) / (base.right - tip[0]);
  polygon(ctx, theme.elevation, [[split, edge], [split, from], [right, from], [right, neck], [base.right, neck]]);

  for (const [color, { left, right }, top] of [[theme.staticDeep, l.evaporator, low], [theme.dynamic, l.condenser, high - CAR]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(left, top, right - left, CAR, 4);
    ctx.fill();
  }
}
