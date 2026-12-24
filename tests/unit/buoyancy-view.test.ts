import { describe, expect, it } from 'vitest';
import { computeLayout, sceneOf, type Layout } from '@/components/sims/buoyancy/geometry';
import { placeLabels } from '@/components/sims/buoyancy/labels';
import { LEGEND, drawScene } from '@/components/sims/buoyancy/renderer';
import { CONSTANTS, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/buoyancy/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { buoyancySim, parseBuoyancyParams, type BuoyancyParams } from '@/lib/sim/buoyancy.sim';
import { symbolParts } from '@/lib/symbols';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.buoyancy!, width)));
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 px'lik pencere, büyük yazının iki yanı, 1280 */
const WIDTHS = [262, 302, 332, 420, 519, 520, 600, 759, 760, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
type Patch = Partial<BuoyancyParams>;
const stateOf = (patch: Patch, locked = false) => {
  const params = parseBuoyancyParams({ ...patch });
  const q = buoyancySim.solve({ ...params });
  return { params, q, scene: sceneOf(params, locked, sceneTexts(params, q)) };
};
const draw = (l: Layout, patch: Patch, locked = false): Recording => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, stateOf(patch, locked).scene, THEME);
  return recording;
};
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Elle, tatlı suda: kütle [kg], iki yerde batan hacim [L], ağırlık [N] ve suyun kaptaki derinliği [mm] */
const hand = (v: number, rho: number) => {
  const mass = (v * rho) / 1000;
  const inWater = Math.min(v, mass);
  return { mass, inWater, weight: mass * 9.81, level: (litres: number) => 130 + litres / 0.16 };
};

const BRIGHT = 'rgb(106 168 255 / 0.35)';
const FAINT = 'rgb(106 168 255 / 0.1)';
/** Cismin taraması */
const WET = 'rgb(207 225 255 / 0.75)';
const strokes = (shapes: readonly DrawnShape[], color: string, width: number) => shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === width);
const fills = (shapes: readonly DrawnShape[], color: string) => shapes.filter((s) => s.kind === 'fill' && s.color === color);
/** Çokgenin alanı [px²] */
const areaOf = (points: readonly (readonly [number, number])[]) => Math.abs(points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length]![1] - points[(i + 1) % points.length]![0] * y, 0)) / 2;

/** Okun üçgen ucu: tek başına duran köşe sivri uçtur, yönü öbür iki köşeye göre okunur. */
function arrowOf(shapes: readonly DrawnShape[], color: string) {
  const head = fills(shapes, color).find((s) => s.points.length === 3);
  if (!head) return null;
  const [a, b, c] = head.points as [[number, number], [number, number], [number, number]];
  const [tip, wing] = Math.abs(a[1] - b[1]) < 1e-9 ? [c, a] : Math.abs(b[1] - c[1]) < 1e-9 ? [a, b] : [b, a];
  const [shaft] = shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth >= 4);
  const tail = shaft ? shaft.points.reduce((far, point) => (Math.abs(point[1] - tip[1]) > Math.abs(far[1] - tip[1]) ? point : far)) : wing;
  return { x: tip[0], tip: tip[1], tail: tail[1], down: tip[1] > wing[1], length: Math.abs(tip[1] - tail[1]) };
}

/** Çizilenler, okuyarak: suyun yüzeyi, başlangıç çizgisi, tekne, cisim, iki ok, ip, taralı hacimler, ölçü kapları */
function read(l: Layout, { shapes }: Recording) {
  const [surface] = strokes(shapes, THEME.staticPale, 1.5);
  const [start] = strokes(shapes, THEME.warn, 1.75);
  const [hull] = strokes(shapes, THEME.dynamic, 3);
  const body = strokes(shapes, THEME.text, 1.5).find((s) => s.points.length === 5)!;
  const [rope] = strokes(shapes, THEME.text, 1.25);
  const inCups = (color: string) => fills(shapes, color).filter((s) => s.left > l.tank.right);
  return {
    surface: surface!.points[0]![1],
    start: start?.points[0]![1],
    hull: { bottom: hull!.bottom, top: hull!.top, left: hull!.left, right: hull!.right },
    body: { left: body.left, right: body.right, top: body.top, bottom: body.bottom, x: (body.left + body.right) / 2, y: (body.top + body.bottom) / 2 },
    /** Cismin taralı kısmı */
    wet: shapes.find((s) => s.color === WET),
    rope,
    weight: arrowOf(shapes, THEME.text),
    lift: arrowOf(shapes, THEME.staticColor),
    /** Teknenin taralı dilimi */
    extra: fills(shapes, BRIGHT).find((s) => s.left < l.tank.right),
    now: inCups(BRIGHT),
    ever: inCups(FAINT),
  };
}

