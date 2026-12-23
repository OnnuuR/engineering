import { describe, expect, it } from 'vitest';
import {
  centripetalAcceleration,
  coriolisAcceleration,
  coriolisHalves,
  freePosition,
  freeRelativeSpeed,
  guidedPosition,
  rotate,
  wallForce,
  type Launch,
  type Point,
} from '@/lib/physics/coriolis';
import { CORIOLIS_OMEGA_RANGE, CORIOLIS_R_RANGE, CORIOLIS_V_RANGE, coriolisSim, parseCoriolisParams } from '@/lib/sim/coriolis.sim';
import type { SimParams } from '@/lib/sim/types';

/** İkinci yol: konumun merkezi farkla ikinci türevi, dışa ve dönme yönündeki bileşenlerine ayrılmış. */
const H = 1e-4;
function measured(position: (t: number) => Point, t: number): { radial: number; along: number } {
  const [a, b, c] = [position(t - H), position(t), position(t + H)];
  const acc = [0, 1].map((i) => (a[i as 0 | 1] - 2 * b[i as 0 | 1] + c[i as 0 | 1]) / (H * H)) as [number, number];
  const r = Math.hypot(...b);
  const out = [b[0] / r, b[1] / r] as const;
  return { radial: acc[0] * out[0] + acc[1] * out[1], along: -acc[0] * out[1] + acc[1] * out[0] };
}
const CASES: Launch[] = [
  { r0: 0.1, angle: 0.3, omega: 2, v: 0.5 },
  { r0: 0.9, angle: -1, omega: 2, v: -0.5 },
  { r0: 0.4, angle: 2, omega: 0.5, v: 0.8 },
  { r0: 0.6, angle: 1, omega: 2.25, v: 0 },
];

describe('coriolis modeli', () => {
  it('oluktaki bloğun ivmesi, yolunun ikinci türeviyle aynıdır: içe ω²r, yana 2ωv', () => {
    for (const launch of CASES) {
      for (const t of [0.2, 0.6]) {
        const { radial, along } = measured((time) => guidedPosition(launch, time), t);
        expect(radial).toBeCloseTo(-centripetalAcceleration(launch.omega, launch.r0 + launch.v * t), 5);
        expect(along).toBeCloseTo(coriolisAcceleration(launch.omega, launch.v), 5);
      }
    }
  });

  it('taban durum elle: ω = 2, v = 0,5 iken 2 m/s²; r = 0,5 m’de merkezcil de 2 m/s²; 0,2 kg için 0,4 N', () => {
    expect(coriolisAcceleration(2, 0.5)).toBe(2);
    expect(centripetalAcceleration(2, 0.5)).toBe(2);
    expect(wallForce(0.2, 2, 0.5)).toBeCloseTo(0.4, 12);
  });

  it('iki yarı ayrı ayrı: hız vektörünün dönmesi ve çevresel hızın büyümesi; toplamları 2ωv', () => {
    const [omega, v, r] = [2, 0.5, 0.4];
    const halves = coriolisHalves(omega, v);
    // Bağıl hızın yönü t anında ωt; ucunun yana kayma hızı.
    const turning = ((s: number) => (v * Math.sin(omega * s) - v * Math.sin(-omega * s)) / (2 * s))(1e-5);
    const growing = ((s: number) => (omega * (r + v * s) - omega * (r - v * s)) / (2 * s))(1e-5);
    expect(halves.turning).toBeCloseTo(turning, 6);
    expect(halves.growing).toBeCloseTo(growing, 6);
    expect(halves.turning + halves.growing).toBeCloseTo(coriolisAcceleration(omega, v), 12);
  });

  it('ω ya da v iki katına çıkınca iki katı, v’nin işareti dönünce ters yön', () => {
    expect(coriolisAcceleration(4, 0.5)).toBe(2 * coriolisAcceleration(2, 0.5));
    expect(coriolisAcceleration(2, 1)).toBe(2 * coriolisAcceleration(2, 0.5));
    expect(coriolisAcceleration(2, -0.5)).toBe(-coriolisAcceleration(2, 0.5));
  });

  it('serbest disk: sabit eksenlerde ivmesizdir; tablaya göre hızı döndürülmüş yolun türevidir', () => {
    for (const launch of CASES) {
      const { radial, along } = measured((t) => freePosition(launch, t), 0.3);
      expect(Math.hypot(radial, along)).toBeLessThan(1e-6);
      const seen = (t: number) => rotate(freePosition(launch, t), -launch.omega * t);
      const [a, b] = [seen(0.3 - H), seen(0.3 + H)];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * H)).toBeCloseTo(freeRelativeSpeed(launch.omega, launch.v, launch.r0 + launch.v * 0.3), 5);
    }
  });
});

describe('coriolis simülasyonu', () => {
  const values = ({ min, max, step }: { min: number; max: number; step: number }) =>
    Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);

  it('Coriolis ve yan kuvvet her uzaklıkta aynıdır; merkezcil uzaklıkla büyür', () => {
    for (const v of values(CORIOLIS_V_RANGE)) {
      for (const omega of values(CORIOLIS_OMEGA_RANGE)) {
        const solved = values(CORIOLIS_R_RANGE).map((r) => coriolisSim.solve({ r, v, omega }));
        expect(new Set(solved.map((q) => `${String(q.coriolis)} ${String(q.sideForce)}`)).size).toBe(1);
        expect(solved.every((q, i) => i === 0 || (q.centripetal as number) > (solved[i - 1]!.centripetal as number))).toBe(true);
      }
    }
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve anlamsız değerde hata verir', () => {
    expect(coriolisSim.normalize({ r: 5, v: -0.04, omega: 1.1, guide: 'x', mass: 'y' })).toEqual({ r: 0.9, v: 0, omega: 1, guide: 'groove', mass: 0.2 });
    expect(Object.is(coriolisSim.normalize({ v: -0.04 }).v, 0)).toBe(true);
    expect(coriolisSim.normalize({ r: 0.7 }, { r: 0.3, v: -0.5, omega: 1, guide: 'free', mass: 0.4 })).toEqual({ r: 0.7, v: -0.5, omega: 1, guide: 'free', mass: 0.4 });
    expect(parseCoriolisParams({ omega: 12 }).omega).toBe(12);
    for (const bad of [{ omega: 0 }, { r: -1 }, { v: 'a' }, { guide: 'x' }, { mass: 0 }] as SimParams[]) expect(() => coriolisSim.solve(bad)).toThrow(TypeError);
  });

  it('serbest diskte yan kuvvet ve ivme sıfırdır, hız kaydırıcısı yönü sözle okur', () => {
    const q = coriolisSim.solve({ r: 0.8, v: 0.5, omega: 2, guide: 'free' });
    expect(q.sideForce).toBe(0);
    // Sabit eksenlerde düz ve sabit hızlı yol: ivmenin hiçbir parçası yoktur.
    expect([q.coriolis, q.half, q.centripetal, q.along, q.against]).toEqual([0, 0, 0, false, false]);
    expect(q.relativeSpeed).toBeCloseTo(Math.sqrt(0.25 + 2.56), 12);
    const meta = coriolisSim.params.find((param) => param.id === 'v')!;
    const say = meta.kind === 'number' ? meta.valueText! : () => '';
    expect([0.5, -0.5, 0].map(say)).toEqual(['0,5\u202fm/s dışa', '0,5\u202fm/s içe', 'sıfır, yer değiştirmiyor']);
  });
});
