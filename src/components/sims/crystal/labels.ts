import { ballsIn, isClosePacked, letterAt, type Letter, type Structure } from '@/lib/physics/crystal';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { cellDrawing, sideColumns, sidePlace, topFrame, topPlace, CELL_BALL, type Layout, type Pixel } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface Scene {
  structure: Structure;
  layers: number;
  /** Işık geçen alan, tablodaki yazımıyla; kapı kilitliyken yoktur */
  openText: string | null;
}

export type Tone = 'text' | 'muted' | 'ink' | Letter;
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

/** Eğik bilye sırasının hükmü: iki katta YMK ile SPH aynıdır, üçüncü kat ayırır. HMK'de sıkı kat yoktur. */
export function rowVerdict({ structure, layers }: Pick<Scene, 'structure' | 'layers'>): 'düz' | 'zikzak' | null {
  if (!isClosePacked(structure) || layers < 3) return null;
  return structure === 'ymk' ? 'düz' : 'zikzak';
}
/** Çizginin geçtiği eğik sıranın ilk kattaki bilyesi */
export const ROW = 1;

export function placeLabels(l: Layout, s: Scene, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400, size = l.font) =>
    void placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  const right = l.top.x + l.top.w;
  put('tepeden', 'tepeden', l.top.x, l.captions.top, 'left', 'muted');
  if (s.openText !== null) put('ışık', `ışık geçen alan ${s.openText}`, right, l.captions.top, 'right', 'text');
  put('yandan', 'yandan', l.side.letters, l.captions.side, 'left', 'muted');
  const verdict = rowVerdict(s);
  const said = s.structure === 'hmk' ? 'sıkı kat yok' : verdict && `eğik sıra ${verdict}`;
  if (said) put('sıra', said, l.width - 4, l.captions.side, 'right', 'text');
  if (l.cell) {
    if (l.compact) put('birim hücre', 'birim hücre', l.cell.x + l.cell.w / 2, l.height - 11, 'center', 'muted');
    else put('birim hücre', 'birim hücre', l.side.letters, l.captions.top, 'left', 'muted');
  }
  for (let k = 0; k < s.layers; k++) {
    const letter = letterAt(s.structure, k);
    put(`kat ${k + 1}`, letter, l.side.letters, sidePlace(l, s.structure, k, 0)[1], 'left', letter, 700);
  }
  // En üstteki katın bilyelerinde katın harfi yazar.
  const letter = letterAt(s.structure, s.layers - 1);
  const size = Math.max(11, Math.round(l.top.r * 0.46));
  const inside = l.top.r * 0.6;
  for (const [i, ball] of ballsIn(s.structure, letter, topFrame(l)).entries()) {
    const [x, y] = topPlace(l, ball);
    if (x < l.top.x + inside || x > right - inside || y < l.top.y + inside || y > l.top.y + l.top.h - inside) continue;
    put(`bilye ${i}`, letter, x, y, 'center', 'ink', 700, size);
  }
  return placed;
}

/** Yerleşmiş yazıların birbirine, yığına, birim hücreye, masanın penceresine ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: Scene, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const disc = ([x, y]: Pixel, r: number): Box => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });
  const obstacles: Array<[string, Box]> = [];
  const columns = sideColumns(l, s.structure);
  for (let k = 0; k < s.layers; k++) for (let i = 0; i < columns; i++) obstacles.push([`yandaki bilye`, disc(sidePlace(l, s.structure, k, i), l.side.r)]);
  for (const { at } of cellDrawing(l, s.structure).balls) obstacles.push(['hücrenin bilyesi', disc(at, CELL_BALL * (l.cell?.scale ?? 0))]);
  const table: Box = { left: l.top.x, right: l.top.x + l.top.w, top: l.top.y, bottom: l.top.y + l.top.h };
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    const inside = a.box.left >= table.left && a.box.right <= table.right && a.box.top >= table.top && a.box.bottom <= table.bottom;
    if (!inside && overlaps(a.box, table, 0)) found.push(`${a.id} × masanın penceresi`);
  }
  return [...new Set(found)];
}
