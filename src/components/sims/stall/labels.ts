import { WEIGHT } from '@/lib/physics/stall';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { ALPHA_FULL, criticalX, curveLine, onCurve, onWing, tuftsOf, wingOutline, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  alpha: number;
  speed: number;
  /** Taşıma [N/m]; kapı kapalıyken `null`: ok, yazısı, eğri ve nokta çizilmez. */
  lift: number | null;
  texts: {
    /** Uzunu ve sığmadığında yerine geçen kısası */
    wind: readonly [string, string];
    lift: string;
    weight: string;
    angle: string;
    curve: readonly [string, string];
    /** Eğrinin başlığının sağında: kritik açıda ya da perdöviteste; ondan önce boştur */
    state: string;
    critical: string;
  };
}

type Tone = 'text' | 'muted' | 'wind' | 'lift' | 'warn';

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

/** Eğrinin yatay çizgileri [c_l] ve açı ekseninin yazıları [°] */
export const LEVELS = [0.5, 1];
const TICKS = [0, 5, 10, 15, 20];
export const DOT = 4.5;
/** Taşıma okunun ucu [px] */
export const HEAD = { length: 11, half: 7 };

export const liftTip = (l: Layout, lift: number): number => l.pivot[1] - lift * l.newton;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    if (text !== '') placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle') });
  };
  const widthOf = (text: string) => measure(text, l.font, 700);
  const fit = ([long, short]: readonly [string, string], room: number) => (widthOf(long) <= room ? long : short);
  put('wind', fit(s.texts.wind, l.pivot[0] - HEAD.half - 4 - l.wind.x), l.wind.x, l.wind.y - 18, 'left', 'wind', 700);

  // İki yazı ağırlık çizgisinin iki yanındadır: taşıma okun ucunun olduğu yanda, ağırlık öbür yanda.
  const gap = l.font / 2 + 6;
  const carries = s.lift !== null && s.lift >= WEIGHT;
  if (s.lift !== null) {
    // Ok kısayken yazı ucun hizasında kanada ve ipliklere binerdi: kanadın üstünde kalır.
    let y = Math.min(liftTip(l, s.lift), l.pivot[1] - 0.15 * l.chord - 8);
    if (Math.abs(y - l.weight) < gap) y = l.weight + (carries ? -gap : gap);
    put('lift', s.texts.lift, l.pivot[0] + 14, Math.max(y, gap), 'left', 'lift', 700);
  }
  put('weight', s.texts.weight, l.edge - 6, l.weight + (carries ? gap : -gap), 'right', 'text');

  const tail = onWing(l, s.alpha, 1, 0);
  put('angle', s.texts.angle, tail[0] - 4, Math.max(tail[1], l.pivot[1] + 0.06 * l.chord) + gap + 2, 'right', 'muted');

  const { left, right, header, base, ticks } = l.curve;
  put('curve', fit(s.texts.curve, right + 10 - left - widthOf(s.texts.state) - 8), left, header, 'left', 'lift', 700);
  put('state', s.texts.state, right + 10, header, 'right', 'warn', 700);
  for (const level of LEVELS) put(`c${level}`, level.toFixed(1).replace('.', ','), left + 2, onCurve(l, 0, level)[1] - l.font / 2 - 3, 'left', 'muted');
  for (const tick of TICKS) {
    const edge = tick === 0 ? 'left' : tick === ALPHA_FULL ? 'right' : 'center';
    put(`a${tick}`, `${tick}°`, onCurve(l, tick)[0] + (tick === ALPHA_FULL ? 8 : 0), ticks, edge, 'muted');
  }
  if (s.lift !== null) put('critical', s.texts.critical, criticalX(l) - 5, base - l.font / 2 - 5, 'right', 'warn');
  return placed;
}

/** Nokta çokgenin içinde mi (tek-çift kuralı)? */
function inside([x, y]: Point, polygon: readonly Point[]): boolean {
  let hit = false;
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length]!;
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) hit = !hit;
  });
  return hit;
}

/** Yazıların binmemesi gereken eğri biçimler: kanat, her ipliğin verilen anlarda süpürdüğü kutu ve c_l eğrisi (test için) */
export interface Obstacles {
  wing: Point[];
  strands: Box[];
  curve: Point[];
}
export function obstaclesOf(l: Layout, alpha: number, times: readonly number[]): Obstacles {
  const swept = times.map((time) => tuftsOf(l, alpha, time));
  return {
    wing: wingOutline(l, alpha),
    strands: swept[0]!.map((_, i) => {
      const points = swept.flatMap((tufts) => tufts[i]!.points);
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
    }),
    curve: curveLine(l),
  };
}

/** Yerleşmiş yazıların birbirine, kanada, ipliklere, oklara, çizgilere, eğriye ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>, { wing, strands, curve }: Obstacles): string[] {
  const found: string[] = [];
  const boxes: Array<[string, Box]> = [
    ['hava oku', { left: l.wind.x, right: l.wind.x + s.speed * l.wind.unit, top: l.wind.y - 6, bottom: l.wind.y + 6 }],
    ['ağırlık çizgisi', { left: l.wind.x, right: l.edge, top: l.weight - 1, bottom: l.weight + 1 }],
  ];
  if (s.lift !== null) {
    const [dotX, dotY] = onCurve(l, s.alpha);
    boxes.push(
      ['taşıma oku', { left: l.pivot[0] - HEAD.half, right: l.pivot[0] + HEAD.half, top: liftTip(l, s.lift), bottom: l.pivot[1] }],
      ['kritik açının çizgisi', { left: criticalX(l) - 1, right: criticalX(l) + 1, top: l.curve.top, bottom: l.curve.base }],
      ['eğrinin noktası', { left: dotX - DOT, right: dotX + DOT, top: dotY - DOT, bottom: dotY + DOT }],
    );
  }
  for (const [i, { id, box }] of labels.entries()) {
    const { left, right, top, bottom } = box;
    const covers = ([x, y]: Point) => x > left && x < right && y > top && y < bottom;
    if (left < 0 || right > l.width || top < 0 || bottom > l.height) found.push(`${id} tuvalin dışında`);
    for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) found.push(`${id} × ${other.id}`);
    for (const [name, obstacle] of boxes) if (overlaps(box, obstacle, 0)) found.push(`${id} × ${name}`);
    // Örnekler sıktır: çizgiye binen kutunun içine bir nokta düşer; bütünüyle kanadın içindeki yazıyı köşesi ele verir.
    if (wing.some(covers) || inside([left, top], wing)) found.push(`${id} × kanat`);
    if (strands.some((strand) => overlaps(box, strand, 0))) found.push(`${id} × iplik`);
    if (s.lift !== null && curve.some(covers)) found.push(`${id} × eğri`);
  }
  return [...new Set(found)];
}
