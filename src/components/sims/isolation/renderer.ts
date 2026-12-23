import { ISOLATION_LIMIT } from '@/lib/physics/isolation';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { BAND, LEG, MAX_STRETCH, PLATE, SLAB, STILL, rX, transY, type Curve, type Layout, type Motion } from './geometry';
import type { Label } from './labels';

/**
 * Titreşim yalıtımı sahnesinin çizimi. Zemin mavi, cihaz turuncudur: sahnede, çubukta ve eğride. T = 1 çizgisi zeminin
 * rengindedir, çünkü zeminin çubuğu tam o kadardır. İki sönüm eğrisi bir makasın bıçaklarıdır; ikisi de vidadan
 * (√2; 1) geçer. Kilitliyken cihaz, onun çubuğu, bölgeler, eğriler ve vida çizilmez.
 */
export const LEGEND = [
  { swatch: 'floor', text: 'Zemin: genliği hep aynı; eğride T = 1 çizgisi' },
  { swatch: 'device', text: 'Cihaz: genliği ve şimdiki sönümün T eğrisi' },
  { swatch: 'reference', text: 'Soluk eğri: sönüm oranı 0,20 iken T' },
  { swatch: 'screw', text: 'Vida (r = √2, T = 1): her sönümün eğrisi buradan geçer' },
] as const;

export interface SceneFrame {
  labels: readonly Label[];
  zeta: number;
  /** `null`: kapı kilitli */
  live: { r: number; trans: number; motion: Motion; curve: Curve; reference: Curve } | null;
}

const colorOf = (tone: Label['tone'], t: Theme): string =>
  ({ floor: t.staticColor, device: t.dynamic, text: t.text, muted: t.muted })[tone];

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function polyline(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function dashed(ctx: CanvasRenderingContext2D, color: string, dash: number[], draw: () => void): void {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  draw();
  ctx.restore();
}

/** Mikroskop; `x` tablanın ortası, `base` tablanın üstü, `h` boyu. */
function drawMicroscope(ctx: CanvasRenderingContext2D, x: number, base: number, h: number, t: Theme): void {
  const at = (dx: number, dy: number) => [x + dx * h, base - dy * h] as const;
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    const [left, bottom] = at(x0, y0);
    const [right, top] = at(x1, y1);
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeRect(left, top, right - left, bottom - top);
  };
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.text;
  ctx.fillStyle = t.surface;
  // Kol: ayaktan yukarı çıkar, tüpü arkadan tutar.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [width, color] of [[h * 0.13 + 4, t.text], [h * 0.13, t.surface]] as const) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    polyline(ctx, [at(0.24, 0.1), at(0.3, 0.45), at(0.2, 0.72), at(-0.08, 0.72)]);
  }
  ctx.restore();
  box(-0.34, 0, 0.34, 0.1);
  box(-0.3, 0.34, 0.24, 0.4);
  box(-0.12, 0.46, -0.02, 0.56);
  box(-0.16, 0.56, 0.02, 0.88);
  box(-0.13, 0.88, -0.01, 1);
}

function drawMount(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  const { cx, halfW, device } = l.mount;
  const motion = frame.live?.motion ?? STILL;
  const floor = l.mount.floor - motion.floor;
  const plate = l.mount.plate - motion.device;
  const length = floor - plate;

  // Zemin: üst yüzü mavi, altı taralı
  const edge = halfW + 12;
  ctx.fillStyle = t.staticColor;
  ctx.fillRect(cx - edge, floor, 2 * edge, 5);
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  for (let x = cx - edge + 7; x <= cx + edge; x += 9) line(ctx, x, floor + 5, x - 6, floor + SLAB);

  // Yay
  const sx = cx - halfW * LEG;
  const coils = 5;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  const spring: Array<readonly [number, number]> = [[sx, floor]];
  for (let i = 0; i < coils * 2; i++) spring.push([sx + (i % 2 ? 8 : -8), floor - (length * (i + 0.75)) / (coils * 2 + 0.5)]);
  spring.push([sx, plate]);
  polyline(ctx, spring);

  // Sönümleyici: silindir zemine, piston tablaya bağlı; sıvının koyuluğu sönüm oranıdır.
  const dx = cx + halfW * LEG;
  const cup = Math.min(l.compact ? 30 : 40, length - 5);
  const top = floor - cup;
  ctx.fillStyle = withAlpha(t.muted, 0.1 + 0.6 * frame.zeta);
  ctx.fillRect(dx - 7, top + 4, 14, cup - 4);
  ctx.beginPath();
  ctx.moveTo(dx - 8, top);
  ctx.lineTo(dx - 8, floor);
  ctx.moveTo(dx + 8, top);
  ctx.lineTo(dx + 8, floor);
  // Piston silindirin içinde kalır: yayın bütün boy değişimi silindirin boyuna sığdırılır (yalnızca resim).
  const reach = MAX_STRETCH * l.shake;
  const piston = top + 5 + ((cup - 9) * (reach - (motion.device - motion.floor))) / (2 * reach);
  ctx.moveTo(dx - 6, piston);
  ctx.lineTo(dx + 6, piston);
  ctx.moveTo(dx, piston);
  ctx.lineTo(dx, plate);
  ctx.stroke();

  if (!frame.live) return;
  ctx.fillStyle = t.dynamic;
  ctx.fillRect(cx - halfW, plate - PLATE, 2 * halfW, PLATE);
  drawMicroscope(ctx, cx, plate - PLATE, device - PLATE, t);
}

