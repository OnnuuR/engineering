import { FIN_RANGES } from '@/lib/sim/fin.sim';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { alongX, type Layout, type Strip } from './geometry';
import type { SceneTexts } from './text';

/** Tuval yazılarının yerleşimi (saf). Yalnızca uç sıcaklığı ile cetvelin iki adı çizimle birlikte gezer. */
export type Tone = 'text' | 'muted' | 'temperature' | 'heat';

export interface Label {
  id: keyof SceneTexts | 'mark1' | 'mark2';
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

/** Uç sıcaklığının ucun sağında istediği yer [px]: en geniş yazı tipi ve geniş metin aralığıyla */
const TIP_ROOM = 116;

/** `strips`: çizilen kanatçıklar; `marks`: cetvelin çentikleri [px] */
export function sceneLabels(l: Layout, texts: SceneTexts, strips: readonly Strip[], marks: readonly number[]): Label[] {
  const { font, bar, compact } = l;
  const label = (id: Label['id'], text: string, x: number, y: number, align: Label['align'], tone: Tone, weight: 500 | 700 = 500, size = font): Label => ({
    id,
    text,
    x,
    y,
    size,
    weight,
    align,
    tone,
  });
  const head = font / 2 + 5;
  const right = l.width - bar.x;
  const last = strips.at(-1)!;
  const tipX = last.x + (last.to - last.from) * l.perCm;
  // Son sıranın ucunun sağında durur; tek uzun kanatçıkta sağda yer kalmazsa okların altına iner.
  const under = tipX + TIP_ROOM > l.width;
  const tip = under
    ? label('tip', texts.tip, tipX, last.y + l.strip / 2 + l.gap + l.arrow + font / 2 + 6, 'right', 'temperature', 700)
    : label('tip', texts.tip, tipX + (compact ? 8 : 12), last.y, 'left', 'temperature', 700);
  const [first, second] = marks;
  const markY = l.ruler.y + l.ruler.height + font / 2 + 4;
  return [
    label('wall', texts.wall, 4, head, 'left', 'temperature', 700),
    // Telefonda havanın sıcaklığı yalnızca lejantta ve tablonun altında yazar.
    ...(compact
      ? [label('count', texts.count, right, head, 'right', 'text')]
      : [label('count', texts.count, alongX(l, FIN_RANGES.length.max / 2), head, 'center', 'text'), label('air', texts.air, right, head, 'right', 'muted')]),
    tip,
    ...(first === undefined ? [] : [label('mark1', texts.marks[0], Math.min(first, l.width - 8), markY, 'center', 'text', 700)]),
    ...(second === undefined ? [] : [label('mark2', texts.marks[1], Math.min(second - 4, l.width - 22), markY, 'left', 'text', 700)]),
    label('heat', texts.heat, bar.x, bar.y - l.bigFont / 2 - 5, 'left', 'heat', 700, l.bigFont),
    // Geniş ekranda verim Q'nun yanında durur; telefonda satırın öbür ucundadır.
    compact
      ? label('efficiency', texts.efficiency, right, bar.y - l.bigFont / 2 - 5, 'right', 'text', 700, font + 1)
      : label('efficiency', texts.efficiency, bar.x + 210, bar.y - l.bigFont / 2 - 5, 'left', 'text', 700, font + 2),
    label('ideal', texts.ideal, bar.x, bar.y + bar.height + font / 2 + 7, 'left', 'muted'),
  ].filter(({ text }) => text !== '');
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');
