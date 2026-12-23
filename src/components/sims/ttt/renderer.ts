import { CEMENTITE_IN_PEARLITE, EUTECTOID_T } from '@/lib/physics/ironcarbon';
import { FINISH_RATIO, MARTENSITE_START } from '@/lib/physics/ttt';
import { coreRadius, hatch, hexagon, type Pixel } from '../ironcarbon/geometry';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { curveOf, grainCentres, laneOf, needlesIn, pathOf, rightOf, tempY, type Layout } from './geometry';
import { EYE, POINT_R, eyeAt, placeLabels, type Placed, type Scene, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'austenite', text: 'Östenit' },
  { swatch: 'pearlite', text: 'Perlit; beynitte çizgiler kesiktir' },
  { swatch: 'martensite', text: 'Martenzit' },
  { swatch: 'start', text: 'Başlama eğrisi (yüzün profili): %1 dönüştü; kesikli eğri: %99 dönüştü' },
  { swatch: 'band', text: 'Bant: parçanın yolu, ucundaki nokta şimdiki yeri; renklerin eni payları gösterir' },
  { swatch: 'drop', text: 'Kesikli ok: ani iniş, süre işlemez' },
] as const;

/** Perlit ve beynit çizgilerinin aralığı [px] */
const LAMELLA_PITCH = 7;
/** Tabloda %0,0 yazılan çekirdek çizilmez: tanenin ortasında nokta gibi dururdu. */
const VISIBLE = 0.0005;

function path(ctx: CanvasRenderingContext2D, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  path(ctx, points);
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

function dot(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

const toneColors = (theme: Theme): Record<Tone, string> => ({
  text: theme.text, muted: theme.muted, product: theme.staticColor, austenite: theme.dynamic, martensite: theme.mark,
});

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const colors = toneColors(theme);
  const { plot } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  if (s) drawFace(ctx, l, colors);
  line(ctx, theme.muted, 1, [[plot.x, tempY(l, EUTECTOID_T)], [right, tempY(l, EUTECTOID_T)]], [2, 4]);
  line(ctx, theme.muted, 1.5, [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  if (s) drawPath(ctx, l, s, theme, colors);
  drawMicrostructure(ctx, l, s, theme, colors);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colors[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Başlama eğrisinin sağı sola bakan bir yüzdür; bitiş eğrisinin sağında rengi koyulaşır. M_s'nin altı martenzitindir. */
function drawFace(ctx: CanvasRenderingContext2D, l: Layout, colors: Record<Tone, string>): void {
  const { plot } = l;
  const [begin, end] = [curveOf(l, 1), curveOf(l, FINISH_RATIO)];
  const [right, bottom, limit] = [plot.x + plot.w, plot.y + plot.h, tempY(l, MARTENSITE_START)];
  shape(ctx, withAlpha(colors.martensite, 0.1), [[plot.x, limit], [right, limit], [right, bottom], [plot.x, bottom]]);
  for (const curve of [begin, end]) shape(ctx, withAlpha(colors.product, 0.16), rightOf(l, curve));
  const [x, y] = eyeAt(l);
  ctx.fillStyle = BACKDROP;
  ctx.beginPath();
  ctx.moveTo(x - EYE.w, y);
  ctx.quadraticCurveTo(x, y - 2 * EYE.h, x + EYE.w, y);
  ctx.quadraticCurveTo(x, y + EYE.h, x - EYE.w, y);
  ctx.fill();
  dot(ctx, colors.product, [x - 2, y - 1], 2.5);
  line(ctx, colors.product, 1.5, end, [5, 4]);
  line(ctx, colors.product, 2.5, begin);
  line(ctx, colors.martensite, 1.5, [[plot.x, limit], [right, limit]]);
}

function drawPath(ctx: CanvasRenderingContext2D, l: Layout, { treatment }: Scene, theme: Theme, colors: Record<Tone, string>): void {
  const { drops, bands, end } = pathOf(l, treatment);
  for (const [from, [x, y]] of drops) {
    // Banyo M_s'nin hemen üstündeyken iniş okun ucundan kısadır: uç inişe sığar.
    const head = Math.min(8, y - from[1]);
    line(ctx, BACKDROP, 5, [from, [x, y]]);
    line(ctx, theme.text, 2, [from, [x, y - head / 2]], [4, 3]);
    shape(ctx, theme.text, [[x, y], [x - 0.6 * head, y - head], [x + 0.6 * head, y - head]]);
  }
  for (const band of bands) {
    line(ctx, BACKDROP, 3, laneOf(band, () => 1));
    // Üst üste: bütün bant östenit, üstünde martenzite dek, onun üstünde perlit ya da beynite dek.
    shape(ctx, colors.austenite, laneOf(band, () => 1));
    shape(ctx, colors.martensite, laneOf(band, (at) => at.transformed + at.martensite));
    shape(ctx, colors.product, laneOf(band, (at) => at.transformed));
  }
  dot(ctx, BACKDROP, end, POINT_R + 1.5);
  dot(ctx, theme.text, end, POINT_R - 1);
}

/** Çizgilerin doğrultusu taneden taneye değişir; rastgele değildir, aynı durum aynı kareyi verir. */
const grainAngle = (i: number): number => (i * 2.4) % Math.PI;

/**
 * Perlit ve beynit tane sınırında başlar: tanenin dışını, dönüşen pay kadar, onlar kaplar. İçte kalan östenit suda
 * martenzit iğnelerine döner; iğnelerin arası artık östenittir. Alan oranları modelin paylarıdır.
 */
function drawMicrostructure(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, colors: Record<Tone, string>): void {
  const { micro } = l;
  ctx.save();
  ctx.beginPath();
  ctx.rect(micro.x, micro.y, micro.w, micro.h);
  ctx.clip();
  grainCentres(l).forEach((centre, i) => {
    const grain = hexagon(centre, micro.radius);
    if (s) {
      const { transformed, martensite, austenite, product } = s.structure;
      const core = hexagon(centre, coreRadius(micro.radius, 1 - transformed));
      shape(ctx, BACKDROP, grain);
      if (transformed > 0) {
        shape(ctx, withAlpha(colors.product, 0.6), grain);
        const dash = product === 'perlit' ? [] : [4, 4];
        for (const lamella of hatch(grain, centre, grainAngle(i), LAMELLA_PITCH)) line(ctx, theme.text, LAMELLA_PITCH * CEMENTITE_IN_PEARLITE, lamella, dash);
      }
      if (1 - transformed >= VISIBLE) {
        shape(ctx, BACKDROP, core);
        shape(ctx, withAlpha(colors.austenite, 0.6), core);
        if (martensite > 0) for (const needle of needlesIn(core, centre, grainAngle(i), martensite / (martensite + austenite))) shape(ctx, colors.martensite, needle);
        if (transformed > 0) line(ctx, BACKDROP, 1, [...core, core[0]!]);
      }
    }
    line(ctx, s ? BACKDROP : theme.border, 1.5, [...grain, grain[0]!]);
  });
  ctx.restore();
  ctx.setLineDash([]);
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1;
  ctx.strokeRect(micro.x, micro.y, micro.w, micro.h);
}
