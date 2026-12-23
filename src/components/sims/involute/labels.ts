import type { GearPair } from '@/lib/physics/involute';
import type { InvoluteParams } from '@/lib/sim/involute.sim';
import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';

/** Tuvalin yazıları: hepsi iki pencerenin dışındaki satırlarda durur, dişlerin üstüne yazı binmez. */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'first' | 'second' | 'line' | 'text' | 'muted';
}

/**
 * `live` yoksa (kapı kilitli) çevrim oranı, kavrama açısı ve değen çift sayısı yazılmaz. Değen çift sayısı yalnızca
 * dişler çizilirken yazılır: baş dairelerinin sınırladığı diş çiftlerini sayar; ip çiziminde düğüm daha çoktur.
 */
export function sceneLabels(
  l: Layout,
  pair: GearPair,
  view: InvoluteParams['view'],
  live: { ratio: string; angle: string; touching: number } | null,
): Label[] {
  const { whole, close, font } = l;
  const above = (y: number) => y - font / 2 - 5;
  const below = (rect: { y: number; h: number }) => rect.y + rect.h + font / 2 + 6;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], bold = false): Label => ({
    id, text, x, y, size: font, weight: bold ? 700 : 500, align, tone,
  });
  const [g1, g2] = pair.gears;
  return [
    label('first', `${g1.teeth} diş, döndüren`, whole.x + 2, above(whole.y), 'left', 'first', true),
    label('second', `${g2.teeth} diş`, whole.x + whole.w - 2, above(whole.y), 'right', 'second', true),
    label('close', 'değme bölgesi', close.x + 2, above(close.y), 'left', 'muted'),
    ...(live
      ? [
          label('ratio', `i = ${live.ratio}`, close.x + close.w - 2, above(close.y), 'right', 'text', true),
          label('angle', `α′ = ${live.angle}`, close.x + 2, below(close), 'left', 'line', true),
        ]
      : []),
    ...(live && view === 'teeth'
      ? [label('touching', `değen çift: ${live.touching}`, close.x + close.w - 2, below(close), 'right', 'text', true)]
      : []),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
