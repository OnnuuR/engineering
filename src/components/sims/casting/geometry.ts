import { SHRINKAGE, SIDE, cylinder, cylinderShell, plate as slab, plateShell, type Cavity } from '@/lib/physics/casting';
import type { Box } from '../shared/canvas';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin yerleşimi (saf). Kum kalıpta düşey kesit: altta levha, üstünde kısa boyun ve besleyici; altında ya da yanında
 * iki katılaşma süresinin çubukları. Ölçek yalnızca tuvalin boyundan gelir: santimetre ve dakika her durumda aynı pikseldir.
 */
export type Point = readonly [x: number, y: number];
export type Piece = 'plate' | 'riser';

/** En yüksek döküm [cm]: 5 cm levha, boyun ve 12 cm besleyici */
export const NECK = 1;
const TALLEST = 5 + NECK + 12;
/** Boynun eni, besleyicinin çapının bu kadarıdır; hesaba girmez. */
const NECK_WIDTH = 0.5;
/** Kumun payları [px]: en yüksek besleyicinin üstünde ad satırı, levhanın altında ad satırı, yanlar */
const ABOVE = 22;
const BELOW = 20;
const ASIDE = 4;
/** Bu genişlikten sonra çubuklar kesitin altında değil yanındadır. */
const BESIDE_FROM = 760;
/** Çubukların süresi [dk]: kaydırıcının sonu */
const LAST_MINUTE = 12;

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Santimetre başına piksel */
  scale: number;
  /** Dökümün orta çizgisi ve levhanın tabanı */
  axis: number;
  floor: number;
  /** Kum kalıp */
  mould: Box;
  bars: {
    left: number;
    right: number;
    /** Dakika başına piksel */
    minute: number;
    /** Çubuğun boyu; her parçada başlık satırının ortası ve çubuğun üstü */
    thick: number;
    riser: { caption: number; top: number };
    plate: { caption: number; top: number };
    /** Eksen çizgisi, sayıları ve (yalnızca yandayken) bölümün adı */
    axis: number;
    ticks: number;
    title: number | null;
  };
}

export function computeLayout(width: number, height: number): Layout {
  const beside = width >= BESIDE_FROM;
  const below = 82;
  const sand = beside ? height : height - below;
  const scale = Math.min((sand - ABOVE - BELOW) / TALLEST, ((beside ? width - 340 : width) - 2 * ASIDE) / SIDE);
  const mould = { left: 0, top: 0, right: beside ? SIDE * scale + 28 : width, bottom: sand };
  const left = beside ? mould.right + 26 : 10;
  const right = width - (beside ? 26 : 12);
  const at = beside ? (height - 190) / 2 : sand;
  const rows = beside
    ? { thick: 18, riser: { caption: at + 44, top: at + 55 }, plate: { caption: at + 100, top: at + 111 }, axis: at + 141, ticks: at + 155, title: at + 10 }
    : { thick: 10, riser: { caption: at + 12, top: at + 20 }, plate: { caption: at + 42, top: at + 50 }, axis: at + 64, ticks: at + 74, title: null };
  return {
    width,
    height,
    font: width < COMPACT_STAGE_BELOW ? 12 : 13,
    scale,
    axis: (mould.left + mould.right) / 2,
    floor: sand - BELOW,
    mould,
    bars: { left, right, minute: (right - left) / LAST_MINUTE, ...rows },
  };
}

export const minuteX = (l: Layout, minutes: number): number => l.bars.left + minutes * l.bars.minute;

/** Dökümün ya da içindeki sıvının parçaları; olmayan parça `null`dır. */
export interface Metal {
  plate: Box | null;
  neck: Box | null;
  riser: Box | null;
}

/** Bütün döküm: levha, boyun ve (varsa) besleyici */
export function castingOf(l: Layout, t: number, d: number): { plate: Box; neck: Box | null; riser: Box | null } {
  const box = (half: number, bottom: number, top: number): Box => ({
    left: l.axis - half * l.scale,
    right: l.axis + half * l.scale,
    top: l.floor - top * l.scale,
    bottom: l.floor - bottom * l.scale,
  });
  return {
    plate: box(SIDE / 2, 0, t),
    neck: d > 0 ? box((NECK_WIDTH * d) / 2, t, t + NECK) : null,
    riser: d > 0 ? box(d / 2, t + NECK, t + NECK + d) : null,
  };
}

export interface SolidState {
  t: number;
  d: number;
  /** Katı payları (0-1) */
  solid: Record<Piece, number>;
}

/**
 * Kabuğun içinde kalan sıvı. Kabuk her parçada bütün yüzeylerden aynı kalınlıkta yürür. Boyundaki yol, iki parçadan biri
 * bütünüyle katılaşınca kapanır: katı payları büyük olanınkini izler.
 */
