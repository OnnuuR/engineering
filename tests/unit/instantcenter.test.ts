import { describe, expect, it } from 'vitest';
import { centerDepth, distanceToCenter, regimeOf, spokePoint, streakLength, velocityAt, type Vec } from '@/lib/physics/instantcenter';
import { instantcenterSim, parseInstantcenterParams, rimPlace } from '@/lib/sim/instantcenter.sim';
import type { SimParams } from '@/lib/sim/types';

/**
 * İkinci yol: noktanın yeri burada ürün kodundan bağımsız, zamanın işlevi olarak yazılır (göbek ilerler, tel saat
 * yönünde döner); hız ve ivme merkezi farkla, yol küçük adımların toplamıyla ölçülür.
 */
const place = (rho: number, phi: number, v: number, omega: number) => (t: number): Vec => {
  const angle = (phi * Math.PI) / 180 + omega * t;
  return [v * t + rho * Math.sin(angle), rho * Math.cos(angle)];
};
const slope = (f: (t: number) => Vec, h = 1e-5): Vec => [(f(h)[0] - f(-h)[0]) / (2 * h), (f(h)[1] - f(-h)[1]) / (2 * h)];
const bend = (f: (t: number) => Vec, h = 1e-4): Vec => [(f(h)[0] - 2 * f(0)[0] + f(-h)[0]) / h ** 2, (f(h)[1] - 2 * f(0)[1] + f(-h)[1]) / h ** 2];
const travelled = (f: (t: number) => Vec, steps = 4000): number => {
  let [sum, last] = [0, f(-0.01)];
  for (let i = 1; i <= steps; i++) {
    const next = f(-0.01 + (0.02 * i) / steps);
    sum += Math.hypot(next[0] - last[0], next[1] - last[1]);
    last = next;
  }
  return sum;
};

const span = (min: number, max: number, step: number) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
interface State { omega: number; v: number; phi: number }
const GRID: State[] = span(0, 16, 1).flatMap((omega) => span(1, 6, 0.5).flatMap((v) => span(0, 360, 15).map((phi) => ({ omega, v, phi }))));
const failures = (states: readonly State[], wrong: (state: State) => boolean): string[] =>
  states.filter(wrong).slice(0, 5).map((state) => JSON.stringify(state));
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

