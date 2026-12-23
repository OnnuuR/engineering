import type { Box, Measure } from '../shared/canvas';
import type { Pt } from '../statics/geometry';
import type { Layout, Scene, Sign } from './geometry';
import type { RowTexts, Variants } from './text';

/** Çizimdeki yazıların yeri: saf işlev. Yazı ölçüsü dışarıdan gelir (tarayıcıda gerçek, testte sabit tablo). */
export const ROW_SIZE = 13;
export const TOTAL_SIZE = 14;
const SIGN_SIZE = 20;
/** Yazı satırının başındaki dönme yayı: yarıçapı ve kapladığı en */
export const GLYPH = 6;
const GLYPH_WIDTH = 19;
const SIDE = 8;
/** İşaretin etki çizgisine uzaklığı; şerit bunun iki katından darsa işaret yazılmaz */
const SIGN_OFFSET = 15;

export interface Label {
  id: 'right' | 'left' | 'total' | 'F-right' | 'F-left' | 'sign-right' | 'sign-left' | 'product';
  text: string;
  /** Sol kenar ve taban çizgisi */
  x: number;
  y: number;
  width: number;
  size: number;
  weight: 600 | 700;
  /** `plus` ve `minus`: şeridin yönünün rengi; `reaction`: cıvatanınki */
  tone: 'plain' | 'plus' | 'minus' | 'reaction';
  /** Satırın başındaki dönme yayının merkezi ve yönü */
  turn: { at: Pt; sign: 1 | -1 } | null;
}

/** Yazının kutusu: taban çizgisinin üstünde büyük harf boyu, altında kuyruk payı; varsa dönme yayı da içindedir. */
export const labelBox = ({ x, y, width, size, turn }: Label): Box => ({
  left: turn ? x - GLYPH_WIDTH : x,
  right: x + width,
  top: y - size * 0.76,
  bottom: y + size * 0.24,
});

const toneOf = (sign: Sign): Label['tone'] => (sign === 0 ? 'plain' : sign > 0 ? 'plus' : 'minus');

export function placeLabels(l: Layout, scene: Scene, rows: RowTexts, measure: Measure): Label[] {
  const out: Label[] = [];
  const row = (id: 'right' | 'left' | 'total', variants: Variants, center: number, sign: Sign, tone: Label['tone']) => {
    const [size, weight] = id === 'total' ? ([TOTAL_SIZE, 700] as const) : ([ROW_SIZE, 600] as const);
    const lead = sign === 0 ? 0 : GLYPH_WIDTH;
    const fits = (text: string) => lead + measure(text, size, weight) <= l.width - 2 * SIDE;
    const text = variants.find(fits) ?? variants.at(-1)!;
    const width = measure(text, size, weight);
    const left = Math.max(SIDE, Math.min(l.width - SIDE - lead - width, center - (lead + width) / 2));
    const y = l.rows[id];
    out.push({ id, text, x: left + lead, y, width, size, weight, tone, turn: sign === 0 ? null : { at: { x: left + GLYPH + 2, y: y - size * 0.36 }, sign } });
  };
  const middle = (box: Box) => (box.left + box.right) / 2;

  for (const strip of scene.strips) row(strip.id, rows[strip.id], middle(strip), strip.sign, toneOf(strip.sign));
  if (scene.strips.length === 1) row('left', rows.left, scene.bolt.x, 0, 'reaction');
  row('total', rows.total, middle(scene.total), scene.total.sign, 'plain');

  const word = (id: Label['id'], text: string, at: number, y: number, size: number, tone: Label['tone'], align: 'left' | 'center' | 'right') => {
    const width = measure(text, size, 700);
    out.push({ id, text, x: align === 'left' ? at : align === 'right' ? at - width : at - width / 2, y, width, size, weight: 700, tone, turn: null });
  };
  for (const strip of scene.strips) {
    const side = strip.bolt < strip.line ? -1 : 1;
    // Kuvvetin adı okun şerit olmayan yanındadır.
    const top = strip.id === 'right';
    word(`F-${strip.id}`, 'F', strip.line - side * 8, top ? l.right.top + 15 : l.left.bottom - 5, 15, 'plain', side < 0 ? 'left' : 'right');
    if (strip.right - strip.left < 2 * SIGN_OFFSET) continue;
    const y = (strip.top + strip.bottom) / 2 + SIGN_SIZE * 0.36;
    word(`sign-${strip.id}`, strip.sign > 0 ? '+' : '−', strip.line + side * SIGN_OFFSET, y, SIGN_SIZE, toneOf(strip.sign), 'center');
  }
  if (scene.lines.left !== null) {
    const { left, right, top, bottom } = scene.total;
    if (measure('F·d', ROW_SIZE, 700) <= right - left - 2) word('product', 'F·d', (left + right) / 2, (top + bottom) / 2 + ROW_SIZE * 0.36, ROW_SIZE, 'plain', 'center');
  }
  return out;
}

/** Kilitli çizimde yalnızca kuvvetlerin adı durur. */
export const lockedLabels = (labels: readonly Label[]): Label[] => labels.filter(({ id }) => id === 'F-right' || id === 'F-left');
