/**
 * Canlı anlatımın ("Önce izle") hesap yarısı: adımlar arası yumuşak geçiş, dalga ve borudan geçen parçacıklar.
 * Saf modüldür; sahneler (`scenes/`) ve çizim takımı (`kit/`) bunu kullanır.
 */

/** Oynatıcının sahneye her karede verdiği durum. */
export interface SceneProps {
  /** Görünen adım, 0'dan başlar */
  step: number;
  /** Oynatılan toplam süre [s]: akış, dalga, bulut. Duraklatınca durur. */
  t: number;
  /** Adımın geçişi, 0'dan 1'e (ilk `TRANSITION_S` saniye); `mix` ile kullanılır */
  k: number;
  /** Adımın başından beri geçen süre [s]: adımın içindeki kendi hareketi */
  s: number;
}

/** Bir adımdan öbürüne geçişin süresi [s] */
export const TRANSITION_S = 1.1;

export const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));
export const ease = (k: number): number => k * k * (3 - 2 * k);
export const lerp = (from: number, to: number, k: number): number => from + (to - from) * k;

/** `values[i]`, i. adımın değeridir (sonuncusu sonraki adımlarda da geçerli); adım değişirken değer yumuşakça kayar. */
export function mix(values: readonly number[], step: number, k: number): number {
  const at = (index: number) => values[clamp(index, 0, values.length - 1)]!;
  return lerp(at(step - 1), at(step), ease(clamp(k)));
}

/** Öğe yalnızca verilen adımlarda görünür; girerken ve çıkarken solar. 0 ile 1 arası opaklık. İlk adımın öğeleri baştan durur. */
export const during = (steps: readonly number[], step: number, k: number): number =>
  lerp(steps.includes(Math.max(0, step - 1)) ? 1 : 0, steps.includes(step) ? 1 : 0, ease(clamp(k)));

/** Adımın içinde tekrar eden hareket: `period` saniyede 0'dan 1'e, sonra baştan. */
export const loop = (s: number, period: number, offset = 0): number => (((s / period + offset) % 1) + 1) % 1;

/** Yarı saydam salınım: -1 ile 1 arası. */
export const sway = (t: number, period: number, phase = 0): number => Math.sin((2 * Math.PI * t) / period + phase);

/** Su yüzeyi: `level` yüksekliğinde dalgalı üst kenarı olan, `bottom`a kadar dolu alanın yolu. */
export function seaPath(x0: number, x1: number, level: number, bottom: number, t: number, amplitude = 2.5, length = 90): string {
  const steps = Math.max(8, Math.round((x1 - x0) / 10));
  let path = `M${x0} ${bottom}`;
  for (let i = 0; i <= steps; i++) {
    const x = lerp(x0, x1, i / steps);
    const y = level + amplitude * Math.sin((2 * Math.PI * x) / length + t * 1.7) + amplitude * 0.45 * Math.sin((2 * Math.PI * x) / (length * 0.43) - t * 2.3);
    path += `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `${path}L${x1} ${bottom}Z`;
}

/** Borunun bir kesiti: eksenin yeri ve yarıçapı [çizim birimi]. */
export interface Section {
  y: number;
  r: number;
}
export type Shape = (x: number) => Section;

/** İki değer arasında, `from`-`to` aralığında yumuşak basamak. */
export const ramp = (x: number, from: number, to: number): number => ease(clamp((x - from) / (to - from)));

export interface Drop {
  x: number;
  y: number;
  /** Eksene göre yeri, -1 ile 1 arası */
  lane: number;
  /** Yerel hız, geniş kesitteki hıza göre */
  speed: number;
}

/** Düzgün dağılan ama düzenli görünmeyen sayı dizisi (altın oran). */
const spread = (index: number): number => (index * 0.61803398875) % 1;

/**
 * Değişken kesitli boruda `count` parçacığın `t` anındaki yeri. Hız kesitle ters orantılıdır (süreklilik): parçacık dar
 * yerde hızlanır ve aralığı açılır. Yer, geçiş süresi tablosundan okunur; kare kare toplanmaz, sahne istenen ana gidebilir.
 */
export function flow(count: number, x0: number, x1: number, shape: Shape, t: number, speed = 40): Drop[] {
  const samples = 96;
  const reference = shape(x0).r;
  const rate = (x: number) => (reference / Math.max(1, shape(x).r)) ** 2;
  const times = [0];
  for (let i = 1; i <= samples; i++) {
    const x = lerp(x0, x1, (i - 0.5) / samples);
    times.push(times[i - 1]! + (x1 - x0) / samples / (speed * rate(x)));
  }
  const total = times[samples]!;
  return Array.from({ length: count }, (_, index) => {
    const at = (t + (spread(index * 7 + 3) * 0.6 + index) * (total / count)) % total;
    let cell = 0;
    let end = samples;
    while (end - cell > 1) {
      const middle = (cell + end) >> 1;
      if (times[middle]! <= at) cell = middle;
      else end = middle;
    }
    const x = lerp(x0, x1, (cell + (at - times[cell]!) / (times[cell + 1]! - times[cell]!)) / samples);
    const { y, r } = shape(x);
    const lane = (spread(index) * 2 - 1) * 0.82;
    return { x, y: y + lane * r, lane, speed: rate(x) };
  });
}

/** Borunun iki duvarı arasındaki alanın yolu; `inset` duvardan içeri [çizim birimi]. */
export function pipePath(x0: number, x1: number, shape: Shape, inset = 0, stepSize = 5): string {
  const count = Math.max(2, Math.round((x1 - x0) / stepSize));
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= count; i++) {
    const x = lerp(x0, x1, i / count);
    const { y, r } = shape(x);
    top.push(`${x.toFixed(1)} ${(y - r + inset).toFixed(1)}`);
    bottom.unshift(`${x.toFixed(1)} ${(y + r - inset).toFixed(1)}`);
  }
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

/** Boru boyunca uzanan şerit: yarıçapın `from` ile `to` kesirleri arası (-1 üst duvar, 1 alt duvar). Suyun ışığı ve gölgesi. */
export function bandPath(x0: number, x1: number, shape: Shape, from: number, to: number, stepSize = 5): string {
  const count = Math.max(2, Math.round((x1 - x0) / stepSize));
  const edge = (share: number) =>
    Array.from({ length: count + 1 }, (_, i) => {
      const x = lerp(x0, x1, i / count);
      const { y, r } = shape(x);
      return `${x.toFixed(1)} ${(y + share * r).toFixed(1)}`;
    });
  return `M${edge(from).join('L')}L${edge(to).reverse().join('L')}Z`;
}

/** Borunun tek duvarı ya da duvara koşut bir çizgi: `side` -1 üst, 1 alt; `share` yarıçapın kesri. */
export function wallPath(x0: number, x1: number, shape: Shape, side: -1 | 1, share = 1, stepSize = 5): string {
  const count = Math.max(2, Math.round((x1 - x0) / stepSize));
  return `M${Array.from({ length: count + 1 }, (_, i) => {
    const x = lerp(x0, x1, i / count);
    const { y, r } = shape(x);
    return `${x.toFixed(1)} ${(y + side * r * share).toFixed(1)}`;
  }).join('L')}`;
}
