import type { Phase } from '@/lib/physics/phasechange';
import type { Diagram } from '@/lib/sim/phasechange.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { curvesOf, fillOf, levelY, volumeX, type Layout, type Pixel, type Rect } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneTexts {
  /** Düşey eksenin o anki değeri: T-v'de sıcaklık, P-v'de basınç */
  level: string;
  phase: string;
  /** T-v'de eşbasınç eğrisinin adı */
  pressure: string;
  v: string;
  mass: string;
  volume: string;
}

export interface SceneState {
  diagram: Diagram;
  /** [kPa], [kJ/kg], [m³/kg] */
  p: number;
  q: number;
  v: number;
  phase: Phase;
  /** Buharın payları, 0 ile 1 arası */
  steamMass: number;
  steamVolume: number;
  /** `null`: kapı kilitli; kubbe, yol, nokta, silindirin içi, şeritlerin bölünmesi ve değerler çizilmez. */
  texts: SceneTexts | null;
}

export type Tone = 'text' | 'muted' | 'point';
type Align = 'left' | 'right' | 'center';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: Align;
  size: number;
  weight: number;
  tone: Tone;
  box: Box;
}

/** Karışım bölgesinin çizimdeki kısa adı; tablo ve özet "su-buhar karışımı" der. */
export const MIXTURE = 'karışım';
export const LEVEL_TICKS: Readonly<Record<Diagram, readonly number[]>> = { tv: [0, 50, 100, 150, 200], pv: [0, 500, 1000] };
export const VOLUME_TICKS = [0, 0.5, 1, 1.5, 2] as const;
/** Alt simgenin satırın altına taşan payı, yazı boyunun katı (`writeLabel`): v_f ile v_g'nin yeri bununla aranır. */
const SUB_BELOW = 0.115;

/** Doğru parçası, `pad` kadar büyütülmüş kutudan geçiyor mu (Liang-Barsky)? */
function crosses(a: Pixel, b: Pixel, box: Box, pad: number): boolean {
  let [from, to] = [0, 1];
  for (const [at, step, low, high] of [
    [a[0], b[0] - a[0], box.left - pad, box.right + pad],
    [a[1], b[1] - a[1], box.top - pad, box.bottom + pad],
  ] as const) {
    if (step === 0) {
      if (at <= low || at >= high) return false;
      continue;
    }
    const [one, two] = [(low - at) / step, (high - at) / step];
    from = Math.max(from, Math.min(one, two));
    to = Math.min(to, Math.max(one, two));
    if (from >= to) return false;
  }
  return true;
}

const around = ([x, y]: Pixel, r: number): Box => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });
const boxOf = ({ x, y, w, h }: Rect): Box => ({ left: x, right: x + w, top: y, bottom: y + h });

interface Obstacles {
  /** Adı, köşeleri ve kalınlığının yarısı */
  lines: Array<[string, readonly Pixel[], number]>;
  boxes: Array<[string, Box]>;
}

/** Yazıların binmemesi gereken çizimler */
function obstaclesOf(l: Layout, s: SceneState): Obstacles {
  const boxes: Array<[string, Box]> = [
    ['gösterge', boxOf(l.gauge)], ['silindir', boxOf(l.cylinder)], ['kütle şeridi', boxOf(l.bands.mass)], ['hacim şeridi', boxOf(l.bands.volume)],
  ];
  if (!s.texts) return { lines: [], boxes };
  const { dome, isobar, ends, point } = curvesOf(l, s);
  return {
    lines: [
      ['sıvı kolu', dome[0], 1], ['buhar kolu', dome[1], 1], ['yol', isobar, 1.5],
      ['düşey kılavuz', [point, [point[0], l.cylinder.y]], 0.5],
      ['yatay kılavuz', [[l.gauge.x + l.gauge.w, point[1]], point], 0.5],
    ],
    boxes: [...boxes, ['doymuş sıvı ucu', around(ends[0], 4)], ['doymuş buhar ucu', around(ends[1], 4)], ['durum noktası', around(point, 7)]],
  };
}

