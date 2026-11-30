import { describe, expect, it } from 'vitest';
import { G, P_ATM } from '@/lib/physics/constants';
import { FLUIDS } from '@/lib/physics/fluids';
import {
  PROFILE,
  areaAt,
  pressureFloor,
  solveVenturi,
  staticPressureAt,
  throatBlend,
  totalPressureAt,
  velocityAt,
  type VenturiInput,
} from '@/lib/physics/venturi';

const circle = (dMeters: number) => (Math.PI * dMeters * dMeters) / 4;

/** Planın çözümlü örneği: su, d1 = 50 mm, d2 = 25 mm, v1 = 2 m/s */
const textbook: VenturiInput = {
  fluid: FLUIDS.water,
  v1: 2,
  a1: circle(0.05),
  a2: circle(0.025),
  p1Gauge: 50_000,
};

describe('solveVenturi: ders kitabı örneği', () => {
  const r = solveVenturi(textbook);

  it('süreklilik: çap yarıya inince hız 4 katına çıkar', () => {
    expect(r.areaRatio).toBeCloseTo(4, 10);
    expect(r.diameterRatio).toBeCloseTo(0.5, 10);
    expect(r.v2).toBeCloseTo(8, 10);
    expect(r.v3).toBeCloseTo(2, 10);
  });

  it('Bernoulli: basınç düşüşü 30 kPa, yaklaşık 3,06 m su sütunu', () => {
    expect(r.deltaP).toBeCloseTo(30_000, 6);
    expect(r.p2Gauge).toBeCloseTo(20_000, 6);
    expect(r.headDrop).toBeCloseTo(30_000 / (1000 * G), 10);
    expect(r.headDrop).toBeCloseTo(3.06, 2);
  });

  it('akışkan sütunu site genelindeki g = 9,81 m/s² ile hesaplanır', () => {
    // Elle hesabın değeri: bir metre su tam 9,81 kPa eder ve her sayfa aynı basıncı aynı
    // sütuna çevirir. Standart 9,80665 ile 30 kPa 3,0591 m ederdi.
    expect(G).toBe(9.81);
    expect(r.headDrop).toBeCloseTo(3.0581, 4);
  });

  it('dinamik basınç hızın karesiyle ölçeklenir: 4x hız -> 16x', () => {
    expect(r.dyn2 / r.dyn1).toBeCloseTo(16, 10);
  });

  it('ideal akışta toplam basınç üç istasyonda da aynıdır', () => {
    expect(r.total2).toBeCloseTo(r.total1, 6);
    expect(r.total3).toBeCloseTo(r.total1, 6);
    expect(r.p3Gauge).toBeCloseTo(r.p1Gauge, 6);
    expect(r.loss).toBe(0);
  });
});

describe('solveVenturi: akılda kalacak sayılar', () => {
  it('su: 1 m/s ≈ 0,5 kPa, 10 m/s ≈ 50 kPa dinamik basınç', () => {
    const base = { fluid: FLUIDS.water, a1: 1, a2: 1, p1Gauge: 0 };
    expect(solveVenturi({ ...base, v1: 1 }).dyn1).toBeCloseTo(500, 6);
    expect(solveVenturi({ ...base, v1: 10 }).dyn1).toBeCloseTo(50_000, 6);
  });

  it('hava: 10 m/s ≈ 60 Pa dinamik basınç', () => {
    expect(solveVenturi({ fluid: FLUIDS.air, v1: 10, a1: 1, a2: 1, p1Gauge: 0 }).dyn1).toBeCloseTo(60, 6);
  });

  it('hava, aynı geometri, v1 = 10 m/s: v2 = 40 m/s, Δp = 900 Pa, Ma ≈ 0,12', () => {
    const r = solveVenturi({ ...textbook, fluid: FLUIDS.air, v1: 10, p1Gauge: 200 });
    expect(r.v2).toBeCloseTo(40, 10);
    expect(r.deltaP).toBeCloseTo(900, 6);
    expect(r.mach2).toBeCloseTo(0.117, 3);
    expect(r.compressibilityWarning).toBe(false);
  });

  it('hız iki katına çıkınca basınç düşüşü dört katına çıkar', () => {
    const slow = solveVenturi({ ...textbook, fluid: FLUIDS.air, v1: 10 });
    const fast = solveVenturi({ ...textbook, fluid: FLUIDS.air, v1: 20 });
    expect(fast.deltaP / slow.deltaP).toBeCloseTo(4, 10);
  });
});

