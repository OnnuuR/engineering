import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAX_TRANS, PLATE, SLAB, STILL, T_AXIS, computeLayout, curveOf, motionAt, type Layout, type Motion } from '@/components/sims/isolation/geometry';
import { labelBox, sceneLabels } from '@/components/sims/isolation/labels';
import { LEGEND, drawScene } from '@/components/sims/isolation/renderer';
import { readoutRows, stageLabel, summaryText, transText } from '@/components/sims/isolation/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { ISOLATION_RANGES, REFERENCE_ZETA, isolationSim } from '@/lib/sim/isolation.sim';
import { recordingCanvas, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.isolation!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const RS = grid(ISOLATION_RANGES.r);
const ZETAS = grid(ISOLATION_RANGES.zeta);
const solve = (r: number, zeta: number) => isolationSim.solve({ r, zeta });
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [FLOOR, DEVICE] = [THEME.staticColor, THEME.dynamic];

/** Ürünün işlevlerinden bağımsız iletilebilirlik ve gecikme (karmaşık bölme) */
const byHand = (r: number, zeta: number) => {
  const [s, d] = [2 * zeta * r, 1 - r * r];
  const [re, im] = [(d + s * s) / (d * d + s * s), (s * d - s) / (d * d + s * s)];
  return { trans: Math.sqrt(re * re + im * im), lag: Math.atan2(-im, re) };
};

function draw(l: Layout, r: number, zeta: number, { locked = false, motion = STILL }: { locked?: boolean; motion?: Motion } = {}): Recording {
  const q = solve(r, zeta);
  const trans = q.trans as number;
  const { ctx, recording } = recordingCanvas();
  const live = locked ? null : { r, trans, motion, curve: curveOf(l, zeta), reference: curveOf(l, REFERENCE_ZETA) };
  drawScene(ctx, l, { labels: sceneLabels(l, locked ? null : { trans, text: transText(q) }), zeta, live }, THEME);
  return recording;
}

/** Çizilenin kendisinden okunan nesneler: zeminin üst yüzü, tabla, iki çubuk, eğriler, vida, nokta. */
function read(l: Layout, { shapes, texts }: Recording) {
  const rects = shapes.filter((shape) => shape.kind === 'fillRect');
  const wide = (color: string) => rects.find((shape) => shape.color === color && shape.right - shape.left > 90)!;
  const bar = (color: string) => rects.find((shape) => shape.color === color && shape.right - shape.left <= 30)!;
  const lines = shapes.filter((shape) => shape.kind === 'stroke' && shape.points.length > 100);
  const discs = shapes.filter((shape) => shape.kind === 'fill' && shape.points.length === 2);
  const center = (shape: Box) => [(shape.left + shape.right) / 2, (shape.top + shape.bottom) / 2] as const;
  /** Eksenin sayıları: çizim, yazdığı sayılara göre okunur. */
  const tick = (text: string, axis: 'r' | 'T') =>
    texts.filter((item) => item.text === text).map(center).find(([x, y]) => (axis === 'r' ? y > l.plot.y + l.plot.h : x < l.plot.x && x > l.plot.x - 20))!;
  const [r1, r3, t0, t2] = [tick('1', 'r')[0], tick('3', 'r')[0], tick('0', 'T')[1], tick('2', 'T')[1]];
  return {
    floor: wide(FLOOR),
    plate: wide(DEVICE),
    floorBar: bar(FLOOR),
    deviceBar: bar(DEVICE),
    solid: lines.find((shape) => shape.color === DEVICE),
    faint: lines.find((shape) => shape.color !== DEVICE),
    screw: discs.find((shape) => shape.color !== DEVICE),
    dot: discs.find((shape) => shape.color === DEVICE),
    /** Mikroskobun ayağının altı: gövde renkli dikdörtgenlerin en aşağıdaki kenarı */
    foot: Math.max(...rects.filter((shape) => shape.color === THEME.surface).map((shape) => shape.bottom)),
    rOf: (x: number) => 1 + (2 * (x - r1)) / (r3 - r1),
    transOf: (y: number) => (2 * (t0 - y)) / (t0 - t2),
    center,
  };
}

describe('titreşim yalıtımı sahnesi: ölçek', () => {
  it('zeminin çubuğu her durumda T = 1 boyundadır, cihazınki onun T katı; ikisi eğriyle aynı ölçektedir', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const r of [0.1, 0.95, 1, 1.4, 1.45, 3, 3.5])
        for (const zeta of [0.2, 0.5, 1]) {
          const { floorBar, deviceBar, transOf, dot, center } = read(l, draw(l, r, zeta));
          const height = (box: Box) => box.bottom - box.top;
          const { trans } = byHand(r, zeta);
          const unit = height(floorBar);
          const where = `${width} r ${r} ζ ${zeta}`;
          if (Math.abs(unit - l.unit) > 1e-9 || Math.abs(height(deviceBar) - trans * unit) > 1e-6) failures.push(`${where}: çubuk`);
          if (Math.abs(floorBar.bottom - deviceBar.bottom) > 1e-9) failures.push(`${where}: çubukların tabanı`);
          if (Math.abs(transOf(0) - transOf(unit) - 1) > 1e-6) failures.push(`${where}: eğrinin ölçeği`);
          if (Math.abs(transOf(center(dot!)[1]) - trans) > 1e-6) failures.push(`${where}: nokta`);
          // Genişte çubuklar eğrinin tabanına oturur: tepeleri T = 1 çizgisi ve nokta yüksekliğindedir.
          if (!l.compact && Math.abs(transOf(floorBar.top) - 1) + Math.abs(transOf(deviceBar.top) - trans) > 1e-6) failures.push(`${where}: çubuk ile eğri`);
        }
    }
    expect(failures).toEqual([]);
  });

  it('telefonda ana etki: gösteri cihazın çubuğunu üç katına çıkarır, eğrinin tepesini en az 90 px indirir', () => {
    for (const width of [262, 332]) {
      const l = layoutFor(width);
      const bar = (zeta: number) => {
        const { deviceBar } = read(l, draw(l, 3, zeta));
        return deviceBar.bottom - deviceBar.top;
      };
      expect(bar(1) / bar(0.2)).toBeCloseTo(byHand(3, 1).trans / byHand(3, 0.2).trans, 6);
      expect(bar(0.2)).toBeGreaterThan(11);
      expect(bar(1) - bar(0.2)).toBeGreaterThan(24);
      const crest = (zeta: number) => read(l, draw(l, 3, zeta)).solid!.top;
      expect(crest(1) - crest(0.2)).toBeGreaterThan(90);
    }
  });

  it('en büyük genlikte sahne tuvalin, eğri eksenin içindedir; hareket çubuklara, yazılara ve kenara değmez', () => {
    expect(MAX_TRANS).toBeLessThan(T_AXIS);
    expect(Math.max(...RS.flatMap((r) => ZETAS.map((zeta) => byHand(r, zeta).trans)))).toBeLessThanOrEqual(MAX_TRANS);
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { cx, plate, floor, halfW, device } = l.mount;
      expect(l.shake, `${width}`).toBeGreaterThanOrEqual(14);
      expect(plate - device - MAX_TRANS * l.shake).toBeGreaterThanOrEqual(3);
      expect(floor + l.shake + SLAB).toBeLessThanOrEqual(l.bars.base);
      expect(cx - halfW - 12).toBeGreaterThanOrEqual(0);
      expect(cx + halfW + 12).toBeLessThan(l.bars.floorX - l.bars.halfW - 8);
      // Yay hiçbir durumda sıfıra inmez.
      let shortest = Infinity;
      for (const r of RS)
        for (const zeta of [0.2, 0.25, 1])
          for (let a = 0; a < 2 * Math.PI; a += 0.1) {
            const { trans, lag } = byHand(r, zeta);
            shortest = Math.min(shortest, floor - plate + l.shake * (trans * Math.cos(a - lag) - Math.cos(a)));
          }
      expect(shortest).toBeGreaterThan(10);
    }
  });
});

