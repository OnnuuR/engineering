import { lerp } from '../engine';

/**
 * Eğri bir yolda akan akıntı: musluk suyu, fıskiye, üflenen hava. Yol, orta çizgisinin duraklarıyla verilir; kalınlık ve hız
 * duraktan durağa değişebilir. Her şey verilen andan hesaplanır, kare kare toplanmaz.
 */

/** Orta çizgide bir durak: yeri, kalınlığı [çizim birimi] ve hızı [birim/s]. */
export interface Stop {
  x: number;
  y: number;
  w: number;
  v: number;
}

/** Yoldaki yeriyle birlikte durak: başlangıçtan buraya varış süresi ve akışın sağına bakan dik yön (birim vektör). */
export interface Course extends Stop {
  time: number;
  nx: number;
  ny: number;
}

export function course(stops: readonly Stop[]): Course[] {
  let time = 0;
  return stops.map((stop, i) => {
    const before = stops[Math.max(0, i - 1)]!;
    const after = stops[Math.min(stops.length - 1, i + 1)]!;
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    if (i > 0) time += Math.hypot(stop.x - before.x, stop.y - before.y) / Math.max(1, (stop.v + before.v) / 2);
    return { ...stop, time, nx: -(after.y - before.y) / length, ny: (after.x - before.x) / length };
  });
}

/** Yola `time` süre önce girmiş suyun yeri. Yolun dışındaki süre uçlarda durur. */
export function along(line: readonly Course[], time: number): Course {
  let low = 0;
  let high = line.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (line[middle]!.time <= time) low = middle;
    else high = middle;
  }
  const [a, b] = [line[low]!, line[high]!];
  const k = Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time || 1)));
  const at = (key: keyof Course) => lerp(a[key], b[key], k);
  return { x: at('x'), y: at('y'), w: at('w'), v: at('v'), time: at('time'), nx: at('nx'), ny: at('ny') };
}

/** Kalınlığın bir kesrindeki nokta: 0 orta çizgi, 1 akışın sağ kenarı, -1 sol kenarı. */
const lane = ({ x, y, w, nx, ny }: Course, share: number): string => `${(x + (nx * w * share) / 2).toFixed(1)} ${(y + (ny * w * share) / 2).toFixed(1)}`;

/** Akıntı boyunca uzanan şerit; `from` ile `to` kalınlığın kesirleri. (-1, 1) akıntının bütünüdür. */
export const ribbon = (line: readonly Course[], from: number, to: number): string =>
  `M${line.map((stop) => lane(stop, from)).join('L')}L${[...line].reverse().map((stop) => lane(stop, to)).join('L')}Z`;

/** Yolun kendisi ya da ona koşut bir çizgi. */
export const trace = (line: readonly Course[], share = 0): string => `M${line.map((stop) => lane(stop, share)).join('L')}`;

/**
 * Akıntıyla birlikte giden `count` parıltı. Her biri `lasts` sürelik yolu kaplar: hızlı yerde uzar. Aralıkları ve şeritleri
 * düzgün dağılır ama düzenli görünmez (altın oran).
 */
export function glints(line: readonly Course[], count: number, t: number, lasts = 0.15): { d: string; share: number }[] {
  const total = line[line.length - 1]!.time;
  return Array.from({ length: count }, (_, i) => {
    const share = (((i * 0.61803398875) % 1) * 2 - 1) * 0.78;
    const start = ((((i + 0.6 * ((i * 0.7548776662) % 1)) / count) * total + t) % total + total) % total;
    const points = Array.from({ length: 5 }, (__, j) => lane(along(line, Math.min(total, start + (lasts * j) / 4)), share));
    return { d: `M${points.join('L')}`, share };
  });
}
