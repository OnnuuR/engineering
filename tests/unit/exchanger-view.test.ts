import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CELL_HEAT, computeLayout } from '@/components/sims/exchanger/geometry';
import { collisions, layoutFor, placeLabels } from '@/components/sims/exchanger/labels';
import { LEGEND, drawScene } from '@/components/sims/exchanger/renderer';
import { stage } from '@/components/sims/exchanger/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/exchanger/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { exchangerSim, type ExchangerParams } from '@/lib/sim/exchanger.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve üstü: geniş ekran */
const WIDTHS = [262, 288, 330, 420, 519, 520, 600, 720, 860];
const heightAt = (width: number) => Math.floor(stageBoxHeight(stage, width));
const AREAS = Array.from({ length: 15 }, (_, i) => (2 + i) / 10);
const FLOWS = Array.from({ length: 16 }, (_, i) => (5 + i) / 100);
const GRID: ExchangerParams[] = AREAS.flatMap((area) => FLOWS.map((cold) => ({ area, cold })));
/** Uçlar, açılış, gösteri sonu, hazır ayarlar */
const SOME: ExchangerParams[] = [[0.2, 0.05], [0.2, 0.2], [0.4, 0.1], [0.4, 0.05], [0.4, 0.2], [0.7, 0.13], [1.2, 0.1], [1.6, 0.05], [1.6, 0.1], [1.6, 0.2]].map(([area, cold]) => ({ area: area!, cold: cold! }));
const DEMO: ExchangerParams = { area: 1.2, cold: 0.1 };
const solve = (p: ExchangerParams) => exchangerSim.solve({ ...p });
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Elle: iki akımın enerji dengesi ve üstel fark; ürünün fiziğini çağırmaz. C_sıcak = 418 W/K, U = 1000 W/(m²·K). */
type Side = 'parallel' | 'counter';
function own(side: Side, { area, cold }: ExchangerParams) {
  const [ch, cc] = [418, 4180 * cold];
  const p = side === 'parallel' ? 1 / ch + 1 / cc : 1 / ch - 1 / cc;
  const left = Math.exp(-1000 * p * area);
  const same = Math.abs(p) < 1e-12;
  // Ters akışta (60 − Q/C_soğuk)·e^(−UPA) = 60 − Q/C_sıcak; eşit C'de fark sabittir: Q = U·A·(60 − Q/C).
  const heat = side === 'parallel' ? (60 * (1 - left)) / p : same ? 60 / (1 / (1000 * area) + 1 / ch) : (60 * (1 - left)) / (1 / ch - left / cc);
  const [hotOut, coldOut] = [80 - heat / ch, 20 + heat / cc];
  const first = side === 'parallel' ? 60 : 80 - coldOut;
  const at = (a: number) => {
    const passed = same ? 1000 * first * a : (first * (1 - Math.exp(-1000 * p * a))) / p;
    return { hot: 80 - passed / ch, cold: side === 'parallel' ? 20 + passed / cc : coldOut - passed / cc };
  };
  return { heat: heat / 1000, hotOut, coldOut, at };
}

