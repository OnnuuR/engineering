import { textBox, type Box, type Measure } from '../shared/canvas';
import { gapOf, type Layout, type Scene } from './geometry';

/** Tuval yazılarının yerleşimi (saf). Yalnızca iki açıklık yazısı gezer: açıklığın ortasında, ama sahnenin içindedir. */
export type Tone = 'a' | 'b' | 'gap' | 'centre' | 'muted';

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

/** Sahneye yazılan metinler; kapı kilitliyken `after` yerine `waiting` yazılır. */
export interface Texts {
  before: { a: string; b: string; gap: string };
  after: { a: string; b: string; gap: string } | null;
  waiting: string;
  /** Uzunu sığmayınca (320 px'te geniş harf aralığı) kısası yazılır */
  total: readonly [long: string, short: string];
}

export function sceneLabels(l: Layout, scene: Scene, { before, after, waiting, total }: Texts, measure: Measure): Label[] {
  const { font, axis, right, y0, pitch, lines, momentum } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Tone, weight: Label['weight'] = 500, size = font): Label => ({
    id, text, x, y, size, weight, align, tone,
  });
  const small = font - 1;
  const gapLabel = (id: string, text: string, end: 'first' | 'last', y: number): Label => {
    const { from, to } = gapOf(scene, end);
    const half = measure(text, font, 500) / 2;
    return label(id, text, Math.min(right - half, Math.max(axis + half, (from + to) / 2)), y, 'center', 'gap');
  };
  const readings = (id: string, a: string, b: string, y: number): Label[] => [
    label(`${id}A`, a, axis, y, 'left', 'a', 700),
    label(`${id}B`, b, right, y, 'right', 'b', 700),
  ];
  return [
    ...readings('before', before.a, before.b, lines.speedsBefore),
    gapLabel('approach', before.gap, 'first', lines.approach),
    label('unit', 'ms', axis - 6, lines.approach, 'right', 'muted', 500, small),
    ...scene.flashes.map(({ t, y }) => label(`t${t}`, String(t).replace('-', '−'), axis - 6, y, 'right', 'muted', 500, small)),
    // Pembe çizginin adı, en ağır vurulanın bile sağında: orası çarpmaya kadar her durumda boştur.
    label('centre', 'kütle merkezi', l.contact + 2 * l.radius + 8, y0 - 3 * pitch, 'left', 'centre'),
    // Sağ kenar bu üç satırda her durumda boştur: vurulan oraya ancak son flaşlarda varır.
    label('above', 'önce', right, y0 - pitch, 'right', 'muted'),
    label('impact', 'çarpma', right, y0, 'right', 'muted'),
    label('below', 'sonra', right, y0 + pitch, 'right', 'muted'),
    ...(after
      ? [gapLabel('separation', after.gap, 'last', lines.separation), ...readings('after', after.a, after.b, lines.speedsAfter)]
      : [label('waiting', waiting, (axis + right) / 2, y0 + 2.5 * pitch, 'center', 'muted')]),
    label('total', total.find((text) => axis + measure(text, font, 500) <= right) ?? total[1], axis, momentum.title, 'left', 'centre'),
    label('momentumBefore', 'önce', axis, momentum.before, 'left', 'muted', 500, small),
    ...(after ? [label('momentumAfter', 'sonra', axis, (momentum.afterA + momentum.afterB) / 2, 'left', 'muted', 500, small)] : []),
  ];
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');