describe('titreşim yalıtımı sahnesi: çizimin yönü ve anlamı', () => {
  it('zemin ve cihaz modelin söylediği yerdedir: yavaş sarsıntıda aynı yöne, hızlı sarsıntıda ters yöne oynarlar', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const rest = read(l, draw(l, 3, 0.2));
      for (const [r, zeta] of [[0.2, 0.2], [1, 0.2], [3.5, 0.2], [3, 1]] as const) {
        const { trans, lag } = byHand(r, zeta);
        for (const angle of [0, 1, 2.5, 4]) {
          const now = read(l, draw(l, r, zeta, { motion: motionAt(l, { r, zeta }, angle) }));
          // Tuvalde yukarı, y'nin azalmasıdır.
          expect(rest.floor.top - now.floor.top).toBeCloseTo(l.shake * Math.cos(angle), 6);
          expect(rest.plate.top - now.plate.top).toBeCloseTo(l.shake * trans * Math.cos(angle - lag), 6);
          // Mikroskop tablanın üstünde durur ve onunla birlikte gider.
          expect(now.foot).toBeCloseTo(now.plate.top, 6);
        }
      }
      const up = (r: number) => {
        const now = read(l, draw(l, r, 0.2, { motion: motionAt(l, { r, zeta: 0.2 }, 0) }));
        return [Math.sign(rest.floor.top - now.floor.top), Math.sign(rest.plate.top - now.plate.top)];
      };
      expect([up(0.2), up(3.5)]).toEqual([[1, 1], [1, -1]]);
    }
  });

  it('yay iki ucundan bağlıdır, piston silindirin içindedir; sıvı sönümle koyulaşır', () => {
    const l = layoutFor(332);
    const fluid = (zeta: number, motion: Motion) => {
      const { shapes } = draw(l, 1, zeta, { motion });
      const { floor, plate } = read(l, { shapes, texts: draw(l, 1, zeta).texts });
      const spring = shapes.find((shape) => shape.kind === 'stroke' && shape.points.length === 12)!;
      expect(spring.points[0]![1]).toBeCloseTo(floor.top, 9);
      expect(spring.points.at(-1)![1]).toBeCloseTo(plate.bottom, 9);
      const liquid = shapes.find((shape) => shape.kind === 'fillRect' && Math.abs(shape.right - shape.left - 14) < 1e-9)!;
      const rod = shapes.find((shape) => shape.kind === 'stroke' && shape.points.length === 8)!;
      const [piston, end] = [rod.points[4]![1], rod.points.at(-1)![1]];
      expect(end).toBeCloseTo(plate.bottom, 9);
      expect(piston).toBeGreaterThan(liquid.top - 1);
      expect(piston).toBeLessThan(liquid.bottom);
      return Number(/\/ ([\d.]+)\)/.exec(liquid.color)![1]);
    };
    for (const angle of [0, 1.5, 3, 4.5]) fluid(0.2, motionAt(l, { r: 1, zeta: 0.2 }, angle));
    expect(fluid(1, STILL)).toBeGreaterThan(fluid(0.5, STILL));
    expect(fluid(0.5, STILL)).toBeGreaterThan(fluid(0.2, STILL));
  });

  it('makas: iki eğri vidada kesişir; dolu eğri solda soluğun altında, sağda üstündedir ve modeli izler', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const zeta of [0.35, 0.6, 1]) {
        const { solid, faint, screw, rOf, transOf, center } = read(l, draw(l, 3, zeta));
        for (const [curve, damping] of [[solid!, zeta], [faint!, 0.2]] as const)
          for (const [x, y] of curve.points) expect(Math.abs(transOf(y) - byHand(rOf(x), damping).trans)).toBeLessThan(1e-6);
        const [x, y] = center(screw!);
        expect([rOf(x), transOf(y)]).toEqual([expect.closeTo(Math.SQRT2, 6), expect.closeTo(1, 6)]);
        const at = (curve: typeof solid, r: number) => {
          const found = curve!.points.reduce((a, b) => (Math.abs(rOf(b[0]) - r) < Math.abs(rOf(a[0]) - r) ? b : a));
          return transOf(found[1]);
        };
        for (const curve of [solid, faint]) expect(at(curve, Math.SQRT2)).toBeCloseTo(1, 6);
        expect(at(solid, 1)).toBeLessThan(at(faint, 1) - 0.5);
        expect(at(solid, 3)).toBeGreaterThan(at(faint, 3) + 0.05);
      }
      // Açılışta iki eğri üst üstedir.
      const open = read(l, draw(l, 3, 0.2));
      expect(open.solid!.points.filter(([x, y], i) => { const [u, v] = open.faint!.points[i]!; return Math.abs(x - u) + Math.abs(y - v) > 1e-9; })).toEqual([]);
    }
  });

  it('bölgeler: "büyütür" vidanın solunda kırmızı, "yalıtır" sağında yeşil zemindedir; T = 1 çizgisi zeminin rengindedir', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      const recording = draw(l, 3, 1);
      const { rOf, transOf, screw, center } = read(l, recording);
      const [limit] = center(screw!);
      const tint = (rgb: string) => recording.shapes.filter((shape) => shape.kind === 'fillRect' && shape.color.startsWith(`rgb(${rgb} /`));
      const [amplify, isolate] = [tint('255 123 123'), tint('95 211 141')];
      expect([amplify.length, isolate.length]).toEqual([2, 2]);
      for (const box of amplify) expect([rOf(box.left), box.right]).toEqual([expect.closeTo(0, 6), expect.closeTo(limit, 6)]);
      for (const box of isolate) expect([box.left, rOf(box.right)]).toEqual([expect.closeTo(limit, 6), expect.closeTo(3.5, 6)]);
      const word = (text: string) => recording.texts.find((item) => item.text === text)!;
      expect([word('büyütür').right <= limit, word('yalıtır').left >= limit]).toEqual([true, true]);
      const one = recording.shapes.find((shape) => shape.kind === 'stroke' && shape.color === FLOOR && shape.dash.length > 0 && Math.abs(rOf(shape.left)) < 1e-6)!;
      expect([transOf(one.top), transOf(one.bottom), rOf(one.right)]).toEqual([expect.closeTo(1, 6), expect.closeTo(1, 6), expect.closeTo(3.5, 6)]);
    }
  });

  it('nokta şimdiki frekans oranındadır; genişte çubuğun tepesinden noktaya giden iz aynı yüksekliktedir', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      for (const [r, zeta] of [[0.1, 1], [1, 0.2], [3.5, 0.4]] as const) {
        const recording = draw(l, r, zeta);
        const { dot, rOf, center, deviceBar } = read(l, recording);
        const [x, y] = center(dot!);
        expect(rOf(x)).toBeCloseTo(r, 6);
        const guide = recording.shapes.find((shape) => shape.kind === 'stroke' && shape.color.startsWith('rgb(255 157 77') && shape.points.length === 2);
        expect(guide === undefined).toBe(l.compact);
        if (guide) expect([guide.left, guide.top, guide.bottom, guide.right < x]).toEqual([expect.closeTo(deviceBar.right, 6), expect.closeTo(y, 6), expect.closeTo(y, 6), true]);
      }
    }
  });

  it('tuvaldeki sayılar tablodakidir; lejantın renkleri çizimin renkleridir', () => {
    const l = layoutFor(332);
    for (const [r, zeta, text] of [[3, 0.2, '0,19'], [3, 1, '0,61'], [1, 0.2, '2,69']] as const) {
      const { texts } = draw(l, r, zeta);
      const value = readoutRows(solve(r, zeta), false)[0]!.value;
      expect(value).toBe(text);
      expect(texts.map((item) => item.text)).toEqual(expect.arrayContaining([`T = ${text}`, text]));
      // Çubuğun üstündeki sayı cihazın çubuğunun üstünde, "1" zemininkinin üstündedir.
      const { floorBar, deviceBar } = read(l, draw(l, r, zeta));
      const over = (label: string, box: Box) => texts.some((item) => item.text === label && item.bottom < box.top && box.top - item.bottom < 8 && item.left < box.right && item.right > box.left);
      expect([over('1', floorBar), over(text, deviceBar)]).toEqual([true, true]);
    }
    const source = readFileSync(path.resolve('src/components/sims/isolation/IsolationView.svelte'), 'utf8');
    const swatch = (name: string) => new RegExp(`\\.swatch--${name} \\{\\s*([^}]+?)\\s*\\}`).exec(source)![1]!.replace(/\s+/g, ' ');
    expect(LEGEND.map((item) => [item.swatch, swatch(item.swatch)])).toEqual([
      ['floor', 'background: var(--c-static);'],
      ['device', 'background: var(--c-dynamic);'],
      ['reference', 'background: color-mix(in srgb, var(--c-dynamic) 50%, transparent);'],
      ['screw', 'border: 2px solid var(--text); border-radius: 50%;'],
    ]);
    const { floor, plate, floorBar, deviceBar, solid, faint } = read(l, draw(l, 3, 1));
    expect([floor, floorBar].map(({ color }) => color)).toEqual([FLOOR, FLOOR]);
    expect([plate, deviceBar, solid!].map(({ color }) => color)).toEqual([DEVICE, DEVICE, DEVICE]);
    expect(faint!.color).toBe('rgb(255 157 77 / 0.5)');
    expect(plate.bottom - plate.top).toBe(PLATE);
  });

  it('kilitliyken cihaz, çubuğu, bölgeler, eğriler, vida ve değer çizilmez; zemin durur', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const recording = draw(l, 3, 0.2, { locked: true });
      const { shapes, texts } = recording;
      expect(shapes.filter((shape) => /#ff9d4d|255 157 77|255 123 123|95 211 141/.test(shape.color))).toEqual([]);
      expect(shapes.filter((shape) => shape.points.length > 20 || (shape.kind === 'fill' && shape.points.length === 2))).toEqual([]);
      expect(texts.map(({ text }) => text)).toEqual(['yay', 'sönümleyici', 'zemin', '1', '0', '1', '2', 'T', '1', '√2', '2', '3', 'frekans oranı r']);
      expect([read(l, recording).floor.top, read(l, recording).plate]).toEqual([l.mount.floor, undefined]);
    }
  });
});

