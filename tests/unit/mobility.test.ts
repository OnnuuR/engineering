import { describe, expect, it } from 'vitest';
import { LENGTHS, LOCK_ANGLE, actualMobility, countOf, penMargin, poseAt, restPhase, traceOf, type Chain, type Pose } from '@/lib/physics/mobility';
import { fourbarSim } from '@/lib/sim/fourbar.sim';
import { mobilitySim } from '@/lib/sim/mobility.sim';
import type { SimParams } from '@/lib/sim/types';

type P = readonly [number, number];
const chain = (ring: number, brace = false, parallel = false): Chain => ({ ring, brace, parallel });
/** Kontrollerin ulaştığı sekiz zincir */
const ALL = [chain(3), chain(3, true), chain(4), chain(4, true), chain(5), chain(5, true), chain(4, false, true), chain(4, true, true)];
const name = ({ ring, brace, parallel }: Chain) => `${ring}${brace ? '+ara' : ''}${parallel ? ' paralel' : ''}`;
const DEGREE = Math.PI / 180;
const D: P = [7, 0];
const far = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** Bir çevrim; iki motorluda birkaç çevrim */
const phases = (c: Chain, step = 2) => Array.from({ length: (actualMobility(c) === 2 ? 10 : 1) * (360 / step) }, (_, i) => i * step * DEGREE);

/** Mafsallar: yeri ve bağladığı iki uzuv (0 gövde; halkanın çubukları 1'den, ara çubuk en sonda) */
function jointsOf({ ring, brace }: Pose): Array<{ at: P; a: number; b: number }> {
  const last = ring.length - 1;
  const own = ring.map((at, i) => ({ at, a: i, b: i === last ? 0 : i + 1 }));
  return brace ? [...own, { at: brace[0], a: 1, b: last + 1 }, { at: brace[1], a: last, b: last + 1 }] : own;
}

/**
 * Sayımdan bağımsız yol: her hareketli uzvun üç bilinmeyeni (vx, vy, ω) vardır, her mafsalda iki uzvun hızı eşittir.
 * Serbestlik, bilinmeyen sayısından bu denklemlerin rankı çıkarılınca kalandır.
 */
function mobilityByRank(pose: Pose): { joints: number; mobility: number } {
  const joints = jointsOf(pose);
  const links = pose.ring.length - 1 + (pose.brace ? 1 : 0);
  const rows = joints.flatMap(({ at: [x, y], a, b }) => {
    const [vx, vy] = [new Array<number>(3 * links).fill(0), new Array<number>(3 * links).fill(0)];
    for (const [link, sign] of [[a, 1], [b, -1]] as const) {
      if (link === 0) continue;
      const k = 3 * (link - 1);
      vx[k] = sign;
      vx[k + 2] = -sign * y;
      vy[k + 1] = sign;
      vy[k + 2] = sign * x;
    }
    return [vx, vy];
  });
  let rank = 0;
  for (let column = 0; column < 3 * links; column++) {
    let best = rank;
    for (let r = rank; r < rows.length; r++) if (Math.abs(rows[r]![column]!) > Math.abs(rows[best]?.[column] ?? 0)) best = r;
    if (rank >= rows.length || Math.abs(rows[best]![column]!) < 1e-7) continue;
    [rows[rank], rows[best]] = [rows[best]!, rows[rank]!];
    for (let r = rank + 1; r < rows.length; r++) {
      const factor = rows[r]![column]! / rows[rank]![column]!;
      for (let c = column; c < 3 * links; c++) rows[r]![c]! -= factor * rows[rank]![c]!;
    }
    rank++;
  }
  return { joints: joints.length, mobility: 3 * links - rank };
}

