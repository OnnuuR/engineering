import { INSIDE } from '@/lib/sim/thermalwall.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { R_TICKS, T_TICKS, tempY, type Layout } from './geometry';
import { wallText } from './text';

/**
 * Tuvalin yazıları. Sıcaklık çizgisi hep sağa doğru iner: iç hava ve iç yüzey yazıları çizginin üstünde,
 * dış hava yazısı altında durur ve ona hiçbir durumda değmez (birim testi bütün ızgarada sınar).
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'heat' | 'temperature' | 'text' | 'muted';
}

/** Kilitliyken modelin sonucu olan üç değer (iç yüzey, q, ΣR) yazılmaz. */
export function sceneLabels(l: Layout, q: SimQuantities, locked: boolean): Label[] {
  const { font, chain } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], big = false): Label => ({
    id,
    text,
    x,
    y,
    size: big ? font + 2 : font,
    weight: big ? 700 : 500,
    align,
    tone,
  });
  const brick = (q.brick as number) * l.perCm;
  const gap = font / 2 + 6;
  const row = font / 2 + 4;
  const under = chain.y + chain.h + font / 2 + 6;
  return [
    label('inside', 'içeri', 4, row, 'left', 'muted'),
    label('brick', 'tuğla', l.wall + brick / 2, row, 'center', 'muted'),
    label('outside', 'dışarı', l.x1, row, 'right', 'muted'),
    ...T_TICKS.map((t) => label(`t${t}`, String(t).replace('-', '−'), l.x0 - 3, tempY(l, t), 'right', 'muted')),
    label('insideT', `${INSIDE}\u202f°C`, l.x0 + 4, tempY(l, INSIDE) - gap, 'left', 'temperature'),
    label('outsideT', wallText(q, 'tout'), l.x1 - 2, tempY(l, q.tout as number) + gap, 'right', 'temperature'),
    ...R_TICKS.map((r) => label(`r${r}`, String(r).replace('.', ','), chain.x + r * chain.perR, under, r === 0 ? 'left' : 'center', 'muted')),
    label('axis', 'ısıl direnç R (m²·K/W)', l.width / 2, under + font + 4, 'center', 'muted'),
    ...(locked
      ? []
      : [
          label('surface', wallText(q, 'surface'), l.wall + 6, tempY(l, q.surface as number) - gap - 1, 'left', 'temperature', true),
          label('flux', `q = ${wallText(q, 'flux')}`, l.x0 + 6, l.bottom + font / 2 + 5, 'left', 'heat', true),
          label('total', `ΣR = ${wallText(q, 'total').split(/\s/)[0]}`, chain.x, chain.y - font / 2 - 6, 'left', 'text', true),
        ]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
