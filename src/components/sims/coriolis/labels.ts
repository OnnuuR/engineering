import { textBox, type Box, type Measure } from '../shared/canvas';
import type { Point } from '@/lib/physics/coriolis';
import { arrowLength, type Arrow, type Layout, type Pose } from './geometry';

/**
 * Tuvalin yazıları. Değerler sabit bir köşededir; tablanın üstünde yalnızca iki kısa ad (2ωv ve ω²r) okuyla
 * birlikte gezer: biri Coriolis okunun ucunda, öbürü merkezcil okun Coriolis'ten uzak yanında.
 */
export type Tone = 'coriolis' | 'turning' | 'growing' | 'centripetal' | 'fixed' | 'table' | 'muted';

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

const label = (id: string, text: string, [x, y]: Point, size: number, align: Label['align'], tone: Tone, weight: 500 | 700 = 700): Label => ({
  id,
  text,
  x,
  y,
  size,
  weight,
  align,
  tone,
});

/** Dönme okunun adı: tablanın sağ alt köşesindeki boşlukta, okların ulaşamadığı uzaklıkta. */
export const spinLabel = (l: Layout): Label =>
  label('spin', 'ω', [l.table.cx + l.table.radius * 0.94, l.table.cy + l.table.radius * 0.94], l.font + 1, 'center', 'muted');

/** Değer satırları ve iki yarının başlıkları. */
export function bandLabels(l: Layout, lines: ReadonlyArray<{ text: string; tone: Tone }>): Label[] {
  return lines.map(({ text, tone }, i) => label(`band${i}`, text, [l.band.x, l.band.y + l.font * 0.6 + i * (l.font + 5)], l.font + 1, 'left', tone));
}

export function panelTitles(l: Layout, titles: readonly [string, string]): Label[] {
  const { turning: a, growing: b } = l;
  return [
    label('panel0', titles[0], [a.x + 4, a.y + l.font * 0.6], l.font, 'left', 'turning'),
    // Çevresel hız okları sağdan başlar; başlık onların başındadır.
    label('panel1', titles[1], [b.x + b.w - 4, b.y + l.font * 0.6], l.font, 'right', 'growing'),
  ];
}

/** Serbest diskte "iki yarı" çizimi yoktur; yerine iki gözlemcinin gördüğü yazılır, alt alta. */
export function observerLabels(l: Layout, lines: ReadonlyArray<{ text: string; tone: Tone }>): Label[] {
  const { x, y } = l.turning;
  return lines.map(({ text, tone }, i) => label(`observer${i}`, text, [x + 4, y + l.font * 0.6 + i * (l.font + 10)], l.font, 'left', tone));
}

/** Okların adları; `sign` Coriolis'in dönme yönüne göre işaretidir. Sıfır uzunluktaki okun adı yazılmaz. */
export function arrowLabels(l: Layout, pose: Pose, sign: number, arrows: { turning: Arrow; centripetal: Arrow }): Label[] {
  const side = sign === 0 ? 1 : sign;
  const { from } = arrows.turning;
  const [ax, ay] = [pose.along[0] * side, -pose.along[1] * side];
  const reach = Math.max(2 * arrowLength(arrows.turning), 12) + 11 + 13 * Math.abs(ax);
  const beside = 14 + 12 * Math.abs(ax);
  const middle: Point = [(from[0] + arrows.centripetal.to[0]) / 2, (from[1] + arrows.centripetal.to[1]) / 2];
  return [
    ...(sign === 0 ? [] : [label('coriolis', '2ωv', [from[0] + ax * reach, from[1] + ay * reach], l.font, 'center', 'coriolis')]),
    label('centripetal', 'ω²r', [middle[0] - ax * beside, middle[1] - ay * beside], l.font, 'center', 'centripetal'),
  ];
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');
