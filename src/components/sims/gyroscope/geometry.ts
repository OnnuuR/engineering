import { angularMomentum, axleAt, scale, weightMoment, WHEEL_INERTIA, WHEEL_RADIUS, type Vec3 } from '@/lib/physics/gyroscope';
import { GYROSCOPE_D_RANGE, GYROSCOPE_OMEGA_RANGE, signedRate, type GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import { COMPACT_STAGE_BELOW } from '../stage';
import type { Phase } from './loop';

/**
 * Sahnenin saf yerleşimi: yandan bakış (direk, mil, teker) ve üstten bakış (saat kadranı). İki bakışta tek bir ok
 * ölçeği ve tek bir uzunluk ölçeği vardır, durumla değişmezler. Dilimin yayı = moment × 1 s, ibre = açısal momentum:
 * dilimin açısı ikisinin oranıdır (Ω = M/H).
 */
export type Point = readonly [x: number, y: number];

export interface Arrow {
  from: Point;
  to: Point;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Yandan bakış: kutusu, mafsalın yeri ve direğin bastığı zemin [px] */
  side: { box: Rect; x: number; y: number; floor: number };
  /** Üstten bakış: kutusu ve mafsalın yeri [px] */
  dial: { box: Rect; x: number; y: number };
  /** Uzunluk ölçeği [px/m] ve açısal momentum oku ölçeği [px/(kg·m²/s)]: iki bakışta aynı */
  length: number;
  arrow: number;
}

const H_MAX = WHEEL_INERTIA * GYROSCOPE_OMEGA_RANGE.max;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  if (compact) {
    // Tekerin çemberinin yarıçapı [px]
    const rim = Math.min(62, Math.max(40, width * 0.165));
    const h = Math.round(2 * rim + 30);
    const radius = Math.min(width / 2 - 30, (height - h) / 2 - 24);
    return {
      width,
      height,
      compact,
      font: 12,
      side: { box: { x: 0, y: 0, w: width, h }, x: width / 2, y: rim + 9, floor: 2 * rim + 20 },
      dial: { box: { x: 0, y: h, w: width, h: height - h }, x: width / 2, y: h + (height - h) / 2 },
      length: rim / WHEEL_RADIUS,
      arrow: radius / H_MAX,
    };
  }
  const w = width / 2;
  const radius = Math.min(w / 2 - 26, height / 2 - 26);
  return {
    width,
    height,
    compact,
    font: width < 640 ? 12 : 13,
    side: { box: { x: 0, y: 0, w, h: height }, x: w / 2, y: height * 0.44, floor: height - 36 },
    dial: { box: { x: w, y: 0, w, h: height }, x: w * 1.5, y: height / 2 },
    length: (radius * 0.48) / WHEEL_RADIUS,
    arrow: radius / H_MAX,
  };
}

/** Tekerin yandan bakışta mafsaldan yana en çok uzandığı yer [px], her uzaklıkta ve dolanmanın her anında */
export const sideReach = (l: Layout): number => Math.hypot(GYROSCOPE_D_RANGE.max, WHEEL_RADIUS) * l.length;

/**
 * Yandan bakan göz üstten bakışta aşağıda, biraz sağdadır: teker sağdayken dış yüzü de görünür. Göz mafsalla aynı
 * yüksekliktedir; yatay mil bu yüzden her anda yatay çizilir.
 */
const VIEW = (22 * Math.PI) / 180;
const project = (l: Layout, [x, y, z]: Vec3, px: number): Point => [
  l.side.x + (x * Math.cos(VIEW) + y * Math.sin(VIEW)) * px,
  l.side.y - z * px,
];
/** Noktanın mafsaldan ne kadar geride olduğu; eksi ise direğin önündedir. */
const depth = ([x, y]: Vec3): number => y * Math.cos(VIEW) - x * Math.sin(VIEW);

