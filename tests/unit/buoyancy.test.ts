import { describe, expect, it } from 'vitest';
import { BOAT, PATH, TANK, WATERS, buoyantForce, draftOf, solveTank } from '@/lib/physics/buoyancy';
import { BUOYANCY_RANGES, buoyancySim, buoyancyText, parseBuoyancyParams, placeText } from '@/lib/sim/buoyancy.sim';

/**
 * Beklenen değerler elle ya da ikinci bir yoldan gelir: kaldırma iki yatay yüzün basınç farkından, sandalın batışı kesitin
 * şeritlerinin toplamından, suyun düzeyi kaptaki suyun değişmeyen hacminden.
 */
const G = 9.81;
const FLUIDS = [WATERS.fresh, WATERS.sea];
/** Buz, 0 °C'de [kg/m³] */
const ICE = 917;
const steps = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const PATHS = steps(BUOYANCY_RANGES.path);
const VOLUMES = steps(BUOYANCY_RANGES.v);
const DENSITIES = steps(BUOYANCY_RANGES.rho);
const tank = (path: number, v = 3, density = 2700, fluid: number = WATERS.fresh) => solveTank({ volume: v / 1000, density, fluid, path });
const grid = function* (paths = PATHS) {
  for (const fluid of FLUIDS) for (const v of VOLUMES) for (const density of DENSITIES) for (const path of paths) yield { fluid, v, density, path, s: tank(path, v, density, fluid) };
};

