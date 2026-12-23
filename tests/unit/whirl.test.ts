import { describe, expect, it } from 'vitest';
import { criticalOmega, elasticCurve, midStiffness, staticSag, toRpm, whirl } from '@/lib/physics/whirl';
import { amplitudePeak, amplitudeRatio } from '@/lib/physics/resonance';
import { DAMPING, DISC_MASS, NEAR, STEEL_MODULUS, WHIRL_RANGES, parseWhirlParams, whirlSim, type WhirlParams } from '@/lib/sim/whirl.sim';
import { formatById } from '@/lib/sim/display';

const DEG = 180 / Math.PI;
const steel = (diameter: number, span: number) => midStiffness({ diameter, span, modulus: 200e9 });
const solve = (patch: Partial<WhirlParams> = {}) => whirlSim.solve({ ...whirlSim.defaults(), ...patch }) as Record<string, number>;
const gridOf = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const shown = (patch: Partial<WhirlParams>, id: string) => formatById(whirlSim, solve(patch), id).replace(/\s/g, ' ');

describe('milin rijitliği ve kritik hızı', () => {
  it('elle hesap: 30 mm çap, 0,8 m aralık, 30 kg disk', () => {
    // I = π·30⁴/64 = 39761 mm⁴; k = 48·200000·39761/800³ = 745,5 N/mm; ω = √(745515/30) = 157,64 rad/s
    const k = steel(0.03, 0.8);
    expect(k / 1000).toBeCloseTo(745.51, 1);
    expect(criticalOmega(k, 30)).toBeCloseTo(157.64, 2);
    expect(toRpm(criticalOmega(k, 30))).toBeCloseTo(1505.35, 1);
    expect(staticSag(k, 30) * 1000).toBeCloseTo(0.3948, 4);
  });

  it('çapın karesiyle artar, yatak aralığının 1,5. kuvvetiyle azalır, kütlenin kareköküyle ters orantılıdır', () => {
    const speed = (d: number, L: number, m = 30) => criticalOmega(steel(d, L), m);
    expect(speed(0.04, 0.8) / speed(0.02, 0.8)).toBeCloseTo(4, 12);
    expect(speed(0.03, 0.5) / speed(0.03, 1)).toBeCloseTo(2 ** 1.5, 12);
    expect(speed(0.03, 0.8, 120) / speed(0.03, 0.8, 30)).toBeCloseTo(0.5, 12);
  });

  it('durgun sehimden de aynı kritik hız çıkar: ω_kr = √(g/δ), devir olarak 946/√δ (δ mm)', () => {
    for (const [d, L] of [[0.02, 1], [0.03, 0.8], [0.04, 0.5]] as const) {
      const k = steel(d, L);
      const sag = staticSag(k, 30);
      expect(Math.sqrt(9.81 / sag)).toBeCloseTo(criticalOmega(k, 30), 9);
      expect(946 / Math.sqrt(sag * 1000) / toRpm(criticalOmega(k, 30))).toBeCloseTo(1, 3);
    }
  });
});

/**
 * Aynı diskin hareket denklemi, zamanda adım adım (m = k = e = 1; birim zaman 1/ω_kr, bir saniyenin yaklaşık yüz ellide
 * biri). `speed` hız oranını zamana bağlar; hız değişiyorsa kaçıklığın teğet ivmesi de kuvvete girer. Mil durgundan başlar.
 */
function integrate(speed: (t: number) => number, zeta: number, until: number): { bend: number; lead: number; offset: number; largest: number } {
  const step = 0.01;
  const force = (t: number, angle: number): [number, number] => {
    const [w, a] = [speed(t), (speed(t + 1e-4) - speed(t - 1e-4)) / 2e-4];
    return [w * w * Math.cos(angle) + a * Math.sin(angle), w * w * Math.sin(angle) - a * Math.cos(angle)];
  };
  const slope = (t: number, [x, u, y, v, angle]: number[]) => {
    const [fx, fy] = force(t, angle!);
    return [u!, fx - 2 * zeta * u! - x!, v!, fy - 2 * zeta * v! - y!, speed(t)];
  };
  const at = (from: number[], rate: number[], h: number) => from.map((value, i) => value + h * rate[i]!);
  let state = [0, 0, 0, 0, 0];
  let largest = 0;
  for (let n = 0; n < Math.round(until / step); n++) {
    const t = n * step;
    const a = slope(t, state);
    const b = slope(t + step / 2, at(state, a, step / 2));
    const c = slope(t + step / 2, at(state, b, step / 2));
    const d = slope(t + step, at(state, c, step));
    state = state.map((value, i) => value + (step / 6) * (a[i]! + 2 * b[i]! + 2 * c[i]! + d[i]!));
    largest = Math.max(largest, Math.hypot(state[0]!, state[2]!));
  }
  const [x, , y, , heavy] = state as [number, number, number, number, number];
  const turn = 2 * Math.PI;
  const lead = (((heavy - Math.atan2(y, x)) % turn) + turn) % turn;
  return { bend: Math.hypot(x, y), lead, offset: Math.hypot(x + Math.cos(heavy), y + Math.sin(heavy)), largest };
}

