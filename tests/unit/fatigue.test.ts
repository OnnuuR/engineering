import { describe, expect, it } from 'vitest';
import { EXPONENTS, MATERIALS, amplitudeAt, cyclesToFailure, type MaterialId } from '@/lib/physics/fatigue';
import { AMPLITUDE_RANGES, SPEED, fatigueSim, parseFatigueParams } from '@/lib/sim/fatigue.sim';
import type { SimParams } from '@/lib/sim/types';

const IDS: MaterialId[] = ['steel', 'aluminium'];
const grid = (id: MaterialId) => {
  const { min, max, step } = AMPLITUDE_RANGES[id];
  return Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
};

describe('S-N eğrisinin fiziği', () => {
  it('üsler elle hesaptan: eğri 10³ çevrimde 0,9·σ_ç, bilinen noktada σ₁ yüksekliğindedir', () => {
    // Çelik: 3 onluk, 540/300 = 1,8. Alüminyum: log10(5·10⁵) = 5,699 onluk, 279/97 = 2,876.
    expect(EXPONENTS.steel).toBeCloseTo(3 / Math.log10(1.8), 9);
    expect(EXPONENTS.aluminium).toBeCloseTo(5.69897 / Math.log10(279 / 97), 5);
    expect([EXPONENTS.steel, EXPONENTS.aluminium].map((k) => k.toFixed(2))).toEqual(['11.75', '12.42']);
    expect(cyclesToFailure('steel', 540)).toBeCloseTo(1000, 6);
    expect(cyclesToFailure('aluminium', 279)).toBeCloseTo(1000, 6);
    expect(cyclesToFailure('aluminium', 97) / 5e8).toBeCloseTo(1, 12);
    // Cilalı çelikte dayanma sınırı çekme dayanımının yarısıdır.
    expect(MATERIALS.steel.anchor.stress).toBe(MATERIALS.steel.ultimate / 2);
  });

  it.each([
    ['steel', 390, 45_806], ['steel', 350, 163_393], ['steel', 315, 563_613], ['steel', 305, 823_446],
    ['aluminium', 200, 62_474], ['aluminium', 140, 5_244_100], ['aluminium', 100, 342_505_000],
  ] as const)('%s, %i MPa: %i çevrim', (id, amplitude, cycles) => {
    expect(cyclesToFailure(id, amplitude) / cycles).toBeCloseTo(1, 4);
  });

  it('ikinci yol: iki bilinen nokta arasında log-log doğru üzerinde ara değer aynı ömrü verir', () => {
    for (const id of IDS) {
      const { ultimate, anchor } = MATERIALS[id];
      const [x0, x1] = [Math.log10(0.9 * ultimate), Math.log10(anchor.stress)];
      for (const amplitude of grid(id).filter((value) => value > anchor.stress)) {
        const t = (Math.log10(amplitude) - x0) / (x1 - x0);
        expect(cyclesToFailure(id, amplitude) / 10 ** (3 + t * (Math.log10(anchor.life) - 3))).toBeCloseTo(1, 9);
      }
    }
  });

  it('çelikte dayanma sınırını aşmayan genlik kırmaz, aşan bir milyondan az çevrimde kırar; alüminyumda her genlik kırar', () => {
    for (const amplitude of grid('steel')) {
      const cycles = cyclesToFailure('steel', amplitude);
      if (amplitude <= 300) expect(cycles).toBe(Infinity);
      else expect(cycles > 1e4 && cycles < 1e6).toBe(true);
    }
    expect(cyclesToFailure('steel', 300 * (1 + 1e-12)) / 1e6).toBeCloseTo(1, 6);
    for (let amplitude = 1; amplitude < 279; amplitude++) expect(Number.isFinite(cyclesToFailure('aluminium', amplitude))).toBe(true);
  });

  it('genlik azaldıkça ömür uzar; aynı yüzde azalma eğik bölümün her yerinde ömrü aynı kata çıkarır', () => {
    for (const id of IDS) {
      const lives = grid(id).map((amplitude) => cyclesToFailure(id, amplitude));
      expect(lives.every((life, i) => i === 0 || life < lives[i - 1]! || (life === Infinity && lives[i - 1] === Infinity))).toBe(true);
    }
    for (const amplitude of [340, 360, 390]) expect(cyclesToFailure('steel', 0.9 * amplitude) / cyclesToFailure('steel', amplitude)).toBeCloseTo(3.4494, 3);
    // Eksendeki bir onluk, genlikte beşte birden az azalmadır.
    for (const id of IDS) expect(10 ** (-1 / EXPONENTS[id])).toBeGreaterThan(0.8);
  });

  it('eğrinin yüksekliği ömrün tersidir; çelikte bir milyon çevrimden sonra değişmez, alüminyumda hep iner', () => {
    for (const id of IDS)
      for (const amplitude of grid(id)) {
        const cycles = cyclesToFailure(id, amplitude);
        if (Number.isFinite(cycles)) expect(amplitudeAt(id, cycles)).toBeCloseTo(amplitude, 8);
      }
    const decades = [1e6, 1e7, 1e8, 1e9];
    expect(decades.map((cycles) => amplitudeAt('steel', cycles))).toEqual([300, 300, 300, 300]);
    const falling = decades.map((cycles) => amplitudeAt('aluminium', cycles));
    expect(falling.every((value, i) => i === 0 || value < falling[i - 1]!)).toBe(true);
  });

  it('anlamsız girdi hata verir', () => {
    for (const bad of [0, -5, Number.NaN]) {
      expect(() => cyclesToFailure('steel', bad)).toThrow(RangeError);
      expect(() => amplitudeAt('steel', bad)).toThrow(RangeError);
    }
    for (const params of [{ material: 'copper' }, { amplitude: '350' }, { amplitude: 0 }] as unknown as SimParams[]) expect(() => fatigueSim.solve(params)).toThrow(TypeError);
  });
});

