import { describe, expect, it } from 'vitest';
import { MEMBERS, heldTrain, inputOf, outputOf, solveTrain, speedRatio, trainTeeth, type Member, type Teeth, type Turns } from '@/lib/physics/planetary';
import type { SimParams } from '@/lib/sim/types';
import { PLANETARY_RANGES, RING_TEETH, parsePlanetaryParams, planetarySim } from '@/lib/sim/planetary.sim';

/** Güneşin kaydırıcıdaki bütün diş sayıları: 18, 20, … 54 */
const SUNS = Array.from({ length: 19 }, (_, i) => 18 + 2 * i);

/**
 * İkinci yol: diş oranı hiç kullanılmaz. Dişler kaymadığı için değen iki yüzeyin hızı eşittir; planetin yüzeyi kendi
 * merkezinin hızı ile merkezi çevresindeki dönmesinden bulunur. Yarıçaplar diş sayısının yarısıdır (modül 1).
 */
function slipOf({ sun: zs, planet: zp, ring: zr }: Teeth, { sun, arm, ring, planet }: Turns): [atSun: number, atRing: number] {
  const carried = (arm * (zs + zp)) / 2;
  return [carried - (planet * zp) / 2 - (sun * zs) / 2, carried + (planet * zp) / 2 - (ring * zr) / 2];
}

describe('planet dişli dizisi', () => {
  it('30, 30 ve 90 dişte elle: çember tutulu 4, kol tutulu −3, güneş tutulu 0,75', () => {
    const teeth = trainTeeth(30, 90);
    expect(teeth).toEqual({ sun: 30, planet: 30, ring: 90 });
    expect(heldTrain(teeth, 'ring', 4)).toEqual({ sun: 4, arm: 1, ring: 0, planet: -2 });
    expect(heldTrain(teeth, 'arm', 3)).toEqual({ sun: 3, arm: 0, ring: -1, planet: -3 });
    const rolled = heldTrain(teeth, 'sun', 1);
    expect(rolled).toMatchObject({ sun: 0, arm: 1, planet: 2 });
    expect(rolled.ring).toBeCloseTo(4 / 3, 12);
    expect(MEMBERS.map((held) => speedRatio(teeth, held))).toEqual([4, -3, 0.75]);
  });

  it('aralığın iki ucu elle: çevrim oranı, kol başına çember ve planet turu', () => {
    const rows = [18, 30, 54].map((sun) => {
      const teeth = trainTeeth(sun, 90);
      const [ring, arm] = [speedRatio(teeth, 'ring'), speedRatio(teeth, 'arm')];
      const perArm = heldTrain(teeth, 'sun', 1);
      return [teeth.planet, ring, arm, perArm.ring, perArm.planet].map((value) => value.toFixed(2));
    });
    expect(rows).toEqual([
      ['36.00', '6.00', '-5.00', '1.20', '1.50'],
      ['30.00', '4.00', '-3.00', '1.33', '2.00'],
      ['18.00', '2.67', '-1.67', '1.60', '4.00'],
    ]);
  });

  it('19 diş sayısı ve üç hâlde iki değme noktasında da kayma yoktur; planet güneş ile çembere tam oturur', () => {
    for (const sun of SUNS) {
      const teeth = trainTeeth(sun, RING_TEETH);
      expect(Number.isInteger(teeth.planet), String(sun)).toBe(true);
      expect(teeth.sun + 2 * teeth.planet).toBe(teeth.ring);
      for (const held of MEMBERS) {
        const turns = heldTrain(teeth, held, 3.7);
        for (const slip of slipOf(teeth, turns)) expect(slip, `${held} ${sun}`).toBeCloseTo(0, 9);
        expect([turns[held], turns[inputOf(held)]]).toEqual([0, 3.7]);
      }
    }
  });

  it('kola göre oran hangi üyenin tutulduğuna bağlı değildir: güneş ile çemberde hep −zç/zg', () => {
    for (const sun of SUNS) {
      const teeth = trainTeeth(sun, RING_TEETH);
      for (const held of MEMBERS) {
        const { sun: g, arm: k, ring: c, planet: p } = heldTrain(teeth, held, 2);
        expect((g - k) / (c - k), `${held} ${sun}`).toBeCloseTo(-90 / sun, 9);
        expect((p - k) / (g - k), `${held} ${sun}`).toBeCloseTo(-sun / teeth.planet, 9);
      }
    }
  });

  it('iki serbestlik: herhangi iki üyenin hızı üçüncüsünü verir; tek üye yetmez, üçü fazladır', () => {
    // Çember de dönerken: 24 ve 66 diş, güneş 1500, çember 150 d/dk; kol (24·1500 + 66·150)/90 = 510 d/dk.
    const teeth = trainTeeth(24, 66);
    const both = solveTrain(teeth, { sun: 1500, ring: 150 });
    expect(both.arm).toBeCloseTo(510, 9);
    for (const slip of slipOf(teeth, both)) expect(slip).toBeCloseTo(0, 6);
    for (const missing of MEMBERS) {
      const known = Object.fromEntries(MEMBERS.filter((member) => member !== missing).map((member) => [member, both[member]]));
      const solved = solveTrain(teeth, known);
      for (const id of ['sun', 'arm', 'ring', 'planet'] as const) expect(solved[id], `${missing} ${id}`).toBeCloseTo(both[id], 6);
    }
    expect(heldTrain(teeth, 'ring', 1500).arm).toBeCloseTo(400, 9);
    expect(heldTrain(teeth, 'ring', 1500).planet).toBeCloseTo(-857.14, 2);
    for (const known of [{}, { sun: 1 }, { sun: 1, arm: 1, ring: 1 }]) expect(() => solveTrain(teeth, known)).toThrow(TypeError);
  });

  it('giriş ve çıkış: güneş tutuluyken kol girer; çember tutuluyken kol çıkar', () => {
    const jobs = MEMBERS.map((held: Member) => [held, inputOf(held), outputOf(held)]);
    expect(jobs).toEqual([['ring', 'sun', 'arm'], ['arm', 'sun', 'ring'], ['sun', 'arm', 'ring']]);
  });
});

