import { FONT, haloText, withAlpha, type Box, type Theme } from '../shared/canvas';
import { castingOf, cutOf, hollowsOf, liquidOf, minuteX, outlines, ragged, type Hollow, type Layout, type Point } from './geometry';
import { MINUTES, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'liquid', text: 'Sıvı metal' },
  { swatch: 'solid', text: 'Katılaşan metal' },
  { swatch: 'hollow', text: 'Çekme boşluğu: hangi parçada olduğu modelden; boyu ve biçimi temsilîdir' },
  { swatch: 'unsure', text: 'Kesik kenarlı boşluk: modül oranı 1 ile 1,2 arasında, yeri kesin değil' },
  { swatch: 'time', text: 'Geçen süre' },
] as const;

/** Kum kalıp ve boşluğun içi: temanın rengi değil, malzemenin rengidir. */
const SAND = { fill: '#2a2317', light: '#6e5d42', dark: '#14110a' } as const;
export const HOLLOW = '#04060b';

function path(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Point[], dash: number[] = []): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  path(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}

function shape(ctx: CanvasRenderingContext2D, fill: string | null, edge: string, width: number, points: readonly Point[], dash: number[] = []): void {
  path(ctx, points);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.strokeStyle = edge;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawSand(ctx, l.mould);

  const whole = castingOf(l, s.t, s.d);
  if (s.locked) {
    for (const points of outlines({ ...whole, neck: null })) shape(ctx, theme.dynamic, withAlpha(theme.text, 0.5), 1.25, points);
    return [];
  }
  for (const points of outlines(whole)) shape(ctx, theme.loss, withAlpha(theme.text, 0.75), 1.5, points);
  for (const points of outlines(liquidOf(l, s))) shape(ctx, theme.dynamic, '#ffd7a8', 1, points);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  drawHollows(ctx, l, s, theme);
  const cut = cutOf(l, s);
  if (cut) line(ctx, theme.text, 1.75, cut, [5, 4]);
  drawBars(ctx, l, s, theme);

  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, bad: theme.bad };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Kum: rastgele değil, hep aynı sıradan gelen taneler. */
function drawSand(ctx: CanvasRenderingContext2D, { left, top, right, bottom }: Box): void {
  ctx.fillStyle = SAND.fill;
  ctx.fillRect(left, top, right - left, bottom - top);
  let seed = 7;
  const next = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const grains = Math.round(((right - left) * (bottom - top)) / 330);
  for (const color of [SAND.dark, SAND.light]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < grains; i++) {
      const size = 1 + 1.1 * next();
      ctx.rect(left + next() * (right - left - 2), top + next() * (bottom - top - 2), size, size);
    }
    ctx.fill();
  }
}

/** Boşluğun görünüşü: levhadaysa parça bozuktur (kırmızı kenar); besleyicideyse zararsızdır; yeri kesin değilse içi boş ve kesiktir. */
function hollowStyle({ piece, sure }: Hollow, theme: Theme): { fill: string | null; edge: string; width: number; dash: number[] } {
  if (!sure) return { fill: null, edge: theme.text, width: 1.75, dash: [4, 3] };
  return { fill: HOLLOW, edge: piece === 'plate' ? theme.bad : theme.text, width: 2, dash: [] };
}

function drawHollows(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  for (const hollow of hollowsOf(l, s)) {
    const { fill, edge, width, dash } = hollowStyle(hollow, theme);
    shape(ctx, fill, edge, width, ragged(hollow), dash);
    // Levhadaki boşluğun adı levhanın altındadır: ince bir çizgi ikisini bağlar.
    if (hollow.piece === 'plate') line(ctx, edge, 1, [[hollow.x, hollow.y + hollow.ry], [hollow.x, l.floor + 4]]);
  }
}

/** Süre çubukları kesitle aynı renktedir: geçen süreye kadar katı, kalanı sıvı. Boşluğun eşi, uzun çubuğun bittiği yerdedir. */
function drawBars(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { left, right, thick, axis } = l.bars;
  line(ctx, withAlpha(theme.muted, 0.6), 1.25, [[left, axis], [right, axis]]);
  for (const minute of MINUTES) line(ctx, withAlpha(theme.muted, 0.6), 1.25, [[minuteX(l, minute), axis], [minuteX(l, minute), axis + 4]]);

  const pieces = (['riser', 'plate'] as const).filter((piece) => piece === 'plate' || s.d > 0);
  const now = minuteX(l, s.time);
  for (const piece of pieces) {
    const { top } = l.bars[piece];
    const end = minuteX(l, s.minutes[piece]);
    const front = s.solid[piece] >= 1 ? end : Math.min(now, end);
    for (const [from, to, color] of [[left, front, theme.loss], [front, end, theme.dynamic]] as const) {
      if (to - from < 0.01) continue;
      ctx.fillStyle = color;
      ctx.fillRect(from, top, to - from, thick);
    }
  }
  for (const hollow of hollowsOf(l, s)) {
    const { fill, edge, width, dash } = hollowStyle(hollow, theme);
    const r = thick / 2 - 0.5;
    shape(ctx, fill, edge, width, ragged({ ...hollow, x: minuteX(l, s.minutes[hollow.piece]), y: l.bars[hollow.piece].top + thick / 2, rx: r, ry: r }), dash);
  }
  // Geçen süre: başlıkları kesmesin diye her çubukta ayrı bir parça.
  for (const piece of pieces) line(ctx, theme.warn, 2, [[now, l.bars[piece].top - 3], [now, piece === 'plate' ? axis + 4 : l.bars.riser.top + thick + 3]]);
}
