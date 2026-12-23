import { describe, expect, it } from 'vitest';
import { START_TEMP, respond, shareAt, timeOf } from '@/lib/physics/firstorder';
import { firstorderSim } from '@/lib/sim/firstorder.sim';

/** τ·y′ = r − y denklemini kapalı çözümden habersiz çözer: RK4, sabit adım. */
function integrate(water: number, tau: number, time: number): number {
  const steps = 2000;
  const h = time / steps;
  const slope = (temp: number) => (water - temp) / tau;
  let temp = START_TEMP;
  for (let n = 0; n < steps; n++) {
    const a = slope(temp);
    const b = slope(temp + (h / 2) * a);
    const c = slope(temp + (h / 2) * b);
    const d = slope(temp + h * c);
    temp += (h / 6) * (a + 2 * b + 2 * c + d);
  }
  return temp;
}

const WATERS = [30, 40, 55, 80, 90];
const TAUS = [2, 3, 5, 8, 12];

describe('birinci mertebe cevap', () => {
  it('kapalı çözüm, denklemin sayısal çözümüyle aynıdır', () => {
    for (const water of WATERS)
      for (const tau of TAUS)
        for (const time of [0, 1, 5, 17, 60]) expect(respond(water, tau, time).temp, `${water}/${tau}/${time}`).toBeCloseTo(integrate(water, tau, time), 5);
  });

  it('elle: τ = 5 s ve 80 °C için 5 s sonra 57,9 °C; 40 °C için 32,6 °C; τ = 10 s ile 30 s sonra 77,0 °C', () => {
    // 20 + 60·(1 − 0,36788) = 57,927; 20 + 20·0,63212 = 32,642; 20 + 60·(1 − 0,049787) = 77,013
    expect(respond(80, 5, 5).temp).toBeCloseTo(57.927, 3);
    expect(respond(40, 5, 5).temp).toBeCloseTo(32.642, 3);
    expect(respond(80, 10, 30).temp).toBeCloseTo(77.013, 3);
    expect([respond(80, 5, 0).initialRate, respond(40, 5, 0).initialRate]).toEqual([12, 4]);
  });

  it('kalan fark her τ sonunda, nereden başlanırsa başlansın, 0,368 katına iner', () => {
    for (const water of WATERS)
      for (const tau of TAUS)
        for (const start of [0, 0.7, 3, 11]) {
          const ratio = respond(water, tau, start + tau).remaining / respond(water, tau, start).remaining;
          expect(ratio, `${water}/${tau}/${start}`).toBeCloseTo(1 / Math.E, 10);
        }
    // Yüzdeler: 1, 2, 3, 4 ve 5 zaman sabiti
    expect([1, 2, 3, 4, 5].map((n) => Math.round(100 * shareAt(n * 7, 7)))).toEqual([63, 86, 95, 98, 99]);
  });

  it('başlangıç teğeti suyun sıcaklığını tam τ anında keser; eğri ise o anda yolun %63,2’sindedir', () => {
    for (const water of WATERS)
      for (const tau of TAUS) {
        // Teğet, eğrinin kendisinden: çok kısa bir sürede alınan yol
        const slope = (respond(water, tau, 1e-6).temp - START_TEMP) / 1e-6;
        expect((water - START_TEMP) / slope).toBeCloseTo(tau, 4);
        expect(respond(water, tau, tau).share).toBeCloseTo(0.63212, 5);
      }
  });

  it('değişim hızı kalan farkla orantılıdır ve hep azalır', () => {
    for (const time of [0, 2, 9, 30]) {
      const now = respond(80, 6, time);
      const slope = (respond(80, 6, time + 1e-5).temp - now.temp) / 1e-5;
      expect(slope).toBeCloseTo(now.remaining / 6, 3);
      expect(now.rate).toBeCloseTo(slope, 3);
      expect(respond(80, 6, time + 1).rate).toBeLessThan(now.rate);
    }
  });

  it('yolun payı ve yarı süresi basamağın boyuna bağlı değildir: yol da hız da aynı oranda büyür', () => {
    for (const tau of TAUS) {
      const half = timeOf(0.5, tau);
      expect(half).toBeCloseTo(0.693147 * tau, 4);
      for (const water of WATERS) {
        expect(respond(water, tau, half).temp).toBeCloseTo((START_TEMP + water) / 2, 9);
        expect((water - START_TEMP) / respond(water, tau, 0).initialRate).toBeCloseTo(tau, 9);
      }
    }
    expect(timeOf(0.5, 5)).toBeCloseTo(3.4657, 4);
    expect(timeOf(0.98, 1)).toBeCloseTo(3.912, 3);
  });

  it('geçersiz girdiyi reddeder', () => {
    expect(() => respond(80, 0, 1)).toThrow(RangeError);
    expect(() => respond(80, 5, -1)).toThrow(RangeError);
    expect(() => respond(Number.NaN, 5, 1)).toThrow(RangeError);
  });
});

describe('birinci mertebe tanımı', () => {
  it('kaydırıcı değerini aralığa ve adıma oturtur; hesap yolu kırpmaz', () => {
    expect(firstorderSim.normalize({ water: 120, tau: 4.4, time: -3 })).toEqual({ water: 90, tau: 4, time: 0 });
    expect(firstorderSim.normalize({ tau: 'x' }, { water: 61, tau: 7, time: 9 })).toEqual({ water: 61, tau: 7, time: 9 });
    expect(firstorderSim.solve({ water: 220, tau: 20, time: 20 }).temp).toBeCloseTo(20 + 200 * (1 - 1 / Math.E), 9);
    expect(() => firstorderSim.solve({ tau: 'x' })).toThrow(TypeError);
  });

  it('kalan fark ile sıcaklık birbirini tamamlar; zaman ekseni en yavaş termometrenin 5τ’sunu içerir', () => {
    const q = firstorderSim.solve({ water: 80, tau: 5, time: 5 });
    expect(Number(q.temp) + Number(q.remaining)).toBeCloseTo(80, 9);
    expect(q.half).toBeCloseTo(5 * Math.LN2, 12);
    expect(firstorderSim.range('time', {}).max).toBe(5 * firstorderSim.range('tau', {}).max);
  });
});
