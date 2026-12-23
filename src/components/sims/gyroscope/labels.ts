import { textBox, type Box, type Measure } from '../shared/canvas';
import type { GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import { dialScene, sideReach, type Layout, type Point } from './geometry';
import { REST } from './loop';
import type { SceneTexts } from './text';

/**
 * Tuvalin yazıları. Hepsi durur: mil ve H oku dolanırken yazılar yerinden kıpırdamaz. Yandan bakışta tekerin
 * uzanamadığı iki sütunda, üstten bakışta ok ucunun çemberinin dışındadırlar. Teker öbür yana geçince kuvvetin yazısı
 * okundan uzakta kalır; bu yüzden kuvvetin yönünü de yazar.
 */
export type Tone = 'momentum' | 'push' | 'support' | 'text' | 'muted';

interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

const PAD = 8;

export function sceneLabels(l: Layout, params: GyroscopeParams, texts: SceneTexts, locked: boolean): Label[] {
  const { side, dial, font } = l;
  const line = font + 4;
  const label = (id: string, text: string, [x, y]: Point, align: Label['align'], tone: Tone, weight: Label['weight'] = 700, size = font): Label => ({
    id, text, x, y, size, weight, align, tone,
  });
  /** Alt alta satırlar; `y` ilk satırın ortası */
  const stack = (id: string, lines: readonly string[], x: number, y: number, align: Label['align'], tone: Tone) =>
    lines.map((item, i) => label(`${id}${i}`, item, [x, y + i * line], align, tone));
  const top = (box: Layout['side']['box']) => box.y + PAD + font / 2;
  const titles = [
    label('side', texts.side, [side.box.x + PAD, top(side.box)], 'left', 'muted', 500),
    label('dial', texts.dial, [dial.box.x + PAD, top(dial.box)], 'left', 'muted', 500),
  ];
  if (locked) return titles;
  // Sütunlar tekerin en uzak yerinin dışında; satırlar H okunun yolunun (mafsal yüksekliği) altında.
  const reach = sideReach(l) + PAD;
  const below = side.y + 14 + font / 2;
  const right = dial.box.x + dial.box.w - PAD;
  const { letters } = dialScene(l, params, REST);
  return [
    ...titles,
    ...stack('support', texts.support, side.x - reach, below, 'right', 'support'),
    ...stack('weight', texts.weight, side.x + reach, below, 'left', 'push'),
    ...stack('sweep', texts.sweep, right, top(dial.box), 'right', 'momentum'),
    ...stack('turn', texts.turn, dial.box.x + PAD, dial.box.y + dial.box.h - PAD - font / 2 - line, 'left', 'text'),
    label('h', 'H', letters.h, 'center', 'momentum', 700, font + 2),
    label('m', 'M', letters.m, 'center', 'push', 700, font + 2),
  ];
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');
