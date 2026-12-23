import { describe, expect, it } from 'vitest';
import { formatById } from '@/lib/sim/display';
import {
  CONDUCTIVITY, COOLING, HAZ_T, HEAT_CAPACITY, MELTING_T, SPEED,
  coolingTime, frontLength, halfWidth, isotherm, peakTemperature, sectionEdge, tailLength, temperatureAt, widestAt, type Weld,
} from '@/lib/physics/weld';
import type { SimParams } from '@/lib/sim/types';
import { parseWeldParams, weldSim, type WeldParams } from '@/lib/sim/weld.sim';
import { thickPlate as thick, thinPlate as thin } from './support/weld-own';

const THICKNESSES = Array.from({ length: 11 }, (_, i) => 10 + 2 * i);
const HEATS = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2];
const STARTS = Array.from({ length: 14 }, (_, i) => 20 + 10 * i);
const GRID: WeldParams[] = THICKNESSES.flatMap((t) => HEATS.flatMap((heat) => STARTS.map((t0) => ({ t, heat, t0 }))));
const plate = (thickness: number, heat: number, start: number): Weld => ({ thickness, input: 1000 * heat, start });

describe('ilerleyen ark: elle hesaplanmış değerler', () => {
  it('sabitler; ITAB, östenitin oluşmaya başladığı 727 °C\'de biter', () => {
    expect([CONDUCTIVITY, HEAT_CAPACITY, SPEED, MELTING_T, HAZ_T, COOLING.from, COOLING.to]).toEqual([0.041, 0.0045, 5, 1500, 727, 800, 500]);
  });

  it('30 mm\'de süre kalın levha bağıntısınınkidir: bütün ayarlarda fark %0,6\'yı aşmaz', () => {
    // 1 kJ/mm, 20 °C: 1000/(2π·0,041) = 3882; 1/480 − 1/780 = 0,000801; çarpımı 3,11 s.
    expect(thick(1, 20)).toBeCloseTo(3.11, 2);
    const gaps = HEATS.flatMap((heat) => STARTS.map((t0) => Math.abs(coolingTime(plate(30, heat, t0)) / thick(heat, t0) - 1)));
    expect(Math.max(...gaps)).toBeLessThan(0.006);
  });

  it('10 mm\'de süre ince levha bağıntısına yakındır; ısı girdisi büyüdükçe ona yaklaşır', () => {
    expect(thin(10, 1, 20)).toBeCloseTo(11.63, 2);
    expect(coolingTime(plate(10, 1, 20))).toBeCloseTo(11.48, 2);
    const gaps = HEATS.map((heat) => Math.abs(coolingTime(plate(10, heat, 20)) / thin(10, heat, 20) - 1));
    expect(gaps).toEqual([...gaps].sort((a, b) => b - a));
    expect(gaps.at(-1)).toBeLessThan(0.005);
    // Çok ince ve çok kalın levhada iki bağıntı da kesinleşir.
    expect(coolingTime(plate(3, 1, 20)) / thin(3, 1, 20)).toBeCloseTo(1, 4);
    expect(coolingTime(plate(200, 1, 20)) / thick(1, 20)).toBeCloseTo(1, 4);
  });
});

