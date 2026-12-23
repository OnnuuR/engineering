import { describe, expect, it } from 'vitest';
import { BEND_CENTER, motionAt, pathAt, type Vec } from '@/lib/physics/curvilinear';
import { curvilinearSim, parseCurvilinearParams } from '@/lib/sim/curvilinear.sim';
import type { SimParams } from '@/lib/sim/types';

/**
 * İkinci yol: arabanın yeri burada ürün kodundan bağımsız yazılır (80 m düz, sonra sola 40 m yarıçaplı daire) ve
 * zaman türevleri merkezi farkla alınır.
 */
const H = 1e-3;
const place = (s: number): [number, number] =>
  s <= 80 ? [s - 40, 0] : [40 + 40 * Math.sin((s - 80) / 40), 40 - 40 * Math.cos((s - 80) / 40)];
const along = (s: number, v: number, a: number) => (t: number) => place(s + v * t + (a * t * t) / 2);
const slope = (f: (t: number) => number) => (f(H) - f(-H)) / (2 * H);
const bend = (f: (t: number) => number) => (f(H) - 2 * f(0) + f(-H)) / (H * H);

const span = (min: number, max: number, step: number) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
interface State { s: number; v: number; at: number }
const GRID: State[] = span(0, 142, 2).flatMap((s) => span(6, 16, 0.5).flatMap((v) => span(-4, 4, 0.5).map((at) => ({ s, v, at }))));
/** Türev alınan durumlar: düzden viraja geçiş (s = 80 m) dışında */
const SMOOTH = GRID.filter(({ s, v, at }) => s !== 80 && Number.isInteger(v) && Number.isInteger(at) && at % 2 === 0);
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1];
const failures = (states: readonly State[], wrong: (state: State) => unknown): string[] =>
  states.filter((state) => wrong(state)).slice(0, 5).map((state) => JSON.stringify(state));

describe('eğrisel hareket modeli', () => {
  it('yol süreklidir: s boyunca birim hızla ilerler, viraj merkezden 40 m uzaktadır, normal merkeze bakar', () => {
    for (const s of [0, 40, 79, 81, 110, 142]) {
      const { at, tangent, normal, curvature } = pathAt(s);
      expect(at[0]).toBeCloseTo(place(s)[0], 12);
      expect(at[1]).toBeCloseTo(place(s)[1], 12);
      expect(tangent[0]).toBeCloseTo(slope((t) => place(s + t)[0]), 6);
      expect(tangent[1]).toBeCloseTo(slope((t) => place(s + t)[1]), 6);
      expect(dot(tangent, normal)).toBeCloseTo(0, 12);
      if (s <= 80) expect(curvature).toBe(0);
      else {
        expect(1 / curvature).toBe(40);
        expect([BEND_CENTER[0] - at[0], BEND_CENTER[1] - at[1]].map((d) => d / 40)).toEqual([expect.closeTo(normal[0], 12), expect.closeTo(normal[1], 12)]);
      }
    }
    const [before, after] = [pathAt(80), pathAt(80 + 1e-9)];
    expect(Math.hypot(after.at[0] - before.at[0], after.at[1] - before.at[1])).toBeLessThan(1e-8);
    expect(after.tangent[0]).toBeCloseTo(before.tangent[0], 9);
  });

  it('ivme, konumun ikinci türevidir; teğete izdüşümü sürat göstergesinin v̇ değeri, normale izdüşümü v²/ρ', () => {
    const wrong = failures(SMOOTH, ({ s, v, at }) => {
      const m = motionAt(s, v, at);
      const path = along(s, v, at);
      const measured: Vec = [bend((t) => path(t)[0]), bend((t) => path(t)[1])];
      const speed = (t: number) => Math.hypot((path(t + H)[0] - path(t - H)[0]) / (2 * H), (path(t + H)[1] - path(t - H)[1]) / (2 * H));
      return (
        Math.hypot(measured[0] - m.acceleration[0], measured[1] - m.acceleration[1]) > 1e-4 ||
        Math.abs(slope(speed) - at) > 1e-4 ||
        Math.abs(dot(measured, m.normal) - (s > 80 ? (v * v) / 40 : 0)) > 1e-4
      );
    });
    expect(wrong).toEqual([]);
  });

  it('r̈, radarın uzaklığının sayısal ikinci türevidir; a_r = r̈ − r·θ̇² ve a_θ = r·θ̈ + 2·ṙ·θ̇ aynı vektörün izdüşümleridir', () => {
    const wrong = failures(SMOOTH, ({ s, v, at }) => {
      const m = motionAt(s, v, at);
      const path = along(s, v, at);
      const r = (t: number) => Math.hypot(path(t)[0], path(t)[1] - 20);
      const theta = (t: number) => {
        // Araba radarın altından geçer: açı aşağı doğrultudan ölçülür ki kesim çizgisine (±π) gelmesin.
        const [x, y] = [path(t)[0], path(t)[1] - 20];
        return Math.atan2(x, -y);
      };
      const [rate, turning] = [slope(r), slope(theta)];
      return (
        Math.abs(r(0) - m.r) > 1e-9 ||
        Math.abs(rate - m.rDot) > 1e-5 ||
        Math.abs(turning - m.omega) > 1e-5 ||
        Math.abs(bend(r) - m.rDotDot) > 1e-4 ||
        Math.abs(bend(r) - r(0) * turning ** 2 - m.radial) > 1e-3 ||
        Math.abs(r(0) * bend(theta) + 2 * rate * turning - m.transverse) > 1e-3
      );
    });
    expect(wrong).toEqual([]);
  });

  it('iki bölme aynı oku verir: a_t² + a_n² = a_r² + a_θ² = a²; a_n hiç eksi olmaz ve teğetsel ivmeye bağlı değildir', () => {
    const wrong = failures(GRID, ({ s, v, at }) => {
      const m = motionAt(s, v, at);
      const square = m.total ** 2;
      return (
        Math.abs(at ** 2 + m.normalPart ** 2 - square) > 1e-9 ||
        Math.abs(m.radial ** 2 + m.transverse ** 2 - square) > 1e-9 ||
        m.normalPart < 0 ||
        m.normalPart !== motionAt(s, v, 0).normalPart ||
        // θ hep artar: radar arabayı saat yönünün tersine izler.
        !(m.omega > 0)
      );
    });
    expect(wrong).toEqual([]);
    expect(motionAt(110, 16, 0).normalPart).toBe(4 * motionAt(110, 8, 0).normalPart);
  });

  it('elle: düz yolda 15 m/s ile radarın önünde ivme 0, r̈ = v²/r = 11,25; virajda 15 m/s’de v²/ρ = 5,625', () => {
    const front = motionAt(40, 15, 0);
    expect([front.total, front.r, front.rDot, front.radial].map((value) => value + 0)).toEqual([0, 20, 0, 0]);
    expect(front.omega).toBe(15 / 20);
    expect(front.rDotDot).toBe((15 * 15) / 20);
    // Yolun başında: r = √(40² + 20²), r̈ = v²·20²/r³
    expect(motionAt(0, 15, 0).rDotDot).toBeCloseTo((225 * 400) / 2000 ** 1.5, 12);
    const bendAt = motionAt(110, 15, 0);
    expect(bendAt.normalPart).toBeCloseTo(225 / 40, 12);
    expect([bendAt.radial, bendAt.transverse, bendAt.rDotDot].map((value) => Math.round(value * 100) / 100)).toEqual([-4.36, 3.55, -2.37]);
    expect(motionAt(110, 12, -4).total).toBeCloseTo(Math.hypot(4, 144 / 40), 12);
  });
});

