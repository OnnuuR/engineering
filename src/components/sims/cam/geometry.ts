import { PHASES, motionIn, type Drive, type Law, type Motion } from '@/lib/physics/cam';
import { BASE, LIFT, driveOf } from '@/lib/sim/cam.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Kam milimetre cinsindendir: merkezi (0, 0), y yukarı artar, açılar saat yönünün tersine
 * büyür; ekrana `toScreen` çevirir. Üç şeridin açı ekseni ortaktır. Bütün ölçekler sabittir, durumla değişmez.
 */
export type Point = readonly [x: number, y: number];
export type StripId = 's' | 'v' | 'a';

/** Şeridin kutusu; `zero` sıfırın yüksekliği, `unit` bir birimin boyu (mm, m/s, m/s²) [px] */
interface Strip {
  x: number;
  y: number;
  w: number;
  h: number;
  zero: number;
  unit: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Kamın merkezi [px] ve ölçek [px/mm] */
  cam: { cx: number; cy: number; scale: number };
  strips: Readonly<Record<StripId, Strip>>;
  /** Şeridin üstündeki ad satırının ve alttaki açı satırının boyu [px] */
  head: number;
  axis: number;
}

export const TOP_RADIUS = BASE + LIFT;
/** Kamın en büyük yarıçapının üstünde izleyicinin yatağına, çevresinde kopan uca kalan yer [mm] */
const ABOVE = 22;
const AROUND = 13;
const TALL = 2 * TOP_RADIUS + ABOVE + AROUND;

/** Yolun, hızın ve ivmenin sıfırdan şeridin kenarına kadar sığan büyüklüğü; en hızlı kamda da eğri içeride kalır. */
const SPAN = { v: 1.1, a: 90 } as const;
/** Yol eğrisinin şeridin altında ve üstünde bıraktığı pay [px] */
const PATH_PAD = 5;
/** Şerit boylarının oranı: yol, hız, ivme */
const SHARE = { s: 46, v: 56, a: 90 } as const;
const SHARES = SHARE.s + SHARE.v + SHARE.a;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const [head, axis, gap] = compact ? [15, 17, 2] : [20, 20, 6];
  const pad = compact ? 0 : 8;
  // Telefonda şeritlerin boyu sabittir, kalan yer kamındır; geniş ekranda şeritler bütün yüksekliği kullanır.
  const curves = compact ? SHARES : height - 2 * pad - 3 * head - 2 * gap - axis;
  const column = compact ? { x: 39, right: 8, top: height - (curves + 3 * head + 2 * gap + axis) } : { x: width * 0.45 + 40, right: 14, top: pad };
  const room = compact ? { w: width, h: column.top } : { w: width * 0.45, h: height };
  const scale = Math.min(room.h / TALL, (room.w / 2 - 4) / (TOP_RADIUS + AROUND));

  let top = column.top;
  const strip = (id: StripId): Strip => {
    const h = (curves * SHARE[id]) / SHARES;
    const y = top + head;
    top = y + h + gap;
    const box = { x: column.x, y, w: width - column.x - column.right, h };
    return id === 's' ? { ...box, zero: y + h - PATH_PAD, unit: (h - 2 * PATH_PAD) / LIFT } : { ...box, zero: y + h / 2, unit: h / 2 / SPAN[id] };
  };
  return {
    width,
    height,
    compact,
    font: compact ? 12 : width >= 760 ? 14 : 13,
    cam: { cx: room.w / 2, cy: (room.h - TALL * scale) / 2 + (ABOVE + TOP_RADIUS) * scale, scale },
    strips: { s: strip('s'), v: strip('v'), a: strip('a') },
    head,
    axis,
  };
}

export const toScreen = ({ cam: { cx, cy, scale } }: Layout, [x, y]: Point): Point => [cx + x * scale, cy - y * scale];
export const polar = (radius: number, angle: number): Point => [radius * Math.cos(angle), radius * Math.sin(angle)];

/**
 * Profilin `camAngle` açısında izleyiciye değen noktasının şimdiki yönü [rad]. İzleyici üsttedir ve kam saat yönünün
 * tersine döner: sırası gelmemiş nokta izleyicinin sağındadır, yani yol eğrisi kama saat yönünde sarılır.
 */
export const directionOf = (camAngle: number, theta: number): number => ((90 - camAngle + theta) * Math.PI) / 180;

/** Bir bölümün kam açıları, iki ucu dahil */
const anglesOf = ({ start, end }: (typeof PHASES)[number], step = 1.5): number[] => {
  const n = Math.round((end - start) / step);
  return Array.from({ length: n + 1 }, (_, i) => start + ((end - start) * i) / n);
};

/** Kamın çevresi [mm]: yarıçap, temel daire ile yolun toplamıdır. */
export function profile(law: Law, theta: number): Point[] {
  const drive = driveOf({ law, speed: 60 });
  return PHASES.flatMap((phase) => anglesOf(phase).map((angle) => polar(BASE + motionIn(phase, drive, angle).s * 1000, directionOf(angle, theta))));
}

export const angleX = ({ x, w }: Strip, angle: number): number => x + (w * angle) / 360;
/** Şeridin biriminde bir değerin yüksekliği; sınırsız değer şeridin kenarında kesilir. */
export const valueY = ({ y, h, zero, unit }: Strip, value: number): number => Math.min(y + h, Math.max(y, zero - value * unit));
/** Hareketin şeritte yazılan birimdeki değeri: yol mm'dir. */
export const inUnit = (motion: Motion, id: StripId): number => (id === 's' ? motion.s * 1000 : motion[id]);

/** Bir turun eğrisi [px]. Bölümler kendi uç değerleriyle dizilir: sıçrama dik bir çizgi olur. */
export const curve = ({ strips }: Layout, id: StripId, drive: Drive): Point[] =>
  PHASES.flatMap((phase) => anglesOf(phase).map((angle): Point => [angleX(strips[id], angle), valueY(strips[id], inUnit(motionIn(phase, drive, angle), id))]));