const THEME = { text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', dynamic: '#ff8800', bad: '#ff0000' } as Theme;
const STREAM = { hot: THEME.bad, cold: THEME.staticColor } as const;

/** Üçgenin üç köşesi */
const corners = ({ points }: DrawnShape) => [points[0]!, points[1]!, points[2]!] as const;

/** Çizilen ok: gövdesi (kuyruktan boyuna) ve hemen ardından gelen üçgen ucu; ilk köşe ucudur. */
function arrowsIn(shapes: readonly DrawnShape[], color: string, lineWidth: number) {
  return shapes.flatMap((shaft, i) => {
    const head = shapes[i + 1];
    if (shaft.kind !== 'stroke' || shaft.color !== color || shaft.lineWidth !== lineWidth || shaft.points.length !== 2) return [];
    if (head?.kind !== 'fill' || head.color !== color || head.points.length !== 3) return [];
    const [tip, a, b] = corners(head);
    // Ucun yönü üçgenden okunur: tabanının ortasından köşesine
    return [{ from: shaft.points[0]!, tip, way: [tip[0] - (a[0] + b[0]) / 2, tip[1] - (a[1] + b[1]) / 2] as const }];
  });
}

function draw(p: ExchangerParams, width = 330, locked = false) {
  const { ctx, recording } = recordingCanvas();
  const height = heightAt(width);
  drawScene(ctx, width, height, sceneState(p, solve(p), locked), THEME);
  const { shapes, texts } = recording;
  const strokes = (color: string, lineWidth: number) => shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === lineWidth);
  const grid = strokes(withAlpha(THEME.muted, 0.22), 1);
  const [rows, columns] = [grid.filter(({ top, bottom }) => top === bottom), grid.filter(({ left, right }) => left === right)];
  const stacked = width < 520;
  /** Çizimin iki paneli, ızgaralarından okunur: aynı yönlü solda ya da üstte */
  const panel = (index: number) => {
    const [r, c] = [rows.slice(index * 7, index * 7 + 7), columns.slice(index * 9, index * 9 + 9)];
    const [floor, x0] = [r[0]!.top, c[0]!.left];
    const inside = ({ left, top, bottom }: { left: number; top: number; bottom: number }) =>
      stacked ? (index === 0 ? bottom < height / 2 + 1 : top > height / 2 - 1) : index === 0 ? left < width / 2 : left > width / 2;
    const own = shapes.filter(inside);
    const [degree, metre] = [(floor - r[6]!.top) / 60, (c[8]!.left - x0) / 1.6];
    return {
      degree, metre, x0, floor,
      cells: [r.slice(1).map((line, i) => r[i]!.top - line.top), c.slice(1).map((line, i) => line.left - c[i]!.left)],
      area: (x: number) => (x - x0) / metre,
      degrees: (y: number) => 20 + (floor - y) / degree,
      strips: { hot: own.find((s) => s.color === STREAM.hot && s.lineWidth === 3 && s.kind === 'stroke'), cold: own.find((s) => s.color === STREAM.cold && s.lineWidth === 3 && s.kind === 'stroke') },
      /** Şeridin çıkışındaki yarım uç: gövdesiz üçgen */
      tips: { hot: own.filter((s, i) => s.kind === 'fill' && s.color === STREAM.hot && s.points.length === 3 && own[i - 1]?.lineWidth !== 2), cold: own.filter((s, i) => s.kind === 'fill' && s.color === STREAM.cold && s.points.length === 3 && own[i - 1]?.lineWidth !== 2) },
      inlets: { hot: own.filter((s) => s.kind === 'fill' && s.color === STREAM.hot && s.points.length === 2), cold: own.filter((s) => s.kind === 'fill' && s.color === STREAM.cold && s.points.length === 2) },
      heat: own.filter((s) => s.kind === 'fill' && s.color === withAlpha(THEME.dynamic, 0.26)),
      down: arrowsIn(own, withAlpha(THEME.dynamic, 0.9), 1.25),
      flow: { hot: arrowsIn(own, STREAM.hot, 2), cold: arrowsIn(own, STREAM.cold, 2) },
      channels: { hot: own.filter((s) => s.kind === 'fillRect' && s.color === withAlpha(STREAM.hot, 0.24)), cold: own.filter((s) => s.kind === 'fillRect' && s.color === withAlpha(STREAM.cold, 0.24)) },
      dashes: own.filter((s) => s.kind === 'stroke' && s.dash.length > 0),
      texts: texts.filter(inside).map((t) => ({ ...t, text: plain(t.text) })),
    };
  };
  return { shapes, texts, said: texts.map(({ text }) => plain(text)), width, height, panels: { parallel: panel(0), counter: panel(1) } };
}
const SIDES: readonly Side[] = ['parallel', 'counter'];

