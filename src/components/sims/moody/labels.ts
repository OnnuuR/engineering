import { LAMINAR_BELOW, TURBULENT_ABOVE } from '@/lib/physics/moody';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import {
  F_AXIS, LAMINAR_LINE, REFERENCE_CURVES, RE_AXIS, eddies, fY, layers, lensY, place, reX, roughnessCurve, stones, type Layout, type Pixel,
} from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  turbulent: boolean;
  re: number;
  f: number;
  /** Duvarın pürüzü [mm] */
  eps: number;
  relRough: number;
  /** Viskoz alt tabaka [mm]; laminer akışta sonsuz */
  sublayer: number;
  /** `null`: kapı kilitli; akış, eğriler, nokta ve değerler (kapının cevabı) çizilmez. */
  texts: { regime: string; dp: string; calm: string; f: string; re: string } | null;
}

/** `inside`: büyütecin içindeki yazı; arkasında çizgi olmadığı için halesizdir. */
export type Tone = 'text' | 'muted' | 'point' | 'calm' | 'inside';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: number;
  tone: Tone;
  box: Box;
}

const comma = (value: number): string => String(value).replace('.', ',');
const SUPERSCRIPT = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶'];

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font) =>
    placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  const { lens, wall, plot } = l;
  const [right, bottom] = [l.width - 6, plot.y + plot.h];

  put('mm', 'mm', lens.x - 6, lens.y + 7, 'right', 'muted');
  for (const mm of [0, 0.1, 0.2, 0.3, 0.4]) put(`r${mm}`, comma(mm), lens.x - 6, lensY(l, mm), 'right', 'muted');
  put('wall', 'boru duvarı', wall.x + wall.w / 2, wall.y + wall.h / 2, 'center', 'inside');
  put('fAxis', 'f', plot.x - 6, plot.y - 14, 'right', 'muted');
  for (const f of F_AXIS.ticks) put(`f${f}`, comma(f), plot.x - 6, fY(l, f), 'right', 'muted');
  for (const re of RE_AXIS.ticks) put(`re${re}`, `10${SUPERSCRIPT[Math.round(Math.log10(re))]}`, reX(l, re), bottom + 13, 'center', 'muted');
  put('re', s.texts?.re ?? 'Re', right, bottom + 30, 'right', s.texts ? 'point' : 'muted', 700);
  if (!s.texts) return placed;

  put('regime', s.texts.regime, 6, 12, 'left', 'text', 700);
  put('dp', s.texts.dp, right, 12, 'right', 'point', 700);
  put('flow', 'akış →', lens.x + 8, lens.y + 13, 'left', 'inside');
  put('calm', s.texts.calm, 6, wall.y + wall.h + 13, 'left', 'calm');
  put('f', s.texts.f, l.compact ? 6 : plot.x, bottom + 30, 'left', 'point', 700);
  put('line', '64/Re', plot.x + 2, plot.y - 14, 'left', 'text');
  put('k', 'ε/D', right, plot.y - 14, 'right', 'muted');
  for (const { k, points } of REFERENCE_CURVES) put(`k${k}`, comma(k), plot.x + plot.w + 5, fY(l, points.at(-1)![1]), 'left', 'muted', 400, 11);
  // Bölge adları yalnızca geniş diyagrama sığar; dar olanda türü üstteki yazı söyler.
  if (reX(l, 500) + measure('laminer', l.font, 400) > reX(l, LAMINAR_BELOW)) return placed;
  put('laminar', 'laminer', reX(l, 500), plot.y + 14, 'left', 'muted');
  put('turbulent', 'türbülanslı', (reX(l, TURBULENT_ABOVE) + plot.x + plot.w) / 2, plot.y + 14, 'center', 'muted');
  return placed;
}

const segments = (points: readonly Pixel[], thickness = 1): Box[] =>
  points.slice(1).flatMap((to, i) => {
    const from = points[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 2));
    return Array.from({ length: n + 1 }, (_, k): Box => {
      const [x, y] = [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n];
      return { left: x - thickness, right: x + thickness, top: y - thickness, bottom: y + thickness };
    });
  });

/** Yerleşmiş yazıların birbirine, eğrilere, noktaya, büyütecin içindekilere ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot } = l;
  const obstacles: Array<[string, Box]> = [['f ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.y + plot.h }]];
  if (s.texts) {
    const onPlot = (points: ReadonlyArray<readonly [number, number]>) => segments(points.map(([re, f]) => place(l, re, f)));
    const [x, y] = place(l, s.re, s.f);
    obstacles.push(['nokta', { left: x - 7, right: x + 7, top: y - 7, bottom: y + 7 }]);
    for (const box of [...onPlot(LAMINAR_LINE), ...onPlot(roughnessCurve(s.relRough)), ...REFERENCE_CURVES.flatMap(({ points }) => onPlot(points))]) obstacles.push(['eğri', box]);
    for (const e of eddies(l, s.sublayer, s.eps)) obstacles.push(['çevrinti', { left: e.x - e.r, right: e.x + e.r, top: e.y - e.r, bottom: e.y + e.r }]);
    if (!s.turbulent) for (const line of layers(l, s.eps)) for (const box of segments(line)) obstacles.push(['katman', box]);
    const top = stones(l, s.eps)[0];
    if (top) obstacles.push(['çakıl', { left: l.lens.x, right: l.lens.x + l.lens.w, top: top.y - top.r, bottom: l.wall.y - 1 }]);
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
