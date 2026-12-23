import type { Vec } from '@/lib/physics/curvilinear';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { GAUGE, ROW, barY, gaugeX, nameY, type Arrow, type AxisId, type Layout, type Pose } from './geometry';

/**
 * Tuvalin yazıları. Değerler sabit yerlerdedir (göstergelerin yanında ve iki satırlık bileşen köşesinde). Arabayla
 * yalnızca kısa adlar gezer: eksenlerin harfi, ρ ve ivme yokken "a = 0". Bunların yeri aday yerlerden seçilir:
 * oklara, radarın ışınına ve birbirine binmeyen ilk yer. Seçim yazının ölçümüne değil sabit bir tahmine bakar;
 * aynı durum her yazı tipinde aynı yerleşimi verir.
 */
export type Tone = AxisId | 'arrow' | 'muted';

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 500 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

const label = (id: string, text: string, [x, y]: Vec, size: number, align: Label['align'], tone: Tone, weight: 500 | 700 = 700): Label => ({
  id,
  text,
  x,
  y,
  size,
  weight,
  align,
  tone,
});

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');

/** Göstergelerin adları ve ölçeğin bölme sayıları; kilitliyken de yazılır. */
export function gaugeLabels(l: Layout, names: ReadonlyArray<{ id: string; name: string; tone: Tone }>): Label[] {
  const under = barY(l, names.length - 1) + ROW.height / 2 + 11;
  return [
    ...names.map(({ id, name, tone }, i) => label(`name-${id}`, name, [l.gauge.left, nameY(l, i)], l.font, 'left', tone)),
    ...GAUGE.ticks.map((tick) => label(`tick${tick}`, String(tick).replace('-', '−'), [gaugeX(l, tick), under], l.font - 1, 'center', 'muted', 500)),
  ];
}

/** Göstergelerin okumaları: ölçeğin sağında, çubuklarıyla aynı yükseklikte. */
export const gaugeReadings = (l: Layout, values: ReadonlyArray<{ id: string; text: string; tone: Tone }>): Label[] =>
  values.map(({ id, text, tone }, i) => label(`value-${id}`, text, [gaugeX(l, GAUGE.max) + 8, barY(l, i)], l.font, 'left', tone));

export const bandLabels = (l: Layout, lines: ReadonlyArray<{ text: string; tone: Tone }>): Label[] =>
  lines.map(({ text, tone }, i) => label(`band${i}`, text, [l.band.x, l.band.y + i * (l.font + 5)], l.font, 'left', tone));

/** Radarın adı ve ölçtüğü uzaklık: solunda, ışının geçmediği yanda. */
export const radarLabels = (l: Layout, radar: Vec, distance: string | null): Label[] => [
  ...(distance === null ? [] : [label('distance', distance, [radar[0] + 6, radar[1] - 18], l.font, 'right', 'r')]),
  label('radar', 'radar', [radar[0] + 6, radar[1] - (distance === null ? 18 : 18 + l.font + 3)], l.font, 'right', 'muted', 500),
];

/** Doğru parçası kutuya (her yandan `pad` büyütülmüş) giriyor mu? */
function crosses({ from, to }: Arrow, box: Box, pad: number): boolean {
  let [enter, leave] = [0, 1];
  const slabs = [
    [from[0], to[0] - from[0], box.left - pad, box.right + pad],
    [from[1], to[1] - from[1], box.top - pad, box.bottom + pad],
  ] as const;
  for (const [start, delta, low, high] of slabs) {
    if (Math.abs(delta) < 1e-9) {
      if (start < low || start > high) return false;
      continue;
    }
    const [a, b] = [(low - start) / delta, (high - start) / delta];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave;
}

/** Yerleşimin yazı genişliği tahmini: geniş yazı tipinin ve geniş harf aralığının üst sınırı */
const guess: Measure = (text, size) => [...text].length * (size + 2.2);

/** Arabayla gezen kısa adlar. Normal gölge merkeze dayanınca ρ yer bulamaz ve yazılmaz; öbürleri hep yazılır. */
export function carLabels(l: Layout, pose: Pose, still: boolean): Label[] {
  const { car, axes, arrow, radar, center } = pose;
  const band = l.compact ? 4.5 : 5.5;
  const lines: Array<{ of: string; line: Arrow; pad: number }> = [
    { of: 'beam', line: { from: radar, to: car }, pad: 2 },
    { of: 'arrow', line: arrow, pad: 4 },
    ...axes.flatMap(({ id, line, shadow }) => [
      { of: id, line, pad: 2 },
      { of: id, line: shadow, pad: band },
    ]),
    ...(center
      ? [
          { of: 'rho', line: { from: car, to: center }, pad: 2 },
          { of: 'center', line: { from: center, to: center }, pad: 4 },
        ]
      : []),
  ];
  const placed: Label[] = [];
  const free = (item: Label): boolean => {
    const box = labelBox(item, guess);
    const inside = box.left >= 1 && box.right <= l.width - 1 && box.top >= 1 && box.bottom <= l.height - 1;
    // Ad kendi ekseninin ucundadır: ona yakın durur, öbür çizgilerden açılır.
    const clear = lines.every(({ of, line, pad }) => !crosses(line, box, of === item.id ? 1 : pad));
    return inside && clear && !placed.some((other) => overlaps(box, labelBox(other, guess), 2));
  };
  const put = (candidates: Label[], optional = false): void => {
    const found = candidates.find(free) ?? (optional ? undefined : candidates[0]);
    if (found) placed.push(found);
  };
  const from = ([x, y]: Vec, [dx, dy]: Vec, along: number, off = 0): Vec => [x + dx * along - dy * off, y + dy * along + dx * off];
  /** Eksenin ucundan öteye ve çizginin yanına pay */
  const [gap, aside] = [0.95 * (l.font + 1), 1.2 * (l.font + 1) + 1.5];

  const reach = center ? Math.hypot(center[0] - car[0], center[1] - car[1]) : 0;
  for (const { id, dir, value } of axes) {
    const tip = Math.max(l.axis, value * l.accel);
    const at = (along: number, off = 0) => label(id, id, from(car, dir, along, off), l.font + 1, 'center', id);
    put([at(tip + gap), at(tip + gap + 4), ...[tip - 2, 0.6 * tip].flatMap((along) => [at(along, aside), at(along, -aside)]), ...(id === 'n' && center ? [at(reach + gap + 4)] : [])]);
  }
  if (center) {
    const dir: Vec = [(center[0] - car[0]) / reach, (center[1] - car[1]) / reach];
    const at = (share: number, off: number) => label('rho', 'ρ', from(car, dir, share * reach, off), l.font + 1, 'center', 'muted');
    // Çizginin yanında; gölge merkeze kadar uzanıyorsa merkezin ötesinde.
    put([...[0.8, 0.65, 0.5].flatMap((share) => [at(share, aside), at(share, -aside)]), at(1 + (gap + 4) / reach, 0), at(1, aside), at(1, -aside)], true);
  }
  if (still) {
    const half = guess('a = 0', l.font, 700) / 2;
    const at = (dx: number, dy: number) => label('still', 'a = 0', [Math.max(car[0] + dx, half + 3), car[1] + dy], l.font, 'center', 'arrow');
    const [side, up] = [half + 5, l.compact ? 19 : 25];
    put([at(-side, -up), at(-side, up), at(0, -up), at(0, up), at(side, -up), at(side, up)]);
  }
  return placed;
}
