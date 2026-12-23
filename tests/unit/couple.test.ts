import { describe, expect, it } from 'vitest';
import { armOf, forcesOn, momentAbout, solvePlate, type Force, type Plate } from '@/lib/physics/couple';
import { coupleSim, parseCoupleParams, placeText } from '@/lib/sim/couple.sim';

const steps = (min: number, count: number, step: number) => Array.from({ length: count }, (_, i) => Math.round((min + i * step) * 100) / 100);
const PLACES = steps(-0.6, 25, 0.05);
const ARMS = steps(0.2, 5, 0.1);
/** 25 cıvata yeri × 5 kol × 2 */
const GRID: Plate[] = PLACES.flatMap((x) => ARMS.flatMap((d) => [true, false].map((pair) => ({ x, d, pair }))));
const solve = (plate: Plate) => coupleSim.solve({ ...plate });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

describe('moment ve kuvvet çifti: model', () => {
  it('elle hesaplanan durumlar: çiftte 10 + 10, 0 + 20 ve −20 + 40 N·m; tek kuvvette 10, 0, −20 ve 40 N·m', () => {
    const rows: Array<[Plate, number, number | null, number, number]> = [
      [{ x: 0, d: 0.4, pair: true }, 10, 10, 20, 0],
      [{ x: 0.2, d: 0.4, pair: true }, 0, 20, 20, 0],
      [{ x: 0.6, d: 0.4, pair: true }, -20, 40, 20, 0],
      [{ x: -0.5, d: 0.6, pair: true }, 40, -10, 30, 0],
      [{ x: 0, d: 0.4, pair: false }, 10, null, 10, 50],
      [{ x: 0.2, d: 0.4, pair: false }, 0, null, 0, 50],
      [{ x: 0.6, d: 0.4, pair: false }, -20, null, -20, 50],
      [{ x: -0.6, d: 0.4, pair: false }, 40, null, 40, 50],
    ];
    for (const [plate, right, left, m, resultant] of rows) {
      const q = solve(plate);
      expect([q.mRight, q.mLeft, q.m, q.resultant], JSON.stringify(plate)).toEqual([right, left ?? Number.NaN, m, resultant]);
    }
  });

  it('250 durumda çiftin momenti yalnızca kola bağlıdır ve bileşkesi sıfırdır; tek kuvvetin momenti yalnızca kendi çizgisinde sıfırdır', () => {
    expect(GRID).toHaveLength(250);
    const wrong = GRID.filter((plate) => {
      const { m, resultant } = solve(plate) as Record<string, number>;
      if (plate.pair) return !near(m!, 50 * plate.d) || resultant !== 0;
      return resultant !== 50 || !near(m!, 50 * (plate.d / 2 - plate.x)) || (m === 0) !== near(plate.x, plate.d / 2);
    });
    expect(wrong).toEqual([]);
    const totals = (pair: boolean) => GRID.filter((plate) => plate.pair === pair).map((plate) => solve(plate).m as number);
    expect([Math.min(...totals(true)), Math.max(...totals(true))]).toEqual([10, 30]);
    expect([Math.min(...totals(false)), Math.max(...totals(false))]).toEqual([-25, 45]);
  });

  it('kuvveti kendi çizgisi boyunca kaydırmak momenti değiştirmez; çizgiye dik ötelemek momenti F·x kadar değiştirir', () => {
    const { right } = forcesOn({ x: 0, d: 0.4, pair: true });
    for (const at of [{ x: -0.3, y: 0 }, { x: 0.7, y: 1.2 }]) {
      const base = momentAbout(right, at);
      for (const y of [-2, 0.4, 5]) expect(momentAbout({ ...right, y }, at)).toBeCloseTo(base, 9);
      expect(momentAbout({ ...right, x: right.x + 0.3 }, at) - base).toBeCloseTo(15, 9);
    }
  });

  it('çiftin momenti düzlemdeki her noktaya göre aynıdır (noktalar cıvatanın çizgisinde değil)', () => {
    for (const d of ARMS) {
      const { right, left } = forcesOn({ x: 0, d, pair: true });
      for (const at of [{ x: 0, y: 0 }, { x: 3, y: -2 }, { x: -7.5, y: 11 }]) expect(momentAbout(right, at) + momentAbout(left!, at)).toBeCloseTo(50 * d, 9);
    }
  });

  it('kol, noktadan etki çizgisine dik uzaklıktır: çizgiye inilen dikmenin boyuyla karşılaştırılır; eğik kuvvette uygulama yerine uzaklıktan kısadır', () => {
    // 0,3 m'lik anahtarın ucunda 200 N: dikken 60, 60° açıda 52,0, 30° açıda 30 N·m.
    const wrench = (degrees: number): Force => ({ x: 0.3, y: 0, fx: 200 * Math.cos((degrees * Math.PI) / 180), fy: 200 * Math.sin((degrees * Math.PI) / 180) });
    const nut = { x: 0, y: 0 };
    for (const [degrees, arm, moment] of [[90, 0.3, 60], [60, 0.26, 52], [30, 0.15, 30]] as const) {
      const force = wrench(degrees);
      expect(armOf(force, nut)).toBeCloseTo(arm, 2);
      expect(momentAbout(force, nut)).toBeCloseTo(moment, 0);
      // Dikmenin ayağı: çizgi boyunca somuna en yakın nokta.
      const t = -(force.x * force.fx + force.y * force.fy) / 200 ** 2;
      expect(armOf(force, nut)).toBeCloseTo(Math.hypot(force.x + t * force.fx, force.y + t * force.fy), 9);
      // Eğik kuvvet de kendi çizgisi boyunca kayınca aynı momenti verir.
      for (const s of [-0.01, 0.004]) expect(momentAbout({ ...force, x: force.x + s * force.fx, y: force.y + s * force.fy }, nut)).toBeCloseTo(momentAbout(force, nut), 9);
    }
    expect(solvePlate({ x: 0.6, d: 0.4, pair: true })).toMatchObject({ right: { arm: expect.closeTo(0.4, 9) }, left: { arm: expect.closeTo(0.8, 9) } });
  });
});

