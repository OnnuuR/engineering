import { describe, expect, it } from 'vitest';
import { centreVelocity, collide, kineticEnergy, momentum, spendableEnergy, type Body } from '@/lib/physics/impact';
import { impactSim, parseImpactParams, RANGES, STRIKE, type ImpactParams } from '@/lib/sim/impact.sim';
import type { NumberRange, SimParams } from '@/lib/sim/types';

const body = (mass: number, velocity: number): Body => ({ mass, velocity });
const values = ({ min, max, step }: NumberRange) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
/** Kaydırıcıların ulaşabildiği bütün durumlar */
const GRID: ImpactParams[] = values(RANGES.e).flatMap((e) => values(RANGES.mA).flatMap((mA) => values(RANGES.mB).map((mB) => ({ e, mA, mB }))));
const speeds = ({ e, mA, mB }: ImpactParams, vA = STRIKE, vB = 0): [number, number] => {
  const [a, b] = collide(body(mA, vA), body(mB, vB), e);
  return [a.velocity, b.velocity];
};

/**
 * İkinci yol: iki cismi değme süresince zamanla ilerletir. Aradaki yay sıkışırken k, açılırken k/e² sertliktedir; geri
 * verdiği iş verilenin e² katıdır. Momentumun korunumu da esneklik katsayısının tanımı da burada yazmaz.
 */
function press(a: Body, b: Body, e: number): { a: number; b: number; drift: number } {
  const k = 1e6;
  const reduced = (a.mass * b.mass) / (a.mass + b.mass);
  const dt = Math.sqrt(reduced / k) / 20_000;
  let [vA, vB, squeeze, deepest] = [a.velocity, b.velocity, 0, 0];
  let drift = 0;
  const start = momentum(a, b);
  for (let step = 0; step < 200_000; step++) {
    deepest = Math.max(deepest, squeeze);
    // Açılırken kuvvet, sıkışma tam bitmeden sıfırlanır: cisimlerde kalıcı ezilme kalır.
    const force = squeeze >= deepest ? k * squeeze : (k / e ** 2) * (squeeze - deepest * (1 - e ** 2));
    if (step > 0 && force <= 0) break;
    vA -= (force / a.mass) * dt;
    vB += (force / b.mass) * dt;
    squeeze += (vA - vB) * dt;
    drift = Math.max(drift, Math.abs(a.mass * vA + b.mass * vB - start));
  }
  return { a: vA, b: vB, drift };
}

