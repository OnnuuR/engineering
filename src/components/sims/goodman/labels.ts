import type { Cycle } from '@/lib/physics/goodman';
import { PARTS, type GoodmanParams } from '@/lib/sim/goodman.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import {
  HEIGHT, STRESS, barX, ceilingLine, figureAt, halfWidth, heightY, overhead, place, rayHits, stressX, wallLine, wave,
  type Figure, type Layout, type Pixel,
} from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  params: GoodmanParams;
  safety: { fatigue: number; yield: number };
  fatigues: boolean;
  yields: boolean;
  /** Kapının karşılaştırması ekranda: A parçası soluk figür ve soluk dalga olarak durur. */
  ghost: boolean;
  /** Etkin figür kapının B parçasıdır: harfi yazılır. */
  isB: boolean;
  /** `null`: kapı kilitli; tavan, duvar, ışın ve değerler çizilmez. */
  texts: Record<'mean' | 'amplitude' | 'endurance' | 'ceiling' | 'fatigue' | 'yield', string> | null;
}

export type Tone = 'text' | 'muted' | 'mean' | 'amplitude' | 'ceiling' | 'wall';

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

type Segment = readonly [Pixel, Pixel];

/** Yazının değmemesi gereken çizgiler: ışın, tavanın ve duvarın çatı katını sınırlayan parçaları, genlik oku, sol duvar. */
function solidLines(l: Layout, s: SceneState): Segment[] {
  const figure = figureAt(l, s.params);
  const [x, floor] = [barX(l, figure), l.attic.bottom];
  const bar: Segment = [[x, floor], [x, figure.top]];
  const post: Segment = [[stressX(l, 0), l.attic.top], [stressX(l, 0), floor]];
  if (!s.texts) return [bar, post];
  const [roof, wall] = [ceilingLine(l, s.params.endurance), wallLine(l, s.params.endurance)];
  return [bar, post, [roof.from, roof.corner], [wall.corner, wall.foot], [place(l, { mean: 0, amplitude: 0 }), place(l, rayStops(s).end)]];
}

/**
 * Işının uğradığı engeller: tavan her zaman; duvar, tavandan önce geliyorsa ya da baş tavanı delmişse (düşey eksene
 * sığdıkça). Işın en uzaktakine, o da başın altındaysa başa dek çizilir.
 */
export function rayStops(s: SceneState): { ceiling: Cycle; wall: Cycle | null; end: Cycle } {
  const { ceiling, wall } = rayHits(s.params, s.safety);
  const shown = (s.fatigues || s.safety.yield < s.safety.fatigue) && wall.amplitude <= HEIGHT.max ? wall : null;
  const end = [s.params, ceiling, ...(shown ? [shown] : [])].reduce((far, stop) => (stop.amplitude > far.amplitude ? stop : far));
  return { ceiling, wall: shown, end };
}

const figureBox = (f: Figure): Box => ({ left: f.x - halfWidth(f), right: f.x + halfWidth(f), top: f.top, bottom: f.top + f.size });

