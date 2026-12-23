import { temperaturesAlong, solveExchanger, type Arrangement, type Exchanger } from '@/lib/physics/exchanger';
import { AREA_FULL, COLD_IN, HOT_IN, OVERALL_U } from '@/lib/sim/exchanger.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: aynı duvar iki düzende, iki panelde. Panelde üstte sıcaklık çizimi (yatayda alan, düşeyde
 * 20-80 °C), altında aynı yatay ölçekte duvarın iki yanındaki kanallar durur. Ölçek yalnızca tuvalin boyundan ve yazının
 * genişliğinden gelir: duruma göre değişmez, iki panelde aynıdır.
 */
export type Point = readonly [x: number, y: number];
export const KINDS = ['parallel', 'counter'] as const satisfies readonly Arrangement[];

/** Karelerin boyu: 0,2 m² × 10 °C */
export const CELL = { area: 0.2, degrees: 10 } as const;
/** Bir karenin ısısı [kW]: alan × U × fark */
export const CELL_HEAT = (CELL.area * OVERALL_U * CELL.degrees) / 1000;

/** Satırların boyu ve boşluklar [px]; `GUTTER` yan yana duran iki panelin arasıdır */
const EDGE = 7;
const GUTTER = 16;
const HEAD = 28;
const PIPE_GAP = 9;
export const CHANNEL = 14;
const FOOT = 21;
/** Şeridin ok ucu: boyu ve yarı eni [px] */
const TIP = { length: 12, half: 7 } as const;
/** Yazı ile şeridin ucu arası [px]: dik şeridin yarım ok ucu duvarın ucundan `TIP.half` kadar dışarı taşar */
export const LABEL_GAP = 8;
/** Isı oku bundan kısa farkta çizilmez [px]: ucu iki şeridin arasına sığmaz. */
const HEAT_LEAST = 13;

interface Panel {
  left: number;
  right: number;
  /** Başlık satırının ortası */
  header: number;
  /** Çizim: alanın sıfırı, 80 °C ve 20 °C */
  x0: number;
  top: number;
  bottom: number;
  /** Kanalların üst kenarları: üstte sıcak, altta soğuk su; araları duvardır */
  hotChannel: number;
  coldChannel: number;
  /** Alanın ölçü çizgisi ve yazısı */
  measure: number;
}

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** 1 m² ve 1 °C kaç piksel */
  metre: number;
  degree: number;
  panels: Record<Arrangement, Panel>;
}

/** `label`: çıkış sıcaklığı yazısının genişliği [px]. Şeritlerin iki ucunda da ona yer ayrılır. */
export function computeLayout(width: number, height: number, label: number): Layout {
  const stacked = width < COMPACT_STAGE_BELOW;
  const [w, h] = stacked ? [width, height / 2] : [(width - GUTTER) / 2, height];
  const side = EDGE + label + LABEL_GAP;
  const plot = h - HEAD - PIPE_GAP - 2 * CHANNEL - FOOT;
  const panel = (left: number, y: number): Panel => {
    const top = y + HEAD;
    const bottom = top + plot;
    const hotChannel = bottom + PIPE_GAP;
    return { left: left + EDGE, right: left + w - EDGE, header: y + HEAD / 2 - 3, x0: left + side, top, bottom, hotChannel, coldChannel: hotChannel + CHANNEL, measure: hotChannel + 2 * CHANNEL + 11 };
  };
  return {
    width,
    height,
    font: stacked ? 12 : 13,
    // Çok geniş yazıda da çizime yer kalır.
    metre: Math.max(24, w - 2 * side) / AREA_FULL,
    degree: plot / (HOT_IN - COLD_IN),
    panels: { parallel: panel(0, 0), counter: stacked ? panel(0, h) : panel(w + GUTTER, 0) },
  };
}