/** Kutuya binen çizimlerin adları */
function hits({ lines, boxes }: Obstacles, box: Box): string[] {
  return [
    ...lines.filter(([, points, half]) => points.some((b, i) => i > 0 && crosses(points[i - 1]!, b, box, half))).map(([name]) => name),
    ...boxes.filter(([, other]) => overlaps(box, other, 0)).map(([name]) => name),
  ];
}

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { plot, gauge, cylinder, bands, font } = l;
  const make = (id: string, text: string, [x, y]: Pixel, align: Align, tone: Tone, weight: number): Placed => {
    const box = textBox(x, y, measure(text, font, weight), font, align, 'middle');
    if (text.includes('_')) box.bottom += SUB_BELOW * font;
    return { id, text, x, y, align, size: font, weight, tone, box };
  };
  const put = (id: string, text: string, at: Pixel, align: Align, tone: Tone, weight = 400) => placed.push(make(id, text, at, align, tone, weight));
  const bottom = plot.y + plot.h;
  const under = cylinder.y + cylinder.h;
  for (const value of LEVEL_TICKS[s.diagram]) put(`y${value}`, String(value), [gauge.x - 4, levelY(l, s.diagram, value)], 'right', 'muted');
  for (const value of VOLUME_TICKS) put(`v${value}`, value === 0 ? '0' : value.toFixed(1).replace('.', ','), [volumeX(l, value), under + 12], 'center', 'muted');
  if (!s.texts) {
    put('level', s.diagram === 'tv' ? 'T (°C)' : 'P (kPa)', [6, 12], 'left', 'muted');
    put('v', 'v (m³/kg)', [plot.x + plot.w, under + 27], 'right', 'muted');
    put('mass', 'Kütle', [bands.mass.x, bands.mass.y - 9], 'left', 'text');
    put('volume', 'Hacim', [bands.volume.x, bands.volume.y - 9], 'left', 'text');
    return placed;
  }

  put('level', s.texts.level, [6, 12], 'left', 'point', 700);
  put('phase', s.texts.phase, [l.width - 6, 12], 'right', 'text', 700);
  // Hacmin değeri pistonun altındadır, onunla birlikte kayar.
  const half = measure(s.texts.v, font, 700) / 2;
  put('v', s.texts.v, [Math.min(l.width - 6 - half, Math.max(6 + half, fillOf(l, s).face)), under + 27], 'center', 'point', 700);
  put('mass', s.texts.mass, [bands.mass.x, bands.mass.y - 9], 'left', 'text');
  put('volume', s.texts.volume, [bands.volume.x, bands.volume.y - 9], 'left', 'text');

  // Diyagramın içindeki adlar: ilk boş yere yazılır, hiçbiri boş değilse yazılmaz.
  const blocked = obstaclesOf(l, s);
  const first = (id: string, text: string, spots: ReadonlyArray<readonly [x: number, y: number, align: Align]>, tone: Tone) => {
    for (const [x, y, align] of spots) {
      const label = make(id, text, [x, y], align, tone, 400);
      const { box } = label;
      const inside = box.left > plot.x + 2 && box.right < l.width - 2 && box.top > plot.y - 5 && box.bottom < bottom - 1;
      if (inside && hits(blocked, box).length === 0 && !placed.some((other) => overlaps(box, other.box, 3, 0))) return void placed.push(label);
    }
  };
  const { ends: [[fx, fy], [gx, gy]], isobar } = curvesOf(l, s);
  const [ex, ey] = isobar.at(-1)!;
  const tv = s.diagram === 'tv';
  const vg = (dx: number, dy: number, align: Align) => [gx + dx, gy + dy, align] as const;
  first('vg', 'v_g', tv ? [vg(0, 14, 'center'), vg(9, 14, 'left'), vg(9, -15, 'left'), vg(17, -15, 'left'), vg(-9, 14, 'right')] : [vg(9, -15, 'left'), vg(-9, -15, 'right')], 'text');
  first('vf', 'v_f', [[fx + 5, fy + 14, 'left'], [fx + 5, fy - 15, 'left']], 'text');
  const spot = (v: number, level: number) => [volumeX(l, v), levelY(l, s.diagram, level), 'center'] as const;
  first('mix', MIXTURE, tv ? [spot(0.9, 48), spot(1.4, 48), spot(0.5, 48)] : [spot(0.55, 150), spot(0.3, 150), spot(0.8, 150), spot(0.3, 138)], 'muted');
  if (tv) first('pressure', s.texts.pressure, [[ex - 9, ey, 'right'], [ex + 9, ey, 'left'], [ex, ey - 14, 'right'], [ex + 9, ey + 12, 'left']], 'point');
  first('steam', 'kızgın buhar', (tv ? [1.35, 1.65] : [1.35]).map((v) => spot(v, tv ? 222 : 800)), 'muted');
  first('liquid', '← sıvı', (tv ? [18, 64, 62] : [50, 300]).map((level) => [plot.x + 4, levelY(l, s.diagram, level), 'left'] as const), 'muted');
  return placed;
}

/** Yerleşmiş yazıların birbirine, çizimlere ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const blocked = obstaclesOf(l, s);
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const name of hits(blocked, a.box)) found.push(`${a.id} × ${name}`);
  }
  return found;
}
