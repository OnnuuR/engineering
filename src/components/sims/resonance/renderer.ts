import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { MASS_HAND, handTip, phaseY, plotXOf, ratioY, type Curves, type Layout, type Motion, type Rect } from './geometry';
import type { Label } from './labels';

/**
 * Rezonans sahnesinin çizimi. Kuvvet mavi, kütlenin yer değiştirmesi turuncu, faz pembedir. İki ok aynı denge
 * çizgisinden başlar. Kadranın ibreleri yalnızca açı söyler: uzun ibre kuvvet, kısa ibre kütledir; boyları
 * genlikle değişmez. Kilitliyken kütle dengede durur; ok, ibre, eğri ve değer çizilmez.
 */
export const LEGEND = [
  { swatch: 'force', text: 'Kuvvet F: ok ve uzun ibre' },
  { swatch: 'mass', text: 'Kütlenin yer değiştirmesi x: ok, kısa ibre ve gölgeli aralık' },
  { swatch: 'phase', text: 'Faz açısı φ: iki ibrenin arası' },
  { swatch: 'natural', text: 'Kesikli dikey çizgi: doğal frekans (r = 1)' },
] as const;

export interface SceneFrame {
  labels: readonly Label[];
  /** `null`: kapı kilitli */
  live: { r: number; ratio: number; phase: number; motion: Motion; curves: Curves } | null;
  zeta: number;
}

const colorOf = (tone: Label['tone'], t: Theme): string =>
  ({ force: t.staticColor, mass: t.dynamic, phase: t.mark, text: t.text, muted: t.muted })[tone];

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

/** Denge çizgisinden düşey ok; `up` px yukarı artı. Uç, okun boyundan uzun olmaz. */
function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, up: number, color: string): void {
  const d = Math.sign(up);
  if (d === 0) return;
  const head = Math.min(9, Math.abs(up));
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'butt';
  if (Math.abs(up) > head) line(ctx, x, y, x, y - up + d * head);
  ctx.beginPath();
  ctx.moveTo(x, y - up);
  ctx.lineTo(x - 6, y - up + d * head);
  ctx.lineTo(x + 6, y - up + d * head);
  ctx.closePath();
  ctx.fill();
}

function drawApparatus(ctx: CanvasRenderingContext2D, l: Layout, motion: Motion | null, zeta: number, t: Theme): void {
  const { cx, eq, ground, halfW, halfH, arm } = l.mass;
  const y = eq - (motion?.displacement ?? 0);
  const bottom = y + halfH;
  const edge = arm + 12;

  // Kütlenin merkezinin gidip geldiği aralık
  if (motion) {
    ctx.fillStyle = withAlpha(t.dynamic, 0.16);
    ctx.fillRect(cx - edge, eq - motion.envelope, 2 * edge, 2 * motion.envelope);
  }
  ctx.strokeStyle = t.muted;
  ctx.lineWidth = 2;
  line(ctx, cx - edge, ground, cx + edge, ground);
  ctx.lineWidth = 1;
  for (let x = cx - edge + 4; x < cx + edge; x += 8) line(ctx, x, ground, x - 5, ground + 6);

  // Yay
  const sx = cx - halfW * 0.5;
  const coils = 6;
  const span = ground - bottom;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  const spring: Array<readonly [number, number]> = [[sx, ground], [sx, ground - span * 0.08]];
  for (let i = 0; i < coils * 2; i++) spring.push([sx + (i % 2 ? 7 : -7), ground - span * (0.08 + (0.84 * (i + 0.5)) / (coils * 2))]);
  spring.push([sx, bottom + span * 0.08], [sx, bottom]);
  polyline(ctx, spring);

  // Sönümleyici: silindir zemine bağlı, piston kütleye; sıvının koyuluğu sönüm oranıdır.
  const dx = cx + halfW * 0.5;
  const cup = ground - 6;
  const cupTop = cup - (l.compact ? 30 : 44);
  ctx.fillStyle = withAlpha(t.muted, 0.12 + 0.6 * zeta);
  ctx.fillRect(dx - 7, cupTop + 5, 14, cup - cupTop - 5);
  ctx.beginPath();
  ctx.moveTo(dx - 8, cupTop);
  ctx.lineTo(dx - 8, cup);
  ctx.lineTo(dx + 8, cup);
  ctx.lineTo(dx + 8, cupTop);
  ctx.moveTo(dx, cup);
  ctx.lineTo(dx, ground);
  // Piston silindirin içinde kalır: strokun tamamı silindirin boyuna sığdırılır (yalnızca resim).
  const piston = cupTop + 8 + ((cup - cupTop - 14) * (l.reach - (motion?.displacement ?? 0))) / (2 * l.reach);
  ctx.moveTo(dx - 6, piston);
  ctx.lineTo(dx + 6, piston);
  ctx.moveTo(dx, piston);
  ctx.lineTo(dx, bottom);
  ctx.stroke();

  // Kütle
  ctx.fillStyle = t.surface;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  ctx.fillRect(cx - halfW, y - halfH, 2 * halfW, 2 * halfH);
  ctx.strokeRect(cx - halfW, y - halfH, 2 * halfW, 2 * halfH);

  // Denge çizgisi; iki ok da buradan başlar.
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = t.muted;
  line(ctx, cx - edge, eq, cx + edge, eq);
  ctx.restore();
  if (motion) {
    arrow(ctx, cx - arm, eq, motion.displacement, t.dynamic);
    arrow(ctx, cx + arm, eq, motion.force, t.staticColor);
  }
}

