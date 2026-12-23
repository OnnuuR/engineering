import { FIN_RANGES, type FinParams } from '@/lib/sim/fin.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, mix, parseHex, withAlpha, type Theme } from '../shared/canvas';
import { alongX, arrowsOf, restStrips, rulerMarks, type HeatArrow, type Layout, type Strip } from './geometry';
import { sceneLabels, type Tone } from './labels';
import type { Moment } from './motion';
import { sceneTexts } from './text';

/**
 * Çizim sırası ve renkler; bütün konumlar saf işlevlerden gelir. Pembe sıcaklıktır (koyulaştıkça havanınkine iner),
 * turuncu havaya atılan ısı. Kilitliyken yalnızca duvar ve renksiz kanatçık çizilir.
 */
interface Scene {
  params: FinParams;
  q: SimQuantities;
  locked: boolean;
  moment: Moment;
}

/** Bir kanatçığın sıcaklık geçişindeki durakların sayısı */
const STOPS = 24;

/** Sıcaklığın rengi: kökte tam pembe, hava sıcaklığında koyu */
const heatColor = (share: number, theme: Theme): string => mix(parseHex(theme.border), parseHex(theme.mark), share);

function line(ctx: CanvasRenderingContext2D, color: string, width: number, x1: number, y1: number, x2: number, y2: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawStrip(ctx: CanvasRenderingContext2D, l: Layout, strip: Strip, locked: boolean, theme: Theme): void {
  const length = (strip.to - strip.from) * l.perCm;
  const top = strip.y - l.strip / 2;
  if (locked) ctx.fillStyle = theme.border;
  else {
    const fade = ctx.createLinearGradient(strip.x, 0, strip.x + length, 0);
    for (let i = 0; i <= STOPS; i++) fade.addColorStop(i / STOPS, heatColor(strip.share(strip.from + ((strip.to - strip.from) * i) / STOPS), theme));
    ctx.fillStyle = fade;
  }
  ctx.fillRect(strip.x, top, length, l.strip);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(strip.x, top, length, l.strip);
}

function drawArrow(ctx: CanvasRenderingContext2D, l: Layout, { x, tail, tip }: HeatArrow, width: number, theme: Theme): void {
  const length = Math.abs(tip - tail);
  if (length < 0.4) return;
  const side = Math.sign(tip - tail);
  const head = Math.min(l.head.length, length);
  const neck = tip - side * head;
  if (length > head) line(ctx, theme.dynamic, width, x, tail, x, neck);
  // Baş kadar bile uzamayan ok, biçimini koruyarak küçülür.
  const half = (width / 2 + l.head.spread) * (head / l.head.length);
  ctx.fillStyle = theme.dynamic;
  ctx.beginPath();
  ctx.moveTo(x, tip);
  ctx.lineTo(x - half, neck);
  ctx.lineTo(x + half, neck);
  ctx.closePath();
  ctx.fill();
}

/** Şeridin tek parçayken uzandığı yer: ilk kanatçığın ucundan toplam boya kadar */
function drawGhost(ctx: CanvasRenderingContext2D, l: Layout, params: FinParams, y: number, theme: Theme): void {
  const [from, to] = [alongX(l, params.length / params.pieces), alongX(l, params.length)];
  if (to - from < 1) return;
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(from, y - l.strip / 2, to - from, l.strip);
  ctx.setLineDash([]);
}

/** Sönme boyunun cetveli: ilk ℓ parlak, ikincisi soluk; çentikler kanatçıkların alanı boyunca incecik uzar. */
function drawRuler(ctx: CanvasRenderingContext2D, l: Layout, marks: readonly number[], theme: Theme): void {
  const { y, height } = l.ruler;
  const end = alongX(l, FIN_RANGES.length.max);
  const [first = end, second = end] = marks;
  for (const x of marks) line(ctx, withAlpha(theme.text, 0.22), 1, x, l.top, x, y);
  ctx.fillStyle = theme.text;
  ctx.fillRect(l.root, y, first - l.root, height);
  ctx.fillStyle = withAlpha(theme.text, 0.35);
  ctx.fillRect(first, y, second - first, height);
}

function drawBar(ctx: CanvasRenderingContext2D, l: Layout, heat: number, ideal: number, theme: Theme): void {
  const { x, y, height, perWatt } = l.bar;
  ctx.fillStyle = withAlpha(theme.dynamic, 0.14);
  ctx.fillRect(x, y, ideal * perWatt, height);
  ctx.fillStyle = theme.dynamic;
  ctx.fillRect(x, y, heat * perWatt, height);
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, ideal * perWatt, height);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, { params, q, locked, moment }: Scene, theme: Theme): void {
  const { strips, heat } = moment;
  const marks = locked ? [] : rulerMarks(l, q);
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  if (!locked) {
    drawRuler(ctx, l, marks, theme);
    if (params.pieces > 1) drawGhost(ctx, l, params, strips[0]!.y, theme);
  }
  for (const strip of strips) {
    if (!locked) for (const arrow of arrowsOf(l, strip)) drawArrow(ctx, l, arrow, params.h * l.perH, theme);
    drawStrip(ctx, l, strip, locked, theme);
  }
  ctx.fillStyle = theme.mark;
  ctx.fillRect(0, l.top, l.root, l.ruler.y + l.ruler.height - l.top);
  if (!locked) drawBar(ctx, l, heat, q.ideal as number, theme);
  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, temperature: theme.mark, heat: theme.dynamic };
  ctx.textBaseline = 'middle';
  // Yazılar kayma boyunca da duran karedeki yerlerindedir.
  for (const item of sceneLabels(l, sceneTexts(q, locked), restStrips(l, params), marks)) {
    ctx.font = `${item.weight} ${item.size}px ${FONT}`;
    ctx.textAlign = item.align;
    ctx.fillStyle = tones[item.tone];
    haloText(ctx, item.text, item.x, item.y);
  }
  ctx.restore();
}
