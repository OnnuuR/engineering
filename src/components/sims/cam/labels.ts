import { BASE, LIFT, camSim, type CamParams } from '@/lib/sim/cam.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { TOP_RADIUS, angleX, valueY, type Layout, type StripId } from './geometry';
import { peakText } from './text';

/** Tuval yazılarının yeri (saf). Kapı kilitliyken hız ile ivmenin değerleri yerine ne zaman çizilecekleri yazılır. */
export type Tone = StripId | 'spike' | 'text' | 'muted';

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

const NAMES: Readonly<Record<StripId, string>> = { s: 'yol s', v: 'hız v', a: 'ivme a' };
const TICKS: Readonly<Record<StripId, ReadonlyArray<readonly [value: number, text: string]>>> = {
  s: [[LIFT, '20'], [0, '0']],
  v: [[1, '1'], [0, '0'], [-1, '−1']],
  a: [[50, '50'], [0, '0'], [-50, '−50']],
};
/** Bölüm sınırları; turun sonu ayrıca, sağa dayalı yazılır. */
const ANGLES = [0, 30, 120, 180, 270] as const;
export const WAITING = ['Hız ve ivme', 'tahminden sonra çizilir'] as const;

/** İzleyicinin yatağının yanındaki yazı satırı ve yatağın dış kenarı [mm]; kopan uç bu satırın altından geçer. */
const GUIDE = { row: TOP_RADIUS + 17.6, outer: 14 } as const;
/** Yol, kamın üstünde adını taşıyacak kadar uzun mu? [px] */
const PATH_ROOM = 15;

export function sceneLabels(l: Layout, { theta }: CamParams, q: SimQuantities, locked: boolean, measure: Measure): Label[] {
  const { cam, strips, font, head, axis } = l;
  const put = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Tone, weight: Label['weight'] = 500): Label => ({ id, text, x, y, size: font, weight, align, tone });
  const above = (radius: number): number => cam.cy - radius * cam.scale;
  const path = q.s as number;
  // Yolun adı, profilin yüksek yanında durur: çıkışta sağda (sırası gelen yan), inişte solda.
  const side = theta < 150 ? 1 : -1;
  const ids = ['s', 'v', 'a'] as const;
  const bounded = (id: StripId): boolean => /\d/.test(peakText(q, id));
  const { a } = strips;
  const angles = a.y + a.h + axis / 2 + 1;
  return [
    put('follower', 'izleyici', cam.cx - GUIDE.outer * cam.scale - 6, above(GUIDE.row), 'right', 'text', 700),
    put('speed', `ω ${formatById(camSim, q, 'speed')}`, cam.cx + GUIDE.outer * cam.scale + 6, above(GUIDE.row), 'left', 'muted'),
    put('cam', 'kam', cam.cx, above(-20), 'center', 'muted', 700),
    put('base', 'r', cam.cx + 5, above(18), 'left', 'muted'),
    { ...put('base-index', 'b', cam.cx + 5 + measure('r', font, 500), above(18) + 4, 'left', 'muted'), size: font - 3 },
    ...(path * cam.scale >= PATH_ROOM ? [put('path', 's', cam.cx + side * 6, above(BASE + path / 2), side > 0 ? 'left' : 'right', 's', 700)] : []),
    // Sınırsız ivmenin yanında birim yazmaz; şeridin sayıları birimsiz kalmasın.
    ...ids.map((id) => put(`${id}-name`, id === 'a' && !locked && !bounded(id) ? `${NAMES.a}, m/s²` : NAMES[id], strips[id].x, strips[id].y - head / 2, 'left', id, 700)),
    ...ids.filter((id) => id === 's' || !locked).flatMap((id) => {
      const { x, y, w } = strips[id];
      const peak = peakText(q, id);
      return [
        put(`${id}-peak`, bounded(id) ? `tepe ${peak}` : peak, x + w, y - head / 2, 'right', bounded(id) ? id : 'spike', 700),
        ...TICKS[id].map(([value, text]) => put(`${id}${text}`, text, x - 7, valueY(strips[id], value), 'right', 'muted')),
      ];
    }),
    ...(locked ? WAITING.map((line, i) => put(`waiting${i}`, line, a.x + a.w / 2, a.zero + (i - 0.5) * (font + 6), 'center', 'muted')) : []),
    put('theta', 'θ', a.x - 11, angles, 'right', 'muted'),
    ...ANGLES.map((angle) => put(`angle${angle}`, String(angle), angleX(a, angle), angles, 'center', 'muted')),
    put('angle360', '360°', a.x + a.w + 5, angles, 'right', 'muted'),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
