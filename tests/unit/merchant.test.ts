import { describe, expect, it } from 'vitest';
import { PAIRS, forceCircle, merchantAngle, solveCut, type Cut, type Vec } from '@/lib/physics/merchant';
import { LARGEST, WIDTH, cutOf, merchantSim, type MerchantParams } from '@/lib/sim/merchant.sim';
import type { SimParams } from '@/lib/sim/types';

const RAD = Math.PI / 180;
const steps = (id: 'rake' | 'mu' | 'depth') => {
  const { min, max, step } = merchantSim.range(id, {});
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const states: MerchantParams[] = (['200', '300', '400'] as const).flatMap((tau) =>
  steps('rake').flatMap((rake) => steps('mu').flatMap((mu) => steps('depth').map((depth): MerchantParams => ({ rake, mu, depth, tau })))),
);
const each = (check: (p: MerchantParams, cut: Cut) => boolean) => states.filter((p) => !check(p, cutOf(p))).slice(0, 5);
const near = (a: number, b: number, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

describe('dik kesme modeli', () => {
  it('elle: α = 0°, μ = 0,8, t₀ = 0,4 mm, w = 3 mm, τ = 400 MPa', () => {
    // β = 38,66°; φ = 25,67°; tan φ = √(1 + μ²) − μ = 0,4806; τt₀w = 480 N; F_c = 2 × 480 N / tan φ.
    const tangent = Math.sqrt(1.64) - 0.8;
    const cut = solveCut({ rake: 0, mu: 0.8, depth: 0.4, width: 3, tau: 400 });
    expect(cut.beta / RAD).toBeCloseTo(38.66, 2);
    expect(cut.phi / RAD).toBeCloseTo(25.67, 2);
    expect(Math.tan(cut.phi)).toBeCloseTo(tangent, 12);
    expect(cut.cutting).toBeCloseTo(960 / tangent, 8);
    expect(cut.thrust).toBeCloseTo((960 / tangent) * 0.8, 8);
    expect(cut.shear).toBeCloseTo(480 * Math.hypot(1, 1 / tangent), 8);
    expect(cut.chip).toBeCloseTo(0.4 / tangent, 12);
  });

  it('elle: ölçülen kuvvetlerden geri hesap (α = 10°, t₀ = 0,5 mm, t_c = 1,125 mm, w = 3 mm, F_c = 1559 N, F_t = 1271 N)', () => {
    const r = 0.5 / 1.125;
    const phi = Math.atan((r * Math.cos(10 * RAD)) / (1 - r * Math.sin(10 * RAD)));
    expect(phi / RAD).toBeCloseTo(25.4, 1);
    const shear = 1559 * Math.cos(phi) - 1271 * Math.sin(phi);
    expect(shear).toBeCloseTo(864, -0.5);
    expect((shear * Math.sin(phi)) / (0.5 * 3)).toBeCloseTo(247, 0);
    const beta = 10 * RAD + Math.atan(1271 / 1559);
    expect(beta / RAD).toBeCloseTo(49.2, 1);
    expect(Math.tan(beta)).toBeCloseTo(1.16, 2);
    // Merchant bağıntısı bu ölçüme yakındır ama eşit değildir.
    expect(merchantAngle(10 * RAD, beta) / RAD).toBeCloseTo(25.4, 1);
  });

  it('üç ayrışım aynı bileşkeyi verir ve F/N = μ (bütün ızgara)', () => {
    expect(states).toHaveLength(3 * 26 * 11 * 7);
    expect(
      each(({ rake, mu }, c) => {
        const a = rake * RAD;
        return (
          near(c.shear, c.cutting * Math.cos(c.phi) - c.thrust * Math.sin(c.phi)) &&
          near(c.planeNormal, c.cutting * Math.sin(c.phi) + c.thrust * Math.cos(c.phi)) &&
          near(c.friction, c.cutting * Math.sin(a) + c.thrust * Math.cos(a)) &&
          near(c.normal, c.cutting * Math.cos(a) - c.thrust * Math.sin(a)) &&
          near(c.friction / c.normal, mu, 1e-12) &&
          [[c.cutting, c.thrust], [c.shear, c.planeNormal], [c.friction, c.normal]].every(([u, v]) => near(Math.hypot(u!, v!), c.resultant))
        );
      }),
    ).toEqual([]);
  });

  it('üç dik köşe dairenin üstündedir; her çiftin iki parçası diktir ve R\'nin ucunda buluşur', () => {
    const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1];
    expect(
      each((p, c) => {
        const { tip, center, radius, corners } = forceCircle(c, p.rake * RAD);
        const seconds = { tool: c.thrust, plane: c.planeNormal, face: c.normal };
        return PAIRS.every((kind) => {
          const corner = corners[kind];
          const rest: Vec = [tip[0] - corner[0], tip[1] - corner[1]];
          return near(Math.hypot(corner[0] - center[0], corner[1] - center[1]), radius) && Math.abs(dot(corner, rest)) < 1e-4 && near(Math.hypot(...rest), seconds[kind]);
        });
      }),
    ).toEqual([]);
  });

  it('kayma açısı geometriyle tutar: tan φ = r cos α/(1 − r sin α); talaş, kaldırılan tabakadan kalındır', () => {
    expect(each(({ rake }, c) => near(Math.tan(c.phi), (c.ratio * Math.cos(rake * RAD)) / (1 - c.ratio * Math.sin(rake * RAD)), 1e-12) && c.ratio < 0.8)).toEqual([]);
  });

  it('Merchant açısı kesme kuvvetini en küçük yapan açıdır', () => {
    /** Kayma açısı serbestken aynı kesmenin kuvveti */
    const at = (p: MerchantParams, phi: number) => {
      const [a, b] = [p.rake * RAD, Math.atan(p.mu)];
      return (Number(p.tau) * p.depth * WIDTH * Math.cos(b - a)) / (Math.sin(phi) * Math.cos(phi + b - a));
    };
    expect(each((p, c) => near(at(p, c.phi), c.cutting) && at(p, c.phi - 0.05) > c.cutting && at(p, c.phi + 0.05) > c.cutting)).toEqual([]);
  });

  it('eğilim: talaş açısı büyür ya da sürtünme azalırsa φ büyür, talaş incelir, düzlem kısalır, F_c düşer; t₀ ve τ yalnızca ölçekler', () => {
    expect(
      each((p, c) =>
        [cutOf({ ...p, rake: p.rake + 1 }), cutOf({ ...p, mu: p.mu - 0.05 })].every((d) => d.phi > c.phi && d.chip < c.chip && d.plane < c.plane && d.shear < c.shear && d.cutting < c.cutting) &&
        near(cutOf({ ...p, depth: 2 * p.depth }).cutting, 2 * c.cutting) && near(cutOf({ ...p, depth: 2 * p.depth }).phi, c.phi),
      ),
    ).toEqual([]);
  });

  it('geçerlilik: φ 21°-45°, φ + β − α < 70°, itme hep artı; en büyük bileşke ölçeğin durumunda', () => {
    const peak = cutOf(LARGEST).resultant;
    expect(each(({ rake }, c) => c.phi > 21 * RAD && c.phi < 45 * RAD && c.phi + c.beta - rake * RAD < 70 * RAD && c.thrust > 0 && c.resultant <= peak)).toEqual([]);
  });
});

describe('merchant simülasyon tanımı', () => {
  it('etkileşim aralığa ve adıma oturtur, hesap kırpmaz ve bozuk değeri reddeder', () => {
    expect(merchantSim.normalize({ rake: 99, mu: 0.613, depth: 'x', tau: '250' })).toEqual({ rake: 20, mu: 0.6, depth: 0.5, tau: '400' });
    expect(merchantSim.solve({ rake: 25 }).rake).toBe(25);
    const wrong: SimParams[] = [{ rake: 60 }, { mu: 0 }, { depth: -1 }, { tau: '250' }];
    for (const params of wrong) expect(() => merchantSim.solve(params)).toThrow(/merchant/);
    const text = merchantSim.params.find((param) => param.id === 'rake')! as { valueText?: (value: number) => string };
    expect([text.valueText!(-5), text.valueText!(15)]).toEqual(['eksi 5°', '15°']);
  });
});
