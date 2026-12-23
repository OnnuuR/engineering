import { EXPOSURE, WHEEL_RADIUS, centerDepth, placeAfter, spokePoint, velocityAt, type Vec } from '@/lib/physics/instantcenter';
import type { InstantcenterParams } from '@/lib/sim/instantcenter.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: yandan görünen teker, pozun ortasındaki yerinde. Ölçekler yalnızca kutunun boyuna bağlıdır:
 * `metre` [px/m] uzunlukların, `speed` [px/(m/s)] okların ölçeğidir; 10 m/s'lik ok tekerin yarıçapı kadardır.
 * Fizikte y yukarıdır; ekrana `toScreen` çevirir.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  hub: Vec;
  radius: number;
  metre: number;
  speed: number;
  /** Yolun ve çizimin en alt sınırının (altında yalnızca yazı vardır) yüksekliği */
  road: number;
  floor: number;
  /** Durum yazısının iki parçası ve dört süratin yeri: üst, göbek, P, alt */
  status: readonly [Vec, Vec];
  speeds: readonly [Vec, Vec, Vec, Vec];
}

/** Tel sayısı ve ilk telin tepeden açısı [°]: bir tel değme noktasının hemen yanına düşer, düşey ışının altında kalmaz. */
export const SPOKES = 16;
const FIRST_SPOKE = 5;
/** Tellerin göbekten başladığı yer [m] */
const HUB_RADIUS = 0.04;
/**
 * Pozun çizilen anı sayısı: iki uç da içindedir. En uzun izde bile iki an arası telin kalınlığından azdır. Saydam
 * çizgiler üst üste binerken 8 bitlik yuvarlama renk kaydırır (41 anda yeşile); 45 anda tellerin izi renksiz kalır.
 */
const INSTANTS = 45;

/** Ok ucunun göbekten en uzak yeri, yarıçap cinsinden: P'nin 8 m/s'lik dönme hızı yarıçapa diktir (√(1 + 0,8²)). */
const REACH = Math.hypot(1, 0.8);
/** Göbeğin 1-6 m/s'lik hızı ok uçlarını sağa 0,1-0,6 yarıçap kaydırır: solda ve sağda gereken yer. */
const [LEFT, RIGHT] = [REACH - 0.1, REACH + 0.6];
/** Geniş ekranda sağdaki sürat sütunu, soluyla birlikte [px] */
const COLUMN = { gap: 18, width: 180 } as const;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? (width < 300 ? 11 : 12) : 14;
  const line = font + 5;
  const pad = 4 + font / 2;
  // Telefonda iki satır üstte, iki satır altta; geniş ekranda tek satır üstte, süratler sağda.
  const top = compact ? pad + line + font / 2 + 4 : pad + font + 8;
  const bottom = compact ? pad + line + font / 2 + 2 : 8;
  const room = width - 8 - (compact ? 0 : COLUMN.width);
  const radius = Math.min((height - top - bottom) / (2 * REACH), room / (LEFT + RIGHT));
  const hub: Vec = [4 + LEFT * radius + (room - (LEFT + RIGHT) * radius) / 2, (top + height - bottom) / 2];
  const [first, second] = [height - pad - line, height - pad];
  const side = hub[0] + RIGHT * radius + COLUMN.gap;
  return {
    width,
    height,
    compact,
    font,
    hub,
    radius,
    metre: radius / WHEEL_RADIUS,
    speed: radius / 10,
    road: hub[1] + radius,
    floor: height - bottom,
    status: compact
      ? [
          [10, pad + 2],
          [10, pad + 2 + line],
        ]
      : [
          [16, pad + 6],
          [16 + 16.5 * font, pad + 6],
        ],
    speeds: compact
      ? [
          [10, first],
          [width / 2 + 4, first],
          [width / 2 + 4, second],
          [10, second],
        ]
      : [
          [side, hub[1] - 48],
          [side, hub[1] - 16],
          [side, hub[1] + 16],
          [side, hub[1] + 48],
        ],
  };
}

export const toScreen = (l: Layout, [x, y]: Vec): Vec => [l.hub[0] + x * l.metre, l.hub[1] - y * l.metre];

/** Pozun çizilen anlarından biri: göbeğin yeri ve her telin iki ucu [px] */
export interface Instant {
  hub: Vec;
  spokes: ReadonlyArray<readonly [inner: Vec, tip: Vec]>;
}