describe('savrulma', () => {
  it.each([
    [0.5, 0.3304, 7.59, 1.3282],
    [0.8, 1.6246, 23.96, 2.5707],
    [1, 5, 90, 5.099],
    [1.2, 2.8731, 151.39, 2.0519],
    [3, 1.1218, 175.71, 0.1454],
  ])('hız oranı %f: eğilme, açı ve kütle merkezinin uzaklığı elle hesapla ve zamanda çözülen hareketle tutar', (q, bend, lead, offset) => {
    const got = whirl(q, 0.1);
    expect(got.bend).toBeCloseTo(bend, 3);
    expect(got.lead * DEG).toBeCloseTo(lead, 1);
    expect(got.offset).toBeCloseTo(offset, 3);
    const moved = integrate(() => q, 0.1, 200);
    expect(moved.bend).toBeCloseTo(got.bend, 4);
    expect(moved.lead).toBeCloseTo(got.lead, 4);
    expect(moved.offset).toBeCloseTo(got.offset, 4);
  });

  it('ağır yan her sönümde yalnızca kritik hızın üstünde 90 dereceyi geçer; çok hızlıda eğilme kaçıklığa, kütle merkezi eksene yaklaşır', () => {
    for (const zeta of [0.02, 0.1, 0.4]) {
      for (const q of [0.2, 0.7, 0.99]) expect(whirl(q, zeta).lead).toBeLessThan(Math.PI / 2);
      expect(whirl(1, zeta).lead).toBeCloseTo(Math.PI / 2, 12);
      for (const q of [1.01, 1.5, 4, 12]) expect(whirl(q, zeta).lead).toBeGreaterThan(Math.PI / 2);
      const far = whirl(60, zeta);
      expect([far.bend, far.offset]).toEqual([expect.closeTo(1, 2), expect.closeTo(0, 1)]);
      expect(180 - far.lead * DEG).toBeLessThan(1);
    }
  });

  it('eğilmenin tepesi genlik oranınınkiyle aynı yüksekliktedir: y/e, q hız oranında M(1/q)dur', () => {
    for (const q of [0.3, 1, 1.0102, 2, 9]) expect(whirl(q, 0.1).bend).toBeCloseTo(amplitudeRatio({ r: 1 / q, zeta: 0.1 }), 12);
    const top = Math.max(...Array.from({ length: 3001 }, (_, i) => whirl(0.7 + i / 5000, 0.1).bend));
    expect(top).toBeCloseTo(amplitudePeak(0.1)!.ratio, 5);
    expect(top).toBeCloseTo(5.0252, 4);
  });

  it('eğilmenin büyümesi zaman ister: kritik hızda ilk turda yarıya varmaz, kritik hızdan çok çabuk geçen mil daha az açılır', () => {
    expect(integrate(() => 1, 0.1, 2 * Math.PI).bend).toBeLessThan(0.5 * whirl(1, 0.1).bend);
    const runUp = (time: number) => integrate((t) => 0.5 + (1.5 * t) / time, 0.1, time).largest;
    // 30 mm'lik milde birim zaman 1/158 s: yarısından iki katına çeyrek saniyede ve 13 saniyede çıkış
    const [quick, slow] = [runUp(40), runUp(2000)];
    expect(slow).toBeCloseTo(5.025, 1);
    expect(quick).toBeLessThan(0.9 * slow);
  });

  it('duran milde eğilme yoktur, açı tanımsızdır, kütle merkezi kaçıklık kadar uzaktadır', () => {
    expect(whirl(0, 0.1)).toEqual({ bend: 0, lead: Number.NaN, offset: 1 });
  });

  it('elastik eğri: yataklarda sıfır, ortada 1 ve yatay; çeyrekte 11/16', () => {
    expect([elasticCurve(0), elasticCurve(0.5), elasticCurve(1)]).toEqual([0, 1, 0]);
    expect(elasticCurve(0.25)).toBeCloseTo(11 / 16, 12);
    expect(elasticCurve(0.75)).toBeCloseTo(11 / 16, 12);
    expect((elasticCurve(0.5) - elasticCurve(0.4999)) / 1e-4).toBeLessThan(1e-3);
  });
});