describe('planet dişli simülasyonu', () => {
  it('gösteri sonu: güneş tutulu, kol 1 tur; planet 2, çember 1,33 tur', () => {
    const q = planetarySim.solve({ held: 'sun', turns: 1, zs: 30 });
    expect(q).toMatchObject({ zs: 30, zp: 30, zr: 90, sun: 0, arm: 1, planet: 2, ratio: 0.75, reversed: false });
    expect(q.ring).toBeCloseTo(1.3333, 4);
  });

  it('çevrim oranı dönme miktarına bağlı değildir ve planetin dişinden hesaplanmaz; yalnızca kol tutuluyken eksidir', () => {
    for (const zs of SUNS) {
      const expected = { ring: 1 + 90 / zs, arm: -90 / zs, sun: 90 / (zs + 90) };
      for (const held of MEMBERS) {
        for (const turns of [0, 0.01, 1.37, 4]) {
          const q = planetarySim.solve({ held, turns, zs });
          expect(q.ratio, `${held} ${zs} ${turns}`).toBeCloseTo(expected[held], 12);
          expect(q.reversed).toBe(held === 'arm');
        }
      }
    }
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz, anlamsız değerde hata verir', () => {
    expect(PLANETARY_RANGES).toEqual({ turns: { min: 0, max: 4, step: 0.01 }, zs: { min: 18, max: 54, step: 2 } });
    expect(planetarySim.normalize({ turns: 9, zs: 7 })).toEqual({ held: 'sun', turns: 4, zs: 18 });
    expect(planetarySim.normalize({ turns: 0.333, zs: 31.2, held: 'ring' })).toEqual({ held: 'ring', turns: 0.33, zs: 32 });
    expect(planetarySim.normalize({ held: 'ay', zs: 'x', turns: 2 }, { held: 'arm', turns: 1, zs: 40 })).toEqual({ held: 'arm', turns: 2, zs: 40 });
    expect(parsePlanetaryParams({ turns: 700 }).turns).toBe(700);
    for (const bad of [{ held: 'ay' }, { turns: Infinity }, { zs: 31 }, { zs: 90 }, { zs: 'x' }] as SimParams[]) expect(() => planetarySim.solve(bad)).toThrow(TypeError);
  });
});
