import { describe, expect, it } from 'vitest';
import { PERIOD, STROKE, energyAt, energyTaken, fluctuation, motorPower, speedAfter, speedAt, spinEnergy, strokePower } from '@/lib/physics/flywheel';
import { FLYWHEEL_RANGES, flywheelSim, parseFlywheelParams, wheelOf, type FlywheelParams } from '@/lib/sim/flywheel.sim';
import { isClose } from './support/close';

const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [IS, NS, WS] = [grid(FLYWHEEL_RANGES.inertia), grid(FLYWHEEL_RANGES.speed), grid(FLYWHEEL_RANGES.work)];
const STATES: FlywheelParams[] = IS.flatMap((inertia) => NS.flatMap((speed) => WS.map((work) => ({ inertia, speed, work }))));
const RPM = Math.PI / 30;

/** Elle, ürünün işlevleri olmadan: 1 s'lik dönem, 0,1 s'lik vuruş [kg·m², d/dk, kJ] */
function byHand({ inertia, speed, work }: FlywheelParams) {
  const taken = 0.9 * work;
  const highest = (2 * Math.PI * speed) / 60;
  const lowest = Math.sqrt(highest ** 2 - (2000 * taken) / inertia);
  return { taken, stored: (inertia * highest ** 2) / 2000, slowest: (lowest * 60) / (2 * Math.PI), delta: (200 * (highest - lowest)) / (highest + lowest) };
}

/** İkinci yol: I·ω·dω/dt = P_motor − P_yük zaman adımıyla (RK4) çözülür; `motor` momenti hızın işlevidir [N·m]. */
function march({ inertia, speed, work }: FlywheelParams, motor: (omega: number) => number): { lowest: number; end: number } {
  const steps = 2000;
  const h = 1 / steps;
  let omega = speed * RPM;
  let lowest = omega;
  for (let i = 0; i < steps; i++) {
    const load = i < steps / 10 ? work * 10_000 : 0;
    const rate = (w: number) => (motor(w) - load / w) / inertia;
    const k1 = rate(omega);
    const k2 = rate(omega + (h / 2) * k1);
    const k3 = rate(omega + (h / 2) * k2);
    const k4 = rate(omega + h * k3);
    omega += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    lowest = Math.min(lowest, omega);
  }
  return { lowest: lowest / RPM, end: omega / RPM };
}

