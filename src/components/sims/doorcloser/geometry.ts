import { CLOSED_BAND, RELEASE_ANGLE, angleAt, closingTime, peaksOf, type Door, type Peak } from '@/lib/physics/doorcloser';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstten görünen kapı ve açıklığının zaman grafiği. Kapalı kanat menteşeden sağa uzanır;
 * açıldığı yan yukarıda, öbür yan aşağıdadır. Grafikte de artı açılar yukarıdadır. Telefonda grafik kapının altında,
 * geniş ekranda yanındadır: orada 90°, 0° ve −90° çizgileri kanadın ucuyla aynı yüksekliktedir. Açı ve süre
 * eksenleri sabittir, durumla değişmez.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu [px] */
  font: number;
  hinge: { x: number; y: number };
  /** Kanadın boyu [px] */
  radius: number;
  /** Kapalı kanadın değdiği pervaz ve duvarın bittiği yer [px] */
  jamb: number;
  wallEnd: number;
  /** t = 0'ın yeri, `WINDOW` saniyenin boyu; 0°'nin yeri ve 90°'nin boyu [px] */
  plot: { x: number; w: number; zero: number; half: number };
}

/** Zaman ekseninin boyu [s] */
export const WINDOW = 10;
/** Yelpazenin iki çizgisi arasındaki süre [s]; eğrideki noktalar da aynı anlardadır. */
export const STROBE = 0.5;
/** Duvarın kalınlığı [px] */
export const WALL = 10;
/** Bundan küçük taşma "0°" yazılırdı; kapı çerçevede sayılır, öbür yanın rengini almaz [°]. */
export const VISIBLE_CROSSING = 0.5;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  if (!compact) {
    const [head, foot, x] = [27, 25, 36];
    const radius = (height - head - foot) / 2;
    const wallEnd = x + radius + 86;
    const left = wallEnd + 48;
    return {
      width, height, compact, font, radius, wallEnd,
      hinge: { x, y: head + radius },
      jamb: x + radius + 6,
      plot: { x: left, w: width - left - 20, zero: head + radius, half: radius },
    };
  }
  const [head, between, foot, x] = [24, 6 + font + 10, font + 12, 30];
  const radius = Math.min(0.4 * width, (height - head - between - foot - 2 * 62) / 2);
  const top = head + 2 * radius + between;
  const half = (height - foot - top) / 2;
  return {
    width, height, compact, font, radius,
    hinge: { x, y: head + radius },
    jamb: x + radius + 6,
    wallEnd: width,
    plot: { x: 50, w: width - 50 - 18, zero: top + half, half },
  };
}

export type Pixel = readonly [x: number, y: number];

/** Menteşeden `r` uzakta, `angle` açıklığındaki nokta; artı açı yukarıdadır. */
export function onDoor(l: Layout, angle: number, r = l.radius): Pixel {
  const a = (angle * Math.PI) / 180;
  return [l.hinge.x + r * Math.cos(a), l.hinge.y - r * Math.sin(a)];
}
export const timeX = (l: Layout, t: number): number => l.plot.x + (t / WINDOW) * l.plot.w;
export const angleY = (l: Layout, angle: number): number => l.plot.zero - (angle / RELEASE_ANGLE) * l.plot.half;

export type Side = 'open' | 'other';
export const sideOf = (angle: number): Side => (angle <= -VISIBLE_CROSSING ? 'other' : 'open');

export interface Scene {
  /** Kapının `STROBE` arayla yeri */
  traces: Array<{ t: number; angle: number }>;
  /** Eğrinin aynı yanda kalan parçaları */
  curve: Array<{ side: Side; points: Pixel[] }>;
  /** Aynı ωₙ ile kritik sönümlü kapının eğrisi ve kapanma anı; ζ = 1 iken eğri onun kendisidir (`null`) */
  reference: { points: Pixel[]; closing: number } | null;
  closing: number;
  /** Açık yandaki, zaman ekseninin içindeki tepeler (bırakma anı sayılmaz) */
  peaks: Peak[];
}

const SAMPLES = 800;
const times = Array.from({ length: SAMPLES + 1 }, (_, i) => (i / SAMPLES) * WINDOW);

export function sceneOf(l: Layout, door: Door): Scene {
  const at = (t: number): number => angleAt(door, t);
  const curve: Scene['curve'] = [];
  for (const [i, t] of times.entries()) {
    const side = sideOf(at(t));
    const point: Pixel = [timeX(l, t), angleY(l, at(t))];
    const current = curve.at(-1);
    if (current?.side === side) current.points.push(point);
    // Parçalar ortak noktada birleşir: eğride boşluk kalmaz.
    else curve.push({ side, points: i === 0 ? [point] : [current!.points.at(-1)!, point] });
  }
  const critical = { ...door, zeta: 1 };
  return {
    traces: Array.from({ length: WINDOW / STROBE + 1 }, (_, i) => ({ t: i * STROBE, angle: at(i * STROBE) })),
    curve,
    reference:
      door.zeta === 1
        ? null
        : { points: times.filter((_, i) => i % 4 === 0).map((t) => [timeX(l, t), angleY(l, angleAt(critical, t))] as const), closing: closingTime(critical) },
    closing: closingTime(door),
    peaks: peaksOf(door, WINDOW).filter(({ angle }) => angle > 0),
  };
}

export interface Moment {
  /** Bırakılmadan beri geçen süre [s] */
  t: number;
  /** Kapının açıklığı [°] */
  angle: number;
}
export const momentAt = (door: Door, t: number): Moment => ({ t, angle: angleAt(door, t) });

/** ±5°'lik kapanmış bölge: yelpazede dilim, grafikte şerit */
export const closedWedge = (l: Layout): Pixel[] => [
  [l.hinge.x, l.hinge.y],
  ...Array.from({ length: 11 }, (_, i) => onDoor(l, CLOSED_BAND * (1 - i / 5))),
];
