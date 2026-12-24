import { TURN_AT, WIND_SPEED, type Point } from '@/lib/physics/streakline';
import { LAST } from '@/lib/sim/streakline.sim';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { SCALE_BAR, crosses, logX, segmentsOf, toScreen, type Drawing, type Layout, type Segment } from './geometry';

/**
 * Tuvalin yazıları. Günlüğün, ölçeğin ve bacanın yazıları sabittir; ilk topun adı hep topun üstündedir. Dumanın, topun
 * yolunun ve akım çizgisinin adı çizgiyle birlikte gezer: çizgilere, topa, ok uçlarına ve birbirine binmeyen ilk aday
 * yere yazılır, yer yoksa yazılmaz (lejant üçünü de her zaman söyler).
 */
export type Tone = 'text' | 'muted' | 'path' | 'stream';

export interface Label {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  weight: 400 | 700;
  align: 'left' | 'center' | 'right';
  tone: Tone;
}

const label = (id: string, text: string, [x, y]: Point, size: number, align: Label['align'], tone: Tone, weight: Label['weight'] = 400): Label => ({ id, text, x, y, size, weight, align, tone });

export const labelBox = (item: Label, measure: Measure): Box =>
  textBox(item.x, item.y, measure(item.text, item.size, item.weight), item.size, item.align, 'middle');

/** Kapı kilitliyken de duran yazılar: soruda verilenler (rüzgârın hızı ve süreleri), pusula, baca ve ölçek. */
export function fixedLabels(l: Layout): Label[] {
  const under = l.log.y + l.log.height + l.font / 2 + 4;
  const small = l.font - 1;
  return [
    label('log', `rüzgâr, hep ${WIND_SPEED}\u202fm/s`, [l.log.x, l.log.y - l.font / 2 - 3], l.font, 'left', 'muted'),
    label('log0', '0', [logX(l, 0), under], small, 'left', 'muted'),
    label('log1', String(TURN_AT), [logX(l, TURN_AT), under], small, 'center', 'muted'),
    label('log2', `${LAST}\u202fs`, [logX(l, LAST), under], small, 'right', 'muted'),
    label('north', 'K', [l.north[0], l.north[1] + 30], l.font, 'center', 'muted', 700),
    label('scale', `${SCALE_BAR}\u202fm`, [l.scale[0] - (SCALE_BAR * l.metre) / 2, l.scale[1] - l.font / 2 - 3], small, 'center', 'muted'),
    label('source', 'baca', [l.x0 + 9, l.y0 + l.font / 2 + 11], l.font, 'right', 'text'),
  ];
}

/** Akım çizgisinin adı için denenen yerler [m]: önce haritanın sağı, sonra solu */
const STREAM_SPOTS: readonly Point[] = [[31, 10], [31, 14], [31, 5], [30, 18], [-9, 10], [-9, 15], [-9, 5], [-9, 18], [10, 10], [10, 14], [10, 6]];

/** Çizgilerin adları ve ilk topun adı. `t = 0`da duman yoktur, yalnızca akım çizgisi adını taşır. */
export function lineLabels(l: Layout, d: Drawing, measure: Measure, running: boolean): Label[] {
  const placed = fixedLabels(l);
  const lines = [
    ...(running ? [...segmentsOf(d.path), ...segmentsOf(d.smoke)].map((line) => ({ line, pad: 5 })) : []),
    ...d.streamlines.map(({ arrow }) => ({ line: { from: arrow, to: arrow }, pad: 7 })),
    { line: { from: d.ball, to: d.ball }, pad: 9 },
    { line: { from: [l.x0, l.y0], to: [l.x0, l.y0] } as Segment, pad: 9 },
  ];
  const put = (candidates: Label[]): void => {
    const found = candidates.find((item) => {
      const box = labelBox(item, measure);
      const inside = box.left >= 3 && box.right <= l.width - 3 && box.top >= l.mapTop && box.bottom <= l.height - 2;
      return inside && lines.every(({ line, pad }) => !crosses(line, box, pad)) && !placed.some((other) => overlaps(box, labelBox(other, measure), 4, 2));
    });
    if (found) placed.push(found);
  };
  /**
   * Çizginin yanında duran ad: parçaların ortası, sonra uçlarına doğru. Önce `outside` yanı denenir (+1 sağı, −1 solu):
   * duman ile topun yolu bir paralelkenar kapatır, ad onun dışında kalınca hangi çizginin olduğu karışmaz.
   */
  const beside = (id: string, text: string, tone: Tone, parts: Segment[], outside: 1 | -1): Label[] =>
    [outside, -outside].flatMap((side) =>
      parts.flatMap(({ from, to }) => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (length < 12) return [];
        const [nx, ny] = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
        const away = side * ((Math.abs(nx) * measure(text, l.font, 400) + Math.abs(ny) * l.font) / 2 + 10);
        return [0.5, 0.65, 0.35, 0.8].map((share) =>
          label(id, text, [from[0] + share * (to[0] - from[0]) + away * nx, from[1] + share * (to[1] - from[1]) + away * ny], l.font, 'center', tone),
        );
      }),
    );
  if (running) {
    // Topun yolu ve duman ona hep aşağıdan ya da yandan gelir: üstü boştur.
    const half = measure('ilk top', l.font, 700) / 2;
    const x = Math.min(l.width - 4 - half, Math.max(4 + half, d.ball[0]));
    placed.push(label('ball', 'ilk top', [x, d.ball[1] - l.font / 2 - 10], l.font, 'center', 'path', 700));
    put(beside('smoke', 'duman', 'text', segmentsOf(d.smoke), -1));
    put(beside('path', 'topun yolu', 'path', segmentsOf(d.path), 1));
  }
  put(STREAM_SPOTS.map((at) => label('stream', 'akım çizgisi', toScreen(l, at), l.font, 'center', 'stream')));
  return placed;
}
