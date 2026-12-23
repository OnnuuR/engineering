import { describe, expect, it } from 'vitest';
import { BARS, barsAt, cutAt, diagonal, diagonalAt, findForce, forcesOf, leftForces, reactions, shearAt, SIN_THETA, type Bar, type BarKind } from '@/lib/physics/truss';
import { parseTrussParams, trussSim, type TrussParams } from '@/lib/sim/truss.sim';
import type { SimParams } from '@/lib/sim/types';
import { barsCut, byJoints } from './support/truss-joints';

const CUTS = [2, 3, 4, 5, 6, 7];
const PLACES = [3, 6, 9];
const KINDS: BarKind[] = ['top', 'diagonal', 'bottom'];
const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0;
const idOf = ({ from, to }: Bar) => `${from.x},${from.y} ${to.x},${to.y}`;


describe('kafes köprü: elle hesaplanmış değerler', () => {
  it('yük ortada: R_A = 12; çapraz +15, −15, +15; üst −18, −18, −36; alt 9, 27, 27 kN', () => {
    expect(reactions(6)).toEqual({ left: 12, right: 12 });
    const at = (kind: BarKind) => [2, 3, 4].map((i) => round(findForce(cutAt(i), 6, kind).force));
    expect(at('diagonal')).toEqual([15, -15, 15]);
    expect(at('top')).toEqual([-18, -18, -36]);
    expect(at('bottom')).toEqual([9, 27, 27]);
  });

  it('yük 3 m\'de: R_A = 18; kesim 2\'de +22,5, −27 ve 13,5 kN; kesim 3\'ten 7\'ye çaprazların büyüklüğü 7,5 kN', () => {
    expect(reactions(3)).toEqual({ left: 18, right: 6 });
    expect(KINDS.map((kind) => round(findForce(cutAt(2), 3, kind).force))).toEqual([-27, 22.5, 13.5]);
    expect([3, 4, 5, 6, 7].map((i) => round(findForce(cutAt(i), 3, 'diagonal').force))).toEqual([7.5, -7.5, 7.5, -7.5, 7.5]);
  });

  it('moment noktası ve moment: aranmayan iki çubuğun düğümü; çaprazda yoktur', () => {
    // Kesim 4 (5,25 m): çapraz 4,5 m'deki üst düğümden 6 m'deki alt düğüme iner. Alt başlık için M = 12 × 4,5 = 54.
    expect(findForce(cutAt(4), 6, 'bottom')).toMatchObject({ pin: { x: 4.5, y: 2 }, moment: 54 });
    expect(findForce(cutAt(4), 6, 'top')).toMatchObject({ pin: { x: 6, y: 0 }, moment: 72 });
    expect(findForce(cutAt(4), 6, 'diagonal')).toMatchObject({ pin: null, moment: null });
    // Yük sol parçadayken onun momenti düşülür: 12 × 7,5 − 24 × 1,5 = 54.
    expect(leftForces(cutAt(5), 6)).toEqual([{ x: 0, fy: 12 }, { x: 6, fy: -24 }]);
    expect(findForce(cutAt(5), 6, 'bottom').moment).toBeCloseTo(54, 9);
  });

  it('kesim 2-7 hep üst başlık, çapraz ve alt başlıktan geçer; uçtaki gözde üst başlık yoktur', () => {
    for (const i of CUTS) {
      expect(barsAt(cutAt(i)).map(({ kind }) => kind).sort()).toEqual(['bottom', 'diagonal', 'top']);
      expect(barsAt(cutAt(i)).find(({ kind }) => kind === 'diagonal')).toEqual(diagonal(i));
      expect(diagonalAt(cutAt(i))).toBe(i);
    }
    // Kesim tam düğümden geçerse hemen sağındaki çubuklar kesilir ve o düğümdeki yük sol parçadadır.
    for (const x of [3, 4.5, 6, 7.5, 9]) {
      expect(barsAt(x), `${x} m`).toEqual(barsAt(x + 0.01));
      expect(diagonalAt(x)).toBe(diagonalAt(x + 0.01));
    }
    expect(leftForces(6, 6)).toHaveLength(2);
    expect(barsAt(cutAt(1)).map(({ kind }) => kind)).toEqual(['bottom', 'diagonal']);
    expect(() => findForce(cutAt(1), 6, 'top')).toThrow(RangeError);
    const { from, to } = diagonal(4);
    expect(SIN_THETA).toBeCloseTo((from.y - to.y) / Math.hypot(to.x - from.x, to.y - from.y), 12);
  });
});

