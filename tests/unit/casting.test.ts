import { describe, expect, it } from 'vitest';
import { MARGIN, MOULD, cavityPlace, cylinder, cylinderShell, modulus, plate, plateShell, solidFraction, solidificationTime } from '@/lib/physics/casting';
import { castingSim, parseCastingParams, type CastingParams } from '@/lib/sim/casting.sim';
import { formatById } from '@/lib/sim/display';
import type { SimParams } from '@/lib/sim/types';

const THICKNESSES = [2, 2.5, 3, 3.5, 4, 4.5, 5];
const DIAMETERS = Array.from({ length: 25 }, (_, i) => i / 2);
const FRACTIONS = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.97, 0.999, 1];

describe('Chvorinov kuralı: elle hesaplanmış değerler', () => {
  it('levha 20 × 20 cm: hacim 400t, yüzey 800 + 80t; silindir: M = D/6', () => {
    expect(plate(2)).toEqual({ volume: 800, surface: 960 });
    expect(plate(5)).toEqual({ volume: 2000, surface: 1200 });
    // 2 / 3 / 4 / 5 cm: M = 10/12, 15/13, 20/14, 25/15.
    for (const [t, m, minutes] of [[2, 0.83, 2.1], [3, 1.15, 4.0], [4, 1.43, 6.1], [5, 1.67, 8.3]] as const) {
      expect(modulus(plate(t)), `${t} cm`).toBeCloseTo((20 * t) / (40 + 4 * t), 12);
      expect(modulus(plate(t))).toBeCloseTo(m, 2);
      expect(solidificationTime(modulus(plate(t)))).toBeCloseTo(minutes, 1);
    }
    for (const [d, m, minutes] of [[8, 1.33, 5.3], [10, 1.67, 8.3], [12, 2, 12]] as const) {
      expect(modulus(cylinder(d)), `${d} cm`).toBeCloseTo(d / 6, 12);
      expect(modulus(cylinder(d))).toBeCloseTo(m, 2);
      expect(solidificationTime(modulus(cylinder(d)))).toBeCloseTo(minutes, 1);
    }
    expect(cylinder(8).volume).toBeCloseTo(402.12, 2);
    expect(cylinder(8).surface).toBeCloseTo(301.59, 2);
    expect(modulus(cylinder(0))).toBe(0);
  });

  it('kapının iki parçası: silindir, yarısı kadar metalle 2,56 kat geç katılaşır; üs 1,5 olsa da en az iki kat', () => {
    const [slab, round] = [modulus(plate(2)), modulus(cylinder(8))];
    expect(solidificationTime(round) / solidificationTime(slab)).toBeCloseTo(2.56, 10);
    expect(plate(2).volume / cylinder(8).volume).toBeCloseTo(1.99, 2);
    expect((round / slab) ** 1.5).toBeGreaterThan(2);
  });
});

