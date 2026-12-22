import type { SectionId } from '@/lib/physics/buckling';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { ARROW, columnLine, effectiveSpan, gaugeY, onColumn, type ColumnState, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState extends ColumnState {
  section: SectionId;
  load: number;
  /** Bodur kolonda `NaN` */
  critical: number;
  crush: number;
  stocky: boolean;
  crushed: boolean;
  /** Kapı kapalı: kritik yük, ezilme yükü ve durum (kapının cevabı) çizilmez. */
  locked: boolean;
  texts: { load: string; effective: string; critical: string; crush: string; status: string };
}

export type Tone = 'text' | 'muted' | 'load' | 'critical' | 'crush' | 'length' | 'warn';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  tone: Tone;
  box: Box;
}

const ROW = 15;

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const size = l.compact ? 12 : 13;
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone) =>
    placed.push({ id, text, x, y, align, size, tone, box: textBox(x, y, measure(text, size, 400), size, align, 'middle') });

  // Yük: okun üstünde. Kesitin sağında ve göstergenin solunda kalır.
  const [tipX, tipY] = onColumn(l, s, 1);
  const half = measure(s.texts.load, size, 400) / 2;
  const free = l.section.x + 26;
  put('load', s.texts.load, Math.min(l.bar.left - 6 - half, Math.max(free + half, tipX)), tipY - ARROW - 13, 'center', 'load');

  put('section', 'kesit', l.section.x, l.section.y + 21 * l.section.s + 11, 'center', 'muted');

  // Etkin boy: ölçü çizgisinin solunda, ortasında.
  const span = effectiveSpan(l, s);
  const middle = (span.top + span.bottom) / 2;
  put('effectiveName', 'KL =', l.dim - 6, middle - ROW / 2, 'right', 'length');
  put('effective', s.texts.effective, l.dim - 6, middle + ROW / 2, 'right', 'length');

  if (s.locked) return placed;
  // Ezilme yükü çizgisinin üstüne, kritik yük kendi çizgisinin altına yazılır: birbirine yaklaşınca da ayrıdırlar.
  const x = l.bar.right + 6;
  const crush = gaugeY(l, s.crush);
  put('crushName', 'ezilme', x, crush - ROW - 9, 'left', 'crush');
  put('crush', s.texts.crush, x, crush - 9, 'left', 'crush');
  if (!s.stocky) {
    // Göstergenin dibinde yer yoksa yazı çizginin üstüne geçer.
    const line = gaugeY(l, s.critical);
    const below = line + 9 + ROW + size / 2 <= l.height - 4;
    put('criticalName', 'kritik', x, below ? line + 9 : line - ROW - 9, 'left', 'critical');
    put('critical', s.texts.critical, x, below ? line + 9 + ROW : line - 9, 'left', 'critical');
  }
  if (s.texts.status) put('status', s.texts.status, 8, l.height - 9, 'left', 'warn');
  return placed;
}

const crosses = (box: Box, a: Point, b: Point): boolean => {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
  for (let i = 0; i <= steps; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / steps;
    const y = a[1] + ((b[1] - a[1]) * i) / steps;
    if (x > box.left && x < box.right && y > box.top && y < box.bottom) return true;
  }
  return false;
};

/** Yerleşmiş yazıların birbirine, kolona, göstergeye, kesite ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<Pick<Placed, 'box'> & { id: string }>): string[] {
  const found: string[] = [];
  const line = columnLine(l, s);
  const icon: Box = { left: l.section.x - 21 * l.section.s, right: l.section.x + 21 * l.section.s, top: l.section.y - 21 * l.section.s, bottom: l.section.y + 21 * l.section.s };
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    if (overlaps(a.box, l.bar, 0)) found.push(`${a.id} × gösterge`);
    if (overlaps(a.box, icon, 0)) found.push(`${a.id} × kesit`);
    if (line.some((p, k) => k > 0 && crosses(a.box, line[k - 1]!, p))) found.push(`${a.id} × kolon`);
  }
  return found;
}
