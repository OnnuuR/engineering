import { V1, isothermPressure, type State } from '@/lib/physics/boundarywork';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { NAIL, barLength, place, pressureY, volumeX, type Layout, type Tile } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneTexts {
  p1: string;
  p2: string;
  v1: string;
  v2: string;
  work: string;
  top: string;
  iso: string;
  tile: string;
}

export interface SceneState {
  p1: number;
  p2: number;
  v2: number;
  w: number;
  wTop: number;
  wIso: number;
  /** Yolun dört köşesi, gidiş sırasıyla */
  path: readonly State[];
  /** Yolun altındaki karolar ve en üst yola göre eksik kalanlar */
  full: readonly Tile[];
  missing: readonly Tile[];
  /** `null`: kapı kilitli; yol, karolar, çubuk ve değerler (kapının cevabı) çizilmez. */
  texts: SceneTexts | null;
}

/** `nail`: çivi başının üstündeki koyu numara */
export type Tone = 'text' | 'muted' | 'work' | 'iso' | 'nail';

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

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const width = measure(text, l.font, weight);
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, width, l.font, align, 'middle') });
  };
  const { plot, bar, rows, cylinder } = l;
  const bottom = plot.y + plot.h;
  const [x1, x2] = [volumeX(l, V1), volumeX(l, s.v2)];
  put('P', 'P', plot.x - 6, plot.y - 17, 'right', 'muted');
  put('V', 'V', plot.x + plot.w + 8, bottom, 'left', 'muted');
  put('zero', '0', plot.x - 6, bottom, 'right', 'muted');
  put('gas', 'gaz', (plot.x + x1) / 2, cylinder.y + cylinder.h / 2, 'center', 'text');
  put('nail1', '1', x1, pressureY(l, s.p1), 'center', 'nail', 700);
  put('nail2', '2', x2, pressureY(l, s.p2), 'center', 'nail', 700);
  if (!s.texts) return placed;

  put('p1', s.texts.p1, plot.x - 6, pressureY(l, s.p1), 'right', 'text');
  put('p2', s.texts.p2, plot.x - 6, pressureY(l, s.p2), 'right', 'text');
  // İki hacim en yakınken 27 px aralıdır: ilki çividen sola, ikincisi sağa doğru yazılır.
  put('v1', s.texts.v1, x1 + 5, bottom + 14, 'right', 'text');
  put('v2', s.texts.v2, Math.min(x2 - 7, l.width - 4 - measure(s.texts.v2, l.font, 400)), bottom + 14, 'left', 'text');
  // Eksene değen ilk karo yalnızca bütünken adlandırılır; sabit sıcaklık eğrisi ona hiç girmez.
  if (s.full[0]?.whole) put('tile', s.texts.tile, volumeX(l, V1 + 0.05), pressureY(l, 50), 'center', 'text');

  put('work', s.texts.work, bar.x, rows.work, 'left', 'work', 700);
  const under = (id: string, text: string, work: number, y: number, tone: Tone) => {
    const half = measure(text, l.font, 400) / 2;
    put(id, text, Math.min(bar.x + bar.w - half, Math.max(bar.x + half, bar.x + barLength(l, work))), y, 'center', tone);
  };
  under('top', s.texts.top, s.wTop, rows.top, 'muted');
  under('iso', s.texts.iso, s.wIso, rows.iso, 'iso');
  return placed;
}

/** Yerleşmiş yazıların birbirine, yola, eğriye, çivilere, silindire, çubuğa ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot, bar, cylinder } = l;
  const bottom = plot.y + plot.h;
  const obstacles: Array<[string, Box]> = [
    ['P ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y - 8, bottom }],
    ['V ekseni', { left: plot.x, right: plot.x + plot.w, top: bottom - 1, bottom: bottom + 1 }],
    ['silindirin dışı', { left: plot.x - 3, right: cylinder.end, top: cylinder.y - 3, bottom: cylinder.y }],
    ['silindirin altı', { left: plot.x - 3, right: cylinder.end, top: cylinder.y + cylinder.h, bottom: cylinder.y + cylinder.h + 3 }],
    ['kJ çubuğu', { left: bar.x, right: bar.x + bar.w, top: bar.y, bottom: bar.y + bar.h }],
  ];
  const line = (name: string, points: ReadonlyArray<readonly [number, number]>) => {
    for (const [i, [xa, ya]] of points.slice(0, -1).entries()) {
      const [xb, yb] = points[i + 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(xb - xa, yb - ya) / 2));
      for (let k = 0; k <= n; k++) {
        const [x, y] = [xa + ((xb - xa) * k) / n, ya + ((yb - ya) * k) / n];
        obstacles.push([name, { left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 }]);
      }
    }
  };
  if (s.texts) {
    line('yol', s.path.map((state) => place(l, state)));
    line('en üst yol', ([[V1, s.p1], [s.v2, s.p1], [s.v2, s.p2]] as const).map((state) => place(l, state)));
    line('sabit sıcaklık eğrisi', isotherm(s).map((state) => place(l, state)));
  }
  for (const state of [[V1, s.p1], [s.v2, s.p2]] as const) {
    const [x, y] = place(l, state);
    obstacles.push(['çivi', { left: x - NAIL, right: x + NAIL, top: y - NAIL, bottom: y + NAIL }]);
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    // Numaralar çivinin başındadır; yol da çiviye bağlanır.
    if (a.id === 'nail1' || a.id === 'nail2') continue;
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}

/** Sabit sıcaklık eğrisinin noktaları, V₁'den V₂'ye */
export const isotherm = (s: Pick<SceneState, 'p1' | 'v2'>, n = 40): State[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const v = V1 + ((s.v2 - V1) * i) / n;
    return [v, isothermPressure(s.p1, v)] as const;
  });
