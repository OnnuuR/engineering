import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/workenergy/geometry';
import { labelBox } from '@/components/sims/workenergy/labels';
import { drawScene, labelsOf } from '@/components/sims/workenergy/renderer';
import { forceLine, readoutHeads, readoutRows, stageLabel, summaryText } from '@/components/sims/workenergy/text';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { workenergySim, type WorkParams } from '@/lib/sim/workenergy.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.workenergy!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const END: WorkParams = { x: 12.3, v: 70, mu: 0.8 };
const MUS = Array.from({ length: 11 }, (_, i) => Math.round((0.4 + i * 0.05) * 100) / 100);
const draw = (l: Layout, patch: Partial<WorkParams> = {}, locked = false) => {
  const params = { ...END, ...patch };
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { params, q: workenergySim.solve({ ...params }), locked }, THEME);
  return recording;
};
/** Fren kuvveti [kN] ve enerjiler [kJ], elle: 1200 kg, g = 9,81 m/s² */
const forceOf = (mu: number) => (mu * 1200 * 9.81) / 1000;
const kjOf = (kmh: number) => (0.5 * 1200 * (kmh / 3.6) ** 2) / 1000;
const stopOf = (kmh: number, mu: number) => kjOf(kmh) / forceOf(mu);

const KEPT = 'rgb(255 157 77 / 0.75)';
const AHEAD = 'rgb(255 157 77 / 0.25)';
const TAKEN = 'rgb(142 155 181 / 0.5)';
const rects = (shapes: readonly DrawnShape[], color: string) => shapes.filter((s) => s.kind === 'fillRect' && s.color === color);
/** Bir bandın çubukları: tabanı ya da tavanı o bandın içinde olanlar, soldan sağa */
const inBand = (l: Layout, which: 'upper' | 'lower') => (s: DrawnShape) => (which === 'upper' ? s.bottom <= l.upper.base + 0.01 : s.bottom > l.upper.base + l.lane);
const middle = (s: DrawnShape) => (s.left + s.right) / 2;
const tall = (s: DrawnShape | undefined) => s!.bottom - s!.top;
/** Arabaların gövdesi (pencere ve tekerlekler değil), önce üstteki; sağ ucu ön tampondur */
const bodies = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'fill' && s.color === THEME.muted && s.points.length > 2);
/** Rampalar: 2 px'lik turuncu iki çizgi, önce üstteki arabanın */
const ramps = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.dynamic);

