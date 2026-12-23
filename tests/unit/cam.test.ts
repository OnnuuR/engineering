import { describe, expect, it } from 'vitest';
import { LAWS, jumpsOf, largestStep, motionAt, peakOf, type Drive, type Law } from '@/lib/physics/cam';
import { BASE, LIFT, camSim, driveOf } from '@/lib/sim/cam.sim';
import type { SimParams } from '@/lib/sim/types';

/** Sayfanın kamı; sabitler burada elle yazılır, üründen alınmaz: 20 mm kalkış, 90° yükselme açısı. */
const driveAt = (law: Law, speed = 300, lift = 0.02): Drive => ({ law, lift, omega: (speed / 60) * 2 * Math.PI });
const SPEEDS = Array.from({ length: 11 }, (_, i) => 200 + 20 * i);
/** Çeyrek turun süresi [s] ve ondan ortalama hız ile h/t²: açısal hız kullanılmadan */
const quarter = (speed: number) => 60 / speed / 4;
const meanSpeed = (speed: number) => 0.02 / quarter(speed);
const scale = (speed: number) => 0.02 / quarter(speed) ** 2;
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

describe('hareket yasaları', () => {
  it('300 d/dk: en büyük hız 0,400, 0,628 ve 0,800 m/s; en büyük ivme sınırsız, 39,5 ve 50,3 m/s²', () => {
    const peaks = LAWS.map((law) => peakOf(driveAt(law)));
    expect(peaks.map(({ v }) => round(v, 3))).toEqual([0.4, 0.628, 0.8]);
    expect(peaks.map(({ a }) => (Number.isFinite(a) ? round(a, 1) : a))).toEqual([Infinity, 39.5, 50.3]);
    const accel = (speed: number) => LAWS.slice(1).map((law) => round(peakOf(driveAt(law, speed)).a, 1));
    expect([accel(200), accel(400)]).toEqual([[17.5, 22.3], [70.2, 89.4]]);
  });

  it('tepeler, çıkış süresinden elle: hız 1, π/2 ve 2 kat h/t; ivme π²/2 ve 2π kat h/t²; hız iki katına çıkınca ivme dört katına', () => {
    for (const speed of SPEEDS) {
      const [constant, harmonic, cycloidal] = LAWS.map((law) => peakOf(driveAt(law, speed))) as [Peak, Peak, Peak];
      expect([constant.v, harmonic.v, cycloidal.v].map((v) => v / meanSpeed(speed))).toEqual([1, Math.PI / 2, 2].map((k) => expect.closeTo(k, 9)));
      expect([harmonic.a, cycloidal.a].map((a) => a / scale(speed))).toEqual([Math.PI ** 2 / 2, 2 * Math.PI].map((k) => expect.closeTo(k, 9)));
      expect(peakOf(driveAt('harmonic', 2 * speed)).a / harmonic.a).toBeCloseTo(4, 9);
      expect(cycloidal.a / harmonic.a).toBeCloseTo(1.273, 3);
    }
  });

  it('tepe, bir turu tarayarak bulunan en büyük değerdir', () => {
    for (const law of LAWS) {
      const values = Array.from({ length: 36_000 }, (_, i) => motionAt(driveAt(law), i / 100 + 0.005));
      const top = (id: 'v' | 'a') => Math.max(...values.map((motion) => Math.abs(motion[id])));
      expect(top('v')).toBeCloseTo(peakOf(driveAt(law)).v, 5);
      // Sabit hızda köşelerin dışında ivme sıfırdır; tepesi olmayan iğne yalnızca köşededir.
      expect(top('a')).toBeCloseTo(law === 'constant' ? 0 : peakOf(driveAt(law)).a, 2);
      expect(Math.max(...values.map(({ s }) => s))).toBeCloseTo(0.02, 9);
    }
  });

  it('elle bilinen yerler: çıkışın dörtte biri, ortası ve sonu; bekleme; iniş çıkışın aynasıdır', () => {
    const path = (law: Law, angle: number) => round(motionAt(driveAt(law), angle).s * 1000, 3);
    // x = 1/4: x; (1 − cos 45°)/2; 1/4 − 1/(2π)
    expect(LAWS.map((law) => path(law, 52.5))).toEqual([5, 2.929, 1.817]);
    for (const law of LAWS) {
      expect([0, 29, 75, 120, 150, 180, 225, 270, 330, 360].map((angle) => path(law, angle))).toEqual([0, 0, 10, 20, 20, 20, 10, 0, 0, 0]);
      for (let angle = 31; angle < 120; angle++) {
        const [up, down] = [motionAt(driveAt(law), angle), motionAt(driveAt(law), 300 - angle)];
        expect([down.s, down.v, down.a]).toEqual([up.s, -up.v, up.a].map((value) => expect.closeTo(value, 9)));
      }
    }
  });

  it('hız yolun, ivme hızın zamana göre türevidir: sayısal farklar aynı değeri verir', () => {
    const drive = driveAt('harmonic');
    const step = 0.01;
    const seconds = (step * Math.PI) / 180 / drive.omega;
    for (const law of LAWS)
      for (let angle = 1; angle < 360; angle += 2) {
        if ([30, 120, 180, 270].some((corner) => Math.abs(corner - angle) < 1)) continue;
        const [before, now, after] = [-step, 0, step].map((d) => motionAt(driveAt(law), angle + d)) as [Motion, Motion, Motion];
        expect((after.s - before.s) / (2 * seconds)).toBeCloseTo(now.v, 5);
        expect((after.s - 2 * now.s + before.s) / seconds ** 2).toBeCloseTo(now.a, 2);
      }
  });

  it('köşede ikinci fark adım yarılandıkça iki katına çıkar: iğnenin tepesi yoktur; harmonik ile sikloidde fark sonlu kalır', () => {
    const second = (law: Law, corner: number, step: number) => {
      const drive = driveAt(law);
      const seconds = (step * Math.PI) / 180 / drive.omega;
      const [before, now, after] = [-step, 0, step].map((d) => motionAt(drive, corner + d).s) as [number, number, number];
      return (after - 2 * now + before) / seconds ** 2;
    };
    for (const corner of [30, 120, 180, 270]) {
      for (const step of [1, 0.5, 0.25]) expect(second('constant', corner, step / 2) / second('constant', corner, step)).toBeCloseTo(2, 6);
      expect(Math.sign(second('constant', corner, 0.5))).toBe(corner === 30 || corner === 270 ? 1 : -1);
      for (const law of ['harmonic', 'cycloidal'] as const) expect(Math.abs(second(law, corner, 0.01))).toBeLessThan(peakOf(driveAt(law)).a);
    }
  });
});

