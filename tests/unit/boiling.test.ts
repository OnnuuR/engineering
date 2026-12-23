import { describe, expect, it } from 'vitest';
import { LEIDENFROST, NUCLEATE, ONSET, PEAK, Q_MAX, Q_MIN, atExcess, atFlux, convectionFlux, filmFlux } from '@/lib/physics/boiling';
import { DT_RANGE, Q_RANGE, START_FLUX, boilingSim, parseBoilingParams } from '@/lib/sim/boiling.sim';
import type { SimParams } from '@/lib/sim/types';

const range = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);

describe('kaynama eğrisinin fiziği', () => {
  it('katsayılar yuvarlak ders kitabı özellikleriyle elle yapılan hesaba uyar', () => {
    // Su, 100 °C, yuvarlatılmış: μ 2,8e-4; hfg 2,257e6; ρs 958; ρb 0,6; σ 0,059; cp 4217; Pr 1,75.
    const lift = 9.81 * (958 - 0.6);
    const rohsenow = 2.8e-4 * 2.257e6 * Math.sqrt(lift / 0.059) * (4217 / (0.013 * 2.257e6 * 1.75)) ** 3;
    expect(NUCLEATE / rohsenow).toBeCloseTo(1, 1);
    const zuber = 0.149 * 2.257e6 * 0.6 * ((0.059 * lift) / 0.36) ** 0.25;
    expect(Q_MAX / zuber).toBeCloseTo(1, 1);
    expect(Q_MIN / (0.09 * 2.257e6 * 0.6 * ((0.059 * lift) / 958.6 ** 2) ** 0.25)).toBeCloseTo(1, 1);
    // Mertebeler: tepe 1 MW/m², en düşük akı 20 kW/m² dolayında.
    expect(Q_MAX / 1000).toBeCloseTo(1260.7, 0);
    expect(Q_MIN / 1000).toBeCloseTo(19.0, 1);
  });

  it('film kolu, buharın film sıcaklığındaki özellikleriyle elle yapılan hesaba uyar', () => {
    // ΔTe 200 °C: film 200 °C'de; ρ 0,4664, cp 1976, μ 1,62e-5, k 0,03344.
    const length = Math.sqrt(0.0589 / (9.81 * 957.8));
    const h = 0.425 * ((0.03344 ** 3 * 0.4664 * 9.81 * 957.9 * (2.2565e6 + 0.5 * 1976 * 200)) / (1.62e-5 * 200 * length)) ** 0.25;
    const radiation = (0.8 * 5.67e-8 * (573.15 ** 4 - 373.15 ** 4)) / 200;
    expect(filmFlux(200) / ((h + 0.75 * radiation) * 200)).toBeCloseTo(1, 2);
  });

  it('eğri kollar arasında süreklidir; sınırlar sırasıyla dizilir', () => {
    expect(ONSET).toBeLessThan(PEAK);
    expect(PEAK).toBeLessThan(LEIDENFROST);
    expect([Math.round(PEAK), Math.round(LEIDENFROST)]).toEqual([21, 77]);
    expect(convectionFlux(ONSET)).toBeCloseTo(NUCLEATE * ONSET ** 3, 6);
    for (const [at, flux] of [[PEAK, Q_MAX], [LEIDENFROST, Q_MIN]] as const)
      for (const side of [1 - 1e-7, 1 + 1e-7]) expect(atExcess(at * side).flux / flux).toBeCloseTo(1, 5);
  });

  it('akı tepeye kadar artar, Leidenfrost noktasına kadar düşer, sonra yeniden artar', () => {
    const wrong: number[] = [];
    for (let dt = 0.5; dt < 2000; dt *= 1.01) {
      const [a, b] = [atExcess(dt), atExcess(dt * 1.001)];
      if (a.regime === b.regime && b.flux > a.flux !== (a.regime !== 'transition')) wrong.push(dt);
    }
    expect(wrong).toEqual([]);
  });

  it('akıdan bulunan nokta eğrinin üstündedir; iki kararlı kol aynı akıyı farklı sıcaklıkta geçirir', () => {
    for (const q of range(Q_RANGE)) {
      const [low, film] = [atFlux(q * 1000, false), atFlux(q * 1000, true)];
      for (const point of [low, film]) {
        expect(atExcess(point.excess).flux / point.flux).toBeCloseTo(1, 6);
        expect(point.regime).not.toBe('transition');
      }
      const two = q * 1000 > Q_MIN && q * 1000 <= Q_MAX;
      expect(film.excess > low.excess).toBe(two);
      if (two) expect([low.excess < PEAK, film.excess >= LEIDENFROST]).toEqual([true, true]);
    }
  });

  it('anlamsız girdi hata verir', () => {
    for (const bad of [0, -1, NaN]) {
      expect(() => atExcess(bad)).toThrow(RangeError);
      expect(() => atFlux(bad, false)).toThrow(RangeError);
    }
    for (const params of [{ mode: 'x' }, { dt: '5' }, { q: 0 }, { film: 1 }] as unknown as SimParams[]) expect(() => boilingSim.solve(params)).toThrow(TypeError);
  });
});

