import { describe, expect, it } from 'vitest';
import steam from '@/data/steam-table.json' with { type: 'json' };
import { G, P_ATM } from '@/lib/physics/constants';
import { FLUIDS } from '@/lib/physics/fluids';
import { solveSuction, vaporPressure } from '@/lib/physics/npsh';
import { NPSH_RANGES, PUMP, npshSim, npshText, parseNpshParams, pumpPlace, regionOf } from '@/lib/sim/npsh.sim';
import type { SimParams } from '@/lib/sim/types';

const TEMPS = Array.from({ length: 86 }, (_, i) => 10 + i);
const HEIGHTS = Array.from({ length: 25 }, (_, i) => -4 + i / 2);
const solve = (temperature: number, height: number, extra: Partial<Parameters<typeof solveSuction>[0]> = {}) =>
  solveSuction({ temperature, height, loss: 1, required: 3, ...extra });
/** Sayfanın yazdığı basamak */
const two = (value: number) => Number(value.toFixed(2));

describe('suyun buhar basıncı', () => {
  it("IAPWS-IF97'nin yayımladığı üç denetim değerini verir", () => {
    // 300, 500 ve 600 K; MPa
    for (const [kelvin, mpa] of [[300, 0.353658941e-2], [500, 0.263889776e1], [600, 0.123443146e2]] as const) {
      expect(Math.abs(vaporPressure(kelvin - 273.15) / 1e6 / mpa - 1), String(kelvin)).toBeLessThan(1e-8);
    }
  });

  it('depodaki buhar tablosuyla en çok %0,003 ayrılır ve sitenin 20 °C değeriyle aynıdır', () => {
    const rows = steam.saturation.filter(([, t]) => t! < 350);
    expect(rows.length).toBeGreaterThan(30);
    const worst = Math.max(...rows.map(([kpa, t]) => Math.abs(vaporPressure(t!) / 1000 / kpa! - 1)));
    expect(worst).toBeLessThan(3e-5);
    expect(Math.round(vaporPressure(20))).toBe(FLUIDS.water.vaporPressure);
  });

  it('sıcaklıkla hep ve gittikçe hızlı büyür; aralığın dışı hata verir', () => {
    const values = TEMPS.map(vaporPressure);
    const steps = values.slice(1).map((value, i) => value - values[i]!);
    expect(steps.every((step) => step > 0)).toBe(true);
    expect(steps.slice(1).every((step, i) => step > steps[i]!)).toBe(true);
    for (const bad of [-1, 374, Number.NaN]) expect(() => vaporPressure(bad)).toThrow(RangeError);
  });
});

describe('emme hattı', () => {
  it('20, 60, 80 ve 90 °C elle: kayıpsız sınır ve kavitasyonsuz en büyük yükseklik', () => {
    // (101 325 − p_v)/(1000 × 9,81); p_v sırasıyla 2339, 19 946, 47 415 ve 70 182 Pa
    const rows = [20, 60, 80, 90].map((t) => [two(solve(t, 0).limit), two(solve(t, 0).highest)]);
    expect(rows).toEqual([[10.09, 6.09], [8.3, 4.3], [5.5, 1.5], [3.17, -0.83]]);
    const [pv20, pv90] = [2339.2, 70182.4];
    expect(solve(20, 4).available).toBeCloseTo((101325 - pv20) / 9810 - 4 - 1, 4);
    expect(solve(90, 4).available).toBeCloseTo((101325 - pv90) / 9810 - 4 - 1, 4);
    expect(two(solve(20, 0).airHead)).toBe(10.33);
  });

  it('ikinci yol: girişteki basınç borudan adım adım bulunur; hız yükü sonucu değiştirmez', () => {
    for (const [t, z] of [[20, 4], [70, 2], [95, -4], [45, 8]] as const) {
      for (const speed of [0, 1.5, 3]) {
        // Yüzeyden girişe: önce hızlanma, sonra borunun binde biri kadar tırmanış ve kayıp
        let p = P_ATM - 500 * speed ** 2;
        for (let i = 0; i < 1000; i++) p -= 1000 * G * ((z + 1) / 1000);
        const r = solve(t, z);
        expect((p + 500 * speed ** 2 - vaporPressure(t)) / (1000 * G), `${t} ${z} ${speed}`).toBeCloseTo(r.available, 9);
        expect((p + 500 * speed ** 2) / (1000 * G)).toBeCloseTo(r.inletHead, 9);
      }
    }
  });

  it('sıcaklık, yükseklik ve kayıp arttıkça eldeki NPSH azalır; hava basıncı arttıkça artar', () => {
    const wrong: string[] = [];
    for (const t of TEMPS.slice(1)) for (const z of HEIGHTS) {
      const here = solve(t, z).available;
      if (!(here < solve(t - 1, z).available)) wrong.push(`T ${t} ${z}`);
      if (!(here < solve(t, z - 0.5).available)) wrong.push(`z ${t} ${z}`);
      if (!(here < solve(t, z, { loss: 0.5 }).available)) wrong.push(`kayıp ${t} ${z}`);
      if (!(here > solve(t, z, { atmosphere: 90000 }).available)) wrong.push(`hava ${t} ${z}`);
    }
    expect(wrong).toEqual([]);
  });

  it('bölge, tablonun yazdığı basamakla kararlaştırılır: 2,995 "3,00 m"dir ve sağlamdır, −0,005 "0,00 m"dir', () => {
    expect(solve(80, 1.5).available).toBeLessThan(3);
    expect(solve(80, 4.5).available).toBeLessThan(0);
    expect([solve(80, 1.5), solve(80, 2), solve(80, 4.5), solve(80, 5)].map((r) => r.region)).toEqual(['sound', 'cavitating', 'cavitating', 'starved']);
    // Bütün ızgara: yazılan sayı ile bölge hiçbir durumda çelişmez.
    const wrong: string[] = [];
    const seen = { sound: 0, cavitating: 0, starved: 0 };
    for (const t of TEMPS) for (const z of HEIGHTS) {
      const r = solve(t, z);
      seen[r.region]++;
      const shown = two(r.available) + 0;
      if (r.region !== (shown < 0 ? 'starved' : shown < 3 ? 'cavitating' : 'sound')) wrong.push(`${t} ${z}: ${shown} ${r.region}`);
      // Sağlam durumda vadinin dibi de buhar basıncı düzeyinden küçük yazılmaz.
      if (r.region === 'sound' && two(r.inletHead - 3) < two(r.vaporHead)) wrong.push(`${t} ${z}: vadinin dibi`);
    }
    expect(wrong).toEqual([]);
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(200);
  });

  it('su boruda kaynıyorsa kaynama yeri: oradaki yük buhar basıncınınkidir; öbür bölgelerde yer yoktur', () => {
    // 90 °C, 4 m: 10,33 m'den 5,33 m'ye inen çizgi 7,15 m'yi borunun %63'ünde keser.
    expect(solve(90, 4).boilsAt).toBeCloseTo(0.635, 3);
    for (const t of TEMPS) for (const z of HEIGHTS) {
      const r = solve(t, z);
      if (r.region !== 'starved') {
        if (r.boilsAt !== null) throw new Error(`${t} ${z}: kaynama yeri olmamalı`);
        continue;
      }
      const head = r.airHead - r.boilsAt! * (z + 1);
      if (!(r.boilsAt! > 0 && r.boilsAt! < 1) || Math.abs(head - r.vaporHead) > 1e-9) throw new Error(`${t} ${z}: ${r.boilsAt}`);
    }
  });

  it('anlamsız girdi hata verir', () => {
    for (const bad of [{ loss: -1 }, { required: -1 }, { density: 0 }, { atmosphere: 0 }]) expect(() => solve(20, 4, bad)).toThrow(RangeError);
    expect(() => solve(20, Infinity)).toThrow(RangeError);
  });
});