export const atArea = (l: Layout, kind: Arrangement, area: number): number => l.panels[kind].x0 + area * l.metre;
export const atDegrees = (l: Layout, kind: Arrangement, degrees: number): number => l.panels[kind].bottom - (degrees - COLD_IN) * l.degree;

const SAMPLES = 60;
interface Strips {
  /** Sıcak suyun girdiği uçtan (solda) çıktığı uca (sağda) */
  hot: Point[];
  cold: Point[];
}
export function stripsOf(l: Layout, kind: Arrangement, x: Exchanger): Strips {
  const at = temperaturesAlong(kind, x);
  const places = Array.from({ length: SAMPLES + 1 }, (_, i) => (i / SAMPLES) * x.area);
  const line = (id: 'hot' | 'cold') => places.map((area): Point => [atArea(l, kind, area), atDegrees(l, kind, at(area)[id])]);
  return { hot: line('hot'), cold: line('cold') };
}

/** Şeridin noktaları akış yönünde, girişten çıkışa. Ters akışta soğuk su sağdan sola akar. */
export const downstream = (kind: Arrangement, stream: 'hot' | 'cold', strips: Strips): Point[] =>
  stream === 'cold' && kind === 'counter' ? [...strips.cold].reverse() : strips[stream];

/**
 * Şeridin çıkışındaki yarım ok ucu; ilk köşe çıkıştır, uç şeridin eğimini izler. Sıcağınki şeridin üstünde, soğuğunki
 * altındadır: aynı uçta buluşan iki şeridin uçları birbirini örtmez.
 */
export function outletTip(kind: Arrangement, stream: 'hot' | 'cold', strips: Strips): readonly [Point, Point, Point] {
  const points = downstream(kind, stream, strips);
  const [to, near] = [points.at(-1)!, points.at(-3)!];
  const reach = Math.hypot(to[0] - near[0], to[1] - near[1]);
  const [dx, dy] = [(to[0] - near[0]) / reach, (to[1] - near[1]) / reach];
  const side = (stream === 'hot' ? -1 : 1) * Math.sign(dx);
  const neck: Point = [to[0] - dx * TIP.length, to[1] - dy * TIP.length];
  return [to, [neck[0] - side * dy * TIP.half, neck[1] + side * dx * TIP.half], neck];
}

/** Isı okları: her 0,2 m²'nin ortasında, sıcak şeritten soğuk şeride. Boyu oradaki farktır. */
export function heatArrows(l: Layout, kind: Arrangement, x: Exchanger): Array<readonly [from: Point, to: Point]> {
  const at = temperaturesAlong(kind, x);
  const count = Math.floor(x.area / CELL.area + 1e-9);
  return Array.from({ length: count }, (_, i) => (i + 0.5) * CELL.area).flatMap((area) => {
    const { hot, cold } = at(area);
    const px = atArea(l, kind, area);
    const arrow = [[px, atDegrees(l, kind, hot)], [px, atDegrees(l, kind, cold)]] as const;
    return (hot - cold) * l.degree < HEAT_LEAST ? [] : [arrow];
  });
}

/** Sıcak suyun çıkış sıcaklığı, çıktığı uçtan sıcak suyun girdiği uca */
export function outletLine(l: Layout, kind: Arrangement, x: Exchanger): readonly [Point, Point] {
  const y = atDegrees(l, kind, solveExchanger(kind, x).hotOut);
  return [[atArea(l, kind, x.area), y], [atArea(l, kind, 0), y]];
}

/** Kanaldaki akış oku, girişten çıkışa */
export function channelArrow(l: Layout, kind: Arrangement, stream: 'hot' | 'cold', area: number): readonly [from: Point, to: Point] {
  const p = l.panels[kind];
  const y = (stream === 'hot' ? p.hotChannel : p.coldChannel) + CHANNEL / 2;
  const [left, right] = [atArea(l, kind, 0) + 3, atArea(l, kind, area) - 3];
  return stream === 'cold' && kind === 'counter' ? [[right, y], [left, y]] : [[left, y], [right, y]];
}