describe('volan modeli', () => {
  it('elle hesaplanan değerler: küçük, büyük ve hızlı volan; ağır vuruş', () => {
    const read = (inertia: number, speed: number, work: number) => {
      const q = flywheelSim.solve({ inertia, speed, work }) as Record<string, number>;
      return [q.stored!.toFixed(2), q.taken!.toFixed(2), q.slowest!.toFixed(1), q.fluctuation!.toFixed(1)];
    };
    expect(read(20, 240, 2)).toEqual(['6.32', '1.80', '202.9', '16.7']);
    expect(read(80, 240, 2)).toEqual(['25.27', '1.80', '231.3', '3.7']);
    expect(read(20, 300, 2)).toEqual(['9.87', '1.80', '271.3', '10.1']);
    expect(read(20, 240, 3)).toEqual(['6.32', '2.70', '181.6', '27.7']);
    expect([motorPower(2000), strokePower(2000), energyTaken(2000)]).toEqual([2000, 20_000, 1800]);
  });

  it('bütün ızgarada elle hesapla aynıdır; makine hiç durmaz ve volanda enerjinin en az %38\'i kalır', () => {
    expect(STATES).toHaveLength(81 * 11 * 5);
    const failures: string[] = [];
    let least = 1;
    for (const state of STATES) {
      const q = flywheelSim.solve(state) as Record<string, number>;
      const hand = byHand(state);
      const same = isClose(q.taken, hand.taken, 10) && isClose(q.stored, hand.stored, 10) && isClose(q.slowest, hand.slowest, 9) && isClose(q.fluctuation, hand.delta, 9);
      // Vuruşun volandan aldığı ile motorun vuruşta verdiği, işin tamamıdır.
      const whole = isClose(q.taken! + q.motorPower! * 0.1, state.work, 10) && isClose(q.strokePower! * 0.1, state.work, 10) && isClose(q.motorPower! * 1, state.work, 10);
      if (!same || !whole) failures.push(JSON.stringify(state));
      least = Math.min(least, (q.stored! - q.taken!) / q.stored!);
    }
    expect(failures).toEqual([]);
    expect(least).toBeGreaterThan(0.38);
    expect(least).toBeLessThan(0.39);
  });

  it('hız dalgalanması ΔE/(I·ω_ort²)\'dir; ağır ya da hızlı volanda azalır, ağır vuruşta artar', () => {
    const failures: string[] = [];
    const delta = (inertia: number, speed: number, work: number) => flywheelSim.solve({ inertia, speed, work }).fluctuation as number;
    for (const { inertia, speed, work } of STATES) {
      const { taken, slowest } = byHand({ inertia, speed, work });
      const mean = ((speed + slowest) / 2) * RPM;
      const now = delta(inertia, speed, work);
      if (!isClose(now, (100 * taken * 1000) / (inertia * mean ** 2), 9)) failures.push(`bağıntı ${inertia} ${speed} ${work}`);
      if (!(delta(inertia + 1, speed, work) < now && delta(inertia, speed + 10, work) < now && delta(inertia, speed, work + 0.5) > now)) failures.push(`yön ${inertia} ${speed} ${work}`);
      // Atalet momenti iki katına çıkınca dalgalanma yarıdan da aza iner: ortalama hız da yükselir.
      if (!(delta(2 * inertia, speed, work) < now / 2)) failures.push(`iki kat ${inertia} ${speed} ${work}`);
    }
    expect(failures).toEqual([]);
  });

  it('hareket denkleminin sayısal çözümü aynı en düşük hızı verir ve dönem sonunda baştaki hıza döner', () => {
    for (const state of [{ inertia: 20, speed: 240, work: 2 }, { inertia: 80, speed: 240, work: 2 }, { inertia: 20, speed: 200, work: 3 }, { inertia: 100, speed: 300, work: 1 }]) {
      const constantPower = march(state, (omega) => (state.work * 1000) / omega);
      expect(constantPower.lowest, JSON.stringify(state)).toBeCloseTo(flywheelSim.solve(state).slowest as number, 4);
      expect(constantPower.end, JSON.stringify(state)).toBeCloseTo(state.speed, 4);
    }
  });

  it('motorun gücü yerine momenti sabit olsaydı en düşük hız aralığın her ucunda en çok 0,2 d/dk değişirdi', () => {
    const gaps = [20, 100].flatMap((inertia) =>
      [200, 300].flatMap((speed) =>
        [1, 3].map((work) => {
          const state = { inertia, speed, work };
          // Dönem sonunda hızı geri getiren moment, ikiye bölerek aranır.
          let [low, high] = [(500 * work) / (speed * RPM), (4000 * work) / (speed * RPM)];
          for (let i = 0; i < 50; i++) {
            const torque = (low + high) / 2;
            if (march(state, () => torque).end > speed) high = torque;
            else low = torque;
          }
          return Math.abs(march(state, () => low).lowest - byHand(state).slowest);
        }),
      ),
    );
    expect(Math.max(...gaps)).toBeLessThan(0.21);
    expect(Math.max(...gaps)).toBeGreaterThan(0.15);
  });

  it('bir dönem: enerji vuruşta iner, kalan sürede eşit hızla dolar; en düşük an vuruşun sonudur', () => {
    expect([PERIOD, STROKE]).toEqual([1, 0.1]);
    for (const state of [{ inertia: 20, speed: 240, work: 2 }, { inertia: 55, speed: 270, work: 3 }]) {
      const wheel = wheelOf(state);
      const { stored, taken, slowest } = byHand(state);
      const kj = (time: number) => energyAt(wheel, time) / 1000;
      expect([kj(0), kj(0.1), kj(1)]).toEqual([expect.closeTo(stored, 9), expect.closeTo(stored - taken, 9), expect.closeTo(stored, 9)]);
      // Boşalma dolmadan dokuz kat hızlıdır: 0,1 saniyede çıkan, 0,9 saniyede geri girer.
      expect((kj(0) - kj(0.05)) / 0.05 / ((kj(0.6) - kj(0.55)) / 0.05)).toBeCloseTo(9, 6);
      expect(kj(0.55) - kj(0.1)).toBeCloseTo(state.work * 0.45, 9);
      const speeds = Array.from({ length: 101 }, (_, i) => speedAt(wheel, i / 100) / RPM);
      expect(speeds.indexOf(Math.min(...speeds))).toBe(10);
      expect([speeds[0], speeds[10], speeds[100]]).toEqual([expect.closeTo(state.speed, 9), expect.closeTo(slowest, 9), expect.closeTo(state.speed, 9)]);
      expect(speedAfter(wheel) / RPM).toBeCloseTo(slowest, 9);
    }
  });

  it('enerjisi vuruşa yetmeyen volan hata verir; hareketsiz sayılmaz', () => {
    expect(() => speedAfter({ inertia: 20, speed: 10, work: 3000 })).toThrow(RangeError);
    expect(spinEnergy(20, 10)).toBeLessThan(energyTaken(3000));
    expect(fluctuation(3, 1)).toBe(1);
  });
});

describe('volan tanımı', () => {
  it('aralıklar 20-100, 200-300 ve 1-3; normalize adıma oturtur, bozuk değer önceki değerle onarılır', () => {
    expect(FLYWHEEL_RANGES).toEqual({ inertia: { min: 20, max: 100, step: 1 }, speed: { min: 200, max: 300, step: 10 }, work: { min: 1, max: 3, step: 0.5 } });
    expect(flywheelSim.defaults()).toEqual({ inertia: 20, speed: 240, work: 2 });
    expect(flywheelSim.normalize({ inertia: 47.4, speed: 247, work: 2.2 })).toEqual({ inertia: 47, speed: 250, work: 2 });
    expect(flywheelSim.normalize({ inertia: 999, speed: 0, work: 9 })).toEqual({ inertia: 100, speed: 200, work: 3 });
    expect(flywheelSim.normalize({ speed: 'x' }, { inertia: 80, speed: 260, work: 3 })).toEqual({ inertia: 80, speed: 260, work: 3 });
    expect(() => parseFlywheelParams({ inertia: 'x' })).toThrow(TypeError);
    expect(() => parseFlywheelParams({ work: 0 })).toThrow(TypeError);
    expect(() => flywheelSim.range('mass', {})).toThrow();
    // Hesap yolu kırpmaz: kaydırıcının dışındaki volan da çözülür.
    expect(flywheelSim.solve({ inertia: 200, speed: 240, work: 2 }).stored).toBeCloseTo(byHand({ inertia: 200, speed: 240, work: 2 }).stored, 9);
  });
});
