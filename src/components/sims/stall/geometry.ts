import { field } from '@/lib/physics/airfoil';
import { CRITICAL_ANGLE, TUFTS, WEIGHT, isRaised, liftCoefficient, separationPoint } from '@/lib/physics/stall';

/**
 * Sahnenin yerleşimi (saf): kanat, on iplik, taşıma oku ve c_l eğrisi. Kanat çeyrek veter noktası çevresinde döner;
 * o nokta yerinde durur, taşıma oku ordan yukarı uzar. Ok N/m ile, hava oku m/s ile, eğri c_l ile orantılıdır;
 * ölçekler yalnızca tuvalin boyundan gelir. Dar tuvalde eğri kanadın altında, genişte yanındadır.
 */
export type Point = readonly [x: number, y: number];

/** Kaydırıcıların uçları: ölçekleri bunlar belirler (en büyük taşıma 2081 N/m, en büyük c_l 1,39). */
export const ALPHA_FULL = 20;
const SPEED_FULL = 50;
const LIFT_FULL = 2100;
const COEFFICIENT_FULL = 1.5;
/** Bu genişlikten sonra eğri kanadın yanındadır [px] */
const BESIDE_FROM = 640;
/** Okun ve kanadın dönme noktası, hücum kenarından veterin payı */
export const PIVOT = 0.25;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Kanat sayfasının simetrik kanadı, veter birimiyle ve veter yatayken: firar kenarından üst yüz, burun, alt yüz */
const OUTLINE: readonly Point[] = field('symmetric', 0).outline(160);
/** Üst yüz, burundan firar kenarına */
const UPPER: readonly Point[] = OUTLINE.slice(0, 81).reverse();

/** Üst yüzün veterden yüksekliği (veter birimi); firar kenarının ötesinde sıfır */
export function surface(x: number): number {
  const i = UPPER.findIndex(([px]) => px >= x);
  if (i <= 0) return 0;
  const [a, b] = [UPPER[i - 1]!, UPPER[i]!];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
}

export interface Layout {
  width: number;
  height: number;
  font: number;
  /** Kanat panelinin sağ kenarı */
  edge: number;
  pivot: Point;
  /** Veterin boyu [px] */
  chord: number;
  /** 1 N/m kaç piksel */
  newton: number;
  /** Ağırlık çizgisinin y'si */
  weight: number;
  /** Hava okunun kuyruğu ve 1 m/s'nin boyu [px] */
  wind: { x: number; y: number; unit: number };
  curve: {
    left: number;
    right: number;
    header: number;
    top: number;
    base: number;
    ticks: number;
    /** 1° ve c_l = 1 kaç piksel */
    degree: number;
    unit: number;
  };
}

export function computeLayout(width: number, height: number): Layout {
  const beside = width >= BESIDE_FROM;
  const [edge, floor] = beside ? [0.6 * width, height] : [width, 0.65 * height];
  const chord = Math.min(0.85 * edge, 1.05 * floor);
  const left = Math.max(0.1 * edge, (edge - chord) / 2);
  // Firar kenarının en alçak yeri, altında açının kesik çizgisi ve yazısı
  const pivot: Point = [left + PIVOT * chord, floor - (1 - PIVOT) * Math.sin(rad(ALPHA_FULL)) * chord - 30];
  const newton = (pivot[1] - 10) / LIFT_FULL;
  const box = beside ? { left: edge + 20, right: width - 14, header: 20 } : { left: 12, right: width - 14, header: floor + 9 };
  const [top, base] = [box.header + 14, height - 24];
  return {
    width,
    height,
    font: width < 600 ? 12 : 13,
    edge,
    pivot,
    chord,
    newton,
    weight: pivot[1] - WEIGHT * newton,
    wind: { x: 8, y: 34, unit: Math.min(2.6, (pivot[0] - 20) / SPEED_FULL) },
    curve: { ...box, top, base, ticks: base + 13, degree: (box.right - box.left) / ALPHA_FULL, unit: (base - top) / COEFFICIENT_FULL },
  };
}

/** Kanadın kendi eksenlerindeki nokta (veter boyunca x, vetere dik h, veter birimi) tuvalde: burun `alpha` kadar yukarı */
export function onWing(l: Layout, alpha: number, x: number, h: number): Point {
  const [cos, sin] = [Math.cos(rad(alpha)), Math.sin(rad(alpha))];
  const along = (x - PIVOT) * l.chord;
  const above = h * l.chord;
  return [l.pivot[0] + along * cos + above * sin, l.pivot[1] + along * sin - above * cos];
}

