import { BARS, HEIGHT, onLeft, PANEL, reactions, SPAN, type Bar, type Found, type Point } from '@/lib/physics/truss';
import { BACKDROP, FONT, haloText, withAlpha, type Theme } from '../shared/canvas';
import {
  barArrow, CLEAR, FOOT, forcesAt, inZoom, loadArrow, mapOf, onBar, place, reactionArrow, zoomFrame, type Arrow, type Frame, type Layout, type Px,
} from './geometry';
import { armOf, placeLabels, type Placed, type SceneState, type Tone } from './labels';

/**
 * Çizim sırası ve renkler; bütün konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. Çekme turuncu,
 * basma mavi, dış kuvvetler beyaz, raptiye ve kolları pembe, kesim sarıdır.
 */
/** Kesimin sağında kalan parçanın saydamlığı; denklemden düşen iki ok biraz daha belirgindir */
const FADED = 0.3;
const DROPPED = 0.4;
const STEEL = '#8e9bb5';

function path(ctx: CanvasRenderingContext2D, points: readonly Px[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
}
function line(ctx: CanvasRenderingContext2D, color: string, width: number, points: readonly Px[], dash: number[] = []): void {
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  path(ctx, points);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Uç üçgeni ve gövde. Boyu ölçeklidir; kısa okta uç da küçülür. */
function arrow(ctx: CanvasRenderingContext2D, color: string, width: number, { tail, tip }: Arrow): void {
  const length = Math.hypot(tip[0] - tail[0], tip[1] - tail[1]);
  if (length < 1) return;
  const [ux, uy] = [(tip[0] - tail[0]) / length, (tip[1] - tail[1]) / length];
  const size = Math.min(width * 2.6, length * 0.75);
  const neck: Px = [tip[0] - ux * size, tip[1] - uy * size];
  ctx.fillStyle = color;
  path(ctx, [tip, [neck[0] - uy * size * 0.5, neck[1] + ux * size * 0.5], [neck[0] + uy * size * 0.5, neck[1] - ux * size * 0.5]]);
  ctx.closePath();
  ctx.fill();
  line(ctx, color, width, [tail, neck]);
}

const colorOf = (force: number, theme: Theme): string => (force > 0 ? theme.dynamic : theme.staticColor);

export function drawScene(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const labels = placeLabels(l, s, (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  });
  const labelled = (id: string) => labels.find((label) => label.id === id);
  drawOverview(ctx, l, s, theme, labelled);
  drawZoom(ctx, l, s, theme, labelled);

  const tones: Record<Tone, string> = { text: theme.text, muted: theme.muted, pin: theme.mark, tension: theme.dynamic, compression: theme.staticColor };
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = tones[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  return labels;
}

/** Çubuğun kesimin solunda ya da sağında kalan parçası; o yanda hiç yoksa `null` */
function partOf(bar: Bar, x: number, side: 'left' | 'right'): [Point, Point] | null {
  if (side === 'left') return bar.from.x >= x ? null : [bar.from, bar.to.x <= x ? bar.to : onBar(bar, x)];
  return bar.to.x <= x ? null : [bar.from.x >= x ? bar.from : onBar(bar, x), bar.to];
}

function drawSupport(ctx: CanvasRenderingContext2D, [x, y]: Px, roller: boolean, theme: Theme): void {
  const floor = y + FOOT - 2;
  ctx.fillStyle = theme.surface;
  ctx.strokeStyle = theme.muted;
  ctx.lineWidth = 1.5;
  if (roller) {
    const r = (floor - y - 2) / 2;
    ctx.beginPath();
    ctx.arc(x, floor - r, r, 0, Math.PI * 2);
  } else {
    path(ctx, [[x, y + 1], [x - 7, floor], [x + 7, floor]]);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  line(ctx, theme.muted, 1.5, [[x - 9, floor], [x + 9, floor]]);
}

/** Raptiye üstten görünür: geniş baş, ortasında çıkıntı ve parıltı */
function drawPin(ctx: CanvasRenderingContext2D, [x, y]: Px, r: number, theme: Theme): void {
  const disc = (color: string, radius: number, dx = 0, dy = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  disc(BACKDROP, r + 2);
  disc(theme.mark, r);
  disc(withAlpha(BACKDROP, 0.35), r * 0.58);
  disc('#ffffff', r * 0.2, -r * 0.28, -r * 0.32);
}

/**
 * Bir moment kolu ya da ölçü: iki ucunda çentik. Çizgi, üstüne yazılan değerin arkasında kesilir; değer kısa kola
 * sığmayıp yanına yazıldıysa bütündür. Yatayda soldan sağa, düşeyde alttan üste verilir.
 */
function drawSpan(ctx: CanvasRenderingContext2D, color: string, from: Px, to: Px, label: Placed | undefined): void {
  const flat = from[1] === to[1];
  const [dx, dy] = flat ? [0, 4] : [4, 0];
  const box = label?.box;
  const gap: [Px, Px] | null = !box ? null : flat ? [[box.left - 3, from[1]], [box.right + 3, from[1]]] : [[from[0], box.bottom + 2], [from[0], box.top - 2]];
  if (gap && (!flat || (gap[0][0] > from[0] && gap[1][0] < to[0]))) {
    line(ctx, color, 1.5, [from, gap[0]]);
    line(ctx, color, 1.5, [gap[1], to]);
  } else line(ctx, color, 1.5, [from, to]);
  for (const [x, y] of [from, to]) line(ctx, color, 1.5, [[x - dx, y - dy], [x + dx, y + dy]]);
}

type Labelled = (id: string) => Placed | undefined;

function drawOverview(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, labelled: Labelled): void {
  const f = l.over;
  const at = (x: number, y = 0): Px => place(f, { x, y });
  const { sought } = forcesAt(s.x, s.a, s.seek);
  const pin = s.locked ? null : sought.pin;

  // Kollar: raptiyeden sol tepkiye ve sol parçadaki yüke. Raptiye yokken aynı satırda gözlerin ölçüsü durur.
  if (pin) {
    const [px, py] = place(f, pin);
    const span = (node: number, y: number, id: string) => {
      const x = at(node)[0];
      line(ctx, withAlpha(theme.mark, 0.55), 1, [[x, y], [x, f.base]], [2, 3]);
      drawSpan(ctx, theme.mark, [x, y], [px, y], labelled(id));
    };
    if (s.texts.armLoad) span(s.a, l.arms.load, 'armLoad');
    span(0, l.arms.left, 'armLeft');
    line(ctx, withAlpha(theme.mark, 0.55), 1, [[px, s.texts.armLoad ? l.arms.load : l.arms.left], [px, py]], [2, 3]);
  } else {
    for (let k = 0; k < SPAN / PANEL; k++) drawSpan(ctx, withAlpha(theme.muted, 0.6), [at(k * PANEL)[0], l.arms.left], [at((k + 1) * PANEL)[0], l.arms.left], labelled(`panel${k}`));
  }

  const map = s.locked ? [] : mapOf(s.seek, s.a);
  for (const side of ['right', 'left'] as const) {
    ctx.globalAlpha = side === 'left' || s.locked ? 1 : FADED;
    for (const bar of BARS) {
      const part = partOf(bar, s.x, side);
      if (!part) continue;
      const entry = map.find((known) => known.bar === bar);
      line(ctx, entry ? colorOf(entry.force, theme) : STEEL, entry ? entry.width : 2, part.map((p) => place(f, p)));
    }
    ctx.fillStyle = theme.text;
    for (const node of new Set(BARS.flatMap((bar) => [`${bar.from.x} ${bar.from.y}`, `${bar.to.x} ${bar.to.y}`]))) {
      const [x, y] = node.split(' ').map(Number) as [number, number];
      if (onLeft(x, s.x) !== (side === 'left')) continue;
      ctx.beginPath();
      ctx.arc(...at(x, y), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const { left, right } = reactions(s.a);
    const [support, force] = side === 'left' ? [0, left] : [SPAN, right];
    drawSupport(ctx, at(support), side === 'right', theme);
    arrow(ctx, theme.text, 2.5, reactionArrow(f, support, force));
    if (onLeft(s.a, s.x) === (side === 'left')) arrow(ctx, theme.text, 3, loadArrow(f, s.a));
  }
  ctx.globalAlpha = 1;
  if (s.locked) return;
  line(ctx, theme.warn, 1.75, [[at(s.x)[0], at(0, HEIGHT)[1] - 9], [at(s.x)[0], f.base + 9]], [5, 3]);
  if (pin) drawPin(ctx, place(f, pin), l.compact ? 5.5 : 7, theme);
}

function drawZoom(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, labelled: Labelled): void {
  const { box } = l.zoom;
  const f = zoomFrame(l, s.x);
  const shift = s.locked ? 0 : l.zoom.shift * s.open;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 8);
  ctx.fillStyle = 'rgb(255 255 255 / 0.035)';
  ctx.fill();
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.clip();

  for (const side of ['right', 'left'] as const) {
    const dx = side === 'right' ? shift : 0;
    ctx.globalAlpha = side === 'left' || s.locked ? 1 : 1 - (1 - FADED) * s.open;
    const parts = BARS.flatMap((bar) => partOf(bar, s.x, side) ?? []);
    for (const [color, width] of [[BACKDROP, l.compact ? 10 : 12], [STEEL, l.compact ? 7 : 9]] as const) {
      for (let i = 0; i < parts.length; i += 2) line(ctx, color, width, [place(f, parts[i]!, dx), place(f, parts[i + 1]!, dx)]);
    }
    for (const { x, y } of parts.filter((p) => p.y === 0 || p.y === HEIGHT)) {
      if (Math.abs(x - s.x) < 1e-9) continue;
      ctx.beginPath();
      ctx.arc(...place(f, { x, y }, dx), l.compact ? 5 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = theme.surface;
      ctx.strokeStyle = theme.text;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }
    const support = side === 'left' ? 0 : SPAN;
    drawSupport(ctx, place(f, { x: support, y: 0 }, dx), side === 'right', theme);
  }
  ctx.globalAlpha = 1;

  const { sought, others } = forcesAt(s.x, s.a, s.seek);
  const pin = s.locked ? null : sought.pin;
  // Yükseklik: raptiye varsa aranan çubuğun moment kolu.
  const arm = armOf(s, pin);
  drawSpan(ctx, pin ? theme.mark : withAlpha(theme.muted, 0.7), place(f, { x: arm, y: 0 }), place(f, { x: arm, y: HEIGHT }), labelled('height'));
  if (!s.locked) {
    drawCut(ctx, l, s, theme, f);
    if (pin) {
      // Aranmayan iki çubuğun doğruları: kesik uçlarından raptiyeye
      for (const { bar } of others) line(ctx, theme.mark, 1.5, [place(f, onBar(bar, s.x)), place(f, pin)], [4, 3]);
      drawPin(ctx, place(f, pin), l.compact ? 8 : 10, theme);
    }
  }
  ctx.restore();
}

/** Kesim çizgisi, sol parçanın dış kuvvetleri ve üç kesik uçtaki oklar */
function drawCut(ctx: CanvasRenderingContext2D, l: Layout, s: SceneState, theme: Theme, f: Frame): void {
  const { cut, base, scale } = l.zoom;
  line(ctx, theme.warn, 1.75, [[cut, base - HEIGHT * scale - 13], [cut, base + 9]], [6, 4]);
  if (inZoom(l, s.x, 0)) arrow(ctx, theme.text, 3, reactionArrow(f, 0, reactions(s.a).left));
  if (onLeft(s.a, s.x) && inZoom(l, s.x, s.a)) arrow(ctx, theme.text, 3.5, loadArrow(f, s.a));

  const { sought, others } = forcesAt(s.x, s.a, s.seek);
  const pull = (found: Found, width: number, alpha: number): Arrow => {
    const shape = barArrow(f, s.x, found);
    ctx.globalAlpha = alpha * s.open;
    line(ctx, BACKDROP, width + 4, [shape.tail, shape.tip]);
    arrow(ctx, colorOf(found.force, theme), width, shape);
    ctx.globalAlpha = 1;
    return shape;
  };
  for (const other of others) pull(other, 4, DROPPED);
  const { tail, tip } = pull(sought, 5, 1);
  if (sought.pin) return;
  // Çaprazın düşey bileşeni: okun uzak ucunun hizasında, dış kuvvetlerin düşey toplamı kadar.
  const [near, far] = sought.force > 0 ? [tail, tip] : [tip, tail];
  line(ctx, withAlpha(theme.text, 0.5), 1, [near, [far[0], near[1]]], [2, 3]);
  arrow(ctx, theme.text, 2, { tail: [far[0], tail[1]], tip: [far[0], tip[1]] });
}
