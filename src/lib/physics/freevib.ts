import { G } from './constants';

/**
 * Sönümsüz serbest titreşim: tek serbestlik dereceli, düşey asılı kütle-yay.
 *
 * x denge konumundan ölçülür, yukarı artıdır. Dengede yay kütleyi taşır (m·g = k·δ); x kadar yukarıda yayın uzaması
 * δ − x'tir. Hareket denkleminde ağırlık düşer: m·x″ = k(δ − x) − m·g = −k·x. A kadar aşağı çekilip durgun bırakılan
 * kütle x = −A·cos ωₙt ile hareket eder. Yay doğrusal ve kütlesizdir, iki ucundan bağlıdır: hem çeker hem iter.
 */
export interface MassSpring {
  /** Kütle [kg] */
  m: number;
  /** Yay katsayısı [N/m] */
  k: number;
}

function check({ m, k }: MassSpring): void {
  if (!Number.isFinite(m) || m <= 0) throw new RangeError(`freevib: m > 0 olmalı (gelen: ${m})`);
  if (!Number.isFinite(k) || k <= 0) throw new RangeError(`freevib: k > 0 olmalı (gelen: ${k})`);
}

/** Doğal açısal frekans ωₙ = √(k/m) [rad/s]. */
export function naturalAngular(system: MassSpring): number {
  check(system);
  return Math.sqrt(system.k / system.m);
}

/** Doğal frekans fₙ = ωₙ/2π [Hz]. */
export const naturalFrequency = (system: MassSpring): number => naturalAngular(system) / (2 * Math.PI);

/** Bir tam salınımın süresi T = 2π/ωₙ [s]. */
export const period = (system: MassSpring): number => (2 * Math.PI) / naturalAngular(system);

/** Statik çökme δ = m·g/k [m]: kütle asılı ve durgunken yayın uzaması. */
export function staticDeflection(system: MassSpring, gravity = G): number {
  check(system);
  return (system.m * gravity) / system.k;
}

/** Yer değiştirme x(t) = −A·cos ωₙt; A ile aynı birimdedir, yukarı artı. */
export const displacement = (system: MassSpring, amplitude: number, t: number): number =>
  -amplitude * Math.cos(naturalAngular(system) * t);

/** En büyük hız A·ωₙ: kütle denge konumundan geçerken. */
export const peakSpeed = (system: MassSpring, amplitude: number): number => amplitude * naturalAngular(system);

/** Bırakıldıktan sonra denge konumundan geçiş anları [s], `until` dahil: T/4, 3T/4, 5T/4… */
export function crossings(system: MassSpring, until: number): number[] {
  const quarter = period(system) / 4;
  const times: number[] = [];
  for (let n = 1; n * quarter <= until; n += 2) times.push(n * quarter);
  return times;
}