describe('titreşim yalıtımı sahnesi: yazılar', () => {
  it('bütün ızgarada birbirine, eğriye, noktaya, çubuklara ve oynayan parçalara binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { cx, plate, floor, halfW, device } = l.mount;
      const { base, floorX, deviceX, halfW: bar } = l.bars;
      const reach = MAX_TRANS * l.shake;
      const moving: Array<[string, Box]> = [
        ['cihaz', { left: cx - halfW, right: cx + halfW, top: plate - device - reach, bottom: floor }],
        ['zemin', { left: cx - halfW - 12, right: cx + halfW + 12, top: floor - l.shake, bottom: floor + l.shake + SLAB }],
        ['zeminin çubuğu', { left: floorX - bar, right: floorX + bar, top: base - l.unit, bottom: base }],
      ];
      const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
      const curves = ZETAS.map((zeta) => [zeta, curveOf(l, zeta)] as const);
      for (const [name, measure] of measures) {
        const where = `${width} ${name}`;
        const seen = new Set<string>();
        for (const r of RS)
          for (const zeta of ZETAS) {
            const q = solve(r, zeta);
            const trans = q.trans as number;
            const text = transText(q);
            const bars: Array<[string, Box]> = [['cihazın çubuğu', { left: deviceX - bar, right: deviceX + bar, top: base - trans * l.unit, bottom: base }]];
            const boxes = sceneLabels(l, { trans, text }).map((label) => [label.id, labelBox(label, measure)] as const);
            // Aynı yerdeki aynı yazılar bir kez taranır.
            const key = JSON.stringify(boxes);
            if (seen.has(key)) continue;
            seen.add(key);
            boxes.forEach(([id, box], i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
              for (const [shape, b] of [...moving, ...bars]) if (overlaps(box, b, 0)) failures.add(`${where}: ${id}, ${shape} üstünde`);
            });
          }
        const fixed = sceneLabels(l, { trans: 1, text: '2,73' }).map((label) => [label.id, labelBox(label, measure)] as const);
        for (const [zeta, curve] of curves)
          for (const [x, y] of curve) {
            // 7 px: noktanın yarıçapı ve kenarı. Eksenin sayıları eğrinin dışındadır; noktanın onlara değmesi okunurluğu bozmaz.
            const dot = { left: x - 7, right: x + 7, top: y - 7, bottom: y + 7 };
            for (const [id, box] of fixed) if (!/^t\d$/.test(id) && overlaps(box, dot, 0)) failures.add(`${where}: ${id} eğrinin üstünde (ζ ${zeta})`);
          }
      }
    }
    expect([...failures]).toEqual([]);
  });
});