describe('ani dönme merkezi modeli', () => {
  it('hız, yerin türevidir; dönen tekerde sürat ω·|CP| ve hız CP doğrusuna diktir', () => {
    expect(GRID).toHaveLength(4675);
    const wrong = failures(GRID, ({ omega, v, phi }) =>
      [0, 0.25, 0.5].some((rho) => {
        const at = place(rho, phi, v, omega)(0);
        const [vx, vy] = slope(place(rho, phi, v, omega));
        const own = velocityAt(spokePoint(phi, rho), v, omega);
        if (!near(own[0], vx) || !near(own[1], vy)) return true;
        if (omega === 0) return false;
        // C elle: göbeğin v/ω altında
        const ray: Vec = [at[0], at[1] + v / omega];
        return !near(Math.hypot(vx, vy), omega * Math.hypot(...ray)) || !near(vx * ray[0] + vy * ray[1], 0) || !near(distanceToCenter(at, v, omega), Math.hypot(...ray), 1e-12);
      }),
    );
    expect(wrong).toEqual([]);
  });

  it('iki noktanın hızına dik doğrular C’de kesişir; teker dönmüyorsa paraleldir ve bütün hızlar eşittir', () => {
    /** Noktadan geçen, hıza dik iki doğrunun kesişimi; paralelse null */
    const crossing = (a: Vec, va: Vec, b: Vec, vb: Vec): Vec | null => {
      const [da, db]: [Vec, Vec] = [[-va[1], va[0]], [-vb[1], vb[0]]];
      const det = da[0] * db[1] - da[1] * db[0];
      if (Math.abs(det) < 1e-9) return null;
      const share = ((b[0] - a[0]) * db[1] - (b[1] - a[1]) * db[0]) / det;
      return [a[0] + share * da[0], a[1] + share * da[1]];
    };
    for (const v of [1, 3, 6]) {
      for (const omega of [0, 1, 7, 16]) {
        const [first, second] = [place(0.5, 90, v, omega), place(0.4, 330, v, omega)];
        const found = crossing(first(0), slope(first), second(0), slope(second));
        if (omega === 0) {
          expect(found).toBeNull();
          expect(centerDepth(v, omega)).toBe(Infinity);
          expect(slope(first)[0]).toBeCloseTo(v, 8);
          expect(slope(second)[0]).toBeCloseTo(v, 8);
        } else {
          expect(found![0]).toBeCloseTo(0, 5);
          expect(found![1]).toBeCloseTo(-v / omega, 5);
          expect(centerDepth(v, omega)).toBeCloseTo(v / omega, 12);
        }
      }
    }
  });

  it('değme noktası yuvarlanmada durur, patinajda geriye, frende ve kilitli tekerde ileri kayar', () => {
    const wrong = failures(GRID, ({ omega, v }) => {
      const [slip] = slope(place(0.5, 180, v, omega));
      const expected = omega === 0 ? 'locked' : omega === 2 * v ? 'rolling' : omega > 2 * v ? 'spinning' : 'skidding';
      const sign = Math.abs(slip) < 1e-6 ? 'rolling' : slip < 0 ? 'spinning' : omega === 0 ? 'locked' : 'skidding';
      return regimeOf(v, omega) !== expected || expected !== sign;
    });
    expect(wrong).toEqual([]);
    // Her göbek süratinin yuvarlanma karşılığı kaydırıcıdadır.
    expect(span(1, 6, 0.5).filter((v) => GRID.some((state) => state.v === v && regimeOf(v, state.omega) === 'rolling'))).toHaveLength(11);
  });

  it('iz uzunluğu, noktanın 1/50 s’de aldığı yoldur: yuvarlanmada tepe 200, göbek 100, değme noktası 5 mm', () => {
    for (const { omega, v, phi } of GRID.filter((_, i) => i % 97 === 0)) {
      expect(streakLength(spokePoint(phi), v, omega), `${omega} ${v} ${phi}`).toBeCloseTo(travelled(place(0.5, phi, v, omega)), 5);
    }
    const streak = (rho: number, phi: number) => Math.round(1000 * streakLength(spokePoint(phi, rho), 5, 10));
    expect([streak(0.5, 0), streak(0, 0), streak(0.5, 180)]).toEqual([200, 100, 5]);
    // Tellerin ortası: üstte 150, altta 50 mm
    expect([streak(0.25, 0), streak(0.25, 180)]).toEqual([150, 50]);
  });

  it('elle: ön kenar 5√2 m/s; patinajda C 0,30 m, frende 1,00 m altta; değme noktasının ivmesi göbeğe doğru v²/r', () => {
    expect(Math.hypot(...velocityAt([0.5, 0], 5, 10))).toBeCloseTo(5 * Math.SQRT2, 12);
    expect(velocityAt([0, 0.5], 5, 10)).toEqual([10, -0]);
    expect(velocityAt([0, -0.5], 5, 10)[0]).toBe(0);
    expect(centerDepth(3, 10)).toBeCloseTo(0.3, 12);
    expect([velocityAt([0, 0.5], 3, 10)[0], velocityAt([0, -0.5], 3, 10)[0]]).toEqual([8, -2]);
    expect(centerDepth(5, 5)).toBe(1);
    expect([velocityAt([0, 0.5], 5, 5)[0], velocityAt([0, -0.5], 5, 5)[0]]).toEqual([7.5, 2.5]);
    // Hızı sıfır olan noktanın ivmesi sıfır değildir: 5²/0,5 = 50 m/s², yukarı (göbeğe).
    const [ax, ay] = bend(place(0.5, 180, 5, 10));
    expect(ax).toBeCloseTo(0, 3);
    expect(ay).toBeCloseTo(50, 3);
  });
});

