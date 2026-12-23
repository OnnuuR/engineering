/**
 * Dikdörtgen kesitli ince kanatçık: sürekli rejim, tek boyutlu iletim, ucu yalıtılmış sayılır. Isı kökten girer ve uca
 * yürürken iki geniş yüzden havaya kaçar; kökteki sıcaklık farkı bu yüzden uca doğru söner. Uzunluklar metredir.
 */
export interface Fin {
  /** Kökten uca boy (L), kalınlık (t) ve kök boyunca genişlik (w) [m] */
  length: number;
  thickness: number;
  width: number;
  /** Isı iletim katsayısı [W/(m·K)] */
  k: number;
  /** Isı taşınım katsayısı [W/(m²·K)]; ışınım da içindedir */
  h: number;
}

function check(fin: Fin): void {
  for (const [name, value] of Object.entries(fin)) {
    if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`fin: ${name} > 0 olmalı (gelen: ${value})`);
  }
}

/** Sönme boyu ℓ = √(k·t/(2h)) [m]. Kitaplardaki m, bunun tersidir. */
export function decayLength(fin: Fin): number {
  check(fin);
  return Math.sqrt((fin.k * fin.thickness) / (2 * fin.h));
}

/** Kökten `x` metre ötede, havayla sıcaklık farkının köktekine oranı: cosh((L − x)/ℓ)/cosh(L/ℓ) */
export function excessShare(fin: Fin, x: number): number {
  const decay = decayLength(fin);
  if (!(x >= 0 && x <= fin.length * (1 + 1e-9))) throw new RangeError(`fin: 0 ≤ x ≤ L olmalı (gelen: ${x})`);
  return Math.cosh((fin.length - x) / decay) / Math.cosh(fin.length / decay);
}

/** Kök havadan `excess` °C sıcakken kanatçığın attığı ısı [W]: w·fark·√(2hkt)·tanh(L/ℓ) */
export function finHeat(fin: Fin, excess: number): number {
  const decay = decayLength(fin);
  return fin.width * excess * Math.sqrt(2 * fin.h * fin.k * fin.thickness) * Math.tanh(fin.length / decay);
}

/** Her yeri kök sıcaklığında olsaydı atacağı ısı [W]: iki yüzün alanı × h × fark */
export function idealHeat(fin: Fin, excess: number): number {
  check(fin);
  return 2 * fin.width * fin.length * fin.h * excess;
}
