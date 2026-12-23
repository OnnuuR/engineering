import type { WeldParams } from '@/lib/sim/weld.sim';

/**
 * Kaynağın ısı alanı için ürünün fiziğinden bağımsız ikinci yol: ±24 ayna eşi, düz arama. Uzunluk mm, süre s, sıcaklık °C;
 * k = 0,041 W/(mm·K), ρc = 0,0045 J/(mm³·K), kaynak hızı 5 mm/s. Yavaştır: birkaç durumda çağrılır.
 */
export function ownWeld({ t, heat, t0 }: WeldParams) {
  const at = (x: number, y: number, z: number): number => {
    let sum = 0;
    for (let m = -24; m <= 24; m++) {
      const r = Math.hypot(x, y, z - 2 * m * t);
      sum += Math.exp((-5 * 0.0045 * (x + r)) / (2 * 0.041)) / r;
    }
    return t0 + ((5000 * heat) / (2 * Math.PI * 0.041)) * sum;
  };
  const falling = (f: (value: number) => number, low: number, high: number): number => {
    let [near, far] = [low, high];
    for (let i = 0; i < 45; i++) [near, far] = f((near + far) / 2) > 0 ? [(near + far) / 2, far] : [near, (near + far) / 2];
    return near;
  };
  /** Ark geçerken noktanın gördüğü en yüksek sıcaklık */
  const peak = (y: number, z: number): number => {
    let [best, from] = [-Infinity, 0];
    for (let x = 0; x < 45; x += 0.5) if (at(-x, y, z) > best) [best, from] = [at(-x, y, z), x];
    for (let step = 0.25; step > 0.01; step /= 2) for (const x of [from - step, from + step]) if (at(-x, y, z) > best) [best, from] = [at(-x, y, z), x];
    return best;
  };
  /** Eksende `temperature`a inilen yerin arka uzaklığı */
  const tail = (temperature: number) => falling((behind) => at(-behind, 0, 0) - temperature, 0.5, 400);
  /** `z` derinliğinde en yüksek sıcaklığı `temperature` olan yerin eksene uzaklığı */
  const half = (temperature: number, z = 0) => falling((y) => peak(y, z) - temperature, 0.01, 25);
  const t85 = (tail(500) - tail(800)) / 5;
  return { at, tail, half, t85 };
}

/** Kalın ve ince levhanın elle yazılmış bağıntıları [s]; ısı girdisi kJ/mm */
export const thickPlate = (heat: number, t0: number): number => ((1000 * heat) / (2 * Math.PI * 0.041)) * (1 / (500 - t0) - 1 / (800 - t0));
export const thinPlate = (t: number, heat: number, t0: number): number =>
  ((1000 * heat) ** 2 / (4 * Math.PI * 0.041 * 0.0045 * t * t)) * (1 / (500 - t0) ** 2 - 1 / (800 - t0) ** 2);