describe('instantcenter simülasyonu', () => {
  it('büyüklükler elle hesapla tutar: sürat ω ile uzaklığın çarpımıdır; dönmeyen tekerde uzaklıklar sonsuzdur', () => {
    const wrong = failures(GRID, (state) => {
      const q = instantcenterSim.solve({ ...state });
      const { omega, v, phi } = state;
      const p = Math.hypot(v + 0.5 * omega * Math.cos((phi * Math.PI) / 180), 0.5 * omega * Math.sin((phi * Math.PI) / 180));
      const speeds = near(q.top as number, v + omega / 2) && near(q.bottom as number, Math.abs(v - omega / 2)) && near(q.pSpeed as number, p);
      const flags = q.rolling === (omega === 2 * v) && q.backward === omega > 2 * v && q.slower === p < v - 1e-6;
      const distances =
        omega === 0
          ? [q.depth, q.pDistance, q.topDistance, q.bottomDistance].every((value) => value === Infinity)
          : near(q.depth as number, v / omega) &&
            near(omega * (q.topDistance as number), q.top as number) &&
            near(omega * (q.bottomDistance as number), q.bottom as number) &&
            near(omega * (q.pDistance as number), q.pSpeed as number);
      return !speeds || !flags || !distances;
    });
    expect(wrong).toEqual([]);
    const rolling = instantcenterSim.solve({ omega: 10, v: 5, phi: 90 });
    expect([Math.round(rolling.topStreak as number), Math.round(rolling.bottomStreak as number)]).toEqual([200, 5]);
  });

  it('kaydırıcı aralıkları; normalize aralığa ve adıma oturtur, solve kırpmaz ve anlamsız değerde hata verir', () => {
    expect(['omega', 'v', 'phi'].map((id) => instantcenterSim.range(id, {}))).toEqual([
      { min: 0, max: 16, step: 1 },
      { min: 1, max: 6, step: 0.5 },
      { min: 0, max: 360, step: 15 },
    ]);
    expect(() => instantcenterSim.range('r', {})).toThrow('sayısal bir parametre değil');
    expect(instantcenterSim.normalize({ omega: 40, v: 0, phi: 'x' })).toEqual({ omega: 16, v: 1, phi: 90 });
    expect(instantcenterSim.normalize({ v: 3.3, phi: 100 }, { omega: 7, v: 2, phi: 15 })).toEqual({ omega: 7, v: 3.5, phi: 105 });
    expect(parseInstantcenterParams({ omega: 30, v: 12 })).toEqual({ omega: 30, v: 12, phi: 90 });
    for (const bad of [{ omega: -1 }, { v: 0 }, { v: 'a' }, { phi: Number.NaN }] as SimParams[]) expect(() => instantcenterSim.solve(bad)).toThrow(TypeError);
  });

  it('kaydırıcılar dönme yönünü ve P’nin yerini sözle okur', () => {
    const say = (id: string, value: number) => {
      const meta = instantcenterSim.params.find((param) => param.id === id)!;
      return meta.kind === 'number' ? meta.valueText?.(value).replace('\u202f', ' ') : undefined;
    };
    expect([say('omega', 0), say('omega', 10)]).toEqual(['sıfır, teker dönmüyor', '10 rad/s, saat yönünde']);
    expect(say('phi', 90)).toBe('90°, önde, göbek yüksekliğinde');
    expect([0, 45, 135, 180, 225, 270, 315, 360].map(rimPlace)).toEqual([
      'tepede',
      'önde, göbekten yukarıda',
      'önde, göbekten aşağıda',
      'yere değen noktada',
      'arkada, göbekten aşağıda',
      'arkada, göbek yüksekliğinde',
      'arkada, göbekten yukarıda',
      'tepede',
    ]);
    // Sözün söylediği yan ve yükseklik, noktanın kendi yerinden
    for (const phi of span(0, 360, 15)) {
      const [x, y] = place(0.5, phi, 5, 0)(0);
      if (Math.abs(x) > 1e-9) expect(rimPlace(phi), `${phi}`).toContain(x > 0 ? 'önde' : 'arkada');
      if (Math.abs(x) > 1e-9 && Math.abs(y) > 1e-9) expect(rimPlace(phi), `${phi}`).toContain(y > 0 ? 'yukarıda' : 'aşağıda');
    }
  });
});