describe('kaldırma kuvveti', () => {
  it('kaya: 8,1 kg; sandaldayken 8,1 L, dipteyken 3 L su yerinden olur, su 32 mm alçalır', () => {
    const [before, after] = [tank(0), tank(100)];
    expect(before.mass).toBeCloseTo(8.1, 12);
    expect(before.weight).toBeCloseTo(8.1 * G, 12); // 79,461 N
    expect([before.submerged * 1000, after.submerged * 1000]).toEqual([expect.closeTo(8.1, 9), expect.closeTo(3, 9)]);
    expect(after.buoyancy).toBeCloseTo(29.43, 9);
    expect(after.floor).toBeCloseTo(50.031, 9);
    // (8,1 − 3) L, 0,16 m² tabana yayılır.
    expect((before.level - after.level) * 1000).toBeCloseTo(31.875, 9);
    expect([after.holder, after.sinks, after.rope]).toEqual(['free', true, 0]);
  });

  it('su düzeyinin eşiği: 2000 kg/m³’te 19 mm, 1500’de 9 mm iner; sudan yoğun olmayan cisimde hiç değişmez', () => {
    const drop = (density: number) => (tank(0, 3, density).level - tank(100, 3, density).level) * 1000;
    expect(drop(2000)).toBeCloseTo(18.75, 9);
    expect(drop(1500)).toBeCloseTo(9.375, 9);
    for (const density of [200, 600, 1000]) expect(drop(density), String(density)).toBe(0);
    // Yüzen cisim iki yerde de ağırlığı kadar suyun yerini alır.
    for (const { s, density, fluid } of grid([0, 100])) if (density <= fluid && s.submerged !== s.inBoat) throw new Error(`${density} ${fluid}`);
  });

  it('kaldırma, alt ve üst yüzün basınç farkıdır; derinlik farkı değiştirmez', () => {
    const wrong: string[] = [];
    for (const { fluid, v, density, path, s } of grid(PATHS.filter((path) => path > PATH.load))) {
      // Yatay iki yüzün alanı: cismin kenarı × kabın kenarı. Su yüzeyinin üstünde kalan yüzü su itmez.
      const face = s.side * TANK.side;
      const pressure = (height: number) => fluid * G * Math.max(0, s.level - height);
      const push = (pressure(s.bottom) - pressure(s.bottom + s.side)) * face;
      if (Math.abs(push - s.buoyancy) > 1e-9) wrong.push(`${fluid} ${v} ${density} ${path}: ${push} ${s.buoyancy}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Tam battıktan sonra: iki yüzün basıncı da büyür, farkları büyümez.
    const deeper = [85, 90, 95, 99].map((path) => tank(path));
    expect(new Set(deeper.map((s) => s.buoyancy)).size).toBe(1);
    const topPressure = deeper.map((s) => 1000 * G * (s.level - s.bottom - s.side));
    expect(topPressure).toEqual([...topPressure].sort((a, b) => a - b));
    expect(topPressure[3]! - topPressure[0]!).toBeGreaterThan(400);
  });

  it('yolun her yerinde kuvvetler dengededir; kaldırma batan hacim kadar suyun ağırlığıdır ve ağırlığı aşmaz', () => {
    const wrong: string[] = [];
    for (const { fluid, v, density, path, s } of grid()) {
      const where = `${fluid} ${v} ${density} ${path}`;
      if (Math.abs(s.buoyancy + s.rope + s.floor - density * (v / 1000) * G) > 1e-9) wrong.push(`${where}: denge`);
      if (Math.abs(s.buoyancy - (fluid * G * s.submerged)) > 1e-9 || s.submerged !== s.boatShare + s.bodyShare) wrong.push(`${where}: Arşimet`);
      if (s.rope < 0 || s.floor < 0 || s.submerged > s.inBoat + 1e-15 || s.bodyShare > v / 1000 + 1e-15) wrong.push(`${where}: sınır`);
      if (s.level > s.start + 1e-12) wrong.push(`${where}: su başladığı düzeyi aştı`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(buoyantForce(1025, 0.002)).toBeCloseTo(20.11, 2);
  });

  it('kaptaki suyun hacmi hiç değişmez: ıslak kesitten sandalın ve cismin batan kesiti çıkınca hep aynı su kalır', () => {
    /** Sandalın su altında kalan kesiti [m²], ince yatay şeritlerle */
    const hullArea = (draft: number) => {
      const n = 4000;
      let sum = 0;
      for (let i = 0; i < n; i++) sum += (BOAT.bottom + 2 * BOAT.flare * ((i + 0.5) / n) * draft) * (draft / n);
      return sum;
    };
    for (const [v, density] of [[3, 2700], [4, 3000], [1, 200], [2.5, 1000]] as const) {
      const waters = [0, 6, 15, 40, 70, 90, 100].map((path) => {
        const s = tank(path, v, density);
        const body = Math.max(0, Math.min(s.side, s.level - s.bottom)) * s.side;
        // Sandaldaki cisim kuru teknenin içindedir: su yüzeyinin altında dursa da suyun yerini kendisi almaz.
        return s.level * TANK.side - hullArea(s.level - s.hull.bottom) - (s.holder === 'boat' ? 0 : body);
      });
      for (const water of waters) expect(water, `${v} ${density}`).toBeCloseTo(waters[0]!, 8);
    }
    expect(draftOf(BOAT.mass / 1000)).toBeCloseTo(0.01847, 5);
  });

  it('batan oran yoğunlukların oranıdır; buz tatlı suda 0,917, denizde 0,895', () => {
    const share = (density: number, fluid: number) => tank(100, 2, density, fluid).bodyShare / 0.002;
    expect(share(600, 1000)).toBeCloseTo(0.6, 12);
    expect(share(ICE, 1000)).toBeCloseTo(0.917, 12);
    expect(share(ICE, 1025)).toBeCloseTo(0.8946, 4);
    expect(share(1000, 1000)).toBe(1);
    // Aynı cisim denizde az, tatlı suda çok batar.
    expect(share(900, 1025)).toBeLessThan(share(900, 1000));
  });

  it('cisim vinçteyken hiçbir şeye değmez: teknenin kenarını aşar, tabana yalnızca yolun sonunda oturur', () => {
    const wrong: string[] = [];
    for (const { v, density, path, s } of grid()) {
      const where = `${v} ${density} ${path}`;
      const rim = s.hull.bottom + BOAT.height;
      if (s.level > rim - 0.0199) wrong.push(`${where}: su tekneye giriyor`);
      if (s.hull.bottom < 0.05) wrong.push(`${where}: tekne tabana değiyor`);
      if (path >= PATH.lift && path <= PATH.over && s.bottom < rim + 0.009) wrong.push(`${where}: cisim teknenin kenarına değiyor`);
      if (path < PATH.end && s.bottom < 0.001) wrong.push(`${where}: erken dipte`);
      if (path === PATH.end && s.sinks !== (s.bottom === 0)) wrong.push(`${where}: son yer`);
      if (s.level < s.side && path === PATH.end) wrong.push(`${where}: dipteki cisim suyun dışında`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    // Yolun bir adımında ne cisim sıçrar ne su: gösteri akıcıdır.
    const jump = PATHS.slice(1).map((path) => Math.max(Math.abs(tank(path).level - tank(path - 1).level), Math.abs(tank(path).bottom - tank(path - 1).bottom)));
    expect(Math.max(...jump)).toBeLessThan(0.015);
  });

  it('anlamsız girdi hata verir', () => {
    for (const input of [{ volume: 0 }, { density: -1 }, { fluid: Number.NaN }, { path: -1 }, { path: 101 }]) {
      expect(() => solveTank({ volume: 0.003, density: 2700, fluid: 1000, path: 0, ...input })).toThrow(RangeError);
    }
  });
});

describe('simülasyon tanımı', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('açılışta kaya sandaldadır; aralıklar ve adımlar', () => {
    expect(buoyancySim.defaults()).toEqual({ path: 0, v: 3, rho: 2700, water: 'fresh' });
    expect(BUOYANCY_RANGES).toEqual({ path: { min: 0, max: 100, step: 1 }, v: { min: 1, max: 4, step: 0.5 }, rho: { min: 200, max: 3000, step: 100 } });
    expect(() => buoyancySim.range('water', {})).toThrow(/sayısal/);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve verileni kırpmaz', () => {
    expect(buoyancySim.normalize({ path: 104, v: 2.2, rho: 2749, water: 'cıva' })).toEqual({ path: 100, v: 2, rho: 2700, water: 'fresh' });
    expect(buoyancySim.normalize({ rho: Number.NaN, water: 'sea' }, { path: 50, v: 4, rho: 900, water: 'fresh' })).toEqual({ path: 50, v: 4, rho: 900, water: 'sea' });
    expect(parseBuoyancyParams({ rho: 917 }).rho).toBe(917);
    expect(() => parseBuoyancyParams({ v: '3' })).toThrow(TypeError);
    expect(() => parseBuoyancyParams({ water: 'oil' })).toThrow(/bilinmeyen su/);
  });

  it('bayraklar: ipte tam batık olan ile dipte olan ayrılır; batan oranın sandalda okuması yoktur', () => {
    const at = (path: number, rho = 2700) => buoyancySim.solve({ path, rho });
    expect([80, 81, 99, 100].map((path) => at(path).hanging)).toEqual([false, true, true, false]);
    expect([at(100).sunk, at(100, 1000).sunk, at(99).sunk, at(99).released]).toEqual([true, false, false, false]);
    // Sudan yoğun olmayan cisim ipteyken hiçbir yerde tam batmaz.
    expect(PATHS.some((path) => at(path, 1000).hanging)).toBe(false);
    expect(buoyancyText(at(0), 'ratio')).toBe('—');
    expect([plain(buoyancyText(at(100), 'ratio')), plain(buoyancyText(at(100, 600), 'ratio'))]).toEqual(['1,00', '0,60']);
    // Yarısı tam 0,5'tir: kayan nokta artığı görevin eşiğini oynatmaz.
    for (const v of VOLUMES) expect(buoyancySim.solve({ path: 90, rho: 2000, v }).liftRatio).toBe(0.5);
  });

  it('okumalar elle hesaplanan metinlerdir', () => {
    const q = buoyancySim.solve({ path: 100 });
    const say = (id: string) => plain(buoyancyText(q, id));
    expect(['mass', 'weight', 'submerged', 'buoyancy', 'rest', 'drop', 'inBoat', 'inWater', 'fluid'].map(say)).toEqual(['8,1 kg', '79,5 N', '3 L', '29,4 N', '50,0 N', '32 mm', '8,1 L', '3 L', '1000 kg/m³']);
    const sea = buoyancySim.solve({ path: 100, rho: 900, water: 'sea' });
    expect(['submerged', 'ratio', 'rest', 'drop', 'fluid'].map((id) => plain(buoyancyText(sea, id)))).toEqual(['2,63 L', '0,88', '0,0 N', '0 mm', '1025 kg/m³']);
  });

  it('yol sözle okunur', () => {
    expect([0, 1, 15, 16, 60, 61, 99, 100].map(placeText)).toEqual([
      'cisim sandalda',
      'cisim sandalda, ip geriliyor',
      'cisim sandalda, ip geriliyor',
      'cisim ipte, suyun dışında',
      'cisim ipte, suyun dışında',
      'cisim ipte, suya iniyor',
      'cisim ipte, suya iniyor',
      'cisim suya bırakılmış',
    ]);
  });
});