describe('titreşim yalıtımı metinleri', () => {
  const values = (r: number, zeta: number, locked = false) => readoutRows(solve(r, zeta), locked).map((row) => row.value);

  it('tablo: bölgeyi r söyler, soluk eğri ve tepe ayrı satırdadır; kilitliyken hepsi gizlidir', () => {
    expect(readoutRows(solve(3, 1), false).map(({ label, symbol }) => [label, symbol])).toEqual([
      ['İletilebilirlik', 'T'], ['Bölge', ''], ['Soluk eğri (ζ = 0,20)', ''], ['Eğrinin tepesi', ''],
    ]);
    expect(values(3, 1)).toEqual(['0,61', 'r > √2: yalıtır', '0,19', '1,15 (r = 0,71)']);
    expect(values(1, 0.2)).toEqual(['2,69', 'r < √2: büyütür', '2,69', '2,73 (r = 0,96)']);
    expect(values(1.4, 1)).toEqual(['1,00', 'r < √2: büyütür', '1,03', '1,15 (r = 0,71)']);
    expect(values(1.45, 1).slice(0, 2)).toEqual(['0,99', 'r > √2: yalıtır']);
    expect(values(3, 1, true)).toEqual(['—', '—', '—', '—']);
  });

  it('özet her kontrolle değişir; sınırın hemen altında "büyütür" denmez; kilitliyken modelin sonucunu söylemez', () => {
    expect(summaryText(solve(3, 1), false)).toBe('Frekans oranı 3,00, sönüm oranı 1,00: cihazın genliği zemininkinin 0,61 katı, ayak yalıtır. Eğrinin tepesi 1,15.');
    expect(summaryText(solve(0.1, 0.2), false)).toContain('1,01 katı, ayak sarsıntıyı büyütür.');
    expect(summaryText(solve(1.4, 1), false)).toContain('1,00 katı, ayak yalıtım sınırının hemen altında.');
    expect(new Set([[3, 0.2], [2.95, 0.2], [3, 0.25]].map(([r, zeta]) => summaryText(solve(r!, zeta!), false))).size).toBe(3);
    expect(summaryText(solve(3, 0.2), true)).toBe('Frekans oranı 3,00, sönüm oranı 0,20.');
  });

  it('tuvalin adı bütün ızgarada doğrudur: üst üste eğriye "keser" demez; kilitliyken sayı ve sonuç taşımaz', () => {
    expect(stageLabel(solve(3, 1), false)).toBe(
      'Yay ve sönümleyici üstünde duran mikroskop ve düşey sarsılan zemin. Frekans oranı 3,00, sönüm oranı 1,00: cihazın genliği zemininkinin 0,61 katı, ayak yalıtır. ' +
        'İletilebilirlik eğrisi, sönüm oranı 0,20 olan soluk eğriyi yalıtım sınırında keser: frekans oranı √2, iletilebilirlik 1. Değerler tabloda.',
    );
    expect(stageLabel(solve(3, 0.2), false)).toBe(
      'Yay ve sönümleyici üstünde duran mikroskop ve düşey sarsılan zemin. Frekans oranı 3,00, sönüm oranı 0,20: cihazın genliği zemininkinin 0,19 katı, ayak yalıtır. ' +
        'İletilebilirlik eğrisi, sönüm oranı 0,20 olan soluk eğriyle üst üstedir. Değerler tabloda.',
    );
    const failures: string[] = [];
    for (const r of RS)
      for (const zeta of ZETAS) {
        const label = stageLabel(solve(r, zeta), false);
        // Kesişme noktası yalnızca kesişen eğrilerle söylenir.
        const cross = /keser: frekans oranı √2, iletilebilirlik 1\./.test(label);
        if (/üst üstedir/.test(label) !== (zeta === 0.2) || cross !== (zeta > 0.2) || /√2/.test(label) !== cross) failures.push(`eğriler ${r} ${zeta}`);
        if (/ayak yalıtır/.test(label) !== r * r > 2) failures.push(`yalıtır ${r} ${zeta}`);
        if (/büyütür/.test(label) !== (r * r < 2 && byHand(r, zeta).trans >= 1.005)) failures.push(`büyütür ${r} ${zeta}`);
        if (!label.includes(`${byHand(r, zeta).trans.toFixed(2).replace('.', ',')} katı`)) failures.push(`değer ${r} ${zeta}`);
      }
    expect(failures).toEqual([]);
    expect(stageLabel(solve(3, 1), true)).not.toMatch(/\d|yalıtır|büyütür|katı|mikroskop/);
  });
});