function drawDial(ctx: CanvasRenderingContext2D, l: Layout, motion: Motion | null, t: Theme): void {
  const { cx, cy, radius } = l.dial;
  ctx.strokeStyle = t.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = t.muted;
  for (let i = 0; i < 4; i++) {
    const [x0, y0] = handTip(l, (i * Math.PI) / 2, 0.92);
    const [x1, y1] = handTip(l, (i * Math.PI) / 2, 1);
    line(ctx, x0, y0, x1, y1);
  }
  if (motion) {
    // Tuvalin açısı 3 yönünden, ibreninki 12 yönünden ölçülür.
    const from = motion.massHand - Math.PI / 2;
    const to = motion.forceHand - Math.PI / 2;
    ctx.fillStyle = withAlpha(t.mark, 0.3);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius * 0.5, from, to);
    ctx.closePath();
    ctx.fill();
    ctx.lineCap = 'round';
    for (const [angle, scale, width, color] of [
      [motion.forceHand, 0.96, 4, t.staticColor],
      [motion.massHand, MASS_HAND, 6, t.dynamic],
    ] as const) {
      const [x, y] = handTip(l, angle, scale);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      line(ctx, cx, cy, x, y);
    }
  }
  ctx.fillStyle = t.text;
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, 2 * Math.PI);
  ctx.fill();
}

function drawAxes(ctx: CanvasRenderingContext2D, rect: Rect, levels: readonly number[], t: Theme): void {
  ctx.strokeStyle = withAlpha(t.muted, 0.25);
  ctx.lineWidth = 1;
  for (const y of levels) line(ctx, rect.x, y, rect.x + rect.w, y);
  ctx.strokeStyle = t.muted;
  polyline(ctx, [[rect.x, rect.y], [rect.x, rect.y + rect.h], [rect.x + rect.w, rect.y + rect.h]]);
  // Doğal frekans: r = 1
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = withAlpha(t.text, 0.55);
  const x = plotXOf(rect, 1);
  line(ctx, x, rect.y, x, rect.y + rect.h);
  ctx.restore();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, t: Theme): void {
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, theme: Theme): void {
  const { live } = frame;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  drawApparatus(ctx, l, live?.motion ?? null, frame.zeta, theme);
  drawDial(ctx, l, live?.motion ?? null, theme);
  drawAxes(ctx, l.amplitude, [1, 3, 5].map((m) => ratioY(l.amplitude, m)), theme);
  drawAxes(ctx, l.phase, [90, 180].map((p) => phaseY(l.phase, p)), theme);
  if (live) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.dynamic;
    polyline(ctx, live.curves.amplitude);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.mark;
    polyline(ctx, live.curves.phase);
    dot(ctx, plotXOf(l.amplitude, live.r), ratioY(l.amplitude, live.ratio), theme.dynamic, theme);
    dot(ctx, plotXOf(l.phase, live.r), phaseY(l.phase, live.phase), theme.mark, theme);
  }
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, theme);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
