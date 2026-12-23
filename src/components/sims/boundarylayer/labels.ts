import type { LayerKind, PlateFlow } from '@/lib/physics/boundarylayer';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { KINDS, PLATE, atRise, atX, climbOf, combsOf, hillLine, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  /** Kapı kapalıyken yokuşsuzdur (k = 0): ayrılma ve tırmanılan basınç kapının cevabıdır. */
  flow: PlateFlow;
  texts: {
    names: Readonly<Record<LayerKind, string>>;
    /** Başlığın sağında: ayrılma noktası, "ayrılma yok" ya da yokuş yokken levhanın sonundaki kalınlık */
    states: Readonly<Record<LayerKind, string>>;
    /** Ayrılana dek tırmanılan basınç; tepedeki noktanın üstüne yazılır */
    climbs: Readonly<Record<LayerKind, string>>;
    hill: string;
    end: string;
  };
}

export type Tone = 'text' | 'muted' | 'mark' | 'pressure';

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

/** Tepenin yatay çizgileri [Pa] */
export const LEVELS = [10, 20];
export const DOT = 4.5;
/** Etiketin noktadan en az uzaklığı ve yer ararken çıktığı basamak [px] */
const TAG_LIFT = 20;
const TAG_STEP = 4;

const heightAt = (line: readonly Point[], x: number): number => {
  const i = Math.max(1, line.findIndex(([px]) => px >= x));
  const [a, b] = [line[i - 1]!, line[i]!];
  return a[1] + ((b[1] - a[1]) * (Math.min(x, b[0]) - a[0])) / (b[0] - a[0] || 1);
};

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): Placed => {
    const label = { id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle') };
    placed.push(label);
    return label;
  };
  const edge = l.width - 4;
  for (const kind of KINDS) {
    const { header } = l.strips[kind];
    put(kind, s.texts.names[kind], l.left, header, 'left', 'text', 700);
    put(`${kind}-state`, s.texts.states[kind], edge, header, 'right', climbOf(l, kind, s.flow) ? 'mark' : 'muted');
  }
  put('hill', s.texts.hill, l.left, l.hill.header, 'left', 'text', 700);
  put('end', s.texts.end, edge, l.hill.header, 'right', 'pressure');
  for (const level of LEVELS) put(`p${level}`, `${level}\u202fPa`, l.left + 2, atRise(l, level) - l.font / 2 - 3, 'left', 'muted');
  for (let i = 0; i < 5; i++) put(`x${i}`, i === 0 ? '0' : `0,${2 * i}`, atX(l, i / 5), l.ticks, 'center', 'muted');
  put('x5', '1\u202fm', edge, l.ticks, 'right', 'muted');

  // Etiket kendi çizgisinin üstünde durur: eğrinin ve önceki yazıların üstüne çıkana dek yükselir.
  const curve = hillLine(l, s.flow);
  for (const kind of KINDS) {
    const dot = climbOf(l, kind, s.flow);
    if (!dot) continue;
    const text = s.texts.climbs[kind];
    const half = measure(text, l.font, 700) / 2;
    const x = Math.min(edge - half, dot[0]);
    const clear = heightAt(curve, Math.min(l.right, x + half)) - l.font / 2 - 4;
    let y = Math.min(dot[1] - TAG_LIFT, clear);
    const hits = (at: number) => placed.some(({ box }) => overlaps(textBox(x, at, 2 * half, l.font, 'center', 'middle'), box, 1));
    while (hits(y) && y > l.hill.top) y -= TAG_STEP;
    put(`${kind}-climb`, text, x, y, 'center', 'mark', 700);
  }
  return placed;
}

/** Yerleşmiş yazıların birbirine, levhalara, oklara, tepenin eğrisine, noktalara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const boxes: Array<[string, Box]> = [];
  for (const kind of KINDS) {
    const { plate } = l.strips[kind];
    boxes.push([`${kind} levhası`, { left: l.left, right: l.right, top: plate, bottom: plate + PLATE }]);
    for (const [i, { teeth }] of combsOf(l, kind, s.flow).entries())
      for (const { from, length } of teeth)
        boxes.push([`${kind} tarağı ${i + 1}`, { left: Math.min(from[0], from[0] + length), right: Math.max(from[0], from[0] + length), top: from[1] - 2, bottom: from[1] + 2 }]);
    const dot = climbOf(l, kind, s.flow);
    if (dot) boxes.push([`${kind} noktası`, { left: dot[0] - DOT, right: dot[0] + DOT, top: dot[1] - DOT, bottom: dot[1] + DOT }]);
  }
  const curve = hillLine(l, s.flow);
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of boxes) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
    // Düz levhada eğri tabandadır; örnekler sık olduğu için eğrinin noktalarına bakmak yeter.
    if (curve.some(([x, y]) => x > a.box.left && x < a.box.right && y > a.box.top && y < a.box.bottom)) found.push(`${a.id} × tepenin eğrisi`);
  }
  return [...new Set(found)];
}
