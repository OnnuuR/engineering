import type { Cavity } from '@/lib/physics/casting';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { castingOf, cutOf, hollowsOf, minuteX, type Layout, type Piece } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  /** Levhanın kalınlığı, besleyicinin çapı [cm] ve geçen süre [dk] */
  t: number;
  d: number;
  time: number;
  /** Katı payları (0-1) ve katılaşma süreleri [dk] */
  solid: Record<Piece, number>;
  minutes: Record<Piece, number>;
  place: Cavity;
  /** Bütün metal katı mı */
  done: boolean;
  /** Kapı kapalı: iki ayrı, bütünüyle sıvı parça; kabuk, boşluk, boyun, çubuk ve ad yoktur. */
  locked: boolean;
  /** Çubukların başlıkları, uzundan kısaya: sığan ilki yazılır. */
  captions: Record<Piece, readonly string[]>;
}

export type Tone = 'text' | 'muted' | 'bad';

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

/** Süre ekseninin sayıları [dk] */
export const MINUTES = [0, 3, 6, 9, 12];

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const box = textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle');
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box });
  };
  const { plate, riser } = castingOf(l, s.t, s.d);

  put('plate', 'Levha', plate.left + 2, l.floor + 11, 'left', 'text', 700);
  if (riser) put('riser', 'Besleyici', l.axis, riser.top - 10, 'center', 'text', 700);
  for (const hollow of hollowsOf(l, s)) {
    // Levhadaki boşluk yazıya dar gelir: adı altındadır. Besleyicideki, yazıyı içine alır.
    if (hollow.piece === 'plate') put('hollow', hollow.sure ? 'boşluk' : 'boşluk?', l.axis, l.floor + 11, 'center', hollow.sure ? 'bad' : 'text', 700);
    else put('hollow-riser', hollow.sure ? 'boşluk' : '?', hollow.x, hollow.y, 'center', 'text');
  }
  const cut = cutOf(l, s);
  if (cut && cut[1][0] + 4 + measure('kesim', l.font, 400) <= l.mould.right) put('cut', 'kesim', cut[1][0] + 4, cut[1][1], 'left', 'text');

  const { left, right } = l.bars;
  if (l.bars.title !== null) put('title', 'Katılaşma süresi', left, l.bars.title, 'left', 'text', 700);
  for (const piece of ['riser', 'plate'] as const) {
    const options = s.captions[piece];
    const text = options.find((option) => measure(option, l.font, 400) <= right - left) ?? options.at(-1)!;
    put(`${piece}-bar`, text, left, l.bars[piece].caption, 'left', piece === 'riser' && s.d === 0 ? 'muted' : 'text');
  }
  for (const minute of MINUTES) {
    const last = minute === MINUTES.at(-1);
    put(`m${minute}`, last ? `${minute}\u202fdk` : String(minute), last ? right + 6 : minuteX(l, minute), l.bars.ticks, last ? 'right' : 'center', 'muted');
  }
  return placed;
}

/** Yerleşmiş yazıların birbirine, dökümün parçalarına, çubuklara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ text: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plate, neck, riser } = castingOf(l, s.t, s.d);
  const bar = (piece: Piece): Box => ({ left: l.bars.left, right: minuteX(l, s.minutes[piece]), top: l.bars[piece].top, bottom: l.bars[piece].top + l.bars.thick });
  const boxes: Array<[string, Box | null]> = [['levha', plate], ['boyun', neck], ['besleyici', riser], ['levha çubuğu', bar('plate')], ['besleyici çubuğu', bar('riser')]];
  for (const [i, { text, box }] of labels.entries()) {
    if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) found.push(`${text} tuvalin dışında`);
    for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) found.push(`${text} × ${other.text}`);
    for (const [name, body] of boxes) {
      if (!body || !overlaps(box, body, 0)) continue;
      // Besleyicideki boşluğun adı boşluğun içindedir; gövdeden taşamaz.
      const inside = box.left >= body.left && box.right <= body.right && box.top >= body.top && box.bottom <= body.bottom;
      if (!(name === 'besleyici' && ['boşluk', '?'].includes(text) && inside)) found.push(`${text} × ${name}`);
    }
  }
  return [...new Set(found)];
}
