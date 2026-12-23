import { describe, expect, it } from 'vitest';
import { angularMomentum, axleAt, cross, precessionRate, WHEEL_INERTIA, WHEEL_WEIGHT, weightMoment, type Vec3 } from '@/lib/physics/gyroscope';
import { GYROSCOPE_D_RANGE, GYROSCOPE_OMEGA_RANGE, gyroscopeSim, parseGyroscopeParams, signedRate } from '@/lib/sim/gyroscope.sim';
import type { SimParams } from '@/lib/sim/types';

/**
 * Düzgün presesyon: beklenen sayılar elle (m = 2,5 kg, k = 0,28 m, g = 9,81 m/s²), yönler vektörel çarpımla yazılır.
 * İkinci yol olarak okun denklemi (dH/dt = M) ve mafsala oturan simetrik cismin tam denklemi adım adım çözülür.
 */
const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const OMEGAS = grid(GYROSCOPE_OMEGA_RANGE);
const DS = grid(GYROSCOPE_D_RANGE);
const solve = (params: SimParams) => gyroscopeSim.solve(params) as Record<string, number> & { clockwise: boolean };
const inertia = 2.5 * 0.28 * 0.28;
const weight = 2.5 * 9.81;
const near = (a: Vec3, b: Vec3) => a.forEach((value, i) => expect(value).toBeCloseTo(b[i]!, 9));