describe('boiling tanımı', () => {
  const start = boilingSim.normalize({});
  const move = (patch: SimParams, from: SimParams) => boilingSim.normalize(patch, from);
  const solve = (params: SimParams) => boilingSim.solve(params) as Record<string, number | boolean>;

  it('histerezis: tepe aşılınca film koluna sıçrar, güç kısılınca orada kalır, en düşük akının altında geri döner', () => {
    let state = move({ mode: 'guc' }, start);
    expect(state).toMatchObject({ q: START_FLUX, film: false });
    const up: number[] = [];
    for (let q = 100; q <= 1300; q += 10) {
      state = move({ q }, state);
      up.push(solve(state).surface as number);
      expect(state.film).toBe(q * 1000 > Q_MAX);
    }
    // Sıçrama: 1260'tan 1270 kW/m²'ye geçerken yüzey bin dereceden çok ısınır.
    const at = up.length - 4;
    expect(up[at]! - up[at - 1]!).toBeGreaterThan(1000);
    for (let q = 1300; q >= 20; q -= 10) {
      state = move({ q }, state);
      expect(solve(state).onFilm).toBe(true);
    }
    state = move({ q: 10 }, state);
    expect(solve(state)).toMatchObject({ onFilm: false });
    state = move({ q: 300 }, state);
    expect(solve(state).surface).toBeLessThan(115);
  });

  it('kip değişince ısıtıcı baştan açılır; sıcaklık kipinde film geçmişi sonucu değiştirmez', () => {
    const burnt = move({ q: 1300 }, move({ mode: 'guc' }, start));
    expect(burnt.film).toBe(true);
    const back = move({ mode: 'guc' }, move({ mode: 'sicaklik' }, burnt));
    expect(back).toMatchObject({ q: START_FLUX, film: false });
    expect(solve({ ...start, film: true })).toEqual(solve(start));
  });

  it('su her durumda 100 °C; erime bayrağı 1085 °C ile karşılaştırır', () => {
    for (const dt of range(DT_RANGE)) expect(solve({ mode: 'sicaklik', dt })).toMatchObject({ water: 100, surface: 100 + dt, melted: false });
    for (const film of [false, true]) for (const q of range(Q_RANGE)) {
      const s = solve({ mode: 'guc', q, film });
      expect(s.water).toBe(100);
      expect(s.melted).toBe((s.surface as number) > 1085);
    }
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır', () => {
    expect(boilingSim.normalize({ mode: 'yok', dt: 999, q: 14, film: 'x' } as SimParams)).toEqual({ mode: 'sicaklik', dt: 250, q: 10, film: false });
    expect(move({ dt: NaN }, move({ dt: 33.4 }, start)).dt).toBe(33);
    expect(parseBoilingParams({ dt: 600 }).dt).toBe(600);
    expect(() => boilingSim.range('mode', start)).toThrow('sayısal bir parametre değil');
  });
});
