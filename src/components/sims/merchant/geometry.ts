import { forceCircle, type Cut, type PairKind, type Vec } from '@/lib/physics/merchant';
import { LARGEST, cutOf } from '@/lib/sim/merchant.sim';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf): solda ya da üstte kesme sahnesi, sağda ya da altta Merchant dairesi. İki bölmede de
 * kesme yönü soldur, yani kuvvetlerin yönü iki yerde aynıdır. Uzunluk ve kuvvet ölçekleri yalnızca tuvalin
 * boyundan gelir: çizimdeki her boy modelin sayısıyla orantılıdır.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Kesme sahnesi: bölme, kesici kenarın pikseli ve mm başına piksel */
  scene: Box;
  tip: Point;
  mm: number;
  /** Daire bölmesi: merkez (daire büyüyüp küçülürken yerinde durur) ve N başına piksel */
  pane: Box;
  center: Point;
  force: number;
}

export type Point = readonly [x: number, y: number];
export interface Arrow {
  id: ForceId;
  from: Point;
  to: Point;
}
/** Okun dolu ucu: tepe ve iki kanat; kısa okta uç küçülür. */
export function arrowHead({ from, to }: Arrow): readonly [Point, Point, Point] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const h = Math.min(8, length * 0.6);
  return [to, [to[0] - ux * h - uy * h * 0.5, to[1] - uy * h + ux * h * 0.5], [to[0] - ux * h + uy * h * 0.5, to[1] - uy * h - ux * h * 0.5]];
}
/** Çizilen okun çizgileri: gövde ve dolu ucun üç kenarı */
export function arrowOutline(arrow: Arrow): Array<readonly [Point, Point]> {
  const [top, left, right] = arrowHead(arrow);
  return [[arrow.from, arrow.to], [left, right], [top, left], [top, right]];
}
/** Bileşenler ve bileşke; ad aynı zamanda büyüklüğün kimliğidir. */
export const FORCES = ['cutting', 'thrust', 'shear', 'planeNormal', 'friction', 'normal', 'resultant'] as const;
export type ForceId = (typeof FORCES)[number];

/** Sahnenin tasarım boyu [px, `mm` = 60 iken] */
const DESIGN = { width: 306, height: 203, mm: 60 };
/** Sahnedeki okların N başına boyu [mm]: en büyük kuvvetin oku sahneye sığar. */
const FORCE_MM = 1 / 3400;
const PEAK = cutOf(LARGEST).resultant;
/** Daire bölmesinin üstündeki değer satırı ve altındaki boşluk [px]: en büyük daire ikisinin arasını doldurur. */
const VALUE_ROW = 26;
const FOOT = 6;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const split = compact ? height * 0.45 : width * 0.5;
  const scene: Box = compact ? { left: 0, right: width, top: 0, bottom: split } : { left: 0, right: split, top: 0, bottom: height };
  const pane: Box = compact ? { left: 0, right: width, top: split, bottom: height } : { left: split, right: width, top: 0, bottom: height };
  const [w, h] = [scene.right - scene.left, scene.bottom - scene.top];
  const mm = DESIGN.mm * Math.min(w / DESIGN.width, h / DESIGN.height);
  const room = Math.min(pane.right - pane.left - 20, pane.bottom - pane.top - VALUE_ROW - FOOT);
  return {
    width, height, compact, scene, pane, mm,
    tip: [w - 1.96 * mm, h * 0.62],
    center: [(pane.left + pane.right) / 2, (pane.top + VALUE_ROW + pane.bottom - FOOT) / 2],
    force: room / PEAK,
  };
}

/** Kesici kenardan ölçülen konum [mm; x kesme yönünde, y yukarı] tuvalde: kesme yönü soldur. */
export const onScene = (l: Layout, [x, y]: Vec): Point => [l.tip[0] - x * l.mm, l.tip[1] - y * l.mm];

const at = (from: Vec, dir: Vec, length: number): Vec => [from[0] + dir[0] * length, from[1] + dir[1] * length];

export interface Cutting {
  cut: Cut;
  /** Talaş açısı [rad] ve kesilmemiş kalınlık [mm] */
  rake: number;
  depth: number;
}

/** Takım yüzünün yukarı yönü ve ondan talaşa bakan dik yön */
const faceUp = (rake: number): Vec => [-Math.sin(rake), Math.cos(rake)];
const faceOut = (rake: number): Vec => [Math.cos(rake), Math.sin(rake)];
export const planeEnd = ({ cut }: Cutting): Vec => [cut.plane * Math.cos(cut.phi), cut.plane * Math.sin(cut.phi)];
const planeMiddle = (c: Cutting): Vec => [planeEnd(c)[0] / 2, planeEnd(c)[1] / 2];

/**
 * R'nin takım yüzünde tuttuğu yer, kesici kenardan yüz boyunca [mm]. Talaşa takımdan ve kayma düzleminden etkiyen
 * iki kuvvet eşit ve zıttır; talaş dönmediği için aynı doğru üstündedirler. Düzlemdeki, düzlemin ortasındadır.
 */
export function contactDistance(c: Cutting): number {
  const [x, y] = planeMiddle(c);
  const slope = c.cut.thrust / c.cut.cutting;
  return (y + x * slope) / (Math.cos(c.rake) - Math.sin(c.rake) * slope);
}

/** Talaşın iç yüzünün kıvrılma yarıçapı ve kıvrıldığı açı [mm, rad] */
const CURL = 0.3;
const TURN = 2.3;
const LAMELLA = 0.13;

