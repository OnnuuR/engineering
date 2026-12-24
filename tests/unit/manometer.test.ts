import { describe, expect, it } from 'vitest';
import { MANOMETER_DENSITY, bendOf, gaugeInLiquid, levelsOf, type ManometerLiquid } from '@/lib/physics/manometer';
import { MANOMETER_RANGES, TUBE, againstAir, lowestPoint, manometerSim, manometerText, parseManometerParams, readingAt, type ManometerParams } from '@/lib/sim/manometer.sim';
import type { SimParams } from '@/lib/sim/types';

const RAD = Math.PI / 180;
const LIQUIDS: ManometerLiquid[] = ['water', 'oil', 'mercury'];
/** Elle: yoğunluklar [kg/m³], kolların ve kollardaki sıvının boyu [m] */
const RHO = { water: 1000, oil: 800, mercury: 13600 } as const;
const ARM = 0.4;
const PRESSURES = Array.from({ length: 61 }, (_, i) => Math.round(i - 30) / 10);
const TILTS = Array.from({ length: 17 }, (_, i) => 10 + 5 * i);
const STATES: ManometerParams[] = PRESSURES.flatMap((p) => LIQUIDS.flatMap((fluid) => TILTS.map((tilt) => ({ p, fluid, tilt }))));
const levels = (p: number, fluid: ManometerLiquid, tilt: number) => levelsOf({ gauge: 1000 * p, density: RHO[fluid], tilt: tilt * RAD, arm: ARM });
const solve = (state: SimParams | ManometerParams) => manometerSim.solve({ ...state }) as Record<string, number> & { spills: boolean; rightHigher: boolean; leftHigher: boolean };

/**
 * İkinci yol, formülsüz: sıvı sol kolda `drop` kadar iner, açık kolda o kadar ilerler. Tanktan açık yüzeye bir milimetrelik
 * adımlarla yürünür; inilen her adım basınca eklenir, çıkılan çıkarılır. Yüzeyde havanın basıncını (0) bulan `drop` ikiye
 * bölerek aranır.
 */
function byWalking(p: number, fluid: ManometerLiquid, tilt: number) {
  const slope = Math.sin(tilt * RAD);
  const rest = (ARM * slope) / (1 + slope);
  const arrive = (drop: number): number => {
    let gauge = 1000 * p;
    const heights = [rest - drop, 0, (rest / slope + drop) * slope];
    for (let leg = 1; leg < heights.length; leg++) {
      const [from, to] = [heights[leg - 1]!, heights[leg]!];
      const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 0.001));
      for (let i = 0; i < steps; i++) gauge += RHO[fluid] * 9.81 * ((from - to) / steps);
    }
    return gauge;
  };
  let [low, high] = [-1, 1];
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (arrive(middle) > 0) low = middle;
    else high = middle;
  }
  const drop = (low + high) / 2;
  return { left: rest - drop, right: (rest / slope + drop) * slope };
}

