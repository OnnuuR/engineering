/**
 * Düz yolda giden teker: göbek G sağa `v` ile gider, teker saat yönünde `omega` ile döner. Rijit cismin her noktası
 * göbeğin hızını ve ona eklenen dönmeyi taşır: v_P = v_G + ω × GP. Toplamın sıfır olduğu nokta ani dönme merkezidir.
 *
 * Eksenler göbekten başlar: x sağa (gidiş yönü), y yukarı. `omega` burada büyüklüktür; yönü hep saat yönüdür.
 */
export type Vec = readonly [x: number, y: number];

/** Tekerin yarıçapı [m] ve fotoğraf makinesinin poz süresi [s] */
export const WHEEL_RADIUS = 0.5;
export const EXPOSURE = 1 / 50;

/** Telin üstündeki nokta. Açı [°] tepeden başlar, dönme yönünde artar: 90 önde, 180 yere değen noktadadır. */
export function spokePoint(angle: number, radius = WHEEL_RADIUS): Vec {
  const turned = (angle * Math.PI) / 180;
  return [radius * Math.sin(turned), radius * Math.cos(turned)];
}

/** Tekerin `at` noktasının yere göre hızı [m/s] */
export const velocityAt = ([x, y]: Vec, v: number, omega: number): Vec => [v + omega * y, -omega * x];

/** Ani dönme merkezinin göbeğin altında kalan uzaklığı [m]. Teker dönmüyorsa sonsuzdur: böyle bir nokta yoktur. */
export const centerDepth = (v: number, omega: number): number => (omega === 0 ? Infinity : v / omega);

/** Noktanın ani dönme merkezine uzaklığı [m] */
export const distanceToCenter = ([x, y]: Vec, v: number, omega: number): number => Math.hypot(x, y + centerDepth(v, omega));

export type Regime = 'rolling' | 'spinning' | 'skidding' | 'locked';

/** Yere değen noktanın ne yaptığı: durur (yuvarlanma), geriye kayar (patinaj), ileri kayar (frende kayma, kilitli teker). */
export function regimeOf(v: number, omega: number): Regime {
  if (omega === 0) return 'locked';
  const slip = omega * WHEEL_RADIUS - v;
  if (Math.abs(slip) < 1e-9) return 'rolling';
  return slip > 0 ? 'spinning' : 'skidding';
}

/** Pozun ortasında `at` yerinde olan noktanın `t` saniye sonraki yeri; eksenler göbeğin pozun ortasındaki yerindedir. */
export function placeAfter([x, y]: Vec, v: number, omega: number, t: number): Vec {
  const [cos, sin] = [Math.cos(omega * t), Math.sin(omega * t)];
  return [v * t + x * cos + y * sin, y * cos - x * sin];
}

/** Noktanın poz boyunca aldığı yol [m]: süratin Simpson toplamı. Fotoğraftaki izin uzunluğudur. */
export function streakLength(at: Vec, v: number, omega: number): number {
  const steps = 32;
  const h = EXPOSURE / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const t = -EXPOSURE / 2 + i * h;
    const [x, y] = placeAfter(at, v, omega, t);
    const weight = i === 0 || i === steps ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * Math.hypot(...velocityAt([x - v * t, y], v, omega));
  }
  return (sum * h) / 3;
}