function drawBars(ctx: CanvasRenderingContext2D, l: Layout, trans: number | null, t: Theme): void {
  const { base, floorX, deviceX, halfW } = l.bars;
  ctx.fillStyle = t.staticColor;
  ctx.fillRect(floorX - halfW, base - l.unit, 2 * halfW, l.unit);
  if (trans !== null) {
    ctx.fillStyle = t.dynamic;
    ctx.fillRect(deviceX - halfW, base - trans * l.unit, 2 * halfW, trans * l.unit);
    // Zeminin boyu, cihazın çubuğunun yanında: üstünde mi altında mı bir bakışta görünür.
    dashed(ctx, t.staticColor, [4, 4], () => line(ctx, floorX + halfW, base - l.unit, deviceX + halfW + 8, base - l.unit));
  }
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  line(ctx, floorX - halfW - 8, base, deviceX + halfW + 8, base);
}

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, live: SceneFrame['live'], t: Theme): void {
  const { x, y, w, h } = l.plot;
  const right = x + w;
  const limit = rX(l, ISOLATION_LIMIT);
  if (live) {
    for (const [from, to, color] of [[x, limit, t.bad], [limit, right, t.elevation]] as const) {
      ctx.fillStyle = withAlpha(color, 0.1);
      ctx.fillRect(from, y, to - from, h);
      ctx.fillStyle = withAlpha(color, 0.3);
      ctx.fillRect(from, y - BAND, to - from, BAND);
    }
  }
  ctx.strokeStyle = withAlpha(t.muted, 0.25);
  ctx.lineWidth = 1;
  line(ctx, x, transY(l, 2), right, transY(l, 2));
  ctx.strokeStyle = t.muted;
  polyline(ctx, [[x, y], [x, y + h], [right, y + h]]);
  dashed(ctx, t.staticColor, [6, 4], () => line(ctx, x, transY(l, 1), right, transY(l, 1)));
  if (!live) return;

  dashed(ctx, withAlpha(t.text, 0.55), [3, 4], () => line(ctx, limit, y - BAND, limit, y + h));
  ctx.lineJoin = 'round';
  ctx.strokeStyle = withAlpha(t.dynamic, 0.5);
  ctx.lineWidth = 2.5;
  polyline(ctx, live.reference);
  ctx.strokeStyle = t.dynamic;
  ctx.lineWidth = 3.5;
  polyline(ctx, live.curve);

  // Vida: yarıklı baş
  const pivot = transY(l, 1);
  ctx.fillStyle = BACKDROP;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(limit, pivot, 8, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  line(ctx, limit - 4, pivot + 4, limit + 4, pivot - 4);

  // Şimdiki durum
  ctx.fillStyle = t.dynamic;
  ctx.beginPath();
  ctx.arc(rX(l, live.r), transY(l, live.trans), 6, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, theme: Theme): void {
  const { live } = frame;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  drawMount(ctx, l, frame, theme);
  drawPlot(ctx, l, live, theme);
  drawBars(ctx, l, live?.trans ?? null, theme);
  if (live && !l.compact) {
    // Genişte çubuklar eğrinin tabanına oturur: çubuğun tepesi ile eğrideki nokta aynı yüksekliktedir.
    const y = transY(l, live.trans);
    dashed(ctx, withAlpha(theme.dynamic, 0.7), [2, 4], () => line(ctx, l.bars.deviceX + l.bars.halfW, y, rX(l, live.r) - 7, y));
  }
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, theme);
    // Renkli şeridin üstündeki iki sözün arkasında çizgi geçmez; hale orada leke gibi durur.
    if (label.id === 'amplify' || label.id === 'isolate') ctx.fillText(label.text, label.x, label.y);
    else haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