describe('fatigue tanımı', () => {
  it('kaydırıcının bütün aralığı akma dayanımının altında ve 10³ çevrimin çok üstündedir', () => {
    for (const id of IDS) {
      expect(AMPLITUDE_RANGES[id].max).toBeLessThan(MATERIALS[id].yield);
      expect(cyclesToFailure(id, AMPLITUDE_RANGES[id].max)).toBeGreaterThan(1e4);
      expect(fatigueSim.range('amplitude', { material: id })).toEqual(AMPLITUDE_RANGES[id]);
    }
    expect(() => fatigueSim.range('material', {})).toThrow('sayısal bir parametre değil');
    // Kontrolün altında görünen satır bunu söyler.
    expect(fatigueSim.params.map(({ hint }) => hint)).toEqual([undefined, 'Kaydırıcı iki malzemede de akma dayanımının altında kalır.']);
  });

  it('malzeme değişince genlik yeni aralığa oturur, ortak aralıktaki değer kalır; bozuk değer onarılır', () => {
    const move = (patch: SimParams, from: SimParams) => fatigueSim.normalize(patch, from);
    expect(move({ material: 'aluminium' }, { material: 'steel', amplitude: 315 })).toEqual({ material: 'aluminium', amplitude: 220 });
    expect(move({ material: 'steel' }, { material: 'aluminium', amplitude: 140 })).toEqual({ material: 'steel', amplitude: 200 });
    expect(move({ material: 'aluminium' }, { material: 'steel', amplitude: 210 })).toEqual({ material: 'aluminium', amplitude: 210 });
    expect(move({ amplitude: Number.NaN }, { material: 'steel', amplitude: 333.4 })).toEqual({ material: 'steel', amplitude: 333 });
    expect(fatigueSim.normalize({ material: 'x', amplitude: 999 })).toEqual({ material: 'steel', amplitude: 390 });
    expect(parseFatigueParams({ amplitude: 500 }).amplitude).toBe(500);
  });

  it('büyüklükler: ömür bin çevrim, süre dakikada 3000 çevrimle; alüminyumun dayanma sınırı yoktur', () => {
    expect(SPEED).toBe(3000);
    const steel = fatigueSim.solve({ material: 'steel', amplitude: 350 });
    expect(steel).toMatchObject({ amplitude: 350, limit: 300, yield: 400, ultimate: 600, endless: false });
    expect(steel.life as number).toBeCloseTo(163.393, 2);
    expect(steel.minutes as number).toBeCloseTo(54.46, 2);
    expect(fatigueSim.solve({ material: 'steel', amplitude: 300 })).toMatchObject({ life: Infinity, minutes: Infinity, endless: true });
    expect(fatigueSim.solve({ material: 'aluminium', amplitude: 95 })).toMatchObject({ limit: Number.NaN, yield: 276, ultimate: 310, endless: false });
  });
});