/** Milin tekerden sonraki boştaki ucu [m] */
const FREE_END = 0.03;
const SEGMENTS = 48;
const SPOKES = 8;
/** Dönme yönü yayı, çemberin yarıçapı cinsinden ve çember üstündeki açısı: teker sağdayken direkten uzak yanında */
const SPIN_ARC = { radius: 0.74, from: -Math.PI / 3, to: Math.PI / 3 };

export interface SideScene {
  /** Çember ve teller; direğin arkasında ve önünde kalan parçalar ayrı */
  rim: { behind: Point[][]; front: Point[][] };
  spokes: { behind: Point[][]; front: Point[][] };
  /** Mafsaldan milin boştaki ucuna */
  axle: Arrow;
  hub: Point;
  /** Tekerin kendi dönme yönü: son noktası okun ucudur */
  spin: Point[];
  weight: Arrow;
  support: Arrow;
  momentum: Arrow;
}

export function sideScene(l: Layout, params: GyroscopeParams, phase: Phase): SideScene {
  const axle = axleAt(phase.turn);
  const across = axleAt(phase.turn + Math.PI / 2);
  /** Çemberin noktası; açı, milin boştaki ucundan bakınca saat yönünün tersine artar. */
  const onWheel = (angle: number, radius = WHEEL_RADIUS): Vec3 => [
    axle[0] * params.d + across[0] * radius * Math.cos(angle),
    axle[1] * params.d + across[1] * radius * Math.cos(angle),
    radius * Math.sin(angle),
  ];
  const rim: SideScene['rim'] = { behind: [], front: [] };
  let last: 'behind' | 'front' | null = null;
  for (let i = 0; i < SEGMENTS; i++) {
    const [a, b] = [(2 * Math.PI * i) / SEGMENTS, (2 * Math.PI * (i + 1)) / SEGMENTS];
    const side = depth(onWheel((a + b) / 2)) > 0 ? 'behind' : 'front';
    if (side !== last) rim[side].push([project(l, onWheel(a), l.length)]);
    rim[side].at(-1)!.push(project(l, onWheel(b), l.length));
    last = side;
  }
  const spokes: SideScene['spokes'] = { behind: [], front: [] };
  for (let i = 0; i < SPOKES; i++) {
    const angle = phase.spin + (2 * Math.PI * i) / SPOKES;
    spokes[depth(onWheel(angle, WHEEL_RADIUS / 2)) > 0 ? 'behind' : 'front'].push([
      project(l, onWheel(angle, 0), l.length),
      project(l, onWheel(angle), l.length),
    ]);
  }
  const hub = project(l, onWheel(0, 0), l.length);
  const pivot: Point = [l.side.x, l.side.y];
  const arc = Array.from({ length: 17 }, (_, i) => SPIN_ARC.from + ((SPIN_ARC.to - SPIN_ARC.from) * i) / 16);
  const push = 0.8 * WHEEL_RADIUS * l.length;
  return {
    rim,
    spokes,
    axle: { from: pivot, to: project(l, scale(axle, params.d + FREE_END), l.length) },
    hub,
    spin: (params.spin === 'out' ? arc : arc.reverse()).map((angle) => project(l, onWheel(angle, WHEEL_RADIUS * SPIN_ARC.radius), l.length)),
    // Ağırlık ile mafsalın tepkisi eşittir (24,5 N): iki ok aynı boydadır.
    weight: { from: hub, to: [hub[0], hub[1] + push] },
    support: { from: pivot, to: [pivot[0], pivot[1] - push] },
    momentum: { from: pivot, to: project(l, angularMomentum(axle, params.omega, params.spin), l.arrow) },
  };
}

/** Dolanan moment okunun boyu [px]: yalnızca yönü gösterir. Daha uzunu, geçerken "H" ile "M" harflerine biner. */
const MOMENT_ARROW = { compact: 18, wide: 22 };