describe('ilerleyen ark: değişmezler', () => {
  const cases = [plate(10, 1, 20), plate(30, 1, 20), plate(16, 0.8, 100), plate(10, 1.2, 150)];

  it('ısı iletim denklemini sağlar: k∇²T + ρc·v·∂T/∂x = 0; iki yüzden ısı geçmez', () => {
    const h = 0.02;
    for (const weld of cases)
      for (const [x, y, z] of [[-6, 3, 2], [-25, 1, 5], [-60, 8, 7], [3, 4, 3]] as const) {
        const at = (dx: number, dy: number, dz: number) => temperatureAt(weld, x + dx * h, y + dy * h, z + dz * h);
        const laplacian = (at(1, 0, 0) + at(-1, 0, 0) + at(0, 1, 0) + at(0, -1, 0) + at(0, 0, 1) + at(0, 0, -1) - 6 * at(0, 0, 0)) / h ** 2;
        const carried = HEAT_CAPACITY * SPEED * ((at(1, 0, 0) - at(-1, 0, 0)) / (2 * h));
        expect(Math.abs(CONDUCTIVITY * laplacian + carried), `${JSON.stringify(weld)} ${x}/${y}/${z}`).toBeLessThan(2e-3 * Math.abs(carried) + 1e-5);
      }
    for (const weld of cases)
      for (const [x, y] of [[-8, 4], [-40, 6]] as const)
        for (const face of [0, weld.thickness]) {
          const slope = (temperatureAt(weld, x, y, face + 1e-3) - temperatureAt(weld, x, y, face - 1e-3)) / 2e-3;
          expect(Math.abs(slope), `yüz ${face}`).toBeLessThan(1e-6);
        }
  });

  it('ısı kaybolmaz: kuyruğun her kesitinden, arkın verdiği güç geçer', () => {
    for (const weld of cases)
      for (const x of [-15, -60]) {
        const [dy, dz] = [0.4, weld.thickness / 40];
        let flow = 0;
        for (let y = dy / 2; y < 120; y += dy)
          for (let z = dz / 2; z < weld.thickness; z += dz) {
            const here = temperatureAt(weld, x, y, z);
            const slope = (temperatureAt(weld, x + 0.05, y, z) - temperatureAt(weld, x - 0.05, y, z)) / 0.1;
            flow += 2 * dy * dz * (HEAT_CAPACITY * SPEED * (here - weld.start) + CONDUCTIVITY * slope);
          }
        expect(flow / (weld.input * SPEED), `${JSON.stringify(weld)}, x ${x}`).toBeCloseTo(1, 2);
      }
  });

  it('eksende sıcaklık geriye doğru hep azalır; kuyruk arkın arkasındadır, önündeki ısınan yer çok kısadır', () => {
    for (const weld of cases) {
      const along = [2, 5, 10, 20, 40, 80, 160, 320].map((behind) => temperatureAt(weld, -behind, 0));
      expect(along).toEqual([...along].sort((a, b) => b - a));
      for (const t of [MELTING_T, 800, 500]) {
        expect(temperatureAt(weld, -tailLength(weld, t), 0)).toBeCloseTo(t, 4);
        expect(temperatureAt(weld, frontLength(weld, t), 0)).toBeCloseTo(t, 2);
        expect(tailLength(weld, t)).toBeGreaterThan(4 * frontLength(weld, t));
      }
      expect(widestAt(weld, HAZ_T)).toBeLessThan(0);
    }
  });

  it('sınırlar en yüksek sıcaklıktan çıkar: dikişin kenarında 1500, ITAB\'ın kenarında 727 °C; sınır arkın geçişi boyunca hiç aşılmaz', () => {
    for (const weld of cases)
      for (const t of [MELTING_T, HAZ_T]) {
        const y = halfWidth(weld, t);
        // Bağımsız tarama: aynı yerin gördüğü sıcaklıkların en büyüğü.
        const seen = Math.max(...Array.from({ length: 4000 }, (_, i) => temperatureAt(weld, 2 - i * 0.02, y)));
        expect(seen, `${JSON.stringify(weld)} ${t}`).toBeCloseTo(t, 1);
        for (const [edge, z] of sectionEdge(weld, t)) if (edge > 0) expect(Math.abs(peakTemperature(weld, edge, z) - t), `z ${z}`).toBeLessThan(1.5);
      }
  });

  it('kesit: kalın levhada sınırlar çeyrek dairedir; 10 mm\'de ITAB alt yüze varır, dikiş hiçbir ayarda varmaz', () => {
    for (const t of [MELTING_T, HAZ_T]) {
      const radii = sectionEdge(plate(60, 1, 20), t).map(([y, z]) => Math.hypot(y, z));
      expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.02);
    }
    expect(sectionEdge(plate(30, 1, 20), HAZ_T).at(-1)![0]).toBe(0);
    const [y, z] = sectionEdge(plate(10, 1, 20), HAZ_T).at(-1)!;
    expect([y > 5, z]).toEqual([true, 10]);
    const pierced = GRID.filter(({ t, heat, t0 }) => sectionEdge(plate(t, heat, t0), MELTING_T, 1).at(-1)![1] >= t);
    expect(pierced).toEqual([]);
  });

  it('kaydırıcının çok ötesinde de çözülür: 5 mm levha, 8 kJ/mm; sınır, ince levhanın elle yazılmış en yüksek sıcaklığındadır', () => {
    // İnce levhada en yüksek sıcaklık farkı √(2/πe)·(q/v)/(2ρc·t·y): 727 °C sınırı 122 mm'dedir.
    const y = (Math.sqrt(2 / (Math.PI * Math.E)) * 8000) / (2 * 0.0045 * 5 * 707);
    expect(y).toBeCloseTo(121.7, 1);
    expect(halfWidth(plate(5, 8, 20), HAZ_T) / y).toBeCloseTo(1, 1);
  });

  it('yüzeydeki eş sıcaklık eğrisi kapalıdır ve üstündeki her nokta o sıcaklıktadır', () => {
    for (const weld of cases)
      for (const t of [MELTING_T, 800, 500]) {
        const curve = isotherm(weld, t);
        expect([curve[0], curve.at(-1)]).toEqual([[-tailLength(weld, t), 0], [frontLength(weld, t), 0]]);
        for (const [x, y] of curve.slice(1, -1)) expect(Math.abs(temperatureAt(weld, x, y) - t), `${x}/${y}`).toBeLessThan(1);
        const top = Math.max(...curve.map(([, y]) => y));
        expect(top / halfWidth(weld, t)).toBeCloseTo(1, 1);
      }
  });
});