describe('sıçramalar', () => {
  it('sabit hız dört köşede iğne verir: 30° ve 270° yukarı, 120° ve 180° aşağı; köşe açısında ivme sınırsızdır', () => {
    const jumps = jumpsOf(driveAt('constant'));
    expect(jumps.map(({ angle, kind, from, to }) => [angle, kind, round(from.v, 3) + 0, round(to.v, 3) + 0])).toEqual([
      [30, 'spike', 0, 0.4],
      [120, 'spike', 0.4, 0],
      [180, 'spike', 0, -0.4],
      [270, 'spike', -0.4, 0],
    ]);
    expect([30, 120, 180, 270, 390].map((angle) => motionAt(driveAt('constant'), angle).a)).toEqual([Infinity, -Infinity, -Infinity, Infinity, Infinity]);
    expect([29, 31, 75, 119, 121, 150].map((angle) => Math.abs(motionAt(driveAt('constant'), angle).a))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(largestStep(driveAt('constant'))).toBe(Infinity);
  });

  it('harmonikte hız süreklidir, ivme dört sınırda tepesi kadar sıçrar; sikloidde ikisi de süreklidir', () => {
    for (const speed of SPEEDS) {
      const peak = (Math.PI ** 2 / 2) * scale(speed);
      const jumps = jumpsOf(driveAt('harmonic', speed));
      expect(jumps.map(({ angle, kind }) => [angle, kind])).toEqual([[30, 'step'], [120, 'step'], [180, 'step'], [270, 'step']]);
      expect(jumps.map(({ from, to }) => (to.a - from.a) / peak)).toEqual([1, 1, -1, -1].map((k) => expect.closeTo(k, 9)));
      expect(largestStep(driveAt('harmonic', speed))).toBeCloseTo(peak, 9);
      expect(jumpsOf(driveAt('cycloidal', speed))).toEqual([]);
      expect(largestStep(driveAt('cycloidal', speed))).toBe(0);
    }
  });
});

describe('cam tanımı', () => {
  const solve = (params: SimParams) => camSim.solve(params) as Record<string, number>;

  it('çözüm: yankılanan parametreler ve elle hesaplanan büyüklükler', () => {
    expect([LIFT, BASE]).toEqual([20, 40]);
    expect(camSim.solve({ law: 'constant', speed: 300, theta: 150 })).toEqual({
      speed: 300, theta: 150, lift: 20, s: 20, v: 0, a: 0, vMax: expect.closeTo(0.4, 9), aMax: Infinity, jump: Infinity, smooth: false,
    });
    // Çıkışın üçte ikisi: x = 2/3, cos 120° = −1/2, sin 120° = √3/2
    const state = solve({ law: 'harmonic', speed: 240, theta: 90 });
    expect([state.s, state.v, state.a]).toEqual([15, 0.32 * (Math.PI / 2) * (Math.sqrt(3) / 2), -5.12 * (Math.PI ** 2 / 4)].map((value) => expect.closeTo(value, 9)));
    expect([solve({ law: 'harmonic' }).smooth, solve({ law: 'cycloidal' }).smooth]).toEqual([false, true]);
  });

  it('ipuçları modelin sabit tuttuklarını ve bölümleri yazar; kapının cevabını sezdirmez', () => {
    const hints = camSim.params.map(({ hint }) => (hint ?? '').replace(/\s/g, ' '));
    expect(hints).toEqual([
      'Üçünde de kalkış h = 20 mm, yükselme açısı β = 90°, temel daire yarıçapı r_b = 40 mm.',
      'Tur boyunca değişmez. Kam saat yönünün tersine döner.',
      "İzleyici 30°'ye dek altta bekler, 120°'ye dek çıkar, 180°'ye dek üstte bekler, 270°'ye dek iner.",
    ]);
    for (const hint of hints) expect(hint).not.toMatch(/köşe|iğne|vur|darbe|ivme|basamak/iu);
    // Yazılan açılar modelin bölümleridir.
    const path = (theta: number) => solve({ theta }).s!;
    expect([path(30), path(31) > 0, path(119) < 20, path(120), path(180), path(181) < 20, path(269) > 0, path(270)]).toEqual([0, true, true, 20, 20, true, true, 0]);
  });

  it('etkileşim yolu aralığa ve adıma oturtur, hesap yolu değeri olduğu gibi çözer; bozuk değer', () => {
    expect(camSim.normalize({})).toEqual({ law: 'constant', speed: 300, theta: 0 });
    expect(camSim.normalize({ law: 'harmonic', speed: 900, theta: -5 })).toEqual({ law: 'harmonic', speed: 400, theta: 0 });
    expect(camSim.normalize({ speed: 331, theta: 74.6 })).toEqual({ law: 'constant', speed: 340, theta: 75 });
    expect(camSim.normalize({ speed: Number.NaN, law: 'kare' }, { law: 'cycloidal', speed: 260, theta: 12 })).toEqual({ law: 'cycloidal', speed: 260, theta: 12 });
    expect(solve({ law: 'cycloidal', speed: 30 }).aMax).toBeCloseTo(2 * Math.PI * scale(30), 9);
    // Bir tur sonrası aynı yerdir.
    expect(solve({ theta: 435 }).s).toBeCloseTo(10, 9);
    const broken: SimParams[] = [{ speed: 0 }, { speed: 'hızlı' }, { theta: Number.NaN }, { law: 'kare' }];
    for (const params of broken) expect(() => camSim.solve(params)).toThrow(/cam/);
    expect(() => camSim.range('law', {})).toThrow(/cam/);
    expect(driveOf({ law: 'harmonic', speed: 60 }).omega).toBeCloseTo(2 * Math.PI, 12);
  });
});

type Peak = ReturnType<typeof peakOf>;
type Motion = ReturnType<typeof motionAt>;