export interface DialScene {
  /** H okunun boyu: ucunun çizdiği çemberin yarıçapı [px] */
  radius: number;
  hand: Arrow;
  /** Bir saniyelik dilim ve iki kenarı; ilki H okunun durağan karedeki yeridir */
  wedge: Point[];
  edges: readonly [Arrow, Arrow];
  /** Ağırlığın okun ucunu bir saniyede ittiği yol: son noktası okun ucudur */
  push: Point[];
  /** Momentin o andaki yönü, dolanan H okunun ucunda. Durağan karede yoktur: orada itişin yayı zaten okun ucundan başlar. */
  moment: Arrow | null;
  /** Ok ucunun 2, 3, 4 … saniye sonraki yerleri, ilk turun sonuna dek. Başlangıç ve dilimin sonu ile birlikte
      çemberde, bir turun saniyesi kadar (en yakın tam sayı) işaret olur. */
  ticks: Arrow[];
  axle: Arrow;
  wheel: Arrow;
  /** "H" ile "M" harflerinin yeri: ilk dilimin iki yanında, ok ucunun çemberinin dışında */
  letters: { h: Point; m: Point };
}

export function dialScene(l: Layout, params: GyroscopeParams, phase: Phase): DialScene {
  const { x, y } = l.dial;
  const at = (angle: number, radius: number): Point => [x + radius * Math.cos(angle), y - radius * Math.sin(angle)];
  const axle = axleAt(phase.turn);
  const h = angularMomentum(axleAt(0), params.omega, params.spin);
  const radius = Math.hypot(h[0], h[1]) * l.arrow;
  const start = Math.atan2(h[1], h[0]);
  const rate = signedRate(params);
  const now = angularMomentum(axle, params.omega, params.spin);
  const push = Array.from({ length: 25 }, (_, i) => at(start + (rate * i) / 24, radius));
  const tip: Point = [x + now[0] * l.arrow, y - now[1] * l.arrow];
  const torque = weightMoment(axle, params.d);
  const unit = (l.compact ? MOMENT_ARROW.compact : MOMENT_ARROW.wide) / Math.hypot(torque[0], torque[1]);
  const seconds = Math.round((2 * Math.PI) / Math.abs(rate));
  const hub: Point = [x + axle[0] * params.d * l.length, y - axle[1] * params.d * l.length];
  const half = WHEEL_RADIUS * l.length;
  const end = (params.d + FREE_END) * l.length;
  // "M" yayın ucunun hemen ötesindedir. Durağan karedeki tekerin üstüne düşecekse yayın ortasına ya da daha öteye gider;
  // uzaklıklar başlangıçtan yay boyunca [px], en azı "H" ile araya bir harf sığacak kadardır.
  const arc = Math.abs(rate) * radius;
  const clear = ([px, py]: Point) => Math.abs(px - x - params.d * l.length) > 13 || Math.abs(py - y) > half + 11;
  const places = [arc + 9, arc / 2, arc + 24, arc + 38].filter((reach) => reach >= 22).map((reach) => at(start + (Math.sign(rate) * reach) / radius, radius + 19));
  return {
    radius,
    hand: { from: [x, y], to: tip },
    wedge: [[x, y], ...push],
    edges: [
      { from: [x, y], to: push[0]! },
      { from: [x, y], to: push.at(-1)! },
    ],
    push,
    moment: phase.turn === 0 ? null : { from: tip, to: [tip[0] + torque[0] * unit, tip[1] - torque[1] * unit] },
    ticks: Array.from({ length: Math.max(0, seconds - 2) }, (_, i) => ({
      from: at(start + rate * (i + 2), radius - 4),
      to: at(start + rate * (i + 2), radius + 4),
    })),
    axle: { from: [x, y], to: [x + axle[0] * end, y - axle[1] * end] },
    wheel: {
      from: [hub[0] + axle[1] * half, hub[1] + axle[0] * half],
      to: [hub[0] - axle[1] * half, hub[1] - axle[0] * half],
    },
    // Kısa okta milin boştaki ucu okun ucunu geçer; harf ondan da ötededir.
    letters: { h: at(start, Math.max(radius + 15, end + 12)), m: places.find(clear) ?? places[0]! },
  };
}
