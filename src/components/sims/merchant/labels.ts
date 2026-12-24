import { overlaps, type Box, type Measure } from '../shared/canvas';
import { TOOL_TOP, arrowOutline, chipShape, circleGeometry, onScene, planeEnd, type Arrow, type Cutting, type ForceId, type Layout, type Point } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf). Değerler bölmelerin köşelerinde sabittir. Kuvvetlerin adları dairede kendi
 * oklarının yanına, orada yer yoksa dairenin dışına konur. Ad hiçbir oka binmez ve en yakın olduğu ok kendi okudur;
 * oku çok kısa olan ya da yer bulamayan ad yazılmaz (renk anahtarı ve tablo onu yine söyler).
 */
export interface SceneState extends Cutting {
  /** Kapı kapalı: kuvvetler, daire ve bulunan değerler (kapının cevabı) çizilmez. */
  locked: boolean;
  /** Tuvale yazılan değerler */
  phi: string;
  chip: string;
  cutting: string;
  resultant: string;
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
  cutting: ['F_c', 'tool'],
  thrust: ['F_t', 'tool'],
  shear: ['F_s', 'plane'],
  planeNormal: ['F_n', 'plane'],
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

/** Doğru parçası kutudan geçiyor mu: kutunun kenarları da parçanın doğrultusu da ikisini ayırmıyorsa geçer. */
export function crosses({ left, right, top, bottom }: Box, [ax, ay]: Point, [bx, by]: Point): boolean {
  if (Math.max(ax, bx) <= left || Math.min(ax, bx) >= right || Math.max(ay, by) <= top || Math.min(ay, by) >= bottom) return false;
  const side = (x: number, y: number): number => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const sides = [side(left, top), side(right, top), side(left, bottom), side(right, bottom)];
  return Math.min(...sides) < 0 && Math.max(...sides) > 0;
}

/** Noktanın kutuya uzaklığı; içerideyse 0 */
const offBox = (box: Box, [x, y]: Point): number => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));

/** Kutunun, içinden geçmeyen okun gövdesine uzaklığı: köşelerin gövdeye, gövdenin uçlarının kutuya uzaklığından en küçüğü */
function gapTo(box: Box, { from, to }: Arrow): number {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const corner = (x: number, y: number): number => {
    const t = Math.min(1, Math.max(0, ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - from[0] - dx * t, y - from[1] - dy * t);
  };
  return Math.min(offBox(box, from), offBox(box, to), corner(box.left, box.top), corner(box.right, box.top), corner(box.left, box.bottom), corner(box.right, box.bottom));
}

/** Kutu, dairenin çizgisine biniyor mu? */
export function onRim(box: Box, [cx, cy]: Point, r: number): boolean {
  const far = Math.hypot(Math.max(cx - box.left, box.right - cx), Math.max(cy - box.top, box.bottom - cy));
  return offBox(box, [cx, cy]) < r && far > r;
}

interface Spot {
  x: number;
  y: number;
  box: Box;
  /** Çembere binmenin, oktan ve okun ortasından uzaklığın bedeli */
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
  const lines = g.arrows.flatMap(arrowOutline);
  /** Bir adın yazılabileceği yerler, en ucuzundan başlayarak: okunun iki yanı, sonra dairenin dışı */
  const spotsOf = (arrow: Arrow): Spot[] => {
    const { id, from, to } = arrow;
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const [name, tone] = NAMES[id];
    const width = measure(name, size, 400);
    const spots: Spot[] = [];
    /** Oka binen ya da başka okun adı sanılacak yer eklenmez: en yakın ok kendi oku, aynı renkli eşi ondan belirgin uzak olmalıdır. */
    const add = (t: number, x: number, y: number, extra: number): void => {
      const box = boxOf(x, y, 'center', width, size);
      if (box.left < pane.left + 2 || box.right > pane.right - 2 || box.top < pane.top + 2 || box.bottom > pane.bottom - 2) return;
      const halo = { ...box, left: box.left - 2, right: box.right + 2 };
      if (values.some((value) => overlaps(box, value.box, 2, 1)) || lines.some(([a, b]) => crosses(halo, a, b))) return;
      const own = gapTo(box, arrow);
      if (g.arrows.some((other) => other.id !== id && gapTo(box, other) < own + (NAMES[other.id][1] === tone ? 2 : -0.5))) return;
      const tight = onRim(box, l.center, g.r) || values.some((value) => overlaps(box, value.box, 12, 4));
      spots.push({ x, y, box, cost: extra + (tight ? 6 : 0) + Math.abs(t - 0.5) * 4 });
    };
    /** Kutu, birim yöndeki çizgiden 3 px uzak kalsın diye ortasının gideceği yol */
    const reach = (ux: number, uy: number): number => (Math.abs(ux) * width) / 2 + Math.abs(uy) * size * 0.6 + 3;
    const length = lengthOf(arrow);
    const [nx, ny] = [-dy / length, dx / length];
    for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
      for (const side of [1, -1]) {
        for (const extra of [0, 5]) {
          const offset = side * (reach(nx, ny) + extra);
          add(t, from[0] + dx * t + nx * offset, from[1] + dy * t + ny * offset, extra * 0.2);
        }
      }
    }
    // Oklar dairenin kirişleridir: çemberin dışında hiçbiri yoktur.
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95]) {
      const [x, y] = [from[0] + dx * t - l.center[0], from[1] + dy * t - l.center[1]];
      const depth = Math.hypot(x, y);
      if (depth < 1) continue;
      const out = (g.r + reach(x / depth, y / depth)) / depth;
      add(t, l.center[0] + x * out, l.center[1] + y * out, 8 + (g.r - depth) * 0.2);
    }
    return spots.toSorted((a, b) => a.cost - b.cost);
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