describe('ısı değiştirici görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, şeritlere, uçlarına, kanallara ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
      const l = layoutFor(width, heightAt(width), measure);
      for (const locked of [false, true])
        for (const p of GRID) {
          const s = sceneState(p, solve(p), locked);
          for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, `${JSON.stringify(p)} ${locked}`);
        }
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('çizilen her şey tuvalin içindedir', () => {
    const wrong: string[] = [];
    for (const width of [262, 330, 520, 720])
      for (const p of SOME) {
        const { shapes, texts, height } = draw(p, width);
        if ([...shapes, ...texts].some(({ left, right, top, bottom }) => left < 0 || right > width || top < 0 || bottom > height)) wrong.push(`${width} ${JSON.stringify(p)}`);
      }
    expect(wrong).toEqual([]);
  });

  it('ölçek duruma göre değişmez ve iki düzende aynıdır; bir kare 0,2 m² × 10 °C, yani 2 kW\'tır', () => {
    for (const width of [262, 330, 720]) {
      const scales = SOME.flatMap((p) => SIDES.map((side) => draw(p, width).panels[side])).map(({ degree, metre }) => [degree, metre]);
      for (const [degree, metre] of scales) expect([degree, metre]).toEqual([expect.closeTo(scales[0]![0]!, 9), expect.closeTo(scales[0]![1]!, 9)]);
    }
    const { cells, degree, metre } = draw(DEMO).panels.counter;
    for (const row of cells[0]!) expect(row / degree).toBeCloseTo(10, 9);
    for (const column of cells[1]!) expect(column / metre).toBeCloseTo(0.2, 9);
    // U = 1000 W/(m²·K): 0,2 × 10 × 1000 = 2000 W
    expect(CELL_HEAT).toBe(2);
    expect(LEGEND.map(({ swatch, text }) => [swatch, plain(text)])).toEqual([
      ['hot', 'Sıcak su'],
      ['cold', 'Soğuk su'],
      ['heat', 'İki şeridin arası: geçen ısı (bir kare 2 kW)'],
      ['arrow', 'Isı sıcak sudan soğuk suya geçer'],
      ['line', 'Sıcak suyun çıkış sıcaklığı'],
    ]);
  });

  it('telefonda ana etki: gösteri sonunda soğuk çıkış, kesik çizginin 390 px\'te 60, 320 px\'te 48 pikselden çok üstündedir', () => {
    for (const [width, least] of [[330, 60], [262, 48]] as const) {
      const { tips, dashes } = draw(DEMO, width).panels.counter;
      expect(dashes[0]!.top - tips.cold[0]!.points[0]![1]).toBeGreaterThan(least);
    }
    // Yerleşim yazının genişliğini sorar: yer açılmazsa şeritler tuvalin bütününü kaplardı.
    expect(layoutFor(262, 424, dejavuMeasure).metre).toBeLessThan(computeLayout(262, 424, 0).metre);
  });
});