describe('whirl tanımı', () => {
  it('sabitler ve aralığın iki ucu', () => {
    expect([DISC_MASS, STEEL_MODULUS, DAMPING, NEAR]).toEqual([30, 200e9, 0.1, { from: 0.8, to: 1.2 }]);
    expect(solve({ diameter: 20, span: 1 }).criticalSpeed).toBeCloseTo(478.7, 1);
    expect(solve({ diameter: 40, span: 0.5 }).criticalSpeed).toBeCloseTo(5416.2, 1);
  });

  it('gösterinin iki ucu ve arası: biçimlenmiş okumalar', () => {
    const row = (patch: Partial<WhirlParams>) => ['criticalSpeed', 'ratio', 'bend', 'offset', 'lead'].map((id) => shown(patch, id));
    expect(row({})).toEqual(['1505 d/dk', '0,50', '0,33', '1,33', '8°']);
    expect(row({ speed: 1500 })).toEqual(['1505 d/dk', '1,00', '4,98', '5,11', '88°']);
    expect(row({ speed: 4500 })).toEqual(['1505 d/dk', '2,99', '1,12', '0,15', '176°']);
    expect([row({ speed: 0 }).slice(0, 4), solve({ speed: 0 }).lead]).toEqual([['1505 d/dk', '0,00', '0,00', '1,00'], Number.NaN]);
    expect([shown({}, 'stiffness'), shown({}, 'sag')]).toEqual(['746 N/mm', '0,395 mm']);
  });

  it('kaydırıcıların altındaki notlar modelin sabitlerini söyler', () => {
    const hint = (id: string) => whirlSim.params.find((param) => param.id === id)!.hint?.replace(/\s/g, ' ');
    expect(hint('speed')).toBe('Dönüş 100 kat yavaş; eğilme ve kaçıklık çok büyütülmüş çizilir. Sönüm oranı 0,10.');
    expect(hint('diameter')).toBe(`Mil çelik, E = ${STEEL_MODULUS / 1e9} GPa. Ortasındaki disk ${DISC_MASS} kg.`);
    expect(hint('span')).toBeUndefined();
  });

  it('"çok yakın" uyarısı tablonun yazdığı orana bakar: 0,80 ile 1,20 arası', () => {
    const wrong: string[] = [];
    for (const diameter of gridOf(WHIRL_RANGES.diameter)) {
      for (const span of gridOf(WHIRL_RANGES.span)) {
        for (const speed of gridOf(WHIRL_RANGES.speed)) {
          const q = whirlSim.solve({ speed, diameter, span });
          const written = Number(formatById(whirlSim, q, 'ratio').replace(',', '.'));
          if (q.near !== (written >= 0.8 && written <= 1.2)) wrong.push(JSON.stringify({ speed, diameter, span }));
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('aralığın sınırları: milin kütlesi kritik hızı en çok %7,7 oynatır; ikinci kritik hız 6000 d/dk üstündedir', () => {
    const [rho, E] = [7850, 200e9];
    const excess: number[] = [];
    const second: number[] = [];
    for (const d of gridOf(WHIRL_RANGES.diameter)) {
      for (const L of gridOf(WHIRL_RANGES.span)) {
        // Rayleigh: ortasından yüklü eğride milin kütlesinin 17/35'i diske eklenir.
        const shaft = ((rho * Math.PI * (d / 1000) ** 2) / 4) * L;
        excess.push(Math.sqrt((DISC_MASS + (17 / 35) * shaft) / DISC_MASS) - 1);
        // Çıplak milin iki yarım dalgalı biçimi. Disk düğümdedir, yalnızca yatar; dönüşle eş zamanlı savrulmada ince diskin
        // jiroskop etkisi yatmayı sertleştirir (kutupsal atalet momenti çapsalın iki katı), yani bu bir alt sınırdır.
        second.push(toRpm(((2 * Math.PI) / L) ** 2 * Math.sqrt(E / rho) * (d / 4000)));
      }
    }
    expect(Math.min(...excess)).toBeCloseTo(0.01, 3);
    expect(Math.max(...excess)).toBeCloseTo(0.077, 3);
    expect(Math.min(...second)).toBeGreaterThan(1.5 * WHIRL_RANGES.speed.max);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, anlamsız değerde hata verir', () => {
    expect(whirlSim.normalize({ speed: 1512, diameter: 60, span: 0.62 })).toEqual({ speed: 1500, diameter: 40, span: 0.6 });
    expect(whirlSim.normalize({ speed: 'hızlı', span: Number.NaN }, { speed: 3000, diameter: 25, span: 0.7 })).toEqual({ speed: 3000, diameter: 25, span: 0.7 });
    expect(solve({ speed: 9000 }).ratio).toBeCloseTo(5.979, 3);
    expect(() => parseWhirlParams({ span: 0 })).toThrow('"span" geçersiz');
    expect(() => parseWhirlParams({ speed: -50 })).toThrow('"speed" geçersiz');
    expect(() => parseWhirlParams({ diameter: '30' })).toThrow('"diameter" geçersiz');
    expect(() => whirlSim.range('kütle', {})).toThrow('sayısal bir parametre değil');
  });
});
