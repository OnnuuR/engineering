import { describe, expect, it } from 'vitest';
import { FINISH_RATIO, MARTENSITE_START, NOSE_T, martensiteAt, productAt, startTime, structureAfter, transformedAt } from '@/lib/physics/ttt';
import { TEMP_RANGE, parseTttParams, structureOf, tttSim, type Hold, type TttParams } from '@/lib/sim/ttt.sim';
import type { SimParams } from '@/lib/sim/types';

const percent = (value: number) => Number((100 * value).toFixed(1));
const TEMPS = Array.from({ length: 141 }, (_, i) => 20 + 5 * i);
const HOLDS: readonly Hold[] = ['1', '10', '100', '1000'];
const states: TttParams[] = TEMPS.flatMap((temp) => HOLDS.flatMap((hold) => [false, true].map((quench) => ({ temp, hold, quench }))));

describe('TTT eğrisi', () => {
  it('başlama süreleri elle hesapla tutar', () => {
    // (177/(727 − T))^m · exp{B·[1/(T + 273) − 1/823]}; B = m·823²/177: perlitte 19133,6, beynitte 15306,9.
    const pearlite = (t: number) => (177 / (727 - t)) ** 5 * Math.exp(19133.588 * (1 / (t + 273) - 1 / 823));
    const bainite = (t: number) => (177 / (727 - t)) ** 4 * Math.exp(15306.87 * (1 / (t + 273) - 1 / 823));
    for (const t of [560, 600, 650, 700, 720]) expect(startTime(t) / pearlite(t), `${t}`).toBeCloseTo(1, 5);
    for (const t of [540, 450, 400, 300, 220]) expect(startTime(t) / bainite(t), `${t}`).toBeCloseTo(1, 5);
    const rounded = Object.fromEntries([700, 650, 600, 550, 400, 300, 250].map((t) => [t, Number(startTime(t).toPrecision(2))]));
    expect(rounded).toEqual({ 700: 340, 650: 5.2, 600: 1.4, 550: 1, 400: 5.4, 300: 99, 250: 810 });
    expect([startTime(727), startTime(800)]).toEqual([Infinity, Infinity]);
  });

  it('C biçimi: burna dek iner, burundan sonra yükselir; en kısa süre 550 °C\'dedir', () => {
    const grid = Array.from({ length: 1013 }, (_, i) => 220 + i / 2);
    const wrong = grid.slice(1).filter((t) => (t <= NOSE_T ? startTime(t) >= startTime(t - 0.5) : startTime(t) <= startTime(t - 0.5)));
    expect(wrong).toEqual([]);
    expect(startTime(NOSE_T)).toBe(1);
    // İki parça burunda aynı süreyi verir: eğri kopmaz.
    expect(startTime(NOSE_T - 1e-6)).toBeCloseTo(1, 9);
    expect([productAt(550), productAt(545)]).toEqual(['perlit', 'beynit']);
  });

  it('başlama %1, bitiş %99: aralarında 7,7 kat vardır', () => {
    expect(FINISH_RATIO).toBeCloseTo(7.71, 2);
    for (const t of [690, 600, 400, 250]) {
      expect(transformedAt(t, startTime(t))).toBeCloseTo(0.01, 12);
      expect(transformedAt(t, startTime(t) * FINISH_RATIO)).toBeCloseTo(0.99, 12);
    }
  });

  it('10 s sonunda: 700 °C\'de milyonda birden az, 600 °C\'de %97,7; öbür paylar', () => {
    expect(transformedAt(700, 10)).toBeLessThan(1e-6);
    // Elle: t_b(600) = 1,389 s; (10/1,389)³ = 373; 0,99^373 = 0,0235.
    expect(percent(transformedAt(600, 10))).toBe(97.7);
    expect([650, 640, 630, 620].map((t) => percent(transformedAt(t, 10)))).toEqual([7, 20.5, 44.3, 71.4]);
  });

  it('sürekli soğumada dönüşüm, eğrinin kesildiği yerden daha geç ve daha soğukta başlar (toplama kuralı)', () => {
    // Sabit hızla soğuma: geçen her dt, o sıcaklıktaki başlama süresinin dt/t_b kadarını harcar; toplam 1 olunca başlar.
    const step = 0.01;
    for (const rate of [2, 20, 100, 150]) {
      let [cut, start] = [NaN, NaN];
      let spent = 0;
      for (let t = 727 - step; t > MARTENSITE_START && Number.isNaN(start); t -= step) {
        spent += step / rate / startTime(t);
        if (Number.isNaN(cut) && (727 - t) / rate >= startTime(t)) cut = t;
        if (spent >= 1) start = t;
      }
      // Daha soğuk, sabit hızda daha geç demektir.
      expect(start, `${rate} °C/s`).toBeLessThan(cut - 3);
    }
    // Eğriye değmeden geçen sabit hızlı soğumada da hiç başlamaz: TTT burnunun önünden geçmek yeter.
    const grid = Array.from({ length: 5069 }, (_, i) => 220.1 + i / 10);
    const tangent = Math.max(...grid.map((t) => (727 - t) / startTime(t)));
    expect(grid.reduce((sum, t) => sum + 0.1 / tangent / startTime(t), 0)).toBeLessThan(1);
  });
});