describe('solveVenturi: geçerlilik sınırları', () => {
  it('düz boruda (A2 = A1) hiçbir şey değişmez', () => {
    const r = solveVenturi({ ...textbook, a2: textbook.a1 });
    expect(r.v2).toBeCloseTo(r.v1, 10);
    expect(r.deltaP).toBeCloseTo(0, 6);
    expect(r.belowAtmosphere).toBe(false);
  });

  it('boğaz yeterince daralınca basınç atmosfer basıncının altına iner', () => {
    const r = solveVenturi({ ...textbook, a2: textbook.a1 / 6 });
    expect(r.p2Gauge).toBeLessThan(0);
    expect(r.belowAtmosphere).toBe(true);
    expect(r.cavitating).toBe(false);
  });

  it('su: mutlak basınç buhar basıncına inince kavitasyon başlar', () => {
    const r = solveVenturi({ ...textbook, a2: textbook.a1 / 9 });
    expect(r.p2Abs).toBeLessThanOrEqual(FLUIDS.water.vaporPressure as number);
    expect(r.cavitating).toBe(true);
  });

  it('kavitasyon eşiği tam buhar basıncındadır', () => {
    // p2,mutlak = p_v olacak v2: p1 + P_ATM + ½ρv1² − ½ρv2² = p_v
    const pv = FLUIDS.water.vaporPressure as number;
    const v2 = Math.sqrt((2 * (textbook.p1Gauge + P_ATM - pv)) / 1000 + textbook.v1 ** 2);
    const ratio = v2 / textbook.v1;
    expect(solveVenturi({ ...textbook, a2: textbook.a1 / (ratio * 0.999) }).cavitating).toBe(false);
    expect(solveVenturi({ ...textbook, a2: textbook.a1 / (ratio * 1.001) }).cavitating).toBe(true);
  });

  it('geçerlilik tabanı: suda buhar basıncı, buhar basıncı tanımlı değilse mutlak sıfır', () => {
    expect(pressureFloor(FLUIDS.water)).toBe((FLUIDS.water.vaporPressure as number) - P_ATM);
    expect(pressureFloor(FLUIDS.air)).toBe(-P_ATM);
    expect(pressureFloor(FLUIDS.oil)).toBe(-P_ATM);
    // Bayraklar tam bu tabanda kalkar: hemen üstünde model geçerli, altında değil.
    const atFloor = (fluid: typeof FLUIDS.water, margin: number) =>
      solveVenturi({ fluid, v1: 0, a1: 1, a2: 1, p1Gauge: pressureFloor(fluid) + margin });
    expect(atFloor(FLUIDS.water, 1).cavitating).toBe(false);
    expect(atFloor(FLUIDS.water, -1).cavitating).toBe(true);
    expect(atFloor(FLUIDS.oil, 1).unphysical).toBe(false);
    expect(atFloor(FLUIDS.oil, -1).unphysical).toBe(true);
  });

  it('gazda Ma > 0,3 sıkıştırılabilirlik uyarısı verir; sıvıda vermez', () => {
    const air = solveVenturi({ ...textbook, fluid: FLUIDS.air, v1: 6, a2: textbook.a1 / 25 });
    expect(air.v2).toBeCloseTo(150, 8);
    expect(air.mach2).toBeGreaterThan(0.3);
    expect(air.compressibilityWarning).toBe(true);
    expect(air.cavitating).toBe(false);

    const water = solveVenturi({ ...textbook, v1: 6, a2: textbook.a1 / 25 });
    expect(water.compressibilityWarning).toBe(false);
    expect(water.unphysical).toBe(true);
  });

  it('geçersiz girdide açık hata fırlatır', () => {
    expect(() => solveVenturi({ ...textbook, a2: 0 })).toThrow(RangeError);
    expect(() => solveVenturi({ ...textbook, v1: -1 })).toThrow(RangeError);
    expect(() => solveVenturi({ ...textbook, v1: Number.NaN })).toThrow(RangeError);
    expect(() => solveVenturi({ ...textbook, lossFraction: 1.5 })).toThrow(RangeError);
  });
});