/** Doğru parçası kutuya giriyor mu? (Liang-Barsky) */
function hits([[x1, y1], [x2, y2]]: Segment, box: Box, pad = 1): boolean {
  let [from, to] = [0, 1];
  const [dx, dy] = [x2 - x1, y2 - y1];
  for (const [p, q] of [[-dx, x1 - box.left + pad], [dx, box.right + pad - x1], [-dy, y1 - box.top + pad], [dy, box.bottom + pad - y1]] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) from = Math.max(from, t);
    else to = Math.min(to, t);
    if (from > to) return false;
  }
  return true;
}

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const size = l.font;
  const placed: Placed[] = [];
  const make = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): Placed => ({
    id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle'),
  });
  const put = (...args: Parameters<typeof make>): Placed => {
    const label = make(...args);
    placed.push(label);
    return label;
  };
  const wide = (text: string, weight = 400): number => measure(text, size, weight);
  const [corner, floor] = [stressX(l, 0), l.attic.bottom];
  // Sol duvarın solundaki sayılar figürün yarısına yer bırakır.
  const margin = corner - 12;

  for (const t of STRESS.ticks) put(`s${t}`, String(t).replace('-', '−'), stressX(l, t), l.strip.bottom + 10, 'center', 'muted');
  for (const t of STRESS.ticks.slice(1)) put(`m${t}`, String(t), stressX(l, t), floor + 11, 'center', 'muted');
  // Her ad kendi ekseninin yanındadır: şeridin ekseni gerilmedir, genlik düşey eksenin tepesinde yazar.
  put('stress-axis', 'gerilme σ (MPa)', stressX(l, 200), l.strip.bottom + 25, 'center', 'muted');
  put('amplitude-axis', 'genlik σ_a (MPa)', corner, l.attic.top - 11, 'left', 'muted');
  put('mean-axis', 'ortalama σ_m (MPa)', stressX(l, 300), floor + 28, 'center', 'muted');
  const limitY = heightY(l, s.params.endurance);
  for (const t of HEIGHT.ticks) if (!s.texts || Math.abs(heightY(l, t) - limitY) >= size + 2) put(`a${t}`, String(t), margin, heightY(l, t), 'right', 'muted');
  if (!s.texts) return placed;
  const { texts, params } = s;

  // Dalganın üstündeki satır: iki sayı, çizimdeki renkleriyle.
  const units = wide(`${texts.mean}${texts.amplitude}`) + 14 <= l.right - l.left;
  const title = (text: string): string => (units ? text : plain(text));
  put('mean', title(texts.mean), l.left, 10, 'left', 'mean');
  put('amplitude', title(texts.amplitude), l.right, 10, 'right', 'amplitude');

  const limit = `σ_D ${texts.endurance}`;
  put('endurance', margin - wide(limit) >= 2 ? limit : 'σ_D', margin, limitY, 'right', 'ceiling');

  // Sağ üst köşe figürün hiç varamadığı yerdir: iki emniyet, geçerli olanı kalın.
  const first = s.safety.yield < s.safety.fatigue ? 'yield' : 'fatigue';
  const rows = [
    { id: 'fatigue', text: `yorulma ${texts.fatigue}`, tone: 'ceiling' },
    { id: 'yield', text: `akma ${texts.yield}`, tone: 'wall' },
  ] as const;
  const weight = (id: string): number => (id === first ? 700 : 400);
  const room = l.right - stressX(l, 170);
  const heading = ['emniyet katsayısı', 'emniyet'].find((text) => wide(text) <= room) ?? 'emniyet';
  const x = l.right - Math.max(wide(heading), ...rows.map(({ id, text }) => MARK + wide(text, weight(id))));
  const row = (i: number): number => l.attic.top + size / 2 + i * (size + 3);
  put('heading', heading, x, row(0), 'left', 'muted');
  for (const [i, { id, text, tone }] of rows.entries()) put(id, text, x + MARK, row(i + 1), 'left', tone, weight(id));

  // Zamanın yönü: şeridin alt köşelerinden dalganın uğramadığı; ikisi de doluysa yazılmaz.
  const spans = [params, ...(s.ghost ? [PARTS.A] : [])].map(({ mean, amplitude }) => [stressX(l, mean - amplitude), stressX(l, mean + amplitude)] as const);
  for (const [at, align] of [[l.right - 4, 'right'], [l.left + 4, 'left']] as const) {
    const time = make('time', 'zaman ↓', at, l.strip.bottom - size / 2 - 3, align, 'muted');
    if (spans.some(([from, to]) => time.box.left < to + 6 && time.box.right > from - 6)) continue;
    placed.push(time);
    break;
  }

  const figure = figureAt(l, params);
  const ghost = figureAt(l, PARTS.A);
  if (s.ghost) {
    put('A', 'A', ghost.x + halfWidth(ghost) + 5, ghost.top + 0.85 * ghost.size, 'left', 'muted', 700);
    put('wave-A', 'A', stressX(l, -180) - 5, (l.strip.top + l.strip.bottom) / 2, 'right', 'muted', 700);
  }
  if (s.isB) {
    put('B', 'B', figure.x - halfWidth(figure), figure.top - 7, 'right', 'text', 700);
    put('wave-B', 'B', stressX(l, 300) + 6, (l.strip.top + l.strip.bottom) / 2, 'left', 'text', 700);
  }

  // Tavanın yüksekliği ve duvarın adı: ilk boş yer. Yer yoksa kısalır, en dar durumda yazılmaz (tablo ve lejant söyler).
  const lines = solidLines(l, s);
  const boxes = [figureBox(figure), ...(s.ghost ? [figureBox(ghost)] : [])];
  const free = ({ box }: Placed): boolean =>
    box.left >= 2 && box.right <= l.width - 2 && box.bottom < floor - 2 &&
    !placed.some((other) => overlaps(box, other.box, 5, 2)) && !boxes.some((other) => overlaps(box, other, 3)) && !lines.some((line) => hits(line, box, 3));
  const firstFree = (candidates: Iterable<Placed>): void => {
    for (const candidate of candidates) if (free(candidate)) return void placed.push(candidate);
  };
  // Tavanın zemindeki ucu; ışın oraya yakın bitiyorsa yazı yükselir.
  firstFree([0, 6, 12, 18].map((lift) => make('ultimate', 'σ_ç', stressX(l, 600), floor - 22 - lift, 'center', 'ceiling')));
  const [above, roof] = [overhead(l, params), ceilingLine(l, params.endurance)];
  const slope = (roof.to[1] - roof.from[1]) / (roof.to[0] - roof.from[0]);
  firstFree((function* () {
    for (const text of [`tavan ${texts.ceiling}`, `tavan ${plain(texts.ceiling)}`, plain(texts.ceiling)])
      for (let lift = 0; lift <= 60; lift += 6) {
        const at = barX(l, figure) + 6;
        yield make('ceiling', text, at, above[1] + slope * (at - above[0]) - 5 - size / 2 - lift, 'left', 'ceiling');
      }
  })());
  const wall = wallLine(l, params.endurance);
  firstFree((function* () {
    for (const text of ['akma duvarı', 'akma'])
      for (let level = 305; level >= 100; level -= 15) {
        const y = heightY(l, level);
        const t = (y - wall.top[1]) / (wall.foot[1] - wall.top[1]);
        yield make('wall', text, wall.top[0] + t * (wall.foot[0] - wall.top[0]) + 8, y, 'left', 'wall');
      }
  })());
  return placed;
}

/** Emniyet satırının başındaki işaretin yeri [px] */
export const MARK = 14;
/** Birimi atılmış değer */
const plain = (text: string): string => text.split('\u202f')[0]!;

/** Yerleşmiş yazıların birbirine, figürlere, dalgaya, çizgilere ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const lines = solidLines(l, s);
  const points = wave(l, s.params).map(({ at }) => at);
  const boxes: Array<[string, Box]> = [['figür', figureBox(figureAt(l, s.params))], ...(s.ghost ? [['A figürü', figureBox(figureAt(l, PARTS.A))] as [string, Box]] : [])];
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of boxes) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    for (const [n, line] of lines.entries()) if (hits(line, a.box, 0)) found.push(`${a.id} × çizgi ${n}`);
    if (a.box.top < l.strip.bottom && points.some((at, n) => n > 0 && hits([points[n - 1]!, at], a.box, 0))) found.push(`${a.id} × dalga`);
  }
  return [...new Set(found)];
}
