import { describe, expect, it } from 'vitest';
import { computeLayout, sceneOf, type Layout } from '@/components/sims/npsh/geometry';
import { placeLabels } from '@/components/sims/npsh/labels';
import { LEGEND, drawScene } from '@/components/sims/npsh/renderer';
import { CONSTANTS, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/npsh/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { npshSim } from '@/lib/sim/npsh.sim';
import { symbolParts } from '@/lib/symbols';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.npsh!, width)));
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 px'lik pencere, büyük yazının iki yanı, 1280 */
const WIDTHS = [262, 302, 332, 420, 519, 520, 600, 759, 760, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
/** Buhar tablosundan: sıcaklık [°C] ve buhar basıncı [Pa] */
const PV = new Map([[10, 1228.2], [20, 2339.2], [30, 4246.7], [45, 9595], [52, 13631], [53, 14312], [60, 19945.8], [64, 23942], [70, 31200.6], [75, 38595], [80, 47414.7], [82, 51387], [85, 57867], [90, 70182.4], [95, 84608.9]]);
const TEMPS = [...PV.keys()];
const HEIGHTS = Array.from({ length: 25 }, (_, i) => -4 + i / 2);
/** Elle: metre su. Hava 101 325 Pa, boruda 1 m kayıp, pompa 3 m ister. */
const hand = (t: number, z: number) => {
  const [air, vapor] = [101325 / 9810, PV.get(t)! / 9810];
  const available = Math.round((air - vapor - z - 1) * 100) / 100;
  return { air, vapor, inlet: air - z - 1, region: available < 0 ? 'starved' : available < 3 ? 'cavitating' : 'sound' } as const;
};
const stateOf = (t: number, z: number, locked = false) => {
  const q = npshSim.solve({ t, z });
  return { params: { t, z }, q, scene: sceneOf({ t, z }, q, locked, sceneTexts(q)) };
};
const draw = (l: Layout, t: number, z: number, locked = false): Recording => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, stateOf(t, z, locked).scene, THEME);
  return recording;
};

const strokes = (shapes: readonly DrawnShape[], color: string, width: number, dashed = false) =>
  shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === width && s.dash.length > 0 === dashed);
const CIRCLE = 1.25;
/** Depodaki, borudaki ve pompadaki suyun rengi */
const WATER = 'rgb(106 168 255 / 0.5)';
/** Çizilenler, okuyarak: basınç çizgisi, kesik çizgi, buhar basıncı düzeyi, ayraçlar, kabarcıklar, çökme işaretleri, pompa */
function read({ shapes }: Recording) {
  const pressure = strokes(shapes, THEME.staticPale, 2.75).map((s) => s.points);
  const [ghost] = strokes(shapes, THEME.staticPale, 1.75, true).map((s) => s.points);
  const level = strokes(shapes, THEME.bad, 2)[0]?.points[0]![1];
  const measure = (color: string) => {
    const [bar] = strokes(shapes, color, 3);
    return bar ? { x: bar.points[0]![0], top: bar.top, bottom: bar.bottom } : null;
  };
  const middle = (s: DrawnShape) => ({ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2, r: (s.right - s.left) / 2 });
  const bubbles = strokes(shapes, THEME.staticPale, CIRCLE).map(middle);
  const sparks = strokes(shapes, THEME.warn, 2);
  const stars = Array.from({ length: sparks.length / 8 }, (_, i) => sparks.slice(8 * i, 8 * i + 8)).map((rays) => ({
    x: rays.reduce((sum, s) => sum + (s.left + s.right) / 2, 0) / 8,
    y: rays.reduce((sum, s) => sum + (s.top + s.bottom) / 2, 0) / 8,
  }));
  // Çarkın gözü: pompanın merkezindeki halka
  const [eye] = strokes(shapes, THEME.muted, 1.5).filter((s) => s.points.length === 2 && s.top !== s.bottom).map(middle);
  return { pressure, ghost, level, available: measure(THEME.text), required: measure(THEME.dynamic), bubbles, stars, eye: eye! };
}
/** Çizginin `x`teki yeri [px]; o x'te çizgi yoksa `undefined` */
const yAt = (lines: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, x: number): number | undefined => {
  for (const points of lines) for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    if (x >= a[0] && x <= b[0]) return b[0] === a[0] ? Math.max(a[1], b[1]) : a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return undefined;
};

