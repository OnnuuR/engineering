import type { SimQuantities } from '@/lib/sim/types';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { R_TICKS, T_TICKS, chainSpans, profile, sectionSpans, tempY, type Layout, type Part } from './geometry';
import { sceneLabels, type Label } from './labels';

/**
 * Isıl direnç sahnesinin çizimi. Akı turuncu, sıcaklık pembe; tuğla gri, yalıtım yeşil, yüzey filmleri mavi.
 * Bir katman kesitte ve zincirde aynı renktedir. Kilitliyken sıcaklık çizgisi, akı oku ve zincir çizilmez.
 */
export const LEGEND = [
  { swatch: 'temperature', text: 'Sıcaklık çizgisi' },
  { swatch: 'heat', text: 'Isı akısı q: okun kalınlığı' },
  { swatch: 'brick', text: 'Tuğla' },
  { swatch: 'ins', text: 'Yalıtım' },
  { swatch: 'film', text: 'Yüzey filmleri; kesitte genişlikleri temsilîdir' },
] as const;

const layerColor = (part: Part, t: Theme): string => (part === 'brick' ? t.loss : part === 'ins' ? t.elevation : t.staticColor);
const toneColor = (tone: Label['tone'], t: Theme): string => ({ heat: t.dynamic, temperature: t.mark, text: t.text, muted: t.muted })[tone];

function polyline(ctx: CanvasRenderingContext2D, points: ReadonlyArray<readonly [number, number]>): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function drawSection(ctx: CanvasRenderingContext2D, l: Layout, q: SimQuantities, t: Theme): void {
  for (const { part, x, w } of sectionSpans(l, q)) {
    ctx.fillStyle = withAlpha(layerColor(part, t), part === 'in' || part === 'out' ? 0.16 : 0.34);
    ctx.fillRect(x, l.top, w, l.floor - l.top);
  }
  ctx.lineWidth = 1;
  for (const tick of T_TICKS) {
    ctx.strokeStyle = withAlpha(t.muted, tick === 0 ? 0.6 : 0.25);
    polyline(ctx, [[l.x0, tempY(l, tick)], [l.x1, tempY(l, tick)]]);
  }
  ctx.strokeStyle = t.muted;
  polyline(ctx, [[l.x0, l.top], [l.x0, l.bottom]]);
}

/** Tek ok, bütün katmanlardan aynı kalınlıkla geçer; kalınlığı akıyla orantılıdır. */
function drawArrow(ctx: CanvasRenderingContext2D, l: Layout, flux: number, t: Theme): void {
  const half = (flux * l.perFlux) / 2;
  const tip = l.x1 - 2;
  const neck = tip - 14;
  ctx.fillStyle = t.dynamic;
  ctx.fillRect(l.x0 + 6, l.arrowY - half, neck - l.x0 - 6, 2 * half);
  ctx.beginPath();
  ctx.moveTo(tip, l.arrowY);
  ctx.lineTo(neck, l.arrowY - half - 6);
  ctx.lineTo(neck, l.arrowY + half + 6);
  ctx.closePath();
  ctx.fill();
}

function drawChain(ctx: CanvasRenderingContext2D, l: Layout, q: SimQuantities | null, t: Theme): void {
  const { x, y, h, perR } = l.chain;
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 1;
  polyline(ctx, [[x, y + h + 1], [l.width - x, y + h + 1]]);
  for (const r of R_TICKS) polyline(ctx, [[x + r * perR, y + h + 1], [x + r * perR, y + h + 5]]);
  if (!q) return;
  for (const span of chainSpans(l, q)) {
    ctx.fillStyle = layerColor(span.part, t);
    ctx.fillRect(span.x, y, span.w, h);
  }
  // Komşu parçaların sınırı
  ctx.strokeStyle = t.surface;
  ctx.lineWidth = 1;
  for (const span of chainSpans(l, q).slice(1)) polyline(ctx, [[span.x, y], [span.x, y + h]]);
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, q: SimQuantities, locked: boolean, theme: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  drawSection(ctx, l, q, theme);
  drawChain(ctx, l, locked ? null : q, theme);
  if (!locked) {
    drawArrow(ctx, l, q.flux as number, theme);
    ctx.strokeStyle = theme.mark;
    ctx.lineWidth = 3;
    polyline(ctx, profile(l, q));
    ctx.fillStyle = theme.mark;
    ctx.beginPath();
    ctx.arc(l.wall, tempY(l, q.surface as number), 4.5, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.textBaseline = 'middle';
  for (const label of sceneLabels(l, q, locked)) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = toneColor(label.tone, theme);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
