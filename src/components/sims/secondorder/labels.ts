import { formatNumber } from '@/lib/format';
import { STRING_HEIGHT, TARGET_HEIGHT } from '@/lib/sim/secondorder.sim';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { HEIGHT_AXIS, TIME_AXIS, heightY, peakOf, settlingX, timeX, type Layout } from './geometry';

/** Sahnenin durumu ve tablodaki biçimiyle yazılacak değerler. */
export interface SceneState {
  omega: number;
  zeta: number;
  texts: { overshoot: string; settling: string };
  /** Kapı kilitli: iz, tepe, bayrak ve değerler çizilmez; drone yerdedir. */
  locked: boolean;
}

export type Tone = 'text' | 'muted' | 'target' | 'string' | 'settling';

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

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { plot, font, rows } = l;
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 500): void => {
    placed.push({ id, text, x, y, align, size: font, weight, tone, box: textBox(x, y, measure(text, font, weight), font, align, 'middle') });
  };
  const margin = plot.x - 6;
  const target = heightY(l, TARGET_HEIGHT);
  const string = heightY(l, STRING_HEIGHT);

  put('height', 'yükseklik (m)', 4, 4 + font / 2, 'left', 'muted');
  for (const m of HEIGHT_AXIS.ticks) put(`h${m}`, m === 0 ? '0' : formatNumber(m, 2), margin, heightY(l, m), 'right', 'muted');
  // İki satır: ad ve yükseklik, kendi çizgisinin iki yanında. Hedef ile ip arası telefonda 28 px'tir.
  for (const [id, name, value, y] of [['target', 'hedef', TARGET_HEIGHT, target], ['string', 'ip', STRING_HEIGHT, string]] as const) {
    put(id, name, margin, y - font / 2 - 0.5, 'right', id, 700);
    put(`${id}Value`, formatNumber(value, 2), margin, y + font / 2 + 0.5, 'right', id, 700);
  }
  for (const t of TIME_AXIS.ticks) put(`s${t}`, String(t), timeX(l, t), rows.seconds, 'center', 'muted');
  put('name', 'zaman (s)', plot.x + plot.w / 2, rows.name, 'center', 'muted');
  if (s.locked) return placed;

  /** Yazının ortası, kutusu [left, right] içinde kalacak biçimde */
  const within = (text: string, x: number, left: number): number => {
    const half = measure(text, font, 700) / 2;
    return Math.max(left + half, Math.min(l.width - 2 - half, x));
  };
  // Aşım tepenin üstüne yazılır: hiçbir iz tepeden yukarı çıkmaz, geç gelen tepenin yanında drone durabilir. Yazı ipe
  // binecekse ipin üstüne geçer.
  const peak = peakOf(l, s);
  let y = (peak ? peak[1] : target) - l.drone.tall - 3 - font / 2;
  if (peak && Math.abs(y - string) < font / 2 + 2) y = string - 4 - font / 2;
  put('overshoot', s.texts.overshoot, within(s.texts.overshoot, peak ? peak[0] : l.width, plot.x + 4), y, 'center', 'target', 700);

  const flag = settlingX(l, s);
  const settling = `oturma ${s.texts.settling}${flag === null ? ' →' : ''}`;
  put('settling', settling, within(settling, flag ?? l.width, 2), rows.settling, 'center', 'settling', 700);
  return placed;
}
