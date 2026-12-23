import { solveExchanger, type Arrangement, type Exchanger } from '@/lib/physics/exchanger';
import { COLD_IN, HOT_IN } from '@/lib/sim/exchanger.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { CHANNEL, KINDS, LABEL_GAP, atArea, atDegrees, computeLayout, outletTip, stripsOf, type Layout, type Point } from './geometry';

/** Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden ve durumdan çıkar. */
export interface SceneState {
  exchanger: Exchanger;
  /** Kapı kapalı: şeritler, geçen ısı ve çıkış sıcaklıkları yoktur; kanallar ve girişler durur. */
  locked: boolean;
  texts: {
    /** Düzenin adı ve geçen ısı, uzundan kısaya: başlık satırına sığan ilk yazım kullanılır. */
    names: Readonly<Record<Arrangement, readonly [long: string, short: string]>>;
    heats: Readonly<Record<Arrangement, readonly [long: string, short: string]>>;
    hotIn: string;
    coldIn: string;
    hotOut: Readonly<Record<Arrangement, string>>;
    coldOut: Readonly<Record<Arrangement, string>>;
    area: string;
  };
}

export type Tone = 'text' | 'muted' | 'hot' | 'cold' | 'heat';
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

/** Yazılar geniş bir yazı tipinde de sığsın diye yerleşim, en geniş çıkış sıcaklığının ölçüsüyle kurulur. */
export const layoutFor = (width: number, height: number, measure: Measure): Layout =>
  computeLayout(width, height, measure('88,8\u202f°C', computeLayout(width, height, 0).font, 700));

/** Eksenin iki ara bölmesi [°C]; uçlarda giriş sıcaklıkları yazar. */
const TICKS = [40, 60];

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight = 400) =>
    placed.push({ id, text, x, y, align, size: l.font, weight, tone, box: textBox(x, y, measure(text, l.font, weight), l.font, align, 'middle') });
  /** Aynı uçta alt alta duran iki yazının en küçük aralığı */
  const line = l.font + 2;

  for (const kind of KINDS) {
    const p = l.panels[kind];
    const { hotOut, coldOut } = solveExchanger(kind, s.exchanger);
    const [names, heats] = [s.texts.names[kind], s.locked ? (['', ''] as const) : s.texts.heats[kind]];
    const [name, heat] = ([[names[0], heats[0]], [names[1], heats[0]]] as const).find(
      (pair) => measure(pair[0], l.font, 700) + measure(pair[1], l.font, 700) + 8 <= p.right - p.left,
    ) ?? [names[1], heats[1]];
    put(`${kind}-name`, name, p.left, p.header, 'left', 'text', 700);
    if (heat) put(`${kind}-heat`, heat, p.right, p.header, 'right', 'heat', 700);

    const [x0, xA] = [atArea(l, kind, 0) - LABEL_GAP, atArea(l, kind, s.exchanger.area) + LABEL_GAP];
    const y = (degrees: number) => atDegrees(l, kind, degrees);
    put(`${kind}-hot-in`, s.texts.hotIn, x0, y(HOT_IN), 'right', 'hot');
    if (kind === 'parallel') {
      put(`${kind}-cold-in`, s.texts.coldIn, x0, y(COLD_IN), 'right', 'cold');
      if (!s.locked) {
        // İki çıkış aynı uçtadır; fark kapanınca yazılar ortadan iki yana ayrılır.
        const [middle, half] = [(y(hotOut) + y(coldOut)) / 2, Math.max(line, y(coldOut) - y(hotOut)) / 2];
        put(`${kind}-hot-out`, s.texts.hotOut[kind], xA, middle - half, 'left', 'hot', 700);
        put(`${kind}-cold-out`, s.texts.coldOut[kind], xA, middle + half, 'left', 'cold', 700);
      }
    } else {
      put(`${kind}-cold-in`, s.texts.coldIn, xA, y(COLD_IN), 'left', 'cold');
      if (!s.locked) {
        put(`${kind}-hot-out`, s.texts.hotOut[kind], xA, Math.min(y(hotOut), y(COLD_IN) - line), 'left', 'hot', 700);
        put(`${kind}-cold-out`, s.texts.coldOut[kind], x0, Math.max(y(coldOut), y(HOT_IN) + line), 'right', 'cold', 700);
      }
    }
    // Eksenin ara sayıları çıkış sıcaklığına yer açar.
    for (const tick of TICKS) {
      const box = textBox(x0, y(tick), measure(String(tick), l.font, 400), l.font, 'right', 'middle');
      if (!placed.some((other) => overlaps(box, other.box, 1))) put(`${kind}-${tick}`, String(tick), x0, y(tick), 'right', 'muted');
    }

    put(`${kind}-hot`, 'sıcak', x0, p.hotChannel + CHANNEL / 2, 'right', 'hot');
    put(`${kind}-cold`, 'soğuk', x0, p.coldChannel + CHANNEL / 2, 'right', 'cold');
    const width = measure(s.texts.area, l.font, 400);
    const middle = (atArea(l, kind, 0) + atArea(l, kind, s.exchanger.area)) / 2;
    put(`${kind}-area`, s.texts.area, Math.max(middle, p.left + width / 2), p.measure, 'center', 'muted');
  }
  return placed;
}

/** Kırık çizgi kutunun içinden geçiyor mu? Parçanın kutuyla ortak bir yatay aralığı varsa orada düşey aralığına bakılır. */
const crosses = (line: readonly Point[], box: Box): boolean =>
  line.slice(1).some(([x, y], i) => {
    const [px, py] = line[i]!;
    const [from, to] = [Math.max(box.left, Math.min(px, x)), Math.min(box.right, Math.max(px, x))];
    if (from > to) return false;
    const at = (q: number) => (x === px ? py : py + ((y - py) * (q - px)) / (x - px));
    return Math.max(at(from), at(to)) > box.top && Math.min(at(from), at(to)) < box.bottom;
  });

/** Yerleşmiş yazıların birbirine, şeritlere, uçlarına, kanallara ve kenara binmeleri (test için). */
export function collisions(l: Layout, s: SceneState, labels: ReadonlyArray<{ id: string; box: Box }>): string[] {
  const found: string[] = [];
  for (const [i, a] of labels.entries()) {
    if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.push(`${a.id} tuvalin dışında`);
    for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) found.push(`${a.id} × ${b.id}`);
  }
  for (const kind of KINDS) {
    const p = l.panels[kind];
    const [x0, xA] = [atArea(l, kind, 0), atArea(l, kind, s.exchanger.area)];
    const boxes: Array<[string, Box]> = [[`${kind} kanalı`, { left: x0, right: xA, top: p.hotChannel, bottom: p.coldChannel + CHANNEL }]];
    const strips = s.locked ? null : stripsOf(l, kind, s.exchanger);
    if (strips)
      for (const stream of ['hot', 'cold'] as const) {
        const tip = outletTip(kind, stream, strips);
        const [xs, ys] = [tip.map(([x]) => x), tip.map(([, y]) => y)];
        boxes.push([`${kind} ucu`, { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }]);
      }
    for (const a of labels) {
      for (const [name, box] of boxes) if (overlaps(a.box, box, 0)) found.push(`${a.id} × ${name}`);
      if (strips && (crosses(strips.hot, a.box) || crosses(strips.cold, a.box))) found.push(`${a.id} × ${kind} şeridi`);
    }
  }
  return [...new Set(found)];
}