describe('iş-enerji sahnesi', () => {
  it('iki rampa düzdür ve hep paraleldir: eğim fren kuvvetidir, geliş sürati yalnızca boyu değiştirir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const mu of MUS) {
        for (const v of [30, 50, 70, 90]) {
          const [upper, lower] = ramps(draw(l, { v, mu }).shapes);
          for (const [ramp, kmh] of [[upper!, 50], [lower!, v]] as const) {
            const [[x1, y1], [x2, y2]] = ramp.points as [[number, number], [number, number]];
            expect((y2 - y1) / (x2 - x1), `${width} ${mu} ${v}`).toBeCloseTo((forceOf(mu) * l.perKj) / l.perMetre, 9);
            expect((y2 - y1) / l.perKj).toBeCloseTo(kjOf(kmh), 9);
            expect((x2 - x1) / l.perMetre).toBeCloseTo(stopOf(kmh, mu), 9);
          }
        }
      }
      // Tam ölçek ızgaranın en büyüğüdür: 90 km/h, μ = 0,40 yolu da çubukların yerini de doldurur.
      const [, longest] = ramps(draw(l, { v: 90, mu: 0.4 }).shapes);
      expect((longest!.points[1]![0] - l.x0) / l.perMetre).toBeCloseTo(79.64, 2);
      expect(longest!.points[1]![0]).toBeLessThan(l.compact ? l.width : l.text.left);
      expect(longest!.points[0]![1]).toBeGreaterThan(l.upper.base + l.lane);
    }
  });

  it('her metrede çubuktan aynı dilim gider, iki arabada da; giden parça çubuğun üstünde kalır ve toplam değişmez', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const { shapes } = draw(l, { v: 90, x: 12 });
      for (const [which, kmh] of [['upper', 50], ['lower', 90]] as const) {
        const [kept, taken] = [KEPT, TAKEN].map((color) => rects(shapes, color).filter(inBand(l, which))) as [DrawnShape[], DrawnShape[]];
        expect(kept, `${width} ${which}`).toHaveLength(13);
        kept.forEach((bar, metre) => {
          expect((middle(bar) - l.x0) / l.perMetre).toBeCloseTo(metre, 6);
          expect(tall(bar) / l.perKj).toBeCloseTo(kjOf(kmh) - forceOf(0.8) * metre, 6);
          expect(tall(taken[metre]) / l.perKj).toBeCloseTo(forceOf(0.8) * metre, 6);
          expect(taken[metre]!.bottom).toBeCloseTo(bar.top, 6);
        });
      }
      // Geçilmemiş metrelerin çubuğu soluktur ve üstünde giden parça yoktur: 90 km/h ile 39,8 m'nin 13-39. metreleri.
      expect(rects(shapes, AHEAD).filter(inBand(l, 'lower'))).toHaveLength(27);
      expect(rects(shapes, AHEAD).filter(inBand(l, 'upper'))).toHaveLength(0);
    }
  });

  it('iki araba da kendi şeridinde yürür: ön tampon çizgiden x kadar ileridedir, duran araba durma yolunda kalır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const mu of [0.4, 0.8]) {
        for (const v of [30, 70, 90]) {
          for (const x of [0, 5, 12.3, 21, 80]) {
            const cars = bodies(draw(l, { x, v, mu }).shapes);
            const where = `${width} μ${mu} v${v} x${x}`;
            expect(cars, where).toHaveLength(2);
            for (const [car, band, kmh] of [[cars[0]!, l.upper, 50], [cars[1]!, l.lower, v]] as const) {
              expect(car.right, where).toBeCloseTo(l.x0 + Math.min(x, stopOf(kmh, mu)) * l.perMetre, 6);
              expect(car.top, where).toBeGreaterThan(band.base);
              expect(car.bottom, where).toBeLessThan(band.base + l.lane);
            }
          }
        }
      }
    }
  });

  it('gösteri sonu: iki tampon aynı yerde; üsttekinin enerjisi bitmiş, alttakinde 111 kJ kalmıştır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { shapes } = draw(l);
      const [upperKept, lowerKept] = rects(shapes, THEME.dynamic);
      const [upperTaken, lowerTaken] = rects(shapes, THEME.loss);
      expect(tall(upperKept)).toBe(0);
      expect(tall(upperTaken) / l.perKj).toBeCloseTo(kjOf(50), 6);
      expect(tall(lowerKept) / l.perKj).toBeCloseTo(kjOf(70) - forceOf(0.8) * 12.3, 6);
      expect(Math.round(tall(lowerKept) / l.perKj)).toBe(111);
      // Fren iki arabadan da aynı parçayı almıştır.
      expect(Math.abs(tall(upperTaken) - tall(lowerTaken)) / l.perKj).toBeLessThan(0.11);
      const [upperCar, lowerCar] = bodies(shapes);
      expect(Math.abs(upperCar!.right - lowerCar!.right)).toBeLessThan(0.1);
      expect((lowerCar!.right - l.x0) / l.perMetre).toBeCloseTo(12.3, 6);
      // Kalın çubuk arabanın ön tamponundadır.
      expect(middle(upperKept!)).toBeCloseTo(upperCar!.right, 6);
      expect(middle(lowerKept!)).toBeCloseTo(lowerCar!.right, 6);
    }
    // Ana etki telefonda: 390 px'te gösteri arabayı 40 px'ten çok yürütür; kalan enerji 45 px'ten uzun, öbüründe sıfırdır.
    const phone = layoutFor(332);
    expect(12.3 * phone.perMetre).toBeGreaterThan(40);
    expect(111 * phone.perKj).toBeGreaterThan(45);
    expect(12.3 * layoutFor(262).perMetre).toBeGreaterThan(30);
  });

  it('çentikler süratin 10\'ar km/h düştüğü yerdedir ve durmaya doğru sıklaşır; ok süratle orantılıdır, duranda yoktur', () => {
    const notches = (shapes: readonly DrawnShape[], l: Layout, which: 'upper' | 'lower') =>
      shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === 1.5 && s.color.startsWith('rgb(232 237 247') && inBand(l, which)(s));
    /** Okun ucu ile tamponun arası */
    const arrow = (l: Layout, patch: Partial<WorkParams>) => {
      const { shapes } = draw(l, patch);
      const fronts = bodies(shapes).map((s) => s.right);
      const heads = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.text);
      return fronts.map((front, i) => {
        const head = heads.find((s) => (i === 0 ? s.bottom < l.upper.base + l.lane : s.top > l.lower.base));
        return head ? head.right - front - 3 : 0;
      }) as [number, number];
    };
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const v of [70, 73, 90]) {
        const seen = notches(draw(l, { v }).shapes, l, 'lower');
        const metres = seen.map((s) => (s.points[0]![0] - l.x0) / l.perMetre);
        const hand = Array.from({ length: Math.floor(v / 10) }, (_, i) => stopOf(v, 0.8) * (1 - ((v - 10 * (i + 1)) / v) ** 2));
        expect(metres.length, `${width} ${v}`).toBe(hand.length);
        metres.forEach((at, i) => expect(at).toBeCloseTo(hand[i]!, 6));
        const gaps = metres.map((at, i) => at - (metres[i - 1] ?? 0));
        gaps.slice(1).forEach((gap, i) => expect(gap).toBeLessThan(gaps[i]!));
        // Geçilmiş çentik parlak, öndeki soluktur.
        seen.forEach((s, i) => expect(s.color.endsWith('/ 1)')).toBe(hand[i]! <= 12.3));
      }
      const [start, end] = [arrow(l, { x: 0 }), arrow(l, {})];
      expect(start[1] / start[0]).toBeCloseTo(70 / 50, 6);
      expect(end[1] / start[1]).toBeCloseTo(48.969 / 70, 4);
      expect(end[0]).toBe(0);
      expect(arrow(l, { x: 80 })).toEqual([0, 0]);
    }
  });

  it('engel hep üstteki arabanın durduğu yerdedir ve ona değilmez; alttaki şeride inen çizgi aynı yerdedir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const mu of MUS) {
        const { shapes } = draw(l, { mu, x: 80 });
        const obstacle = l.x0 + stopOf(50, mu) * l.perMetre;
        const barrier = rects(shapes, THEME.bad);
        for (const stripe of barrier) expect(stripe.left - obstacle).toBeCloseTo(1.5, 6);
        expect(barrier.every((stripe) => inBand(l, 'upper')(stripe) === false && stripe.bottom < l.upper.base + l.lane)).toBe(true);
        const dashed = shapes.filter((s) => s.dash.length > 0);
        expect(dashed).toHaveLength(2);
        for (const s of dashed) for (const [x] of s.points) expect(x).toBeCloseTo(obstacle, 6);
        expect(dashed[1]!.bottom).toBe(l.lower.base + l.lane);
        // Duran arabanın tamponu
        expect(bodies(shapes)[0]!.right).toBeCloseTo(obstacle, 6);
      }
    }
  });

  it('yazılar hiçbir durumda birbirine, çubuklara ve bariyere binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    const inks = new Set([KEPT, AHEAD, TAKEN, THEME.dynamic, THEME.loss, THEME.bad]);
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const v of [30, 45, 50, 51, 60, 70, 80, 90]) {
        for (const mu of MUS) {
          for (const x of [0, 6, 10.9, 12.3, 24.6, 40, 80]) {
            const params = { x, v, mu };
            const labels = labelsOf(l, { params, q: workenergySim.solve({ ...params }), locked: false });
            const ink = draw(l, params).shapes.filter((s) => s.kind === 'fillRect' && inks.has(s.color) && s.bottom - s.top > 0.5);
            for (const [name, measure] of measures) {
              const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
              const where = `${width} ${name} v${v} μ${mu} x${x}`;
              boxes.forEach(([id, box], i) => {
                if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 1, 0)) failures.add(`${where}: ${id} ile ${other}`);
                for (const s of ink) if (overlaps(box, s, 0)) failures.add(`${where}: ${id} çubuk üstünde`);
              });
            }
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken çubuk, rampa, çentik, ok ve değer çizilmez; yalnızca adlar, engel ve yol yazar', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, {}, true);
      expect(shapes.filter((s) => [KEPT, AHEAD, TAKEN, THEME.dynamic, THEME.loss].includes(s.color))).toEqual([]);
      // Beyaz: iki fren çizgisi ve bariyerin iki şeridi
      expect(shapes.filter((s) => s.color.startsWith('rgb(232 237 247') || s.color === THEME.text)).toHaveLength(4);
      expect(texts.map(({ text }) => text)).toEqual(['50 ile gelen', '70 ile gelen', 'engel', width < 520 ? 'fren' : 'fren çizgisi', '20', '40', '60', '80\u202fm']);
    }
  });

  it('tuvaldeki sayılar tablonunkilerdir ve lejantın renkleriyle yazılır: sürat beyaz, enerji turuncu, engel kırmızı', () => {
    for (const width of [332, 842]) {
      const { texts } = draw(layoutFor(width));
      const colorOf = (text: string) => texts.find((item) => item.text === text)?.color;
      expect(colorOf('durdu')).toBe(THEME.text);
      expect(colorOf('49\u202fkm/h')).toBe(THEME.text);
      expect(colorOf('engelde 49\u202fkm/h')).toBe(THEME.text);
      expect(colorOf('0\u202fkJ')).toBe(THEME.dynamic);
      expect(colorOf('111\u202fkJ')).toBe(THEME.dynamic);
      expect(colorOf('kinetik enerjisi')).toBe(THEME.dynamic);
      expect(colorOf('engel')).toBe(THEME.bad);
      // Her sayı kendi arabasının bandındadır.
      const at = (text: string) => texts.find((item) => item.text === text)!;
      const l = layoutFor(width);
      expect(at('durdu').bottom).toBeLessThan(l.upper.base + l.lane);
      expect(at('49\u202fkm/h').top).toBeGreaterThan(l.upper.base + l.lane);
    }
    const note = (patch: Partial<WorkParams>) => draw(layoutFor(332), patch).texts.filter(({ text }) => /^(?:engelde|varmadan)/.test(text)).map(({ text }) => text);
    expect(note({ x: 12.2 })).toEqual([]);
    expect(note({ x: 24.6, mu: 0.4 })).toEqual(['engelde 49\u202fkm/h']);
    expect(note({ v: 90 })).toEqual(['engelde 75\u202fkm/h']);
    expect(note({ v: 50 })).toEqual(['engelde durdu']);
    expect(note({ v: 35 })).toEqual(['varmadan durdu']);
  });
});

