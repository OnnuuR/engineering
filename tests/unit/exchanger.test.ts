import { describe, expect, it } from 'vitest';
import { effectiveness, logMean, solveExchanger, temperaturesAlong, transferUnits, type Arrangement, type Exchanger } from '@/lib/physics/exchanger';
import { formatById } from '@/lib/sim/display';
import { exchangerOf, exchangerSim, parseExchangerParams, type ExchangerParams } from '@/lib/sim/exchanger.sim';
import type { SimParams } from '@/lib/sim/types';

const KINDS: readonly Arrangement[] = ['parallel', 'counter'];
const AREAS = Array.from({ length: 15 }, (_, i) => (2 + i) / 10);
const FLOWS = Array.from({ length: 16 }, (_, i) => (5 + i) / 100);
const GRID: ExchangerParams[] = AREAS.flatMap((area) => FLOWS.map((cold) => ({ area, cold })));
const plain = (text: string) => text.replace(/\s/g, ' ');
const solve = (p: SimParams) => exchangerSim.solve(p) as Record<string, number>;

/**
 * İkinci yol: iki akımın enerji dengesi küçük alan parçalarında adım adım çözülür (dördüncü mertebe Runge-Kutta); ε, NTU ve
 * logaritma kullanılmaz. Ters akışta soğuk suyun çıkışı ikiye bölmeyle aranır: öbür uçta giriş sıcaklığını tutturmalıdır.
 */
function march(kind: Arrangement, x: Exchanger, steps = 400): { hotOut: number; coldOut: number; heat: number } {
  const sign = kind === 'parallel' ? 1 : -1;
  const da = x.area / steps;
  const slope = (hot: number, cold: number) => [(-x.u * (hot - cold)) / x.hotRate, (sign * x.u * (hot - cold)) / x.coldRate] as const;
  const run = (coldStart: number) => {
    let [hot, cold, heat] = [x.hotIn, coldStart, 0];
    for (let i = 0; i < steps; i++) {
      const a = slope(hot, cold);
      const b = slope(hot + (da / 2) * a[0], cold + (da / 2) * a[1]);
      const c = slope(hot + (da / 2) * b[0], cold + (da / 2) * b[1]);
      const d = slope(hot + da * c[0], cold + da * c[1]);
      const next = hot + (da / 6) * (a[0] + 2 * b[0] + 2 * c[0] + d[0]);
      cold += (da / 6) * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
      heat += x.hotRate * (hot - next);
      hot = next;
    }
    return { hot, cold, heat };
  };
  if (kind === 'parallel') {
    const end = run(x.coldIn);
    return { hotOut: end.hot, coldOut: end.cold, heat: end.heat };
  }
  let [low, high] = [x.coldIn, x.hotIn];
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2;
    if (run(middle).cold < x.coldIn) low = middle;
    else high = middle;
  }
  const end = run(low);
  return { hotOut: end.hot, coldOut: low, heat: end.heat };
}