describe('kafes köprü: kesim yöntemi ile düğüm yöntemi', () => {
  it('18 kesim-yük durumunun 54 kuvveti ve 15 çubuğun hepsi, 18 düğüm denkleminin çözümüyle aynıdır', () => {
    let compared = 0;
    for (const a of PLACES) {
      const joints = byJoints(a);
      const { left, right } = reactions(a);
      expect(joints.reactions).toEqual({ across: 0, left, right });
      for (const i of CUTS)
        for (const kind of KINDS) {
          const { bar, force } = findForce(cutAt(i), a, kind);
          const other = barsCut(i, a)[kind];
          expect([[bar.from.x, bar.from.y], [bar.to.x, bar.to.y]], `kesim ${i}, ${kind}`).toEqual([other.from, other.to]);
          expect(force, `a ${a}, kesim ${i}, ${kind}`).toBeCloseTo(other.force, 9);
          compared++;
        }
      const all = new Map(KINDS.flatMap((kind) => forcesOf(kind, a)).map(({ bar, force }) => [idOf(bar), force]));
      expect(all.size).toBe(BARS.length);
      expect(joints.bars).toHaveLength(BARS.length);
      for (const { from, to, force } of joints.bars) expect(all.get(`${from.join()} ${to.join()}`), `${from} ${to}`).toBeCloseTo(force, 9);
    }
    expect(compared).toBe(54);
  });

  it('her durumda alt başlık çekme, üst başlık basmadır; mesnetle yük arasındaki çaprazların büyüklüğü eşit, işareti dönüşümlüdür', () => {
    for (const a of PLACES) {
      for (const { force } of forcesOf('bottom', a)) expect(force).toBeGreaterThan(0);
      for (const { force } of forcesOf('top', a)) expect(force).toBeLessThan(0);
      const diagonals = forcesOf('diagonal', a);
      const { left, right } = reactions(a);
      for (const [side, support] of [[diagonals.filter(({ bar }) => bar.to.x <= a), left], [diagonals.filter(({ bar }) => bar.from.x >= a), right]] as const) {
        expect(side.length).toBeGreaterThan(1);
        for (const { force } of side) expect(Math.abs(force)).toBeCloseTo(support / 0.8, 9);
        side.slice(1).forEach(({ force }, k) => expect(Math.sign(force)).toBe(-Math.sign(side[k]!.force)));
      }
      // Yükün iki yanındaki çaprazlar yükü yukarı çeker: ikisi de çekmededir.
      for (const { bar, force } of diagonals) if ((bar.to.x === a && bar.to.y === 0) || (bar.from.x === a && bar.from.y === 0)) expect(force).toBeGreaterThan(0);
    }
  });

  it('sol parça her kesimde dengededir: üç çubuk ile dış kuvvetler sıfıra toplanır, her noktaya göre moment sıfırdır', () => {
    for (const a of PLACES)
      for (let x = 1.6; x < 10.5; x += 0.35) {
        const pulls = barsAt(x).map((bar) => {
          const { force } = findForce(x, a, bar.kind);
          const [dx, dy] = [bar.to.x - bar.from.x, bar.to.y - bar.from.y];
          const length = Math.hypot(dx, dy);
          return { x: bar.from.x, y: bar.from.y, fx: (force * dx) / length, fy: (force * dy) / length };
        });
        const all = [...pulls, ...leftForces(x, a).map((force) => ({ x: force.x, y: 0, fx: 0, fy: force.fy }))];
        expect(all.reduce((sum, { fx }) => sum + fx, 0)).toBeCloseTo(0, 9);
        expect(all.reduce((sum, { fy }) => sum + fy, 0)).toBeCloseTo(0, 9);
        for (const [ox, oy] of [[0, 0], [7, -3]] as const) expect(all.reduce((sum, f) => sum + (f.x - ox) * f.fy - (f.y - oy) * f.fx, 0)).toBeCloseTo(0, 9);
      }
  });
});

describe('truss: tanım', () => {
  const solve = (p: TrussParams | SimParams) => trussSim.solve({ ...p });

  it('büyüklükler elle hesaptan; çapraz aranırken raptiye ve moment yoktur', () => {
    expect(solve({ cut: 4, seek: 'top', a: 6 })).toEqual({
      cut: 4, a: 6, load: 24, height: 2, ra: 12, rb: 12, v: 12, pin: 6, m: 72, n: -36, size: 36, tension: false, outside: true,
    });
    expect(solve({ cut: 5, seek: 'bottom', a: 3 })).toMatchObject({ ra: 18, v: -6, pin: 7.5, m: 27, n: 13.5, tension: true, outside: true });
    expect(solve({ cut: 7, seek: 'diagonal', a: 9 })).toMatchObject({ v: -18, pin: NaN, m: NaN, n: 22.5, outside: false });
    expect(shearAt(cutAt(7), 9)).toBe(-18);
    // Raptiye, tek numaralı çaprazda alt başlık, çift numaralıda üst başlık aranırken sol parçanın dışındadır.
    for (const a of PLACES)
      for (const cut of CUTS)
        for (const seek of KINDS) expect(solve({ cut, seek, a }).outside, `${cut} ${seek}`).toBe(seek === (cut % 2 === 1 ? 'bottom' : 'top'));
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz, olmayan yeri reddeder', () => {
    expect(trussSim.normalize({ cut: 3.4, a: 7 })).toEqual({ cut: 3, seek: 'diagonal', a: 6 });
    expect(trussSim.normalize({ cut: 99, a: -5, seek: 'bottom' })).toEqual({ cut: 7, seek: 'bottom', a: 3 });
    expect(trussSim.normalize({ cut: Number.NaN, seek: 'kiriş' }, { cut: 5, seek: 'top', a: 9 })).toEqual({ cut: 5, seek: 'top', a: 9 });
    expect(parseTrussParams({})).toEqual({ cut: 2, seek: 'diagonal', a: 6 });
    const wrong: SimParams[] = [{ cut: 1 }, { cut: 8 }, { cut: 2.5 }, { a: 4 }, { a: 0 }, { seek: 'mid' }];
    for (const bad of wrong) expect(() => solve(bad), JSON.stringify(bad)).toThrow(TypeError);
  });

  it('kaydırıcılar sözle okunur: hangi çapraz ve sol mesnetten uzaklık', () => {
    const said = (id: string, value: number) => {
      const param = trussSim.params.find((entry) => entry.id === id)!;
      return param.kind === 'number' ? param.valueText?.(value).replace(/\s/g, ' ') : undefined;
    };
    expect([said('cut', 4), said('a', 9)]).toEqual(['soldan 4. çapraz', 'sol mesnetten 9 m uzakta']);
  });
});
