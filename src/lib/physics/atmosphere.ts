import { P_ATM } from './constants';

/**
 * Standart atmosferin (ISA) troposfer bağıntıları, 0-11 km. Sıcaklık irtifayla doğrusal düşer,
 * basınç hidrostatik dengeden, yoğunluk ideal gaz denkleminden, ses hızı sıcaklıktan gelir.
 * Değerler ezberden yazılmaz; her biri bu formüllerden hesaplanır:
 *
 *   T = T₀ − L·h            T₀ = 288,15 K, L = 6,5 K/km
 *   p = p₀·(T/T₀)^(g/(R·L))  p₀ = 101 325 Pa, üs ≈ 5,2559
 *   ρ = p/(R·T)             R = 287,05 J/(kg·K)
 *   a = √(γ·R·T)            γ = 1,4
 *
 * Üs standart yerçekimiyle (9,80665 m/s²) hesaplanır; sitenin elle hesap için kullandığı 9,81
 * (`constants.ts`) burada kullanılmaz: standart atmosferin tablosu o değerle kurulmuştur.
 */
export const ISA_T0 = 288.15;
export const ISA_P0 = P_ATM;
/** Sıcaklık düşüş hızı [K/km] */
export const ISA_LAPSE_PER_KM = 6.5;
/** Havanın gaz sabiti [J/(kg·K)] */
export const AIR_R = 287.05;
export const AIR_GAMMA = 1.4;
/** Standart yerçekimi [m/s²]; yalnızca basınç üssü için */
const ISA_G = 9.80665;
/** Basınç bağıntısının üssü: g/(R·L) ≈ 5,2559 */
export const ISA_EXPONENT = ISA_G / (AIR_R * (ISA_LAPSE_PER_KM / 1000));
/** Troposferin üst sınırı [km]; bağıntılar bu irtifaya kadar geçerlidir. */
export const ISA_TROPOPAUSE_KM = 11;

export interface IsaState {
  /** Sıcaklık [K] */
  temperature: number;
  /** Mutlak basınç [Pa] */
  pressure: number;
  /** Yoğunluk [kg/m³] */
  density: number;
  /** Ses hızı [m/s] */
  soundSpeed: number;
}

/** Verilen irtifada [km] standart atmosferin durumu. Troposferin dışı hata verir. */
export function isa(altitudeKm: number): IsaState {
  if (!(altitudeKm >= 0 && altitudeKm <= ISA_TROPOPAUSE_KM)) {
    throw new RangeError(`ISA: irtifa 0-${ISA_TROPOPAUSE_KM} km olmalı (gelen: ${altitudeKm})`);
  }
  const temperature = ISA_T0 - ISA_LAPSE_PER_KM * altitudeKm;
  const pressure = ISA_P0 * (temperature / ISA_T0) ** ISA_EXPONENT;
  return {
    temperature,
    pressure,
    density: pressure / (AIR_R * temperature),
    soundSpeed: Math.sqrt(AIR_GAMMA * AIR_R * temperature),
  };
}
