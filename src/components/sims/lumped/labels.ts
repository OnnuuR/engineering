import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';
import type { SceneState } from './text';

/** Tuval yazılarının yerleşimi (saf). Her kürenin yazıları kendi sütununda, kesitin üstünde ve altındadır; kesite binmez. */
export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight: 500 | 700;
  tone: 'text' | 'muted';
  box: Box;
}

const EDGE = 5;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const { rows, font, stacked, centers } = l;
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, tone: Placed['tone'], strong = false, align: Placed['align'] = 'center', size = font) => {
    const weight = strong ? 700 : 500;
    const width = measure(text, size, weight);
    // Geniş yazı tipinde kenar sütunun ortalı yazısı tuvalden taşmaz, içeri kayar.
    const at = align === 'center' ? Math.min(l.width - width / 2 - 1, Math.max(width / 2 + 1, x)) : x;
    placed.push({ id, text, x: at, y, align, size, weight, tone, box: textBox(at, y, width, size, align, 'middle') });
  };
  /** Adı ile değeri: geniş sahnede tek satır, darda alt alta */
  const reading = (id: string, word: string, value: string, x: number, y: number) => {
    if (stacked) {
      put(`${id} adı`, word, x, y, 'muted');
      put(id, value, x, y + font + 4, 'text');
    } else put(id, `${word} ${value}`, x, y, 'text');
  };
  s.names.forEach((name, i) => put(`${centers[i]!.id} adı`, name, centers[i]!.x, rows.name, 'text', true, 'center', font + 1));
  put('ortam', s.setting, l.width / 2, rows.medium, 'muted');
  if (!s.values) {
    put('başlangıç', s.given.start, EDGE, rows.clock, 'muted', false, 'left');
    put('ortam sıcaklığı', s.given.ambient, l.width - EDGE, rows.clock, 'muted', false, 'right');
    return placed;
  }
  put('süre', `${stacked ? 'süre' : 'geçen süre'} ${s.values.elapsed}`, EDGE, rows.clock, 'text', true, 'left', font + 2);
  put('zaman sabiti', `τ = ${s.values.constant}`, l.width - EDGE, rows.clock, 'muted', false, 'right');
  s.values.columns.forEach(({ id, center, surface, biot }, i) => {
    const { x } = centers[i]!;
    reading(`${id} merkez`, 'merkez', center, x, rows.center);
    reading(`${id} yüzey`, 'yüzey', surface, x, rows.surface);
    put(`${id} Bi`, `Bi ${biot}`, x, rows.biot, 'text', !stacked);
  });
  return placed;
}
