import { PUMP } from '@/lib/sim/npsh.sim';
import { BACKDROP, FONT, haloText, withAlpha, type Measure, type Theme } from '../shared/canvas';
import { between, boilingSpan, bubblesOf, headY, heightY, pipeAxis, pressurePath, type Layout, type Pixel, type SceneState } from './geometry';
import { placeLabels, type Placed, type Tone } from './labels';

/** Çizim sırası ve renkler; konumlar `geometry.ts` ve `labels.ts` içindeki saf işlevlerden gelir. */
export const LEGEND = [
  { swatch: 'line', text: 'Suyun yolu boyunca mutlak basınç yükü (metre su)' },
  { swatch: 'vapor', text: 'Buhar basıncı düzeyi: basınç buraya inince su kaynar' },
  { swatch: 'npsha', text: 'NPSHa: pompa girişindeki basıncın bu düzeyi aşan kısmı' },
  { swatch: 'npshr', text: 'NPSHr: çark gözündeki vadinin derinliği' },
  { swatch: 'ghost', text: 'Kesik çizgi: su kaynamasaydı basıncın ineceği yer' },
  { swatch: 'burst', text: 'Kabarcıkların çöktüğü, metalin oyulduğu yer' },
] as const;

type Ctx = CanvasRenderingContext2D;

function trace(ctx: Ctx, points: readonly Pixel[]): void {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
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
  trace(ctx, points);
  ctx.closePath();
  ctx.fill();
}
function disc(ctx: Ctx, x: number, y: number, r: number, fill: string | null, stroke: string | null = null, width = 1.25): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

/** İki ucu çentikli dikey ölçü */
function bracket(ctx: Ctx, color: string, x: number, from: number, to: number): void {
  line(ctx, color, 3, [[x, from], [x, to]]);
  for (const y of [from, to]) line(ctx, color, 2, [[x - 5, y], [x + 5, y]]);
}

const bubble = (ctx: Ctx, x: number, y: number, r: number, t: Theme): void => disc(ctx, x, y, r, withAlpha(t.staticPale, 0.35), t.staticPale);

function drawPlant(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const { section, x } = l;
  const { surface, bottom, pump: R } = section;
  const axis = heightY(l, s.z);
  const water = withAlpha(t.staticColor, 0.5);
  const pipe = l.compact ? 9 : 13;
  // Depo: üstü açık
  ctx.fillStyle = water;
  ctx.fillRect(3, surface, x.tank - 3, bottom - surface);
  line(ctx, t.muted, 2, [[3, surface - 12], [3, bottom], [x.tank, bottom], [x.tank, surface - 12]]);
  line(ctx, withAlpha(t.staticPale, 0.5), 1, [[x.tank, surface], [x.eye + R + (l.compact ? 15 : 34), surface]], [3, 4]);
  line(ctx, t.staticPale, 1.5, [[3, surface], [x.tank, surface]]);

  const [start, end] = pipeAxis(l, s.z);
  const at = (f: number): Pixel => [start[0] + (end[0] - start[0]) * f, start[1] + (end[1] - start[1]) * f];
  line(ctx, t.muted, pipe + 3, [start, end, [x.eye - R * 0.4, axis]]);
  line(ctx, BACKDROP, pipe, [start, end, [x.eye - R * 0.4, axis]]);
  const wet = s.locked || s.boilsAt === null ? 1 : s.boilsAt;
  line(ctx, water, pipe, wet === 1 ? [start, end, [x.eye - R * 0.4, axis]] : [start, at(wet)]);

  // Pompa: salyangoz, çark ve göz; basma ağzı üstten sağa
  const mouth = R + (l.compact ? 9 : 18);
  const full = s.locked || s.region !== 'starved';
  const casing = (grow: number): void => {
    ctx.beginPath();
    ctx.arc(x.eye, axis, R + grow, 0, 2 * Math.PI);
    ctx.rect(x.eye, axis - R - grow, mouth, pipe + 2 * grow);
    ctx.fill();
  };
  ctx.fillStyle = t.muted;
  casing(1.5);
  ctx.fillStyle = BACKDROP;
  casing(0);
  if (full) {
    ctx.fillStyle = water;
    casing(0);
  }
  const eye = R * 0.3;
  const tip = R * 0.86;
  for (let i = 0; i < 6; i++) {
    const from = (i * Math.PI) / 3 - 0.35;
    const blade = Array.from({ length: 9 }, (_, k): Pixel => {
      const f = k / 8;
      const radius = eye + (tip - eye) * f;
      return [x.eye + radius * Math.cos(from + f * 0.7), axis + radius * Math.sin(from + f * 0.7)];
    });
    line(ctx, t.muted, l.compact ? 2.5 : 3.5, blade);
  }
  disc(ctx, x.eye, axis, eye, null, t.muted, 1.5);

  // z ölçüsü: su yüzeyinden pompanın eksenine
  const mark = x.eye + R + (l.compact ? 15 : 34);
  if (s.z !== 0) {
    line(ctx, t.elevation, 2, [[mark, surface], [mark, axis]]);
    for (const y of [surface, axis]) line(ctx, t.elevation, 2, [[mark - 4, y], [mark + 4, y]]);
  }
  if (s.locked) return;
  if (s.region === 'cavitating') {
    // Kanattaki oyuk, alttaki çizimde kabarcıkların çöktüğü yerin tam üstündedir.
    const { to } = boilingSpan(l, s)!;
    burst(ctx, to, axis, l.compact ? 6 : 8, t);
    for (const [dx, dy, r] of [[-0.12, -0.1, 0.09], [0.08, 0.06, 0.11], [-0.04, 0.16, 0.07], [0.14, -0.14, 0.07]] as const) bubble(ctx, x.eye + dx * R, axis + dy * R, r * R, t);
  }
  if (s.region === 'starved') {
    const n = Math.max(1, Math.round(((1 - wet) * Math.hypot(end[0] - start[0], end[1] - start[1])) / 9));
    for (let i = 0; i < n; i++) bubble(ctx, ...at(wet + ((i + 0.5) / n) * (1 - wet)), pipe * 0.32, t);
  }
}

