import { describe, expect, it } from 'vitest';
import { areaUnder, moment, peak, pieces, reactions, shear, type Beam } from '@/lib/physics/beam';
import { beamOf, beamSim, parseBeamParams, type BeamParams } from '@/lib/sim/beam.sim';
import type { SimParams } from '@/lib/sim/types';

const PLACES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const spreadOnly: Beam = { length: 6, point: 0, at: 2, spread: 2 };
const pointAt = (at: number): Beam => ({ length: 6, point: 12, at, spread: 0 });
const bothAt = (at: number): Beam => ({ length: 6, point: 12, at, spread: 2 });
/** Sayfadaki bütün yük durumları: yayılı yük, dokuz yerde tekil yük, dokuz yerde ikisi birden */
const CASES: Beam[] = [spreadOnly, ...PLACES.map(pointAt), ...PLACES.map(bothAt)];
const CUTS = Array.from({ length: 61 }, (_, i) => i / 10);
const nameOf = (b: Beam) => `P ${b.point} a ${b.at} w ${b.spread}`;

describe('basit mesnetli kiriş: elle hesaplanmış değerler', () => {
  it('yayılı yük, tekil yük ve ikisi birlikte', () => {
    // Yayılı: R = wL/2 = 6; ortada V = 0, M = wL²/8 = 9.
    expect(reactions(spreadOnly)).toEqual({ left: 6, right: 6 });
    expect([shear(spreadOnly, 0).after, shear(spreadOnly, 3).before, shear(spreadOnly, 6).before]).toEqual([6, 0, -6]);
    expect(peak(spreadOnly)).toEqual({ x: 3, moment: 9 });
    // Tekil yük ortada: PL/4 = 18, aynı toplam yükün yayılmış hâlinin iki katı.
    expect(peak(pointAt(3))).toEqual({ x: 3, moment: 18 });
    // Tekil yük 2 m'de: V 8'den −4'e atlar, M = 8 × 2 = 16.
    expect(shear(pointAt(2), 2)).toEqual({ before: 8, after: -4 });
    expect(moment(pointAt(2), 2)).toBe(16);
    // İkisi birden 2 m'de: R_A = 8 + 6 = 14, V 10'dan −2'ye, M = 28 − 4 = 24.
    expect(reactions(bothAt(2)).left).toBe(14);
    expect(shear(bothAt(2), 2)).toEqual({ before: 10, after: -2 });
    expect(peak(bothAt(2))).toEqual({ x: 2, moment: 24 });
    // Yük 1 m'de: altında V artı kalır (14 → 2), sıfırı 2 m'de keser; tepe yükün altında değildir.
    expect(shear(bothAt(1), 1)).toEqual({ before: 14, after: 2 });
    expect(moment(bothAt(1), 1)).toBe(15);
    expect(peak(bothAt(1))).toEqual({ x: 2, moment: 16 });
    expect(peak(bothAt(5))).toEqual({ x: 4, moment: 16 });
  });

  it('V parçaları: tekil yükün altında ve sıfırın kesildiği yerde bölünür', () => {
    expect(pieces(bothAt(1), 6)).toEqual([
      { from: 0, to: 1, start: 16, end: 14 },
      { from: 1, to: 2, start: 2, end: 0 },
      { from: 2, to: 6, start: 0, end: -8 },
    ]);
    expect(pieces(bothAt(1), 0)).toEqual([]);
    expect(pieces(bothAt(1), 1)).toEqual([{ from: 0, to: 1, start: 16, end: 14 }]);
  });
});

