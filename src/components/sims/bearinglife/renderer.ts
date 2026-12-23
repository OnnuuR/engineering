import { BEARINGS } from '@/lib/sim/bearinglife.sim';
import { FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { CURSOR, FAILURE_ORDER, POLE, centerOf, onRuler, rulerX, type Layout } from './geometry';
import { TICKS, type Label } from './labels';
import { CAGE_RATIO } from './loop';

/**
 * Pano ve zaman cetveli. Çalışan rulman mavi bilezikler ve dönen beyaz bilyelerdir; yorulanın bilyeleri çizilmez,
 * bilezikleri söner ve üstüne kırmızı çarpı gelir. Pembe bayrak L₁₀ ömrüdür (cetvele sığmıyorsa sağ uçta sağı gösteren
 * ok), beyaz çubuk geçen süre, ucundaki üçgen imleçtir. Kilitliyken pano sağlamdır; bayrak, çubuk ve imleç yoktur.
 */
export const LEGEND = [
  { swatch: 'running', text: 'Çalışan rulman (dönüşü ağır çekim)' },
  { swatch: 'failed', text: 'Yorulmuş rulman' },
  { swatch: 'flag', text: 'L₁₀ bayrağı' },
  { swatch: 'now', text: 'Geçen süre; ucunda imleç' },
] as const;

interface SceneFrame {
  locked: boolean;
  /** Yorulmuş rulman sayısı */
  failed: number;
  /** Geçen süre ve L₁₀ ömrü [saat] */
  elapsed: number;
  lifeHours: number;
  /** İç bileziğin attığı tur (ekranda) */
  turns: number;
  labels: readonly Label[];
}

/** Hücrenin kenarına oranla yarıçaplar */
const RADII = { outer: 0.41, inner: 0.17, pitch: 0.29, ball: 0.075, cross: 0.24 } as const;
export const BALLS = 7;

const colorOf = (tone: Label['tone'], t: Theme): string =>
  ({ failed: t.bad, running: t.staticColor, flag: t.mark, now: t.text, muted: t.muted })[tone];

/** Dış ve iç bilezik */
function rings(ctx: CanvasRenderingContext2D, l: Layout, places: readonly number[], color: string): void {
  const { cell } = l.panel;
  ctx.beginPath();
  for (const place of places) {
    const [x, y] = centerOf(l, place);
    for (const radius of [RADII.outer * cell, RADII.inner * cell]) {
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, cell * 0.06);
  ctx.stroke();
}

function drawPanel(ctx: CanvasRenderingContext2D, l: Layout, failed: number, turns: number, t: Theme): void {
  const { cell } = l.panel;
  const [stopped, working] = [FAILURE_ORDER.slice(0, failed), FAILURE_ORDER.slice(failed, BEARINGS)];
  rings(ctx, l, stopped, withAlpha(t.muted, 0.35));
  rings(ctx, l, working, t.staticColor);

  // Bilyeler: her rulman kendi açısından başlar, yoksa bütün pano tek bir desen gibi dönerdi.
  const balls = new Path2D();
  const [pitch, ball] = [RADII.pitch * cell, Math.max(1.5, RADII.ball * cell)];
  for (const place of working) {
    const [x, y] = centerOf(l, place);
    const start = place * 2.4 + 2 * Math.PI * CAGE_RATIO * turns;
    for (let i = 0; i < BALLS; i++) {
      const a = start + (2 * Math.PI * i) / BALLS;
      const [bx, by] = [x + pitch * Math.cos(a), y + pitch * Math.sin(a)];
      balls.moveTo(bx, by);
      balls.arc(bx, by, ball, 0, 2 * Math.PI);
    }
  }
  ctx.fillStyle = t.text;
  ctx.fill(balls);

  const arm = RADII.cross * cell;
  ctx.beginPath();
  for (const place of stopped) {
    const [x, y] = centerOf(l, place);
    ctx.moveTo(x - arm, y - arm);
    ctx.lineTo(x + arm, y + arm);
    ctx.moveTo(x + arm, y - arm);
    ctx.lineTo(x - arm, y + arm);
  }
  ctx.strokeStyle = t.bad;
  ctx.lineWidth = Math.max(2, cell * 0.075);
  ctx.stroke();
}

function triangle(ctx: CanvasRenderingContext2D, corners: ReadonlyArray<readonly [number, number]>, color: string): void {
  const path = new Path2D();
  corners.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
  path.closePath();
  ctx.fillStyle = color;
  ctx.fill(path);
}

/** Bayrağın flaması: direkten ucuna ve boyunun yarısı [px]; cetvelin yan payından kısadır. */
const PENNANT = { length: 9, half: 5 };

function drawRuler(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  const { x0, x1, top, thick, tickRow } = l.ruler;
  const bottom = top + thick;
  ctx.strokeStyle = withAlpha(t.muted, 0.5);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const hours of TICKS) {
    const x = rulerX(l, hours);
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, tickRow - l.font / 2 - 2);
  }
  ctx.stroke();
  ctx.fillStyle = t.border;
  ctx.fillRect(x0, top, x1 - x0, thick);
  if (frame.locked) return;

  const now = rulerX(l, frame.elapsed);
  ctx.fillStyle = t.text;
  if (now > x0) ctx.fillRect(x0, top, now - x0, thick);
  triangle(ctx, [[now, bottom + 1], [now - 6, bottom + CURSOR + 1], [now + 6, bottom + CURSOR + 1]], t.text);

  // Bayrak: direk çubuğu keser, flama tepesindedir. Cetvele sığmayan ömürde direk yoktur, ok sağ uçtan dışarı bakar.
  const out = !onRuler(frame.lifeHours);
  const x = out ? x1 : rulerX(l, frame.lifeHours);
  const mast = top - POLE + 2;
  const middle = mast + PENNANT.half;
  triangle(ctx, [[x, mast], [x + PENNANT.length, middle], [x, mast + 2 * PENNANT.half]], t.mark);
  ctx.strokeStyle = t.mark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(out ? x - 18 : x, out ? middle : mast);
  ctx.lineTo(x, out ? middle : bottom);
  ctx.stroke();
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'round';
  drawPanel(ctx, l, frame.locked ? 0 : frame.failed, frame.turns, t);
  ctx.lineCap = 'butt';
  drawRuler(ctx, l, frame, t);
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colorOf(label.tone, t);
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