describe('emme hattının çizimi', () => {
  it('ölçek sabit ve sıfırı fizikseldir: çizgi, düzey ve iki ayraç her durumda elle bulunan yüktedir', () => {
    const wrong = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { zero, scale } = l.chart;
      const near = (y: number | undefined, head: number, where: string) => {
        if (y === undefined || Math.abs(zero - head * scale - y) > 0.5) wrong.add(where);
      };
      for (const t of TEMPS) for (const z of width === 332 ? HEIGHTS : [-4, 0, 4, 8]) {
        const { air, vapor, inlet, region } = hand(t, z);
        const drawn = read(draw(l, t, z));
        const where = `${width} ${t} ${z}`;
        near(drawn.pressure[0]![0]![1], air, `${where}: depo`);
        near(drawn.level, vapor, `${where}: buhar basıncı`);
        if (region === 'starved') {
          if (drawn.available || drawn.required) wrong.add(`${where}: ayraç olmamalı`);
          near(drawn.ghost!.at(-1)![1], inlet, `${where}: kesik çizginin ucu`);
          continue;
        }
        near(yAt(drawn.pressure, l.x.inlet), inlet, `${where}: giriş`);
        near(drawn.available!.top, inlet, `${where}: NPSH_a üst`);
        near(drawn.available!.bottom, vapor, `${where}: NPSH_a alt`);
        near(drawn.required!.top, inlet, `${where}: NPSH_r üst`);
        near(drawn.required!.bottom, inlet - 3, `${where}: NPSH_r alt`);
        // Vadinin dibi, çark gözünün tam altındadır ve NPSH_r ayracının ucudur.
        near(yAt(drawn.ghost ? [drawn.ghost, ...drawn.pressure] : drawn.pressure, l.x.eye), inlet - 3, `${where}: vadinin dibi`);
        if (Math.abs(drawn.eye.x - drawn.required!.x) > 0.01) wrong.add(`${where}: göz ile vadi`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('ana etki telefonda: 20 °C’den 90 °C’ye buhar basıncı düzeyi 390 px’te 110, 320 px’te 90 pikselden çok yükselir', () => {
    const rise = (width: number) => read(draw(layoutFor(width), 20, 4)).level! - read(draw(layoutFor(width), 90, 4)).level!;
    expect(rise(332)).toBeGreaterThan(110);
    expect(rise(262)).toBeGreaterThan(90);
    // Düzeyin altındaki boya da onunla yükselir.
    const band = (t: number) => draw(layoutFor(332), t, 4).shapes.find((s) => s.kind === 'fillRect' && s.color === 'rgb(255 123 123 / 0.2)')!;
    expect(band(20).top - band(90).top).toBeCloseTo(rise(332), 6);
  });

  it('pompa yükselince kesitte pompa çıkar, aynı metre kadar basınç çizgisi girişte alçalır; vadinin derinliği değişmez', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const [low, high] = [read(draw(l, 20, -1)), read(draw(l, 20, 5))];
      expect((low.eye.y - high.eye.y) / l.section.scale).toBeCloseTo(6, 6);
      expect((high.available!.top - low.available!.top) / l.chart.scale).toBeCloseTo(6, 6);
      expect(high.required!.bottom - high.required!.top).toBeCloseTo(low.required!.bottom - low.required!.top, 6);
      // z ölçüsü su yüzeyinden pompanın eksenine gider: üstteyken yukarı, alttayken aşağı.
      for (const [z, drawn] of [[-1, low], [5, high]] as const) {
        const bar = draw(l, 20, z).shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.elevation).find((s) => s.top !== s.bottom)!;
        expect(bar.points[1]![1]).toBeCloseTo(drawn.eye.y, 6);
        expect(bar.points[0]![1] - bar.points[1]![1]).toBeCloseTo(z * l.section.scale, 6);
      }
    }
  });

  it('sağlam durumda çizgi düzeyin altına inmez: kabarcık, kesik çizgi ve çökme işareti yoktur', () => {
    const l = layoutFor(332);
    for (const [t, z] of [[20, 4], [60, 4], [90, -2], [80, 1.5], [95, -4]] as const) {
      expect(hand(t, z).region, `${t} ${z}`).toBe('sound');
      const drawn = read(draw(l, t, z));
      expect([drawn.bubbles, drawn.stars, drawn.ghost], `${t} ${z}`).toEqual([[], [], undefined]);
      expect(Math.max(...drawn.pressure.flat().map(([, y]) => y))).toBeLessThanOrEqual(drawn.level! + 0.2);
    }
  });

  it('kavitasyonda kabarcıklar vadide, düzeyin altındadır; çökme, çizginin yeniden yükseldiği yamaçta ve pompada aynı yerin kanadındadır', () => {
    const wrong = new Set<string>();
    let seen = 0;
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const t of TEMPS) for (const z of HEIGHTS) {
        if (hand(t, z).region !== 'cavitating') continue;
        seen++;
        const where = `${width} ${t} ${z}`;
        const { bubbles, stars, ghost, pressure, level, eye } = read(draw(l, t, z));
        const inValley = bubbles.filter((b) => b.y > l.chart.top);
        const inPump = bubbles.filter((b) => b.y < l.names);
        for (const b of inValley) {
          if (!(b.y - b.r > level! - 0.5 && b.y + b.r < yAt([ghost!], b.x)! + 0.5)) wrong.add(`${where}: kabarcık vadinin dışında`);
          if (b.x < l.x.inlet) wrong.add(`${where}: kabarcık girişten önce`);
        }
        if (inPump.length !== 4 || inPump.some((b) => Math.hypot(b.x - eye.x, b.y - eye.y) > 0.3 * l.section.pump)) wrong.add(`${where}: gözdeki kabarcıklar`);
        // Çizilen basınç hiçbir yerde buhar basıncının altına inmez; altına yalnızca kesik çizgi iner.
        if (pressure.flat().some(([, y]) => y > level! + 0.01)) wrong.add(`${where}: basınç buhar basıncının altında`);
        if (!ghost!.slice(1, -1).every(([, y]) => y > level! - 0.01)) wrong.add(`${where}: kesik çizgi düzeyin üstünde`);
        const [pump, slope] = stars as [{ x: number; y: number }, { x: number; y: number }];
        if (stars.length !== 2 || Math.abs(slope.y - level!) > 1 || Math.abs(pump.x - slope.x) > 0.01) wrong.add(`${where}: çökmenin yeri`);
        // Doğdukları yerden (gözün solundan) değil, gözün sağındaki yükselen yamaçtan
        if (!(slope.x > l.x.eye && yAt(pressure, slope.x + 6)! < level! - 3)) wrong.add(`${where}: çökme yamaçta değil`);
        if (Math.abs(pump.y - eye.y) > 1 || pump.x - eye.x > 0.9 * l.section.pump) wrong.add(`${where}: oyuk çarkın dışında`);
        if (inValley.length > 0 && Math.max(...inValley.map((b) => b.x)) > slope.x) wrong.add(`${where}: kabarcık çökmeden sonra`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
    expect(seen).toBeGreaterThan(150);
    // Pay küçüldükçe vadi daha çok dolar.
    const count = (z: number) => read(draw(layoutFor(332), 20, z)).bubbles.length;
    expect(count(8)).toBeGreaterThan(count(7));
  });

  it('su pompaya varmadan kaynarsa basınç çizgisi girişte biter; borudaki su kaynama yerine kadardır, kabarcıklar ondan sonradır, pompa boştur', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const [t, z] of [[90, 4], [95, 8], [85, 5], [90, 3], [95, 1.5]] as const) {
        const where = `${width} ${t} ${z}`;
        const { air, vapor } = hand(t, z);
        const drawn = read(draw(l, t, z));
        const { shapes } = draw(l, t, z);
        // Borunun kaynamaya kadar olan parçası: (hava − buhar basıncı)/(z + kayıp)
        const start = l.x.tank + ((air - vapor) / (z + 1)) * (l.x.inlet - l.x.tank);
        if (Math.max(...drawn.pressure.flat().map(([x]) => x)) > l.x.inlet + 0.01) wrong.add(`${where}: çizgi girişi geçiyor`);
        if (Math.abs(drawn.ghost![0]![0] - start) > 0.5) wrong.add(`${where}: kaynamanın yeri`);
        if (drawn.bubbles.length === 0 || drawn.bubbles.some((b) => b.x < start - 1 || b.x > l.x.inlet + 1)) wrong.add(`${where}: kabarcıkların yeri`);
        if (drawn.stars.length > 0) wrong.add(`${where}: çökme işareti`);
        // Borudaki su deponun kenarında başlar, kaynadığı yerde biter; su pompaya geliyorsa borunun sonuna varır.
        const full = draw(l, 20, Math.min(z, 6)).shapes;
        const bore = l.compact ? 9 : 13;
        const lines = (list: readonly DrawnShape[], color: string, thickness: number) => strokes(list, color, thickness).map((s) => s.points);
        const [pipe, water, filled] = [lines(shapes, THEME.muted, bore + 3), lines(shapes, WATER, bore), lines(full, WATER, bore)];
        const spans = ([line, ...others]: typeof water, end: number) => line !== undefined && others.length === 0 && Math.abs(line[0]![0] - l.x.tank) < 1.5 && Math.abs(line.at(-1)![0] - end) < 1;
        if (!spans(water, start) || Math.abs(water[0]!.at(-1)![1] - yAt(pipe, start)!) > 1) wrong.add(`${where}: borudaki su`);
        if (!spans(filled, pipe[0]!.at(-1)![0])) wrong.add(`${where}: dolu boru`);
        // Pompanın gövdesi su rengiyle yalnızca su gelince boyanır.
        const wet = (list: readonly DrawnShape[]) => list.filter((s) => s.kind === 'fill' && s.color === WATER).length;
        if (wet(shapes) !== 0 || wet(full) !== 1) wrong.add(`${where}: pompadaki su`);
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('yazılar hiçbir durumda birbirine, çizgiye, düzeylere ve ayraçlara binmez, tuvalden taşmaz; değerler hep yazılır', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    /** Kırık çizgi kutunun içinden geçiyor mu? Her parça kutunun dört kenarıyla kırpılır. */
    const crosses = (points: readonly (readonly [number, number])[], box: Box): boolean => {
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1]!, points[i]!];
        let [low, high] = [0, 1];
        for (const [from, way, least, most] of [[a[0], b[0] - a[0], box.left, box.right], [a[1], b[1] - a[1], box.top, box.bottom]] as const) {
          if (way === 0) {
            if (from <= least || from >= most) high = -1;
            continue;
          }
          const [p, r] = [(least - from) / way, (most - from) / way];
          low = Math.max(low, Math.min(p, r));
          high = Math.min(high, Math.max(p, r));
        }
        if (low < high) return true;
      }
      return false;
    };
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      // En dar ve en geniş sahnede bütün yükseklikler; aradaki genişliklerde uçlar ve bölge sınırlarının dolayı. 52 ve
      // 53 °C yalnızca 8 m'de: su boruda kaynarken buhar basıncı şeridi en incedir, iki düzeyin adı da onun altına iner.
      const heights = (t: number) => (t === 52 || t === 53 ? [8] : width === 262 || width === 842 ? HEIGHTS : [-4, -0.5, 1.5, 4, 6.5, 8]);
      for (const t of [10, 20, 45, 52, 53, 64, 75, 82, 85, 95]) for (const z of heights(t)) {
        for (const locked of t === 20 ? [false, true] : [false]) {
          const { scene } = stateOf(t, z, locked);
          const { region } = hand(t, z);
          const { shapes } = draw(l, t, z, locked);
          const lines = shapes.filter(
            (s) => s.kind === 'stroke' && s.points.length > 1 && s.lineWidth >= 1.5 && [THEME.staticPale, THEME.bad, THEME.text, THEME.dynamic, THEME.muted, THEME.elevation].includes(s.color) && s.lineWidth !== CIRCLE,
          );
          for (const [name, measure] of measures) {
            const labels = placeLabels(l, scene, measure);
            const where = `${width} ${name} ${t} ${z}${locked ? ' kilitli' : ''}`;
            const needed = locked ? ['temperature', 'z', 'air'] : ['temperature', 'z', 'air', 'verdict-0', 'verdict-1', 'vapor', ...(region === 'starved' ? ['boils', 'zero'] : ['npsha', 'npshr']), ...(region === 'cavitating' ? ['burst'] : [])];
            for (const id of needed) if (!labels.some((label) => label.id === id)) failures.add(`${where}: ${id} yok`);
            labels.forEach((label, i) => {
              const { box } = label;
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${label.id} taşıyor`);
              for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${label.id} ile ${other.id}`);
              if (lines.some((s) => crosses(s.points, box))) failures.add(`${where}: ${label.id} bir çizginin üstünde`);
            });
          }
        }
      }
    }
    expect([...failures].slice(0, 15), `${failures.size} ihlal`).toEqual([]);
  });

  it('kilitliyken buhar basıncı düzeyi, ayraçlar, kabarcıklar ve durum çizilmez; yazılan sayılar yalnızca düzeneğindir', () => {
    for (const width of [262, 332, 842]) {
      for (const [t, z] of [[20, 4], [90, 4], [20, 8]] as const) {
        const recording = draw(layoutFor(width), t, z, true);
        const drawn = read(recording);
        expect([drawn.level, drawn.available, drawn.required, drawn.ghost, drawn.bubbles, drawn.stars], `${width} ${t} ${z}`).toEqual([undefined, null, null, undefined, [], []]);
        expect(recording.shapes.filter((s) => s.color.includes('255 123 123') || s.color === THEME.bad)).toEqual([]);
        const numbers = recording.texts.filter(({ text }) => /\d/.test(text)).map(({ text }) => text.replace(/\s/g, ' ').replace(/^(z|hava basıncı|hava) /, ''));
        expect(numbers).toEqual([`${t} °C`, `${z},0 m`, '10,33 m su', '0: mutlak vakum']);
      }
    }
  });

  it('tuvaldeki sayılar tablonunkilerdir; her ad, gösterdiği çizgi ya da ayraçla aynı renktedir', () => {
    for (const width of [332, 842]) {
      for (const [t, z] of [[20, 4], [70, 4], [30, 8]] as const) {
        const { q } = stateOf(t, z);
        const { texts, shapes } = draw(layoutFor(width), t, z);
        const table = Object.fromEntries(readoutRows(q, false).map((row) => [row.id, row.value]));
        /** Değeri taşıyan yazı ve rengi; ad önündeki satırda ya da aynı satırdadır. */
        const inkOf = (name: string, value: string) => {
          const i = texts.findIndex(({ text }) => text.endsWith(value) && (text.startsWith(name) || texts.some((other) => other.text === name)));
          return texts[i]?.color;
        };
        const where = `${width} ${t} ${z}`;
        expect(inkOf('NPSH_a', table.npsha!), where).toBe(THEME.text);
        expect(inkOf('NPSH_r', table.npshr!), where).toBe(THEME.dynamic);
        expect(inkOf('z', table.z!), where).toBe(THEME.elevation);
        expect(inkOf(width < 520 ? 'buhar' : 'buhar basıncı', npshHead(t)), where).toBe(THEME.bad);
        expect(table.pv, where).toContain(`(${npshHead(t)} su)`);
        expect(texts.map(({ text }) => text), where).toContain(`pay ${table.margin}`);
        expect(strokes(shapes, THEME.text, 3), where).toHaveLength(1);
        expect(strokes(shapes, THEME.dynamic, 3), where).toHaveLength(1);
        expect(strokes(shapes, THEME.bad, 2), where).toHaveLength(1);
      }
    }
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['line', 'vapor', 'npsha', 'npshr', 'ghost', 'burst']);
  });
});

