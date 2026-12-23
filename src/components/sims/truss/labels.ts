import { barsAt, HEIGHT, onLeft, PANEL, SPAN, type BarKind } from '@/lib/physics/truss';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { barArrow, CLEAR, FOOT, forcesAt, inZoom, loadArrow, place, zoomFrame, type Layout } from './geometry';
import type { SceneTexts, Variants } from './text';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  /** Çizilen kesimin yeri [m]; kayarken çaprazların ortasında değildir */
  x: number;
  /** Yükün sol mesnetten uzaklığı [m] */
  a: number;
  /** Aranan çubuk */
  seek: BarKind;
  /** Kapı kapalı: köprü bütündür; kesim, raptiye, kollar ve çubuk kuvvetleri çizilmez. */
  locked: boolean;
  /** Sağ parçanın ayrılması: 0 bütün, 1 ayrık */
  open: number;
  texts: SceneTexts;
}

export type Tone = 'text' | 'muted' | 'pin' | 'tension' | 'compression';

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

/** Okun ve mesnedin yanındaki yazının çizgiye uzaklığı [px] */
const BESIDE = 7;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font) =>
    placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  /** Sığan en uzun yazılış */
  const fitting = (variants: Variants, room: number, weight: number, size = l.font): string => variants.find((text) => measure(text, size, weight) <= room) ?? variants.at(-1)!;
  const { over, zoom, sums } = l;
  const { texts } = s;
  const X = (x: number) => place(over, { x, y: 0 })[0];

  put('A', 'A', X(0) + 11, over.base + 8, 'left', 'text', 700);
  put('B', 'B', X(SPAN) - 11, over.base + 8, 'right', 'text', 700);
  put('ra', texts.ra, X(0) + BESIDE, over.base + FOOT + CLEAR + 10, 'left', 'text');
  put('rb', texts.rb, X(SPAN) - BESIDE, over.base + FOOT + CLEAR + 10, 'right', 'text');
  // Sağdaki düğümde yazı okun soluna geçer: sağında tepkinin yazısı vardır.
  const { tail, tip } = loadArrow(over, s.a);
  const after = s.a > SPAN / 2;
  put('load', texts.load, tail[0] + (after ? -BESIDE : BESIDE), (tail[1] + tip[1]) / 2 + 3, after ? 'right' : 'left', 'text', 700);

  const { sought } = forcesAt(s.x, s.a, s.seek);
  const pin = s.locked ? null : sought.pin;
  if (pin && texts.armLeft) {
    // Yükün kolu da varsa onun kılavuz çizgisi bu satırı keser: yazı, çizginin geniş kalan yanındadır.
    const parts = texts.armLoad ? [[0, s.a], [s.a, pin.x]] : [[0, pin.x]];
    const [from, to] = parts.reduce((best, part) => (part[1]! - part[0]! > best[1]! - best[0]! ? part : best)) as [number, number];
    const fits = (text: string, room: number) => measure(text, l.font, 700) + 14 <= room;
    // Kısa kola sığmayan değer yanına yazılır: sol tepkininki raptiyenin sağına, yükünki yükün soluna.
    if (fits(texts.armLeft, X(to) - X(from))) put('armLeft', texts.armLeft, (X(from) + X(to)) / 2, l.arms.left, 'center', 'pin', 700);
    else put('armLeft', texts.armLeft, X(pin.x) + 7, l.arms.left, 'left', 'pin', 700);
    if (texts.armLoad) {
      if (fits(texts.armLoad, X(pin.x) - X(s.a))) put('armLoad', texts.armLoad, (X(s.a) + X(pin.x)) / 2, l.arms.load, 'center', 'pin', 700);
      else put('armLoad', texts.armLoad, X(s.a) - 7, l.arms.load, 'right', 'pin', 700);
    }
  } else {
    for (let k = 0; k < SPAN / PANEL; k++) put(`panel${k}`, texts.panel, X((k + 0.5) * PANEL), l.arms.left, 'center', 'muted');
  }

  const f = zoomFrame(l, s.x);
  const arm = armOf(s, pin);
  const [armX, armY] = place(f, { x: arm, y: HEIGHT / 2 });
  put('height', texts.height, armX, armY, 'center', pin ? 'pin' : 'muted', pin ? 700 : 400);
  if (s.locked) return placed;

  /** Büyütmede görünen dış kuvvetlerin yazısı: kutuda yer varsa okun solunda, yoksa sağında */
  const beside = (id: string, text: string, node: number, y: number) => {
    const [at] = place(f, { x: node, y: 0 });
    const left = at - BESIDE - measure(text, l.font, 700) >= zoom.box.left + 4;
    put(id, text, at + (left ? -BESIDE : BESIDE), y, left ? 'right' : 'left', 'text', 700);
  };
  if (inZoom(l, s.x, 0)) beside('zoomRa', texts.ra, 0, f.base + FOOT + CLEAR + 16);
  if (onLeft(s.a, s.x) && inZoom(l, s.x, s.a)) beside('zoomLoad', texts.load, s.a, f.base + CLEAR + 30);

  const tone: Tone = sought.force > 0 ? 'tension' : 'compression';
  const arrow = barArrow(f, s.x, sought);
  const [near, far] = sought.force > 0 ? [arrow.tail, arrow.tip] : [arrow.tip, arrow.tail];
  // Kısa okun değeri, raptiyenin kolunu geçtikten sonra başlar.
  const start = Math.max(far[0], pin && pin.x > s.x ? armX : 0) + BESIDE + 1;
  const room = zoom.box.right - 6 - start;
  if (texts.vertical) {
    const middle = (near[1] + far[1]) / 2;
    put('force', fitting(texts.force, room, 700, l.font + 1), start, middle - 8, 'left', tone, 700, l.font + 1);
    put('vertical', texts.vertical, start, middle + 8, 'left', 'text');
  } else {
    put('force', fitting(texts.force, room, 700, l.font + 1), start, far[1], 'left', tone, 700, l.font + 1);
  }

  const [title, equation, result] = sums.rows;
  put('title', fitting(texts.title, sums.width, 400, sums.size), sums.x, title, 'left', 'muted', 400, sums.size);
  put('equation', fitting(texts.equation, sums.width, 400, sums.size), sums.x, equation, 'left', 'text', 400, sums.size);
  put('result', texts.result, sums.x, result, 'left', tone, 700, sums.size + 1);
  return placed;
}

/** Yükseklik ölçüsünün yeri [m]: raptiye varsa aranan çubuğun moment kolu, yoksa kesilen çaprazın sol düğümü */
export const armOf = (s: Pick<SceneState, 'x'>, pin: { x: number } | null): number => pin?.x ?? barsAt(s.x).find(({ kind }) => kind === 'diagonal')!.from.x;