describe('kaynak simülasyonu', () => {
  const solve = (p: Partial<WeldParams> = {}) => weldSim.solve({ t: 10, heat: 1, t0: 20, ...p }) as unknown as Record<'t85' | 'trail' | 'haz' | 'bead', number>;
  const solved = GRID.map((p) => ({ ...p, ...solve(p) }));

  it('büyüklükler: 10 ve 30 mm levha, ön ısıtmalı 30 mm levha', () => {
    expect(solve()).toEqual({ t: 10, heat: 1, t0: 20, t85: expect.closeTo(11.477, 3), trail: expect.closeTo(57.4, 1), haz: expect.closeTo(3.034, 3), bead: expect.closeTo(10.44, 2) });
    expect(solve({ t: 30 })).toMatchObject({ t85: expect.closeTo(3.112, 3), trail: expect.closeTo(15.6, 1), haz: expect.closeTo(2.787, 3), bead: expect.closeTo(10.36, 2) });
    expect(solve({ t: 30, t0: 140 })).toMatchObject({ t85: expect.closeTo(4.911, 3), haz: expect.closeTo(3.389, 3) });
    const q = weldSim.solve({ t: 30, heat: 1, t0: 20 });
    expect(['t', 'heat', 't0', 't85', 'trail', 'haz', 'bead'].map((id) => formatById(weldSim, q, id).replace(/\s/g, ' '))).toEqual(['30 mm', '1,0 kJ/mm', '20 °C', '3,1 s', '16 mm', '2,8 mm', '10,4 mm']);
  });

  it('bütün ayarlarda (1078): süre 1,9-36 s, ITAB 2,2-4,9 mm; her kontrolde ikisi aynı yönde değişir', () => {
    const span = (id: 't85' | 'haz') => [Math.min(...solved.map((q) => q[id])), Math.max(...solved.map((q) => q[id]))];
    expect(span('t85')).toEqual([expect.closeTo(1.87, 2), expect.closeTo(36.0, 2)]);
    expect(span('haz')).toEqual([expect.closeTo(2.17, 2), expect.closeTo(4.85, 2)]);
    const at = new Map(solved.map((q) => [`${q.t}/${q.heat}/${q.t0}`, q]));
    const wrong: string[] = [];
    for (const q of solved) {
      const next = (t: number, heat: number, t0: number) => at.get(`${t}/${Math.round(heat * 10) / 10}/${t0}`);
      // Kalınlık süreyi ve genişliği azaltır (20 mm'den sonra farkı görünmez), ısı girdisi ve ön ısıtma artırır.
      const thicker = next(q.t + 2, q.heat, q.t0);
      if (thicker && !(thicker.t85 < q.t85 + 1e-6 && thicker.haz < q.haz + 1e-6)) wrong.push(`kalınlık ${JSON.stringify(q)}`);
      for (const more of [next(q.t, q.heat + 0.1, q.t0), next(q.t, q.heat, q.t0 + 10)])
        if (more && !(more.t85 > q.t85 && more.haz > q.haz)) wrong.push(`ısı ${JSON.stringify(q)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('dar ITAB hep çabuk soğumuş değildir: 10 mm\'de 0,6 kJ/mm, 30 mm\'de 1 kJ/mm\'den hem dar hem yavaştır', () => {
    const [narrow, wide] = [solve({ heat: 0.6 }), solve({ t: 30 })];
    expect(narrow.haz).toBeLessThan(wide.haz);
    expect(narrow.t85).toBeGreaterThan(wide.t85);
  });

  it('eksendeki süre ITAB\'daki süreye yakındır: 1000 °C\'yi geçen her yerde fark %12\'yi aşmaz', () => {
    const wrong: string[] = [];
    for (const p of GRID.filter(({ t, t0 }) => t % 4 === 2 && t0 % 30 === 20)) {
      const weld = plate(p.t, p.heat, p.t0);
      for (const peak of [MELTING_T, 1250, 1000]) {
        const [y, top] = [halfWidth(weld, peak), -widestAt(weld, peak)];
        // Noktanın kendi kuyruğu: tepe geçildikten sonra 800 ve 500 °C'ye inilen yerler
        const reach = (t: number) => {
          let [near, far] = [top, 400];
          for (let i = 0; i < 50; i++) [near, far] = temperatureAt(weld, -(near + far) / 2, y) > t ? [(near + far) / 2, far] : [near, (near + far) / 2];
          return near;
        };
        const ratio = (reach(500) - reach(800)) / SPEED / coolingTime(weld);
        if (Math.abs(ratio - 1) > 0.12) wrong.push(`${JSON.stringify(p)} tepe ${peak}: ${ratio.toFixed(2)}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('etkileşim değeri aralığa ve adıma oturur; hesap yolu kırpmaz, anlamsız değeri reddeder', () => {
    expect(weldSim.normalize({})).toEqual({ t: 10, heat: 1, t0: 20 });
    expect(weldSim.normalize({ t: 15.2, heat: 0.849, t0: 400 })).toEqual({ t: 16, heat: 0.8, t0: 150 });
    expect(weldSim.normalize({ t: 'çok', heat: 0 }, { t: 18, heat: 0.9, t0: 70 })).toEqual({ t: 18, heat: 0.6, t0: 70 });
    for (const heat of HEATS) expect(weldSim.normalize({ heat: heat + 1e-9 }).heat).toBe(heat);
    expect(parseWeldParams({ t: 60, heat: 2 })).toEqual({ t: 60, heat: 2, t0: 20 });
    const unreadable: SimParams[] = [{ t: 0 }, { heat: -1 }, { t0: 500 }, { t0: -300 }, { t: Number.NaN }, { heat: '1' }];
    for (const bad of unreadable) expect(() => weldSim.solve(bad), JSON.stringify(bad)).toThrow(/geçersiz/);
    expect(() => weldSim.range('speed', {})).toThrow(/sayısal/);
    const say = weldSim.params.find(({ id }) => id === 't0')!;
    expect(say.kind === 'number' && [say.valueText!(20), say.valueText!(120)]).toEqual(['20\u202f°C, ön ısıtma yok', '120\u202f°C']);
  });

  it('modelin sabit tuttukları ipuçlarında yazar: levhanın duruşu ve boyu, kaynak hızı', () => {
    expect(weldSim.params.map(({ hint }) => hint?.replace(/\s/g, ' '))).toEqual([
      'Levha yatıktır. Eni ve boyu, ısının kenara varamayacağı kadar büyüktür.',
      'Bir milimetre dikişe giren ısıdır. Kaynak hızı 5 mm/s, sabittir.',
      "Levhanın kaynaktan önceki sıcaklığıdır. 20 °C'de ön ısıtma yoktur.",
    ]);
  });
});