describe('martenzit ve paylar', () => {
  it('M_s = 220 °C\'de başlar, payı sıcaklıkla artar: 150 °C\'de %53,7, 100\'de %73,3, 20\'de %88,9', () => {
    // Elle: 1 − e^(−0,011·70) = 1 − 0,463; 1 − e^(−1,32) = 1 − 0,267; 1 − e^(−2,2) = 1 − 0,111.
    expect([220, 150, 100, 20].map((t) => percent(martensiteAt(t)))).toEqual([0, 53.7, 73.3, 88.9]);
    expect(martensiteAt(300)).toBe(0);
  });

  it('bekleme süresi martenziti değiştirmez; soğuk banyodan sonra su, doğrudan su ile aynı sonucu verir', () => {
    const direct = structureOf({ temp: 20, hold: '1', quench: true });
    for (const temp of TEMPS.filter((t) => t < MARTENSITE_START))
      for (const quench of [false, true]) {
        const results = HOLDS.map((hold) => structureOf({ temp, hold, quench }));
        for (const result of results) expect(result).toEqual(results[0]);
        if (quench) expect(results[0]!.martensite).toBeCloseTo(direct.martensite, 12);
      }
  });

  it('oluşmuş perlit ve beynit suda değişmez; martenzite yalnızca kalan östenit döner', () => {
    for (const { temp, hold } of states.filter(({ quench, temp }) => quench && temp >= MARTENSITE_START)) {
      const [bath, water] = [structureOf({ temp, hold, quench: false }), structureOf({ temp, hold, quench: true })];
      expect(water.transformed).toBe(bath.transformed);
      expect(bath.martensite).toBe(0);
      expect(water.martensite / bath.austenite || 0).toBeCloseTo(bath.austenite > 0 ? 1 - Math.exp(-2.2) : 0, 9);
    }
  });

  it('bütün durumlarda paylar 0 ile 1 arasında, toplamları 1; süreyle dönüşen pay azalmaz', () => {
    const wrong = states.filter((p) => {
      const { transformed, martensite, austenite } = structureOf(p);
      return ![transformed, martensite, austenite].every((x) => x >= 0 && x <= 1) || Math.abs(transformed + martensite + austenite - 1) > 1e-12;
    });
    expect(wrong).toEqual([]);
    for (const temp of TEMPS) for (let i = 1; i < 4; i++) expect(transformedAt(temp, 10 ** i)).toBeGreaterThanOrEqual(transformedAt(temp, 10 ** (i - 1)));
  });

  it('−80 °C\'de martenzit %96,3 olur: soğutmak artık östeniti azaltır', () => {
    const cold = structureAfter({ temp: 20, time: 1, final: -80 });
    expect([percent(cold.martensite), percent(cold.austenite)]).toEqual([96.3, 3.7]);
  });
});

describe('ttt tanımı', () => {
  it('normalize aralığa ve adıma oturtur, bozuk değeri öncekiyle onarır; solve kırpmaz, bozuk değer hata verir', () => {
    expect(tttSim.normalize({ temp: 603 })).toEqual({ temp: 605, hold: '10', quench: false });
    expect(tttSim.normalize({ temp: 900, hold: '5', quench: 'evet' }, { temp: 300, hold: '100', quench: true })).toEqual({ temp: 720, hold: '100', quench: true });
    expect(tttSim.normalize({ temp: -40 }).temp).toBe(20);
    expect((TEMP_RANGE.max - TEMP_RANGE.min) / TEMP_RANGE.step + 1).toBe(TEMPS.length);
    expect(tttSim.solve({ temp: -80, hold: '1', quench: true }).final).toBe(-80);
    const bad: SimParams[] = [{ temp: 'sıcak' }, { hold: 10 }, { quench: 1 }];
    for (const params of bad) expect(() => parseTttParams(params)).toThrow(TypeError);
    expect(() => tttSim.range('hold', {})).toThrow();
  });

  it('büyüklükler: açılış, gösteri sonu, su ve M_s\'nin altı', () => {
    const read = (p: Partial<TttParams>) =>
      Object.fromEntries(Object.entries(tttSim.solve(p)).map(([id, value]) => [id, Number((value as number).toFixed(1))]));
    expect(read({})).toEqual({ temp: 700, time: 10, start: 336.1, pearlite: 0, bainite: 0, martensite: 0, austenite: 100, final: 700 });
    expect(read({ temp: 600 })).toEqual({ temp: 600, time: 10, start: 1.4, pearlite: 97.7, bainite: 0, martensite: 0, austenite: 2.3, final: 600 });
    expect(read({ temp: 450, quench: true })).toEqual({ temp: 450, time: 10, start: 2.2, pearlite: 0, bainite: 61.9, martensite: 33.9, austenite: 4.2, final: 20 });
    expect(read({ temp: 150, hold: '1000' })).toEqual({ temp: 150, time: 1000, start: Infinity, pearlite: 0, bainite: 0, martensite: 53.7, austenite: 46.3, final: 150 });
  });
});
