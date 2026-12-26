import { lerp, type Shape } from '../engine';

/**
 * Çizimdeki yüksekliği kesitiyle orantılı kanal: tepeden bakılan, derinliği değişmeyen nehir ya da yandan bakılan düz boru.
 * Hız yüksekliğin tersiyle büyür (`engine.ts`teki `flow` yuvarlak boru içindir, orada karesiyle). Suyun yeri, kanala
 * girdiğinden beri geçen süreden okunur, kare kare toplanmaz: kanal daralırken de hiçbir parça sıçramaz.
 */
export interface Channel {
  /** Baştan sona geçiş süresi [s] */
  total: number;
  /** `age` saniye önce x0'dan giren suyun x'i; kanalın dışında kendi hızıyla sürer */
  at(age: number): number;
  /** Yerel hız, x0'daki hıza göre */
  rate(x: number): number;
}

/** `speed`: x0'daki hız [çizim birimi/s] */
export function channel(x0: number, x1: number, shape: Shape, speed: number, samples = 120): Channel {
  const entry = shape(x0).r;
  const rate = (x: number) => entry / Math.max(1, shape(x).r);
  const width = (x1 - x0) / samples;
  const times = [0];
  for (let i = 1; i <= samples; i++) times.push(times[i - 1]! + width / (speed * rate(x0 + (i - 0.5) * width)));
  const total = times[samples]!;
  return {
    total,
    rate,
    at(age) {
      if (age <= 0) return x0 + age * speed;
      if (age >= total) return x1 + (age - total) * speed * rate(x1);
      let low = 0;
      let high = samples;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (times[middle]! <= age) low = middle;
        else high = middle;
      }
      return x0 + width * (low + (age - times[low]!) / (times[high]! - times[low]!));
    },
  };
}

/** Her `period` saniyede bir giren parçalardan `t` anında kanalda olanlar. `index` parçanın değişmeyen numarasıdır. */
export function released(total: number, period: number, t: number): { index: number; age: number }[] {
  const last = Math.floor(t / period);
  return Array.from({ length: Math.ceil(total / period) + 1 }, (_, i) => ({ index: last - i, age: t - (last - i) * period }));
}

/** Parçanın numarasından 0 ile 1 arası, düzenli görünmeyen ama hep aynı sayı (altın oran). */
export const pick = (index: number, salt = 0): number => (((index * 0.61803398875 + salt) % 1) + 1) % 1;

/** Kanaldaki bir şeridin (-1 üst duvar, 1 alt duvar) yolu, `x0`dan `x1`e. */
export function lanePath(x0: number, x1: number, shape: Shape, lane: number, stepSize = 5): string {
  const count = Math.max(1, Math.ceil((x1 - x0) / stepSize));
  return `M${Array.from({ length: count + 1 }, (_, i) => {
    const x = lerp(x0, x1, i / count);
    const { y, r } = shape(x);
    return `${x.toFixed(1)} ${(y + lane * r).toFixed(1)}`;
  }).join('L')}`;
}

/** Şeridin x'teki eğimi [derece, saat yönü artı]: suyun oradaki yönü. */
export function laneTurn(x: number, shape: Shape, lane: number): number {
  const [a, b] = [shape(x - 1), shape(x + 1)];
  return (Math.atan2(b.y + lane * b.r - a.y - lane * a.r, 2) * 180) / Math.PI;
}