describe('curvilinear simülasyonu', () => {
  it('kaydırıcıların bütün ızgarasında toplam ivme en çok 7,55 m/s², r̈ −5,37 ile 13,01 m/s² arasındadır', () => {
    const solved = GRID.map((state) => curvilinearSim.solve({ ...state }));
    const reach = (id: string) => {
      const values = solved.map((q) => q[id] as number);
      return [values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b))].map((value) => Math.round(value * 100) / 100);
    };
    for (const id of ['s', 'v', 'at']) {
      const { min, max } = curvilinearSim.range(id, {});
      expect(reach(id)).toEqual([min, max]);
    }
    expect(reach('total')).toEqual([0, 7.55]);
    expect(reach('rDotDot')).toEqual([-5.37, 13.01]);
    expect(GRID.every(({ s }, i) => solved[i]!.curve === s > 80)).toBe(true);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, anlamsız değerde hata verir', () => {
    expect(curvilinearSim.normalize({ s: 200, v: 3, at: 'x', axes: 'z' })).toEqual({ s: 142, v: 6, at: 0, axes: 'polar' });
    expect(curvilinearSim.normalize({ s: 41.2, at: -0.1 }, { s: 0, v: 12, at: 2, axes: 'nt' })).toEqual({ s: 42, v: 12, at: 0, axes: 'nt' });
    expect(Object.is(curvilinearSim.normalize({ at: -0.1 }).at, 0)).toBe(true);
    expect(parseCurvilinearParams({ v: 30 }).v).toBe(30);
    expect(curvilinearSim.solve({ s: 100, v: 20, at: 0 }).an).toBe(10);
    for (const bad of [{ s: -1 }, { v: -2 }, { v: 'a' }, { at: Number.NaN }, { axes: 'xy' }] as SimParams[]) expect(() => curvilinearSim.solve(bad)).toThrow(TypeError);
  });

  it('kaydırıcılar yeri ve teğetsel ivmenin yönünü sözle okur', () => {
    const say = (id: string, value: number) => {
      const meta = curvilinearSim.params.find((param) => param.id === id)!;
      return meta.kind === 'number' ? meta.valueText!(value).replace('\u202f', ' ') : '';
    };
    expect([0, 80, 82].map((s) => say('s', s))).toEqual(['0 m, düz yolda', '80 m, düz yolda', '82 m, virajda']);
    expect([-4, 0, 2.5].map((at) => say('at', at))).toEqual(['4,0 m/s², araba yavaşlıyor', 'sıfır, sürat sabit', '2,5 m/s², araba hızlanıyor']);
  });
});
