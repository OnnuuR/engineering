import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { COLD, HOT, heatColor, ringWidths, type Layout, type Section } from './geometry';
import { placeLabels, type Placed } from './labels';
import type { SceneState } from './text';

/**
 * Üç küre kesitinin çizimi. Renk sıcaklıktır (`COLD`-`HOT`), halkalar eş sıcaklık çizgileridir. Kürelerin arkasındaki bant
 * ortamı gösterir: akan su mavidir, hareketli ortamda kesikli akış çizgileri vardır. Dış kenara çizgi çekilmez: halka sanılırdı.
 */
export const LEGEND = [
  { swatch: 'heat', text: "Sıcaklık: 20\u202f°C'den 80\u202f°C'ye" },
  { swatch: 'ring', text: "Halka: merkezden dışarı her 10\u202f°C'lik düşüş" },
] as const;
/** Lejanttaki renk şeridinin uçları; stil bloğundaki geçişle aynıdır (birim testi eşler). */
export const HEAT_SCALE = [COLD, HOT] as const;

function drawBand(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): void {
  if (s.medium === 'hava') return;
  const { top, bottom } = l.band;
  if (s.medium === 'su') {
    ctx.fillStyle = withAlpha(theme.staticDeep, 0.42);
    ctx.fillRect(0, top, l.width, bottom - top);
  }
  ctx.strokeStyle = withAlpha(theme.staticPale, 0.45);
  ctx.lineWidth = 1.5;
  ctx.setLineDash([16, 9]);
  for (const part of [-0.72, -0.36, 0, 0.36, 0.72]) {
    ctx.beginPath();
    ctx.moveTo(0, l.y + part * l.radius);
    ctx.lineTo(l.width, l.y + part * l.radius);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
}

/** Kesit: dıştan içe birer piksellik kabuklar, her biri kendi sıcaklığının renginde; üstünde halkalar. */
function drawSection(ctx: CanvasRenderingContext2D, l: Layout, x: number, { at, rings }: Section, theme: Theme): void {
  let last = '';
  for (let r = l.radius; r > 0; r--) {
    const color = heatColor(at(r / l.radius));
    if (color === last) continue;
    ctx.fillStyle = last = color;
    disc(ctx, x, l.y, r);
    ctx.fill();
  }
  ctx.strokeStyle = theme.text;
  const widths = ringWidths(l, rings);
  rings.forEach((rho, i) => {
    ctx.lineWidth = widths[i]!;
    disc(ctx, x, l.y, rho * l.radius);
    ctx.stroke();
  });
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  drawBand(ctx, l, s, theme);
  s.sections.forEach((section, i) => drawSection(ctx, l, l.centers[i]!.x, section, theme));
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = label.tone === 'text' ? theme.text : theme.muted;
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}
