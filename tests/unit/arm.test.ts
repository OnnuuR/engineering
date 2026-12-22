import { describe, expect, it } from 'vitest';
import { ARM, cable, loadMoment, solveArm } from '@/lib/physics/arm';
import { balancedOf, COMPLETE, cutsOf, faultOf, FAULTS, freebodySim, parseFreebody, SITES, type Fault, type Picks } from '@/lib/sim/freebody.sim';

const places = Array.from({ length: 15 }, (_, i) => Math.round((0.4 + i * 0.1) * 10) / 10);
/** Bütün seçimler: 4 × 5 × 4 × 3 */
const allPicks = (): Picks[] => {
  let list: Array<Record<string, string>> = [{}];
  for (const site of SITES) list = list.flatMap((picks) => ['none', ...site.options.map((o) => o.value)].map((value) => ({ ...picks, [site.id]: value })));
  return list as unknown as Picks[];
};

describe('kolun dengesi', () => {
  it('elle hesaplanan tepkiler: T = 100 + 200d, A_x = 80 + 160d, A_y = 300 − 120d', () => {
    for (const d of places) {
      const { tension, ax, ay } = solveArm(d);
      expect(tension).toBeCloseTo(100 + 200 * d, 9);
      expect(ax).toBeCloseTo(80 + 160 * d, 9);
      expect(ay).toBeCloseTo(300 - 120 * d, 9);
    }
    const open = solveArm(1.2);
    expect([open.tension, open.ax, open.ay].map((v) => Math.round(v))).toEqual([340, 272, 156]);
  });

  it('kuvvetlerin toplamı ve kullanılmayan bir noktaya göre moment sıfırdır; bütün tepkiler artı', () => {
    const { sin, cos } = cable(ARM);
    expect([sin, cos]).toEqual([0.6, 0.8]);
    for (const d of places) {
      const { tension, ax, ay } = solveArm(d);
      // [uygulama noktası x, y; kuvvet x, y]
      const forces = [
        [0, 0, ax, ay],
        [2, 0, -cos * tension, sin * tension],
        [1, 0, 0, -120],
        [d, 0, 0, -240],
      ] as const;
      const about = ([x, y]: readonly [number, number]) => forces.reduce((sum, [px, py, fx, fy]) => sum + (px - x) * fy - (py - y) * fx, 0);
      expect(Math.abs(forces.reduce((sum, f) => sum + f[2], 0))).toBeLessThan(1e-9);
      expect(Math.abs(forces.reduce((sum, f) => sum + f[3], 0))).toBeLessThan(1e-9);
      expect(Math.abs(about([0.7, 1.9]))).toBeLessThan(1e-9);
      expect(Math.min(tension, ax, ay)).toBeGreaterThan(0);
      expect(loadMoment(d)).toBeCloseTo(120 + 240 * d, 9);
    }
  });

  it('mafsal bileşkesinin doğrultusu tabelayla değişir: yönü bağ değil denge verir', () => {
    const angle = (d: number) => (Math.atan2(solveArm(d).ay, solveArm(d).ax) * 180) / Math.PI;
    expect(angle(0.4)).toBeCloseTo(60.3, 1);
    expect(angle(1.8)).toBeCloseTo(12.9, 1);
  });

  it('unutulan yük: ağırlıksız kolda halat 240 N, tabelasız kolda 100 N (d = 1,2 m)', () => {
    expect(solveArm(1.2, { ...ARM, weight: 0 }).tension).toBeCloseTo(240, 9);
    expect(solveArm(1.2, { ...ARM, load: 0 }).tension).toBeCloseTo(100, 9);
  });
});

describe('diyagramın seçimleri', () => {
  it('240 seçimden yalnızca biri doğrudur; her kusurun bir türü ve kesimi vardır', () => {
    const picks = allPicks();
    expect(picks).toHaveLength(240);
    expect(picks.filter((p) => faultOf(p) === null)).toEqual([COMPLETE]);
    expect(new Set(picks.map(faultOf))).toEqual(new Set([...(Object.keys(FAULTS) as Fault[]), null]));
    for (const p of picks) {
      const balanced = faultOf(p) === null;
      const state = freebodySim.normalize({ ...p, release: true });
      expect(freebodySim.solve(state).balanced).toBe(balanced);
      expect(freebodySim.solve({ ...state, release: false }).balanced).toBe(false);
    }
  });

  it('kusurun türü bağımsız denge hesabıyla aynı: "kol durur" yalnızca çizilen bilinmeyenlerle denge kurulabiliyorsa', () => {
    // Halat ucu yukarı ve duvara, iki bileşenli mafsal her yöne tutar: yük varken üçü de gereklidir.
    for (const p of allPicks()) {
      const fault = faultOf(p);
      if (!fault || FAULTS[fault].kind === 'wrong') continue;
      const loads = (p.hang === 'down' ? 1 : 0) + (p.other === 'arm' ? 1 : 0);
      const canStand = loads === 0 || (p.rope === 'along' && p.pin === 'two');
      expect(FAULTS[fault].kind, JSON.stringify(p)).toBe(canStand ? 'silent' : 'missing');
    }
  });

  it('kuvvet koymak kolu ayırır ve bırakılmış diyagramı geri tutar; tabelayı kaydırmak ikisine de dokunmaz', () => {
    const done = freebodySim.normalize({ ...COMPLETE, release: true });
    expect(balancedOf(parseFreebody(done))).toBe(true);
    expect(balancedOf(parseFreebody(freebodySim.normalize({ d: 1.8 }, done)))).toBe(true);
    const edited = freebodySim.normalize({ rope: 'push' }, done);
    expect([edited.release, edited.pull]).toEqual([false, 6]);
    expect(freebodySim.normalize({ pin: 'two' }).pull).toBe(6);
    expect(freebodySim.normalize({ pull: 3 }, done).pull).toBe(3);
    expect(freebodySim.solve(freebodySim.normalize({ pull: 3 }, done)).balanced).toBe(false);
  });

  it('sınır üç bağı sırayla keser; bozuk değer onarılır, hesapta hata verir', () => {
    expect([0, 0.9, 1, 2.5, 3, 4.2, 6].map(cutsOf)).toEqual([0, 0, 1, 2, 3, 3, 3]);
    expect(freebodySim.normalize({ rope: 'yok', d: 9 })).toMatchObject({ rope: 'none', d: 1.8 });
    expect(() => freebodySim.solve({ rope: 'yok' })).toThrow(TypeError);
    expect(() => freebodySim.solve({ d: Number.NaN })).toThrow(TypeError);
  });
});