describe('basit mesnetli kiriş: değişmezler', () => {
  it('19 yük durumunda V\'nin sayısal alanı M\'dir; M mesnetlerde sıfır, hiçbir yerde eksi değil, tepesi V\'nin işaret değiştirdiği yerdedir', () => {
    expect(CASES).toHaveLength(19);
    const wrong: string[] = [];
    let [largestV, largestM] = [0, 0];
    for (const beam of CASES) {
      // Alan ürünün parçalarından değil, V'nin 1 mm'lik dilimlerinden toplanır.
      const h = 0.001;
      let sum = 0;
      let [best, bestAt] = [-1, 0];
      for (let i = 1; i <= 6000; i++) {
        sum += shear(beam, (i - 0.5) * h).before * h;
        const m = moment(beam, i * h);
        if (Math.abs(sum - m) > 1e-6 || Math.abs(areaUnder(beam, i * h) - m) > 1e-9) wrong.push(`${nameOf(beam)}: alan, x ${i * h}`);
        if (m < -1e-9) wrong.push(`${nameOf(beam)}: eksi moment, x ${i * h}`);
        if (m > best + 1e-9) [best, bestAt] = [m, i * h];
        largestV = Math.max(largestV, Math.abs(shear(beam, i * h).before), Math.abs(shear(beam, i * h - h).after));
      }
      largestM = Math.max(largestM, best);
      if (Math.abs(moment(beam, 0)) + Math.abs(moment(beam, 6)) > 1e-9) wrong.push(`${nameOf(beam)}: mesnette moment var`);
      const top = peak(beam);
      if (Math.abs(top.x - bestAt) > h || Math.abs(top.moment - best) > 1e-6) wrong.push(`${nameOf(beam)}: tepe ${top.x}, taramada ${bestAt}`);
      if (!(shear(beam, top.x - 0.01).before > 0 && shear(beam, top.x + 0.01).after < 0)) wrong.push(`${nameOf(beam)}: tepede V artıdan eksiye geçmiyor`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect([largestV, largestM]).toEqual([16, expect.closeTo(27, 9)]);
  });

  it('bütün kiriş dengededir ve ayna yükün diyagramı aynadır', () => {
    for (const beam of CASES) {
      const { left, right } = reactions(beam);
      expect(left + right, nameOf(beam)).toBeCloseTo(beam.point + 6 * beam.spread, 9);
      // A'ya göre moment: saat yönünün tersi artı.
      expect(right * 6 - beam.point * beam.at - beam.spread * 6 * 3, nameOf(beam)).toBeCloseTo(0, 9);
      const mirror = { ...beam, at: 6 - beam.at };
      for (const x of CUTS) {
        expect(moment(mirror, 6 - x)).toBeCloseTo(moment(beam, x), 9);
        expect(shear(mirror, 6 - x).after + shear(beam, x).before).toBeCloseTo(0, 9);
      }
    }
  });

  it('V, M\'nin eğimidir; V her metrede yayılı yük kadar azalır; tekil yük V\'yi P kadar sıçratır, M\'yi sıçratmaz', () => {
    const h = 1e-5;
    for (const beam of CASES) {
      for (const x of CUTS) {
        const { before, after } = shear(beam, x);
        const under = beam.point > 0 && x === beam.at;
        expect(before - after, `${nameOf(beam)} x ${x}`).toBeCloseTo(under ? beam.point : 0, 9);
        if (x > 0) expect((moment(beam, x) - moment(beam, x - h)) / h, `${nameOf(beam)} x ${x}, soldan`).toBeCloseTo(before, 3);
        if (x < 6) expect((moment(beam, x + h) - moment(beam, x)) / h, `${nameOf(beam)} x ${x}, sağdan`).toBeCloseTo(after, 3);
        if (x < 5.9 && !(beam.at >= x && beam.at <= x + 0.1)) expect((after - shear(beam, x + 0.1).before) / 0.1).toBeCloseTo(beam.spread, 6);
      }
    }
  });
});

describe('kiriş simülasyonu', () => {
  const solve = (p: Partial<BeamParams>) => beamSim.solve({ x: 0, load: 'spread', a: 2, ...p });

  it('büyüklükler modeldendir; tekil yükün altında V iki değerlidir', () => {
    expect(solve({ load: 'both', a: 1, x: 1 })).toEqual({
      x: 1, a: 1, shear: 14, shearAfter: 2, moment: 15, area: 15, peak: 16, peakAt: 2, ra: 16, rb: 8, point: 12, spread: 2, atPeak: false, peakAway: true,
    });
    expect(solve({ x: 3 })).toMatchObject({ shear: 0, shearAfter: 0, moment: 9, area: 9, peak: 9, point: 0, spread: 2, atPeak: true, peakAway: false });
    expect(solve({ load: 'point', a: 3, x: 3 })).toMatchObject({ shear: 6, shearAfter: -6, moment: 18, point: 12, spread: 0, atPeak: true, peakAway: false });
    // Eksi sıfır yazılmaz: kaydırıcının 3,0 değeri kayan nokta artığı taşısa da.
    expect(Object.is(solve({ x: 3 }).shear, 0)).toBe(true);
  });

  it('bayraklar: tepe yalnızca iki yük birlikteyken ve yük mesnede 1 m kala yükün altından ayrılır', () => {
    const away = (['spread', 'point', 'both'] as const).flatMap((load) => PLACES.filter((a) => solve({ load, a }).peakAway).map((a) => `${load} ${a}`));
    expect(away).toEqual(['both 1', 'both 5']);
    const at = CUTS.filter((x) => solve({ load: 'both', a: 1, x }).atPeak);
    expect(at).toEqual([1.8, 1.9, 2, 2.1, 2.2]);
  });

  it('etkileşim değeri aralığa ve adıma oturur; hesap yolu kırpmaz, anlamsız değeri reddeder', () => {
    expect(beamSim.normalize({})).toEqual({ x: 0, load: 'spread', a: 2 });
    expect(beamSim.normalize({ x: 2.437, a: 3.2 })).toEqual({ x: 2.4, load: 'spread', a: 3 });
    expect(beamSim.normalize({ x: 9, a: 0 }, { x: 1, load: 'both', a: 4 })).toEqual({ x: 6, load: 'both', a: 1 });
    expect(beamSim.normalize({ x: 'çok', load: 'bilinmez' }, { x: 1.5, load: 'point', a: 4 })).toEqual({ x: 1.5, load: 'point', a: 4 });
    // 0,1'in katları tam temizlenir: kesim yükün tam altında durabilir.
    for (const x of CUTS) expect(beamSim.normalize({ x: x + 1e-9 }).x).toBe(x);
    expect(parseBeamParams({ x: 2.437 }).x).toBe(2.437);
    const unreadable: SimParams[] = [{ x: -1 }, { x: 7 }, { x: Number.NaN }, { a: '2' }, { load: 'konsol' }];
    for (const bad of unreadable) expect(() => beamSim.solve(bad), JSON.stringify(bad)).toThrow(/geçersiz/);
    expect(() => beamSim.range('load', {})).toThrow(/sayısal/);
    expect(beamOf({ load: 'point', a: 4 })).toEqual({ length: 6, point: 12, at: 4, spread: 0 });
  });
});