describe('moment ve kuvvet çifti: tanım', () => {
  it('kaydırıcıların ızgarası 25 yer ve 5 koldur; cıvata her kolda sağdaki etki çizgisinin tam üstüne gelebilir', () => {
    const gridOf = (id: string) => {
      const { min, max, step } = coupleSim.range(id, {});
      return steps(min, Math.round((max - min) / step) + 1, step);
    };
    expect([gridOf('x'), gridOf('d')]).toEqual([PLACES, ARMS]);
    for (const d of gridOf('d')) expect(gridOf('x').some((x) => solve({ x, d, pair: false }).m === 0), String(d)).toBe(true);
  });

  it('etkileşim değeri aralığa ve adıma oturur, bozuk değer önceki değerde kalır; hesap yolu kırpmaz ve bozuk değerde hata verir', () => {
    expect(coupleSim.normalize({ x: 0.37, d: 9 })).toEqual({ x: 0.35, d: 0.6, pair: true });
    expect(coupleSim.normalize({ x: Number.NaN, pair: 'evet' }, { x: -0.6, d: 0.2, pair: false })).toEqual({ x: -0.6, d: 0.2, pair: false });
    const settled = PLACES.map((x) => coupleSim.normalize({ x }).x);
    expect(settled).toEqual(PLACES);
    expect(settled.some((x) => Object.is(x, -0))).toBe(false);
    expect(coupleSim.solve({ x: 1.2, d: 0.4 }).m).toBe(20);
    for (const params of [{ x: 'orta' }, { d: 0 }, { d: Number.NaN }, { pair: 1 }]) expect(() => parseCoupleParams(params as never)).toThrow(TypeError);
  });

  it('cıvatanın yeri sözle okunur, eksi işaret geçmez', () => {
    expect([0, 0.6, -0.05].map((x) => placeText(x).replace(/\s/g, ' '))).toEqual(['tam ortada', 'ortanın 0,60 m sağında', 'ortanın 0,05 m solunda']);
  });
});
