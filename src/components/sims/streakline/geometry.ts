import { TURN_AT, WIND_SPEED, hasTurned, pathline, puffAt, streakline, windDirection, type Point } from '@/lib/physics/streakline';
import { LAST, type StreaklineParams } from '@/lib/sim/streakline.sim';
import { overlaps, type Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: kuzeyi yukarıda bir harita ve üstünde rüzgâr günlüğü. Haritanın ölçeği (`metre`, px/m) ve
 * bacanın yeri yalnızca kutunun boyuna bağlıdır; kaydırıcılar ikisini de oynatmaz. Dünya eksenlerinde y kuzeye bakar,
 * ekrana `toScreen` çevirir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Bacanın ekrandaki yeri ve ölçek [px/m] */
  x0: number;
  y0: number;
  metre: number;
  /** Rüzgâr günlüğü: yan yana iki kutu, toplam 20 s */
  log: { x: number; y: number; width: number; height: number };
  /** Haritanın üst kenarı: akım çizgileri buradan aşağıda çizilir */
  mapTop: number;
  /** Ölçek çizgisinin sağ ucu ve yüksekliği */
  scale: Point;
  /** Kuzey okunun ucu */
  north: Point;
}

/** Topların ulaşabildiği yer [m]: 180°'de duman batıya, 0°'de doğuya en çok uzanır. */
const REACH = { west: WIND_SPEED * (LAST - TURN_AT), east: WIND_SPEED * LAST, north: WIND_SPEED * (LAST - TURN_AT) };
/** Ölçek çizgisi ve akım çizgilerinin arası [m]. Aralık 20'yi bölmez: çizgiler ilk topun yolunun ikinci parçasına binmez. */
export const SCALE_BAR = 10;
const LINE_GAP = 8;
/** Haritanın köşesine sıkışan, bundan kısa akım çizgisi çizilmez [px]. */
const MIN_LINE = 70;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? (width < 300 ? 11 : 12) : 13;
  const side = compact ? 12 : 24;
  const log = { x: side, y: font + 9, width: compact ? Math.min(210, width - 2 * side - 40) : 280, height: compact ? 20 : 24 };
  const mapTop = log.y + log.height + font + 8;
  // Haritanın üstünde ilk topun adına, altında bacanın adına ve ölçeğe kalan pay
  const [above, below] = [font + 16, font + 18];
  const metre = Math.min((width - 2 * side) / (REACH.west + REACH.east), (height - mapTop - above - below) / REACH.north);
  const slack = { x: width - 2 * side - (REACH.west + REACH.east) * metre, y: height - mapTop - above - below - REACH.north * metre };
  return {
    width,
    height,
    compact,
    font,
    x0: side + slack.x / 2 + REACH.west * metre,
    y0: height - below - slack.y / 2,
    metre,
    log,
    mapTop,
    scale: [width - side, height - 8],
    north: [width - side - 6, 8],
  };
}

export const toScreen = (l: Layout, [x, y]: Point): Point => [l.x0 + x * l.metre, l.y0 - y * l.metre];

/** Günlükte bir anın yeri [px] */
export const logX = (l: Layout, time: number): number => l.log.x + (time / LAST) * l.log.width;

export interface Segment {
  from: Point;
  to: Point;
}

