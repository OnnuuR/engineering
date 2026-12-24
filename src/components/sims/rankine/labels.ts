import type { Point } from '@/lib/physics/rankine';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { barLength, entropyX, place, tempY, thickness, type Element, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneTexts {
  t3: string;
  tm: string;
  tk: string;
  x4: string;
  qin: string;
  wt: string;
  qout: string;
  wp: string;
  efficiency: string;
  carnot: string;
}

export interface SceneState {
  t3: number;
  tm: number;
  tk: number;
  s1: number;
  s3: number;
  /** Kondenser basıncında doymuş buharın entropisi: ıslaklık çizgisinin sağ ucu */
  sg: number;
  wet: boolean;
  qin: number;
  wt: number;
  qout: number;
  wp: number;
  efficiency: number;
  carnot: number;
  path: readonly Point[];
  /** `null`: kapı kilitli; çevrim, enerji okları, çubuklar ve değerler (kapının cevabı) çizilmez. */
  texts: SceneTexts | null;
}

export type Tone = 'text' | 'muted' | 'in' | 'out' | 'work' | 'bad';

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

export const ELEMENTS: readonly Element[] = ['kazan', 'türbin', 'kondenser', 'pompa'];

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const width = measure(text, l.font, weight);
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, width, l.font, align, 'middle') });
  };
  const { plot, scheme, bars } = l;
  const bottom = plot.y + plot.h;
  put('T', 'T', plot.x - 6, plot.y - 14, 'right', 'muted');
  put('zero', '0 °C', plot.x - 6, bottom + 13, 'right', 'muted');
  put('s', 's', plot.x + plot.w - 2, bottom + 13, 'right', 'muted');
  const { kazan, türbin, kondenser, pompa } = scheme.boxes;
  for (const name of ELEMENTS) {
    const box = scheme.boxes[name];
    put(name, name, box.x + box.w / 2, box.y + box.h / 2, 'center', 'text');
  }
  // Durum numaraları boruların yanındadır; aynı numaralar diyagramdadır.
  const gapX = (kazan.x + kazan.w + türbin.x) / 2;
  const gapY = (kazan.y + kazan.h + pompa.y) / 2;
  put('p3', '3', gapX, kazan.y + kazan.h / 2 - 12, 'center', 'muted');
  put('p1', '1', gapX, pompa.y + pompa.h / 2 - 12, 'center', 'muted');
  put('p2', '2', pompa.x + pompa.w / 2 - 12, gapY, 'center', 'muted');
  put('p4', '4', kondenser.x + kondenser.w / 2 + 12, gapY, 'center', 'muted');
  if (!s.texts) return placed;

  put('t3', s.texts.t3, plot.x - 6, tempY(l, s.t3), 'right', 'in');
  put('tm', s.texts.tm, plot.x - 6, tempY(l, s.tm), 'right', 'in');
  put('tk', s.texts.tk, plot.x - 6, tempY(l, s.tk), 'right', 'out');
  const [x1, x3, cold] = [entropyX(l, s.s1), entropyX(l, s.s3), tempY(l, s.tk)];
  // Pompa T-s'te seçilmez: 1 ile 2 aynı noktadır; adları eksenin altında, noktanın hizasındadır.
  put('c12', '1, 2', Math.max(x1, plot.x - 3 + measure('1, 2', l.font, 400) / 2), bottom + 13, 'center', 'muted');
  put('c3', '3', x3 + 11, tempY(l, s.t3), 'center', 'muted');
  put('c4', '4', x3 + 10, cold - 10, 'center', 'muted');
  put('x4', s.texts.x4, x3 - 4, cold - 10, 'right', s.wet ? 'bad' : 'text', 700);
  // Ortalama sıcaklık çizgisinin sağ ucunda, türbin çizgisinin dışında
  put('mean', 'T_m', x3 + 7, tempY(l, s.tm), 'left', 'in');

  const over = kazan.y - 14;
  const under = pompa.y + pompa.h + 14;
  put('qin', s.texts.qin, scheme.left, over, 'left', 'in');
  put('wt', s.texts.wt, scheme.right, over, 'right', 'work');
  put('wp', s.texts.wp, scheme.left, under, 'left', 'work');
  put('qout', s.texts.qout, scheme.right, under, 'right', 'out');

  const rows = [['Rankine', 'efficiency', 'text'], ['Carnot', 'carnot', 'muted']] as const;
  rows.forEach(([name, id, tone], i) => {
    const y = bars.y + i * bars.pitch + bars.h / 2;
    put(name, name, bars.left, y, 'left', tone);
    put(id, s.texts![id], bars.x + barLength(l, s[id]) + 6, y, 'left', tone, 700);
  });
  return placed;
}

/** Yerleşmiş yazıların birbirine, eğrilere, şemaya, oklara, çubuklara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot, bars, scheme } = l;
  const { kazan, türbin, pompa, kondenser } = scheme.boxes;
  const obstacles: Array<[string, Box]> = [['T ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.y + plot.h }]];
  if (s.texts) {
    for (const [i, from] of s.path.entries()) {
      const [x1, y1] = place(l, from);
      const [x2, y2] = place(l, s.path[(i + 1) % s.path.length]!);
      const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2);
      for (let k = 0; k <= n; k++) {
        const [x, y] = [x1 + ((x2 - x1) * k) / Math.max(1, n), y1 + ((y2 - y1) * k) / Math.max(1, n)];
        obstacles.push(['çevrim', { left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 }]);
      }
    }
    const mean = tempY(l, s.tm);
    obstacles.push(['T_m çizgisi', { left: plot.x, right: entropyX(l, s.s3), top: mean - 0.5, bottom: mean + 0.5 }]);
    const flow = (left: number, box: typeof kazan, energy: number): Box => {
      const half = thickness(energy) / 2 + 5;
      return { left, right: left + scheme.arrow, top: box.y + box.h / 2 - half, bottom: box.y + box.h / 2 + half };
    };
    obstacles.push(
      ['ısı oku', flow(scheme.left, kazan, s.qin)], ['iş oku', flow(türbin.x + türbin.w, türbin, s.wt)],
      ['pompa oku', flow(scheme.left, pompa, s.wp)], ['atılan ısı oku', flow(kondenser.x + kondenser.w, kondenser, s.qout)],
      ['Rankine çubuğu', { left: bars.x, right: bars.x + barLength(l, s.efficiency), top: bars.y, bottom: bars.y + bars.h }],
      ['Carnot çubuğu', { left: bars.x, right: bars.x + barLength(l, s.carnot), top: bars.y + bars.pitch, bottom: bars.y + bars.pitch + bars.h }],
    );
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