describe('jiroskop modeli', () => {
  it('sayılar elle: atalet, ağırlık, moment, dolanma hızı, bir saniyelik açı ve tur', () => {
    expect(WHEEL_INERTIA).toBeCloseTo(0.196, 12);
    expect(WHEEL_WEIGHT).toBeCloseTo(24.525, 12);
    // [ω, d] → M, Ω, açı, tur
    const table: Array<[number, number, number, number, number, number]> = [
      [30, 0.15, 3.67875, 0.62564, 35.85, 10.043],
      [60, 0.15, 3.67875, 0.31282, 17.92, 20.086],
      [60, 0.05, 1.22625, 0.10427, 5.97, 60.257],
      [20, 0.2, 4.905, 1.25128, 71.69, 5.021],
      [25, 0.08, 1.962, 0.40041, 22.94, 15.692],
    ];
    for (const [omega, d, moment, rate, sweep, turn] of table) {
      const q = solve({ omega, d });
      expect(q.moment, `${omega} ${d}`).toBeCloseTo(moment, 5);
      expect(q.rate, `${omega} ${d}`).toBeCloseTo(rate, 5);
      expect(q.sweep, `${omega} ${d}`).toBeCloseTo(sweep, 2);
      expect(q.turn, `${omega} ${d}`).toBeCloseTo(turn, 3);
    }
  });

  it('yönler elle: teker sağdayken ağırlığın momenti ileri bakar; H tekere doğruysa saat yönünün tersine, tekerin tersineyse saat yönünde dolanır', () => {
    // r = +x, F = −z: x × (−z) = +y. Üstten bakışta y yukarıdır.
    near(weightMoment([1, 0, 0], 0.15), [0, 0.15 * weight, 0]);
    // Okun ucu +y'ye itilir: +x'e bakan ok saat yönünün tersine, −x'e bakan ok saat yönünde döner.
    near(angularMomentum([1, 0, 0], 30, 'out'), [30 * inertia, 0, 0]);
    near(angularMomentum([1, 0, 0], 30, 'in'), [-30 * inertia, 0, 0]);
    expect(signedRate({ omega: 30, d: 0.15, spin: 'out' })).toBeCloseTo(0.62564, 5);
    expect(signedRate({ omega: 30, d: 0.15, spin: 'in' })).toBeCloseTo(-0.62564, 5);
    expect([solve({ spin: 'out' }).clockwise, solve({ spin: 'in' }).clockwise]).toEqual([false, true]);
    // Bulunan dolanma gerçekten o momenti verir: Ω × H = M, iki yönde de.
    for (const spin of ['out', 'in'] as const) {
      const axle = axleAt(0.7);
      const h = angularMomentum(axle, 30, spin);
      near(cross([0, 0, precessionRate(h, weightMoment(axle, 0.15))], h), weightMoment(axle, 0.15));
    }
  });

  it('sağ el kuralı çemberin noktalarından: boştaki uçtan saat yönünün tersine dönen çemberin açısal momentumu mafsaldan tekere doğru bakar ve I·ω kadardır', () => {
    // Boştaki uçtan (+x'ten) mafsala bakan göze +y sağda, +z yukarıdadır; saat yönünün tersine dönen nokta y'den z'ye gider.
    const count = 24;
    const total: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < count; i++) {
      const at = (2 * Math.PI * i) / count;
      const r: Vec3 = [0, 0.28 * Math.cos(at), 0.28 * Math.sin(at)];
      const v: Vec3 = [0, -30 * 0.28 * Math.sin(at), 30 * 0.28 * Math.cos(at)];
      cross(r, v).forEach((value, axis) => (total[axis as 0 | 1 | 2] += (2.5 / count) * value));
    }
    near(total, angularMomentum([1, 0, 0], 30, 'out'));
  });

  it('bütün ızgarada: M = I·ω·Ω; moment yatay ve mile dik; kütle sadeleşir; dönme yönü yalnızca dolanmanın yönünü değiştirir', () => {
    expect([OMEGAS.length, DS.length]).toEqual([41, 16]);
    const wrong: string[] = [];
    let slowest = 0;
    for (const omega of OMEGAS) {
      for (const d of DS) {
        const [out, inward] = [solve({ omega, d, spin: 'out' }), solve({ omega, d, spin: 'in' })];
        const same = (a: number, b: number) => Math.abs(a / b - 1) < 1e-12;
        const checks = [
          same(out.moment!, weight * d),
          same(inertia * omega * out.rate!, out.moment!),
          same(out.rate!, (9.81 * d) / (0.28 * 0.28 * omega)),
          same(out.turn! * out.sweep!, 360),
          same(inward.rate!, out.rate!) && same(inward.moment!, out.moment!) && inward.clockwise && !out.clockwise,
        ];
        if (checks.includes(false)) wrong.push(`${omega} ${d}: ${checks}`);
        slowest = Math.max(slowest, out.rate! / omega);
      }
    }
    expect(wrong).toEqual([]);
    // "Hızlı döner" koşulu: dolanma hızı dönme hızının en çok %6,3'ü.
    expect(slowest).toBeCloseTo(0.0626, 4);
    for (const angle of [0, 1, 2.5, 4]) {
      const [axle, m] = [axleAt(angle), weightMoment(axleAt(angle), 0.1)];
      expect(m[2]).toBeCloseTo(0, 12);
      expect(m[0] * axle[0] + m[1] * axle[1]).toBeCloseTo(0, 12);
    }
  });

  it('ikinci yol: okun denklemi adım adım toplanınca ok boyunu değiştirmeden modelin açısı kadar döner', () => {
    for (const [omega, d, sign] of [[30, 0.15, 1], [20, 0.2, 1], [60, 0.05, -1]] as const) {
      let h: Vec3 = [sign * inertia * omega, 0, 0];
      const steps = 20_000;
      for (let i = 0; i < steps; i++) {
        // Ağırlık hep tekerin olduğu yerden aşağı çeker; teker okun (ya da tersinin) yönündedir.
        const push = (at: Vec3): Vec3 => {
          const size = Math.hypot(at[0], at[1]);
          return [(-sign * at[1] * weight * d) / size, (sign * at[0] * weight * d) / size, 0];
        };
        const k = push(h);
        const middle = push([h[0] + (k[0] * 0.5) / steps, h[1] + (k[1] * 0.5) / steps, 0]);
        h = [h[0] + middle[0] / steps, h[1] + middle[1] / steps, 0];
      }
      const turned = Math.atan2(sign * h[1], sign * h[0]);
      expect(turned, `${omega} ${d}`).toBeCloseTo(signedRate({ omega, d, spin: sign > 0 ? 'out' : 'in' }), 6);
      expect(Math.hypot(h[0], h[1])).toBeCloseTo(inertia * omega, 6);
    }
  });

  /** Mafsala oturan simetrik cisim: eğilme açısı (yataydan aşağı) en çok ne olur? `start`: bırakılırken milin dolanma hızı */
  const deepest = (omega: number, d: number, start: number) => {
    const h = inertia * omega;
    const across = inertia / 2 + 2.5 * d * d;
    // θ düşeyden ölçülür; p, düşey eksen çevresindeki açısal momentumdur ve korunur.
    const p = across * start;
    const swing = (theta: number) => (p - h * Math.cos(theta)) / (across * Math.sin(theta) ** 2);
    const pull = (theta: number) => Math.sin(theta) * (swing(theta) ** 2 * Math.cos(theta) + (weight * d - h * swing(theta)) / across);
    let [theta, speed, most] = [Math.PI / 2, 0, 0];
    const dt = 2e-4;
    for (let t = 0; t < 1; t += dt) {
      const half = speed + (pull(theta) * dt) / 2;
      theta += half * dt;
      speed = half + (pull(theta) * dt) / 2;
      most = Math.max(most, Math.abs(theta - Math.PI / 2));
    }
    return (most * 180) / Math.PI;
  };

  it('tam denklem: modelin hızıyla dolanırken bırakılan mil yatay kalır; durgun bırakılan mil en çok 7° sallanır', () => {
    for (const [omega, d] of [[20, 0.2], [30, 0.15], [60, 0.05]] as const) expect(deepest(omega, d, solve({ omega, d }).rate!)).toBeLessThan(1e-6);
    expect(deepest(20, 0.2, 0)).toBeCloseTo(7.1, 1);
    expect(deepest(30, 0.15, 0)).toBeCloseTo(1.9, 1);
    for (const omega of [20, 40, 60]) for (const d of [0.05, 0.1, 0.2]) expect(deepest(omega, d, 0)).toBeLessThanOrEqual(deepest(20, 0.2, 0));
  });
});

