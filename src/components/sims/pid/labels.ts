import { HORIZON, START_TEMP, TARGET_TEMP } from '@/lib/physics/pid';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { PART_AXIS, TEMP_AXIS, partY, tempY, timeX, type Layout } from './geometry';

/** Tuvalin yazıları. Hepsi grafiklerin dışındadır: eğri hiçbir durumda bir yazının altından geçmez. */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'p' | 'i' | 'd' | 'target' | 'text' | 'muted';
}

/** `time` yoksa (kapı kilitli) oynatma anı yazılmaz. */
export function sceneLabels(l: Layout, time: string | null): Label[] {
  const { temp, parts, font } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], bold = false): Label => ({
    id, text, x, y, size: font, weight: bold ? 700 : 500, align, tone,
  });
  const tick = (id: string, value: number, y: number, tone: Label['tone'] = 'muted') =>
    label(id, String(value).replace('-', '−'), temp.x - 6, y, 'right', tone, tone === 'target');
  const above = (y: number) => y - font / 2 - 7;
  const below = parts.y + parts.h + font / 2 + 6;
  return [
    label('tempName', 'sıcaklık (°C)', 4, above(temp.y), 'left', 'text'),
    label('partsName', 'katkılar (°C)', 4, above(parts.y), 'left', 'text'),
    label('oven', 'fırın', l.oven.x + l.oven.w / 2, above(l.oven.y), 'center', 'muted'),
    tick('tMax', TEMP_AXIS.max, tempY(l, TEMP_AXIS.max)),
    tick('tTarget', TARGET_TEMP, tempY(l, TARGET_TEMP), 'target'),
    tick('tStart', START_TEMP, tempY(l, START_TEMP)),
    ...[PART_AXIS.max, 200, 0, PART_AXIS.min].map((value) => tick(`p${value}`, value, partY(l, value))),
    ...[0, HORIZON / 2, HORIZON].map((minutes) => label(`m${minutes}`, String(minutes), timeX(parts, minutes), below, 'center', 'muted')),
    label('axis', 'zaman (dk)', parts.x + parts.w / 2, below + font + 4, 'center', 'muted'),
    label('P', 'P', l.bars[0], below, 'center', 'p', true),
    label('I', 'I', l.bars[1], below, 'center', 'i', true),
    label('D', 'D', l.bars[2], below, 'center', 'd', true),
    ...(time === null ? [] : [label('time', `t = ${time}`, l.width - 6, above(parts.y), 'right', 'text')]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
