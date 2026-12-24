import type { Step } from '@/lib/physics/carnot';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { areas, entropyX, tempY, type Layout, type Rect } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneTexts {
  th: string;
  tl: string;
  ds: string;
  qh: string;
  ql: string;
  w: string;
  efficiency: string;
}

export interface SceneState {
  th: number;
  tl: number;
  qh: number;
  ds: number;
  ql: number;
  w: number;
  step: Step;
  /** `null`: kapı kilitli; dikdörtgen, çubuklar ve değerler (kapının cevabı) çizilmez. */
  texts: SceneTexts | null;
}

export type Tone = 'text' | 'muted' | 'in' | 'out' | 'work';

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

const STEP_TEXT: Readonly<Record<Step, { move: string; kind: string; does: string; heat: string; tone: Tone; block: string }>> = {
  0: { move: '1 → 2', kind: 'eşsıcaklıklı', does: 'genişleme', heat: 'Q_H girer', tone: 'in', block: 'sıcak kaynak' },
  1: { move: '2 → 3', kind: 'adyabatik', does: 'genişleme', heat: 'ısı geçmez', tone: 'muted', block: 'yalıtım' },
  2: { move: '3 → 4', kind: 'eşsıcaklıklı', does: 'sıkışma', heat: 'Q_L çıkar', tone: 'out', block: 'soğuk kaynak' },
  3: { move: '4 → 1', kind: 'adyabatik', does: 'sıkışma', heat: 'ısı geçmez', tone: 'muted', block: 'yalıtım' },
};

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const width = measure(text, l.font, weight);
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, width, l.font, align, 'middle') });
  };
  const { plot, bars, block, step } = l;
  const bottom = plot.y + plot.h;
  put('T', 'T', plot.x - 6, plot.y - 15, 'right', 'muted');
  put('zero', '0', plot.x - 6, bottom, 'right', 'muted');
  put('S', 'S', plot.x + plot.w - 2, bottom + 14, 'right', 'muted');
  const now = STEP_TEXT[s.step];
  put('block', now.block, block.x + block.w / 2, block.y + block.h / 2 + 0.5, 'center', 'text', 700);
  if (!s.texts) return placed;

  // Adım: telefonda dört kısa satır, geniş ekranda blokun altında üç.
  const lines = l.compact ? [now.move, now.kind, now.does, now.heat] : [now.move, `${now.kind} ${now.does}`, now.heat];
  lines.forEach((text, i) => put(`step${i}`, text, step.x, step.y + i * (l.font + 6), step.align, i === lines.length - 1 ? now.tone : 'text', i === 0 ? 700 : 400));

  put('th', s.texts.th, plot.x - 6, tempY(l, s.th), 'right', 'in');
  put('tl', s.texts.tl, plot.x - 6, tempY(l, s.tl), 'right', 'out');
  const { work, rejected } = areas(l, s);
  const [x1, x2] = [entropyX(l, 0), entropyX(l, s.ds)];
  put('c1', '1', x1 + 9, work.y - 10, 'center', 'muted');
  put('c2', '2', x2 - 9, work.y - 10, 'center', 'muted');
  put('c3', '3', x2 - 9, rejected.y + 11, 'center', 'muted');
  put('c4', '4', x1 + 9, rejected.y + 11, 'center', 'muted');
  const middle = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const;
  put('workArea', 'W', ...middle(work), 'center', 'text', 700);
  // Kısa ve dar şeritte köşe numaralarının altına iner.
  const [rx, ry] = middle(rejected);
  put('rejectedArea', 'Q_L', rx, Math.max(ry, rejected.y + 24), 'center', 'text', 700);
  // Entropi değişimi dikdörtgenin altında; S yazısına ve T eksenine taşmaz.
  const half = measure(s.texts.ds, l.font, 400) / 2;
  const right = plot.x + plot.w - 2 - measure('S', l.font, 400) - 8;
  put('ds', s.texts.ds, Math.max(plot.x + half, Math.min(right - half, (x1 + x2) / 2)), bottom + 14, 'center', 'muted');

  const end = bars.x + bars.w;
  const over = bars.y - 9;
  const under = bars.y + 2 * bars.h + bars.gap + 11;
  put('qh', s.texts.qh, bars.x, over, 'left', 'in');
  put('efficiency', s.texts.efficiency, end, over, 'right', 'text', 700);
  put('w', s.texts.w, bars.x, under, 'left', 'work');
  put('ql', s.texts.ql, end, under, 'right', 'out');
  return placed;
}

/** Yerleşmiş yazıların birbirine, çevrimin çizgilerine, çubuklara, silindire ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { work, rejected } = areas(l, s);
  const { cylinder: c, bars, plot } = l;
  const row = (y: number): Box => ({ left: bars.x, right: bars.x + bars.w, top: y, bottom: y + bars.h });
  const obstacles: Array<[string, Box]> = [
    ['silindir', { left: c.cx - c.half - 4, right: c.cx + c.half + 4, top: c.base - c.stroke - 22, bottom: c.base + 3 }],
    ['T ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.y + plot.h }],
  ];
  if (s.texts) {
    const edge = (y: number): Box => ({ left: work.x, right: work.x + work.w, top: y - 1.5, bottom: y + 1.5 });
    const side = (x: number): Box => ({ left: x - 1.5, right: x + 1.5, top: work.y, bottom: rejected.y + rejected.h });
    obstacles.push(
      ['1-2 çizgisi', edge(work.y)], ['3-4 çizgisi', edge(rejected.y)], ['0 K', edge(rejected.y + rejected.h)],
      ['4-1 çizgisi', side(work.x)], ['2-3 çizgisi', side(work.x + work.w)],
      ['ısı çubuğu', row(bars.y)], ['iş çubuğu', row(bars.y + bars.h + bars.gap)],
    );
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return found;
}
