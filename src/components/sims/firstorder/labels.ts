import { shareAt } from '@/lib/physics/firstorder';
import { formatNumber, joinValue } from '@/lib/format';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { GHOST_WATER, TEMP_AXIS, TIME_AXIS, tempY, timeX, type Layout } from './geometry';

/** Sahnenin durumu ve tablodaki biçimiyle yazılacak değerler. */
export interface SceneState {
  water: number;
  tau: number;
  time: number;
  texts: { water: string; tau: string; time: string; temp: string };
  /** Kapı kilitli: eğri, sarkıtlar, bayrak, termometrenin dolgusu ve değerler çizilmez. */
  locked: boolean;
}

export type Tone = 'text' | 'muted' | 'water' | 'tau';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: 500 | 700;
  tone: Tone;
  box: Box;
}

/** Bayrağın flaması [px]: direkten sağa genişliği ve boyu */
export const PENNANT = { w: 10, h: 11 } as const;

/** τ'nun katlarının yazılma önceliği: yer dar olunca τ (%63) ile 3τ (%95) kalır. */
const PRIORITY = [1, 3, 2, 4] as const;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { plot, font, rows } = l;
  const right = plot.x + plot.w;
  const boxOf = (text: string, x: number, y: number, align: Placed['align'], weight: Placed['weight']): Box =>
    textBox(x, y, measure(text, font, weight), font, align, 'middle');
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 500): Box => {
    const box = boxOf(text, x, y, align, weight);
    placed.push({ id, text, x, y, align, size: font, weight, tone, box });
    return box;
  };

  const head = plot.y - 8 - font / 2;
  put('T', 'T (°C)', 4, head, 'left', 'muted');
  for (const t of TEMP_AXIS.ticks) put(`T${t}`, String(t), plot.x - l.hangerHalf - 3, tempY(l, t), 'right', 'muted');
  for (const t of TIME_AXIS.ticks) put(`s${t}`, String(t), timeX(l, t), rows.seconds, 'center', 'muted');
  put('name', 'zaman (s)', plot.x + plot.w / 2, rows.name, 'center', 'muted');
  // Suyun yazısı çizgisinin dış yanındadır: soluk eğri 40 °C'de biter, yazı onun karşı tarafında kalır.
  const outward = s.water < GHOST_WATER ? 1 : -1;
  put('water', `su ${s.texts.water}`, right - 2, tempY(l, s.water) + outward * (8 + font / 2), 'right', 'water', 700);
  if (s.locked) return placed;

  put('tau', `τ = ${s.texts.tau}`, timeX(l, s.tau) + PENNANT.w + 5, plot.y + font / 2, 'left', 'tau', 700);
  const temp = put('temp', s.texts.temp, l.width - 4, head, 'right', 'text', 700);
  put('t', `t = ${s.texts.time}`, Math.min(right, temp.left - 12), head, 'right', 'text');
  // İki satır: τ'nun katları ve o anda alınan yol. Yüzde, yalnızca üstünde katı yazan sütuna konur.
  const kept: Record<'k' | 'p', Box[]> = { k: [], p: [] };
  const column = (id: 'k' | 'p', k: number, text: string, y: number, tone: Tone): boolean => {
    const x = timeX(l, k * s.tau);
    if (kept[id].some((other) => overlaps(boxOf(text, x, y, 'center', 700), other, 3, 0))) return false;
    kept[id].push(put(`${id}${k}`, text, x, y, 'center', tone, 700));
    return true;
  };
  put('way', 'yol', 2, rows.way, 'left', 'muted');
  for (const k of PRIORITY)
    if (column('k', k, k === 1 ? 'τ' : `${k}τ`, rows.tau, 'tau'))
      column('p', k, joinValue({ value: formatNumber(100 * shareAt(k * s.tau, s.tau), 0), unit: '%' }), rows.way, 'text');
  return placed;
}
