import { ROTOR } from '@/lib/sim/balancing.sim';
import { tieUnits } from '@/lib/format';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { stationX, type Layout } from './geometry';
import type { SceneTexts } from './text';

/**
 * Tuvalin yazıları. Hiçbiri rotorla birlikte yer değiştirmez: uçtan bakışın yazıları onun yanında (genişte üstünde ve
 * altında), yandan bakışınkiler üstünde ve ölçü çizgisinin altındadır. Okların ulaştığı şeride yazı konmaz.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'text' | 'muted' | 'weight' | 'pull';
}

export function sceneLabels(l: Layout, texts: SceneTexts): Label[] {
  const { font, line, text } = l;
  const label = (id: string, words: string, x: number, y: number, tone: Label['tone'], align: Label['align'] = 'left', weight: Label['weight'] = 500): Label => ({
    id,
    text: words,
    x,
    y,
    size: font,
    weight,
    align,
    tone,
  });
  const at = (mm: number) => stationX(l, mm / 1000);
  const [first, last] = [at(0), at(ROTOR.span)];
  const dims = text.dims + font / 2 + 4;
  // Dar tuvalde yatak yazısı yatağın altına ortalanınca kenardan taşardı; kenara yaslanır.
  const [leftX, leftAlign, rightX, rightAlign] = l.compact ? ([6, 'left', l.width - 6, 'right'] as const) : ([first, 'center', last, 'center'] as const);
  const { bearings } = text;
  return [
    label('endView', 'sol uçtan bakış', text.end.x, text.end.y, 'muted'),
    label('static', texts.static, text.end.x, text.end.y + line, 'text'),
    label('angle', texts.angle, text.facts.x, text.facts.y, 'text', 'left', 700),
    label('speed', texts.speed, text.facts.x, text.facts.y + line, 'muted'),
    ...(texts.weight === null ? [] : [label('weight', texts.weight, text.facts.x, text.facts.y + 2 * line, 'weight')]),
    label('sideView', 'yandan bakış', text.side.x, text.side.y, 'muted'),
    label('dynamic', texts.dynamic, text.side.x, text.side.y + line, 'text'),
    label('dimLeft', String(ROTOR.left), (first + at(ROTOR.left)) / 2, dims, 'muted', 'center'),
    label('dimMiddle', tieUnits(`${ROTOR.right - ROTOR.left} mm`), at(ROTOR.middle), dims, 'muted', 'center'),
    label('dimRight', String(ROTOR.span - ROTOR.right), (at(ROTOR.right) + last) / 2, dims, 'muted', 'center'),
    label('left', 'sol yatak', leftX, bearings, 'muted', leftAlign),
    label('leftPull', texts.bearing, leftX, bearings + line, 'pull', leftAlign, 700),
    label('right', 'sağ yatak', rightX, bearings, 'muted', rightAlign),
    label('rightPull', texts.bearing, rightX, bearings + line, 'pull', rightAlign, 700),
    ...(texts.sense === null ? [] : [label('sense', texts.sense, at(ROTOR.middle), bearings + line, 'pull', 'center')]),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