export const wingOutline = (l: Layout, alpha: number): Point[] => OUTLINE.map(([x, y]) => onWing(l, alpha, x, y));

/** İpliğin boyu (veter birimi) ve çizildiği parça sayısı */
const TUFT_LENGTH = 0.08;
const TUFT_STEPS = 12;
/** Durağan karenin anı [s] */
export const REST_TIME = 0.35;

export interface Tuft {
  raised: boolean;
  points: Point[];
}

/**
 * Bir ipliğin `time` anındaki biçimi (belirlenimli). Yatan iplik yüzeyi izler ve yalnızca kıpırdar; ayaktaki iplik
 * kökünden kalkar, sallanır ve kıvrılır. Çırpınma şemadır: hesaplanan yalnızca hangi ipliğin kalktığıdır.
 */
function tuftShape(l: Layout, alpha: number, index: number, time: number): Tuft {
  const root = TUFTS[index]!;
  const raised = isRaised(root, alpha);
  const phase = 2.4 * index;
  let [x, h] = [root, surface(root)];
  const points: Point[] = [onWing(l, alpha, x, h)];
  for (let i = 1; i <= TUFT_STEPS; i++) {
    const s = i / TUFT_STEPS;
    if (raised) {
      const lean = 1.3 + 0.4 * Math.sin(5 * time + phase) + 0.85 * s * Math.sin(4.5 * s - 12 * time + phase);
      x += (TUFT_LENGTH / TUFT_STEPS) * Math.cos(lean);
      h += (TUFT_LENGTH / TUFT_STEPS) * Math.sin(lean);
    } else {
      x = root + s * TUFT_LENGTH;
      h = surface(x) + 0.006 * Math.min(1, 4 * s) + 0.002 * s * Math.sin(7 * s - 12 * time + phase);
    }
    points.push(onWing(l, alpha, x, h));
  }
  return { raised, points };
}

export const tuftsOf = (l: Layout, alpha: number, time: number): Tuft[] => TUFTS.map((_, index) => tuftShape(l, alpha, index, time));

/** Ayrılma noktasının üst yüzdeki yeri */
export const separationAt = (l: Layout, alpha: number): Point => onWing(l, alpha, separationPoint(alpha), surface(separationPoint(alpha)));

/**
 * Kopuk akış bölgesi ve ardındaki iz (şematik): ayrılma noktasından hava yönünde düz giden sınır ile üst yüz arası,
 * firar kenarından sonra panelin sonuna dek.
 */
export function separatedRegion(l: Layout, alpha: number): Point[] {
  const from = separationPoint(alpha);
  const start = separationAt(l, alpha);
  const trailing = onWing(l, alpha, 1, 0);
  const along = Array.from({ length: 25 }, (_, i) => 1 + ((from - 1) * i) / 24);
  return [start, [l.edge, start[1]], [l.edge, trailing[1]], ...along.map((x) => onWing(l, alpha, x, surface(x)))];
}

/** Hücum açısı firar kenarında okunur: hava yönündeki kesik çizgi, veter ve aralarındaki yay (veter birimi) */
const ANGLE_LINE = 0.5;
const ANGLE_ARC = 0.42;
export function angleMark(l: Layout, alpha: number): { chord: [Point, Point]; level: [Point, Point]; arc: Point[] } {
  const tail = onWing(l, alpha, 1, 0);
  const at = (turn: number, radius: number): Point => [tail[0] - radius * l.chord * Math.cos(turn), tail[1] - radius * l.chord * Math.sin(turn)];
  return {
    chord: [tail, onWing(l, alpha, 0, 0)],
    level: [tail, at(0, ANGLE_LINE)],
    arc: Array.from({ length: 13 }, (_, i) => at((rad(alpha) * i) / 12, ANGLE_ARC)),
  };
}

/** c_l eğrisinin noktası */
export const onCurve = (l: Layout, alpha: number, coefficient = liftCoefficient(alpha)): Point => [
  l.curve.left + alpha * l.curve.degree,
  l.curve.base - coefficient * l.curve.unit,
];
/** Eğri çeyrek derecelik adımlarla: kritik açının köşesi örneklerin içindedir. */
export const curveLine = (l: Layout): Point[] => Array.from({ length: 4 * ALPHA_FULL + 1 }, (_, i) => onCurve(l, i / 4));
export const criticalX = (l: Layout): number => onCurve(l, CRITICAL_ANGLE)[0];
