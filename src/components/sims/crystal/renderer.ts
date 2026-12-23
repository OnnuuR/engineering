import { ballsIn, isClosePacked, letterAt, openingsIn, type Letter } from '@/lib/physics/crystal';
import { BACKDROP, FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { CELL_BALL, cellDrawing, sideColumns, sidePlace, topFrame, topPlace, type Layout, type Pixel } from './geometry';
import { ROW, placeLabels, rowVerdict, type Placed, type Scene, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts`, `labels.ts` ve `physics/crystal.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'light', text: 'Işık noktası: alttan üste açık kalan yol' },
  { swatch: 'a', text: 'A katı' },
  { swatch: 'b', text: 'B katı' },
  { swatch: 'c', text: 'C katı (yalnızca YMK)' },
  { swatch: 'line', text: "Düz çizgi: yandan görünen sıkı kat (YMK'de dört yönün en çok ikisi), kayma yolu" },
  { swatch: 'zigzag', text: 'Zikzak: sıkı kat değil' },
] as const;

/** Masanın ışığı; hiçbir terimin rengi değildir. */
export const LIGHT = '#fff3c9';

export const letterColors = (theme: Theme): Record<Letter, string> => ({ A: theme.loss, B: theme.elevation, C: theme.mark });
/** Katın rengi, `shade` kadar karartılmış */
const shaded = (theme: Theme, letter: Letter, shade: number): string => mix(parseHex(letterColors(theme)[letter]), parseHex(BACKDROP), shade);
/** Tepeden görünüşte üstünü `covers` katın örttüğü bilyenin rengi: alttan aydınlanan masada en üst kat da biraz loştur. */
const tableColor = (theme: Theme, letter: Letter, covers: number): string => shaded(theme, letter, covers === 0 ? 0.22 : Math.min(0.7, 0.42 + 0.14 * covers));

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/** Bilye: koyu kenar, düz renk, üst solda parlaklık. Kenar yarıçapın içindedir; ışığın geçtiği alan küçülmez. */
function ball(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number, shiny: boolean): void {
  disc(ctx, mix(parseHex(BACKDROP), [0, 0, 0], 0.2), [x, y], radius);
  disc(ctx, color, [x, y], radius * 0.94);
  if (shiny) disc(ctx, 'rgb(255 255 255 / 0.2)', [x - radius * 0.3, y - radius * 0.32], radius * 0.3);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawTable(ctx, l, s, theme);
  drawSide(ctx, l, s, theme);
  if (l.cell) drawCell(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, ink: BACKDROP, ...letterColors(theme) };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    // Bilyenin üstündeki koyu harfin arkasına koyu hale konmaz.
    if (label.tone === 'ink') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Işık masası tepeden: cam bütünüyle parlaktır, bilyeler örttükçe kararır; açık kalan yerler hesaplanmaz, görünür. */
function drawTable(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, theme: Theme): void {
  const { top } = l;
  const frame = topFrame(l);
  ctx.save();
  ctx.beginPath();
  ctx.rect(top.x, top.y, top.w, top.h);
  ctx.clip();
  ctx.fillStyle = LIGHT;
  ctx.fillRect(top.x, top.y, top.w, top.h);
  for (let k = 0; k < s.layers; k++) {
    const letter = letterAt(s.structure, k);
    const covers = s.layers - 1 - k;
    const color = tableColor(theme, letter, covers);
    for (const centre of ballsIn(s.structure, letter, frame)) ball(ctx, color, topPlace(l, centre), top.r, covers === 0);
  }
  // Açık yolun çevresine taşan parıltı: noktanın kendisi masanın ışığıdır.
  if (s.layers > 1)
    for (const opening of openingsIn(s.structure, s.layers, frame)) {
      const at = topPlace(l, opening);
      disc(ctx, withAlpha(LIGHT, 0.12), at, top.r * 0.7);
      disc(ctx, withAlpha(LIGHT, 0.2), at, top.r * 0.46);
      disc(ctx, withAlpha(LIGHT, 0.45), at, top.r * 0.27);
    }
  ctx.restore();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(top.x, top.y, top.w, top.h);
}

/** Aynı yığın yandan, bir bilye sırası boyunca: camın üstünde katlar, aralarından çıkan ışınlar, sıkı katların çizgileri. */
function drawSide(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, theme: Theme): void {
  const { side } = l;
  const columns = sideColumns(l, s.structure);
  ctx.fillStyle = LIGHT;
  ctx.fillRect(side.left, side.base, side.right - side.left, 5);
  drawRays(ctx, l, s, columns);
  for (let k = 0; k < s.layers; k++) {
    const color = shaded(theme, letterAt(s.structure, k), 0);
    // Komşu sütunlar bir bilye yarıçapı öndedir ya da arkadadır: tek numaralılar arkada kalır.
    for (const parity of [1, 0]) for (let i = parity; i < columns; i += 2) ball(ctx, color, sidePlace(l, s.structure, k, i), side.r, true);
  }
  drawGuides(ctx, l, s, columns, theme);
}

/** Tepedeki ışık noktalarının ışınları: bilyelerin arkasından gelir, en üst katın üstünde söner. */
function drawRays(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, columns: number): void {
  const { left, right, base, r } = l.side;
  const [from, y] = sidePlace(l, s.structure, s.layers - 1, 0);
  const [to] = sidePlace(l, s.structure, s.layers - 1, columns - 1);
  const crest = y - r * 2.1;
  const glow = ctx.createLinearGradient(0, crest, 0, y);
  glow.addColorStop(0, withAlpha(LIGHT, 0));
  glow.addColorStop(0.7, withAlpha(LIGHT, 0.95));
  ctx.fillStyle = glow;
  const openings = openingsIn(s.structure, s.layers, { left: 0, right: (right - left) / r, top: -2, bottom: 2 });
  const xs = new Set(openings.map(([x]) => Math.round((left + (1 + x) * r) * 1e3) / 1e3));
  for (const x of xs) if (x > from && x < to) ctx.fillRect(x - r * 0.155, crest, r * 0.31, base - crest);
}

/** Yandan görünen sıkı katlar düz çizgidir: en alttaki kat ve YMK'nin eğik sırası. SPH'nin eğik sırası kırılır. */
function drawGuides(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, columns: number, theme: Theme): void {
  if (!isClosePacked(s.structure)) return;
  const at = (layer: number, column: number) => sidePlace(l, s.structure, layer, column);
  const reach = l.side.r * 0.9;
  const straight = ([x1, y1]: Pixel, [x2, y2]: Pixel) => {
    const size = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = [((x2 - x1) / size) * reach, ((y2 - y1) / size) * reach];
    guide(ctx, theme, [[x1 - ux, y1 - uy], [x2 + ux, y2 + uy]]);
  };
  straight(at(0, 0), at(0, columns - 1));
  const verdict = rowVerdict(s);
  if (verdict === 'düz') straight(at(0, ROW), at(s.layers - 1, ROW));
  if (verdict === 'zikzak') guide(ctx, theme, Array.from({ length: s.layers }, (_, k) => at(k, ROW)));
}

/** Sıranın çizgisi: koyu kılıfın üstünde beyaz */
function guide(ctx: CanvasRenderingContext2D, theme: Theme, points: readonly Pixel[]): void {
  line(ctx, BACKDROP, 6, points);
  line(ctx, theme.text, 3, points);
}

function drawCell(ctx: CanvasRenderingContext2D, l: Layout, s: Scene, theme: Theme): void {
  const colors = letterColors(theme);
  const { balls, edges, planes } = cellDrawing(l, s.structure);
  for (const edge of edges) line(ctx, withAlpha(theme.muted, 0.7), 1.2, edge);
  for (const { corners, letter } of planes) line(ctx, colors[letter], 1.8, [...corners, corners[0]!]);
  for (const { at, letter } of balls) ball(ctx, shaded(theme, letter, 0), at, CELL_BALL * l.cell!.scale, true);
}