describe('NPSH simülasyonu', () => {
  it('açılış, gösteri sonu ve sabitler', () => {
    expect(PUMP).toEqual({ loss: 1, required: 3 });
    expect(npshSim.defaults()).toEqual({ t: 20, z: 4 });
    const text = (params: SimParams, ...ids: string[]) => ids.map((id) => npshText(npshSim.solve(params), id).replace(/\s/g, ' '));
    const ids = ['pv', 'limit', 'npsha', 'npshr', 'margin', 'highest', 'inlet', 'vaporHead'];
    expect(text({}, ...ids)).toEqual(['2,3 kPa', '10,09 m', '5,09 m', '3,00 m', '2,09 m', '6,09 m', '52,3 kPa', '0,24 m']);
    // 90 °C: su pompaya varmadan kaynar; eldeki NPSH ve pay yazılmaz.
    expect(text({ t: 90 }, ...ids)).toEqual(['70,2 kPa', '3,17 m', '—', '3,00 m', '—', '−0,83 m', '52,3 kPa', '7,15 m']);
    expect(['sound', 'cavitating', 'starved'].map((id) => npshSim.solve({ t: 90 })[id])).toEqual([false, false, true]);
    expect([regionOf(npshSim.solve({})), regionOf(npshSim.solve({ z: 8 })), regionOf(npshSim.solve({ t: 90 }))]).toEqual(['sound', 'cavitating', 'starved']);
  });

  it('tablodaki çıkarma her durumda ekranda tutar: fark − z − kayıp = eldeki NPSH, eldeki − gerekli = pay', () => {
    const wrong: string[] = [];
    const number = (text: string) => Math.round(Number(text.split('\u202f')[0]!.replace('−', '-').replace(',', '.')) * 100);
    for (const t of TEMPS) for (const z of HEIGHTS) {
      const q = npshSim.solve({ t, z });
      if (q.starved) continue;
      const [limit, height, loss, available, required, margin] = ['limit', 'z', 'loss', 'npsha', 'npshr', 'margin'].map((id) => number(npshText(q, id))) as [number, number, number, number, number, number];
      if (limit - height - loss !== available || available - required !== margin) wrong.push(`${t} ${z}: ${[limit, height, loss, available, required, margin].join(' ')}`);
    }
    expect(wrong).toEqual([]);
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; solve kırpmaz', () => {
    expect(NPSH_RANGES).toEqual({ t: { min: 10, max: 95, step: 1 }, z: { min: -4, max: 8, step: 0.5 } });
    expect(npshSim.normalize({ t: 200, z: -9 })).toEqual({ t: 95, z: -4 });
    expect(npshSim.normalize({ t: 41.4, z: 2.3 })).toEqual({ t: 41, z: 2.5 });
    expect(npshSim.normalize({ t: 'x', z: 1 }, { t: 60, z: 4 })).toEqual({ t: 60, z: 1 });
    expect(Object.is(npshSim.normalize({ z: 0 }).z, 0)).toBe(true);
    expect(parseNpshParams({ z: 12.25 })).toEqual({ t: 20, z: 12.25 });
    for (const bad of [{ t: 'x' }, { z: Number.NaN }] as SimParams[]) expect(() => npshSim.solve(bad)).toThrow(TypeError);
  });

  it('eksi yükseklik sözle okunur', () => {
    const plain = (z: number) => pumpPlace(z).replace(/\s/g, ' ');
    expect([4, 0, -2.5].map(plain)).toEqual(['su yüzeyinin 4,0 m üstünde', 'su yüzeyi düzeyinde', 'su yüzeyinin 2,5 m altında']);
  });
});