describe('jiroskop tanımı', () => {
  it('etkileşim aralığa ve adıma oturtur; hesap yolu kırpmaz; anlamsız değer hata verir', () => {
    expect(gyroscopeSim.normalize({ omega: 200, d: 0.123, spin: 'yan' })).toEqual({ omega: 60, d: 0.12, spin: 'out' });
    expect(gyroscopeSim.normalize({ omega: Number.NaN }, { omega: 41.4, d: 0.05, spin: 'in' })).toEqual({ omega: 41, d: 0.05, spin: 'in' });
    expect(parseGyroscopeParams({ omega: 90, d: 0.5 })).toEqual({ omega: 90, d: 0.5, spin: 'out' });
    const wrong: SimParams[] = [{ omega: 0 }, { omega: '30' }, { d: -0.1 }, { d: 0 }, { spin: 'yan' }];
    for (const bad of wrong) expect(() => gyroscopeSim.solve(bad)).toThrow(/geçersiz/);
    expect(() => gyroscopeSim.range('spin', {})).toThrow();
  });

  it('dönme yönü kontrolü: adlar H okunun tekere göre yönünü söyler; altındaki sağ el kuralı tam metniyle', () => {
    const spin = gyroscopeSim.params.find(({ id }) => id === 'spin')!;
    if (spin.kind !== 'choice') throw new Error('dönme yönü bir seçim olmalı');
    expect(spin.options.map(({ value, label }) => [value, label])).toEqual([
      ['out', 'H oku tekere doğru'],
      ['in', 'H oku tekerin tersine'],
    ]);
    // Teker +x'teyken: H · r artı ise ok tekere doğru, eksi ise tersine bakar.
    for (const { value, label } of spin.options) {
      const h = angularMomentum([1, 0, 0], 30, value as 'out' | 'in');
      expect(label.endsWith(h[0] > 0 ? 'tekere doğru' : 'tekerin tersine'), value).toBe(true);
    }
    // Kural sağ el içindir: parmaklar x'ten y'ye kıvrılınca başparmak x × y = +z'yi gösterir (yukarıda çemberin noktalarından).
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(spin.hint).toBe('Sağ elinin parmaklarını tekerin döndüğü yönde kıvır: başparmağın H okunu gösterir.');
    for (const param of gyroscopeSim.params) if (param.kind === 'number') expect(param.hint, param.id).toBeUndefined();
  });
});
