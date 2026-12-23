import { PLATE_DEPTH, PLATE_WIDTH } from '@/lib/physics/flexure';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  BEAM_LENGTH, COMPRESSION_FULL, CURVATURE_SCALE, DEPTH_FULL, LINE_PITCH, TENSION_FULL, beamPoint, depthY, fibre, momentArc, stressX,
  type Layout, type Point,
} from './geometry';
import { C_GAP, MIDDLE_GAP, middleShown, placeLabels, plainShown, type Placed, type SceneState, type Tone } from './labels';

/** Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'tension', text: 'Çekme: lif uzar' },
  { swatch: 'compression', text: 'Basma: lif kısalır' },
  { swatch: 'axis', text: 'Tarafsız eksen: gerilme sıfır' },
  { swatch: 'distance', text: 'c: en uzak yüzün uzaklığı' },
  { swatch: 'plain', text: 'Yalnız levhadaki çekme (aynı M)' },
  { swatch: 'middle', text: 'Yüksekliğin ortası' },
  { swatch: 'moment', text: `Moment; eğrilik ${CURVATURE_SCALE} kat büyütülmüş` },
] as const;

/** Kılavuz çizgilerinin aralığı: derinlikte mm, gerilmede MPa */
const GUIDE_MM = 20;
const GUIDE_MPA = 50;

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

function area(ctx: CanvasRenderingContext2D, color: string | CanvasGradient, points: readonly Point[]): void {
  ctx.fillStyle = color;
  path(ctx, points);
  ctx.closePath();
  ctx.fill();
}