describe('U borulu manometre', () => {
  it('elle hesaplanan değerler: üç sıvının farkı ve eğik kolda cıva', () => {
    expect(MANOMETER_DENSITY).toEqual(RHO);
    const height = (p: number, fluid: ManometerLiquid) => (levels(p, fluid, 90).rise * 1000).toFixed(1);
    expect(LIQUIDS.map((fluid) => height(1, fluid))).toEqual(['101.9', '127.4', '7.5']);
    expect(LIQUIDS.map((fluid) => height(3, fluid))).toEqual(['305.8', '382.3', '22.5']);
    expect(height(-1.5, 'water')).toBe('-152.9');
    expect([90, 30, 20, 10].map((tilt) => (levels(1, 'mercury', tilt).length * 1000).toFixed(1))).toEqual(['7.5', '15.0', '21.9', '43.2']);
    // 2 kPa'lık gaz, dik kol, su: 200 mm'deki iki yüzey yarımşar oynar.
    const { left, right, along } = levels(2, 'water', 90);
    expect([left, right, along].map((value) => (value * 1000).toFixed(1))).toEqual(['98.1', '301.9', '301.9']);
  });

  it('tanktan açık yüzeye adım adım toplanan basınç orada sıfırdır: yüzeylerin yeri formülsüz de aynıdır', () => {
    for (const p of [-3, -1.5, -0.2, 0, 0.1, 0.5, 1, 2, 3]) for (const fluid of LIQUIDS) for (const tilt of [10, 30, 45, 60, 90]) {
      const found = byWalking(p, fluid, tilt);
      const model = levels(p, fluid, tilt);
      expect(model.left, `${p} ${fluid} ${tilt}`).toBeCloseTo(found.left, 9);
      expect(model.right, `${p} ${fluid} ${tilt}`).toBeCloseTo(found.right, 9);
    }
  });

  it('aynı sıvıda aynı yükseklikte iki kolda basınç eşittir; soldaki yüzeyde gazınki, sağdakinde sıfırdır', () => {
    const failures: string[] = [];
    for (const { p, fluid, tilt } of STATES) {
      const input = { gauge: 1000 * p, density: RHO[fluid], tilt: tilt * RAD, arm: ARM };
      const model = levelsOf(input);
      if (model.spills) continue;
      const top = Math.min(model.left, model.right);
      for (const height of [top, top / 2, -0.02]) {
        // Soldan: gaz ve üstündeki sıvı. Sağdan: hava (0) ve üstündeki sıvı.
        const fromLeft = 1000 * p + RHO[fluid] * 9.81 * (model.left - height);
        const fromRight = RHO[fluid] * 9.81 * (model.right - height);
        if (Math.abs(fromLeft - fromRight) > 1e-6 || Math.abs(gaugeInLiquid(input, model, height) - fromLeft) > 1e-6) failures.push(`${p} ${fluid} ${tilt} ${height}`);
      }
      if (Math.abs(gaugeInLiquid(input, model, model.right)) > 1e-6) failures.push(`${p} ${fluid} ${tilt}: açık yüzey`);
    }
    expect(failures).toEqual([]);
  });

  it('düşey farkı basınç ile yoğunluk belirler: basınçla orantılı, yoğunlukla ters orantılı; eğim ve kolun boyu değiştirmez', () => {
    const { rise } = levels(1, 'water', 90);
    expect(levels(2, 'water', 90).rise).toBeCloseTo(2 * rise, 12);
    expect(levels(-1, 'water', 90).rise).toBeCloseTo(-rise, 12);
    expect(levels(1, 'mercury', 90).rise).toBeCloseTo(rise / 13.6, 12);
    for (const tilt of TILTS) {
      const model = levels(0.5, 'water', tilt);
      expect(model.rise).toBeCloseTo(rise / 2, 12);
      expect(model.length * Math.sin(tilt * RAD)).toBeCloseTo(rise / 2, 12);
      // Sıvının miktarı sabittir: soldan eksilen sağa geçer.
      expect(model.left + model.along).toBeCloseTo(ARM, 12);
    }
    expect(levelsOf({ gauge: 1000, density: 1000, tilt: 1, arm: 2 }).rise).toBeCloseTo(rise, 12);
  });

  it('taşma: istenen fark kolun çıktığı yükseklikten büyükse; o sınırda sol kol boşalır, sağ kol ağzına dek dolar', () => {
    // 30°'de kol 200 mm yükselir: 1,9 kPa 193,7 mm, 2,0 kPa 203,9 mm ister.
    expect([levels(1.9, 'water', 30).spills, levels(2, 'water', 30).spills]).toEqual([false, true]);
    const edge = levels((1000 * 9.81 * 0.2) / 1000, 'water', 30);
    expect([edge.left, edge.along]).toEqual([expect.closeTo(0, 9), expect.closeTo(ARM, 9)]);
    // Emişte sıvı tanka kaçmaz: en çok 391 mm'ye çıkar.
    const highest = Math.max(...STATES.filter(({ p }) => p < 0).map(({ p, fluid, tilt }) => levels(p, fluid, tilt).left));
    expect(highest * 1000).toBeCloseTo(391.1, 1);
  });

  it('dirsek iki kola da teğettir; en alt noktası kol dikken yarıçap kadar aşağıdadır', () => {
    for (const tilt of TILTS) {
      const { centre, bottom } = bendOf(tilt * RAD, 45);
      // Merkez sol koldan 45 mm sağda; açık kolun doğrusuna uzaklığı da 45 mm.
      expect(Math.abs(-45 * -Math.sin(tilt * RAD) + centre * Math.cos(tilt * RAD)), String(tilt)).toBeCloseTo(45, 9);
      expect(bottom).toBeCloseTo(centre - 45, 12);
    }
    expect([90, 45, 10].map((tilt) => lowestPoint(tilt).toFixed(1))).toEqual(['-45.0', '-26.4', '-7.2']);
  });

  it('anlamsız girdi hata verir', () => {
    const good = { gauge: 1000, density: 1000, tilt: 1, arm: 0.4 };
    for (const bad of [{ gauge: Number.NaN }, { density: 0 }, { arm: 0 }, { tilt: 0 }, { tilt: 1.6 }]) expect(() => levelsOf({ ...good, ...bad })).toThrow(RangeError);
  });
});

