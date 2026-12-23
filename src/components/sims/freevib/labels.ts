import { formatNumber, joinValue } from '@/lib/format';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { A_MAX, WINDOW, levelY, timeX, type Layout, type Moment, type Scene } from './geometry';

/**
 * Tuvalin yazıları. Kütlelerin numaraları ile cetvelin δ'sı çizimle birlikte yer değiştirir; öbürlerinin yeri
 * sabittir ve eğrilerin, yayların, kütlelerin hiçbir durumda girmediği yerdedir (birim testi bütün aralıkta sınar).
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'ruler' | 'text' | 'muted';
  /** Dolu bir yüzeyin üstünde (kütle, tavan): zemin renginde hale çizilmez */
  plain?: boolean;
}

export interface LabelTexts {
  sag: string;
  /** `null`: kapı kilitli; salınımın süresini söyleyen yazılar yazılmaz */
  live: { freq: string; period: string; quarter: string } | null;
  /** Hareket oynuyor: gerçeğinden yavaş olduğu söylenir */
  slow: boolean;
}

export function sceneLabels(l: Layout, scene: Scene, moment: Moment, texts: LabelTexts): Label[] {
  const { font, plot } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], more: Partial<Label> = {}): Label => ({
    id, text, x, y, size: font, weight: 500, align, tone, ...more,
  });
  const bold = { weight: 700 } as const;
  const edge = l.width - 5;
  const right = plot.x + plot.w + 6;
  const [top, bottom] = [levelY(l, A_MAX), levelY(l, -A_MAX)];
  const ticks = bottom + font / 2 + 7;
  const above = top - 14 - font / 2;
  const foot = l.height - font / 2 - 5;
  const { live } = texts;
  return [
    ...moment.x.map((x, i) => label(`mass${i + 1}`, String(i + 1), l.masses[i]!, levelY(l, x) + scene.body.h / 2 + 0.5, 'center', 'text', { ...bold, plain: true })),
    label('delta', 'δ', l.free + 6, levelY(l, scene.sag / 2), 'left', 'ruler', bold),
    label('sag', `δ = ${texts.sag}`, 4, foot, 'left', 'ruler', bold),
    label('t0', '0', timeX(l, 0), ticks, 'center', 'muted'),
    label('tHalf', formatNumber(WINDOW / 2, 1), timeX(l, WINDOW / 2), ticks, 'center', 'muted'),
    label('tEnd', joinValue({ value: formatNumber(WINDOW, 0), unit: 's' }), timeX(l, WINDOW), ticks, 'center', 'muted'),
    label('xMax', String(A_MAX), right, top, 'left', 'muted'),
    label('xZero', '0', right, l.eq, 'left', 'muted'),
    label('xMin', `−${A_MAX}`, right, bottom, 'left', 'muted'),
    label('xName', 'x (mm)', edge, above - font - 5, 'right', 'muted'),
    ...(live
      ? [
          label('period', `T = ${live.period}`, plot.x, above, 'left', 'text', bold),
          label('quarter', `T/4 = ${live.quarter}`, plot.x, ticks + font + 5, 'left', 'text', bold),
          // Cetvelin okuması ile frekans aynı satırdadır: biri öbürünü söyler.
          l.compact ? label('freq', `fₙ = ${live.freq}`, edge, foot, 'right', 'text', bold) : label('freq', `fₙ = ${live.freq}`, plot.x, foot, 'left', 'text', bold),
        ]
      : []),
    ...(texts.slow ? [label('slow', 'yavaş gösterim', edge, font / 2 + 3, 'right', 'muted', { plain: true })] : []),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
