import { describe, expect, it } from 'vitest';
import { decayLength, excessShare, finHeat, idealHeat, type Fin } from '@/lib/physics/fin';
import { AIR, CONDUCTIVITY, FIN_RANGES, ROOT, THICKNESS, WIDTH, finOf, finSim, parseFinParams, type FinParams, type Material } from '@/lib/sim/fin.sim';
import type { SimParams } from '@/lib/sim/types';

const values = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const MATERIALS = ['bakir', 'aluminyum', 'celik'] as const satisfies readonly Material[];
const START: FinParams = { pieces: 1, length: 10, material: 'aluminyum', h: 50 };
/** Sayfadaki bütün durumlar */
const GRID: FinParams[] = MATERIALS.flatMap((material) =>
  values(FIN_RANGES.h).flatMap((h) => values(FIN_RANGES.length).flatMap((length) => values(FIN_RANGES.pieces).map((pieces) => ({ pieces, length, material, h })))),
);
const solve = (patch: Partial<FinParams> = {}) => finSim.solve({ ...START, ...patch }) as Record<string, number>;

/**
 * İkinci yol: kanatçık ince dilimlere bölünür ve her dilimin ısı dengesi yazılır (soldan giren = sağdan çıkan + iki
 * yüzden kaçan; son dilimin ucundan ısı geçmez). Kapalı formül, cosh ve tanh kullanılmaz.
 */
function balance({ length, thickness, width, k, h }: Fin, excess: number, slices = 4000) {
  const dx = length / slices;
  const inside = (k * width * thickness) / dx;
  const leak = 2 * h * width * dx;
  // Üçgen denklem takımı, uçtan köke: her dilimin sıcaklığı bir öncekinin katıdır.
  const ratio = new Float64Array(slices + 1);
  for (let i = slices; i >= 1; i--) {
    const onward = i === slices ? 0 : inside * (1 - ratio[i + 1]!);
    ratio[i] = inside / (inside + onward + (i === slices ? leak / 2 : leak));
  }
  let [theta, out] = [excess, (leak / 2) * excess];
  const profile = [excess];
  for (let i = 1; i <= slices; i++) {
    theta *= ratio[i]!;
    profile.push(theta);
    out += (i === slices ? leak / 2 : leak) * theta;
  }
  return { in: inside * (excess - profile[1]!) + (leak / 2) * excess, out, profile };
}

