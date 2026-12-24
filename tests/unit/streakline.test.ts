import { describe, expect, it } from 'vitest';
import { TURN_AT, WIND_SPEED, pathline, puffAt, streakline, windDirection, type Point } from '@/lib/physics/streakline';
import { headingTo, parseStreaklineParams, streaklineSim } from '@/lib/sim/streakline.sim';
import type { SimParams } from '@/lib/sim/types';

/**
 * İkinci yol: rüzgâr burada ürün kodundan bağımsız yazılır (2 m/s; 10 s doğuya, sonra θ kadar dönmüş) ve topun yeri
 * küçük zaman adımlarıyla toplanarak bulunur.
 */
const wind = (time: number, turn: number): [number, number] => {
  const angle = time < 10 ? 0 : (turn * Math.PI) / 180;
  return [2 * Math.cos(angle), 2 * Math.sin(angle)];
};
/** Adım 1/800 s: dönüş anı (10 s) hep bir adımın sınırındadır. */
function drift(released: number, now: number, turn: number): [number, number] {
  const steps = Math.round((now - released) * 800);
  let [x, y] = [0, 0];
  for (let i = 0; i < steps; i++) {
    const [u, v] = wind(released + (i + 0.5) / 800, turn);
    x += u / 800;
    y += v / 800;
  }
  return [x, y];
}
const gap = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengthOf = (line: readonly Point[]): number => line.slice(1).reduce((sum, point, i) => sum + gap(point, line[i]!), 0);
/** Noktanın kırık çizgiye uzaklığı [m] */
function offLine([x, y]: Point, line: readonly Point[]): number {
  return Math.min(
    ...line.slice(1).map((b, i) => {
      const a = line[i]!;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const size = dx * dx + dy * dy;
      const along = size === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / size));
      return Math.hypot(x - a[0] - along * dx, y - a[1] - along * dy);
    }),
  );
}

const TURNS = Array.from({ length: 13 }, (_, i) => 15 * i);
const TIMES = [0, 2.5, 7, 10, 10.5, 12, 15, 17.5, 20];

