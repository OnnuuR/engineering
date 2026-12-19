import { describe, expect, it } from 'vitest';
import { AIR_GAMMA, AIR_R, ISA_EXPONENT, ISA_P0, ISA_T0, isa } from '@/lib/physics/atmosphere';

/**
 * Standart atmosfer: kapalı formül, formülden bağımsız iki hesapla karşılaştırılır.
 *  1. Hidrostatik denge sayısal olarak tümlenir: dp/dz = −ρg, ρ = p/(RT), T = T₀ − Lz. Üs formülü
 *     bu denklemin çözümüdür; tümleme onu kullanmaz.
 *  2. Elle hesaplanmış değerler (tasarım eleştirisinin kendi hesabı, 5 anlamlı basamak).
 */

/** dp/dz = −p·g/(R·T(z)), dördüncü mertebe Runge-Kutta, 1 m adım. */
function integratedPressure(altitudeKm: number): number {
  const g = 9.80665;
  const lapse = 0.0065;
  const slope = (z: number, p: number) => (-p * g) / (AIR_R * (ISA_T0 - lapse * z));
  const steps = Math.round(altitudeKm * 1000);
  let p = ISA_P0;
  for (let i = 0; i < steps; i++) {
    const z = i;
    const k1 = slope(z, p);
    const k2 = slope(z + 0.5, p + 0.5 * k1);
    const k3 = slope(z + 0.5, p + 0.5 * k2);
    const k4 = slope(z + 1, p + k3);
    p += (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  }
  return p;
}

describe('standart atmosfer (ISA, troposfer)', () => {
  it('deniz seviyesinde standart değerler: 288,15 K, 101 325 Pa, 1,225 kg/m³, 340,3 m/s', () => {
    const s = isa(0);
    expect(s.temperature).toBe(288.15);
    expect(s.pressure).toBe(101_325);
    expect(s.density).toBeCloseTo(1.225, 3);
    expect(s.soundSpeed).toBeCloseTo(340.29, 2);
  });

  it('basınç formülü hidrostatik dengenin sayısal tümlemesiyle aynı sonucu verir', () => {
    expect(ISA_EXPONENT).toBeCloseTo(5.2559, 4);
    for (const km of [0.5, 1, 2, 3, 4.5, 6, 8, 11]) {
      expect(isa(km).pressure / integratedPressure(km), `${km} km`).toBeCloseTo(1, 8);
    }
  });

  it('yoğunluk ideal gaz denkleminden, ses hızı sıcaklıktan gelir', () => {
    for (const km of [0, 3, 6, 11]) {
      const s = isa(km);
      expect(s.temperature).toBeCloseTo(288.15 - 6.5 * km, 10);
      expect(s.density * AIR_R * s.temperature).toBeCloseTo(s.pressure, 6);
      expect(s.soundSpeed ** 2).toBeCloseTo(AIR_GAMMA * AIR_R * s.temperature, 6);
    }
  });

  it('Pitot sayfasının üç irtifası elle hesaplanan değerlerle tutar', () => {
    const table = [
      { km: 0, temperature: 288.15, pressure: 101_325, density: 1.22501, soundSpeed: 340.29, root: 1 },
      { km: 3, temperature: 268.65, pressure: 70_108, density: 0.90913, soundSpeed: 328.58, root: 0.8615 },
      { km: 6, temperature: 249.15, pressure: 47_181, density: 0.6597, soundSpeed: 316.43, root: 0.7338 },
    ];
    const sea = isa(0).density;
    for (const row of table) {
      const s = isa(row.km);
      expect(s.temperature, `${row.km} km T`).toBeCloseTo(row.temperature, 6);
      expect(Math.abs(s.pressure - row.pressure), `${row.km} km p`).toBeLessThan(1);
      expect(s.density, `${row.km} km ρ`).toBeCloseTo(row.density, 4);
      expect(s.soundSpeed, `${row.km} km a`).toBeCloseTo(row.soundSpeed, 1);
      expect(Math.sqrt(s.density / sea), `${row.km} km √(ρ/ρ₀)`).toBeCloseTo(row.root, 4);
    }
  });

  it('yükseldikçe hava soğur ve seyrelir; troposferin dışı hatadır', () => {
    for (let km = 0; km < 11; km += 0.5) {
      expect(isa(km + 0.5).density).toBeLessThan(isa(km).density);
      expect(isa(km + 0.5).soundSpeed).toBeLessThan(isa(km).soundSpeed);
    }
    expect(() => isa(-0.1)).toThrow(RangeError);
    expect(() => isa(11.1)).toThrow(RangeError);
    expect(() => isa(Number.NaN)).toThrow(RangeError);
  });
});