describe('manometre simülasyonu', () => {
  it('açılış, gösteri sonu ve sabitler', () => {
    expect([MANOMETER_RANGES, TUBE]).toEqual([{ p: { min: -3, max: 3, step: 0.1 }, tilt: { min: 10, max: 90, step: 5 } }, { arm: 400, bend: 45 }]);
    expect(manometerSim.defaults()).toEqual({ p: 0, fluid: 'water', tilt: 90 });
    const text = (params: SimParams) => ['p', 'rho', 'h', 'len', 'level', 'down', 'up'].map((id) => manometerText(manometerSim.solve(params), id).replace(/\s/g, ' '));
    expect(text({})).toEqual(['0,0 kPa', '1000 kg/m³', '0,0 mm', '0,0 mm', '0,0 kPa', '2,4 kPa', '2,4 kPa']);
    expect(text({ p: 2 })).toEqual(['2,0 kPa', '1000 kg/m³', '203,9 mm', '203,9 mm', '2,0 kPa', '1,4 kPa', '3,4 kPa']);
    expect(text({ p: 2, fluid: 'mercury' })).toEqual(['2,0 kPa', '13.600 kg/m³', '15,0 mm', '15,0 mm', '2,0 kPa', '31,7 kPa', '33,7 kPa']);
    expect(text({ p: 0.2, fluid: 'oil', tilt: 10 })).toEqual(['0,2 kPa', '800 kg/m³', '25,5 mm', '146,8 mm', '0,2 kPa', '0,4 kPa', '0,6 kPa']);
    expect(text({ p: -1.5 })).toEqual(['−1,5 kPa', '1000 kg/m³', '152,9 mm', '152,9 mm', '0,0 kPa', '3,2 kPa', '1,7 kPa']);
    // Taşarken okuma yoktur; soldaki yüzey kolun ağzını aşınca yalnızca L yoktur.
    expect(text({ p: 2, tilt: 30 })).toEqual(['2,0 kPa', '1000 kg/m³', '—', '—', '—', '—', '—']);
    expect(text({ p: -2, tilt: 20 }).slice(2, 5)).toEqual(['203,9 mm', '—', '0,0 kPa']);
  });

  it('bütün ızgara elle hesapla aynıdır; üç durum bayrağı ve okunamayan L doğru yerdedir', () => {
    expect(STATES).toHaveLength(61 * 3 * 17);
    const wrong: string[] = [];
    const seen = { spills: 0, unreadable: 0 };
    for (const state of STATES) {
      const { p, fluid, tilt } = state;
      const q = solve(state);
      const where = JSON.stringify(state);
      const slope = Math.sin(tilt * RAD);
      const h = (Math.abs(p) * 1e6) / (RHO[fluid] * 9.81);
      const spills = p > 0 && h > 400 * slope;
      const left = (400 * slope - Math.sign(p) * h) / (1 + slope);
      const readable = !spills && (p >= 0 || left <= 400 * slope);
      const near = (id: string, value: number) => (Number.isNaN(value) ? Number.isNaN(q[id]) : Math.abs(q[id]! - value) < 1e-9 * Math.max(1, Math.abs(value)));
      const bottom = -45 + 45 * Math.tan((45 - tilt / 2) * RAD);
      if (!near('h', spills ? Number.NaN : h)) wrong.push(`${where}: h`);
      if (!near('len', readable ? h / slope : Number.NaN)) wrong.push(`${where}: L`);
      if (!near('level', spills ? Number.NaN : Math.max(0, p))) wrong.push(`${where}: çizgi`);
      if (!near('down', spills ? Number.NaN : (RHO[fluid] * 9.81 * (left - bottom)) / 1e6)) wrong.push(`${where}: inerken`);
      if (!spills && !near('up', p + q.down!)) wrong.push(`${where}: çıkarken`);
      if (q.spills !== spills || q.rightHigher !== (p > 0 && !spills) || q.leftHigher !== p < 0) wrong.push(`${where}: durum`);
      seen.spills += Number(spills);
      seen.unreadable += Number(!spills && !readable);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(seen).toEqual({ spills: 248, unreadable: 419 });
  });

  it('sıvının içindeki okuma, yüksekliği verilen yerde: soldaki yüzeyde gazınki, dipte en büyüğü', () => {
    const state: ManometerParams = { p: 2, fluid: 'water', tilt: 90 };
    expect(readingAt(state, 98.063)).toBeCloseTo(2, 3);
    expect(readingAt(state, 301.937)).toBeCloseTo(0, 3);
    expect(readingAt(state, -45)).toBeCloseTo(3.403, 3);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz', () => {
    expect(manometerSim.normalize({ p: 9, fluid: 'oil', tilt: 3 })).toEqual({ p: 3, fluid: 'oil', tilt: 10 });
    expect(manometerSim.normalize({ p: 0.26, tilt: 33 })).toEqual({ p: 0.3, fluid: 'water', tilt: 35 });
    expect(manometerSim.normalize({ p: 'x', fluid: 'süt', tilt: 45 }, { p: -1, fluid: 'mercury', tilt: 90 })).toEqual({ p: -1, fluid: 'mercury', tilt: 45 });
    expect(Object.is(manometerSim.normalize({ p: 0 }).p, 0)).toBe(true);
    expect(parseManometerParams({ p: 4.25 })).toEqual({ p: 4.25, fluid: 'water', tilt: 90 });
    for (const bad of [{ p: 'x' }, { fluid: 'air' }, { tilt: 0 }, { tilt: 100 }] as SimParams[]) expect(() => manometerSim.solve(bad)).toThrow(TypeError);
  });

  it('basınç sözle okunur: yönü ve büyüklüğü, eksi işareti olmadan', () => {
    expect([2, 0, -1.5].map((p) => againstAir(p).replace(/\s/g, ' '))).toEqual(['havanınkinden 2,0 kPa yüksek', 'havanınkiyle aynı', 'havanınkinden 1,5 kPa düşük']);
  });
});