describe('Grübler sayımı', () => {
  it('sekiz zincirin sayımı elle: n, j, 3(n − 1), 2j, F', () => {
    const hand: Record<string, number[]> = {
      '3': [3, 3, 6, 6, 0],
      '3+ara': [4, 5, 9, 10, -1],
      '4': [4, 4, 9, 8, 1],
      '4+ara': [5, 6, 12, 12, 0],
      '5': [5, 5, 12, 10, 2],
      '5+ara': [6, 7, 15, 14, 1],
      '4 paralel': [4, 4, 9, 8, 1],
      '4+ara paralel': [5, 6, 12, 12, 0],
    };
    const got = Object.fromEntries(ALL.map((c) => { const q = countOf(c); return [name(c), [q.links, q.joints, q.brought, q.taken, q.mobility]]; }));
    expect(got).toEqual(hand);
    // Halkaya giren çubuk serbestliği bir artırır, iki mafsalla bağlanan ara çubuk bir azaltır.
    for (const ring of [3, 4]) expect(countOf(chain(ring + 1)).mobility - countOf(chain(ring)).mobility).toBe(1);
    for (const ring of [3, 4, 5]) expect(countOf(chain(ring, true)).mobility - countOf(chain(ring)).mobility).toBe(-1);
  });

  it('gerçek serbestlik kısıtların rankından: genel boylarda sayımla aynı, eşit ve paralel kollarda ara çubukla 1', () => {
    const wrong: string[] = [];
    for (const c of ALL) {
      for (const phase of phases(c, 5)) {
        // Paralelkenar 0° ve 180°'de düz dizilir: o ölü konumda bir an fazladan hareket belirir.
        if (c.parallel && Math.abs(Math.sin(phase)) < 1e-9) continue;
        const { joints, mobility } = mobilityByRank(poseAt(c, phase));
        if (joints !== countOf(c).joints) wrong.push(`${name(c)}: ${joints} mafsal`);
        if (mobility !== actualMobility(c)) wrong.push(`${name(c)} ${Math.round(phase / DEGREE)}°: ${mobility}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(ALL.map((c) => [name(c), countOf(c).mobility, actualMobility(c)])).toEqual([
      ['3', 0, 0], ['3+ara', -1, 0], ['4', 1, 1], ['4+ara', 0, 0], ['5', 2, 2], ['5+ara', 1, 1], ['4 paralel', 1, 1], ['4+ara paralel', 0, 1],
    ]);
    expect(mobilityByRank(poseAt(chain(4, true, true), 0)).mobility).toBeGreaterThan(1);
  });
});

describe('zincirin hareketi', () => {
  it('çubuk boyları her anda korunur, mafsallar sıçramaz; ara çubuk iki kolun üstünde ve kendi boyundadır', () => {
    const lengths: Record<string, number[]> = { '3': [3, 6], '4': [3, 6, 5], '5': [3, 6, 3, 5], paralel: [3, 7, 3] };
    const braces: Record<string, number> = { '3': Math.sqrt(8 + 8 / 9), '4': 6.4, '5': 6.4, paralel: 7 };
    const wrong: string[] = [];
    for (const c of ALL) {
      const key = c.parallel ? 'paralel' : String(c.ring);
      let before: Pose | null = null;
      for (const phase of phases(c)) {
        const pose = poseAt(c, phase);
        const where = `${name(c)} ${phase.toFixed(2)}`;
        expect(pose.ring).toHaveLength(c.ring);
        if (far(pose.ring[0]!, [0, 0]) + far(pose.ring.at(-1)!, D) > 1e-12) wrong.push(`${where}: gövde`);
        lengths[key]!.forEach((want, i) => Math.abs(far(pose.ring[i]!, pose.ring[i + 1]!) - want) > 1e-9 && wrong.push(`${where}: çubuk ${i}`));
        if (Math.abs(far(pose.pen, pose.ring[1]!) - far(pose.pen, pose.ring[2]!)) > 1e-9) wrong.push(`${where}: kalem`);
        if ((pose.brace !== null) !== c.brace) wrong.push(`${where}: ara çubuk`);
        if (pose.brace) {
          const [e, g] = pose.brace;
          const [input, other] = [[pose.ring[0]!, pose.ring[1]!], [pose.ring.at(-1)!, pose.ring.at(-2)!]] as const;
          if (Math.abs(far(e, g) - braces[key]!) > 1e-9) wrong.push(`${where}: ara çubuk ${far(e, g)}`);
          for (const [point, [from, to]] of [[e, input], [g, other]] as const) if (Math.abs(far(from, point) + far(point, to) - far(from, to)) > 1e-9) wrong.push(`${where}: delik kolun dışında`);
        }
        const last = before;
        // 2°'lik adımda en hızlı mafsal 1 cm'den az ilerler.
        if (last) pose.ring.forEach((point, i) => far(point, last.ring[i]!) > 1 && wrong.push(`${where}: mafsal ${i} sıçradı`));
        before = pose;
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // İlk dört boy Dört Çubuk sayfasının açılıştaki zinciridir.
    expect(fourbarSim.defaults()).toEqual({ a: LENGTHS.input, b: LENGTHS.coupler, c: LENGTHS.output, d: LENGTHS.ground });
  });

  it('6,4 cm\'lik ara çubuk dört çubuğa giriş 99°\'deyken oturur; kilitli zincir hiç kıpırdamaz', () => {
    expect(Math.round(LOCK_ANGLE / DEGREE)).toBe(99);
    const gap = (phase: number) => {
      const { ring } = poseAt(chain(4), phase);
      const on = (from: P, to: P, share: number): P => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
      return far(on([0, 0], ring[1]!, 1 / 3), on(D, ring[2]!, 4 / 5));
    };
    expect(gap(LOCK_ANGLE)).toBeCloseTo(6.4, 9);
    // Birkaç derece ötede delikler arası açıklık değişir: çubuk oturmaz.
    expect(Math.abs(gap(LOCK_ANGLE - 5 * DEGREE) - 6.4)).toBeGreaterThan(0.03);
    expect(Math.abs(gap(LOCK_ANGLE + 5 * DEGREE) - 6.4)).toBeGreaterThan(0.03);
    for (const c of [chain(3), chain(3, true), chain(4, true)]) {
      const first = poseAt(c, 0);
      for (const phase of phases(c, 15)) expect(poseAt(c, phase)).toEqual(first);
      expect(traceOf(c)).toEqual({ kind: 'point', at: first.pen });
    }
    // Ara çubuk takılıp çıkınca duran kare yerinde kalır.
    expect(poseAt(chain(4), restPhase(chain(4))).ring).toEqual(poseAt(chain(4, true), 0).ring);
  });

  it('iki motor bağımsızdır: girişin aynı açısında çıkış başka açılardadır; kalem bölgenin iki yarısını da gezer', () => {
    const c = chain(5);
    const poses = phases(c).map((phase) => poseAt(c, phase));
    const reach = poses.map(({ ring }) => far(ring[2]!, D));
    // Beşinci çubuk ile çıkış hiç düz dizilmez (2 ya da 8 cm): zincir o yüzden sıçramaz.
    expect(Math.min(...reach)).toBeGreaterThan(2.2);
    expect(Math.max(...reach)).toBeLessThan(7.8);
    const outputs = poses.filter(({ ring }) => Math.abs(Math.atan2(ring[1]![1], ring[1]![0]) - 1.5) < 0.05).map(({ ring }) => Math.atan2(ring[3]![1], ring[3]![0] - 7));
    expect(outputs.length).toBeGreaterThan(8);
    expect(Math.max(...outputs) - Math.min(...outputs)).toBeGreaterThan(0.5);
    const cells = new Set(poses.map(({ pen: [x, y] }) => `${Math.round(2 * x)} ${Math.round(2 * y)}`));
    expect(cells.size).toBeGreaterThan(100);
    expect(Math.max(...poses.map(({ pen }) => pen[1]))).toBeGreaterThan(4);
    expect(Math.min(...poses.map(({ pen }) => pen[1]))).toBeLessThan(-3);
    expect(poses.every(({ pen }) => penMargin(pen) > 0)).toBe(true);
  });
});

describe('kalemin izi', () => {
  it('izin boyutu gerçek serbestliktir; çizginin uzunluğu ve lekenin alanı bağımsız hesapla', () => {
    expect(ALL.map((c) => ['point', 'line', 'area'].indexOf(traceOf(c).kind))).toEqual(ALL.map(actualMobility));
    /** Biyelin ortası, iki dairenin kesişiminden: B, A'dan b ve C'den c uzakta, A'dan C'ye bakınca solda */
    const third = (a: P, b: number, q: P, c: number): P => {
      const e = far(a, q);
      const angle = Math.atan2(q[1] - a[1], q[0] - a[0]) + Math.acos((b * b + e * e - c * c) / (2 * b * e));
      return [a[0] + b * Math.cos(angle), a[1] + b * Math.sin(angle)];
    };
    const middle = (p: P, q: P): P => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const length = (pen: (t: number) => P) => {
      const n = 5000;
      return Array.from({ length: n }, (_, i) => far(pen((2 * Math.PI * i) / n), pen((2 * Math.PI * (i + 1)) / n))).reduce((sum, d) => sum + d, 0);
    };
    const crank = (t: number, r = 3): P => [r * Math.cos(t), r * Math.sin(t)];
    const hand = {
      four: length((t) => middle(crank(t), third(crank(t), 6, D, 5))),
      six: length((t) => {
        const g = third(crank(t, 1), 6.4, D, 4);
        const c: P = [7 + (g[0] - 7) * 1.25, g[1] * 1.25];
        return middle(crank(t), third(crank(t), 6, c, 3));
      }),
      circle: 2 * Math.PI * 3,
    };
    const solved = (c: Chain) => mobilitySim.solve({ ...c });
    for (const [c, want, written] of [[chain(4), hand.four, 14.8], [chain(5, true), hand.six, 15.4], [chain(4, false, true), hand.circle, 18.8], [chain(4, true, true), hand.circle, 18.8]] as const) {
      expect(Math.abs((solved(c).traceLength as number) - want), name(c)).toBeLessThan(0.002);
      expect(Math.round(want * 10) / 10, name(c)).toBe(written);
      expect(solved(c).traceArea).toBeNaN();
    }

    // Leke: biyelin doğrultusu ψ, |P − 3(cos ψ, sin ψ)| = 3 koşulundan; B çıkış mafsalından 2-8 cm uzakta olmalı.
    const inside = (x: number, y: number): boolean => {
      const r = Math.hypot(x, y);
      if (r > 6) return false;
      return [1, -1].some((side) => {
        const psi = Math.atan2(y, x) + side * Math.acos(r / 6);
        const d = Math.hypot(x + 3 * Math.cos(psi) - 7, y + 3 * Math.sin(psi));
        return d >= 2 && d <= 8;
      });
    };
    const step = 0.02;
    let cells = 0;
    let disagree = 0;
    for (let x = -6.2 + step / 2; x < 6.2; x += step) {
      for (let y = -6.2 + step / 2; y < 6.2; y += step) {
        const reached = inside(x, y);
        if (reached) cells++;
        if (reached !== penMargin([x, y]) > 0) disagree++;
      }
    }
    expect(disagree).toBe(0);
    const area = solved(chain(5)).traceArea as number;
    expect(Math.abs(area - cells * step * step)).toBeLessThan(0.03);
    expect(Math.round(area * 10) / 10).toBe(59.5);
    expect(solved(chain(5)).traceLength).toBeNaN();
  });

  it('kalem hep izinin üstündedir; leke yukarı aşağı simetriktir', () => {
    for (const c of ALL.filter((each) => actualMobility(each) === 1)) {
      const trace = traceOf(c);
      if (trace.kind !== 'line') throw new Error(name(c));
      for (const phase of phases(c, 7)) {
        const { pen } = poseAt(c, phase);
        expect(Math.min(...trace.points.map((point) => far(point, pen))), `${name(c)} ${phase}`).toBeLessThan(0.05);
      }
    }
    const smear = traceOf(chain(5));
    if (smear.kind !== 'area') throw new Error('leke');
    const points = smear.loops.flat();
    const range = (axis: 0 | 1) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))] as const;
    const [[left, right], [bottom, top]] = [range(0), range(1)];
    for (const [got, want] of [[left, -1.32], [right, 6], [bottom, -5.25], [top, 5.25]] as const) expect(Math.abs(got - want)).toBeLessThan(0.02);
    // Çevre, sınırın kendisidir; aynadaki nokta da sınırdadır.
    for (const [x, y] of points) {
      expect(Math.abs(penMargin([x, y]))).toBeLessThan(0.05);
      expect(penMargin([x, -y])).toBeCloseTo(penMargin([x, y]), 9);
    }
  });
});

describe('mobility tanımı', () => {
  it('eşit ve paralel kollar halkayı dörde çevirir; halka değişince kapanır, ara çubuk yerinde kalır', () => {
    const n = mobilitySim.normalize;
    expect(n({})).toEqual({ ring: 4, brace: false, parallel: false });
    expect(n({ parallel: true }, { ring: 5, brace: true, parallel: false })).toEqual({ ring: 4, brace: true, parallel: true });
    expect(n({ ring: 5 }, { ring: 4, brace: true, parallel: true })).toEqual({ ring: 5, brace: true, parallel: false });
    expect(n({ brace: true }, { ring: 4, brace: false, parallel: true })).toEqual({ ring: 4, brace: true, parallel: true });
    expect(n({ parallel: false }, { ring: 4, brace: true, parallel: true })).toEqual({ ring: 4, brace: true, parallel: false });
    // Gösterinin ara değerleri tam sayıya oturur; aralık dışı ve bozuk değer onarılır.
    expect([4.2, 4.49, 4.5, 5].map((ring) => n({ ring }).ring)).toEqual([4, 4, 5, 5]);
    expect(n({ ring: 9 }).ring).toBe(5);
    expect(n({ ring: Number.NaN, brace: 'evet', parallel: 1 }, { ring: 3, brace: true, parallel: false })).toEqual({ ring: 3, brace: true, parallel: false });
  });

  it('solve kırpmaz: altı çubuklu halkayı sayar, izini söylemez; anlamsız değeri reddeder', () => {
    // n = 7, j = 8: 3·6 − 2·8 = 2
    expect(mobilitySim.solve({ ring: 6, brace: true })).toMatchObject({ links: 7, joints: 8, brought: 18, taken: 16, mobility: 2, actual: 2, special: false, traceLength: Number.NaN, traceArea: Number.NaN });
    const meaningless: SimParams[] = [{ ring: 2 }, { ring: 4.5 }, { ring: 'dört' }, { brace: 1 }, { parallel: 'evet' }, { ring: 5, parallel: true }];
    for (const bad of meaningless) expect(() => mobilitySim.solve(bad), JSON.stringify(bad)).toThrow(TypeError);
    expect(() => mobilitySim.range('brace', {})).toThrow();
    expect(ALL.filter((c) => mobilitySim.solve({ ...c }).special)).toEqual([chain(4, true, true)]);
  });
});