describe('kanatçık modeli', () => {
  it('taban değerler elle: 1 mm alüminyum, h = 50; ℓ = √0,002 m, 10 cm tek parça 26,2 W', () => {
    const fin = finOf(START);
    expect(fin).toEqual({ length: 0.1, thickness: 0.001, width: 0.1, k: 200, h: 50 });
    expect(decayLength(fin)).toBeCloseTo(Math.sqrt(0.002), 12);
    // w·60·√(2·50·200·0,001) = 0,1 × 60 × 4,472 = 26,83 W; tanh(2,236) = 0,9774
    expect(finHeat(fin, 60)).toBeCloseTo(26.8328 * 0.977407, 3);
    expect(idealHeat(fin, 60)).toBeCloseTo(60, 12);
    expect(excessShare(fin, 0)).toBe(1);
    expect(20 + 60 * excessShare(fin, 0.1)).toBeCloseTo(32.68, 2);
  });

  it('dilim dilim ısı dengesi aynı ısıyı, aynı uç sıcaklığını ve yol boyunca aynı eğriyi verir', () => {
    for (const patch of [{}, { pieces: 2 }, { pieces: 4 }, { length: 20 }, { material: 'celik' }, { material: 'bakir', h: 10 }, { material: 'celik', h: 100, length: 4 }] as Partial<FinParams>[]) {
      const fin = finOf({ ...START, ...patch });
      const found = balance(fin, 60);
      const name = JSON.stringify(patch);
      expect(found.in / found.out, name).toBeCloseTo(1, 8);
      expect(finHeat(fin, 60) / found.out, name).toBeCloseTo(1, 4);
      for (const share of [0.1, 0.25, 0.5, 0.75, 1]) expect(60 * excessShare(fin, share * fin.length), `${name} ${share}`).toBeCloseTo(found.profile[4000 * share]!, 2);
    }
  });

  it('kökten giren ısı yüzeyden çıkan ısıdır: eğrinin altındaki alan × 2hw, bütün ızgarada', () => {
    const wrong: string[] = [];
    for (const state of GRID) {
      const fin = finOf(state);
      const steps = 400;
      // Simpson toplamı
      let area = 0;
      for (let i = 0; i <= steps; i++) area += (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) * excessShare(fin, (fin.length * i) / steps);
      const out = (2 * fin.h * fin.width * 60 * area * fin.length) / (3 * steps);
      if (Math.abs(out / finHeat(fin, 60) - 1) > 1e-4) wrong.push(JSON.stringify(state));
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('uca doğru hep soğur; verim boyla düşer, atılan ısı boyla artar ama sınırı vardır', () => {
    for (const material of MATERIALS) {
      const long = finOf({ ...START, material, length: 20 });
      const shares = Array.from({ length: 21 }, (_, i) => excessShare(long, (long.length * i) / 20));
      shares.slice(1).forEach((share, i) => expect(share).toBeLessThan(shares[i]!));
      let [heat, efficiency] = [0, 1];
      for (const length of values(FIN_RANGES.length)) {
        const q = solve({ material, length });
        expect(q.heat!).toBeGreaterThan(heat);
        expect(q.efficiency!).toBeLessThan(efficiency);
        [heat, efficiency] = [q.heat!, q.efficiency!];
      }
      expect(heat).toBeLessThan(WIDTH * 60 * Math.sqrt(2 * 50 * CONDUCTIVITY[material] * THICKNESS));
    }
  });

  it('sönme boyu cetveldir: boyu ℓ olan sonsuz uzunun %76\'sını, 2ℓ olan %96\'sını atar; ℓ her birinde fark 1/e\'ye iner', () => {
    for (const material of MATERIALS) {
      const base = finOf({ ...START, material });
      const decay = decayLength(base);
      const most = finHeat({ ...base, length: 40 * decay }, 60);
      expect(finHeat({ ...base, length: decay }, 60) / most).toBeCloseTo(0.7616, 4);
      expect(finHeat({ ...base, length: 2 * decay }, 60) / most).toBeCloseTo(0.964, 3);
      expect(excessShare({ ...base, length: 40 * decay }, decay)).toBeCloseTo(0.368, 3);
    }
  });

  it('k ya da kalınlık dört katına çıkınca ℓ iki katına çıkar, h dört katına çıkınca yarıya iner', () => {
    const fin = finOf(START);
    const decay = decayLength(fin);
    expect(decayLength({ ...fin, k: 4 * fin.k }) / decay).toBeCloseTo(2, 12);
    expect(decayLength({ ...fin, thickness: 4 * fin.thickness }) / decay).toBeCloseTo(2, 12);
    expect(decayLength({ ...fin, h: 4 * fin.h }) / decay).toBeCloseTo(0.5, 12);
  });

  it('aynı boyu ortadan kesmek her durumda daha çok ısı attırır: 1,02-2,00 kat; iki kat uzatmak en çok 1,86 kat', () => {
    const cut: number[] = [];
    const stretch: number[] = [];
    for (const state of GRID.filter(({ pieces }) => pieces === 1)) {
      const one = solve(state).heat!;
      cut.push(solve({ ...state, pieces: 2 }).heat! / one);
      if (state.length <= 10) stretch.push(solve({ ...state, length: 2 * state.length }).heat! / one);
    }
    expect([Math.min(...cut), Math.max(...cut)].map((x) => x.toFixed(2))).toEqual(['1.02', '2.00']);
    expect([Math.min(...stretch), Math.max(...stretch)].map((x) => x.toFixed(2))).toEqual(['1.00', '1.86']);
  });

  it('varsayımlar bütün ızgarada tutar: ucu saymamanın hatası %5\'in, kalınlık boyunca Biot sayısı 0,1\'in altındadır', () => {
    let [error, biot] = [0, 0];
    for (const state of GRID) {
      const fin = finOf(state);
      const u = fin.length / decayLength(fin);
      // Ucu da ısı atan kanatçığın kapalı çözümü
      const b = (fin.h * decayLength(fin)) / fin.k;
      const open = WIDTH * 60 * Math.sqrt(2 * fin.h * fin.k * THICKNESS) * ((Math.sinh(u) + b * Math.cosh(u)) / (Math.cosh(u) + b * Math.sinh(u)));
      error = Math.max(error, 1 - finHeat(fin, 60) / open);
      biot = Math.max(biot, (fin.h * THICKNESS) / 2 / fin.k);
    }
    expect(error).toBeGreaterThan(0.04);
    expect(error).toBeLessThan(0.05);
    expect(biot).toBeLessThan(0.004);
  });

  it('anlamsız girdiyi reddeder', () => {
    const fin = finOf(START);
    for (const bad of [{ length: 0 }, { thickness: -1 }, { k: Number.NaN }, { h: 0 }, { width: Infinity }]) expect(() => finHeat({ ...fin, ...bad }, 60)).toThrow(RangeError);
    expect(() => excessShare(fin, 0.11)).toThrow(RangeError);
    expect(() => idealHeat({ ...fin, h: -5 }, 60)).toThrow(RangeError);
  });
});

describe('kanatçık simülasyonu', () => {
  it('kapının iki durumu ve hazır ayarların sayıları', () => {
    // [parça, boy, malzeme] → [parça boyu, ℓ, Q, η, uç]; ör. n = 2: 2 × 26,83 W × tanh(5/4,472)
    const rows: Array<[number, number, Material, number[]]> = [
      [1, 10, 'aluminyum', [10, 4.47, 26.23, 0.437, 32.68]],
      [2, 10, 'aluminyum', [5, 4.47, 43.3, 0.722, 55.44]],
      [3, 10, 'aluminyum', [3.33, 4.47, 50.9, 0.848, 66.48]],
      [4, 10, 'aluminyum', [2.5, 4.47, 54.44, 0.907, 71.71]],
      [1, 20, 'aluminyum', [20, 4.47, 26.83, 0.224, 21.37]],
      [1, 10, 'celik', [10, 1.22, 7.35, 0.122, 20.03]],
      [1, 10, 'bakir', [10, 6.32, 34.87, 0.581, 43.69]],
    ];
    for (const [pieces, length, material, expected] of rows) {
      const q = solve({ pieces, length, material });
      const seen = [q.piece!, q.decay!, q.heat!, q.efficiency!, q.tip!];
      seen.forEach((value, i) => expect(value, `${material} ${length} ${pieces}`).toBeCloseTo(expected[i]!, i === 3 ? 3 : 2));
      expect([q.root, q.air, q.k]).toEqual([ROOT, AIR, CONDUCTIVITY[material]]);
    }
    expect([solve().ideal, solve({ pieces: 4 }).ideal, solve({ length: 20 }).ideal]).toEqual([expect.closeTo(60, 9), expect.closeTo(60, 9), expect.closeTo(120, 9)]);
  });

  it('sönme boyu 0,87-14,1 cm arasında kalır; Q hiçbir durumda sınırını aşmaz, parça sayısı sınırı değiştirmez', () => {
    const all = GRID.map((state) => solve(state));
    expect([Math.min(...all.map((q) => q.decay!)), Math.max(...all.map((q) => q.decay!))].map((x) => x.toFixed(2))).toEqual(['0.87', '14.14']);
    expect(all.filter((q) => !(q.heat! < q.ideal!) || !(q.tip! > AIR && q.tip! < ROOT))).toEqual([]);
    expect(Math.max(...all.map((q) => q.ideal!))).toBeCloseTo(240, 9);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve anlamsız değerde hata verir', () => {
    expect(finSim.normalize({ pieces: 9, length: 2, h: 44, material: 'altin' })).toEqual({ pieces: 4, length: 4, h: 40, material: 'aluminyum' });
    // Gösteri ara değer yazar: parça sayısı hep tam sayıdır.
    expect([1.2, 1.49, 1.5, 1.9].map((pieces) => finSim.normalize({ pieces }).pieces)).toEqual([1, 1, 2, 2]);
    expect(finSim.normalize({ length: 'x' }, { pieces: 3, length: 7, h: 20, material: 'celik' })).toEqual({ pieces: 3, length: 7, h: 20, material: 'celik' });
    expect(parseFinParams({ length: 30 }).length).toBe(30);
    for (const bad of [{ pieces: 1.5 }, { pieces: 0 }, { length: -1 }, { h: 0 }, { material: 'altin' }, { h: 'x' }] as SimParams[]) expect(() => finSim.solve(bad)).toThrow(TypeError);
  });
});