describe('solveVenturi: yükseklik ve kayıp', () => {
  it('boğaz yükselirse statik basınç ρ·g·dz kadar daha düşer, toplam korunur', () => {
    const flat = solveVenturi(textbook);
    const raised = solveVenturi({ ...textbook, dz: 1 });
    expect(flat.p2Gauge - raised.p2Gauge).toBeCloseTo(1000 * G, 6);
    expect(raised.total2).toBeCloseTo(raised.total1, 6);
    expect(raised.p3Gauge).toBeCloseTo(textbook.p1Gauge - 1000 * G, 6);
  });

  it('kayıp varken çıkış basıncı geri kazanılamaz; boğaz değerleri değişmez', () => {
    const ideal = solveVenturi(textbook);
    const real = solveVenturi({ ...textbook, lossFraction: 0.1 });
    expect(real.p2Gauge).toBeCloseTo(ideal.p2Gauge, 6);
    expect(real.loss).toBeCloseTo(0.1 * 30_000, 6);
    expect(real.p3Gauge).toBeCloseTo(textbook.p1Gauge - 3000, 6);
    expect(real.total3).toBeCloseTo(real.total1 - 3000, 6);
  });
});

describe('boru profili', () => {
  it('karışım ağırlığı 0-1 aralığında, giriş/çıkışta 0, boğazda 1', () => {
    for (let i = 0; i <= 100; i++) {
      const w = throatBlend(i / 100);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
    }
    expect(throatBlend(PROFILE.station1)).toBe(0);
    expect(throatBlend(PROFILE.station2)).toBe(1);
    expect(throatBlend(PROFILE.station3)).toBe(0);
  });

  it('istasyonlardaki yerel değerler çözümle tutarlıdır', () => {
    const input: VenturiInput = { ...textbook, lossFraction: 0.1, dz: 0.5 };
    const r = solveVenturi(input);
    expect(areaAt(PROFILE.station2, input.a1, input.a2)).toBeCloseTo(input.a2, 12);
    expect(velocityAt(PROFILE.station2, input)).toBeCloseTo(r.v2, 10);
    expect(staticPressureAt(PROFILE.station1, input, r)).toBeCloseTo(r.p1Gauge, 6);
    expect(staticPressureAt(PROFILE.station2, input, r)).toBeCloseTo(r.p2Gauge, 6);
    expect(staticPressureAt(PROFILE.station3, input, r)).toBeCloseTo(r.p3Gauge, 6);
    expect(totalPressureAt(PROFILE.station3, r)).toBeCloseTo(r.total3, 6);
  });

  it('değişmez: boru boyunca debi sabittir (A·v)', () => {
    const q = textbook.a1 * textbook.v1;
    for (let i = 0; i <= 50; i++) {
      const x = i / 50;
      expect(areaAt(x, textbook.a1, textbook.a2) * velocityAt(x, textbook)).toBeCloseTo(q, 12);
    }
  });

  it('değişmez: ideal akışta p + ½ρv² boru boyunca sabittir (< 1 Pa sapma)', () => {
    const r = solveVenturi(textbook);
    for (let i = 0; i <= 50; i++) {
      const x = i / 50;
      const u = velocityAt(x, textbook);
      const total = staticPressureAt(x, textbook, r) + 0.5 * 1000 * u * u;
      expect(Math.abs(total - r.total1)).toBeLessThan(1);
    }
  });
});
