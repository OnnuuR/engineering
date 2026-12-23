import { textBox, type Box, type Measure } from '../shared/canvas';
import { MINUTE_TICKS, PARTS_AXIS, PER_ROW, SPEED_AXIS, minuteX, partsY, speedX, stackTop, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  speed: number;
  change: number;
  /** Takım ömrü ve saatte kesmeye giden süre [dk] */
  life: number;
  cut: number;
  parts: number;
  best: { speed: number; parts: number };
  /** Kapı kilitli: parçalar ve eğri (kapının cevabı) çizilmez. */
  locked: boolean;
  /** Tablodaki metinler */
  texts: { life: string; change: string; cut: string; idle: string; parts: string; best: string };
}

export type Tone = 'cut' | 'change' | 'now' | 'best' | 'muted' | 'ink';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: number;
  tone: Tone;
  box: Box;
}

export const WAITING = ['Çıkan parça ve eğri', 'tahminden sonra çizilir'] as const;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): void => {
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle') });
  };
  const { strip, total, plot, stack } = l;
  const right = strip.x + strip.w;
  put('life', `T = ${s.texts.life}`, strip.x, 13, 'left', 'cut', 700);
  put('change', `t_d = ${s.texts.change}`, right, 13, 'right', 'change', 700);
  // Toplamın yazısı kendi renginin içindedir; oraya sığmazsa yalnızca tabloda durur.
  const inside = (id: string, text: string, from: number, to: number): void => {
    const [a, b] = [minuteX(l, from), minuteX(l, to)];
    if (measure(text, l.font, 700) + 4 <= b - a) put(id, text, (a + b) / 2, total.y + total.h / 2, 'center', 'ink', 700);
  };
  inside('cut', s.texts.cut, 0, s.cut);
  inside('idle', s.texts.idle, s.cut, 60);
  const minutes = total.y + total.h + 13;
  for (const t of MINUTE_TICKS) put(`m${t}`, t === 60 ? '60\u202fdk' : String(t), minuteX(l, t), minutes, t === 0 ? 'left' : t === 60 ? 'right' : 'center', 'muted');

  if (s.locked) {
    const middle = plot.y + plot.h / 2;
    WAITING.forEach((line, i) => put(`waiting${i}`, line, l.width / 2, middle + (i - 0.5) * 18, 'center', 'muted'));
    return placed;
  }

  const title = plot.y - 30;
  put('title', 'Çıkan parça', stack.x, title, 'left', 'muted');
  put('best', s.texts.best, right, title, 'right', 'best', 700);
  put('parts', s.texts.parts, stack.x + (PER_ROW * stack.pitch) / 2, stackTop(l, s.parts) - 9, 'center', 'now', 700);
  for (const t of PARTS_AXIS.ticks) put(`p${t}`, String(t), plot.x - 6, partsY(l, t), 'right', 'muted');
  const bottom = plot.y + plot.h;
  for (const t of l.compact ? SPEED_AXIS.compactTicks : SPEED_AXIS.ticks) put(`v${t}`, String(t), speedX(l, t), bottom + 12, 'center', 'muted');
  put('speed', 'v (m/dk)', right, bottom + 28, 'right', 'muted');
  return placed;
}
