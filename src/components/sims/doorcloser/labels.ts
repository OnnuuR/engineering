import { formatNumber, joinValue } from '@/lib/format';
import { RELEASE_ANGLE } from '@/lib/physics/doorcloser';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { WALL, WINDOW, angleY, onDoor, sideOf, timeX, type Layout, type Scene } from './geometry';

/**
 * Tuvalin yazıları (saf). Önce yeri sabit olanlar yerleşir; tepelerin açısı ile yelpazenin ucundaki saniyeler sonra
 * gelir ve yer dar olunca atlanır. Yazı ölçüsü dışarıdan gelir: tarayıcıda gerçek, testte sabit tablo.
 */
export type Tone = 'text' | 'muted' | 'open' | 'other' | 'closed';

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
  size: number;
  weight: 500 | 700;
  tone: Tone;
  box: Box;
}

export interface LabelTexts {
  regime: string;
  over: string;
  /** Kapı öbür yana geçiyor: yazı o yanın rengindedir */
  crosses: boolean;
  closing: string;
  /** `null`: kapı zaten kritik sönümlüdür */
  reference: string | null;
}

/** Bundan alçak tepenin yazısı kapanmış bölgeye değerdi [°]. */
const LOWEST_PEAK = 12;
/** Saniye yazısının ortasının kanadın ucuna uzaklığı [px] */
const TIP_GAP = 15;
const seconds = (value: number): string => joinValue({ value: formatNumber(value, 0), unit: 's' });
const degrees = (value: number): string => joinValue({ value: formatNumber(value, 0), unit: '°' });

export function placeLabels(l: Layout, scene: Scene, texts: LabelTexts | null, measure: Measure): Label[] {
  const placed: Label[] = [];
  const { font, hinge, plot, radius } = l;
  const make = (id: string, text: string, x: number, y: number, align: Label['align'], tone: Tone, weight: Label['weight'] = 500): Label => ({
    id, text, x, y, align, size: font, weight, tone, box: textBox(x, y, measure(text, font, weight), font, align, 'middle'),
  });
  const put = (...args: Parameters<typeof make>): Label => {
    const label = make(...args);
    placed.push(label);
    return label;
  };

  const room = l.compact ? l.width - 8 : l.wallEnd;
  const beside = WALL / 2 + 5 + font / 2;
  put('open', 'açık yan', room, hinge.y - beside, 'right', 'open');
  put('other', 'öbür yan', room, hinge.y + beside, 'right', 'other');

  const [top, bottom] = [plot.zero - plot.half, plot.zero + plot.half];
  const head = top - 5 - font / 2;
  for (const angle of [RELEASE_ANGLE, 0, -RELEASE_ANGLE]) put(`a${angle}`, degrees(angle), plot.x - 4, angleY(l, angle), 'right', 'muted');
  for (let t = 0; t <= WINDOW; t += 2) put(`t${t}`, t === WINDOW ? seconds(t) : String(t), timeX(l, t), bottom + 7 + font / 2, 'center', 'muted');
  if (!texts) return placed;

  // Geniş ekranda grafiğin 90° ve −90° yazıları yandadır: iki yazı onların hizasına düşmez.
  const inset = l.compact ? 4 : 20;
  put('regime', texts.regime, room, hinge.y - radius + inset, 'right', 'text', 700);
  put('over', texts.over, room, hinge.y + radius - inset, 'right', texts.crosses ? 'other' : 'muted', texts.crosses ? 700 : 500);
  const closing = put('closing', texts.closing, plot.x + plot.w, head, 'right', 'closed', 700);
  if (texts.reference) {
    const reference = make('reference', texts.reference, plot.x, head, 'left', 'muted');
    if (!overlaps(reference.box, closing.box, 10)) placed.push(reference);
  }
  for (const [i, { t, angle }] of scene.peaks.entries()) {
    if (angle >= LOWEST_PEAK) put(`peak${i + 1}`, degrees(angle), Math.min(timeX(l, t), plot.x + plot.w - 12), angleY(l, angle) - 6 - font / 2, 'center', 'open', 700);
  }
  const wall: Box = { left: 0, right: l.width, top: hinge.y - WALL / 2, bottom: hinge.y + WALL / 2 };
  /** Yelpazenin bir çizgisi kutuya giriyor mu? Kutu kanadın ucunun dışındadır: çizginin son 20 pikseli yeter. */
  const crossed = (box: Box): boolean =>
    scene.traces.some(({ angle }) =>
      [0, 4, 8, 12, 16, 20].some((back) => {
        const [x, y] = onDoor(l, angle, radius - back);
        return x > box.left - 2 && x < box.right + 2 && y > box.top - 2 && y < box.bottom + 2;
      }),
    );
  for (const { t, angle } of scene.traces) {
    if (!Number.isInteger(t)) continue;
    const [x, y] = onDoor(l, angle, radius + TIP_GAP);
    const label = make(`s${t}`, seconds(t), x, y, 'center', sideOf(angle));
    if (![wall, ...placed.map(({ box }) => box)].some((box) => overlaps(label.box, box, 10, 1)) && !crossed(label.box)) placed.push(label);
  }
  return placed;
}
