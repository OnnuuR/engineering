import { textBox, type Box, type Measure } from '../shared/canvas';
import { forceX, sectionOf, type Layout } from './geometry';
import type { BoltParams } from '@/lib/sim/boltpreload.sim';
import type { SimQuantities } from '@/lib/sim/types';
import type { Texts } from './text';

/**
 * Tuval yazılarının yerleşimi (saf). Çubukların üstündeki satırda "ön yük" ile cıvatadaki çekme, altındaki satırda basma ile
 * dış yük durur: F_p ≤ F_ön ≤ F_c olduğundan sıraları hiç değişmez; dar kalınca birbirlerini iterler.
 */
export interface Placed {
  id: keyof Texts | 'arrow';
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight: 500 | 700;
  tone: 'bolt' | 'clamp' | 'load' | 'text' | 'muted';
  box: Box;
}

const APART = 8;

export function placeLabels(l: Layout, p: BoltParams, q: SimQuantities, texts: Texts, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const left = l.bars.x;
  const right = l.width - l.bars.x;
  const put = (id: Placed['id'], text: string, x: number, y: number, size: number, weight: Placed['weight'], tone: Placed['tone'], align: Placed['align'] = 'left') => {
    if (text) placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  };
  const wide = (text: string, size: number, weight: number) => (text ? measure(text, size, weight) : 0);

  // Üst satır: "ön yük" çizgisinin solunda biter, çekmenin değeri çubuğun ucunda başlar.
  const name = wide(texts.preload, l.font, 500);
  const pull = wide(texts.bolt, l.strong, 700);
  const boltX = Math.min(Math.max(forceX(l, q.bolt as number), left + name + APART), right - pull);
  put('preload', texts.preload, Math.min(Math.max(forceX(l, p.preload), left + name), texts.bolt ? boltX - APART : right), l.rows.above, l.font, 500, 'text', 'right');
  put('bolt', texts.bolt, boltX, l.rows.above, l.strong, 700, 'bolt');

  // Alt satır: basmanın değeri çubuğun ucunda biter, dış yük onun sağında başlar; sığmazsa yalnızca okun yanında yazar.
  const press = wide(texts.clamp, l.strong, 700);
  const clampEnd = Math.max(forceX(l, q.clamp as number), left + press);
  put('clamp', texts.clamp, clampEnd, l.rows.below, l.strong, 700, 'clamp', 'right');
  if (clampEnd + APART + wide(texts.load, l.strong, 700) <= right) put('load', texts.load, clampEnd + APART, l.rows.below, l.strong, 700, 'load');

  put('axis', texts.axis, l.width / 2, l.rows.axis, l.font, 500, 'muted', 'center');
  // İki ok birlikte P'dir: yazı birinin yanında değil, ikisinin arasında durur.
  put('arrow', texts.load, l.cx, sectionOf(l, p).top - l.bolt.headH - l.strong / 2 - 5, l.strong, 700, 'load', 'center');
  return placed;
}
