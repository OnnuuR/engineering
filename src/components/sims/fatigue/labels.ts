import { MATERIALS, amplitudeAt, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { textBox, type Box, type Measure } from '../shared/canvas';
import { DECADES, LINEAR_AXIS, SPARK, STRESS_AXIS, lifeX, linearX, plotFuse, stressY, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  material: MaterialId;
  /** Gerilme genliği [MPa] */
  amplitude: number;
  /** Kapı kilitli: yalnızca ilk fitil çizilir; eğri, sınırlar ve şimdiki fitil (kapının cevabı) çizilmez. */
  locked: boolean;
  /** `end`: diyagramda fitilin ucundaki ömür (kilitliyken ilk fitilinki); `first` ve `now`: şeritteki iki satır */
  texts: { end: string; first: string; now: string; limit: string; other: string };
}

export type Tone = 'text' | 'muted' | 'first' | 'now';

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

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const decadeText = (power: number): string => `10${SUPERSCRIPTS[power]}`;

export function placeLabels(l: Layout, s: SceneState, first: { amplitude: number; material: MaterialId }, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const box = textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle');
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box });
  };
  const { plot, strip, font } = l;
  const [right, bottom] = [plot.x + plot.w, plot.y + plot.h];
  put('stress', 'σ_a (MPa)', 4, 12, 'left', 'muted');
  for (const t of STRESS_AXIS.ticks) put(`s${t}`, String(t), plot.x - 7, stressY(l, t), 'right', 'muted');
  for (let p = DECADES.min; p <= DECADES.max; p++) put(`n${p}`, decadeText(p), lifeX(l, 10 ** p), bottom + 14, 'center', 'muted');
  put('life', 'N (çevrim), logaritmik', right, bottom + 29, 'right', 'muted');
  for (const t of LINEAR_AXIS.ticks) put(`l${t}`, String(t / 1000), linearX(l, t), strip.axis + 13, 'center', 'muted');
  put('linear', 'N (bin çevrim), doğrusal', right, strip.axis + 28, 'right', 'muted');
  // Şeritteki satır fitilin üstünde, kıvılcımın dışındadır; geniş harf aralığında tuvale sığmak için sola kayar.
  const row = (id: 'first' | 'now') => {
    const x = Math.max(4, Math.min(strip.x, l.width - 4 - measure(s.texts[id], font, 700)));
    put(id, s.texts[id], x, strip[id] - 17, 'left', id, 700);
  };
  row('first');

  const beside = font / 2 + 5;
  const gap = SPARK + 4;
  if (s.locked) {
    const fuse = plotFuse(l, first.material, first.amplitude);
    put('end', s.texts.end, fuse.to + gap, fuse.y, 'left', 'first', 700);
    return placed;
  }
  row('now');

  const fuse = plotFuse(l, s.material, s.amplitude);
  const plateau = stressY(l, MATERIALS.steel.anchor.stress);
  const wide = measure(s.texts.end, font, 700);
  /** Düzlüğün hemen üstündeki satırda ömür yazısının bittiği yer */
  let taken = 0;
  if (fuse.leaves) put('end', s.texts.end, right - 2, fuse.y + beside, 'right', 'now', 700);
  else if (s.material === 'steel') {
    // Eğrinin sağında, akma çizgisi ile düzlüğün arasında: yazı, eğrinin altına indiği yerden sonra başlar.
    const y = Math.min(plateau - beside, Math.max(stressY(l, MATERIALS.steel.yield) + beside, fuse.y));
    const clear = STRESS_AXIS.max * (1 - (y + beside - 1 - plot.y) / plot.h);
    // İlk fitilin kıvılcımı aynı yükseklikteyse onun da sağına geçer.
    const lit = plotFuse(l, first.material, first.amplitude);
    const x = Math.max(fuse.to + gap, lifeX(l, cyclesToFailure('steel', clear)) + 2, Math.abs(y - lit.y) < SPARK + font / 2 + 2 ? lit.to + gap : 0);
    put('end', s.texts.end, x, y, 'left', 'now', 700);
    taken = x + wide;
  } else if (fuse.to + gap + wide <= l.width - 4) put('end', s.texts.end, fuse.to + gap, fuse.y - beside, 'left', 'now', 700);
  else put('end', s.texts.end, fuse.to - gap, fuse.y + beside, 'right', 'now', 700);

  if (s.material === 'steel') {
    // Sınırın adı düzlüğün üstündedir; ömür yazısı orayı kaplıyorsa altına iner.
    const room = taken + 8 <= right - measure(s.texts.limit, font, 400);
    put('limit', s.texts.limit, right, room ? plateau - beside : plateau + beside, 'right', 'text');
    put('other', s.texts.other, right, stressY(l, amplitudeAt('aluminium', 10 ** DECADES.max)) + beside, 'right', 'muted');
  } else put('other', s.texts.other, right, plateau - beside, 'right', 'muted');
  return placed;
}
