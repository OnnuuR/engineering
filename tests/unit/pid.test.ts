import { describe, expect, it } from 'vitest';
import {
  DT, HORIZON, SAMPLES, START_TEMP, STEP, TARGET_TEMP, TAU_OVEN, TAU_SENSOR,
  integralLimit, isStable, overshoot, respond, settlingTime, steadyError, type Gains,
} from '@/lib/physics/pid';
import { pidSim } from '@/lib/sim/pid.sim';

const at = (series: Float64Array, minutes: number) => series[Math.round(minutes / DT)]!;
const last = (series: Float64Array) => series[SAMPLES - 1]!;

/** Karakteristik denklemin en sağdaki kökünün gerçel kısmı (Durand-Kerner): Routh koşulundan bağımsız ikinci yol. */
function rightmost({ kp, ki, kd }: Gains): number {
  const a = TAU_OVEN * TAU_SENSOR;
  const c = [ki / a, (1 + kp) / a, (TAU_OVEN + TAU_SENSOR + kd) / a];
  type Z = [number, number];
  const mul = ([a0, a1]: Z, [b0, b1]: Z): Z => [a0 * b0 - a1 * b1, a0 * b1 + a1 * b0];
  const sub = (p: Z, q: Z): Z => [p[0] - q[0], p[1] - q[1]];
  const div = (p: Z, [d0, d1]: Z): Z => {
    const n = d0 * d0 + d1 * d1;
    return [(p[0] * d0 + p[1] * d1) / n, (p[1] * d0 - p[0] * d1) / n];
  };
  const value = (z: Z): Z => {
    const y = mul(z, z);
    const x = mul(y, z);
    return [x[0] + c[2]! * y[0] + c[1]! * z[0] + c[0]!, x[1] + c[2]! * y[1] + c[1]! * z[1]];
  };
  const roots: Z[] = [[1, 0], [0.4, 0.9], [-0.65, 0.72]];
  for (let n = 0; n < 400; n++)
    for (let i = 0; i < 3; i++) roots[i] = sub(roots[i]!, div(value(roots[i]!), mul(sub(roots[i]!, roots[(i + 1) % 3]!), sub(roots[i]!, roots[(i + 2) % 3]!))));
  return Math.max(...roots.map(([re]) => re));
}

const grid: Gains[] = [];
for (let kp = 1; kp <= 10; kp++) for (let i = 0; i <= 40; i++) for (let kd = 0; kd <= 12; kd++) grid.push({ kp, ki: i / 10, kd });

