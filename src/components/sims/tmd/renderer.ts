import type { Link } from '@/lib/physics/tmd';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import { frequencyX, leanAt, ratioY, type Layout, type Moment, type Pixel } from './geometry';
import { keyAt, type Label } from './labels';

/**
 * Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindedir. Mavi kule, turuncu blok ve onun kuleyi
 * çekişi, gri aynı rüzgârda bloksuz kule, pembe rüzgârın kuvveti. Tepe katının iki yanındaki bantlar tepenin, bloğun
 * arkasındaki bant bloğun ortasının gidip geldiği aralıktır; gri bandın iki yanındaki çentik blok kilitliyken tepenin
 * vardığı yerdir. Kilitliyken bant, çentik, ok ve eğri çizilmez.
 */
export interface SceneFrame {
  link: Link;
  moment: Moment;
  labels: readonly Label[];
  /** `null`: kapı kilitli. Genlik oranları, o anki frekans ve iki eğri. */
  live: {
    r: number;
    tower: number;
    bare: number;
    locked: number;
    block: number | null;
    curve: readonly Pixel[];
    bareCurve: readonly Pixel[];
  } | null;
}

function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function shape(ctx: CanvasRenderingContext2D, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function disc(ctx: CanvasRenderingContext2D, color: string, [x, y]: Pixel, radius: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fill();
}

/** Yatay ok; `dx` sağa artı. Üçgenin ilk köşesi okun ucudur; uç, okun boyundan uzun olmaz. */
function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, color: string): void {
  if (Math.abs(dx) < 0.5) return;
  const head = Math.sign(dx) * Math.min(9, Math.abs(dx));
  for (const [paint, grow] of [[BACKDROP, 2], [color, 0]] as const) {
    if (Math.abs(dx) > Math.abs(head)) line(ctx, paint, 4 + 2 * grow, [[x, y], [x + dx - head, y]]);
    shape(ctx, paint, [[x + dx + Math.sign(dx) * grow, y], [x + dx - head, y - 6 - grow], [x + dx - head, y + 6 + grow]]);
  }
}

/** Ortası eksende duran bant: `ratio` genlikle gidip gelen noktanın süpürdüğü aralık, iki ucunda birer çizgi */
function band(ctx: CanvasRenderingContext2D, l: Layout, ratio: number, top: number, h: number, color: string, alpha: number): void {
  const half = ratio * l.unit;
  ctx.fillStyle = withAlpha(color, alpha);
  ctx.fillRect(l.cx - half, top, 2 * half, h);
  for (const x of [l.cx - half, l.cx + half]) line(ctx, color, 1.5, [[x, top], [x, top + h]]);
}

function drawBands(ctx: CanvasRenderingContext2D, l: Layout, live: NonNullable<SceneFrame['live']>, t: Theme): void {
  const { cap, block } = l;
  band(ctx, l, live.bare, cap.top, cap.h, t.muted, 0.22);
  band(ctx, l, live.tower, cap.top + 3, cap.h - 6, t.staticColor, 0.5);
  for (const side of [-1, 1]) {
    const x = l.cx + side * live.locked * l.unit;
    line(ctx, t.text, 2, [[x, cap.top + cap.h - 3], [x, cap.top + cap.h + 5]]);
  }
  if (live.block !== null) band(ctx, l, live.block, block.top + 3, block.h - 6, t.dynamic, 0.25);
}

function drawTower(ctx: CanvasRenderingContext2D, l: Layout, { tower }: Moment, t: Theme): void {
  const { cap, ground, cx, unit } = l;
  const top = cap.top + cap.h;
  const reach = l.compact ? 60 : 90;
  line(ctx, t.muted, 2, [[cx - reach, ground], [cx + reach, ground]]);
  for (let x = cx - reach + 4; x < cx + reach; x += 9) line(ctx, t.muted, 1, [[x, ground], [x - 5, ground + 6]]);

  const [narrow, wide] = l.compact ? [5, 10] : [6, 13];
  const at = (i: number, side: number): Pixel => {
    const y = ground + ((top - ground) * i) / 16;
    return [cx + tower * unit * leanAt(l, y) + side * (wide + ((narrow - wide) * i) / 16), y];
  };
  const steps = Array.from({ length: 17 }, (_, i) => i);
  const outline = [...steps.map((i) => at(i, -1)), ...steps.map((i) => at(16 - i, 1))];
  shape(ctx, t.surface, outline);
  for (let i = 2; i < 16; i += 2) line(ctx, withAlpha(t.muted, 0.45), 1, [at(i, -1), at(i, 1)]);
  line(ctx, t.muted, 1.75, outline);

  // Tepe katı; koyu kılıf onu kendi bandından ayırır.
  for (const [color, grow] of [[BACKDROP, 2], [t.staticColor, 0]] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(cx + tower * unit - cap.half - grow, cap.top, 2 * (cap.half + grow), cap.h);
  }
}