describe('iki akımlı ısı değiştirici', () => {
  it('ε-NTU çıkışları, enerji dengesini adım adım çözen hesapla aynıdır', () => {
    for (const p of GRID.filter(({ area, cold }) => Math.round(area * 10) % 4 === 0 && Math.round(cold * 100) % 5 === 0))
      for (const kind of KINDS) {
        const x = exchangerOf(p);
        const [found, expected] = [solveExchanger(kind, x), march(kind, x)];
        for (const id of ['hotOut', 'coldOut', 'heat'] as const) expect(Math.abs(found[id] / expected[id] - 1), `${kind} ${JSON.stringify(p)} ${id}`).toBeLessThan(1e-6);
      }
  });

  it('bütün ızgarada Q = U·A·ΔT_lm; sıcak suyun verdiği ısı soğuk suyun aldığıdır ve Q_max aşılmaz', () => {
    const wrong: string[] = [];
    for (const p of GRID)
      for (const kind of KINDS) {
        const x = exchangerOf(p);
        const { heat, hotOut, coldOut, ends } = solveExchanger(kind, x);
        const close = (a: number, b: number) => Math.abs(a - b) < 1e-9 * Math.abs(b);
        if (!close(x.u * x.area * logMean(...ends), heat)) wrong.push(`LMTD ${kind} ${JSON.stringify(p)}`);
        if (!close(418 * (80 - hotOut), heat) || !close(4180 * p.cold * (coldOut - 20), heat)) wrong.push(`denge ${kind} ${JSON.stringify(p)}`);
        if (!(heat > 0 && heat < 60 * Math.min(418, 4180 * p.cold))) wrong.push(`sınır ${kind} ${JSON.stringify(p)}`);
        // Uç farkları: aynı yönlüde girişler aynı uçta, ters akışta soğuk çıkış sıcak girişin karşısında.
        const pairs = kind === 'parallel' ? [60, hotOut - coldOut] : [80 - coldOut, hotOut - 20];
        if (ends.some((end, i) => !close(end, pairs[i]!))) wrong.push(`uçlar ${kind} ${JSON.stringify(p)}`);
      }
    expect(wrong).toEqual([]);
  });

  it('yol boyunca sıcak akım hep üsttedir; iki şeridin arası × U, geçen ısıdır; uçlar giriş ve çıkış sıcaklıklarıdır', () => {
    const wrong: string[] = [];
    for (const p of GRID)
      for (const kind of KINDS) {
        const x = exchangerOf(p);
        const { heat, hotOut, coldOut } = solveExchanger(kind, x);
        const at = temperaturesAlong(kind, x);
        const n = 200;
        const nodes = Array.from({ length: n + 1 }, (_, i) => at((i / n) * p.area));
        // Simpson
        const between = nodes.reduce((sum, { hot, cold }, i) => sum + (hot - cold) * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2), 0) * (p.area / n / 3);
        if (Math.abs((x.u * between) / heat - 1) > 1e-6) wrong.push(`alan ${kind} ${JSON.stringify(p)}`);
        if (nodes.some(({ hot, cold }) => !(hot > cold))) wrong.push(`sıra ${kind} ${JSON.stringify(p)}`);
        const [first, last] = [nodes[0]!, nodes[n]!];
        const ends = kind === 'parallel' ? [first.hot, first.cold, last.hot, last.cold] : [first.hot, last.cold, last.hot, first.cold];
        [80, 20, hotOut, coldOut].forEach((value, i) => Math.abs(ends[i]! - value) > 1e-9 && wrong.push(`uç ${i} ${kind} ${JSON.stringify(p)}`));
      }
    expect(wrong).toEqual([]);
  });

  it('ters akış hep daha çok ısı geçirir; soğuk çıkış sıcak çıkışı yalnızca ters akışta aşar (240 durumun 192\'si)', () => {
    const rows = GRID.map((p) => KINDS.map((kind) => solveExchanger(kind, exchangerOf(p))) as [ReturnType<typeof solveExchanger>, ReturnType<typeof solveExchanger>]);
    const gains = rows.map(([par, ctr]) => ctr.heat / par.heat);
    expect([Math.min(...gains).toFixed(2), Math.max(...gains).toFixed(2)]).toEqual(['1.03', '1.60']);
    expect([rows.filter(([par]) => par.coldOut > par.hotOut).length, rows.filter(([, ctr]) => ctr.coldOut > ctr.hotOut).length]).toEqual([0, 192]);
  });

  it('fark: aynı yönlüde çıkışa doğru hep azalır; ters akışta uçların oranı hep daha küçüktür, eşit debide fark sabittir', () => {
    for (const p of GRID) {
      const x = exchangerOf(p);
      const [par, ctr] = KINDS.map((kind) => {
        const at = temperaturesAlong(kind, x);
        return Array.from({ length: 21 }, (_, i) => at((i / 20) * p.area)).map(({ hot, cold }) => hot - cold);
      }) as [number[], number[]];
      for (const [i, gap] of par.slice(1).entries()) expect(gap, JSON.stringify(p)).toBeLessThan(par[i]!);
      const spread = (gaps: number[]) => Math.max(...gaps) / Math.min(...gaps);
      expect(spread(ctr), JSON.stringify(p)).toBeLessThan(spread(par));
      if (p.cold === 0.1) for (const gap of ctr) expect(gap).toBeCloseTo(ctr[0]!, 9);
    }
  });

  it('etkenlik formülleri: eşit C\'de NTU/(1 + NTU) ve en çok 1/2; C_r = 0\'da iki düzen birdir; eklenen alan gittikçe az kazandırır', () => {
    expect([1, 2, 3, 4].map((ntu) => effectiveness('counter', ntu, 1).toFixed(2))).toEqual(['0.50', '0.67', '0.75', '0.80']);
    // C_r 1'e yaklaşırken kapalı formül aynı sınıra gider.
    for (const ntu of [0.3, 1, 4]) expect(effectiveness('counter', ntu, 1 - 1e-7)).toBeCloseTo(ntu / (1 + ntu), 6);
    for (const ratio of [0.5, 0.8, 1]) expect(effectiveness('parallel', 50, ratio)).toBeCloseTo(1 / (1 + ratio), 12);
    for (const ntu of [0.2, 1, 5]) for (const kind of KINDS) expect(effectiveness(kind, ntu, 0)).toBeCloseTo(1 - Math.exp(-ntu), 12);
    for (const kind of KINDS)
      for (const ratio of [0, 0.5, 0.9, 1]) {
        const steps = Array.from({ length: 40 }, (_, i) => effectiveness(kind, i * 0.2, ratio));
        const gains = steps.slice(1).map((value, i) => value - steps[i]!);
        for (const [i, gain] of gains.slice(1).entries()) {
          expect(gain).toBeGreaterThan(0);
          expect(gain).toBeLessThan(gains[i]!);
        }
      }
  });

  it('logaritmik ortalama elle: 60 ve 10 °C için 27,9 °C; yarı toplamı aşmaz, eşit farklarda o farktır', () => {
    expect(logMean(60, 10)).toBeCloseTo(50 / Math.log(6), 12);
    expect(logMean(10, 60)).toBeCloseTo(logMean(60, 10), 12);
    expect([logMean(30, 30), logMean(30, 30 + 1e-9)]).toEqual([30, expect.closeTo(30, 8)]);
    // Eşiğin iki yanında değer sıçramaz.
    expect(logMean(30, 30 * (1 + 2e-6))).toBeCloseTo(30 * (1 + 1e-6), 7);
    for (const [a, b] of [[60, 0.02], [40, 39], [1.7, 30.9]] as const) expect(logMean(a, b)).toBeLessThan((a + b) / 2);
  });

  it('anlamsız girdiyi reddeder', () => {
    for (const [ntu, ratio] of [[-1, 0.5], [1, 1.2], [1, -0.1], [Number.NaN, 0.5]] as const) expect(() => effectiveness('counter', ntu, ratio)).toThrow(RangeError);
    for (const [a, b] of [[0, 5], [5, -1]] as const) expect(() => logMean(a, b)).toThrow(RangeError);
  });
});

