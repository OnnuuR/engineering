import { describe, expect, it } from 'vitest';
import { LAMINAR_BELOW, TURBULENT_ABOVE, colebrook, frictionFactor, pipeFlow } from '@/lib/physics/moody';
import { EPS_RANGE, PIPE, PIPE_FLUIDS, V_RANGE, flowOf, moodySim, parseMoodyParams, type MoodyParams } from '@/lib/sim/moody.sim';
import type { SimParams } from '@/lib/sim/types';

const steps = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [SPEEDS, ROUGHNESS] = [steps(V_RANGE), steps(EPS_RANGE)];
const water = (v: number, eps: number) => flowOf({ fluid: 'su', v, eps });
const oil = (v: number, eps: number) => flowOf({ fluid: 'yag', v, eps });

describe('Moody diyagramının fiziği', () => {
  it('laminer akışta f = 64/Re: parabolik hız profilinin kesit ortalaması verilen hızı geri verir', () => {
    // İkinci yol: basınç farkından profil kurulur, kesit boyunca sayısal olarak toplanır.
    const { density, viscosity } = PIPE_FLUIDS.yag;
    const radius = PIPE.diameter / 2;
    for (const v of [0.5, 1, 2.7, 4]) {
      const { drop } = oil(v, 0.045);
      const n = 20_000;
      let flow = 0;
      for (let i = 0; i < n; i++) {
        const r = ((i + 0.5) / n) * radius;
        flow += (drop / (4 * density * viscosity * PIPE.length)) * (radius ** 2 - r ** 2) * 2 * Math.PI * r * (radius / n);
      }
      expect(flow / (Math.PI * radius ** 2)).toBeCloseTo(v, 6);
    }
  });

  it('türbülanslı f, Colebrook bağıntısında yerine konunca iki yanı eşitler; Haaland formülünden en çok %1,42 ayrılır', () => {
    let worst = 0;
    for (const v of SPEEDS)
      for (const eps of ROUGHNESS) {
        const [re, k] = [v * 50_000, eps / 50];
        const { f, re: found } = water(v, eps);
        expect(found).toBeCloseTo(re, 6);
        const right = -2 * Math.log10(k / 3.7 + 2.51 / (re * Math.sqrt(f)));
        if (Math.abs(right * Math.sqrt(f) - 1) > 1e-9) throw new Error(`V ${v}, ε ${eps}: iki yan eşit değil`);
        const haaland = (-1.8 * Math.log10((k / 3.7) ** 1.11 + 6.9 / re)) ** -2;
        worst = Math.max(worst, Math.abs(haaland / f - 1));
      }
    expect(worst).toBeGreaterThan(0.014);
    expect(worst).toBeLessThan(0.0143);
  });

  it('uçlarda bilinen bağıntılara varır: pürüzsüz boruda Blasius, çok büyük Re değerinde yalnızca pürüz', () => {
    for (const re of [1e4, 3e4, 1e5]) expect(colebrook(re, 0) / (0.316 / re ** 0.25)).toBeCloseTo(1, 1);
    for (const k of [0.001, 0.005]) expect(colebrook(1e9, k)).toBeCloseTo((-2 * Math.log10(k / 3.7)) ** -2, 6);
  });

  it('Reynolds sınırları: 2300 altı laminer, 4000 üstü türbülanslı, arasında tek bir f yok; ızgara araya düşmez', () => {
    expect([LAMINAR_BELOW, TURBULENT_ABOVE]).toEqual([2300, 4000]);
    expect(frictionFactor(2299, 0.005)).toBe(64 / 2299);
    expect(frictionFactor(4001, 0)).toBeCloseTo(0.0399, 3);
    for (const re of [2300, 3000, 4000]) expect(() => frictionFactor(re, 0.001)).toThrow('geçiş bölgesinde');
    for (const [re, k] of [[0, 0], [NaN, 0], [500, -0.1], [500, NaN]] as const) expect(() => frictionFactor(re, k)).toThrow(RangeError);
    const [oils, waters] = [SPEEDS.map((v) => oil(v, 0)), SPEEDS.map((v) => water(v, 0))];
    expect([Math.min(...oils.map(({ re }) => re)), Math.max(...oils.map(({ re }) => re))].map(Math.round)).toEqual([250, 2000]);
    expect([Math.min(...waters.map(({ re }) => re)), Math.max(...waters.map(({ re }) => re))].map(Math.round)).toEqual([25_000, 200_000]);
    expect(oils.some(({ turbulent }) => turbulent)).toBe(false);
    expect(waters.every(({ turbulent }) => turbulent)).toBe(true);
  });

  it('elle hesap: yük kaybı ve basınç farkı f·(L/D)·V²/(2g) ile çıkar', () => {
    // Yağ, 1 m/s: Re = 1 · 0,05/10⁻⁴ = 500; f = 64/500 = 0,128; Δp = 0,128 · 200 · 900 · 1²/2 = 11.520 Pa.
    expect(oil(1, 0.045)).toMatchObject({ f: 0.128, sublayer: Infinity });
    expect(oil(1, 0.045).drop).toBeCloseTo(11_520, 6);
    expect(oil(2, 0.045).drop).toBeCloseTo(23_040, 6);
    expect(oil(4, 0.045).drop).toBeCloseTo(46_080, 6);
    expect(oil(1, 0.045).head).toBeCloseTo((0.128 * 200) / 19.62, 9);
    const rows = [
      [1, 0.045, 0.0237, 2.4], [2, 0, 0.018, 7.2], [2, 0.045, 0.0218, 8.7], [2, 0.26, 0.0316, 12.7],
    ] as const;
    for (const [v, eps, f, kpa] of rows) {
      expect(water(v, eps).f, `${v} m/s, ${eps} mm`).toBeCloseTo(f, 4);
      expect(water(v, eps).drop / 1000, `${v} m/s, ${eps} mm`).toBeCloseTo((f * 200 * v * v) / 2, 1);
      expect(water(v, eps).drop / 1000).toBeCloseTo(kpa, 1);
    }
  });

  it('hız iki katına çıkınca kayıp laminer akışta tam 2, suda 3,4-3,95 katına çıkar', () => {
    const ratios = SPEEDS.filter((v) => v <= 2).flatMap((v) => ROUGHNESS.map((eps) => water(2 * v, eps).drop / water(v, eps).drop));
    expect(Math.min(...ratios)).toBeCloseTo(3.41, 2);
    expect(Math.max(...ratios)).toBeCloseTo(3.95, 2);
    for (const v of SPEEDS.filter((speed) => speed <= 2)) expect(oil(2 * v, 0.1).drop / oil(v, 0.1).drop).toBeCloseTo(2, 9);
  });

  it('pürüz 0,045 mm’den 0,26 mm’ye çıkınca kayıp yağda aynı kalır, suda 1,28-1,51 katına çıkar', () => {
    for (const v of SPEEDS) expect(oil(v, 0.26).drop).toBe(oil(v, 0.045).drop);
    const rust = (v: number) => water(v, 0.26).drop / water(v, 0.045).drop;
    expect([0.5, 1, 4].map((v) => rust(v).toFixed(2))).toEqual(['1.28', '1.37', '1.51']);
    for (const [i, v] of SPEEDS.entries()) if (i > 0) expect(rust(v)).toBeGreaterThan(rust(SPEEDS[i - 1]!));
  });

  it('suda f hızla azalır, pürüzle artar; viskoz alt tabaka hızla incelir ve 0,02-0,18 mm arasındadır', () => {
    const wrong: string[] = [];
    let [thin, thick] = [Infinity, 0];
    for (const [i, v] of SPEEDS.entries())
      for (const [k, eps] of ROUGHNESS.entries()) {
        const now = water(v, eps);
        thin = Math.min(thin, now.sublayer * 1000);
        thick = Math.max(thick, now.sublayer * 1000);
        if (i > 0 && (now.f >= water(SPEEDS[i - 1]!, eps).f || now.sublayer >= water(SPEEDS[i - 1]!, eps).sublayer)) wrong.push(`V ${v}, ε ${eps}`);
        if (k > 0 && now.f <= water(v, ROUGHNESS[k - 1]!).f) wrong.push(`ε ${eps}, V ${v}`);
      }
    expect(wrong).toEqual([]);
    expect([thin, thick].map((value) => value.toFixed(2))).toEqual(['0.02', '0.18']);
    // Elle: 1 m/s, 0,045 mm: u* = √(0,0237/8) = 0,0544 m/s; 5 · 10⁻⁶/0,0544 = 0,092 mm.
    expect(water(1, 0.045).sublayer * 1000).toBeCloseTo(0.0918, 4);
    // Tam örtülü pürüz etkisiz değildir: f pürüzsüz borununkinden dörtte bir büyük olabilir.
    const covered = SPEEDS.flatMap((v) => ROUGHNESS.filter((eps) => eps / 1000 <= water(v, eps).sublayer).map((eps) => water(v, eps).f / water(v, 0).f));
    expect(Math.max(...covered)).toBeCloseTo(1.26, 2);
  });

  it('aynı debide çap iki katına çıkınca kayıp laminer akışta 1/16’ya, suda yaklaşık 1/31’e iner', () => {
    const loss = (fluid: 'su' | 'yag', diameter: number, v: number) => pipeFlow(v, PIPE_FLUIDS[fluid], { diameter, length: 10, roughness: 45e-6 }).drop;
    expect(loss('yag', 0.05, 2) / loss('yag', 0.1, 0.5)).toBeCloseTo(16, 9);
    expect(loss('su', 0.05, 2) / loss('su', 0.1, 0.5)).toBeCloseTo(31.2, 1);
  });
});

