import type { Vec } from '@/lib/physics/instantcenter';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import type { Layout, Pose, Segment } from './geometry';

/**
 * Tuvalin yazıları. Değerler, durum ve dönme okunun ω harfi sabit yerlerdedir; noktalarla yalnızca üç harf gezer: G,
 * C ve P. Onların yeri aday yerlerden seçilir: oklara, doğrulara ve öbür harflere binmeyen ilk yer. Seçim yazının ölçümüne değil sabit bir
 * tahmine bakar; aynı durum her yazı tipinde aynı yerleşimi verir.
 */
/** `speed` sürat ve P, `center` C, `hub` göbek harfi, `spin` dönme okunun harfi, `state` tekerin durumu */
export type Tone = 'speed' | 'center' | 'hub' | 'spin' | 'state';

/** Bütün yazılar aynı kalınlıktadır. */
export const WEIGHT = 700;

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  align: 'left' | 'center';
  tone: Tone;
}

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, WEIGHT), item.size, item.align, 'middle');

/** Durum yazısı ve dört sürat: yerleri hiçbir durumda değişmez. */
export function fixedLabels(l: Layout, status: readonly [string, string], speeds: readonly string[]): Label[] {
  const at = (id: string, text: string, [x, y]: Vec, tone: Tone, size = l.font): Label => ({ id, text, x, y, size, align: 'left', tone });
  return [
    at('regime', status[0], l.status[0], 'state'),
    at('place', status[1], l.status[1], 'center'),
    ...speeds.map((text, i) => at(`speed${i}`, text, l.speeds[i]!, 'speed', l.compact ? l.font : l.font + 2)),
  ];
}

/** Doğru parçası, her yandan `pad` büyütülmüş kutuya giriyor mu? */
function crosses({ from, to }: Segment, box: Box, pad: number): boolean {
  let [enter, leave] = [0, 1];
  for (const [start, delta, low, high] of [
    [from[0], to[0] - from[0], box.left - pad, box.right + pad],
    [from[1], to[1] - from[1], box.top - pad, box.bottom + pad],
  ] as const) {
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

/** Tek harfin genişliği için, geniş yazı tipinin ve geniş harf aralığının üst sınırı */
const guess: Measure = (_text, size) => 0.84 * size + 2.1;

/** Harfler. ω teker dönüyorsa, P her durumda, C yalnızca çizimdeyse (ya da altında olduğunu okla gösterirken) yazılır. */
export function pointLabels(l: Layout, pose: Pose): Label[] {
  const { arrows, normals, profile, spin, p, center, below } = pose;
  const size = l.font + 2;
  const lines: ReadonlyArray<readonly [Segment, number]> = [
    ...Object.values(arrows).map((line) => [line, 5] as const),
    ...normals.map((line) => [line, 2] as const),
    [profile, 2],
    [{ from: [0, l.road], to: [l.width, l.road] }, 2],
    ...spin.slice(1).map((to, i) => [{ from: spin[i]!, to }, 4] as const),
  ];
  const placed: Label[] = [];
  const mid = spin[spin.length >> 1];
  if (mid) {
    // Yayın ortasının dışında: P'den aşağı inen doğru da alt okun gövdesi de oradan geçmez.
    const reach = 1 + (0.85 * size) / Math.hypot(mid[0] - l.hub[0], mid[1] - l.hub[1]);
    placed.push({ id: 'ω', text: 'ω', x: l.hub[0] + reach * (mid[0] - l.hub[0]), y: l.hub[1] + reach * (mid[1] - l.hub[1]), size, align: 'center', tone: 'spin' });
  }
  const put = (id: string, tone: Tone, candidates: readonly Vec[]): void => {
    const items = candidates.map(([x, y]): Label => ({ id, text: id, x, y, size, align: 'center', tone }));
    const clear = (item: Label, slack: number): boolean => {
      const box = labelBox(item, guess);
      const inside = box.left >= 2 && box.right <= l.width - 2 && box.top >= 2 && box.bottom <= l.floor;
      return inside && lines.every(([line, pad]) => !crosses(line, box, pad * slack)) && !placed.some((other) => overlaps(box, labelBox(other, guess), 1));
    };
    placed.push(items.find((item) => clear(item, 1)) ?? items.find((item) => clear(item, 0)) ?? items[0]!);
  };
  /** Noktanın çevresinde, verilen yönlerdeki [°] yerler: önce yakındakiler, sonra giderek uzaktakiler */
  const around = ([x, y]: Vec, angles: readonly number[]): Vec[] =>
    [1, 1.4, 1.9].flatMap((share) =>
      angles.map((degrees): Vec => {
        const angle = (degrees * Math.PI) / 180;
        const reach = share * (size + 2);
        return [x + reach * Math.cos(angle), y - reach * Math.sin(angle)];
      }),
    );
  // C'nin harfi P'nin öbür yanındadır, G'ninki göbekten aşağı inmez: noktalar yaklaşınca harfler karışmasın.
  const [right, left] = [[-20, -40, 0, 20], [200, 220, 180, 160]];
  const sides = p[0] < l.hub[0] ? [right, left] : [left, right];
  if (center) put('C', 'center', sides.flatMap((side) => around(center, side)));
  // C çizimin altındaysa harfi aşağı okun yanındadır.
  else if (below) put('C', 'center', sides.map((side): Vec => [l.hub[0] + (side === right ? size : -size), l.floor - 12]));
  put('G', 'hub', around(l.hub, [150, 180, 120, 60, 30]));
  // P'nin harfi göbekten dışa, C yakınsa C'den uzağa doğru
  const gap = center ? Math.hypot(p[0] - center[0], p[1] - center[1]) : 0;
  const [x, y] = center && gap > 1 && gap < 3 * size ? center : l.hub;
  const outward = (Math.atan2(y - p[1], p[0] - x) * 180) / Math.PI;
  put('P', 'speed', around(p, [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180].map((turn) => outward + turn)));
  return placed;
}
