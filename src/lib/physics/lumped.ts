/**
 * Soğuyan küre. Başta her yeri aynı sıcaklıktadır; yüzeyinden, sıcaklığı sabit bir ortama sabit h ile ısı verir. Özellikler
 * sabittir, ısı üretimi yoktur. Kesin çözüm sonsuz seridir:
 * θ = (T − T_ortam)/(T_ilk − T_ortam) = Σ Cₙ·e^(−ζₙ²·Fo)·sin(ζₙ·r/R)/(ζₙ·r/R),
 * ζₙ·cot ζₙ = 1 − h·R/k, Cₙ = 4(sin ζₙ − ζₙ·cos ζₙ)/(2ζₙ − sin 2ζₙ), Fo = α·süre/R².
 *
 * Biot sayısı burada karakteristik uzunlukla yazılır: L_c = V/A = R/3, Bi = h·L_c/k; serideki h·R/k = 3·Bi'dir. Süre, yığık
 * sistemin zaman sabitinin katıdır: x = süre/τ, τ = ρ·c·L_c/h; bundan Fo = x/(9·Bi) çıkar. θ yalnızca Bi, x ve r/R'ye bağlıdır.
 */
const positive = (value: number, name: string): number => {
  if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`lumped: ${name} artı ve sonlu olmalı (gelen: ${value})`);
  return value;
};

/** Kürenin karakteristik uzunluğu V/A [m]; `diameter` [m] */
export const sphereLength = (diameter: number): number => positive(diameter, 'çap') / 6;

/** Bi = h·L_c/k: içerideki iletim direncinin (L_c/k) yüzey filminin direncine (1/h) oranı */
export const biot = (h: number, length: number, k: number): number => (positive(h, 'h') * positive(length, 'L_c')) / positive(k, 'k');

/** τ = ρ·c·L_c/h [s]; `heatCapacity` hacimce ısı sığası ρ·c [J/(m³·K)] */
export const timeConstant = (heatCapacity: number, length: number, h: number): number =>
  (positive(heatCapacity, 'ρ·c') * positive(length, 'L_c')) / positive(h, 'h');

/** Serinin bir terimi: kök ζ ve katsayı C */
interface Mode {
  root: number;
  amplitude: number;
}
const MODES = new Map<number, Mode[]>();
/** Bu üssün ötesindeki terim (e^−45 ≈ 3·10⁻²⁰) toplamı değiştirmez. */
const NEGLIGIBLE = 45;

/** n. kök ((n−1)π, nπ) aralığındadır; ζ·cos ζ − (1 − 3Bi)·sin ζ orada tek kez işaret değiştirir. */
function modeOf(bi: number, n: number): Mode {
  const f = (z: number) => z * Math.cos(z) - (1 - 3 * bi) * Math.sin(z);
  let low = (n - 1) * Math.PI + (n === 1 ? 1e-9 : 0);
  let high = n * Math.PI;
  const sign = n % 2 === 1 ? 1 : -1;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (f(middle) * sign > 0) low = middle;
    else high = middle;
  }
  const root = (low + high) / 2;
  return { root, amplitude: (4 * (Math.sin(root) - root * Math.cos(root))) / (2 * root - Math.sin(2 * root)) };
}

/** `x` anında yarıçap boyunca θ; `rho` = r/R, 0 (merkez) ile 1 (yüzey) arası. */
export function sphereProfile(bi: number, x: number): (rho: number) => number {
  positive(bi, 'Bi');
  if (!(x >= 0) || !Number.isFinite(x)) throw new RangeError(`lumped: süre/τ eksi olamaz (gelen: ${x})`);
  if (x === 0) return () => 1;
  const fourier = x / (9 * bi);
  const modes = MODES.get(bi) ?? [];
  MODES.set(bi, modes);
  const live: Mode[] = [];
  for (let n = 1; ; n++) {
    const mode = (modes[n - 1] ??= modeOf(bi, n));
    const exponent = mode.root ** 2 * fourier;
    if (exponent > NEGLIGIBLE && n > 1) break;
    live.push({ root: mode.root, amplitude: mode.amplitude * Math.exp(-exponent) });
  }
  return (rho) => live.reduce((sum, { root, amplitude }) => sum + amplitude * (rho < 1e-9 ? 1 : Math.sin(root * rho) / (root * rho)), 0);
}

const HALVES = new Map<number, number>();
/** Merkezin ortamla farkının yarıya indiği süre [τ]. Merkez hiç ısınmadığı için tek bir çözüm vardır. */
export function halfTime(bi: number): number {
  const known = HALVES.get(bi);
  if (known !== undefined) return known;
  let [low, high] = [0.5, 1];
  while (sphereProfile(bi, high)(0) > 0.5) high *= 2;
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (sphereProfile(bi, middle)(0) > 0.5) low = middle;
    else high = middle;
  }
  HALVES.set(bi, high);
  return high;
}