/** Çizginin son parçasının yönünde ok ucu; kısa çizgide küçülür. */
function head(ctx: CanvasRenderingContext2D, color: string, [x0, y0]: Point, [x1, y1]: Point, size: number): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length === 0) return;
  const [ux, uy] = [(x1 - x0) / length, (y1 - y0) / length];
  area(ctx, color, [[x1, y1], [x1 - size * ux - 0.55 * size * uy, y1 - size * uy + 0.55 * size * ux], [x1 - size * ux + 0.55 * size * uy, y1 - size * uy - 0.55 * size * ux]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawBeam(ctx, l, s, theme);
  drawGuides(ctx, l, theme);
  drawSection(ctx, l, s, theme);
  if (!s.locked) drawWings(ctx, l, s, theme);
  drawAxes(ctx, l, s, theme);

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const tones: Record<Tone, string> = {
    text: theme.text, muted: theme.muted, tension: theme.dynamic, compression: theme.staticColor, moment: theme.mark, distance: theme.elevation,
  };
  ctx.font = `400 ${l.font}px ${FONT}`;
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Yandan görünüş: düz kalan dik kesitler, üstte kısalan ve altta uzayan yüz, aralarında tarafsız eksen. */
function drawBeam(ctx: CanvasRenderingContext2D, l: Layout, { section, moment }: SceneState, theme: Theme): void {
  const [top, bottom] = [fibre(l, section, moment, 0), fibre(l, section, moment, section.depth)];
  area(ctx, withAlpha(theme.muted, 0.16), [...top, ...bottom.toReversed()]);
  for (let along = -BEAM_LENGTH / 2; along <= BEAM_LENGTH / 2; along += LINE_PITCH)
    line(ctx, withAlpha(theme.muted, 0.75), 1, [beamPoint(l, section, moment, along, 0), beamPoint(l, section, moment, along, section.depth)]);
  line(ctx, moment > 0 ? theme.staticColor : theme.muted, 3, top);
  line(ctx, moment > 0 ? theme.dynamic : theme.muted, 3, bottom);
  line(ctx, theme.text, 1.5, fibre(l, section, moment, section.centroid));
  if (moment === 0) return;
  for (const side of [-1, 1] as const) {
    const arc = momentArc(l, section, moment, side);
    line(ctx, theme.mark, 1 + (1.5 * moment) / 1000, arc.slice(0, -1));
    head(ctx, theme.mark, arc.at(-3)!, arc.at(-1)!, 8);
  }
}

/** Sabit ölçeğin kılavuzları: her 20 mm derinlikte ve her 50 MPa'da ince çizgi */
function drawGuides(ctx: CanvasRenderingContext2D, l: Layout, theme: Theme): void {
  const color = withAlpha(theme.border, 0.6);
  const [from, to] = [depthY(l, 0), depthY(l, DEPTH_FULL)];
  for (let depth = 0; depth <= DEPTH_FULL; depth += GUIDE_MM) line(ctx, color, 1, [[l.section.x, depthY(l, depth)], [l.wing.right, depthY(l, depth)]]);
  for (let stress = -COMPRESSION_FULL; stress <= TENSION_FULL; stress += GUIDE_MPA) line(ctx, color, 1, [[stressX(l, stress), from], [stressX(l, stress), to]]);
}

/** Kesit gerçek biçiminde; rengi o derinlikteki gerilmeyle koyulaşır. */
function drawSection(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x, s: k } = l.section;
  const [top, plate, bottom] = [0, PLATE_DEPTH, s.section.depth].map((depth) => depthY(l, depth)) as [number, number, number];
  const [left, right] = [x + ((PLATE_WIDTH - s.b) / 2) * k, x + ((PLATE_WIDTH + s.b) / 2) * k];
  const end = x + PLATE_WIDTH * k;
  const outline: Point[] = s.h === 0
    ? [[x, top], [end, top], [end, plate], [x, plate]]
    : [[x, top], [end, top], [end, plate], [right, plate], [right, bottom], [left, bottom], [left, plate], [x, plate]];
  area(ctx, withAlpha(theme.muted, 0.22), outline);
  if (!s.locked) {
    const shade = ctx.createLinearGradient(0, top, 0, bottom);
    const depth = (color: string, stress: number) => withAlpha(color, Math.round((stress / TENSION_FULL) * 90) / 100);
    shade.addColorStop(0, depth(theme.staticColor, s.compression));
    shade.addColorStop(s.section.centroid / s.section.depth, withAlpha(theme.staticColor, 0));
    shade.addColorStop(s.section.centroid / s.section.depth, withAlpha(theme.dynamic, 0));
    shade.addColorStop(1, depth(theme.dynamic, s.tension));
    area(ctx, shade, outline);
  }
  line(ctx, theme.muted, 1.5, [...outline, outline[0]!]);
}

/** Kelebek: üst kanat sola (basma), alt kanat sağa (çekme); eğik kenar tarafsız eksende sıfırdan geçen tek doğrudur. */
function drawWings(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x0 } = l.wing;
  const { centroid, depth } = s.section;
  const waist: Point = [x0, depthY(l, centroid)];
  // Yalnız levhanın alt yüzündeki gerilme, bugünkü alt yüzün hizasında: kanat işareti aşıyorsa gövde gerilmeyi büyütmüştür.
  const [plain, face] = [stressX(l, s.plain), depthY(l, depth)];
  if (plainShown(s)) line(ctx, theme.muted, 1.5, [[x0, face], [plain, face]], [4, 3]);
  for (const [at, stress, color] of [[0, -s.compression, theme.staticColor], [depth, s.tension, theme.dynamic]] as const) {
    const y = depthY(l, at);
    const tip: Point = [stressX(l, stress), y];
    area(ctx, withAlpha(color, 0.38), [waist, [x0, y], tip]);
    line(ctx, color, 2, [waist, tip]);
    const size = Math.min(8, Math.abs(tip[0] - x0));
    line(ctx, color, 3, [[x0, y], [tip[0] - Math.sign(stress) * size * 0.8, y]]);
    head(ctx, color, [x0, y], tip, size);
  }
  if (plainShown(s)) line(ctx, theme.text, 2, [[plain, face - 9], [plain, face + 4]]);
}

function drawAxes(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  const { x0, right } = l.wing;
  const { centroid, depth } = s.section;
  const [axis, bottom] = [depthY(l, centroid), depthY(l, depth)];
  if (!s.locked) {
    line(ctx, theme.muted, 1.5, [[x0, depthY(l, 0)], [x0, bottom]]);
    if (middleShown(l, s)) {
      const y = depthY(l, depth / 2);
      line(ctx, theme.muted, 1.5, [[l.section.x, y], [x0 - MIDDLE_GAP, y]], [2, 3]);
    }
    const at = x0 - C_GAP;
    line(ctx, theme.elevation, 1.5, [[at, axis], [at, bottom]]);
    for (const y of [axis, bottom]) line(ctx, theme.elevation, 1.5, [[at - 3, y], [at + 3, y]]);
  }
  line(ctx, theme.text, 2, [[l.section.x - 3, axis], [right, axis]]);
}