describe('iş-enerji metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const solve = (patch: Partial<WorkParams> = {}) => workenergySim.solve({ ...END, ...patch });
  const table = (patch: Partial<WorkParams> = {}, locked = false) =>
    Object.fromEntries(readoutRows(solve(patch), locked).map((row) => [row.id, [plain(row.upper), plain(row.lower)]]));

  it('tablo: açılış, gösteri sonu, yavaş gelen araba ve kilit', () => {
    expect(readoutHeads(solve())).toEqual(['Üstteki: 50 ile gelen', 'Alttaki: 70 ile gelen']);
    expect(table({ x: 0 })).toEqual({
      speed: ['50 km/h', '70 km/h'],
      share: ['%100', '%100'],
      energy: ['116 kJ', '227 kJ'],
      work: ['0 kJ', '0 kJ'],
      stop: ['12,3 m', '24,1 m'],
      impact: ['0 km/h', '49 km/h'],
    });
    expect(table()).toEqual({
      speed: ['durdu', '49 km/h'],
      share: ['%0', '%70'],
      energy: ['0 kJ', '111 kJ'],
      work: ['−116 kJ', '−116 kJ'],
      stop: ['12,3 m', '24,1 m'],
      impact: ['0 km/h', '49 km/h'],
    });
    expect(table({ v: 35 })).toMatchObject({ speed: ['durdu', 'durdu'], work: ['−116 kJ', '−57 kJ'], stop: ['12,3 m', '6,0 m'], impact: ['0 km/h', 'varmaz'] });
    expect(table({ v: 50 }).impact).toEqual(['0 km/h', '0 km/h']);
    expect(new Set(Object.values(table({}, true)).flat())).toEqual(new Set(['—']));
    // Formüldeki F: kuvvet (kN) ile metre başına iş (kJ) aynı sayıdır.
    for (const mu of [0.8, 0.4]) {
      const force = forceOf(mu).toFixed(2).replace('.', ',');
      expect(plain(forceLine(solve({ mu })))).toBe(`Fren kuvveti iki arabada da F = μmg = ${force} kN: her metrede ${force} kJ alır.`);
    }
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (patch: Partial<WorkParams> = {}, locked = false) => plain(summaryText(solve(patch), locked));
    expect(say()).toBe(
      'Yol 12,3 m, sürtünme katsayısı 0,80: 50 km/h ile gelen durdu; alttaki 70 km/h ile geldi, 49 km/h ile gidiyor, kinetik enerjisi 111 kJ. Durma yolları 12,3 m ve 24,1 m.',
    );
    expect(new Set([{}, { x: 12.2 }, { v: 71 }, { mu: 0.75 }].map((patch) => say(patch))).size).toBe(4);
    expect(say({}, true)).toBe('Yol 12,3 m, sürtünme katsayısı 0,80; alttaki araba 70 km/h ile geliyor.');
    expect(plain(stageLabel(solve({ x: 0 }), true))).not.toMatch(/kJ|49|durma yol/);
    // Duran arabanın yeri kendi durma yoludur; ortak yol (x) yalnızca giden arabanın yeridir.
    for (const [x, places] of [
      [5, 'Üstteki çizgiden 5,0 m ötede 39 km/h ile gidiyor, alttaki çizgiden 5,0 m ötede 62 km/h ile gidiyor.'],
      [12.3, 'Üstteki çizgiden 12,3 m ötede durdu, alttaki çizgiden 12,3 m ötede 49 km/h ile gidiyor.'],
      [21, 'Üstteki çizgiden 12,3 m ötede durdu, alttaki çizgiden 21,0 m ötede 25 km/h ile gidiyor.'],
      [80, 'Üstteki çizgiden 12,3 m ötede durdu, alttaki çizgiden 24,1 m ötede durdu.'],
    ] as const) {
      expect(plain(stageLabel(solve({ x }), false)), String(x)).toContain(` ${places} `);
    }
  });
});