/** Doğru parçası kutuya (her yandan `pad` büyütülmüş) giriyor mu? */
export function crosses({ from, to }: Segment, box: Box, pad: number): boolean {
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

export const segmentsOf = (line: readonly Point[]): Segment[] => line.slice(1).map((to, i) => ({ from: line[i]!, to }));

/** `through` noktasından `dir` yönünde geçen doğrunun kutunun içinde kalan parçası, `dir` yönünde. */
function clipLine(through: Point, dir: Point, box: Box): Segment | null {
  let [enter, leave] = [-Infinity, Infinity];
  const slabs = [
    [through[0], dir[0], box.left, box.right],
    [through[1], dir[1], box.top, box.bottom],
  ] as const;
  for (const [start, step, low, high] of slabs) {
    if (Math.abs(step) < 1e-9) {
      if (start < low || start > high) return null;
      continue;
    }
    const [a, b] = [(low - start) / step, (high - start) / step];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave ? { from: [through[0] + dir[0] * enter, through[1] + dir[1] * enter], to: [through[0] + dir[0] * leave, through[1] + dir[1] * leave] } : null;
}

/** Bir akım çizgisi; `arrow` yön okunun ucudur. `source` bacadan geçendir: onun oku dumanın örtmediği uçtadır. */
interface Streamline extends Segment {
  source: boolean;
  arrow: Point;
}

export interface Drawing {
  /** Şu anki rüzgârın ekrandaki birim vektörü */
  wind: Point;
  streamlines: Streamline[];
  /** İlk topun yörüngesi ve duman, ikisi de bacadan başlayan kırık çizgi */
  path: Point[];
  smoke: Point[];
  /** Her saniye çıkan toplar, eskiden yeniye; `early` ilk rüzgârda çıkanlardır */
  puffs: Array<{ at: Point; early: boolean }>;
  /** İşaretli top: t = 0'da çıkan */
  ball: Point;
}

/** Yön okunun çizgi üstünde denenen yerleri (payı, rüzgâr yönünde): önce orta, sonra uçlara doğru */
const ARROW_SPOTS = [0.5, 0.65, 0.35, 0.8, 0.2];

export function drawingOf(l: Layout, { t, turn }: StreaklineParams): Drawing {
  const [east, north] = windDirection(t, turn);
  const wind: Point = [east, -north];
  const path = pathline(0, t, turn).map((point) => toScreen(l, point));
  const smoke = streakline(t, turn).map((point) => toScreen(l, point));
  const ball = toScreen(l, puffAt(0, t, turn));
  /** İlk top ile üstündeki adı; ok bunların, dumanın, topun yolunun ve bacanın altındaki yazı satırının üstüne düşmez. */
  const name: Box = { left: ball[0] - 2.8 * l.font, right: ball[0] + 2.8 * l.font, top: ball[1] - l.font - 12, bottom: ball[1] + 10 };
  const free = (tip: Point): boolean => {
    // Üçgenin gövdesi ucun gerisindedir.
    const [x, y] = [tip[0] - 4 * wind[0], tip[1] - 4 * wind[1]];
    const box: Box = { left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 };
    return y < l.y0 + 4 && !overlaps(box, name, 1) && ![...segmentsOf(path), ...segmentsOf(smoke)].some((line) => crosses(line, box, 5));
  };
  const map: Box = { left: 0, right: l.width, top: l.mapTop, bottom: l.height };
  const reach = Math.ceil(Math.hypot(l.width, l.height) / (LINE_GAP * l.metre));
  const streamlines = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach).flatMap((k): Streamline[] => {
    const offset = k * LINE_GAP * l.metre;
    const line = clipLine([l.x0 - wind[1] * offset, l.y0 + wind[0] * offset], wind, map);
    if (!line || Math.hypot(line.to[0] - line.from[0], line.to[1] - line.from[1]) < MIN_LINE) return [];
    // Doğuya ya da batıya eserken bacanın altındaki çizgi ölçeğin yazısının içinden geçerdi.
    if (Math.abs(wind[1]) < 1e-9 && line.from[1] > l.y0 + 1) return [];
    const at = (share: number): Point => [line.from[0] + share * (line.to[0] - line.from[0]), line.from[1] + share * (line.to[1] - line.from[1])];
    const arrow = k === 0 ? at(Math.abs(wind[1]) < 0.3 ? 0.06 : 0.95) : (ARROW_SPOTS.map(at).find(free) ?? at(0.5));
    return [{ ...line, source: k === 0, arrow }];
  });
  return {
    wind,
    streamlines,
    path,
    smoke,
    puffs: Array.from({ length: Math.floor(t + 1e-9) + 1 }, (_, released) => ({ at: toScreen(l, puffAt(released, t, turn)), early: released < TURN_AT })),
    ball,
  };
}

/** Rüzgâr günlüğünün iki kutusu: başladığı ve bittiği an, ekrandaki rüzgâr yönü, o an esen mi */
export const logBoxes = ({ t, turn }: StreaklineParams): Array<{ from: number; to: number; wind: Point; now: boolean }> =>
  [
    { from: 0, to: TURN_AT, now: !hasTurned(t) },
    { from: TURN_AT, to: LAST, now: hasTurned(t) },
  ].map((box) => {
    const [east, north] = windDirection(box.to, turn);
    return { ...box, wind: [east, -north] as Point };
  });
