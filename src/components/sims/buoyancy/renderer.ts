import { BOAT, TANK } from '@/lib/physics/buoyancy';
import { BACKDROP, CASING, measureIn, withAlpha, writeLabel, type Box, type Theme } from '../shared/canvas';
import { arrowsOf, bodyBox, cupLevel, hullSlice, pixelY, ropeOf, type Arrow, type Layout, type Pixel, type SceneState } from './geometry';
import { MARKS, placeLabels, type Placed, type Tone } from './labels';

/** Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'force', text: 'F_k: suyun yukarı ittiği kuvvet' },
  { swatch: 'weight', text: 'W: cismin ağırlığı (oklar aynı ölçekte)' },
  { swatch: 'hatch', text: 'Taralı: batan hacim V_b; cisim bu kadar suyun yerini alır' },
  { swatch: 'start', text: 'Kesikli çizgi: cisim sandaldayken suyun düzeyi' },
] as const;

type Ctx = CanvasRenderingContext2D;

function trace(ctx: Ctx, points: readonly Pixel[], close = false): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}
function line(ctx: Ctx, color: string, width: number, points: readonly Pixel[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}
function area(ctx: Ctx, color: string, points: readonly Pixel[]): void {
  ctx.fillStyle = color;
  trace(ctx, points, true);
  ctx.fill();
}
const corners = ({ left, right, top, bottom }: Box): Pixel[] => [[left, bottom], [left, top], [right, top], [right, bottom]];

/** Çokgenin içini çapraz çizgilerle tarar. */
function hatch(ctx: Ctx, points: readonly Pixel[], color: string, spacing: number): void {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (right - left < 0.5 || bottom - top < 0.5) return;
  ctx.save();
  trace(ctx, points, true);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let d = left - (bottom - top); d < right; d += spacing) {
    ctx.moveTo(d, bottom);
    ctx.lineTo(d + (bottom - top), top);
  }
  ctx.stroke();
  ctx.restore();
}

/** Batan hacim: su mavisi zemin üstünde tarama; cismin şimdi batırdığı parlak, öbür yerde batıracağı soluktur. */
function displaced(ctx: Ctx, points: readonly Pixel[], t: Theme, now = true): void {
  area(ctx, withAlpha(t.staticColor, now ? 0.35 : 0.1), points);
  hatch(ctx, points, withAlpha(t.staticPale, now ? 0.9 : 0.28), 7);
}

function arrow(ctx: Ctx, color: string, width: number, { tail, tip }: Arrow): void {
  const length = Math.abs(tip[1] - tail[1]);
  if (length < 0.5) return;
  const way = Math.sign(tip[1] - tail[1]);
  const head = Math.min(2.6 * width, length);
  const wing = Math.min(1.6 * width, head);
  const neck = tip[1] - way * head;
  const point: Pixel[] = [tip, [tip[0] - wing, neck], [tip[0] + wing, neck]];
  // Koyu kılıf: ok, cismin ve taramanın üstünden geçerken de okunur.
  line(ctx, CASING, width + 3, [tail, [tail[0], neck]]);
  line(ctx, CASING, 3, [...point, tip]);
  if (length > head) line(ctx, color, width, [tail, [tail[0], neck]]);
  area(ctx, color, point);
}

function drawTank(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const { tank } = l;
  const level = pixelY(l, s.level);
  area(ctx, withAlpha(t.staticColor, 0.3), corners({ left: tank.left, right: tank.right, top: level, bottom: tank.floor }));
  line(ctx, t.staticPale, 1.5, [[tank.left, level], [tank.right, level]]);
  // Cetvel: kabın sol duvarında, tabandan ölçülen su derinliği
  for (let mark = 0; mark <= 240; mark += 10) {
    const long = (MARKS as readonly number[]).includes(mark);
    line(ctx, withAlpha(t.muted, long ? 0.9 : 0.45), 1, [[tank.left - (long ? (l.compact ? 4 : 8) : l.compact ? 2 : 4), pixelY(l, mark / 1000)], [tank.left, pixelY(l, mark / 1000)]]);
  }
  const rim = pixelY(l, 0.25);
  line(ctx, t.muted, 2, [[tank.left, rim], [tank.left, tank.floor], [tank.right, tank.floor], [tank.right, rim]]);
}

