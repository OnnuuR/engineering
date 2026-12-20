import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import type { Layout, SceneGeometry, SmokeVertex } from './geometry';
import type { Placed } from './labels';

/**
 * Kanat sahnesinin çizimi. Geometri `geometry.ts`'ten, yazıların yeri `labels.ts`'ten gelir; bu dosya
 * yalnızca boyar. Kahraman darbe: açık mavi üst parça, turuncu alt parça, aralarında ayraç (yüzeye
 * yakın zerre çiftinin firar kenarına varış farkı). Taşıma oku sabit ölçekli; eşit geçiş kuramının
 * değeri yalnızca yazı. Kilitliyken darbe bulanık ve bölünmemiş; ayraç, ok ve yazı çizilmez.
 */
export const LEGEND = [
  { swatch: 'upper', text: 'Kanadın üstünden geçen duman' },
  { swatch: 'lower', text: 'Kanadın altından geçen duman' },
  { swatch: 'lift', text: 'Taşıma (model): ok boyu taşımayla orantılı' },
] as const;

export interface SceneFrame {
  geometry: SceneGeometry;
  labels: readonly Placed[];
  locked: boolean;
  /** Dumanın saydamlığı: döngünün sonunda solar; durağan karede 1 */
  opacity: number;
}

/** Sahnenin dört kenarında dumanın soluklaştığı şerit [px]: darbe kenarda kesik değil, solarak biter. */
export const EDGE_FADE = 10;
/** Kilitli karede dumanın bulanıklığı [px] */
const LOCKED_BLUR = 2;

const toneColor = (t: Placed['tone'], theme: Theme): string => (t === 'mark' ? theme.mark : t === 'muted' ? theme.muted : theme.text);

function strokePart(ctx: CanvasRenderingContext2D, part: readonly SmokeVertex[], color: string, opacity: number, width: number): void {
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (let i = 1; i < part.length; i++) {
    const a = part[i - 1]!;
    const b = part[i]!;
    ctx.strokeStyle = withAlpha(color, opacity * Math.min(a.alpha, b.alpha));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function fadeEdges(ctx: CanvasRenderingContext2D, l: Layout): void {
  const sides: Array<[x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number]> = [
    [0, 0, EDGE_FADE, 0, 0, 0, EDGE_FADE, l.height],
    [l.width, 0, l.width - EDGE_FADE, 0, l.width - EDGE_FADE, 0, EDGE_FADE, l.height],
    [0, 0, 0, EDGE_FADE, 0, 0, l.width, EDGE_FADE],
    [0, l.height, 0, l.height - EDGE_FADE, 0, l.height - EDGE_FADE, l.width, EDGE_FADE],
  ];
  // Silerek soldurur: tuval saydamdır, kenarda sahnenin kendi zemini görünür.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (const [x0, y0, x1, y1, rx, ry, rw, rh] of sides) {
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, withAlpha(BACKDROP, 1));
    grad.addColorStop(1, withAlpha(BACKDROP, 0));
    ctx.fillStyle = grad;
    ctx.fillRect(rx, ry, rw, rh);
  }
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, theme: Theme): void {
  const g = frame.geometry;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();

  // Soluk akım çizgileri: kanadın arkasında aşağı (taşıma aşağıyken yukarı) sapmayı gösterir.
  ctx.lineWidth = 1;
  ctx.strokeStyle = withAlpha(theme.muted, 0.22);
  for (const path of g.lines) {
    ctx.beginPath();
    path.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }

  // Duman darbeleri; kilitliyken bulanık (cevap çizimden okunmaz).
  ctx.save();
  if (frame.locked) ctx.filter = `blur(${LOCKED_BLUR}px)`;
  const width = l.compact ? 3 : 3.5;
  for (const p of g.pulses) {
    strokePart(ctx, p.lower, theme.dynamic, frame.opacity, width);
    strokePart(ctx, p.upper, theme.staticPale, frame.opacity, width);
  }
  ctx.restore();
  fadeEdges(ctx, l);

  // Kanat
  ctx.beginPath();
  g.wing.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (!frame.locked) {
    // Ayraç: yüzeye yakın zerre çiftinin firar kenarından sonraki uçları arasında, iki uçta dik çentik.
    if (g.bracket) {
      const { xLate, xEarly, y } = g.bracket;
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(xLate, y - 6);
      ctx.lineTo(xLate, y + 6);
      ctx.moveTo(xLate, y);
      ctx.lineTo(xEarly, y);
      ctx.moveTo(xEarly, y - 6);
      ctx.lineTo(xEarly, y + 6);
      ctx.stroke();
    }
    // Taşıma oku (sabit ölçek), çeyrek veterin hizasında kanadın taşıma yanındaki yüzeyinden.
    if (g.arrow) {
      const { x, y0, y1 } = g.arrow;
      const d = Math.sign(y1 - y0);
      const head = Math.min(11, Math.abs(y1 - y0));
      ctx.strokeStyle = theme.mark;
      ctx.fillStyle = theme.mark;
      ctx.lineWidth = 4;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1 - d * head);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x - 7, y1 - d * head);
      ctx.lineTo(x + 7, y1 - d * head);
      ctx.closePath();
      ctx.fill();
    }
    for (const label of frame.labels) {
      // Ayraç yazısı yalnızca ayraçla birlikte: darbe yoldayken (ayraç yok) yazı da yok.
      if (label.id === 'gap' && !g.bracket) continue;
      ctx.font = `600 ${label.size}px ${FONT}`;
      ctx.textAlign = label.align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = toneColor(label.tone, theme);
      label.lines.forEach((line, i) => haloText(ctx, line, label.x, label.y + i * label.lineHeight));
    }
  }
  ctx.restore();
}