describe('kabın ve ölçü kaplarının çizimi', () => {
  it('ölçek sabit, sıfır kabın tabanıdır: su, başlangıç çizgisi, tekne ve cisim her durumda elle bulunan yerdedir', () => {
    const wrong = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const mm = (l.tank.right - l.tank.left) / 400;
      const near = (y: number | undefined, height: number, where: string) => {
        if (y === undefined || Math.abs(l.tank.floor - height * mm - y) > 0.3) wrong.add(where);
      };
      for (const v of [1, 3, 4]) for (const rho of [200, 900, 1000, 1500, 2700, 3000]) {
        const { mass, inWater, level } = hand(v, rho);
        const side = Math.sqrt((v * 1e6) / 400);
        const where = `${width} ${v} ${rho}`;
        const [before, after] = [read(l, draw(l, { v, rho })), read(l, draw(l, { v, rho, path: 100 }))];
        near(before.surface, level(mass), `${where}: sandaldayken su`);
        near(after.surface, level(inWater), `${where}: bırakılınca su`);
        if (mass > inWater) near(after.start, level(mass), `${where}: başlangıç çizgisi`);
        else if (after.start !== undefined) wrong.add(`${where}: su inmedi, çizgi olmamalı`);
        if (Math.abs(after.body.right - after.body.left - side * mm) > 0.3 || Math.abs(after.body.bottom - after.body.top - side * mm) > 0.3) wrong.add(`${where}: cismin boyu`);
        near(after.body.bottom, rho > 1000 ? 0 : level(inWater) - (side * rho) / 1000, `${where}: cismin yeri`);
        // Cisim sandaldayken teknenin tabanında, bırakılınca teknenin sağında, onunla aynı suda.
        if (before.body.left < before.hull.left || before.body.right > before.hull.right || Math.abs(before.body.bottom + 8 * mm - before.hull.bottom) > 0.3) wrong.add(`${where}: cisim sandalda değil`);
        if (after.body.left <= after.hull.right || after.body.right >= l.tank.right) wrong.add(`${where}: cisim tekneyle duvar arasında değil`);
        if (after.hull.bottom >= before.hull.bottom) wrong.add(`${where}: boşalan sandal yükselmeli`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('ana etki telefonda: kaya suya inince ölçü kabındaki su 390 px’te 85, 320 px’te 64 pikselden çok iner; sandal da su da görünür biçimde yer değiştirir', () => {
    for (const [width, cups, boat, water] of [[332, 85, 30, 16], [262, 64, 23, 12]] as const) {
      const l = layoutFor(width);
      const [before, after] = [read(l, draw(l, {})), read(l, draw(l, { path: 100 }))];
      expect(after.now[0]!.top - before.now[0]!.top, String(width)).toBeGreaterThan(cups);
      expect(before.hull.bottom - after.hull.bottom, String(width)).toBeGreaterThan(boat);
      expect(after.surface - before.surface, String(width)).toBeGreaterThan(water);
    }
  });

  it('taralı alanlar hacimdir: kaptaki batan kesit, ölçü kabındaki su ile aynı alandadır', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 600, 842]) {
      const l = layoutFor(width);
      const mm = (l.tank.right - l.tank.left) / 400;
      for (const v of [1, 2.5, 4]) for (const rho of [200, 1000, 2700, 3000]) {
        const { mass, inWater } = hand(v, rho);
        const where = `${width} ${v} ${rho}`;
        /** Litrenin çizimdeki alanı: her parçanın sayfaya dik boyu 400 mm'dir. */
        const px = (litres: number) => ((litres * 1e6) / 400) * mm ** 2;
        const near = (shape: DrawnShape | undefined, litres: number, what: string) => {
          if (!shape || Math.abs(areaOf(shape.points) - px(litres)) > 0.01 * px(litres) + 0.5) wrong.add(`${where}: ${what}`);
        };
        const [before, after] = [read(l, draw(l, { v, rho })), read(l, draw(l, { v, rho, path: 100 }))];
        for (const drawn of [before, after]) {
          near(drawn.ever[0], mass, 'soldaki kabın hacmi');
          near(drawn.ever[1], inWater, 'sağdaki kabın hacmi');
        }
        // Parlak olan şimdiki hacimdir: başta solda ve teknede, sonda yalnızca sağda.
        near(before.extra, mass, 'teknenin fazladan batan dilimi');
        near(before.now[0], mass, 'başta parlak hacim');
        near(after.now[0], inWater, 'sonda parlak hacim');
        if (before.now.length !== 1 || before.now[0]!.right > l.cups.left[1] || after.now.length !== 1 || after.now[0]!.left < l.cups.left[1] - 0.01 || after.extra) wrong.add(`${where}: parlak hacmin yeri`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('cismin suyun altındaki kısmı taralıdır: üst kenarı su yüzeyi, tam batıkta cismin üstü; alt kenarı cismin altı', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      // Batan pay: yüzen köpük 0,2 ve buz 0,9; ipte yarı batmış kaya; ipte, dipte ve suyun içinde asılı tam batık cisim
      const cases = [[{ path: 100, rho: 200 }, 0.2], [{ path: 100, rho: 900 }, 0.9], [{ path: 70 }, 0.5], [{ path: 90 }, 1], [{ path: 100 }, 1], [{ path: 100, rho: 1000 }, 1]] as const;
      for (const [patch, share] of cases) {
        const { wet, body, surface } = read(l, draw(l, patch));
        const where = `${width} ${JSON.stringify(patch)}`;
        const [top, height] = [Math.max(surface, body.top), body.bottom - body.top];
        if (!wet || Math.abs(wet.top - top) > 0.6 || Math.abs(wet.bottom - body.bottom) > 0.3) wrong.add(`${where}: ${wet?.top} ${wet?.bottom} yerine ${top} ${body.bottom}`);
        if (Math.abs((body.bottom - top) / height - share) > 0.1) wrong.add(`${where}: batan pay ${share} olmalı`);
      }
      for (const patch of [{}, { path: 40 }]) if (read(l, draw(l, patch)).wet) wrong.add(`${width} ${JSON.stringify(patch)}: kuru cisim taralı`);
    }
    expect([...wrong]).toEqual([]);
  });

  it('cetvelin sayıları kabın kendi ölçeğindedir: 0 tabanda, 200 tabanın 200 mm üstünde', () => {
    for (const width of WIDTHS) {
      const { shapes, texts } = draw(layoutFor(width), {});
      const [tank] = strokes(shapes, THEME.muted, 2);
      const mm = (tank!.right - tank!.left) / 400;
      const heights = texts.filter(({ text, right }) => /^\d+$/.test(text) && right < tank!.left).map(({ text, top, bottom }) => [text, Math.round((tank!.bottom - (top + bottom) / 2) / mm)]);
      expect(heights, String(width)).toEqual([['0', 0], ['50', 50], ['100', 100], ['150', 150], ['200', 200]]);
    }
  });

  it('ağırlık oku aşağı, kaldırma oku yukarıdır; boyları aynı ölçekte kuvvetle orantılıdır', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      // En ağır cisim 4 L ve 3000 kg/m³'tür: 117,72 N, çizimde en uzun ok.
      const scale = read(l, draw(l, { v: 4, rho: 3000 })).weight!.length / 117.72;
      expect(scale * 117.72).toBeGreaterThan(70);
      for (const v of [1, 3, 4]) for (const rho of [600, 1000, 2000, 2700]) for (const path of [0, 8, 40, 70, 90, 100]) {
        const where = `${width} ${v} ${rho} ${path}`;
        const { q } = stateOf({ v, rho, path });
        const { weight, lift, body, hull } = read(l, draw(l, { v, rho, path }));
        if (!weight || !weight.down || Math.abs(weight.length - hand(v, rho).weight * scale) > 0.6 || Math.abs(weight.tail - body.y) > 0.6) wrong.add(`${where}: ağırlık`);
        if (Math.abs((q.buoyancy as number) - 9.81 * (q.submerged as number)) > 1e-9) wrong.add(`${where}: Arşimet`);
        if (q.buoyancy === 0 ? lift !== null : !lift || lift.down || Math.abs(lift.length - (q.buoyancy as number) * scale) > 0.6) wrong.add(`${where}: kaldırma`);
        // Su sandalı altından, sudaki cismi kendi üstünde iter.
        if (lift && path < 15 && !(lift.tip > hull.bottom && lift.tip < hull.bottom + 5 && lift.x > hull.left && lift.x < hull.right)) wrong.add(`${where}: kaldırma teknenin altında değil`);
        if (lift && path > 15 && !(Math.abs(lift.tail - body.y) < 0.6 && lift.x > body.left && lift.x < body.right)) wrong.add(`${where}: kaldırma cisimde değil`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
    // Yüzen cisimde iki ok eşit, dipteki kayada kaldırma ağırlıktan kısadır.
    const l = layoutFor(332);
    const [floats, sinks] = [read(l, draw(l, { path: 100, rho: 900 })), read(l, draw(l, { path: 100 }))];
    expect(floats.lift!.length).toBeCloseTo(floats.weight!.length, 6);
    expect(sinks.lift!.length / sinks.weight!.length).toBeCloseTo(1000 / 2700, 3);
  });

  it('cisim yol boyunca sandaldan suya gider; ip yalnızca vinç yük taşırken vardır ve cismin üstüne iner', () => {
    const l = layoutFor(332);
    const at = (path: number, rho = 2700) => read(l, draw(l, { path, rho }));
    const xs = [0, 15, 30, 36, 45, 60, 100].map((path) => at(path).body.x);
    expect(xs[0]).toBe(xs[2]);
    expect(xs[3]).toBeGreaterThan(xs[2]!);
    expect(xs[4]).toBeGreaterThan(xs[3]!);
    expect(new Set(xs.slice(4)).size).toBe(1);
    // Önce teknenin kenarının üstüne çıkar, sonra suya iner; suya girdikçe daha derindedir.
    expect(at(30).body.bottom).toBeLessThan(at(30).hull.top);
    const depths = [60, 70, 80, 90, 100].map((path) => at(path).body.bottom);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    expect(depths[4]).toBeCloseTo(l.tank.floor, 6);
    for (const rho of [900, 2700]) {
      expect([at(0, rho).rope, at(100, rho).rope]).toEqual([undefined, undefined]);
      for (const path of [1, 15, 40, 99]) {
        const { rope, body } = at(path, rho);
        expect([rope!.points[0]![0], rope!.points[0]![1]], `${rho} ${path}`).toEqual([expect.closeTo(body.x, 6), expect.closeTo(body.top, 6)]);
        expect(rope!.top).toBeLessThan(body.top);
      }
    }
  });

  it('yazılar hiçbir durumda birbirine, cisme, tekneye ve oklara binmez, tuvalden taşmaz; kuvvetler ve hacimler hep yazılır', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    /** Çizgi parçası kutunun içinden geçiyor mu? */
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
      const ends = width === 262 || width === 332 || width === 842;
      const paths = ends ? [0, 4, 12, 15, 20, 33, 38, 45, 52, 60, 64, 70, 78, 86, 99, 100] : [0, 8, 24, 40, 55, 68, 85, 100];
      for (const v of ends ? [1, 1.5, 3, 4] : [1, 4]) for (const rho of ends ? [200, 1000, 1100, 2700, 3000] : [200, 1300, 3000]) for (const path of paths) {
        const water = rho === 1100 ? 'sea' : 'fresh';
        const { scene } = stateOf({ v, rho, path, water });
        const { shapes } = draw(l, { v, rho, path, water });
        const body = shapes.find((s) => s.kind === 'stroke' && s.color === THEME.text && s.lineWidth === 1.5)!;
        const lines = shapes.filter((s) => s.kind === 'stroke' && s.points.length > 1 && [THEME.dynamic, THEME.text, THEME.staticColor, THEME.warn].includes(s.color));
        for (const [name, measure] of measures) {
          const labels = placeLabels(l, scene, measure);
          const where = `${width} ${name} ${v} ${rho} ${path}`;
          const needed = ['header', 'weight', 'volume-0', 'volume-1', 'cup-0', 'cup-1', ...(scene.buoyancy > 0 ? ['buoyancy'] : []), ...(scene.texts.rest ? ['rest'] : [])];
          for (const id of needed) if (!labels.some((label) => label.id === id)) failures.add(`${where}: ${id} yok`);
          labels.forEach((label, i) => {
            const { box, id } = label;
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} ile ${other.id}`);
            if (overlaps(box, body, 0)) failures.add(`${where}: ${id} cismin üstünde`);
            if (lines.some((s) => crosses(s.points, box))) failures.add(`${where}: ${id} bir çizginin üstünde`);
          });
        }
      }
    }
    expect([...failures].slice(0, 15), `${failures.size} ihlal`).toEqual([]);
  });

  it('kilitliyken kuvvet, başlangıç çizgisi, taralı hacim ve ölçü kabı çizilmez; yazılan sayılar yalnızca cetvelindir', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const patch of [{}, { path: 100 }, { path: 100, rho: 900 }]) {
        const recording = draw(l, patch, true);
        const { shapes, texts } = recording;
        const drawn = read(l, recording);
        expect([drawn.weight, drawn.lift, drawn.start, drawn.extra, drawn.now, drawn.ever], `${width} ${JSON.stringify(patch)}`).toEqual([null, null, undefined, undefined, [], []]);
        expect(shapes.filter((s) => s.left > l.tank.right + 1)).toEqual([]);
        expect(texts.map(({ text }) => text).filter((text) => !['0', '50', '100', '150', '200', 'mm', 'sandal', 'vinç'].includes(text))).toEqual([]);
      }
    }
  });

  it('tuvaldeki sayılar tablonunkilerdir; her ad, gösterdiği okla ve çizgiyle aynı renktedir', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      for (const patch of [{}, { path: 8 }, { path: 90 }, { path: 100 }, { path: 100, rho: 900 }, { path: 100, v: 1, rho: 3000, water: 'sea' as const }]) {
        const { params, q } = stateOf(patch);
        const { texts, shapes } = draw(l, patch);
        const table = Object.fromEntries(readoutRows(params, q, false).map((row) => [row.id, row.value]));
        const where = `${width} ${JSON.stringify(patch)}`;
        const ink = Object.fromEntries(texts.map(({ text, color }) => [plain(text), color]));
        expect(ink[plain(`W ${table.weight!.split(' (')[0]}`)], where).toBe(THEME.text);
        expect(ink[plain(`F_k ${table.buoyancy}`)], where).toBe(THEME.staticColor);
        expect(ink[plain(`su ${table.level}`)], where).toBe(THEME.text);
        // "taban: 50,0 N" tabloda, "taban 50,0 N" çizimde
        if (table.rest !== 'yok') expect(ink[plain(table.rest!.replace(':', ''))], where).toBe(THEME.muted);
        if (ink['başta']) expect(ink['başta'], where).toBe(THEME.warn);
        // Batan hacim, cismin o an durduğu yerin ölçü kabında yazar.
        if (patch.path !== 8) expect(texts.some(({ text }) => text === table.submerged), where).toBe(true);
        expect([fills(shapes, THEME.text).filter((s) => s.points.length === 3), fills(shapes, THEME.staticColor)].map((list) => list.length), where).toEqual([1, 1]);
      }
    }
    expect(draw(layoutFor(842), { path: 100 }).texts.map(({ text }) => text)).toContain('başta');
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['force', 'weight', 'hatch', 'start']);
  });
});

describe('kabın metinleri', () => {
  const table = (patch: Patch, locked = false) => {
    const { params, q } = stateOf(patch);
    return readoutRows(params, q, locked).map((row) => plain(`${row.label} ${row.symbol}`.trim() + `: ${row.value}`));
  };

  it('tablo: kaya sandalda, ipte ve dipte; yüzen cisimde kalanı taşıyan yoktur; kilitliyken bütün okumalar "—"', () => {
    expect(table({})).toEqual([
      'Ağırlık W: 79,5 N (8,1 kg)',
      'Batan hacim V_b: 8,1 L',
      'Kaldırma kuvveti F_k: 79,5 N',
      'Kalanı taşıyan W − F_k: yok',
      'Cismin batan oranı V_b/V: —',
      'Su düzeyi: başladığı yerde',
      'Durum: Cisim sandalda',
    ]);
    expect(table({ path: 90 }).slice(1)).toEqual(['Batan hacim V_b: 3 L', 'Kaldırma kuvveti F_k: 29,4 N', 'Kalanı taşıyan W − F_k: ip: 50,0 N', 'Cismin batan oranı V_b/V: 1,00', 'Su düzeyi: 32 mm alçaldı', 'Durum: Cisim ipte, tamamen suda']);
    expect(table({ path: 100 }).slice(3)).toEqual(['Kalanı taşıyan W − F_k: taban: 50,0 N', 'Cismin batan oranı V_b/V: 1,00', 'Su düzeyi: 32 mm alçaldı', 'Durum: Cisim dipte']);
    expect(table({ path: 100, rho: 900 })).toEqual([
      'Ağırlık W: 26,5 N (2,7 kg)',
      'Batan hacim V_b: 2,7 L',
      'Kaldırma kuvveti F_k: 26,5 N',
      'Kalanı taşıyan W − F_k: yok',
      'Cismin batan oranı V_b/V: 0,90',
      'Su düzeyi: başladığı yerde',
      'Durum: Cisim yüzüyor',
    ]);
    const state = (patch: Patch) => table(patch).at(-1);
    expect([state({ path: 7 }), state({ path: 40 }), state({ path: 70 }), state({ path: 100, rho: 1000 })]).toEqual(['Durum: Cisim sandalda, ip geriliyor', 'Durum: Cisim ipte, suyun dışında', 'Durum: Cisim ipte, bir kısmı suda', 'Durum: Cisim suyun içinde asılı kalıyor']);
    // Yuvarlanınca sıfır çıkan iniş "0 mm alçaldı" diye yazılmaz.
    expect(table({ path: 100, v: 1, rho: 1100, water: 'sea' })[5]).toBe("Su düzeyi: 1 mm'den az alçaldı");
    expect(new Set(table({}, true).map((row) => row.split(': ')[1]))).toEqual(new Set(['—']));
    expect(plain(CONSTANTS)).toBe('V_b cismin batırdığı hacimdir: cisim sandaldayken sandalın onun yüzünden fazladan batan kısmı, sudayken cismin kendi batan kısmı. Kap hep 40 cm × 40 cm tabanlı, boş sandal 1,5 kg; kaba su eklenmez.');
    expect(symbolParts('W − F_k')).toEqual(['W − F', 'k']);
  });

  it('tuvalin metni sandalda, havada, ipte, dipte ve yüzerken doğrudur; kilitliyken kuvvet ve düzey söylemez', () => {
    const say = (patch: Patch, locked = false) => {
      const { params, q } = stateOf(patch);
      return plain(stageLabel(params, q, locked));
    };
    const setup = (state: string, body = 'hacmi 3 L, yoğunluğu 2700 kg/m³') => `Su dolu bir kapta oyuncak bir sandal, üstünde bir vinç. ${state}; ${body}.`;
    const cups = 'Yandaki iki ölçü kabı: cisim sandaldayken 8,1 L, suya bırakılınca 3 L suyun yerini alır.';
    expect(say({})).toBe(`${setup('Cisim sandalda')} Aşağı ok ağırlık, 79,5 N; sandalın altındaki yukarı ok kaldırma, 79,5 N. Su başladığı yerde. ${cups}`);
    expect(say({ path: 40 })).toBe(`${setup('Cisim ipte, suyun dışında')} Aşağı ok ağırlık, 79,5 N; kaldırma sıfır, yukarı ok yok. Kalan 79,5 N yükü ip taşıyor. Su 51 mm alçaldı. ${cups}`);
    expect(say({ path: 90 })).toBe(`${setup('Cisim ipte, tamamen suda')} Aşağı ok ağırlık, 79,5 N; yukarı ok kaldırma, 29,4 N. Kalan 50,0 N yükü ip taşıyor. Su 32 mm alçaldı. ${cups}`);
    expect(say({ path: 100 })).toBe(`${setup('Cisim dipte')} Aşağı ok ağırlık, 79,5 N; yukarı ok kaldırma, 29,4 N. Kalan 50,0 N yükü taban taşıyor. Su 32 mm alçaldı. ${cups}`);
    expect(say({ path: 100, rho: 200, v: 1 })).toBe(`${setup('Cisim yüzüyor', 'hacmi 1 L, yoğunluğu 200 kg/m³')} Aşağı ok ağırlık, 2,0 N; yukarı ok kaldırma, 2,0 N. Su başladığı yerde. Yandaki iki ölçü kabı: cisim iki yerde de 0,2 L suyun yerini alır.`);
    expect(say({}, true)).toBe(`${setup('Cisim sandalda')} Kuvvetler, suyun düzeyi ve ölçü kapları tahminden sonra çizilir.`);
    // Aralığın her yerinde: kalanı yalnızca varsa ve onu taşıyan adıyla, ok yalnızca çiziliyorsa, iniş yalnızca su indiyse anılır.
    const wrong: string[] = [];
    for (let path = 0; path <= 100; path += 1) for (const v of [1, 4]) for (const rho of [200, 1000, 1100, 3000]) {
      const [text, { mass, inWater }] = [say({ path, v, rho }), hand(v, rho)];
      const [sinks, dry] = [rho > 1000, path >= 15 && path <= 60];
      const facts = {
        taban: [text.includes('yükü taban taşıyor'), path === 100 && sinks],
        ip: [text.includes('yükü ip taşıyor'), path > 0 && path < 100],
        okYok: [text.includes('yukarı ok yok'), dry],
        altında: [text.includes('sandalın altındaki yukarı ok'), path < 15],
        iniş: [text.includes('alçaldı'), path > 0 && (path < 100 || mass > inWater)],
        kaplar: [text.includes('iki yerde de'), !sinks],
      };
      for (const [fact, [said, real]] of Object.entries(facts)) if (said !== real) wrong.push(`${path} ${v} ${rho}: ${fact}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('özet dört kontrolle de değişir; kilitliyken yalnızca cismi ve suyu söyler', () => {
    const say = (patch: Patch, locked = false) => {
      const { params, q } = stateOf(patch);
      return plain(summaryText(params, q, locked));
    };
    expect(say({ path: 100 })).toBe('Cisim dipte. Hacmi 3 L, yoğunluğu 2700 kg/m³, suyunki 1000 kg/m³. Ağırlık 79,5 N, batan hacim 3 L, kaldırma 29,4 N, kalan 50,0 N yükü taban taşıyor. Su 32 mm alçaldı.');
    expect(say({ path: 100, rho: 900 })).toBe('Cisim yüzüyor. Hacmi 3 L, yoğunluğu 900 kg/m³, suyunki 1000 kg/m³. Ağırlık 26,5 N, batan hacim 2,7 L, kaldırma 26,5 N. Su başladığı yerde.');
    expect(new Set([say({}), say({ path: 5 }), say({ rho: 2800 }), say({ v: 3.5 }), say({ water: 'sea' })]).size).toBe(5);
    expect(say({}, true)).toBe('Cisim sandalda. Hacmi 3 L, yoğunluğu 2700 kg/m³, suyunki 1000 kg/m³.');
  });
});
