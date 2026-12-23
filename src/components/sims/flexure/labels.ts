import { PLATE_DEPTH, PLATE_WIDTH, type Section } from '@/lib/physics/flexure';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { depthY, fibre, momentArc, stressX, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  b: number;
  h: number;
  moment: number;
  section: Section;
  /** Alt yüzdeki çekme ve üst yüzdeki basma, büyüklük olarak [MPa] */
  tension: number;
  compression: number;
  /** Yalnız levhanın alt yüzündeki çekme, aynı momentle [MPa] */
  plain: number;
  /** Kapı kapalı: kanatlar ve gerilme değerleri (kapının cevabı) çizilmez. */
  locked: boolean;
  texts: { moment: string; tension: string; compression: string };
}

export type Tone = 'text' | 'muted' | 'tension' | 'compression' | 'moment' | 'distance';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  tone: Tone;
  box: Box;
}

/** Kelebeğin düşey çizgisinin solunda: c'nin ölçü çizgisi ve onun adından önce biten orta çizgisi [px] */
export const C_GAP = 8;
export const MIDDLE_GAP = 25;
/** Tarafsız eksen ile yüksekliğin ortası bundan yakınsa ortası ayrıca çizilmez [px]. */
const MIDDLE_FROM = 3.5;
export const middleShown = (l: Layout, { section }: SceneState): boolean => (section.depth / 2 - section.centroid) * l.section.s >= MIDDLE_FROM;

const PLAIN_NAME = 'yalnız levha';
/** Yalnız levhanın alt yüzündeki gerilme, gövde ve moment varken alt yüzün hizasında işaretlenir. */
export const plainShown = ({ h, moment }: SceneState): boolean => h > 0 && moment > 0;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const widthOf = (text: string) => measure(text, l.font, 400);
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone) =>
    void placed.push({ id, text, x, y, align, tone, box: textBox(x, y, widthOf(text), l.font, align, 'middle') });
  const { x0, right } = l.wing;
  const [top, axis, bottom] = [0, s.section.centroid, s.section.depth].map((depth) => depthY(l, depth)) as [number, number, number];

  put('yandan', 'yandan', l.section.x, 11, 'left', 'muted');
  put('moment', s.texts.moment, l.beam.x, l.beam.top - 14, 'center', 'moment');
  put('kesit', 'kesit', l.section.x, top - 12, 'left', 'muted');

  // Tarafsız eksenin adı: kelebeğin boş olan sağ üst çeyreğinde. Yer yoksa (320 px, geniş harf aralığı) kısa adı.
  const name = widthOf('tarafsız eksen') <= right - x0 - 4 ? 'tarafsız eksen' : 'eksen';
  put('eksen', name, right, axis - 9, 'right', 'text');
  if (s.locked) return placed;

  // c: ölçü çizgisinin solunda; kısa çizgide tarafsız eksene binmesin diye aşağı kayar.
  put('c', 'c', x0 - C_GAP - 5, Math.max((axis + bottom) / 2, axis + 9), 'right', 'distance');
  if (middleShown(l, s)) put('orta', 'orta', x0 - MIDDLE_GAP - 2, depthY(l, s.section.depth / 2) + 9, 'right', 'muted');
  // Basma üst yüzün üstünde, çekme alt yüzün altında; ikisi de kanadının yanında başlar, tuvalin içinde kalır.
  const free = l.section.x + widthOf('kesit') + 8;
  put('basma', s.texts.compression, Math.max(free, x0 - 4 - widthOf(s.texts.compression)), top - 12, 'left', 'compression');
  // İnce kesitte çekmenin yazısı c'nin altında kalacak kadar iner.
  const [from, under] = [Math.min(x0 + 4, l.width - 4 - widthOf(s.texts.tension)), Math.max(bottom + 12, axis + 22)];
  put('çekme', s.texts.tension, from, under, 'left', 'tension');
  // Yalnız levhanın işareti: adı yalnızca çekmenin yazısına ve kenara değmeden sığarsa yazılır (telefonda açıklama listesi söyler).
  const [at, half] = [stressX(l, s.plain), widthOf(PLAIN_NAME) / 2];
  if (plainShown(s) && at - half >= from + widthOf(s.texts.tension) + 8 && at + half <= l.width - 4) put('levha', PLAIN_NAME, at, under, 'center', 'muted');
  return placed;
}

const crosses = (box: Box, a: Point, b: Point): boolean => {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
  for (let i = 0; i <= steps; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / steps;
    const y = a[1] + ((b[1] - a[1]) * i) / steps;
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
  }
  return false;
};

/** Yerleşmiş yazıların birbirine, kirişe, moment oklarına, kesite, kanatlara, çizgilere ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { section } = s;
  const { x0 } = l.wing;
  const [top, plate, axis, bottom] = [0, PLATE_DEPTH, section.centroid, section.depth].map((depth) => depthY(l, depth)) as [number, number, number, number];
  const middle = l.section.x + (PLATE_WIDTH / 2) * l.section.s;
  const half = (s.b / 2) * l.section.s;
  const obstacles: Array<[string, Box]> = [
    ['levha', { left: l.section.x, right: l.section.x + PLATE_WIDTH * l.section.s, top, bottom: plate }],
    ['gövde', { left: middle - half, right: middle + half, top: plate, bottom }],
    ['tarafsız eksen', { left: l.section.x, right: l.wing.right, top: axis - 1, bottom: axis + 1 }],
  ];
  if (!s.locked) {
    obstacles.push(
      ['düşey çizgi', { left: x0 - 1, right: x0 + 1, top, bottom }],
      ['c çizgisi', { left: x0 - C_GAP - 1, right: x0 - C_GAP + 1, top: axis, bottom }],
      ['üst kanat', { left: stressX(l, -s.compression), right: x0, top: top - 1.5, bottom: axis }],
      ['alt kanat', { left: x0, right: stressX(l, s.tension), top: axis, bottom: bottom + 1.5 }],
    );
    if (plainShown(s)) obstacles.push(['yalnız levha işareti', { left: x0, right: stressX(l, s.plain) + 1, top: bottom - 9, bottom: bottom + 4 }]);
    if (middleShown(l, s)) {
      const y = depthY(l, section.depth / 2);
      obstacles.push(['orta çizgisi', { left: l.section.x, right: x0 - MIDDLE_GAP, top: y - 0.5, bottom: y + 0.5 }]);
    }
  }
  const lines: Array<[string, readonly Point[]]> = [
    ['kirişin üst yüzü', fibre(l, section, s.moment, 0)],
    ['kirişin alt yüzü', fibre(l, section, s.moment, section.depth)],
    ...(s.moment > 0 ? ([-1, 1] as const).map((side): [string, readonly Point[]] => ['moment oku', momentArc(l, section, s.moment, side)]) : []),
  ];
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    for (const [name, points] of lines) if (points.some((to, j) => j > 0 && crosses(a.box, points[j - 1]!, to))) found.push(`${a.id} × ${name}`);
  }
  return found;
}