describe('ısı değiştirici görünümü: çizim modelin söylediğini söyler', () => {
  it('kanallardaki oklar: aynı yönlü akışta ikisi de sağa; ters akışta sıcak sağa, soğuk sola. Başlık, okların söylediği düzenin adıdır', () => {
    for (const width of [330, 720])
      for (const p of SOME)
        for (const [side, coldWay, name] of [['parallel', 1, 'Aynı yönlü akış'], ['counter', -1, 'Ters akış']] as const) {
          const { flow, channels, area, texts, x0 } = draw(p, width).panels[side];
          const where = `${width} ${side} ${JSON.stringify(p)}`;
          for (const [stream, way] of [['hot', 1], ['cold', coldWay]] as const) {
            expect(flow[stream], where).toHaveLength(1);
            const [{ from, tip, way: head }] = flow[stream] as [(typeof flow)['hot'][number]];
            expect([Math.sign(tip[0] - from[0]), Math.sign(head[0]), head[1]], `${where} ${stream}`).toEqual([way, way, expect.closeTo(0, 9)]);
            // Kanal duvarın boyunca uzar; ok kendi kanalının içindedir.
            const [channel] = channels[stream];
            expect([channel!.left, area(channel!.right)], where).toEqual([expect.closeTo(x0, 9), expect.closeTo(p.area, 9)]);
            expect(tip[1] > channel!.top && tip[1] < channel!.bottom && tip[0] > channel!.left && tip[0] < channel!.right, where).toBe(true);
          }
          expect(channels.hot[0]!.bottom, where).toBeCloseTo(channels.cold[0]!.top, 9);
          expect(texts[0]!.text, where).toBe(name);
          const rowOf = (text: string) => texts.find((t) => t.text === text)!;
          for (const [text, stream] of [['sıcak', 'hot'], ['soğuk', 'cold']] as const) {
            expect(rowOf(text).color).toBe(STREAM[stream]);
            expect(Math.abs((rowOf(text).top + rowOf(text).bottom) / 2 - flow[stream][0]!.tip[1])).toBeLessThan(1);
          }
          expect(rowOf(`alan ${String(p.area).replace('.', ',')} m²`)).toBeDefined();
        }
  });

  it('şeritler her noktada modelin sıcaklığındadır; girişte nokta, çıkışta akış yönüne bakan uç durur', () => {
    for (const p of SOME)
      for (const side of SIDES) {
        const { strips, tips, inlets, area, degrees } = draw(p).panels[side];
        const { hotOut, coldOut, at } = own(side, p);
        const where = `${side} ${JSON.stringify(p)}`;
        for (const stream of ['hot', 'cold'] as const) {
          const { points } = strips[stream]!;
          expect([area(points[0]![0]), area(points.at(-1)![0])], where).toEqual([expect.closeTo(0, 9), expect.closeTo(p.area, 9)]);
          for (const [x, y] of points) expect(Math.abs(degrees(y) - at(area(x))[stream]), where).toBeLessThan(1e-6);
          const leftward = stream === 'cold' && side === 'counter';
          expect([tips[stream].length, inlets[stream].length], where).toEqual([1, 1]);
          const [tip, barb, neck] = corners(tips[stream][0]!);
          expect(Math.sign(tip[0] - neck[0]), `${where} ${stream}`).toBe(leftward ? -1 : 1);
          expect([area(tip[0]), degrees(tip[1])], where).toEqual([expect.closeTo(leftward ? 0 : p.area, 9), expect.closeTo(stream === 'hot' ? hotOut : coldOut, 6)]);
          const dot = inlets[stream][0]!;
          expect([area((dot.left + dot.right) / 2), degrees((dot.top + dot.bottom) / 2)], where).toEqual([expect.closeTo(leftward ? p.area : 0, 9), expect.closeTo(stream === 'hot' ? 80 : 20, 9)]);
          // Yarım uç sıcakta şeridin üstünde, soğukta altındadır: huninin ağzında ikisi de görünür.
          const onStrip = neck[1] + ((tip[1] - neck[1]) * (barb[0] - neck[0])) / (tip[0] - neck[0]);
          expect(Math.sign(barb[1] - onStrip), `${where} ${stream}`).toBe(stream === 'hot' ? -1 : 1);
        }
      }
  });

  it('iki şeridin arasındaki bölgenin büyüklüğü × U, geçen ısıdır; tabloda ve başlıkta aynı sayı yazar', () => {
    for (const p of GRID.filter(({ area, cold }) => Math.round(area * 10) % 2 === 0 && Math.round(cold * 100) % 5 === 0))
      for (const [i, side] of SIDES.entries()) {
        const { heat, area, degrees, texts } = draw(p).panels[side];
        expect(heat).toHaveLength(1);
        const points = heat[0]!.points.map(([x, y]) => [area(x), degrees(y)] as const);
        const size = Math.abs(points.reduce((sum, [x, y], j) => { const [nx, ny] = points[(j + 1) % points.length]!; return sum + (x * ny - nx * y) / 2; }, 0));
        const { heat: expected } = own(side, p);
        // Bölge kırık çizgiyle çizilir: payı binde beşin altındadır.
        expect(Math.abs(size / expected - 1), `${side} ${JSON.stringify(p)}`).toBeLessThan(5e-3);
        const label = `${expected.toFixed(1).replace('.', ',')} kW`;
        expect(texts.find(({ text }) => text.startsWith(label))?.color, `${side} ${JSON.stringify(p)}`).toBe(THEME.dynamic);
        expect(plain(readoutRows(solve(p), false)[0]!.values[i]!)).toBe(label);
      }
  });

  it('ısı okları her 0,2 m²\'nin ortasında, sıcak şeritten soğuk şeride iner; boyları oradaki farktır. Fark kapanınca çizilmezler', () => {
    for (const width of [330, 720])
      for (const p of SOME)
        for (const side of SIDES) {
          const { down, area, degrees, degree } = draw(p, width).panels[side];
          const { at } = own(side, p);
          const places = Array.from({ length: Math.floor(p.area / 0.2 + 1e-9) }, (_, i) => 0.1 + 0.2 * i).filter((a) => (at(a).hot - at(a).cold) * degree >= 13);
          expect(down.map(({ from }) => Number(area(from[0]).toFixed(6))), `${width} ${side} ${JSON.stringify(p)}`).toEqual(places.map((a) => Number(a.toFixed(6))));
          for (const { from, tip, way } of down) {
            const { hot, cold } = at(area(from[0]));
            expect([degrees(from[1]), degrees(tip[1])]).toEqual([expect.closeTo(hot, 6), expect.closeTo(cold, 6)]);
            expect(tip[0]).toBeCloseTo(from[0], 9);
            expect(way[1]).toBeGreaterThan(0);
          }
        }
    // Huni: aynı yönlü akışta oklar kısalır ve biter; ray: eşit debide ters akışta hepsi eşittir.
    const lengths = (side: Side) => draw(DEMO, 720).panels[side].down.map(({ from, tip }) => tip[1] - from[1]);
    const [funnel, rail] = [lengths('parallel'), lengths('counter')];
    expect([funnel.length, rail.length]).toEqual([3, 6]);
    for (const [i, length] of funnel.slice(1).entries()) expect(length).toBeLessThan(funnel[i]!);
    for (const length of rail) expect(length).toBeCloseTo(rail[0]!, 6);
  });

  it('kesik çizgi sıcak suyun çıkış sıcaklığındadır; soğuk çıkış onu yalnızca ters akışta, modelin dediği durumlarda aşar', () => {
    for (const p of GRID)
      for (const side of SIDES) {
        const { dashes, tips, area, degrees } = draw(p).panels[side];
        const { hotOut, coldOut } = own(side, p);
        const where = `${side} ${JSON.stringify(p)}`;
        expect(dashes, where).toHaveLength(1);
        const [line] = dashes;
        expect([degrees(line!.top), degrees(line!.bottom), area(line!.left), area(line!.right)], where).toEqual([hotOut, hotOut, 0, p.area].map((value) => expect.closeTo(value, 6)));
        const above = tips.cold[0]!.points[0]![1] < line!.top;
        expect(above, where).toBe(coldOut > hotOut);
        if (side === 'parallel') expect(above, where).toBe(false);
      }
  });

  it('lejantın beş anahtarı çizimin renginde ve biçimindedir: düz kırmızı sıcak suyun şeridi, kesik kırmızı onun çıkış sıcaklığıdır', () => {
    // Anahtarların rengi görünümün stilindedir; tuval aynı değişkenleri `readTheme` ile okur.
    const source = readFileSync(new URL('../../src/components/sims/exchanger/ExchangerView.svelte', import.meta.url), 'utf8');
    const rule = (name: string) => new RegExp(`\\.swatch--${name} \\{\\s*([^}]+?)\\s*\\}`).exec(source)?.[1]!.replace(/\s+/g, ' ');
    expect(LEGEND.map(({ swatch }) => [swatch, rule(swatch)])).toEqual([
      ['hot', 'background: var(--bad);'],
      ['cold', 'background: var(--c-static);'],
      ['heat', 'background: var(--c-dynamic);'],
      ['arrow', 'border-radius: 0; background: var(--c-dynamic); clip-path: polygon(40% 0, 60% 0, 60% 55%, 90% 55%, 50% 100%, 10% 55%, 40% 55%);'],
      // Genişlik kesikler içindir: ortak 0,8em'de tarayıcı onları birleştirir ve anahtar sıcak suyun şeridine benzer.
      ['line', 'width: 1.5em; height: 0; border-top: 2px dashed var(--bad); border-radius: 0; vertical-align: 0.25em;'],
    ]);
    for (const side of SIDES) {
      const { strips, dashes, heat } = draw(DEMO).panels[side];
      expect([strips.hot!.dash, strips.cold!.dash]).toEqual([[], []]);
      expect(dashes.map(({ color }) => color)).toEqual([withAlpha(THEME.bad, 0.85)]);
      // Turuncu bölge şeritlerin arasındadır: bir kenarı sıcak, öbürü soğuk şerittir.
      expect(heat.map(({ points }) => points)).toEqual([[...strips.hot!.points, ...[...strips.cold!.points].reverse()]]);
    }
  });

  it('dört ucun sıcaklığı kendi ucunda, akımının renginde yazar; huni kapanınca iki çıkış üst üste binmez, sıcak üstte kalır', () => {
    for (const p of SOME)
      for (const side of SIDES) {
        const { texts, x0, metre } = draw(p).panels[side];
        const right = x0 + p.area * metre;
        const of = (value: number, digits: number) => `${value.toFixed(digits).replace('.', ',')} °C`;
        const { hotOut, coldOut } = own(side, p);
        const expected: Array<[string, 'hot' | 'cold', 'left' | 'right']> = [
          [of(80, 0), 'hot', 'left'],
          [of(20, 0), 'cold', side === 'parallel' ? 'left' : 'right'],
          [of(hotOut, 1), 'hot', 'right'],
          [of(coldOut, 1), 'cold', side === 'parallel' ? 'right' : 'left'],
        ];
        for (const [text, stream, end] of expected) {
          const found = texts.filter((t) => t.text === text && t.color === STREAM[stream]);
          expect(found, `${side} ${JSON.stringify(p)} ${text}`).toHaveLength(1);
          expect(end === 'left' ? found[0]!.right < x0 : found[0]!.left > right, `${side} ${JSON.stringify(p)} ${text}`).toBe(true);
        }
        expect(texts.filter(({ text }) => text.endsWith('°C'))).toHaveLength(4);
      }
    const { texts } = draw({ area: 1.6, cold: 0.05 }).panels.parallel;
    const [hot, cold] = ['hot', 'cold'].map((stream) => texts.find((t) => t.text === '60,0 °C' && t.color === STREAM[stream as 'hot'])!);
    expect(hot!.bottom).toBeLessThanOrEqual(cold!.top);
  });
});

