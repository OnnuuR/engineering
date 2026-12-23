import { overlaps, type Box, type Measure } from '../shared/canvas';
import { TOOL_TOP, chipShape, circleGeometry, onScene, planeEnd, type Arrow, type Cutting, type ForceId, type Layout, type Point } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf). Değerler bölmelerin köşelerinde sabittir. Kuvvetlerin adları dairede kendi
 * oklarının yanına, başka çizgiye en az binen yere konur; oku çok kısa olan ya da yer bulamayan ad yazılmaz
 * (renk anahtarı ve tablo onu yine söyler).
 */
export interface SceneTexts {
  phi: string;
  chip: string;
  cutting: string;
  resultant: string;
}

export interface SceneState extends Cutting, SceneTexts {
  /** Kapı kapalı: kuvvetler, daire ve bulunan değerler (kapının cevabı) çizilmez. */
  locked: boolean;
}

export type Tone = 'text' | 'muted' | 'angle' | 'tool' | 'plane' | 'face';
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

export const NAMES: Readonly<Record<ForceId, readonly [text: string, tone: Tone]>> = {
  resultant: ['R', 'text'],
  cutting: ['Fc', 'tool'],
  thrust: ['Ft', 'tool'],
  shear: ['Fs', 'plane'],
  planeNormal: ['Fn', 'plane'],
  friction: ['F', 'face'],
  normal: ['N', 'face'],
};
export const WAITING = ['Kuvvetler tahminden', 'sonra çizilir'] as const;
/** Bundan küçük dairede oklara ad yazılmaz [px yarıçap]; adı yazılan en kısa ok [px] */
const NAMED_CIRCLE = 24;
const NAMED_FROM = 18;
/** t₀ ölçüsünün sahnenin sol kenarına uzaklığı [px] */
export const DEPTH_MARK = 10;

function boxOf(x: number, y: number, align: Placed['align'], width: number, size: number): Box {
  const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  return { left, right: left + width, top: y - size * 0.6, bottom: y + size * 0.6 };
}

/** Doğru parçası kutudan geçiyor mu: parçanın kutunun içinde kalan bölümü boş değilse geçer. */
export function crosses(box: Box, [ax, ay]: Point, [bx, by]: Point): boolean {
  let [from, to] = [0, 1];
  for (const [start, step, low, high] of [[ax, bx - ax, box.left, box.right], [ay, by - ay, box.top, box.bottom]] as const) {
    if (step === 0) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const [enter, leave] = step > 0 ? [(low - start) / step, (high - start) / step] : [(high - start) / step, (low - start) / step];
    from = Math.max(from, enter);
    to = Math.min(to, leave);
  }
  return from < to;
}

/** Kutu, dairenin çizgisine biniyor mu? */
export function onRim(box: Box, [cx, cy]: Point, r: number): boolean {
  const near = Math.hypot(Math.max(box.left - cx, 0, cx - box.right), Math.max(box.top - cy, 0, cy - box.bottom));
  const far = Math.hypot(Math.max(cx - box.left, box.right - cx), Math.max(cy - box.top, box.bottom - cy));
  return near < r && far > r;
}

interface Spot {
  x: number;
  y: number;
  box: Box;
  /** Bindiği okların, dairenin ve ortadan uzaklığın bedeli */
  cost: number;
}