function drawBlock(ctx: CanvasRenderingContext2D, l: Layout, link: Link, moment: Moment, t: Theme): void {
  if (link === 'none' || moment.block === null) return;
  const { block, rail, cap, cx, unit } = l;
  const tip = cx + moment.tower * unit;
  const x = cx + moment.block * unit;
  const y = block.top + block.h / 2;
  if (link === 'free') {
    const [left, right] = [tip - rail.half, tip + rail.half];
    line(ctx, t.muted, 2.5, [[left, rail.y], [right, rail.y]]);
    for (const post of [left, right]) line(ctx, t.text, 3, [[post, block.top], [post, rail.y]]);

    // Yay soldaki dikmeye bağlıdır; boyu dikme ile bloğun arasıdır.
    const from = x - block.half;
    const gap = from - left;
    const coils = 7;
    line(ctx, t.text, 1.5, [
      [left, y],
      [left + gap * 0.08, y],
      ...Array.from({ length: 2 * coils }, (_, i) => [left + gap * (0.08 + (0.84 * (i + 0.5)) / (2 * coils)), y + (i % 2 ? 6 : -6)] as const),
      [left + gap * 0.92, y],
      [from, y],
    ]);

    // Sönümleyici sağdaki dikmeye bağlıdır: silindir dikmeden, pistonun kolu bloktan gelir. Silindirin boyu yalnızca
    // resimdir; blok dikmeye yaklaşınca kısalır.
    const face = x + block.half;
    const tube = Math.min(l.compact ? 36 : 44, 0.6 * (right - face));
    const [mouth, piston] = [right - tube, right - 0.55 * tube];
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(mouth, y - 6, tube, 12);
    line(ctx, t.text, 1.5, [[mouth, y - 6], [right, y - 6], [right, y + 6], [mouth, y + 6]]);
    line(ctx, t.text, 1.5, [[face, y], [piston, y]]);
    line(ctx, t.text, 3, [[piston, y - 4.5], [piston, y + 4.5]]);
  } else {
    // Kilitli: iki kelepçe bloğu tepe katına bağlar, ray yoktur.
    for (const side of [-1, 1]) {
      const face = x + side * block.half;
      shape(ctx, t.text, [[face, y + 2], [face + side * 6, cap.top], [face, cap.top]]);
    }
  }
  ctx.fillStyle = t.dynamic;
  ctx.fillRect(x - block.half, block.top, 2 * block.half, block.h + (link === 'locked' ? 4 : 0));
}

function drawForces(ctx: CanvasRenderingContext2D, l: Layout, moment: Moment, t: Theme): void {
  const { force, cx, unit } = l;
  const from = (y: number): number => cx + moment.tower * unit * leanAt(l, y);
  arrow(ctx, from(force.wind), force.wind, moment.wind * force.full, t.mark);
  arrow(ctx, from(force.pull), force.pull, moment.pull * force.full, t.dynamic);
}

function drawPlot(ctx: CanvasRenderingContext2D, l: Layout, live: SceneFrame['live'], t: Theme): void {
  const { plot } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  for (const m of [10, 20]) line(ctx, withAlpha(t.muted, 0.22), 1, [[plot.x, ratioY(plot, m)], [right, ratioY(plot, m)]]);
  line(ctx, t.muted, 1.5, [[plot.x, plot.y], [plot.x, bottom], [right, bottom]]);
  for (const r of [0.8, 0.9, 1.1, 1.2]) line(ctx, t.muted, 1, [[frequencyX(plot, r), bottom], [frequencyX(plot, r), bottom + 3]]);
  line(ctx, withAlpha(t.text, 0.55), 1, [[frequencyX(plot, 1), plot.y], [frequencyX(plot, 1), bottom]], [5, 4]);
  if (!live) return;
  line(ctx, t.muted, 2, live.bareCurve);
  line(ctx, t.staticColor, 3, live.curve);
  // O anki frekans: aynı rüzgârda bloksuz kule ile bu kule
  const at = (ratio: number): Pixel => [frequencyX(plot, live.r), ratioY(plot, ratio)];
  line(ctx, t.text, 1.25, [at(live.bare), at(live.tower)], [2, 3]);
  disc(ctx, BACKDROP, at(live.bare), 5.5);
  disc(ctx, t.muted, at(live.bare), 4);
  disc(ctx, t.text, at(live.tower), 7);
  disc(ctx, t.staticColor, at(live.tower), 5);
  for (const [row, color, width] of [[0, t.staticColor, 3], [1, t.muted, 2]] as const) {
    const { x, y, w } = keyAt(l, row);
    line(ctx, color, width, [[x, y], [x + w, y]]);
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, frame: SceneFrame, t: Theme): void {
  const { live, moment } = frame;
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  drawPlot(ctx, l, live, t);
  if (live) drawBands(ctx, l, live, t);
  drawTower(ctx, l, moment, t);
  drawBlock(ctx, l, frame.link, moment, t);
  if (live) drawForces(ctx, l, moment, t);
  ctx.setLineDash([]);
  const tones: Record<Label['tone'], string> = { tower: t.staticColor, block: t.dynamic, bare: t.muted, wind: t.mark, muted: t.muted };
  ctx.textBaseline = 'middle';
  for (const label of frame.labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
}
