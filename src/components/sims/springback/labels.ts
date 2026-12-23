import type { SheetId } from '@/lib/physics/springback';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { NUMBER_GAP, RING_END, TICK, arc, backArrow, holderBox, loadArrow, polar, sheetLine, thicknessOf, type Arrow, type Layout, type Motion, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export type RowId = 'die' | SheetId;
export interface SceneState extends Motion {
  /** Kapı kapalı: üç sac kalıpta, üst üste; ok dışında işaret ve yazı yoktur. */
  locked: boolean;
  /** Açı satırları; adlar uzundan kısaya: sığan ilki yazılır. */
  rows: ReadonlyArray<{ id: RowId; names: readonly string[]; value: string }>;
}

export type Tone = 'text' | 'muted' | RowId;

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

/** İletkinin sayıları [°]; 0°'nin adı yanındadır. */
const NUMBERS = [30, 60, 90, 120];
/** Satırın başındaki çizgi örneğinin boyu ve yazıyla arası [px] */
export const SAMPLE = 18;
const SAMPLE_GAP = 8;

export const rowY = (l: Layout, index: number): number => l.rows.head + (index + 1) * l.rows.step;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  if (s.locked) return [];
  const placed: Placed[] = [];
  const size = l.font;
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400): void => {
    placed.push({ id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle') });
  };
  const holder = holderBox(l, s.die);
  put('holder', 'tutucu', 6, holder.top - 9, 'left', 'muted');
  put('block', 'kalıp', 6, l.apex[1] + thicknessOf(l) / 2 + 13, 'left', 'text');
  put('flat', 'düz sac: 0°', l.apex[0] + l.ring + 6, l.apex[1] - 11, 'right', 'muted');
  for (const degrees of NUMBERS) {
    // Sayı kendi açısının üstünde, kutusu çentiğin ucundan başlayacak kadar uzakta
    const [text, turn] = [`${degrees}°`, (degrees * Math.PI) / 180];
    const half = Math.abs(Math.cos(turn)) * (measure(text, size, 400) / 2) + (Math.sin(turn) * size) / 2;
    put(`n${degrees}`, text, ...polar(l, degrees, l.ring + TICK + NUMBER_GAP + half), 'center', 'muted');
  }

  const back = backArrow(l, s);
  if (back) {
    const [x, y] = back.head[0];
    const lean = Math.abs(x - l.apex[0]) / (y - l.apex[1]);
    /** Kolun dış yüzünün yanı: `reach` kadar yukarıda ya da aşağıda da yazı yatık kola değmez. */
    const beside = (reach: number) => x + thicknessOf(l) + 7 + reach * lean;
    const inner = l.apex[0] + Math.sqrt(l.ring ** 2 - (y + size / 2 - l.apex[1]) ** 2) - 4;
    if (beside(size / 2) + measure('geri yaylanma', size, 400) <= inner) put('back', 'geri yaylanma', beside(size / 2), y, 'left', 'text');
    else {
      // Dar iletkide iki satır: halkanın ve "30°"nin içinde kalır.
      put('back', 'geri', beside(1.1 * size), y - 0.6 * size, 'left', 'text');
      put('back-2', 'yaylanma', beside(1.1 * size), y + 0.6 * size, 'left', 'text');
    }
  }
  const load = loadArrow(l, s);
  if (load) put('load', 'yük', load.shaft[0]![0] + 5, load.shaft[0]![1], 'left', 'text');

  const { left, right, head } = l.rows;
  const start = left + SAMPLE + SAMPLE_GAP;
  const value = Math.max(...s.rows.map((row) => measure(row.value, size, 700)));
  const names = s.rows.map((row) => row.names.find((name) => measure(name, size, 400) + 12 + value <= right - start) ?? row.names.at(-1)!);
  const end = Math.min(right, start + Math.max(...names.map((name) => measure(name, size, 400))) + 16 + value);
  put('head', 'Bükme açısı', left, head, 'left', 'muted');
  s.rows.forEach((row, i) => {
    put(`${row.id}-name`, names[i]!, start, rowY(l, i), 'left', 'text');
    put(`${row.id}-value`, row.value, end, rowY(l, i), 'right', row.id, 700);
  });
  return placed;
}

/** Kırık çizgi kutuya giriyor mu? */
export function crosses(box: Box, line: readonly Point[], pad = 1): boolean {
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
    if (Math.max(ax, bx) < box.left - pad || Math.min(ax, bx) > box.right + pad || Math.max(ay, by) < box.top - pad || Math.min(ay, by) > box.bottom + pad) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let k = 0; k <= n; k++) {
      const [x, y] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n];
      if (x > box.left - pad && x < box.right + pad && y > box.top - pad && y < box.bottom + pad) return true;
    }
  }
  return false;
}

/**
 * Yerleşmiş yazıların birbirine, saclara, oklara, tutucuya ve kenara binmeleri (test için). Halkaya iletkinin kendi
 * yazıları bakar: "yaylanma" en dar telefonda, geniş metin aralığında soluk halkanın üstünden halesiyle geçebilir.
 */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ text: string; box: Box }>): string[] {
  const found: string[] = [];
  const outline = (arrow: Arrow | null): Point[] => (arrow ? [...arrow.shaft, arrow.head[0], arrow.head[1], arrow.head[2], arrow.head[0]] : []);
  const lines: Array<[string, Point[], number]> = [
    ...(Object.keys(s.sheets) as SheetId[]).map((sheet): [string, Point[], number] => [sheet, sheetLine(l, s.die, s.sheets[sheet]), thicknessOf(l) / 2]),
    ['kalıbın çizgisi', [l.apex, polar(l, s.die.angle, l.ring + 3)], 1],
    ['geri yaylanma oku', outline(backArrow(l, s)), 1],
    ['yük oku', outline(loadArrow(l, s)), 1],
  ];
  for (const [i, { text, box }] of labels.entries()) {
    if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) found.push(`${text} tuvalin dışında`);
    for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) found.push(`${text} × ${other.text}`);
    if (overlaps(box, holderBox(l, s.die), 0)) found.push(`${text} × tutucu`);
    for (const [name, line, pad] of lines) if (crosses(box, line, pad)) found.push(`${text} × ${name}`);
    if (text.endsWith('°') && crosses(box, arc(l, 0, RING_END, l.ring))) found.push(`${text} × iletki`);
  }
  return [...new Set(found)];
}
