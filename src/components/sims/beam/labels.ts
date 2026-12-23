import { moment, type Beam } from '@/lib/physics/beam';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { ARROW, COMB, atM, atV, atX, faceArc, faceArrow, headingOf, paintedOf, rollerOf, shearLine, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  beam: Beam;
  /** Kesimin yeri [m] */
  x: number;
  /** Kapı kapalı: kesim, boya, M bandı, kalem ve M'nin sayısı (kapının cevabı) çizilmez. */
  locked: boolean;
  texts: { point: string; spread: string; left: string; right: string; shear: string; moment: string };
}

export type Tone = 'text' | 'muted' | 'load' | 'reaction' | 'plus' | 'minus';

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

export const SHEAR_TICKS = [12, 6, 0, -6, -12];
/** 9 ve 18: yayılı yükün ve ortadaki tekil yükün tepesi bu çizgilere değer. */
export const MOMENT_TICKS = [0, 9, 18, 27];
/** Kalemin yarıçapı ve rulonun yarı genişliği [px] */
export const PEN = 5;
export const ROLLER = 3.5;

const signed = (value: number): string => String(value).replace('-', '−');

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font) =>
    placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  const { rows, left, right } = l;
  const { beam } = s;

  if (beam.point > 0) {
    const half = measure(s.texts.point, l.font, 700) / 2;
    put('point', s.texts.point, Math.min(l.width - 4 - half, Math.max(4 + half, atX(l, beam.at))), rows.point, 'center', 'load', 700);
  }
  if (beam.spread > 0) {
    // Tekil yükün oku bu satırdan geçer: yazı, okun geniş kalan yanındadır.
    if (beam.point > 0 && beam.at <= beam.length / 2) put('spread', s.texts.spread, Math.min(right + 14, l.width - 4), rows.spread, 'right', 'load');
    else put('spread', s.texts.spread, left, rows.spread, 'left', 'load');
  }
  put('A', 'A', left - 11, l.beam.foot - 2, 'right', 'text', 700);
  put('B', 'B', right + 10, l.beam.foot - 2, 'left', 'text', 700);
  put('left', s.texts.left, left + 8, rows.reaction, 'left', 'reaction');
  put('right', s.texts.right, right - 8, rows.reaction, 'right', 'reaction');

  // Tekil yükün altında iki değerli yazı uzundur: büyütülmüş aralıkta sağdaki tepki okuna varmasın diye incelir.
  put('shear', s.texts.shear, left + 8, rows.shear, 'left', 'text', measure(s.texts.shear, l.font, 700) > right - left - 16 ? 400 : 700);
  put('moment', s.texts.moment, left + 8, rows.moment, 'left', 'text', 700);
  for (const v of SHEAR_TICKS) put(`v${v}`, signed(v), left - 7, atV(l, v), 'right', 'muted');
  if (!s.locked) for (const m of MOMENT_TICKS) put(`m${m}`, String(m), left - 7, atM(l, m), 'right', 'muted');
  for (let x = 0; x <= beam.length; x++) put(`x${x}`, x === beam.length ? `${x}\u202fm` : String(x), atX(l, x), rows.ticks, 'center', 'muted');
  if (s.locked) return placed;

  // Boyanan parçanın işareti: V'nin büyük olduğu uçta, alanın içinde. Sığmayan yere yazılmaz.
  for (const [i, { sign, area }] of paintedOf(l, beam, s.x).entries()) {
    const [, start, end] = area as [Point, Point, Point, Point];
    const [tall, low] = Math.abs(start[1] - l.shearAxis) >= Math.abs(end[1] - l.shearAxis) ? [start, end] : [end, start];
    const text = sign === 'plus' ? '+' : '−';
    const width = measure(text, 14, 700);
    const span = Math.abs(low[0] - tall[0]);
    if (span < width + 12) continue;
    const at = (d: number) => tall[1] + ((low[1] - tall[1]) * d) / span;
    const height = Math.abs(at(6 + width) - l.shearAxis);
    if (height < 18) continue;
    const way = Math.sign(low[0] - tall[0]);
    put(`sign${i}`, text, tall[0] + way * (6 + width / 2), l.shearAxis + (Math.sign(tall[1] - l.shearAxis) * height) / 2, 'center', sign, 700, 14);
  }
  return placed;
}

const crosses = (box: Box, a: Point, b: Point): boolean => {
  if (Math.max(a[0], b[0]) <= box.left || Math.min(a[0], b[0]) >= box.right || Math.max(a[1], b[1]) <= box.top || Math.min(a[1], b[1]) >= box.bottom) return false;
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps];
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
  }
  return false;
};
const around = ([x, y]: Point, half: number): Box => ({ left: x - half, right: x + half, top: y - half, bottom: y + half });

/** Yerleşmiş yazıların birbirine, kirişe, oklara, iki eğriye, ruloya, kaleme ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { beam, x } = s;
  const lines: Array<[string, readonly Point[]]> = [['V çizgisi', shearLine(l, beam)]];
  const boxes: Array<[string, Box]> = [
    ['kiriş', { left: l.left - 6, right: l.right + 6, top: l.beam.top, bottom: l.beam.bottom }],
    ['A mesnedi', { left: l.left - 9, right: l.left + 9, top: l.beam.bottom, bottom: l.beam.foot }],
    ['B mesnedi', { left: l.right - 9, right: l.right + 9, top: l.beam.bottom, bottom: l.beam.foot }],
    ['sol tepki', { left: l.left - 5, right: l.left + 5, top: l.beam.foot, bottom: l.beam.foot + 43 }],
    ['sağ tepki', { left: l.right - 5, right: l.right + 5, top: l.beam.foot, bottom: l.beam.foot + 43 }],
  ];
  if (beam.spread > 0) boxes.push(['yayılı yük', { left: l.left, right: l.right, top: l.beam.top - COMB, bottom: l.beam.top }]);
  if (beam.point > 0) boxes.push(['tekil yük', { left: atX(l, beam.at) - 5, right: atX(l, beam.at) + 5, top: l.beam.top - beam.point * ARROW, bottom: l.beam.top }]);
  if (!s.locked) {
    for (const { curve } of paintedOf(l, beam, x)) lines.push(['M eğrisi', curve]);
    const heading = headingOf(l, beam, x);
    if (heading) lines.push(['kalemin yönü', heading]);
    const arrow = faceArrow(l, beam, x);
    if (arrow) boxes.push(['V oku', { left: arrow.tip[0] - 4.5, right: arrow.tip[0] + 4.5, top: Math.min(arrow.tail[1], arrow.tip[1]), bottom: Math.max(arrow.tail[1], arrow.tip[1]) }]);
    if (moment(beam, x) > 1e-9) lines.push(['M yayı', faceArc(l, x)]);
    const roller = rollerOf(l, beam, x);
    boxes.push(['rulo', { left: roller.x - ROLLER, right: roller.x + ROLLER, top: l.shearAxis - roller.plus, bottom: l.shearAxis + roller.minus }]);
    boxes.push(['kalem', around([atX(l, x), atM(l, moment(beam, x))], PEN)]);
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of boxes) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    for (const [name, line] of lines) if (line.some((p, k) => k > 0 && crosses(a.box, line[k - 1]!, p))) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
