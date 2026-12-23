import { G } from './constants';

/**
 * Dolu, düz ve dairesel boruda tam gelişmiş akış. Reynolds sayısı akışın türünü, Darcy sürtünme katsayısı f yük kaybını
 * verir: laminer akışta f = 64/Re (kesin çözüm), türbülanslı akışta Colebrook bağıntısı (deney). İki sınırın arasında
 * akış iki tür arasında gidip gelir; model orada değer vermez. Bütün büyüklükler SI birimindedir.
 */
export const LAMINAR_BELOW = 2300;
export const TURBULENT_ABOVE = 4000;

export interface PipeFluid {
  /** Yoğunluk [kg/m³] */
  density: number;
  /** Kinematik viskozite [m²/s] */
  viscosity: number;
}

export interface Pipe {
  diameter: number;
  length: number;
  /** Duvar pürüzünün boyu ε [m] */
  roughness: number;
}

export interface PipeFlow {
  re: number;
  turbulent: boolean;
  /** Darcy sürtünme katsayısı (Fanning katsayısının dört katı) */
  f: number;
  /** Yük kaybı [m] */
  head: number;
  /** Boru boyunca basınç düşüşü [Pa]; artı değer akış yönünde azalmadır */
  drop: number;
  /** Viskoz alt tabakanın anma kalınlığı 5ν/u* [m]; laminer akışta çevrinti yoktur, tabakanın kenarı da (sonsuz) */
  sublayer: number;
}

/** Colebrook bağıntısı, x = 1/√f için yinelenerek. Bilinmeyen logaritmanın içindedir, yineleme bu yüzden hızla oturur. */
export function colebrook(re: number, relativeRoughness: number): number {
  let x = 8;
  for (let step = 0; step < 60; step++) {
    const next = -2 * Math.log10(relativeRoughness / 3.7 + (2.51 * x) / re);
    if (Math.abs(next - x) < 1e-12) return next ** -2;
    x = next;
  }
  throw new RangeError(`moody: Colebrook bağıntısı oturmadı (Re ${re}, ε/D ${relativeRoughness})`);
}

/** Sürtünme katsayısı; iki tür arasında tek bir değer olmadığı için hata verir. */
export function frictionFactor(re: number, relativeRoughness: number): number {
  if (!(re > 0) || !(relativeRoughness >= 0)) throw new RangeError(`moody: Re artı, ε/D eksi olmayan bir sayı olmalı (gelen: ${re}, ${relativeRoughness})`);
  if (re < LAMINAR_BELOW) return 64 / re;
  if (re > TURBULENT_ABOVE) return colebrook(re, relativeRoughness);
  throw new RangeError(`moody: Re ${re} geçiş bölgesinde; tek bir sürtünme katsayısı yok`);
}

/** `speed`: kesitteki ortalama hız [m/s] */
export function pipeFlow(speed: number, { density, viscosity }: PipeFluid, { diameter, length, roughness }: Pipe): PipeFlow {
  const re = (speed * diameter) / viscosity;
  const f = frictionFactor(re, roughness / diameter);
  const turbulent = re > TURBULENT_ABOVE;
  const head = (f * length * speed ** 2) / (diameter * 2 * G);
  const wallSpeed = speed * Math.sqrt(f / 8);
  return { re, turbulent, f, head, drop: density * G * head, sublayer: turbulent ? (5 * viscosity) / wallSpeed : Infinity };
}
