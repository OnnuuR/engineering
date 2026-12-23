import { EUTECTOID_T } from '@/lib/physics/ironcarbon';
import { FINISH_RATIO, MARTENSITE_START, NOSE_T, startTime, type Structure, type Treatment } from '@/lib/physics/ttt';
import type { Pixel } from '../ironcarbon/geometry';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { BAND, DROP_TIME, curveOf, pathOf, tempY, timeX, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export type Tone = 'text' | 'muted' | 'product' | 'austenite' | 'martensite';
export interface Scene {
  treatment: Treatment;
  structure: Structure;
  /** Mikroyapının altındaki paylar */
  parts: ReadonlyArray<{ tone: Tone; text: string }>;
}
/** `null`: kapı kilitli; eğriler, yol, tanelerin yapısı ve paylar (kapının cevabı) çizilmez. */
export type SceneState = Scene | null;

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

const TEMP_TICKS = [EUTECTOID_T, 600, 500, 400, 300, 200, 100, 0];
const TIME_TICKS: ReadonlyArray<readonly [number, string]> = [[0.1, '0,1'], [1, '1'], [10, '10'], [100, '100'], [1000, '1000']];
/** Parçanın şimdiki yerini gösteren noktanın yarıçapı [px] */
export const POINT_R = 6;
/** Yüzün gözü: süs. Burun köprüsünün sağında, bitiş eğrisinin ardında durur. */
export const eyeAt = (l: Layout): Pixel => [timeX(l, 100), tempY(l, 640)];
export const EYE = { w: 9, h: 6 } as const;

const boxAround = (points: readonly Pixel[], pad: number): Box => ({
  left: Math.min(...points.map(([x]) => x)) - pad,
  right: Math.max(...points.map(([x]) => x)) + pad,
  top: Math.min(...points.map(([, y]) => y)) - pad,
  bottom: Math.max(...points.map(([, y]) => y)) + pad,
});

/** Yazıların kaçındığı çizimler: eğriler, iki yatay sınır, parçanın yolu ve noktası (göz, adayların hiçbirine değmez) */
function obstaclesIn(l: Layout, { treatment }: Scene): Box[] {
  const right = l.plot.x + l.plot.w;
  const path = pathOf(l, treatment);
  const lines = [curveOf(l, 1), curveOf(l, FINISH_RATIO)];
  return [
    ...lines.flatMap((points) => points.slice(1).map((point, i) => boxAround([points[i]!, point], 2))),
    ...[EUTECTOID_T, MARTENSITE_START].map((t) => boxAround([[l.plot.x, tempY(l, t)], [right, tempY(l, t)]], 1)),
    ...path.drops.flatMap(([from, to]) => [boxAround([from, to], 2.5), boxAround([[to[0], to[1] - 4]], 5)]),
    ...path.bands.flatMap((band) => band.slice(1).map(({ at }, i) => boxAround([band[i]!.at, at], BAND / 2 + 1))),
    boxAround([path.end], POINT_R + 1),
  ];
}

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const make = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font): Placed => ({
    id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle'),
  });
  const put = (...args: Parameters<typeof make>) => void placed.push(make(...args));
  const { plot, micro } = l;
  const [bottom, right] = [plot.y + plot.h, plot.x + plot.w];
  put('°C', '°C', plot.x - 6, plot.y - 10, 'right', 'muted');
  for (const t of TEMP_TICKS) put(`T ${t}`, String(t), plot.x - 6, tempY(l, t), 'right', 'muted');
  for (const [time, text] of TIME_TICKS) put(`t ${text}`, text, timeX(l, time), bottom + 13, 'center', 'muted');
  put('süre', 'süre (s), logaritmik', right, bottom + 29, 'right', 'muted');
  // Son çentiğin yazısı geniş harf aralığında 320 px'te "1000"e değer; o zaman yazılmaz.
  const last = make('t 10⁴', '10⁴', right + 6, bottom + 13, 'right', 'muted');
  if (!placed.some(({ box }) => overlaps(box, last.box, 3, 0))) placed.push(last);
  put('mikroyapı', 'mikroyapı (şema)', micro.x, micro.y - 11, 'left', 'muted');
  if (!s) return placed;

  const obstacles = obstaclesIn(l, s);
  /** İlk boş yere yazar; hiçbiri boş değilse yazmaz (adlar açıklama listesinde de vardır). */
  const fit = (...candidates: Placed[]) => {
    const free = candidates.find(({ box }) => box.left > plot.x + 2 && box.right < l.width - 2 && ![...obstacles, ...placed.map((other) => other.box)].some((other) => overlaps(box, other, 1)));
    if (free) placed.push(free);
  };
  // Telefonda sağdaki adlar tuvalin kenarına yaslanır: 1000 s'deki inişin sağında ancak öyle yer kalır.
  const [near, far] = [timeX(l, DROP_TIME) + BAND, l.compact ? l.width - 4 : right - 4];
  const tip = timeX(l, startTime(NOSE_T)) - 3.75;
  fit(...[NOSE_T, 590, 510, 605, 490].flatMap((t) => [l.font, l.font - 1].map((size) => make('burun', 'burun', tip, tempY(l, t), 'right', 'text', 400, size))));
  fit(...[680, 635, 470, 430, 390].map((t) => make('östenit', 'östenit', near, tempY(l, t), 'left', 'austenite')));
  fit(...[640, 600, 675, 565].map((t) => make('perlit', 'perlit', far, tempY(l, t), 'right', 'product')));
  fit(...[470, 430, 510, 390, 350].map((t) => make('beynit', 'beynit', far, tempY(l, t), 'right', 'product')));
  const line = tempY(l, MARTENSITE_START);
  fit(
    ...['M_s: martenzit başlar', 'M_s'].flatMap((text) =>
      ([[far, 11, 'right'], [near, -11, 'left'], [near, 11, 'left'], [far, 30, 'right'], [near, 30, 'left']] as const).map(([x, dy, align]) => make('M_s', text, x, line + dy, align, 'martensite'))),
  );

  // Mikroyapının altı: telefonda kalan östenit kendi satırındadır, öbür ikisi üstünde yan yana.
  const under = micro.y + micro.h + 12;
  s.parts.forEach(({ tone, text }, i) => {
    if (!l.compact) put(`pay ${tone}`, text, micro.x, under + i * 18, 'left', tone);
    else if (tone === 'austenite') put(`pay ${tone}`, text, micro.x, under + (i > 0 ? 16 : 0), 'left', tone);
    else put(`pay ${tone}`, text, i === 0 ? micro.x : micro.x + micro.w, under, i === 0 ? 'left' : 'right', tone);
  });
  return placed;
}