/** Poz boyunca tekerin eşit aralıklı yerleri. Makine yerde durur: teker hem ilerler hem döner. */
export function exposureOf(l: Layout, { omega, v }: Pick<InstantcenterParams, 'omega' | 'v'>): Instant[] {
  return Array.from({ length: INSTANTS }, (_, i) => momentOf(l, { omega, v }, EXPOSURE * (i / (INSTANTS - 1) - 0.5)));
}

/** Tekerin tek bir andaki yeri; `t` pozun ortasından ölçülür. */
export function momentOf(l: Layout, { omega, v }: Pick<InstantcenterParams, 'omega' | 'v'>, t: number): Instant {
  const at = (angle: number, radius: number) => toScreen(l, placeAfter(spokePoint(angle, radius), v, omega, t));
  return {
    hub: toScreen(l, placeAfter([0, 0], v, omega, t)),
    spokes: Array.from({ length: SPOKES }, (_, i) => {
      const angle = FIRST_SPOKE + (360 / SPOKES) * i;
      return [at(angle, HUB_RADIUS), at(angle, WHEEL_RADIUS)] as const;
    }),
  };
}

export interface Segment {
  from: Vec;
  to: Vec;
}

/**
 * Dönme yönünün oku: tekerin sol altında, saat yönünde bir yay. Çemberin izi göbekten en çok 1,12 yarıçapa uzanır
 * (6 m/s'de), yay onun dışındadır. Açılar tepeden, dönme yönünde [°].
 */
const SPIN = { from: 222, step: 4, points: 8, share: 1.15 } as const;

export interface Pose {
  p: Vec;
  /** Yere göre hız okları: üst, göbek, alt ve P */
  arrows: { top: Segment; hub: Segment; bottom: Segment; p: Segment };
  /** C'nin yeri; teker dönmüyorsa ya da C çizimin altında kalıyorsa null */
  center: Vec | null;
  /** C var, ama çizimin altında */
  below: boolean;
  /** Hıza dik doğrular: düşey çap boyunca ve P'den C'ye. C çizimde yoksa çizimin alt sınırında kesilirler. */
  normals: readonly [Segment, Segment];
  /** Düşey çaptaki okların uçlarını birleştiren doğru: C çizimdeyse ondan geçer. */
  profile: Segment;
  /** Dönme yönünün yayı, başından ucuna; teker dönmüyorsa boş */
  spin: readonly Vec[];
}

export function poseOf(l: Layout, { omega, v, phi }: InstantcenterParams): Pose {
  const arrow = (at: Vec): Segment => {
    const [from, [vx, vy]] = [toScreen(l, at), velocityAt(at, v, omega)];
    return { from, to: [from[0] + vx * l.speed, from[1] - vy * l.speed] };
  };
  const arrows = { top: arrow([0, WHEEL_RADIUS]), hub: arrow([0, 0]), bottom: arrow([0, -WHEEL_RADIUS]), p: arrow(spokePoint(phi)) };
  const y = l.hub[1] + centerDepth(v, omega) * l.metre;
  const center: Vec | null = y <= l.floor - 6 ? [l.hub[0], y] : null;
  const p = arrows.p.from;
  // C çizimde değilse doğrular çizimin alt sınırında kesilir (C ondan birkaç piksel yukarıdaysa onda).
  const end = Math.min(y, l.floor);
  const exit = omega === 0 ? p[0] : p[0] + ((l.hub[0] - p[0]) * (end - p[1])) / (y - p[1]);
  const low = center && center[1] > l.road ? center : arrows.bottom.to;
  return {
    p,
    arrows,
    center,
    below: center === null && omega > 0,
    normals: [
      { from: arrows.top.from, to: center ? [l.hub[0], Math.max(center[1], l.road)] : [l.hub[0], end] },
      { from: p, to: center ?? [exit, end] },
    ],
    profile: { from: arrows.top.to, to: low },
    spin: omega === 0 ? [] : Array.from({ length: SPIN.points }, (_, i) => toScreen(l, spokePoint(SPIN.from + i * SPIN.step, SPIN.share * WHEEL_RADIUS))),
  };
}

export const lengthOf = ({ from, to }: Segment): number => Math.hypot(to[0] - from[0], to[1] - from[1]);