describe('Chvorinov kuralı: değişmezler', () => {
  it('modül iki katıysa süre dört katıdır; cismi boyca büyütmek modülü aynı oranda büyütür', () => {
    expect(solidificationTime(2.6) / solidificationTime(1.3)).toBeCloseTo(4, 12);
    const cube = (a: number) => modulus({ volume: a ** 3, surface: 6 * a ** 2 });
    expect(cube(10) / cube(5)).toBeCloseTo(2, 12);
    for (const d of [3, 7.5]) expect(modulus(cylinder(2 * d)) / modulus(cylinder(d))).toBeCloseTo(2, 12);
  });

  it('ikinci yol: yarı sonsuz kumun ısı iletim denklemi sayısal çözülünce süreler modülün karesiyle orantılı çıkar', () => {
    // Yüzeyi birim sıcaklıkta tutulan kum; birim yüzeyden geçen ısı, kumda biriken ısıdır. Parça, ısısı (hacmiyle
    // orantılı) bitince katıdır: birim yüzey başına M kadar ısı gerekir.
    const [dx, dt] = [0.05, 0.001];
    const sand = new Float64Array(260);
    sand[0] = 1;
    const need = 1.2;
    const wanted = [modulus(plate(2)), modulus(cylinder(8)), modulus(plate(4))];
    const found: number[] = [];
    for (let step = 1; found.length < wanted.length && step < 6000; step++) {
      const old = Float64Array.from(sand);
      for (let i = 1; i < sand.length - 1; i++) sand[i] = old[i]! + (dt / dx ** 2) * (old[i - 1]! - 2 * old[i]! + old[i + 1]!);
      const stored = dx * (sand.reduce((sum, value) => sum + value, 0) - 0.5);
      while (found.length < wanted.length && stored >= need * wanted[found.length]!) found.push(step * dt);
    }
    expect(found).toHaveLength(3);
    const [thin, round, thick] = found as [number, number, number];
    expect(round / thin).toBeCloseTo(2.56, 1);
    expect(thick / thin / (solidificationTime(wanted[2]!) / solidificationTime(wanted[0]!))).toBeCloseTo(1, 1);
  });

  it('kabuk her yüzeyde aynı kalınlıktadır ve içte (1 − f) kadar hacim bırakır; süre dolunca ortada kapanır', () => {
    for (const f of FRACTIONS) {
      for (const t of THICKNESSES) {
        const x = plateShell(t, f);
        expect((20 - 2 * x) ** 2 * (t - 2 * x), `levha ${t}, f ${f}`).toBeCloseTo((1 - f) * 400 * t, 6);
      }
      for (const d of DIAMETERS) expect((d - 2 * cylinderShell(d, f)) ** 3, `silindir ${d}, f ${f}`).toBeCloseTo((1 - f) * d ** 3, 6);
    }
    expect(plateShell(3, 1)).toBeCloseTo(1.5, 9);
    expect(cylinderShell(8, 1)).toBe(4);
  });

  it('kabuk başta iki parçada da aynı hızla yürür: x = √(süre/B); katı payı sürenin kareköküdür', () => {
    const elapsed = 0.02;
    const flat = Math.sqrt(elapsed / MOULD);
    const slab = plateShell(3, solidFraction(elapsed, solidificationTime(modulus(plate(3)))));
    const round = cylinderShell(10, solidFraction(elapsed, solidificationTime(modulus(cylinder(10)))));
    for (const x of [slab, round]) expect(x / flat).toBeCloseTo(1, 1);
    expect(solidFraction(1, 4)).toBe(0.5);
    expect([solidFraction(4, 4), solidFraction(9, 4), solidFraction(0, 0)]).toEqual([1, 1, 1]);
  });

  it('katı payı gittikçe yavaş artar; silindirin kabuğu ise katı payı 0,6\'yı geçince hızlanır', () => {
    // x = (D/2)(1 − (1 − √τ)^(1/3)), τ = süre/t_s: türevi (1 − √τ)^(−2/3)/√τ ile orantılıdır ve √τ = 0,6'da en küçüktür.
    const speed = (of: (f: number) => number, tau: number) => (of(solidFraction(tau + 1e-5, 1)) - of(solidFraction(tau - 1e-5, 1))) / 2e-5;
    const taus = [0.05, 0.1, 0.2, 0.3, 0.36, 0.45, 0.6, 0.8, 0.95, 0.99];
    const [solid, shell] = [(f: number) => f, (f: number) => cylinderShell(8, f)].map((of) => taus.map((tau) => speed(of, tau))) as [number[], number[]];
    expect(solid).toEqual([...solid].sort((a, b) => b - a));
    expect(taus[shell.indexOf(Math.min(...shell))]).toBe(0.36);
    expect(shell.at(-1)! / Math.min(...shell)).toBeGreaterThan(5);
  });

  it('boşluğun yeri: oran 1\'in altında parçada, 1-1,2 arasında kesin değil, 1,2 ve üstünde besleyicide', () => {
    const place = [0, 0.99, 1 - 1e-12, 1, 1.19, 1.2 - 1e-12, 1.2, 2].map(cavityPlace);
    expect(place).toEqual(['plate', 'plate', 'unsure', 'unsure', 'unsure', 'riser', 'riser', 'riser']);
    expect(MARGIN).toBe(1.2);
  });
});

