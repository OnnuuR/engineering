import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { PLATE_OFFSET, T_MM, dpArrows, forceArrow, jetPath, nozzleShape, platePath, px, type Arrow, type Layout, type Point } from './geometry';
import { placeLabels, type LabelState, type Placed } from './labels';

export { computeLayout, type Layout } from './geometry';

/**
 * Eğri levhayı izleyen jetin çizimi. Sahne durağandır: parametre, boyut ya da kilit değişince bir
 * kez yeniden çizilir. Bütün konumlar `geometry.ts`, bütün yazı yerleri `labels.ts` içindeki saf
 * işlevlerden gelir; burada yalnızca çizim sırası ve renkler var.
 */
export const LEGEND = [
  { swatch: 'jet', text: 'Hava jeti, 5\u202fmm kalınlığında: levhayı sonuna kadar izlediği varsayılır' },
  { swatch: 'dp', text: 'Yüzeyde basınç düşüşü (çekme): ok boyu farkla orantılı' },
  { swatch: 'force', text: 'Levhaya etkiyen net kuvvet' },
] as const;

export type SceneState = LabelState;

/** Basınç okunun ve kuvvet okunun çizgi kalınlığı ve uç boyu [px] */
const DP_LINE = 2.5;
const DP_HEAD = 7;
const F_LINE = 4;
const F_HEAD = 11;

function path(ctx: CanvasRenderingContext2D, l: Layout, pts: readonly Point[]): void {
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(...px(l, x, y)) : ctx.lineTo(...px(l, x, y))));
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);

  // Jet bandı: düz bölüm, yay, teğet ayrılan düz jet
  ctx.beginPath();
  path(ctx, l, jetPath(s.r, 0, l.flat));
  for (const [x, y] of jetPath(s.r, T_MM, l.flat).reverse()) ctx.lineTo(...px(l, x, y));
  ctx.closePath();
  ctx.fillStyle = withAlpha(theme.staticColor, 0.55);
  ctx.fill();

  // Akım çizgisi (jetin ortası)
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = withAlpha(theme.staticPale, 0.8);
  ctx.lineWidth = 1;
  ctx.beginPath();
  path(ctx, l, jetPath(s.r, T_MM / 2, l.flat));
  ctx.stroke();
  ctx.restore();

  // Ağız
  ctx.fillStyle = theme.border;
  ctx.beginPath();
  path(ctx, l, nozzleShape(l));
  ctx.closePath();
  ctx.fill();

  // Levha: düz bölüm + yay
  ctx.save();
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = Math.max(2, 0.8 * l.scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  path(ctx, l, platePath(s.r, l));
  ctx.stroke();
  ctx.restore();

  if (!s.locked) {
    // Düz bölüm: fark yok (sıfır boylu oklar yerine küçük noktalar)
    ctx.fillStyle = theme.muted;
    for (const f of [0.8, 0.5, 0.2]) {
      const [cx, cy] = px(l, -l.flat * f, PLATE_OFFSET);
      ctx.beginPath();
      ctx.arc(cx, cy + 6, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Basınç düşüşü okları: yüzeyden dışarı, boyu Δp ile orantılı
    ctx.strokeStyle = theme.dynamic;
    ctx.fillStyle = theme.dynamic;
    ctx.lineWidth = DP_LINE;
    for (const a of dpArrows(l, s.r, s.deltaP)) arrow(ctx, a, DP_HEAD);
    // Net kuvvet: levhanın altından yayın ortasına, jete doğru
    const f = forceArrow(l, s.r, s.force);
    if (f) {
      ctx.strokeStyle = theme.mark;
      ctx.fillStyle = theme.mark;
      ctx.lineWidth = F_LINE;
      arrow(ctx, f, F_HEAD);
    }
  }

  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `400 ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = label.tone === 'muted' ? theme.muted : theme.text;
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Ok: gövde (çizgi) ve uç (dolu üçgen). Ucun ilk köşesi okun ucudur. */
function arrow(ctx: CanvasRenderingContext2D, a: Arrow, head: number): void {
  const dx = a.x1 - a.x0;
  const dy = a.y1 - a.y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(head, len * 0.6);
  ctx.beginPath();
  ctx.moveTo(a.x0, a.y0);
  ctx.lineTo(a.x1 - ux * h * 0.8, a.y1 - uy * h * 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(a.x1, a.y1);
  ctx.lineTo(a.x1 - ux * h - uy * h * 0.55, a.y1 - uy * h + ux * h * 0.55);
  ctx.lineTo(a.x1 - ux * h + uy * h * 0.55, a.y1 - uy * h - ux * h * 0.55);
  ctx.closePath();
  ctx.fill();
}
