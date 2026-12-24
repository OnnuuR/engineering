import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout } from './geometry';
import type { SceneText } from './text';

/** Tuvalin yazıları. Başlık ve sayımın üç satırı mekanizmanın kutusunun dışındadır; motorun harfini çizim yazar. */
export interface Label {
  id: keyof SceneText;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left';
  tone: 'text' | 'muted';
}

export function sceneLabels({ width, compact, font, linkage, board }: Layout, scene: SceneText): Label[] {
  const label = (id: Label['id'], x: number, y: number, weight: Label['weight'], tone: Label['tone'], size = font): Label => ({
    id, text: scene[id], x, y, size, weight, align: 'left', tone,
  });
  return [
    // En dar telefonda, geniş harf aralığında uzun başlık sığmaz.
    { ...label('title', 10, linkage.y / 2 + 1, 700, 'text'), text: width < 300 ? scene.title.replace('Kalemin izi', 'İz') : scene.title },
    label('brought', board.x, board.brought, 500, 'muted'),
    label('taken', board.x, board.taken, 500, 'muted'),
    label('rest', board.x, board.rest, 700, 'text', font + (compact ? 1 : 4)),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
