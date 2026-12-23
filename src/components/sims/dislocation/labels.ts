import { textBox, type Box, type Measure } from '../shared/canvas';
import { STRESS_AXIS, scaleBar, stressX, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  density: number;
  stress: number;
  strength: number;
  /** Gerilme akma dayanımını aşıyor: ip geçer */
  passes: boolean;
  /** Geçen ipin yolu: 0 alt kenarda, 1 üst kenarda. Duran ipte kullanılmaz. */
  sweep: number;
  /** Kapı kilitli: çubuklar ve değerler çizilmez. */
  locked: boolean;
  /** Tablodaki metinler; yoğunluğun ikinci yazımı dar tuval içindir */
  texts: { density: readonly [string, string]; stress: string; strength: string; rope: string };
}

export type Tone = 'text' | 'muted' | 'ink' | 'rope' | 'stress' | 'strength';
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

export const WAITING = ['Gerilme ve dayanım', 'tahminden sonra çizilir'] as const;
/** Bakışın adı; sığan ilk yazım yazılır, hiçbiri sığmazsa yazılmaz. */
const VIEW = ['kayma düzlemi, tepeden', 'tepeden'] as const;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): Box => {
    const box = textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle');
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box });
    return box;
  };
  const head = 13;
  const right = l.pane.x + l.pane.w;
  const { bar } = scaleBar(l);
  put('scale', '200\u202fnm', bar.x + bar.w / 2, bar.y - 9, 'center', 'text');
  if (s.locked) {
    put('view', VIEW[0], l.pane.x, head, 'left', 'muted');
    WAITING.forEach((line, i) => put(`waiting${i}`, line, l.width / 2, l.strength.y + (i - 0.5) * 18, 'center', 'muted'));
    return placed;
  }
  const to = put('rope', `ip ${s.texts.rope}`, right, head, 'right', 'rope', 700).left;
  const density = s.texts.density.find((text) => measure(text, l.font, 700) + 10 <= to - l.pane.x) ?? s.texts.density[1];
  const from = put('density', density, l.pane.x, head, 'left', 'text', 700).right;
  const view = VIEW.find((text) => measure(text, l.font, 400) + 24 <= to - from);
  if (view) put('view', view, (from + to) / 2, head, 'center', 'muted');

  /** Çubuğun yazısı ucunun içinde ya da hemen sağındadır; dar tuvalde ikisine de sığmazsa yalnızca değer yazılır. */
  const value = (id: 'stress' | 'strength', name: string, text: string, mpa: number): void => {
    const end = stressX(l, mpa);
    const y = l[id].y + l[id].h / 2;
    const [inside, outside] = [end - l[id].x - 12, right - end - 6];
    const wide = (candidate: string): number => measure(candidate, l.font, 700);
    const shown = [`${name} = ${text}`, text].find((candidate) => wide(candidate) <= Math.max(inside, outside)) ?? text;
    if (wide(shown) <= inside) put(id, shown, end - 6, y, 'right', 'ink', 700);
    else put(id, shown, end + 6, y, 'left', id, 700);
  };
  value('stress', 'σ', s.texts.stress, s.stress);
  value('strength', 'σ_akma', s.texts.strength, s.strength);
  for (const t of l.compact ? STRESS_AXIS.compactTicks : STRESS_AXIS.ticks) {
    const last = t === STRESS_AXIS.max;
    put(`t${t}`, last ? `${t}\u202fMPa` : String(t), stressX(l, t), l.axis, t === 0 ? 'left' : last ? 'right' : 'center', 'muted');
  }
  return placed;
}