/**
 * Talaş: takım yüzü boyunca `s`, yüzden dışarı `n` (0 ile t_c arası). Bir süre yüz boyunca düz gider, sonra
 * takımdan uzağa kıvrılır; kalınlığı her yerde t_c'dir.
 */
function chipAt(c: Cutting, straight: number, s: number, n: number): Vec {
  const [d, m] = [faceUp(c.rake), faceOut(c.rake)];
  if (s <= straight) return at([d[0] * s, d[1] * s], m, n);
  const outer = c.cut.chip + CURL;
  const center = at([d[0] * straight, d[1] * straight], m, outer);
  const turn = (s - straight) / (CURL + c.cut.chip / 2);
  return at(at(center, m, -(outer - n) * Math.cos(turn)), d, (outer - n) * Math.sin(turn));
}

/** Talaşın çevresi ve dilimler: her dilim çizgisi kayma düzleminden doğar ve talaşla birlikte taşınır. */
export function chipShape(c: Cutting): { outline: Vec[]; lamellae: Vec[][] } {
  const skew = c.cut.plane * Math.sin(c.cut.phi - c.rake);
  const straight = Math.max(skew, contactDistance(c)) + 0.1;
  const end = straight + TURN * (CURL + c.cut.chip / 2);
  const slice = (s: number, steps = 6): Vec[] => Array.from({ length: steps + 1 }, (_, i) => chipAt(c, straight, s + (skew * i) / steps, (c.cut.chip * i) / steps));
  const STEPS = 28;
  const side = (from: number, n: number) => Array.from({ length: STEPS + 1 }, (_, i) => chipAt(c, straight, from + (end * i) / STEPS, n));
  const lamellae: Vec[][] = [];
  for (let s = LAMELLA; s < end; s += LAMELLA) lamellae.push(slice(s));
  return { outline: [...side(0, 0), ...slice(end), ...side(skew, c.cut.chip).toReversed()], lamellae };
}

/** Takımın sahnedeki boyu ve sapındaki okların tuttuğu yer [mm] */
export const TOOL_TOP = 1.54;
const TOOL_BACK = -1.9;
const SHANK: Vec = [-1.7, 1.3];

/** Takım: kesici kenar, takım yüzü, sap ve boşluk yüzü (iş parçasıyla 5°). */
export const toolShape = (rake: number): Vec[] => [
  [0, 0],
  [-Math.tan(rake) * TOOL_TOP, TOOL_TOP],
  [TOOL_BACK, TOOL_TOP],
  [TOOL_BACK, -TOOL_BACK * Math.tan((5 * Math.PI) / 180)],
];

/** Sahnedeki okların tuttuğu yerler: F_c ve F_t takımın sapında, F_s ve F_n kayma düzleminin ortasında, F, N ve R takım yüzünde. */
export function sceneArrows(l: Layout, c: Cutting): Arrow[] {
  const { cut, rake } = c;
  const [d, m] = [faceUp(rake), faceOut(rake)];
  const arrow = (id: ForceId, from: Vec, dir: Vec, force: number): Arrow => ({ id, from: onScene(l, from), to: onScene(l, at(from, dir, force * FORCE_MM)) });
  const middle = planeMiddle(c);
  const contact = at([0, 0], d, contactDistance(c));
  const along: Vec = [Math.cos(cut.phi), Math.sin(cut.phi)];
  return [
    arrow('cutting', SHANK, [1, 0], cut.cutting),
    arrow('thrust', SHANK, [0, -1], cut.thrust),
    arrow('shear', middle, along, cut.shear),
    arrow('planeNormal', middle, [along[1], -along[0]], cut.planeNormal),
    arrow('normal', contact, m, cut.normal),
    // Sürtünme talaşı yüz boyunca aşağı, akışına karşı çeker.
    arrow('friction', contact, [-d[0], -d[1]], cut.friction),
    arrow('resultant', contact, [cut.cutting / cut.resultant, -cut.thrust / cut.resultant], cut.resultant),
  ];
}

export interface CircleGeometry {
  r: number;
  /** R'nin kuyruğu ve ucu */
  tail: Point;
  tip: Point;
  corners: Readonly<Record<PairKind, Point>>;
  arrows: Arrow[];
}

export const PAIR_FORCES: Readonly<Record<PairKind, readonly [ForceId, ForceId]>> = {
  tool: ['cutting', 'thrust'],
  plane: ['shear', 'planeNormal'],
  face: ['friction', 'normal'],
};

export function circleGeometry(l: Layout, { cut, rake }: Cutting): CircleGeometry {
  const { tip: end, center, radius, corners: at } = forceCircle(cut, rake);
  const place = ([x, y]: Vec): Point => [l.center[0] - (x - center[0]) * l.force, l.center[1] - (y - center[1]) * l.force];
  const [tail, tip] = [place([0, 0]), place(end)];
  const corners = { tool: place(at.tool), plane: place(at.plane), face: place(at.face) };
  const pairs = (Object.keys(PAIR_FORCES) as PairKind[]).flatMap((kind): Arrow[] => {
    const [first, second] = PAIR_FORCES[kind];
    return [{ id: first, from: tail, to: corners[kind] }, { id: second, from: corners[kind], to: tip }];
  });
  return { r: radius * l.force, tail, tip, corners, arrows: [...pairs, { id: 'resultant', from: tail, to: tip }] };
}