export function liquidOf(l: Layout, { t, d, solid }: SolidState): Metal {
  const whole = castingOf(l, t, d);
  const inside = (box: Box | null, shell: number, fraction: number): Box | null => {
    if (!box || fraction >= 1) return null;
    const by = shell * l.scale;
    return { left: box.left + by, right: box.right - by, top: box.top + by, bottom: box.bottom - by };
  };
  const plate = inside(whole.plate, plateShell(t, solid.plate), solid.plate);
  const riser = inside(whole.riser, cylinderShell(d, solid.riser), solid.riser);
  if (!whole.neck || !plate || !riser) return { plate, neck: null, riser };
  const half = ((whole.neck.right - whole.neck.left) / 2) * (1 - Math.max(solid.plate, solid.riser));
  return { plate, neck: { left: l.axis - half, right: l.axis + half, top: riser.bottom, bottom: plate.top }, riser };
}

/** Metalin dış çizgisi: boyunla bağlı parçalar tek çokgendir, bağlı olmayanlar ayrı ayrıdır. */
export function outlines({ plate, neck, riser }: Metal): Point[][] {
  const corners = (b: Box): Point[] => [[b.left, b.bottom], [b.right, b.bottom], [b.right, b.top], [b.left, b.top]];
  if (!plate || !neck || !riser) return [plate, riser].filter((box) => box !== null).map(corners);
  return [
    [
      [plate.left, plate.bottom], [plate.right, plate.bottom], [plate.right, plate.top], [neck.right, plate.top],
      [neck.right, riser.bottom], [riser.right, riser.bottom], [riser.right, riser.top], [riser.left, riser.top],
      [riser.left, riser.bottom], [neck.left, riser.bottom], [neck.left, plate.top], [plate.left, plate.top],
    ],
  ];
}

export interface Hollow {
  piece: Piece;
  /** Modül oranı 1 ile 1,2 arasındayken yer kesin değildir: iki parçada da kesik çizgiyle çizilir. */
  sure: boolean;
  x: number;
  y: number;
  /** Yarı eksenler [px] */
  rx: number;
  ry: number;
}

/**
 * Çekme boşluğu: bütün metal katılaşınca, son sıvının kaldığı parçanın ortasında. Hangi parçada olduğu modeldendir; boyu ve
 * biçimi temsilîdir. Boy, elipsoit sayılınca eksilen hacmin tamamını verir (levhada yalnızca levhanınki, besleyicide
 * ikisininki): yetersiz besleyicinin katılaşana kadar levhaya verdiği sıvı düşülmez.
 */
export function hollowsOf(l: Layout, { t, d, place, done }: { t: number; d: number; place: Cavity; done: boolean }): Hollow[] {
  if (!done) return [];
  const { plate, riser } = castingOf(l, t, d);
  const lost = (volume: number) => (6 * SHRINKAGE * volume) / Math.PI;
  const own = slab(t).volume;
  const sure = place !== 'unsure';
  const found: Hollow[] = [];
  if (place !== 'riser') {
    // Yüksekliği levhanın yarısı; eni hacimden çıkar.
    const wide = Math.sqrt(lost(own) / (t / 2));
    found.push({ piece: 'plate', sure, x: l.axis, y: (plate.top + plate.bottom) / 2, rx: (wide / 2) * l.scale, ry: (t / 4) * l.scale });
  }
  if (place !== 'plate' && riser) {
    const r = (Math.cbrt(lost(own + cylinder(d).volume)) / 2) * l.scale;
    found.push({ piece: 'riser', sure, x: l.axis, y: (riser.top + riser.bottom) / 2, rx: r, ry: r });
  }
  return found;
}

/** Boşluğun pürüzlü kenarı: elipsin çevresinde küçük, hep aynı dalgalar */
export function ragged({ x, y, rx, ry }: Hollow): Point[] {
  return Array.from({ length: 32 }, (_, i): Point => {
    const angle = (2 * Math.PI * i) / 32;
    const r = 1 + 0.07 * Math.sin(3 * angle + 0.6) + 0.05 * Math.sin(5 * angle + 2);
    return [x + rx * r * Math.cos(angle), y + ry * r * Math.sin(angle)];
  });
}

/** Kesim: sağlam dökümde besleyici boynundan ayrılır. */
export function cutOf(l: Layout, { t, d, place, done }: { t: number; d: number; place: Cavity; done: boolean }): [Point, Point] | null {
  if (!done || place !== 'riser') return null;
  const y = l.floor - (t + NECK / 2) * l.scale;
  const half = (d / 2) * l.scale + 4;
  return [[l.axis - half, y], [l.axis + half, y]];
}
