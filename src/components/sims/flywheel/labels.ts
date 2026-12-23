import { STROKE } from '@/lib/physics/flywheel';
import type { FlywheelParams } from '@/lib/sim/flywheel.sim';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { SPEED_TICKS, levelY, powerY, tapReach, timeX, type Layout } from './geometry';
import type { SceneTexts } from './text';

/**
 * Tuvalin yazıları. İki hız, kendi seviyesinin uzantısında durur: vuruştan önceki çizginin üstünde, vuruşun sonundaki
 * altında. Seviyeler birbirine ne kadar yaklaşırsa yaklaşsın yazılar bu yüzden çakışmaz.
 */
export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: 'text' | 'muted' | 'motor' | 'stroke';
}

export function sceneLabels(l: Layout, { speed }: FlywheelParams, texts: SceneTexts): Label[] {
  const { tank, strip, font, compact } = l;
  const label = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Label['tone'], weight: Label['weight'] = 500, size = font): Label => ({
    id,
    text,
    x,
    y,
    size,
    weight,
    align,
    tone,
  });
  /** Yazının ortası ile yanında durduğu çizgi arası */
  const half = font / 2 + 3;
  const { live } = texts;
  const time = strip.base + font / 2 + 5;
  const shared = [
    label('unit', 'd/dk', tank.x - 5, levelY(l, 300) - font - 2, 'right', 'muted'),
    ...SPEED_TICKS.map((rpm) => label(`tick${rpm}`, String(rpm), tank.x - 8, levelY(l, rpm), 'right', 'muted')),
    label('before', texts.before, tank.right, levelY(l, speed) - half, 'right', 'text', 700),
    label('inertia', texts.inertia, tank.x, tank.base + font / 2 + 7, 'left', 'text', 700),
    label('power', 'güç', strip.x, powerY(l, 30) - font, 'left', 'muted'),
    label('stroke', texts.stroke, timeX(l, STROKE) + 6, powerY(l, texts.strokeKw) + half, 'left', 'stroke', 700),
    label('strokeEnd', texts.strokeEnd, timeX(l, STROKE), time, 'center', 'muted'),
    label('period', texts.period, strip.right, time, 'right', 'muted'),
  ];
  // Soru işareti grafiğin üçte birindedir: motorun şeridinin yerini göstermez.
  if (!live) return [...shared, label('motor', 'motor: ?', strip.right, powerY(l, 10), 'right', 'motor', 700)];
  const after = levelY(l, live.slowest) + half;
  return [
    ...shared,
    label('tap', 'motor', tank.x + tapReach(l) + 14, levelY(l, 300) - (compact ? 21 : 26), 'left', 'motor'),
    label('after', live.after, tank.right, after, 'right', 'text', 700),
    label('bucket', live.bucket, tank.right, after + font + 5, 'right', 'stroke', 700),
    label('delta', live.delta, tank.right, levelY(l, 300) - (compact ? 26 : 29), 'right', 'text', 700, font + 2),
    label('motor', live.motor, strip.right, powerY(l, live.motorKw) - half, 'right', 'motor', 700),
  ];
}

export const labelBox = (label: Label, measure: Measure): Box =>
  textBox(label.x, label.y, measure(label.text, label.size, label.weight), label.size, label.align, 'middle');