/** Buhar basıncının su sütunu, elle */
const npshHead = (t: number) => `${(PV.get(t)! / 9810).toFixed(2).replace('.', ',')}\u202fm`;

describe('emme hattının metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const table = (t: number, z: number, locked = false) => readoutRows(stateOf(t, z).q, locked).map((row) => plain(`${row.label} ${row.symbol}`.trim() + `: ${row.value}`));

  it('tablo formülün sırasını izler; su pompaya varmadan kaynarsa eldeki NPSH ve pay "—" olur, nedeni yazar', () => {
    expect(table(20, 4)).toEqual([
      'Buhar basıncı (mutlak) p_v: 2,3 kPa (0,24 m su)',
      'Kayıpsız emme sınırı (p_atm − p_v)/(ρg): 10,09 m',
      'Pompanın yüksekliği z: 4,0 m',
      'Emme borusunda yük kaybı h_L: 1,0 m',
      'Eldeki NPSH NPSH_a: 5,09 m',
      'Gerekli NPSH NPSH_r: 3,00 m',
      'Pay NPSH_a − NPSH_r: 2,09 m',
      'Durum: Kavitasyon yok',
    ]);
    expect(table(30, 8).slice(4)).toEqual(['Eldeki NPSH NPSH_a: 0,90 m', 'Gerekli NPSH NPSH_r: 3,00 m', 'Pay NPSH_a − NPSH_r: −2,10 m', 'Durum: Çark gözünde kavitasyon']);
    expect(table(90, 4)).toEqual([
      'Buhar basıncı (mutlak) p_v: 70,2 kPa (7,15 m su)',
      'Kayıpsız emme sınırı (p_atm − p_v)/(ρg): 3,17 m',
      'Pompanın yüksekliği z: 4,0 m',
      'Emme borusunda yük kaybı h_L: 1,0 m',
      'Eldeki NPSH NPSH_a: —',
      'Gerekli NPSH NPSH_r: 3,00 m',
      'Pay NPSH_a − NPSH_r: —',
      'Durum: Su pompaya varmadan kaynıyor',
    ]);
    expect(symbolParts('(p_atm − p_v)/(ρg)')).toEqual(['(p', 'atm', ' − p', 'v', ')/(ρg)']);
    expect(symbolParts('NPSH_a')).toEqual(['NPSH', 'a']);
    expect(new Set(table(20, 4, true).map((row) => row.split(': ')[1]))).toEqual(new Set(['—']));
    expect(plain(CONSTANTS)).toBe('Depo açık ve deniz seviyesinde: hava basıncı 101,3 kPa (10,33 m su). Yük kaybı ve gerekli NPSH debiyle değişir; burada debi tektir, ikisi de sabittir.');
  });

  it('tuvalin metni üç bölgede ve aralığın uçlarında doğrudur; eksi basınç yükü yazmaz', () => {
    const say = (t: number, z: number, locked = false) => {
      const { params, q, scene } = stateOf(t, z, locked);
      return plain(stageLabel(params, q, scene));
    };
    const setup = (t: number, place: string) => `Üstte açık bir depo, emme borusu ve pompa; altında suyun yolu boyunca mutlak basınç yükü. Su ${t} °C, pompa ${place}.`;
    expect(say(20, 4)).toBe(`${setup(20, 'su yüzeyinin 4,0 m üstünde')} Basınç yükü depoda 10,33 m, pompa girişinde 5,33 m, çark gözünde 2,33 m. Buhar basıncı düzeyi 0,24 m: çizgi hiçbir yerde bunun altına inmiyor, su kaynamıyor.`);
    expect(say(80, 1.5)).toContain('çark gözünde 4,83 m. Buhar basıncı düzeyi 4,83 m: çizgi hiçbir yerde bunun altına inmiyor');
    expect(say(95, -4)).toContain('pompa su yüzeyinin 4,0 m altında. Basınç yükü depoda 10,33 m, pompa girişinde 13,33 m, çark gözünde 10,33 m. Buhar basıncı düzeyi 8,62 m');
    expect(say(10, 8)).toBe(`${setup(10, 'su yüzeyinin 8,0 m üstünde')} Basınç yükü depoda 10,33 m, pompa girişinde 1,33 m. Çark gözündeki vadi buhar basıncı düzeyinin (0,13 m) altında kalıyor: kabarcıklar vadide doğuyor, basıncın yeniden yükseldiği yamaçta çöküp kanadı oyuyor.`);
    expect(say(90, 4)).toBe(`${setup(90, 'su yüzeyinin 4,0 m üstünde')} Basınç yükü depoda 10,33 m; emme borusunda, pompaya varmadan buhar basıncı düzeyine (7,15 m) iniyor. Su orada kaynıyor, pompaya buhar geliyor.`);
    expect(say(20, 0)).toContain('pompa su yüzeyi düzeyinde.');
    expect(say(20, 4, true)).toBe(`${setup(20, 'su yüzeyinin 4,0 m üstünde')} Buhar basıncı düzeyi ve NPSH tahminden sonra çizilir.`);
    const negative: string[] = [];
    for (const t of TEMPS) for (const z of HEIGHTS) if (/−/.test(say(t, z))) negative.push(`${t} ${z}`);
    expect(negative).toEqual([]);
  });

  it('özet iki kontrolle de değişir; kilitliyken yalnızca düzeneği söyler', () => {
    const say = (t: number, z: number, locked = false) => {
      const { params, q } = stateOf(t, z);
      return plain(summaryText(params, q, locked));
    };
    expect(say(20, 4)).toBe('Su 20 °C, pompa su yüzeyinin 4,0 m üstünde. Buhar basıncı 2,3 kPa, eldeki NPSH 5,09 m, gerekli NPSH 3,00 m, pay 2,09 m. Kavitasyon yok.');
    expect(say(30, 8)).toBe('Su 30 °C, pompa su yüzeyinin 8,0 m üstünde. Buhar basıncı 4,2 kPa, eldeki NPSH 0,90 m, gerekli NPSH 3,00 m, pay −2,10 m. Çark gözünde kavitasyon.');
    expect(say(90, 4)).toBe('Su 90 °C, pompa su yüzeyinin 4,0 m üstünde. Buhar basıncı 70,2 kPa. Su pompaya varmadan kaynıyor.');
    expect(new Set([say(20, 4), say(21, 4), say(20, 4.5), say(20, -4)]).size).toBe(4);
    expect(say(20, 4, true)).toBe('Su 20 °C, pompa su yüzeyinin 4,0 m üstünde.');
  });
});