describe('ısı değiştirici görünümü: kilit ve metin', () => {
  it('kilitliyken yalnızca kanallar ve girişler vardır: şerit, ısı, kesik çizgi ve çıkış sıcaklığı hiçbir yerde yoktur', () => {
    for (const p of SOME) {
      const { panels, said } = draw(p, 330, true);
      expect(said).toEqual(
        ['Aynı yönlü akış', '80 °C', '20 °C', '40', '60', 'sıcak', 'soğuk', `alan ${String(p.area).replace('.', ',')} m²`, 'Ters akış', '80 °C', '20 °C', '40', '60', 'sıcak', 'soğuk', `alan ${String(p.area).replace('.', ',')} m²`].map((text) => expect.stringMatching(new RegExp(`^${text}$`, 'u'))),
      );
      for (const side of SIDES) {
        const { strips, tips, heat, down, dashes, flow, inlets } = panels[side];
        expect([strips.hot, strips.cold]).toEqual([undefined, undefined]);
        expect([tips.hot, tips.cold, heat, down, dashes]).toEqual([[], [], [], [], []]);
        expect([flow.hot.length, flow.cold.length, inlets.hot.length, inlets.cold.length]).toEqual([1, 1, 1, 1]);
      }
      const q = solve(p);
      expect(readoutRows(q, true).slice(0, 5).flatMap(({ values }) => values)).toEqual(Array(10).fill(HIDDEN));
      for (const text of [stageLabel(q, true), summaryText(q, true)]) expect(text).not.toMatch(/çıkıyor|çıkış|kW|daha/);
    }
  });

  it('tablo elle hesapla tutar; NTU iki düzende ortaktır', () => {
    const cells = (p: ExchangerParams) => readoutRows(solve(p), false).map(({ label, symbol, sub, values }) => [`${label} ${symbol}${sub}`.trim(), ...values.map(plain)]);
    expect(cells(DEMO)).toEqual([
      ['Geçen ısı Q', '12,5 kW', '18,6 kW'],
      ['Sıcak suyun çıkışı', '50,1 °C', '35,5 °C'],
      ['Soğuk suyun çıkışı', '49,9 °C', '64,5 °C'],
      ['Logaritmik ortalama fark ΔTlm', '10,4 °C', '15,5 °C'],
      ['Etkenlik ε', '0,50', '0,74'],
      ['Geçiş birimi sayısı NTU', '2,87'],
    ]);
    for (const p of GRID) {
      const [heat, hot, cold] = cells(p) as [string[], string[], string[]];
      for (const [i, side] of SIDES.entries()) {
        const expected = own(side, p);
        const read = (cell: string) => Number(cell.split(' ')[0]!.replace(',', '.'));
        for (const [cell, value] of [[heat[i + 1]!, expected.heat], [hot[i + 1]!, expected.hotOut], [cold[i + 1]!, expected.coldOut]] as const) expect(Math.abs(read(cell) - value), JSON.stringify(p)).toBeLessThan(0.0501);
      }
    }
  });

  it('özet ve tuvalin adı iki düzeni sözle söyler, her kontrolle değişir; karşılaştırma her durumda tablodaki sayılardandır', () => {
    const said = (p: ExchangerParams) => plain(summaryText(solve(p), false));
    expect(said(DEMO)).toBe('Alan 1,2 m², soğuk suyun debisi 0,10 kg/s: geçen ısı aynı yönlü akışta 12,5 kW, ters akışta 18,6 kW. Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından 29,0 °C daha sıcak çıkıyor.');
    expect(said({ area: 0.4, cold: 0.1 })).toContain('Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından 1,4 °C daha soğuk çıkıyor.');
    for (const p of [{ area: 1.1, cold: 0.1 }, { area: 1.2, cold: 0.11 }]) expect(said(p)).not.toBe(said(DEMO));
    const label = (p: ExchangerParams) => plain(stageLabel(solve(p), false));
    expect(label(DEMO)).toBe(
      'Aynı duvar iki düzende, alanı 1,2 m². Aynı yönlü akışta iki su da soldan girer; ters akışta sıcak su soldan, soğuk su sağdan girer. Girişler 80 °C ve 20 °C. ' +
        "Aynı yönlü akışta sıcak su 50,1 °C'de, soğuk su 49,9 °C'de çıkıyor. Ters akışta sıcak su 35,5 °C'de, soğuk su 64,5 °C'de çıkıyor. " +
        'Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından 29,0 °C daha sıcak çıkıyor. Geçen ısı aynı yönlü akışta 12,5 kW, ters akışta 18,6 kW.',
    );
    // Huni kapanınca iki çıkış aynı yazılır: "sıcak su 60,0, soğuk su 60,0" yerine tek sıcaklık okunur.
    expect(label({ area: 1.6, cold: 0.05 })).toContain("Aynı yönlü akışta iki su da yaklaşık 60,0 °C'de çıkıyor.");
    const wrong: string[] = [];
    for (const p of GRID) {
      const [, hot, cold] = readoutRows(solve(p), false).map(({ values }) => Math.round(Number(plain(values[1] ?? '0').split(' ')[0]!.replace(',', '.')) * 10)) as [number, number, number];
      const gap = (Math.abs(cold - hot) / 10).toFixed(1).replace('.', ',');
      const expected = cold === hot ? 'Ters akışta iki çıkış aynı sıcaklıkta.' : `Ters akışta soğuk su, sıcak suyun çıkış sıcaklığından ${gap} °C daha ${cold > hot ? 'sıcak' : 'soğuk'} çıkıyor.`;
      if (!said(p).endsWith(expected) || !label(p).includes(expected)) wrong.push(JSON.stringify(p));
    }
    expect(wrong).toEqual([]);
  });
});