describe('üç çizginin modeli', () => {
  it('topun yeri, rüzgârın küçük adımlarla toplamıdır; hızı hep 2 m/s, dönüş 10. saniyede', () => {
    expect([WIND_SPEED, TURN_AT]).toEqual([2, 10]);
    const wrong: string[] = [];
    for (const turn of TURNS) {
      for (const now of TIMES) {
        for (const released of [0, 3, 9.5, 10, 13, now].filter((time) => time <= now)) {
          if (gap(puffAt(released, now, turn), drift(released, now, turn)) > 1e-9) wrong.push(`θ${turn} t${now} t₀${released}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    for (const turn of TURNS) for (const now of [5, 10, 10.1, 20]) expect(gap(windDirection(now, turn), wind(now > 10 ? now : 0, turn).map((v) => v / 2) as unknown as Point)).toBeLessThan(1e-12);
  });

  it('yörünge topun geçtiği yerlerdir, iz çizgisi ise her an çıkmış topların o anki yerleri', () => {
    const wrong: string[] = [];
    for (const turn of TURNS) {
      for (const now of TIMES.filter((time) => time > 0)) {
        const [path, smoke] = [pathline(0, now, turn), streakline(now, turn)];
        for (let share = 0; share <= 1; share += 0.05) {
          const time = Math.round(share * now * 800) / 800;
          if (offLine(drift(0, time, turn), path) > 1e-6) wrong.push(`yörünge θ${turn} t${now} ${time}`);
          if (offLine(drift(time, now, turn), smoke) > 1e-6) wrong.push(`iz θ${turn} t${now} ${time}`);
        }
        // İkisi de bacadan başlar, ilk topta biter ve aynı boydadır.
        if (gap(path[0]!, [0, 0]) + gap(smoke[0]!, [0, 0]) + gap(path.at(-1)!, smoke.at(-1)!) > 1e-9) wrong.push(`uçlar θ${turn} t${now}`);
        if (Math.abs(lengthOf(path) - 2 * now) + Math.abs(lengthOf(smoke) - 2 * now) > 1e-9) wrong.push(`boy θ${turn} t${now}`);
        // Bacanın dibindeki duman o anki rüzgâra koşuttur.
        const [dx, dy] = smoke[1]!;
        const [ux, uy] = windDirection(now, turn);
        if (Math.abs(dx * uy - dy * ux) > 1e-9 || dx * ux + dy * uy <= 0) wrong.push(`dip θ${turn} t${now}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('elle: 90°, 20 s: yörünge doğudan kuzeye, duman kuzeyden doğuya; ikisi 20 m kenarlı kareyi kapatır', () => {
    const round = (line: Point[]) => line.map(([x, y]) => [Math.round(x * 1e9) / 1e9, Math.round(y * 1e9) / 1e9]);
    expect(round(pathline(0, 20, 90))).toEqual([[0, 0], [20, 0], [20, 20]]);
    expect(round(streakline(20, 90))).toEqual([[0, 0], [0, 20], [20, 20]]);
    // 180°: ilk top bacaya döner, duman batıya katlanır.
    expect(round(pathline(0, 20, 180))).toEqual([[0, 0], [20, 0], [0, 0]]);
    expect(round(streakline(20, 180))).toEqual([[0, 0], [-20, 0], [0, 0]]);
  });
});

describe('streakline simülasyonu', () => {
  const solve = (t: number, turn: number) => streaklineSim.solve({ t, turn });

  it('büyüklükler elle: uzaklık vektör toplamı, boy V·t, köşe V·(t − 10)', () => {
    expect(solve(20, 90)).toEqual({ t: 20, turn: 90, speed: 2, length: 40, corner: 20, distance: expect.closeTo(20 * Math.SQRT2, 9), turned: true, together: false });
    for (const turn of TURNS) {
      // Kosinüs teoremi: 20 m ile 20 m'nin arasındaki açı 180° − θ'dır.
      expect(solve(20, turn).distance).toBeCloseTo(40 * Math.cos((turn * Math.PI) / 360), 9);
      expect(solve(6, turn)).toMatchObject({ length: 12, corner: 0, distance: 12, turned: false, together: true });
      expect(solve(12.5, turn)).toMatchObject({ length: 25, corner: 5, turned: turn > 0, together: turn === 0 });
    }
    expect(solve(0, 90)).toMatchObject({ length: 0, corner: 0, distance: 0, turned: false, together: false });
    expect(solve(10, 90)).toMatchObject({ length: 20, corner: 0, distance: 20, turned: false, together: true });
  });

  it('"üst üste" bayrağı çizgilerin kendisinden: yörünge ile duman ve bacadan geçen akım çizgisi aynı doğru parçasındadır', () => {
    const wrong: string[] = [];
    for (const turn of TURNS) {
      for (const now of TIMES.filter((time) => time > 0)) {
        const [path, smoke, [ux, uy]] = [pathline(0, now, turn), streakline(now, turn), windDirection(now, turn)];
        const samples = Array.from({ length: 21 }, (_, i) => (i * now) / 20);
        const apart = Math.max(
          ...samples.map((time) => offLine(puffAt(time, now, turn), path)),
          ...samples.map((time) => offLine(puffAt(0, time, turn), smoke)),
          ...[...path, ...smoke].map(([x, y]) => Math.abs(x * uy - y * ux)),
        );
        if ((apart < 1e-9) !== solve(now, turn).together) wrong.push(`θ${turn} t${now}: ${apart}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri onarır; solve kırpmaz, anlamsız değerde hata verir', () => {
    expect(streaklineSim.normalize({ t: 25, turn: 200 })).toEqual({ t: 20, turn: 180 });
    expect(streaklineSim.normalize({ t: 12.34, turn: 'x' }, { t: 3, turn: 45 })).toEqual({ t: 12.3, turn: 45 });
    expect(streaklineSim.normalize({ turn: 100 })).toEqual({ t: 0, turn: 105 });
    expect(parseStreaklineParams({ t: 30 })).toEqual({ t: 30, turn: 90 });
    expect(solve(30, 90).length).toBe(60);
    for (const bad of [{ t: -1 }, { t: Number.NaN }, { turn: 'kuzey' }] as SimParams[]) expect(() => streaklineSim.solve(bad)).toThrow(TypeError);
  });

  it('kaydırıcılar rüzgârı sözle okur: yönler elle', () => {
    const say = (id: string, value: number) => {
      const meta = streaklineSim.params.find((param) => param.id === id)!;
      return meta.kind === 'number' ? meta.valueText!(value).replace('\u202f', ' ') : '';
    };
    expect([0, 10, 10.1, 20].map((t) => say('t', t))).toEqual(['0,0 s, ilk rüzgâr esiyor', '10,0 s, ilk rüzgâr esiyor', '10,1 s, ikinci rüzgâr esiyor', '20,0 s, ikinci rüzgâr esiyor']);
    expect([0, 90, 180].map((turn) => say('turn', turn))).toEqual(['0°, rüzgâr dönmez', '90°, ikinci rüzgâr kuzeye eser', '180°, ikinci rüzgâr batıya eser']);
    // Adlar x (doğu) ve y (kuzey) bileşenlerinin işaretiyle aynıdır.
    for (const turn of TURNS) {
      const [x, y] = windDirection(20, turn).map((v) => Math.round(v * 1e9));
      const name = headingTo(turn);
      expect(/kuzey/.test(name), name).toBe(y! > 0);
      expect(/doğu/.test(name), name).toBe(x! > 0);
      expect(/batı/.test(name), name).toBe(x! < 0);
    }
  });
});