const lengthOf = ({ from, to }: Arrow): number => Math.hypot(to[0] - from[0], to[1] - from[1]);

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const size = l.compact ? 12 : 13;
  const placed: Placed[] = [];
  const put = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone): void => {
    placed.push({ id, text, x, y, align, size, tone, box: boxOf(x, y, align, measure(text, size, 400), size) });
  };
  const { scene, pane } = l;

  // Kesme sahnesi: cisimlerin adları ve iki değer. İş parçasının yazıları okların altında durur.
  const foot = Math.min(scene.bottom - 12, l.tip[1] + 1.5 * l.mm);
  put('tool', 'takım', scene.right - 12, onScene(l, [0, TOOL_TOP])[1] - 12, 'right', 'muted');
  put('work', 'iş parçası', scene.right - 10, foot, 'right', 'muted');
  // Tabaka yazıdan inceyse t₀ yüzeyin üstüne çıkar.
  const layer = s.depth * l.mm;
  put('depth', 't₀', scene.left + DEPTH_MARK + 6, layer < size * 1.5 ? l.tip[1] - layer - 10 : l.tip[1] - layer / 2, 'left', 'muted');
  // "talaş", kıvrımın solunda; iyice kalın talaşta yer kalmaz.
  const chip = chipShape(s).outline.map((point) => onScene(l, point));
  const free = chip.reduce((a, b) => (b[0] < a[0] ? b : a));
  if (free[0] - 7 - measure('talaş', size, 400) > scene.left + 6) put('chipName', 'talaş', free[0] - 7, Math.max(size, free[1]), 'right', 'muted');
  if (s.locked) {
    WAITING.forEach((text, i) => put(`waiting${i}`, text, l.center[0], l.center[1] + (i - 0.5) * 18, 'center', 'muted'));
    return placed;
  }
  put('phi', s.phi, scene.left + 10, foot - 19, 'left', 'angle');
  put('chip', s.chip, scene.left + 10, foot, 'left', 'text');
  put('cutting', s.cutting, pane.left + 10, pane.top + 15, 'left', 'tool');
  put('resultant', s.resultant, pane.right - 10, pane.top + 15, 'right', 'text');

  const g = circleGeometry(l, s);
  if (g.r < NAMED_CIRCLE) return placed;
  const values = [...placed];
  /** Bir adın kendi okunun yanındaki yerleri, en az çizgiye binenden başlayarak */
  const spotsOf = (arrow: Arrow): Spot[] => {
    const length = lengthOf(arrow);
    const width = measure(NAMES[arrow.id][0], size, 400);
    const [nx, ny] = [-(arrow.to[1] - arrow.from[1]) / length, (arrow.to[0] - arrow.from[0]) / length];
    const away = (Math.abs(nx) * width) / 2 + Math.abs(ny) * size * 0.6 + 3;
    const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78].flatMap((t) =>
      [away, -away, away + 5, -away - 5].map((offset): Spot => {
        const x = arrow.from[0] + (arrow.to[0] - arrow.from[0]) * t + nx * offset;
        const y = arrow.from[1] + (arrow.to[1] - arrow.from[1]) * t + ny * offset;
        const box = boxOf(x, y, 'center', width, size);
        const wide = { ...box, left: box.left - 2, right: box.right + 2 };
        const crossed = g.arrows.filter((other) => crosses(wide, other.from, other.to)).length;
        const tight = onRim(box, l.center, g.r) || values.some((value) => overlaps(box, value.box, 12, 4));
        return { x, y, box, cost: 12 * crossed + (tight ? 6 : 0) + (Math.abs(offset) - away) * 0.2 + Math.abs(t - 0.5) * 4 };
      }),
    );
    const inside = ({ box }: Spot) => box.left >= pane.left + 2 && box.right <= pane.right - 2 && box.top >= pane.top + 2 && box.bottom <= pane.bottom - 2;
    return spots.filter((spot) => inside(spot) && !values.some((value) => overlaps(spot.box, value.box, 2, 1))).toSorted((a, b) => a.cost - b.cost);
  };
  const names = g.arrows.flatMap((arrow) => {
    const spots = lengthOf(arrow) < NAMED_FROM ? [] : spotsOf(arrow);
    return spots.length > 0 ? [{ id: arrow.id, spots }] : [];
  });
  for (const [i, spot] of settle(names.map(({ spots }) => spots)).entries()) {
    const { id } = names[i]!;
    if (!placed.some((other) => overlaps(spot.box, other.box, 2, 1))) put(`name-${id}`, NAMES[id][0], spot.x, spot.y, 'center', NAMES[id][1]);
  }
  return placed;
}

/** İki adın yan yana durmasının bedeli: üst üste binemezler, birbirine değecek kadar yakın da durmasınlar. */
const between = (a: Spot, b: Spot): number => (overlaps(a.box, b.box, 2, 1) ? 60 : overlaps(a.box, b.box, 12, 4) ? 6 : 0);

/**
 * Her ada bir yer: adlar sırayla en ucuz yerlerine konur, sonra her ad, öbürleri yerindeyken daha iyi bir yer
 * bulduğu sürece oynar. Sıra sonucu etkilediği için her ad bir kez en başa alınır; en ucuz düzen kalır.
 */
function settle(options: ReadonlyArray<readonly Spot[]>): Spot[] {
  let best: { spots: Spot[]; cost: number } | null = null;
  for (let first = 0; first < options.length; first++) {
    const order = [first, ...options.map((_, i) => i).filter((i) => i !== first)];
    const spots: Spot[] = [];
    const price = (i: number, spot: Spot): number => spots.reduce((sum, other, j) => (j === i ? sum : sum + between(spot, other)), spot.cost);
    for (let round = 0, moved = true; moved && round < 6; round++) {
      moved = false;
      for (const i of order) {
        let [found, cost] = [spots[i], spots[i] ? price(i, spots[i]) : Infinity];
        for (const spot of options[i]!) {
          if (spot.cost >= cost) break;
          const now = price(i, spot);
          if (now < cost) [found, cost, moved] = [spot, now, true];
        }
        spots[i] = found!;
      }
    }
    const cost = spots.reduce((sum, spot, i) => sum + spot.cost + spots.slice(i + 1).reduce((rest, other) => rest + between(spot, other), 0), 0);
    if (!best || cost < best.cost) best = { spots, cost };
  }
  return best?.spots ?? [];
}

/** Kayma açısının yayının yarıçapı: düzlemin ortasındaki oklara değmez. */
export const phiArc = (l: Layout, s: Cutting): number => Math.min(24, Math.hypot(...planeEnd(s)) * l.mm * 0.4);
