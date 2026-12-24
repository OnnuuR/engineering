import { LEIDENFROST, PEAK, Q_MAX, Q_MIN, type Regime } from '@/lib/physics/boiling';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { CURVE, X_AXIS, Y_AXIS, excessX, fluxY, place, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  mode: 'sicaklik' | 'guc';
  excess: number;
  /** [kW/m²] */
  flux: number;
  regime: Regime;
  /** `null`: kapı kilitli; eğri, kabarcıklar, çalışma noktası ve değerler (kapının cevabı) çizilmez. */
  texts: { regime: string; surface: string; flux: string } | null;
}

export type Tone = 'text' | 'muted' | 'point' | 'water';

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

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) => {
    const box = textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle');
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box });
  };
  const { water, slab, plot } = l;
  const bottom = plot.y + plot.h;
  put('water', 'su 100\u202f°C', water.x + water.w, water.y - 12, 'right', 'water');
  for (const t of X_AXIS.ticks) put(`x${t}`, String(t), excessX(l, t), bottom + 12, 'center', 'muted');
  for (const t of Y_AXIS.ticks) put(`y${t}`, String(t), plot.x - 9, fluxY(l, t), 'right', 'muted');
  put('q', 'q (kW/m²)', plot.x - 40, plot.y - 14, 'left', 'muted');
  put('dT', 'ΔT_e (°C)', plot.x + plot.w, bottom + 27, 'right', 'muted');
  if (!s.texts) return placed;
  put('regime', s.texts.regime, water.x, 12, 'left', 'text', 700);
  put('surface', s.texts.surface, slab.x + slab.w / 2, slab.y + slab.h / 2, 'center', 'text', 700);
  put('flux', s.texts.flux, slab.x + slab.w / 2, slab.y + slab.h + 16, 'center', 'point', 700);
  const [peakX, peakY] = place(l, PEAK, Q_MAX / 1000);
  const [lowX, lowY] = place(l, LEIDENFROST, Q_MIN / 1000);
  put('peak', 'kritik ısı akısı', Math.max(peakX, plot.x + 4 + measure('kritik ısı akısı', l.font, 400) / 2), peakY - 17, 'center', 'text');
  put('leidenfrost', 'Leidenfrost', lowX, lowY + 17, 'center', 'text');
  return placed;
}

/** Yerleşmiş yazıların birbirine, eğriye, çalışma noktasına ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot, water } = l;
  const obstacles: Array<[string, Box]> = [
    ['q ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y, bottom: plot.y + plot.h }],
    ['su', { left: water.x, right: water.x + water.w, top: water.y, bottom: water.y + water.h }],
  ];
  if (s.texts) {
    for (const branch of Object.values(CURVE))
      for (let i = 1; i < branch.length; i++) {
        const [a, b] = [place(l, ...branch[i - 1]!), place(l, ...branch[i]!)];
        const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
        for (let k = 0; k <= n; k++) {
          const [x, y] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
          obstacles.push(['eğri', { left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 }]);
        }
      }
    const [x, y] = place(l, s.excess, s.flux);
    obstacles.push(['çalışma noktası', { left: x - 7, right: x + 7, top: y - 7, bottom: y + 7 }]);
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