function drawValley(ctx: Ctx, l: Layout, s: SceneState, t: Theme): void {
  const { chart, x } = l;
  const path = pressurePath(l, s);
  const end = path.at(-1)![0];
  // Yer kılavuzları: girişin ve çark gözünün altında vadinin hangi yeri olduğu
  for (const [px, head] of [[x.inlet, s.inlet], [x.eye, s.region === 'starved' ? s.vapor : s.inlet]] as const) {
    line(ctx, withAlpha(t.muted, 0.35), 1, [[px, heightY(l, s.z) + (px === x.eye ? l.section.pump + 3 : 8)], [px, headY(l, head)]], [2, 5]);
  }
  const ground: Pixel[] = [...path, ...(s.region === 'starved' ? [] : ([[l.width, chart.top]] as Pixel[])), [s.region === 'starved' ? end : l.width, chart.zero], [0, chart.zero]];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, chart.top, l.width, chart.bottom - chart.top);
  ctx.clip();
  area(ctx, withAlpha(t.staticColor, 0.16), ground);
  if (!s.locked) {
    const level = headY(l, s.vapor);
    ctx.fillStyle = withAlpha(t.bad, 0.2);
    ctx.fillRect(0, level, s.region === 'starved' ? end : l.width, chart.zero - level);
    const span = boilingSpan(l, s);
    if (span) {
      const shore = between(path, span.from, span.to);
      area(ctx, withAlpha(t.bad, 0.45), [[span.from, level], ...shore, [span.to, level]]);
      line(ctx, t.staticPale, 1.75, shore, [4, 4]);
    }
    line(ctx, t.bad, 2, [[0, level], [l.width, level]]);
    for (const { x: bx, y, r } of bubblesOf(l, s)) bubble(ctx, bx, y, r, t);
    if (span) {
      line(ctx, t.staticPale, 2.75, [...between(path, 0, span.from), [span.to, level]]);
      if (s.region !== 'starved') line(ctx, t.staticPale, 2.75, between(path, span.to, end));
    } else line(ctx, t.staticPale, 2.75, path);
    if (s.region !== 'starved') {
      bracket(ctx, t.text, x.inlet, headY(l, s.inlet), level);
      line(ctx, withAlpha(t.dynamic, 0.8), 1, [[x.inlet, headY(l, s.inlet)], [x.eye, headY(l, s.inlet)]], [2, 3]);
      bracket(ctx, t.dynamic, x.eye, headY(l, s.inlet), headY(l, s.inlet - PUMP.required));
    }
    if (s.region === 'cavitating' && span) burst(ctx, span.to, level, l.compact ? 9 : 12, t);
  } else line(ctx, t.staticPale, 2.75, path);
  line(ctx, t.muted, 1.5, [[0, chart.zero], [l.width, chart.zero]]);
  ctx.restore();
}

/** Kabarcığın çöktüğü yer: ışınsal çizgiler */
function burst(ctx: Ctx, x: number, y: number, r: number, t: Theme): void {
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.2;
    line(ctx, t.warn, 2, [[x + 0.35 * r * Math.cos(a), y + 0.35 * r * Math.sin(a)], [x + r * Math.cos(a), y + r * Math.sin(a)]]);
  }
}

export function drawScene(ctx: Ctx, l: Layout, s: SceneState, t: Theme): Placed[] {
  ctx.clearRect(0, 0, l.width, l.height);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  drawPlant(ctx, l, s, t);
  drawValley(ctx, l, s, t);
  const measure: Measure = (text, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
  const colors: Record<Tone, string> = { text: t.text, muted: t.muted, water: t.staticPale, vapor: t.bad, npshr: t.dynamic, height: t.elevation, warn: t.warn };
  const labels = placeLabels(l, s, measure);
  ctx.textBaseline = 'middle';
  for (const label of labels) {
    ctx.font = `${label.weight} ${label.size}px ${FONT}`;
    ctx.textAlign = label.align;
    ctx.fillStyle = colors[label.tone];
    haloText(ctx, label.text, label.x, label.y);
  }
  ctx.restore();
  return labels;
}
