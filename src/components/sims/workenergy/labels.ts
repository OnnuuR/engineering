import { textBox, type Box, type Measure } from '../shared/canvas';
import { AXIS_TICKS, roadX, type Band, type Layout } from './geometry';
import type { Reading } from './text';

/** Tuval yazılarının yerleşimi (saf). Okumalar sabit yerdedir; yalnızca iki engel yazısı engelle birlikte gezer. */
export type Tone = 'text' | 'muted' | 'energy' | 'obstacle';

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

interface Texts {
  upper: Reading;
  lower: Reading;
  /** Alttakinin engeldeki hâli; boşsa yazılmaz */
  note: string;
  /** Engelin yeri ve alttaki çubukların en yüksek noktası [px] */
  obstacle: number;
  noteTop: number;
}

const label = (id: string, text: string, x: number, y: number, size: number, align: Label['align'], tone: Tone, weight: 500 | 700 = 700): Label => ({
  id,
  text,
  x,
  y,
  size,
  weight,
  align,
  tone,
});

/** Bir arabanın adı, sürati ve kinetik enerjisi: telefonda çubukların üstünde iki satır, geniş ekranda sağda dört satır. */
function readingLabels(l: Layout, id: string, band: Band, { name, speed, energy }: Reading): Label[] {
  const { left, right } = l.text;
  if (l.compact) {
    const [first, second] = [band.top + 11, band.top + 28];
    return [
      label(`${id}Name`, name, left, first, l.font, 'left', 'muted', 500),
      label(`${id}Speed`, speed, right, first, l.bigFont, 'right', 'text'),
      label(`${id}EnergyName`, energy && 'kinetik enerjisi', left, second, l.font, 'left', 'energy', 500),
      label(`${id}Energy`, energy, right, second, l.font + 1, 'right', 'energy'),
    ];
  }
  const bottom = band.base + l.lane - 10;
  return [
    label(`${id}Name`, name, left, bottom - l.bigFont - 40, l.font, 'left', 'muted', 500),
    label(`${id}Speed`, speed, left, bottom - l.bigFont / 2 - 32, l.bigFont, 'left', 'text'),
    label(`${id}EnergyName`, energy && 'kinetik enerjisi', left, bottom - 18, l.font, 'left', 'energy', 500),
    label(`${id}Energy`, energy, left, bottom, l.font + 2, 'left', 'energy'),
  ];
}

export function sceneLabels(l: Layout, texts: Texts): Label[] {
  const axisY = l.lower.base + l.lane + 11;
  const last = AXIS_TICKS.length - 1;
  return [
    ...readingLabels(l, 'upper', l.upper, texts.upper),
    ...readingLabels(l, 'lower', l.lower, texts.lower),
    label('obstacle', 'engel', texts.obstacle + 9, l.upper.base - 9, l.font, 'left', 'obstacle'),
    label('note', texts.note, texts.obstacle + 4, texts.noteTop - 9, l.font, 'left', 'text'),
    ...AXIS_TICKS.map((metres, i) => {
      if (i === 0) return label('axis0', l.compact ? 'fren' : 'fren çizgisi', l.x0, axisY, l.font - 1, 'center', 'muted', 500);
      const [text, align] = i === last ? ([`${metres}\u202fm`, 'right'] as const) : ([String(metres), 'center'] as const);
      return label(`axis${metres}`, text, roadX(l, metres) + (i === last ? 10 : 0), axisY, l.font - 1, align, 'muted', 500);
    }),
  ].filter(({ text }) => text !== '');
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');