describe('döküm simülasyonu', () => {
  const solve = (p: Partial<CastingParams> = {}) => castingSim.solve({ time: 0, d: 8, t: 2, ...p });
  const grid = THICKNESSES.flatMap((t) => DIAMETERS.map((d) => ({ t, d })));

  it('büyüklükler modeldendir', () => {
    expect(solve({ time: 5.5 })).toEqual({
      time: 5.5, d: 8, t: 2,
      plateVolume: 800, plateSurface: 960, plateModulus: expect.closeTo(0.8333, 4), plateTime: expect.closeTo(2.0833, 4), plateSolid: 100,
      riserVolume: expect.closeTo(402.12, 2), riserSurface: expect.closeTo(301.59, 2), riserModulus: expect.closeTo(1.3333, 4), riserTime: expect.closeTo(5.3333, 4), riserSolid: 100,
      ratio: expect.closeTo(1.6, 6), timeRatio: expect.closeTo(2.56, 6), gap: 3.25, shrink: 24, needed: 6, done: true, sound: true,
    });
    // 1 dk: katı payları √(1/2,083) ve √(1/5,333).
    expect(solve({ time: 1 })).toMatchObject({ plateSolid: expect.closeTo(69.28, 2), riserSolid: expect.closeTo(43.3, 2), done: false });
    expect(solve({ d: 0, time: 3 })).toMatchObject({ riserVolume: 0, riserTime: 0, ratio: 0, plateSolid: 100, done: true, sound: false });
    expect(castingSim.quantities.shrink!.unit).toBe('cm³');
  });

  it('parça, tablonun yazdığı süreye gelince bütünüyle katıdır, bir adım önce değildir', () => {
    const wrong: string[] = [];
    for (const { t, d } of grid)
      for (const piece of ['plate', 'riser'] as const) {
        if (piece === 'riser' && d === 0) continue;
        const said = Number(formatById(castingSim, solve({ t, d }), `${piece}Time`).replace(/\s*dk$/u, '').replace(',', '.'));
        const solidAt = (time: number) => solve({ t, d, time: Math.round(time * 10) / 10 })[`${piece}Solid`] as number;
        if (solidAt(said) !== 100) wrong.push(`${piece} t ${t} D ${d}: ${said} dk'da katı değil`);
        if (said >= 0.1 && solidAt(said - 0.1) >= 100) wrong.push(`${piece} t ${t} D ${d}: ${said} dk'dan önce katı`);
      }
    expect(wrong).toEqual([]);
    // Kaydırıcının sonunda her durumda bütün metal katıdır.
    for (const { t, d } of grid) expect(solve({ t, d, time: 12 }).done).toBe(true);
  });

  it('1,2 kuralına yeten en küçük çaplar; oranın yazılan değeri yeri yanlış göstermez', () => {
    const smallest = THICKNESSES.map((t) => DIAMETERS.find((d) => solve({ t, d }).sound));
    expect(smallest).toEqual([6, 7.5, 8.5, 9.5, 10.5, 11.5, 12]);
    for (const [i, t] of THICKNESSES.entries()) {
      const needed = solve({ t }).needed as number;
      expect(needed).toBeCloseTo(7.2 * ((20 * t) / (40 + 4 * t)), 6);
      expect(smallest[i]! - needed, `${t} cm`).toBeGreaterThanOrEqual(-1e-9);
      expect(smallest[i]! - needed).toBeLessThan(0.5);
    }
    for (const p of grid) {
      const q = solve(p);
      const said = Number(formatById(castingSim, q, 'ratio').replace(',', '.'));
      expect(cavityPlace(said), JSON.stringify(p)).toBe(cavityPlace(q.ratio as number));
    }
  });

  it('etkileşim değeri aralığa ve adıma oturur; hesap yolu kırpmaz, anlamsız değeri reddeder', () => {
    expect(castingSim.normalize({})).toEqual({ time: 0, d: 8, t: 2 });
    expect(castingSim.normalize({ time: 5.4999, d: 10.3, t: 9 })).toEqual({ time: 5.5, d: 10.5, t: 5 });
    expect(castingSim.normalize({ time: 'çok', d: -1 }, { time: 3.3, d: 4, t: 3 })).toEqual({ time: 3.3, d: 0, t: 3 });
    for (let i = 0; i <= 120; i++) expect(castingSim.normalize({ time: i * 0.1 }).time).toBe(i / 10);
    expect(parseCastingParams({ time: 20 }).time).toBe(20);
    const unreadable: SimParams[] = [{ time: -1 }, { d: -0.5 }, { t: 0 }, { t: Number.NaN }, { d: '8' }];
    for (const bad of unreadable) expect(() => castingSim.solve(bad), JSON.stringify(bad)).toThrow(/geçersiz/);
    expect(() => castingSim.range('mould', {})).toThrow(/sayısal/);
    const say = castingSim.params.find(({ id }) => id === 'd')!;
    expect(say.kind === 'number' && [say.valueText!(0), say.valueText!(10.5)]).toEqual(['besleyici yok', '10,5\u202fcm']);
  });
});
