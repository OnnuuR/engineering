import { describe, expect, it } from 'vitest';
import { contactsAt, flankInset, flankStarts, gearOutline, involutePoint, lineOfAction, pitchDistance, pointOnLine, solvePair, type GearPair, type Point } from '@/lib/physics/involute';
import { involuteSim, pairOf, parseInvoluteParams } from '@/lib/sim/involute.sim';

const DEG = Math.PI / 180;
const pair = (z1: number, z2: number, shift = 0, alpha = 20) => solvePair({ z1, z2, shift, alpha: alpha * DEG });
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const range = (id: string) => {
  const { min, max, step } = involuteSim.range(id, {});
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const ALL = [20, 25].flatMap((alpha) => range('z1').flatMap((z1) => range('z2').flatMap((z2) => range('shift').map((shift) => ({ z1, z2, shift, alpha })))));
const SOME = [20, 25].flatMap((alpha) => [[18, 28], [20, 40], [18, 45], [27, 45]].flatMap(([z1, z2]) => [0, 1, 2.6, 4].map((shift) => ({ z1: z1!, z2: z2!, shift, alpha }))));

/** Noktanın diğer dişlinin dişine girme derinliği (açı × yarıçap) [mm]; dışarıdaysa eksi ya da sıfır. */
function depthInside(p: GearPair, k: 0 | 1, start: number, [x, y]: Point): number {
  const gear = p.gears[k];
  const [dx, dy] = [x - (k === 0 ? 0 : p.center), y];
  const r = Math.hypot(dx, dy);
  if (r >= gear.tip) return -1;
  if (r <= gear.root) return gear.root - r;
  const pitch = (2 * Math.PI) / gear.teeth;
  // Çalışan yüz `start - inset`, arka yüz `start - baseTooth + inset`
  const behind = ((((start - Math.atan2(dy, dx)) % pitch) + pitch) % pitch);
  const inset = flankInset(gear, r);
  return Math.min(behind - inset, gear.baseTooth - inset - behind) * r;
}

describe('evolvent dişli çifti', () => {
  it('elle hesaplanan çift: m = 4 mm, 20 ve 40 diş, 20°', () => {
    const p = pair(20, 40);
    const [rb1, rb2] = [40 * Math.cos(20 * DEG), 80 * Math.cos(20 * DEG)];
    expect([p.gears[0].base, p.gears[1].base]).toEqual([expect.closeTo(37.588, 3), expect.closeTo(75.175, 3)]);
    expect(p.basePitch).toBeCloseTo(11.809, 3);
    expect(p.contactRatio).toBeCloseTo((Math.sqrt(44 ** 2 - rb1 ** 2) + Math.sqrt(84 ** 2 - rb2 ** 2) - 120 * Math.sin(20 * DEG)) / (Math.PI * 4 * Math.cos(20 * DEG)), 12);
    expect(p.contactRatio).toBeCloseTo(1.635, 3);
    expect(p.backlash).toBeCloseTo(0, 12);
    const apart = pair(20, 40, 2);
    expect(Math.cos(apart.angle)).toBeCloseTo((rb1 + rb2) / 122, 12);
    expect(apart.angle / DEG).toBeCloseTo(22.44, 2);
    expect(apart.contactRatio).toBeCloseTo(1.167, 3);
  });

  it('evolvent: çözülen ipin boyu yay kadardır, eğri temel daireden başlar ve normali ipin kendisidir', () => {
    for (const t of [0, 0.3, 0.9]) {
      const [x, y] = involutePoint(37.5, 0.7, t);
      const touch: Point = [37.5 * Math.cos(0.7 - t), 37.5 * Math.sin(0.7 - t)];
      expect(Math.hypot(x - touch[0], y - touch[1])).toBeCloseTo(37.5 * t, 9);
      const [bx, by] = involutePoint(37.5, 0.7, t + 1e-6);
      if (t > 0) expect(((bx - x) * (x - touch[0]) + (by - y) * (y - touch[1])) / Math.hypot(bx - x, by - y) / (37.5 * t)).toBeCloseTo(0, 5);
    }
  });

  it('değme noktası her konumda iki dişin de yüzündedir, ortak normal hep kavrama hattıdır', () => {
    const wrong: string[] = [];
    for (const s of SOME) {
      const p = pair(s.z1, s.z2, s.shift, s.alpha);
      const { from, dir } = lineOfAction(p);
      for (let i = 0; i <= 10; i++) {
        const at = p.start + ((p.end - p.start) * i) / 10;
        const [x, y] = pointOnLine(p, at);
        const [a1, a2] = flankStarts(p, at);
        p.gears.forEach((gear, k) => {
          const c = k === 0 ? 0 : p.center;
          const [dx, dy, start] = [x - c, y, k === 0 ? a1 : a2];
          const r = Math.hypot(dx, dy);
          // Yüzün o yarıçaptaki açısı
          const off = Math.abs(wrap(start - flankInset(gear, r) - Math.atan2(dy, dx))) * r;
          // Aynı nokta ip denkleminden, ve oradaki teğet hatta dik
          const t = Math.sqrt((r / gear.base) ** 2 - 1);
          const [qx, qy] = involutePoint(gear.base, start, t);
          const [ex, ey] = involutePoint(gear.base, start, t + 1e-5);
          const slope = ((ex - qx) * dir[0] + (ey - qy) * dir[1]) / Math.hypot(ex - qx, ey - qy);
          const away = (qx + c - from[0]) * dir[1] - (qy - from[1]) * dir[0];
          if (off > 1e-9 || Math.abs(slope) > 1e-4 || Math.abs(away) > 1e-9) wrong.push(`${JSON.stringify(s)} ${k} ${i}: ${off} ${slope} ${away}`);
        });
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('oran her açıda diş sayılarının oranıdır ve dişler hiçbir konumda iç içe girmez', () => {
    const wrong: string[] = [];
    for (const s of SOME) {
      const p = pair(s.z1, s.z2, s.shift, s.alpha);
      for (let i = 0; i < 12; i++) {
        const at = p.start + (p.basePitch * i) / 12;
        const [a1, a2] = flankStarts(p, at);
        const [b1, b2] = flankStarts(p, at + 1e-3);
        if (Math.abs((b1 - a1) / (a2 - b2) - s.z2 / s.z1) > 1e-7) wrong.push(`${JSON.stringify(s)} oran`);
        const outline = gearOutline(p.gears[1], a2).map(([x, y]): Point => [x + p.center, y]);
        const deepest = Math.max(...outline.map((q) => depthInside(p, 0, a1, q)), ...gearOutline(p.gears[0], a1).map((q) => depthInside(p, 1, a2, q)));
        if (deepest > 1e-9) wrong.push(`${JSON.stringify(s)} ${i}: ${deepest}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Denetimin kendisi: oranı bozulmuş çift iç içe girer.
    const p = pair(20, 40);
    const [a1, a2] = flankStarts(p, p.start);
    expect(Math.max(...gearOutline(p.gears[0], a1 + 0.02).map((q) => depthInside(p, 1, a2, q)))).toBeGreaterThan(0.1);
  });

  it('bütün ızgarada: değme yolu ortak teğetin içindedir (alt kesme girişimi yok); sapma açıyı büyütür, kavrama oranını küçültür', () => {
    const wrong: string[] = [];
    let previous: { angle: number; contactRatio: number; backlash: number; ratio: number } | null = null;
    for (const s of ALL) {
      const p = pair(s.z1, s.z2, s.shift, s.alpha);
      if (!(p.start > 0 && p.end < p.tangentLength && p.end > p.start)) wrong.push(`${JSON.stringify(s)} yol`);
      if (Math.abs(p.ratio - s.z2 / s.z1) > 1e-12) wrong.push(`${JSON.stringify(s)} oran`);
      if (s.shift > 0 && !(p.angle > previous!.angle && p.contactRatio < previous!.contactRatio && p.backlash > previous!.backlash && p.ratio === previous!.ratio)) wrong.push(`${JSON.stringify(s)} eğilim`);
      if (s.shift === 4 && p.contactRatio >= 1) wrong.push(`${JSON.stringify(s)} üst uç`);
      previous = p;
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kavrama oranı, değen çift sayısının ortalamasıdır; yuvarlanma noktası eksenler doğrusundadır', () => {
    for (const s of SOME) {
      const p = pair(s.z1, s.z2, s.shift, s.alpha);
      const n = 2000;
      const mean = Array.from({ length: n }, (_, i) => contactsAt(p, (i + 0.5) / n).length).reduce((a, b) => a + b, 0) / n;
      expect(mean, JSON.stringify(s)).toBeCloseTo(p.contactRatio, 2);
      const [x, y] = pointOnLine(p, pitchDistance(p));
      expect(y).toBeCloseTo(0, 9);
      expect((p.center - x) / x).toBeCloseTo(s.z2 / s.z1, 9);
    }
  });
});

describe('involute tanımı', () => {
  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, anlamsız değeri reddeder', () => {
    expect(involuteSim.normalize({ shift: 9, z1: 3, z2: 41.4, view: 'x', alpha: 20 })).toEqual({ shift: 4, z1: 18, z2: 41, view: 'teeth', alpha: '20' });
    expect(involuteSim.normalize({ shift: 2.1 }, { z1: 22, view: 'rope', alpha: '25' })).toEqual({ shift: 2.2, z1: 22, z2: 40, view: 'rope', alpha: '25' });
    expect(involuteSim.solve({ z1: 12, z2: 60 }).ratio).toBeCloseTo(5, 12);
    for (const bad of [{ shift: -1 }, { z1: 20.5 }, { z2: 'x' }, { view: 'x' }, { alpha: 20 }]) expect(() => parseInvoluteParams(bad as never)).toThrow(TypeError);
  });

  it('oran yalnızca kesintisiz kavramada vardır; kavrama oranı aşağı yuvarlanır, uyarıyla hiç çelişmez', () => {
    const wrong: string[] = [];
    for (const { alpha, ...s } of ALL) {
      const params = parseInvoluteParams({ ...s, alpha: String(alpha) });
      const q = involuteSim.solve({ ...params });
      const raw = pairOf(params).contactRatio;
      if (q.gapped !== raw < 1 || Number.isNaN(q.ratio as number) !== q.gapped || q.gapped !== (q.contactRatio as number) < 1) wrong.push(JSON.stringify(s));
      if ((q.contactRatio as number) > raw + 1e-9 || raw - (q.contactRatio as number) > 0.01) wrong.push(`${JSON.stringify(s)} yuvarlama`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});
