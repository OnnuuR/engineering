import type { Box, Measure } from '../shared/canvas';
import { TILT, type Layout, type Scene } from './geometry';
import type { StageTexts, Variants } from './text';

/** Çizimdeki yazıların yeri: saf işlev. Yazı ölçüsü dışarıdan gelir (tarayıcıda gerçek, testte sabit tablo). */
const SIDE = 8;
/** Yumruğun ve kolluğun merkezden uzaklığı [px, ölçek 1] */
export const HAND = { x: 15, y: 10 };
export const handScale = (l: Layout): number => (l.compact ? 1 : Math.max(1, 1.45 * l.size));

export interface Label {
  id: 'hand' | 'load' | 'mass' | 'thing' | `factor-${number}` | `between-${number}`;
  text: string;
  /** Sol kenar ve taban çizgisi */
  x: number;
  y: number;
  width: number;
  size: number;
  weight: 600 | 700;
  /** `pull`: halattaki çekme (halatın rengi) */
  tone: 'plain' | 'pull' | 'soft';
}

/** Yazının kutusu: taban çizgisinin üstünde büyük harf boyu, altında kuyruk payı. */
export const labelBox = ({ x, y, width, size }: Label): Box => ({ left: x, right: x + width, top: y - size * 0.76, bottom: y + size * 0.24 });

export function placeLabels(l: Layout, scene: Scene, texts: StageTexts, measure: Measure, locked: boolean): Label[] {
  const out: Label[] = [];
  /** Telefonda sabit yazı boyu; geniş çizimde kutuyla küçülür, okunur sınırın altına inmez. */
  const font = (small: number, large: number, least: number) => (l.compact ? small : Math.max(least, large * l.size));
  const gap = (small: number, large: number) => (l.compact ? small : large * l.size);
  const add = (id: Label['id'], variants: Variants, middle: number, size: number, weight: 600 | 700, tone: Label['tone'], place: (width: number) => number, room: number) => {
    const text = variants.find((candidate) => measure(candidate, size, weight) <= room) ?? variants.at(-1)!;
    const width = measure(text, size, weight);
    out.push({ id, text, x: place(width), y: middle + size * 0.36, width, size, weight, tone });
  };

  // Elin üstünde. Uzun yazılışın sığıp sığmadığına en kalın babanın solunda karar verilir: yazı durumla değişmez.
  const { to } = scene.tail;
  const pull = font(14, 18, 14);
  const above = to.y - HAND.y * handScale(l) - gap(5, 7) - pull * 0.6;
  const inside = (width: number) => Math.max(4, Math.min(l.width - 4 - width, to.x - width / 2));
  add('hand', texts.hand, above, pull, 700, 'pull', inside, l.axis - 30 * l.cm - gap(14, 24));

  if (!locked) {
    const size = font(l.width < 300 ? 13 : 14, 19, 14);
    texts.factors.forEach(({ text, half }, turn) => {
      const level = l.step * (turn + (half ? 0.25 : 0.5)) + (half ? TILT * scene.radius : 0);
      const right = l.axis - scene.radius - scene.front[turn]!.width - gap(4, 10);
      add(`factor-${turn}`, [text], l.base - level, size, 700, 'plain', (width) => right - width, l.width);
    });
    // Geniş çizimde, hepsi sığıyorsa, çarpanların arasında halatın oradaki çekmesi de yazar.
    const column = Math.min(...out.slice(1).map(({ x }) => x)) - gap(0, 12);
    const small = font(0, 16, 13);
    if (!l.compact && texts.between.every((text) => measure(text, small, 600) <= column - 4)) {
      texts.between.forEach((text, i) => {
        add(`between-${i + 1}`, [text], l.base - l.step * (i + 1), small, 600, 'pull', (width) => column - width, column);
      });
    }
  }

  // Yükün adı rıhtımın ön yüzünde, asılı halatın yanında.
  const right = l.edge - gap(10, 22);
  let middle = l.quay.front + gap(24, 36);
  for (const [id, variants, size, weight, tone, next] of [
    ['load', texts.load, font(19, 28, 20), 700, 'pull', gap(25, 34)],
    ['mass', texts.mass, font(15, 20, 15), 700, 'plain', gap(21, 26)],
    ['thing', texts.thing, font(14, 18, 14), 600, 'soft', 0],
  ] as const) {
    add(id, variants, middle, size, weight, tone, (width) => right - width, right - SIDE);
    middle += next;
  }
  return out;
}