describe('PID fiziği', () => {
  it('P ve PD: benzetim, ikinci derece denklemin kapalı çözümüdür', () => {
    for (const gains of [{ kp: 4, ki: 0, kd: 0 }, { kp: 10, ki: 0, kd: 0 }, { kp: 8, ki: 0, kd: 6 }]) {
      const final = (STEP * gains.kp) / (1 + gains.kp);
      const wn = Math.sqrt((1 + gains.kp) / (TAU_OVEN * TAU_SENSOR));
      const zeta = (TAU_OVEN + TAU_SENSOR + gains.kd) / (2 * TAU_OVEN * TAU_SENSOR * wn);
      const wd = wn * Math.sqrt(1 - zeta * zeta);
      const { temp } = respond(gains);
      for (const t of [0, 1, 3.5, 7, 15, 40]) {
        const exact = final * (1 - Math.exp(-zeta * wn * t) * (Math.cos(wd * t) + ((zeta * wn) / wd) * Math.sin(wd * t)));
        expect(at(temp, t) - START_TEMP, `${JSON.stringify(gains)} t=${t}`).toBeCloseTo(exact, 4);
      }
    }
  });

  it('elle: Kp = 4 iken 20 °C kalıcı hata; aşım, yalnız P ile Kp = 10 iken %16,2', () => {
    expect(steadyError({ kp: 4, ki: 0, kd: 0 })).toBe(20);
    expect(last(respond({ kp: 4, ki: 0, kd: 0 }).temp)).toBeCloseTo(100, 2);
    // ωₙ² = 11/16, ζ = 10/(2·√(16·11)) = 0,3769; tepe = 90,909·(1 + e^(−πζ/√(1−ζ²))) = 116,2
    const zeta = 10 / (2 * Math.sqrt(16 * 11));
    const peak = (1000 / 11) * (1 + Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)));
    expect(peak).toBeCloseTo(116.2, 1);
    expect(overshoot(respond({ kp: 10, ki: 0, kd: 0 }))).toBeCloseTo(peak - 100, 1);
  });

  it('kararlılık: Routh koşulu ile karakteristik denklemin kökleri aynı şeyi söyler; sınırda salınım sönmez', () => {
    // Ki = 0 iken integralin kökü s = 0'dır, ama çıkışa bağlı değildir; kalan ikinci derece denklem hep kararlıdır.
    const wrong = grid.filter((gains, i) => i % 7 === 0 && gains.ki > 0 && isStable(gains) !== rightmost(gains) < -1e-7);
    expect(wrong).toEqual([]);
    expect(integralLimit({ kp: 4, kd: 0 })).toBeCloseTo(3.125, 12);
    // Kp = 7, Kd = 0: sınır tam 5; ω = √(8/16), salınımın genliği korunur.
    const { temp } = respond({ kp: 7, ki: 5, kd: 0 });
    const peak = (from: number, to: number) => Math.max(...temp.slice(from / DT, to / DT));
    expect(peak(9, 18)).toBeCloseTo(peak(27, 36), 0);
    expect(isStable({ kp: 7, ki: 5, kd: 0 })).toBe(false);
    expect(steadyError({ kp: 7, ki: 5, kd: 0 })).toBeNull();
  });

  it('integral kalıcı hatayı siler ve fırını sıcak tutan sinyali P yerine o taşır', () => {
    const p = respond({ kp: 8, ki: 0, kd: 0 });
    expect([last(p.p), last(p.i), last(p.d)].map((v) => Math.round(v) + 0)).toEqual([89, 0, 0]);
    const pi = respond({ kp: 4, ki: 0.5, kd: 0 });
    expect(last(pi.temp)).toBeCloseTo(TARGET_TEMP, 0);
    expect(last(pi.i)).toBeCloseTo(STEP, 0);
    expect(Math.abs(last(pi.p))).toBeLessThan(1);
    expect(steadyError({ kp: 4, ki: 0.5, kd: 0 })).toBe(0);
  });

  it('türev katkısı ölçülen eğimin eksi Kd katıdır', () => {
    const { temp, d } = respond({ kp: 8, ki: 0.4, kd: 6 });
    for (const n of [40, 100, 200, 500]) expect(d[n]).toBeCloseTo((-6 * (temp[n + 1]! - temp[n - 1]!)) / (2 * DT), 1);
  });

  it('oturma süresi: banttan son çıkış; benzetim boyunca oturmayan cevapta yoktur', () => {
    const gains = { kp: 4, ki: 0.5, kd: 0 };
    const response = respond(gains);
    const ts = settlingTime(response, 0)!;
    expect(ts).toBeCloseTo(16.2, 1);
    expect(Math.abs(at(response.temp, ts) - TARGET_TEMP)).toBeLessThanOrEqual(2);
    expect(Math.abs(at(response.temp, ts - DT) - TARGET_TEMP)).toBeGreaterThan(2);
    expect(settlingTime(respond({ kp: 4, ki: 0.1, kd: 0 }), 0)).toBeNull();
    expect(HORIZON).toBe(40);
  });

  it('geçersiz kazancı reddeder', () => {
    expect(() => respond({ kp: 0, ki: 0, kd: 0 })).toThrow(RangeError);
    expect(() => respond({ kp: 1, ki: -1, kd: 0 })).toThrow(RangeError);
    expect(() => isStable({ kp: Number.NaN, ki: 0, kd: 0 })).toThrow(RangeError);
  });
});

describe('PID tanımı', () => {
  it('kaydırıcı değerini aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(pidSim.normalize({ kp: 99, ki: 0.349, kd: -3 })).toEqual({ kp: 10, ki: 0.3, kd: 0 });
    expect(pidSim.normalize({ kp: 'x' }, { kp: 5, ki: 1, kd: 2 })).toEqual({ kp: 5, ki: 1, kd: 2 });
    expect(pidSim.solve({ kp: 29 }).steadyError).toBeCloseTo(100 / 30, 9);
    expect(() => pidSim.solve({ kp: 'x' })).toThrow(TypeError);
  });

  it('kararsızken sonuç uydurmaz', () => {
    const q = pidSim.solve({ kp: 4, ki: 3.5, kd: 0 });
    expect(q.unstable).toBe(true);
    for (const id of pidSim.validity!.affected) expect(q[id], id).toBeNaN();
    expect(q.integralLimit).toBeCloseTo(3.125, 12);
  });
});