describe('ısı değiştiricinin tanımı', () => {
  it('sabitler elle: iki akım da su (c = 4180), U = 1000; NTU = U·A/C_min', () => {
    expect(exchangerOf({ area: 1.2, cold: 0.05 })).toEqual({ hotIn: 80, coldIn: 20, hotRate: 418, coldRate: 209, u: 1000, area: 1.2 });
    expect(transferUnits(exchangerOf({ area: 1.2, cold: 0.05 }))).toBeCloseTo(1200 / 209, 12);
    expect(transferUnits(exchangerOf({ area: 1.2, cold: 0.2 }))).toBeCloseTo(1200 / 418, 12);
    const hints = exchangerSim.params.map(({ hint }) => plain(hint!));
    expect(hints).toEqual(['İki düzende de aynı. U = 1000 W/(m²·K), sabit.', 'Sıcak suyun debisi hep 0,10 kg/s.']);
  });

  it('hazır durumların sayıları (ürünün dışında, betikle ve adım adım çözümle hesaplandı)', () => {
    const ids = ['ntu', 'heatPar', 'heatCtr', 'hotOutPar', 'hotOutCtr', 'coldOutPar', 'coldOutCtr', 'meanPar', 'meanCtr', 'effPar', 'effCtr'];
    const rows: Array<[ExchangerParams, string[]]> = [
      [{ area: 0.4, cold: 0.1 }, ['0,96', '10,7 kW', '12,3 kW', '54,4 °C', '50,7 °C', '45,6 °C', '49,3 °C', '26,7 °C', '30,7 °C', '0,43', '0,49']],
      [{ area: 1.2, cold: 0.1 }, ['2,87', '12,5 kW', '18,6 kW', '50,1 °C', '35,5 °C', '49,9 °C', '64,5 °C', '10,4 °C', '15,5 °C', '0,50', '0,74']],
      [{ area: 1.6, cold: 0.1 }, ['3,83', '12,5 kW', '19,9 kW', '50,0 °C', '32,4 °C', '50,0 °C', '67,6 °C', '7,8 °C', '12,4 °C', '0,50', '0,79']],
      [{ area: 0.4, cold: 0.05 }, ['1,91', '7,9 kW', '9,6 kW', '61,1 °C', '57,1 °C', '57,7 °C', '65,7 °C', '19,7 °C', '23,9 °C', '0,63', '0,76']],
      [{ area: 0.4, cold: 0.2 }, ['0,96', '12,7 kW', '13,8 kW', '49,5 °C', '46,9 °C', '35,2 °C', '36,5 °C', '31,9 °C', '34,5 °C', '0,51', '0,55']],
      [{ area: 1.2, cold: 0.05 }, ['5,74', '8,4 kW', '12,2 kW', '60,0 °C', '50,9 °C', '60,0 °C', '78,3 °C', '7,0 °C', '10,1 °C', '0,67', '0,97']],
      [{ area: 1.2, cold: 0.2 }, ['2,87', '16,5 kW', '21,7 kW', '40,5 °C', '28,1 °C', '39,7 °C', '45,9 °C', '13,7 °C', '18,1 °C', '0,66', '0,86']],
    ];
    for (const [p, expected] of rows) expect(ids.map((id) => plain(formatById(exchangerSim, solve({ ...p }), id))), JSON.stringify(p)).toEqual(expected);
  });

  it('normalize adıma oturtur ve bozuk değeri onarır; hesap yolu kırpmaz, anlamsız değeri reddeder', () => {
    expect(exchangerSim.normalize({ area: 0.74, cold: 9 })).toEqual({ area: 0.7, cold: 0.2 });
    expect(exchangerSim.normalize({ area: 'x' }, { area: 1.3, cold: 0.07 })).toEqual({ area: 1.3, cold: 0.07 });
    expect(exchangerSim.normalize({})).toEqual({ area: 0.4, cold: 0.1 });
    // Bütün adımlar yuvarlak sayıdır: ızgara elle yazılan listeyle birebir aynıdır.
    for (const p of GRID) expect(exchangerSim.normalize({ ...p })).toEqual(p);
    expect(parseExchangerParams({ area: 5 })).toEqual({ area: 5, cold: 0.1 });
    for (const bad of [{ area: 0 }, { cold: -0.1 }, { cold: 'x' }] as SimParams[]) expect(() => parseExchangerParams(bad)).toThrow(TypeError);
    expect(() => exchangerSim.range('u', {})).toThrow('sayısal bir parametre değil');
  });
});