function drawBoat(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const shell = hullSlice(l, s, 0, BOAT.height);
  area(ctx, BACKDROP, shell);
  if (!s.locked && s.boatShare > 0) displaced(ctx, hullSlice(l, s, s.hull.empty, s.hull.draft), t);
  line(ctx, t.dynamic, 3, [shell[1]!, shell[0]!, shell[3]!, shell[2]!]);
}

function drawCrane(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const box = bodyBox(l, s);
  const x = (box.left + box.right) / 2;
  const color = withAlpha(t.muted, 0.8);
  line(ctx, color, 2, [[l.tank.left, l.beam], [l.tank.right, l.beam]]);
  area(ctx, color, corners({ left: x - 7, right: x + 7, top: l.beam - 3, bottom: l.beam + 3 }));
  const rope = ropeOf(l, s);
  if (rope) line(ctx, t.text, 1.25, [rope.tail, rope.tip]);
}

function drawBody(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const box = bodyBox(l, s);
  // Yoğun cismin grisi daha doludur; suyun içindeki parçası taralıdır.
  area(ctx, BACKDROP, corners(box));
  area(ctx, withAlpha(t.loss, 0.25 + (0.6 * s.rho) / 3000), corners(box));
  if (!s.locked && s.bodyShare > 0) hatch(ctx, corners({ ...box, top: box.bottom - (s.bodyShare / TANK.side / s.side) * l.scale }), withAlpha(t.staticPale, 0.75), 7);
  line(ctx, t.text, 1.5, [...corners(box), [box.left, box.bottom]]);
}

/** İki ölçü kabı: cismin iki yerde batırdığı hacimler. Şimdiki hacim parlaktır, öbürü soluk. */
function drawCups(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const { cups, tank } = l;
  for (const [i, now, all] of [[0, s.boatShare, s.inBoat], [1, s.bodyShare, s.inWater]] as const) {
    const left = cups.left[i];
    const fill = (volume: number): Pixel[] => corners({ left, right: left + cups.width, top: tank.floor - cupLevel(l, volume), bottom: tank.floor });
    displaced(ctx, fill(all), t, false);
    if (now > 0) displaced(ctx, fill(now), t);
    line(ctx, withAlpha(t.staticPale, 0.7), 1.5, [[left, tank.floor - cupLevel(l, all)], [left + cups.width, tank.floor - cupLevel(l, all)]]);
    line(ctx, t.muted, 2, [[left, tank.floor - cups.height], [left, tank.floor], [left + cups.width, tank.floor], [left + cups.width, tank.floor - cups.height]]);
  }
}

export function drawScene(ctx: Ctx, l: Layout, s: SceneState, t: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawTank(ctx, l, s, t);
  drawBoat(ctx, l, s, t);
  drawCrane(ctx, l, s, t);
  drawBody(ctx, l, s, t);
  if (!s.locked) {
    drawCups(ctx, l, s, t);
    const start = pixelY(l, s.start);
    if (s.start > s.level) line(ctx, t.warn, 1.75, [[l.tank.left, start], [l.tank.right, start]], [6, 4]);
    const { weight, buoyancy } = arrowsOf(l, s);
    const width = l.compact ? 4 : 5;
    arrow(ctx, t.text, width, weight);
    if (buoyancy) arrow(ctx, t.staticColor, width, buoyancy);
  }
  const colors: Record<Tone, string> = { text: t.text, muted: t.muted, water: t.staticPale, force: t.staticColor, start: t.warn };
  const labels = placeLabels(l, s, measureIn(ctx));
  for (const label of labels) writeLabel(ctx, label, colors[label.tone]);
  ctx.restore();
  return labels;
}