describe('moody tanımı', () => {
  const start = moodySim.normalize({});
  const move = (patch: SimParams, from: SimParams) => moodySim.normalize(patch, from);

  it('açılış: yağ, 1 m/s, 0,045 mm; büyüklükler ekranın birimindedir', () => {
    expect(start).toEqual({ fluid: 'yag', v: 1, eps: 0.045 });
    const q = moodySim.solve(start);
    expect(q).toMatchObject({ diameter: 50, length: 10, v: 1, eps: 0.045, f: 0.128, sublayer: Infinity, turbulent: false });
    expect([q.re, q.dp, q.head, q.relRough].map(Number).map((value) => Number(value.toPrecision(4)))).toEqual([500, 11.52, 1.305, 0.0009]);
    expect(moodySim.solve({ fluid: 'su', v: 1, eps: 0.045 })).toMatchObject({ turbulent: true });
  });

  it('normalize aralığa ve adıma oturtur, bozuk değeri önceki değerle onarır; akışkan değişince hız ve pürüz kalır', () => {
    expect(moodySim.normalize({ fluid: 'hava', v: 99, eps: -1 } as SimParams)).toEqual({ fluid: 'yag', v: 4, eps: 0 });
    expect(move({ v: 1.234 }, start).v).toBe(1.2);
    expect(move({ eps: 0.0463 }, start).eps).toBe(0.045);
    expect(move({ v: NaN, eps: 'x' } as SimParams, { fluid: 'su', v: 2.7, eps: 0.26 })).toEqual({ fluid: 'su', v: 2.7, eps: 0.26 });
    expect(move({ fluid: 'su' }, { fluid: 'yag', v: 3.3, eps: 0.2 })).toEqual({ fluid: 'su', v: 3.3, eps: 0.2 });
    for (const v of SPEEDS) expect(move({ v }, start).v).toBe(v);
    for (const eps of ROUGHNESS) expect(move({ eps }, start).eps).toBe(eps);
  });

  it('hesap yolu kırpmaz; anlamsız değer ve geçiş bölgesi hata verir', () => {
    expect(parseMoodyParams({ v: 7 }).v).toBe(7);
    for (const params of [{ fluid: 'x' }, { v: 0 }, { v: '1' }, { eps: -0.1 }, { eps: 25 }] as unknown as SimParams[]) expect(() => moodySim.solve(params)).toThrow(TypeError);
    expect(() => moodySim.solve({ fluid: 'yag', v: 6 } satisfies Partial<MoodyParams>)).toThrow('geçiş bölgesinde');
    expect(() => moodySim.range('fluid', start)).toThrow('sayısal bir parametre değil');
  });
});
