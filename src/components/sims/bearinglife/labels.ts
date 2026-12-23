import { formatNumber } from '@/lib/format';
import { BEARINGS } from '@/lib/sim/bearinglife.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { onRuler, rulerX, type Layout } from './geometry';
import { say } from './text';

/**
 * Tuvalin yazıları: sayaçlar panonun üstünde, L₁₀ bayrağın tepesinde, "şimdi" imlecin altında, bölmeler en altta. Bayrağın
 * ve imlecin yazısı kendi yerinin ortasındadır, kenarda cetvelin içinde kalacak kadar kayar.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'failed' | 'running' | 'flag' | 'now' | 'muted';
}

/** Cetvelin bölmeleri [saat] */
export const TICKS = [0, 10_000, 20_000, 30_000] as const;

/** Kapı kilitliyken yalnızca panonun adı ve cetvelin bölmeleri yazılır. */
export function sceneLabels(l: Layout, q: SimQuantities, locked: boolean, measure: Measure): Label[] {
  const { header, font, ruler } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], size = font): Label => ({
    id, text, x, y, size, weight: tone === 'muted' ? 500 : 700, align, tone,
  });
  const ticks = TICKS.map((hours, i): Label => {
    const align = i === 0 ? 'left' : i === TICKS.length - 1 ? 'right' : 'center';
    // Bir punto küçük: en dar telefonda, geniş metin aralığında da komşu bölmeler birbirine değmez.
    return label(`tick${hours}`, i === 0 ? '0 saat' : formatNumber(hours, 0), rulerX(l, hours), ruler.tickRow, align, 'muted', font - 1);
  });
  if (locked) return [label('all', `${BEARINGS} eş rulman`, ruler.x0, header, 'left', 'muted', font + 1), ...ticks];

  /** Yazının ortası `x`tedir; taşacaksa cetvelin içine kayar. */
  const centered = (id: 'flag' | 'now', text: string, x: number, y: number): Label => {
    const half = measure(text, font, 700) / 2;
    return label(id, text, Math.max(ruler.x0 + half, Math.min(ruler.x1 - half, x)), y, 'center', id);
  };
  const hours = q.lifeHours as number;
  return [
    label('failed', `yorulmuş ${say(q, 'failed')}`, ruler.x0, header, 'left', 'failed', font + 1),
    label('running', `çalışan ${say(q, 'running')}`, ruler.x1, header, 'right', 'running', font + 1),
    centered('flag', `L₁₀: ${say(q, 'lifeHours')}`, onRuler(hours) ? rulerX(l, hours) : ruler.x1, ruler.flagRow),
    centered('now', `şimdi: ${say(q, 'elapsed')}`, rulerX(l, q.elapsed as number), ruler.nowRow),
    ...ticks,
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
