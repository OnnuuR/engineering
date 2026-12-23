import type { CycleKind, Point } from '@/lib/physics/ottodiesel';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { KINDS, P_TICKS, expansionX, place, ruler, type Layout } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface CycleScene {
  /** Sıkıştırma oranı: cetvelin dilim sayısı */
  r: number;
  /** Verim [%] */
  efficiency: number;
  /** Köşeler 1-4: alt ölü nokta, sıkıştırmanın, ısı almanın ve genişlemenin sonu */
  corners: readonly [Point, Point, Point, Point];
  compression: readonly Point[];
  expansion: readonly Point[];
  texts: { slices: string; efficiency: string };
}

export interface SceneState {
  /** `null`: kapı kilitli; çevrimler, cetveller, çubuklar ve verimler (kapının cevabı) çizilmez. */
  cycles: Readonly<Record<CycleKind, CycleScene>> | null;
}

export const NAMES: Readonly<Record<CycleKind, string>> = { otto: 'Otto', diesel: 'Diesel' };

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: number;
  tone: 'text' | 'muted';
  box: Box;
}

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Placed['tone'], weight = 400) => {
    const width = measure(text, l.font, weight);
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, width, l.font, align, 'middle') });
  };
  const { plot, bars, compact, font } = l;
  put('P', 'P (MPa)', 4, 10, 'left', 'muted');
  for (const p of P_TICKS) put(`P${p}`, String(p / 1000), plot.x - 7, place(l, [0, p])[1], 'right', 'muted');
  put('v', 'v', plot.x + plot.w + 8, plot.y + plot.h, 'left', 'muted');
  // Çubukların adı ve değeri: yatay çubukta solda ve sağda, dik çubukta altta ve üstte
  for (const kind of KINDS) {
    const { x, y, w, h } = bars[kind];
    if (compact) put(`${kind}-bar`, NAMES[kind], 4, y + h / 2, 'left', 'text');
    else put(`${kind}-bar`, NAMES[kind], x + w / 2, y + h + 14, 'center', 'text');
  }
  if (compact) put('eta', 'Verim', l.width - 4, bars.otto.y - 11, 'right', 'muted');
  else put('eta', 'Verim', (bars.otto.x + bars.diesel.x + bars.diesel.w) / 2, 10, 'center', 'muted');
  if (!s.cycles) return placed;

  const { otto, diesel } = s.cycles;
  for (const kind of KINDS) {
    const { x, y, w, h } = bars[kind];
    const { efficiency, slices } = s.cycles[kind].texts;
    if (compact) put(`${kind}-eta`, efficiency, l.width - 4, y + h / 2, 'right', 'text', 700);
    else put(`${kind}-eta`, efficiency, x + w / 2, y - 11, 'center', 'text', 700);
    put(`${kind}-slices`, slices, plot.x + plot.w, ruler(l, kind).y - 9, 'right', 'muted');
  }
  // Çevrimin adı tepesinin yanındadır: iki genişleme eğrisinin de sağında. Tepeler aynı yükseklikteyse adlar ayrılır.
  const gap = font + 3;
  const [upper, lower] = otto.corners[2][1] >= diesel.corners[2][1] ? (['otto', 'diesel'] as const) : (['diesel', 'otto'] as const);
  const top = (kind: CycleKind) => place(l, s.cycles![kind].corners[2])[1];
  const push = Math.max(0, gap - (top(lower) - top(upper))) / 2;
  for (const [kind, y] of [[upper, top(upper) - push], [lower, top(lower) + push]] as const) {
    const right = [otto, diesel].map(({ corners }) => expansionX(l, corners[2], y + font / 2 + 2) ?? 0);
    put(kind, NAMES[kind], Math.max(...right, place(l, s.cycles[kind].corners[2])[0]) + 7, y, 'left', 'text', 700);
  }
  return placed;
}

/** Yerleşmiş yazıların birbirine, eğrilere, cetvellere, çubuklara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  const { plot, bars } = l;
  const solid = (name: string, { x, y, w, h }: { x: number; y: number; w: number; h: number }): [string, Box] => [name, { left: x, right: x + w, top: y, bottom: y + h }];
  const obstacles: Array<[string, Box]> = [
    ['P ekseni', { left: plot.x - 1, right: plot.x + 1, top: plot.y - 4, bottom: plot.y + plot.h }],
    ['v ekseni', { left: plot.x, right: plot.x + plot.w, top: plot.y + plot.h - 1, bottom: plot.y + plot.h + 1 }],
    ...KINDS.map((kind) => solid(`${kind} çubuğu`, bars[kind])),
  ];
  for (const kind of s.cycles ? KINDS : []) {
    const { compression, expansion, corners } = s.cycles![kind];
    const outline = [...compression, ...expansion].map((point) => place(l, point));
    for (const [i, [x1, y1]] of outline.entries()) {
      const [x2, y2] = outline[(i + 1) % outline.length]!;
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 2));
      for (let k = 0; k <= n; k++) {
        const [x, y] = [x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n];
        obstacles.push([`${kind} çevrimi`, { left: x - 1.5, right: x + 1.5, top: y - 1.5, bottom: y + 1.5 }]);
      }
    }
    const band = ruler(l, kind);
    const [x, y] = place(l, corners[1]);
    obstacles.push(solid(`${kind} cetveli`, band), [`${kind} kılavuzu`, { left: x - 0.5, right: x + 0.5, top: y, bottom: band.y }]);
  }
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
    for (const [name, box] of obstacles) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
  }
  return [...new Set(found)];
}
