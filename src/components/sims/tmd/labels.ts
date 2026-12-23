import type { Link } from '@/lib/physics/tmd';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { ARROW_REACH, MAX_TOWER, frequencyX, ratioY, type Layout } from './geometry';

/**
 * Tuvalin yazıları (saf). Yerleri durumdan bağımsızdır: her yazı, hiçbir durumda bandın, bloğun, rayın, okun ya da
 * eğrinin girmediği bir yerde durur (birim testi bütün ızgarada sınar). Kulenin ve bloksuz kulenin adları kendi
 * değerlerinin üstündedir; bant ile tuvalin kenarı arasına ancak iki satırda sığarlar.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'tower' | 'block' | 'bare' | 'wind' | 'muted';
}

export interface LabelTexts {
  /** Kulenin ve bloksuz kulenin genlik oranı */
  tower: string;
  bare: string;
  /** Blok yoksa `null` */
  block: string | null;
}

/** Eğrideki ad çizgilerinin (kule, bloksuz) başı ve boyu */
export const keyAt = (l: Layout, row: 0 | 1): { x: number; y: number; w: number } => ({
  x: frequencyX(l.plot, 1.05),
  y: ratioY(l.plot, 25) + row * (l.font + 6),
  w: 12,
});

/** `texts` yoksa kapı kilitlidir: değerler, okların ve eğrilerin adları yazılmaz. Yay ile sönümleyici serbest bloktadır. */
export function sceneLabels(l: Layout, link: Link, texts: LabelTexts | null): Label[] {
  const { cx, unit, font, plot, block, cap, force, rail } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], bold = false): Label => ({
    id, text, x, y, size: font, weight: bold ? 700 : 500, align, tone,
  });
  // Kule bandının ucundayken tepe katı yazıya değmez.
  const side = MAX_TOWER * unit + cap.half + 5;
  const first = cap.top + cap.h / 2 + 5;
  const second = first + font + 2;
  const arrows = cx + ARROW_REACH * unit + 6;
  // Bloğun adına yer kalsın diye iki ad rayın ucundan biraz dışarı taşar.
  const ends = rail.half + 14;
  const bottom = plot.y + plot.h;
  const blockY = block.top - 4 - font / 2;
  return [
    label('axisY', 'kulenin genlik oranı M₁', plot.x, plot.y - 7 - font / 2, 'left', 'muted'),
    ...[0, 10, 20].map((m) => label(`m${m}`, String(m), plot.x - 6, ratioY(plot, m), 'right', 'muted')),
    ...['0,8', '0,9', '1,0', '1,1', '1,2'].map((r, i) => label(`r${i}`, r, frequencyX(plot, 0.8 + i / 10), bottom + 7 + font / 2, 'center', 'muted')),
    label('axisX', 'frekans oranı r', plot.x + plot.w / 2, bottom + 9 + 1.5 * font, 'center', 'muted'),
    label('tower', 'kule', cx - side, first, 'right', 'tower'),
    ...(link === 'free'
      ? [label('spring', 'yay', cx - ends, blockY, 'left', 'muted'), label('damper', 'sönüm', cx + ends, blockY, 'right', 'muted')]
      : []),
    ...(texts
      ? [
          label('towerValue', texts.tower, cx - side, second, 'right', 'tower', true),
          label('bare', 'bloksuz', cx + side, first, 'left', 'bare'),
          label('bareValue', texts.bare, cx + side, second, 'left', 'bare', true),
          ...(texts.block ? [label('block', `blok ${texts.block}`, cx, blockY, 'center', 'block', true)] : []),
          label('wind', 'rüzgâr', arrows, force.wind, 'left', 'wind'),
          ...(texts.block ? [label('pull', 'çekiş', arrows, force.pull, 'left', 'block')] : []),
          ...(['kule', 'bloksuz'] as const).map((name, i) => {
            const { x, y, w } = keyAt(l, i as 0 | 1);
            return label(`key${i}`, name, x + w + 5, y, 'left', i === 0 ? 'tower' : 'bare');
          }),
        ]
      : link === 'none'
        ? []
        : [label('block', 'blok', cx, blockY, 'center', 'block')]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