describe('doğrusal çarpışma modeli', () => {
  it('elle hesap: 200 g, 50 m/s ile duran 40 g\'a', () => {
    // Yapışma: 10 000 g·m/s / 240 g. e = 0,8: 10 000 = 200·v + 40·(v + 40) → v = 35, öbürü 75.
    expect(speeds({ e: 0, mA: 200, mB: 40 }).map((v) => v.toFixed(3))).toEqual(['41.667', '41.667']);
    const [a, b] = speeds({ e: 0.8, mA: 200, mB: 40 });
    expect(a).toBeCloseTo(35, 9);
    expect(b).toBeCloseTo(75, 9);
    // Özdeş ve tam esnek: hızlar değiş tokuş edilir. Hafif vuran geri seker: 100 g, 300 g, e = 1 → −25 ve 25.
    expect(speeds({ e: 1, mA: 100, mB: 100 })).toEqual([0, 50]);
    expect(speeds({ e: 1, mA: 100, mB: 300 })).toEqual([-25, 25]);
    // İki cisim de hareketliyken: 3 kg 4 m/s ile sağa, 1 kg 2 m/s ile sola, e = 0,5.
    expect(speeds({ e: 0.5, mA: 3, mB: 1 }, 4, -2)).toEqual([1.75, 4.75]);
    // 40 m/s ile gelen 200 g'lık sopa, 50 g'lık top: 25,6 ve 57,6 m/s; ortak kütle merkezi 32 m/s.
    const [club, ball] = speeds({ e: 0.8, mA: 200, mB: 50 }, 40);
    expect([club.toFixed(1), ball.toFixed(1), centreVelocity(body(200, 40), body(50, 0))]).toEqual(['25.6', '57.6', 32]);
  });

  it('değme süresince ilerletilen iki cisim aynı hızlara varır; toplam momentum hiçbir anda değişmez', () => {
    for (const [mA, mB, e, vA, vB] of [[0.2, 0.04, 0.8, 50, 0], [0.1, 0.3, 0.2, 50, 0], [0.1, 0.1, 1, 50, 0], [0.05, 0.4, 0.6, 50, 0], [3, 1, 0.5, 4, -2]] as const) {
      const [a, b] = [body(mA, vA), body(mB, vB)];
      const pressed = press(a, b, e);
      const [first, second] = collide(a, b, e);
      const where = `${mA} ${mB} ${e}`;
      expect(pressed.a / STRIKE, where).toBeCloseTo(first.velocity / STRIKE, 3);
      expect(pressed.b / STRIKE, where).toBeCloseTo(second.velocity / STRIKE, 3);
      expect(pressed.drift, where).toBeLessThan(1e-9);
    }
  });

  it('bütün ızgarada: toplam momentum aynı, ayrılma hızı yaklaşma hızının e katı, göreli enerjinin e² kadarı kalır', () => {
    const failures: string[] = [];
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    for (const { e, mA, mB } of GRID) {
      for (const [vA, vB] of [[STRIKE, 0], [30, -20]] as const) {
        const [a, b] = speeds({ e, mA, mB }, vA, vB);
        const total = mA * vA + mB * vB;
        const energy = (first: number, second: number) => 0.5 * mA * first ** 2 + 0.5 * mB * second ** 2;
        const relative = (0.5 * mA * mB * (vA - vB) ** 2) / (mA + mB);
        const where = `e ${e} ${mA}/${mB} ${vA};${vB}`;
        if (!near(mA * a + mB * b, total)) failures.push(`${where}: momentum`);
        if (!near(b - a, e * (vA - vB))) failures.push(`${where}: ayrılma`);
        if (!near(energy(vA, vB) - energy(a, b), (1 - e ** 2) * relative)) failures.push(`${where}: enerji`);
        if (!near(spendableEnergy(body(mA, vA), body(mB, vB)), relative)) failures.push(`${where}: harcanabilecek enerji`);
        if (!near(centreVelocity(body(mA, a), body(mB, b)), total / (mA + mB))) failures.push(`${where}: kütle merkezi`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('gözlemci değişince yalnızca o kadar kayar: hızlara eklenen sabit, son hızlara da eklenir', () => {
    const [a, b] = speeds({ e: 0.6, mA: 150, mB: 70 }, 50, 0);
    const [c, d] = speeds({ e: 0.6, mA: 150, mB: 70 }, 50 - 80, -80);
    expect(c).toBeCloseTo(a - 80, 9);
    expect(d).toBeCloseTo(b - 80, 9);
  });

  it('iki sınır: vurulan vuranın önceki hızını ancak e > m_B/m_A ise geçer, vuran ancak e > m_A/m_B ise geri seker', () => {
    const failures: string[] = [];
    for (const p of GRID) {
      const [a, b] = speeds(p);
      const slack = 1e-9;
      if (b > STRIKE + slack !== p.e * p.mA > p.mB + slack) failures.push(`${JSON.stringify(p)}: vurulan ${b}`);
      if (a < -slack !== p.e * p.mB > p.mA + slack) failures.push(`${JSON.stringify(p)}: vuran ${a}`);
      // Üst sınıra yaklaşılır, varılmaz; vurulan hep sağa gider.
      if (!(b > 0 && b < (1 + p.e) * STRIKE)) failures.push(`${JSON.stringify(p)}: üst sınır`);
    }
    expect(failures.slice(0, 5)).toEqual([]);
    expect(speeds({ e: 0.2, mA: 200, mB: 40 })[1]).toBeCloseTo(50, 9);
    expect(speeds({ e: 0.5, mA: 100, mB: 200 })[0]).toBeCloseTo(0, 9);
  });
});

describe('çarpışma simülasyonu', () => {
  const solve = (patch: SimParams = {}) => impactSim.solve({ e: 0.8, mA: 200, mB: 40, ...patch });

  it('gösteri sonu elle: hızlar, momentum 7 + 3 = 10 kg·m/s, enerji 250 J\'den 235 J\'ye', () => {
    const expected = {
      e: 0.8, mA: 200, mB: 40, vA: 50, vB: 0, vA2: 35, vB2: 75, approach: 50, separation: 40,
      vCm: 10 / 0.24, total: 10, pA2: 7, pB2: 3, energy: 250, energy2: 0.5 * 0.2 * 35 ** 2 + 0.5 * 0.04 * 75 ** 2, lost: 6, spendable: 100 / 6,
    };
    const seen = solve();
    expect(Object.keys(seen).sort()).toEqual(Object.keys(expected).sort());
    for (const [id, value] of Object.entries(expected)) expect(seen[id], id).toBeCloseTo(value, 9);
    expect(expected.energy2).toBe(235);
  });

  it('e toplam momentumu, kütle merkezinin hızını ve en büyük kaybı değiştirmez; kaybın yüzdesi (1 − e²)·m_B/(m_A + m_B)\'dir', () => {
    for (const [mA, mB] of [[200, 40], [50, 400], [100, 100], [170, 390]] as const) {
      for (const e of values(RANGES.e)) {
        const q = solve({ e, mA, mB });
        expect(q.total).toBeCloseTo((mA * STRIKE) / 1000, 9);
        expect(q.vCm).toBeCloseTo((mA * STRIKE) / (mA + mB), 9);
        expect(q.spendable).toBeCloseTo((100 * mB) / (mA + mB), 9);
        expect(q.lost).toBeCloseTo((100 * (1 - e ** 2) * mB) / (mA + mB), 9);
      }
    }
    // Yapışmada bile enerjinin hepsi gitmez: ızgaranın en büyük kaybı %88,9.
    expect(Math.max(...GRID.filter(({ e }) => e === 0).map((p) => impactSim.solve({ ...p }).lost as number))).toBeCloseTo((100 * 400) / 450, 9);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve anlamsız değerde hata verir', () => {
    expect(impactSim.normalize({ e: 1.4, mA: 12, mB: 207 })).toEqual({ e: 1, mA: 50, mB: 210 });
    expect(impactSim.normalize({ e: 0.62, mA: 204.9 })).toEqual({ e: 0.6, mA: 200, mB: 40 });
    expect(impactSim.normalize({ e: 'x', mB: 300 }, { e: 0.35, mA: 90, mB: 40 })).toEqual({ e: 0.35, mA: 90, mB: 300 });
    expect(parseImpactParams({ mB: 45.93 })).toEqual({ e: 0, mA: 200, mB: 45.93 });
    for (const bad of [{ e: -0.1 }, { e: 1.01 }, { mA: 0 }, { mB: -5 }, { mA: '200' }, { e: NaN }] as SimParams[]) expect(() => impactSim.solve(bad)).toThrow(TypeError);
    expect(() => impactSim.range('vA', {})).toThrow(/sayısal bir parametre değil/);
  });

  it('kaydırıcıların altındaki metinler sabit tutulanları ve e\'nin iki ucunu söyler', () => {
    expect(impactSim.params.map(({ id, hint }) => [id, hint?.replace(/\s/g, ' ')])).toEqual([
      ['e', '0: çarpınca ayrılmazlar. 1: yaklaştıkları hızla ayrılırlar.'],
      ['mA', `A hep ${STRIKE} m/s ile gelir.`],
      ['mB', 'B başta hep durur.'],
    ]);
    expect(solve({ e: 0 }).separation).toBeCloseTo(0, 12);
    expect(solve({ e: 1 }).separation).toBeCloseTo(solve({ e: 1 }).approach as number, 9);
    expect(new Set(GRID.map((p) => impactSim.solve({ ...p }).vA))).toEqual(new Set([STRIKE]));
    expect(kineticEnergy(body(0.2, 50))).toBe(250);
  });
});
