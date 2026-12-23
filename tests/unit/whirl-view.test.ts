import { describe, expect, it } from 'vitest';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { computeLayout, type Layout } from '@/components/sims/whirl/geometry';
import { labelBox, sceneLabels, type Tone } from '@/components/sims/whirl/labels';
import { REST_ANGLE, SLOWDOWN, advance, screenOmega } from '@/components/sims/whirl/loop';
import { LEGEND, drawScene } from '@/components/sims/whirl/renderer';
import { NEAR_TEXT, placeOf, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/whirl/text';
import { WHIRL_RANGES, whirlSim, type WhirlParams } from '@/lib/sim/whirl.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.whirl!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const OPEN: WhirlParams = { speed: 750, diameter: 30, span: 0.8 };
const END: WhirlParams = { ...OPEN, speed: 4500 };
/** Kritik hızın hemen altı, tam yanı ve eğilmenin tepesi (1505 d/dk'nın %1 üstü) */
const PEAK: WhirlParams = { ...OPEN, speed: 1500 };
const EDGES: WhirlParams[] = [
  { speed: 0, diameter: 20, span: 1 }, { speed: 6000, diameter: 20, span: 1 }, { speed: 500, diameter: 20, span: 1 },
  { speed: 6000, diameter: 40, span: 0.5 }, { speed: 5450, diameter: 40, span: 0.5 }, { speed: 50, diameter: 40, span: 0.5 },
];
const gridOf = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const plain = (text: string) => text.replace(/\s/g, ' ');
const solve = (params: WhirlParams) => whirlSim.solve({ ...params });
const stateOf = (params: WhirlParams, locked = false) => sceneState(params, solve(params), locked);

function draw(l: Layout, params: WhirlParams, { locked = false, angle = REST_ANGLE } = {}) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, stateOf(params, locked), angle, THEME);
  return recording;
}

type Point = readonly [number, number];
const centerOf = ({ left, right, top, bottom }: DrawnShape): Point => [(left + right) / 2, (top + bottom) / 2];
const inEnd = (l: Layout, s: DrawnShape) => (l.compact ? s.top > l.strip.y : s.left > l.side.right);
/** Çizimin kendisinden okunan yerler: mil merkezi, G, iki bakıştaki ağır yan ve φ yayı */
function read(l: Layout, params: WhirlParams, angle = REST_ANGLE) {
  const { shapes } = draw(l, params, { angle });
  const [small, big, center] = l.compact ? [5, 6, 4] : [6, 8, 5];
  const dots = (color: string, r: number) => shapes.filter((s) => s.kind === 'fill' && s.color === color && Math.abs(s.right - s.left - 2 * r) < 1e-9);
  const orange = dots(THEME.dynamic, small);
  return {
    shapes,
    shaft: centerOf(dots(THEME.staticColor, center)[0]!),
    centroid: centerOf(dots(THEME.dynamic, big).find((s) => inEnd(l, s))!),
    face: centerOf(orange.find((s) => inEnd(l, s))!),
    /** Bakana dönük değilse içi boş çizilir, dolu nokta yoktur */
    rim: orange.filter((s) => !inEnd(l, s)).map(centerOf)[0] ?? null,
    bow: shapes.find((s) => s.kind === 'stroke' && s.color === THEME.staticColor && s.points.length === 49)!,
    arc: shapes.find((s) => s.kind === 'stroke' && s.color === THEME.dynamic && s.points.length === 33)?.points ?? null,
  };
}
const away = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Ekranda, sağdan saat yönünün tersine açı [°], 0-360 */
const headingOf = (from: Point, to: Point) => (((Math.atan2(from[1] - to[1], to[0] - from[0]) * 180) / Math.PI) % 360 + 360) % 360;

describe('mil sahnesi: yerleşim ve ölçek', () => {
  it('yazılar birbirine ve çizimlere binmez, tuvalden taşmaz: her genişlik, yazı tipi ve devirde', () => {
    const failures: string[] = [];
    const states = [...EDGES, OPEN, PEAK, END, ...gridOf({ min: 0, max: 6000, step: 250 }).map((speed) => ({ ...OPEN, speed }))];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of states) {
        for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
          const boxes = sceneLabels(l, stateOf(params), measure).map((label) => [label.id, labelBox(label, measure)] as const);
          boxes.forEach(([id, box], i) => {
            const where = `${width} ${name} ${JSON.stringify(params)}: ${id}`;
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.push(`${where} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 3, 0)) failures.push(`${where} ile ${other}`);
          });
        }
        // Çizimler: şerit ve yazıların kendi işaretleri dışında her şekil yazı satırlarının dışındadır.
        const boxes = sceneLabels(l, stateOf(params), wideSpacingMeasure).map((label) => [label.id, labelBox(label, wideSpacingMeasure)] as const);
        for (const angle of [0, 1.1, REST_ANGLE, 3.4, 4.7]) {
          for (const shape of draw(l, params, { angle }).shapes) {
            if (shape.left < 0 || shape.right > l.width || shape.top < 0 || shape.bottom > l.height) failures.push(`${width} ${JSON.stringify(params)}: ${shape.color} taşıyor`);
            const icon = shape.right - shape.left <= 10 && shape.bottom - shape.top <= 10;
            const strip = shape.bottom > l.strip.y - 8 && shape.top < l.strip.y + l.strip.h + 8 && !icon;
            if (icon || strip) continue;
            for (const [id, box] of boxes) if (overlaps(box, shape, 0)) failures.push(`${width} ${JSON.stringify(params)} ${angle}: ${id}, ${shape.kind} ${shape.color}`);
          }
        }
      }
    }
    expect([...new Set(failures)].slice(0, 10)).toEqual([]);
  });

  it('mil, yatak aralığı ve disk aynı gerçek ölçekte; ölçek hiçbir kontrolle değişmez', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const perMetre = (l.width * (l.compact ? 1 : 0.57) - 32) / 1;
      for (const params of [OPEN, PEAK, ...EDGES]) {
        const { bow, shapes } = read(l, params);
        expect(bow.points.at(-1)![0] - bow.points[0]![0]).toBeCloseTo(params.span * l.side.scale, 6);
        expect(bow.lineWidth).toBeCloseTo((params.diameter / 1000) * l.side.scale, 6);
        const disc = shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.border)!;
        expect([disc.right - disc.left, disc.bottom - disc.top]).toEqual([expect.closeTo(0.12 * l.side.scale, 6), expect.closeTo(0.2 * l.side.scale, 6)]);
      }
      expect(Math.abs(l.side.scale - perMetre)).toBeLessThan(1);
    }
    // 200 mm çapında, 120 mm eninde çelik disk 30 kg'dır.
    expect(Math.abs(7850 * Math.PI * 0.1 ** 2 * 0.12 - 30)).toBeLessThan(0.5);
  });

  it('eğilme iki bakışta da aynı katla büyütülür: kavisin tepesi ile mil merkezinin uzaklığı y/e ile orantılıdır', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const params of [OPEN, PEAK, END, ...EDGES]) {
        const { bow, shaft } = read(l, params);
        const bend = solve(params).bend as number;
        const [ends, top] = [bow.points[0]![1], bow.points[24]![1]];
        expect(ends - top, `${width}`).toBeCloseTo(bend * l.unit, 6);
        expect(l.end.y - shaft[1], `${width}`).toBeCloseTo(bend * l.unit, 6);
        // Ortasından yüklü milin eğrisi: çeyrekteki yükseklik ortadakinin 11/16'sıdır, yarım sinüsünki (0,707) değil.
        if (bend > 0) expect((ends - bow.points[12]![1]) / (ends - top)).toBeCloseTo(11 / 16, 6);
      }
    }
  });

  it('kavisin taradığı yer: yandan bakışta eksenin iki yanında kavis kadar, uçtan bakışta O çevresinde y yarıçaplı daire; mil dönerken değişmez', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const params of [PEAK, END]) {
        const reach = (solve(params).bend as number) * l.unit;
        // Üst kenar, kavis yukarıdayken milin kendisidir; alt kenar onun eksene göre aynası.
        const up = read(l, params).bow.points;
        const outline = [...up, ...up.map(([x, y]): Point => [x, 2 * l.side.y - y]).toReversed()];
        for (const angle of [REST_ANGLE, 0.4, 3.9]) {
          const swept = draw(l, params, { angle }).shapes.filter((s) => s.kind === 'fill' && s.color === 'rgb(106 168 255 / 0.16)');
          expect(swept.map((s) => inEnd(l, s)), `${width} ${angle}`).toEqual([false, true]);
          const [side, end] = swept as [DrawnShape, DrawnShape];
          expect(side.points).toEqual(outline.map(([x, y]) => [expect.closeTo(x, 6), expect.closeTo(y, 6)]));
          expect([end.left, end.right, end.top, end.bottom]).toEqual([l.end.x - reach, l.end.x + reach, l.end.y - reach, l.end.y + reach].map((value) => expect.closeTo(value, 6)));
        }
      }
    }
  });
});

describe('mil sahnesi: ağır yanın yeri çizimden okunur', () => {
  it('kritik hızın altında ağır yan ve G eksenden uzaktadır, üstünde yakındır; bütün ızgarada', () => {
    const l = layoutFor(332);
    const axis: Point = [l.end.x, l.end.y];
    const wrong: string[] = [];
    for (const diameter of [20, 26, 30, 35, 40]) {
      for (const span of [0.5, 0.65, 0.8, 1]) {
        for (const speed of gridOf({ min: 50, max: 6000, step: 350 })) {
          const params = { speed, diameter, span };
          const { shaft, centroid, face, rim, bow } = read(l, params);
          const above = speed > (solve(params).criticalSpeed as number);
          const top = bow.points[24]![1];
          const said = placeOf(solve(params).lead as number);
          const seen = [away(centroid, axis) < away(shaft, axis), away(face, axis) < away(shaft, axis) || face[1] > shaft[1], rim![1] > top];
          // Açı 90 derecenin hemen yanındayken G eksene yaklaşmış sayılmaz: üçgenin kenarları ona izin vermez.
          if (seen[1] !== above || seen[2] !== above || (Math.abs((solve(params).lead as number) - 90) > 60 && seen[0] !== above)) wrong.push(`${JSON.stringify(params)} ${seen}`);
          if (said !== 'across' && (said === 'in') !== above) wrong.push(`${JSON.stringify(params)} "${said}"`);
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('G, mil merkezinden hep bir kaçıklık uzakta ve ağır yanın yönündedir; eksene uzaklığı tablodakidir', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const params of [OPEN, PEAK, END, ...EDGES]) {
        const { shaft, centroid, face } = read(l, params);
        expect(away(shaft, centroid)).toBeCloseTo(l.unit, 6);
        expect(headingOf(shaft, face)).toBeCloseTo(headingOf(shaft, centroid), 6);
        expect(away([l.end.x, l.end.y], centroid) / l.unit).toBeCloseTo(solve(params).offset as number, 6);
      }
    }
  });

  it('ağır yan dönüş yönünde öndedir: yay kavisten ağır yana saat yönünün tersine açılır ve boyu φ kadardır', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const params of [OPEN, PEAK, { ...OPEN, speed: 1700 }, END]) {
        for (const angle of [REST_ANGLE, 0.4, 3.9]) {
          const { shaft, centroid, arc } = read(l, params, angle);
          const lead = solve(params).lead as number;
          const [start, end] = [headingOf(shaft, arc![0]!), headingOf(shaft, arc!.at(-1)!)];
          expect(start).toBeCloseTo((angle * 180) / Math.PI, 6);
          expect(end).toBeCloseTo(headingOf(shaft, centroid), 6);
          const steps = arc!.slice(1).map((point, i) => (headingOf(shaft, point) - headingOf(shaft, arc![i]!) + 540) % 360 - 180);
          expect(Math.min(...steps)).toBeGreaterThan(0);
          expect(steps.reduce((sum, step) => sum + step, 0)).toBeCloseTo(lead, 6);
        }
      }
    }
  });

  it('dönüş oku ile milin dönüşü aynı yöndedir: saat yönünün tersine; duran milde ok yoktur', () => {
    const spin = (l: Layout, params: WhirlParams) => {
      const { shapes } = draw(l, params);
      const at = shapes.findIndex((s) => s.kind === 'stroke' && s.color === THEME.muted && s.points.length === 33);
      return at < 0 ? null : { arc: shapes[at]!.points, head: shapes[at + 1]!.points };
    };
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      const { arc, head } = spin(l, OPEN)!;
      const middle: Point = [(Math.min(...arc.map((p) => p[0])) + Math.max(...arc.map((p) => p[0]))) / 2, (Math.min(...arc.map((p) => p[1])) + Math.max(...arc.map((p) => p[1]))) / 2];
      const turn = (from: Point, to: Point) => (headingOf(middle, to) - headingOf(middle, from) + 540) % 360 - 180;
      expect(turn(arc[10]!, arc[11]!)).toBeGreaterThan(0);
      // Okun ucu yayın bittiği yerden ileridedir.
      expect(turn(arc.at(-1)!, head[0]!)).toBeGreaterThan(5);
      expect(spin(l, { ...OPEN, speed: 0 })).toBeNull();
      const [first, later] = [0.2, advance(0.2, 3000, 0.3)].map((angle) => read(l, { ...OPEN, speed: 1600 }, angle).shaft) as [Point, Point];
      expect((headingOf([l.end.x, l.end.y], later) - headingOf([l.end.x, l.end.y], first) + 360) % 360).toBeCloseTo(54, 6);
    }
  });

  it('yandan bakış uçtan bakışın izdüşümüdür: yükseklikler aynı, arkadaki işaret içi boş', () => {
    const l = layoutFor(842);
    for (const angle of [REST_ANGLE, 0.3, 2.2, 3.6, 5.5]) {
      const { shaft, face, rim, bow, shapes } = read(l, PEAK, angle);
      expect(bow.points[24]![1]).toBeCloseTo(shaft[1], 6);
      const rimHeight = 0.1 * l.side.scale - 5;
      const heading = (headingOf(shaft, face) * Math.PI) / 180;
      // Bakan kişi uçtan bakışın solundadır: işaret soldayken görünür.
      const front = Math.cos(heading) < 0;
      expect(rim !== null).toBe(front);
      const mark = rim ?? centerOf(shapes.find((s) => s.kind === 'fill' && s.color === THEME.border && Math.abs(s.right - s.left - 12) < 1e-9)!);
      expect(mark[1]).toBeCloseTo(shaft[1] - rimHeight * Math.sin(heading), 6);
    }
  });

  it('ana etki telefonda: kapının işareti en az 40 px iner, kritik hızda kavis 55 px açılır', () => {
    const l = layoutFor(332);
    const height = (params: WhirlParams) => l.side.y - read(l, params).rim![1];
    expect(height(OPEN) - height(END)).toBeGreaterThanOrEqual(40);
    expect(l.side.y - read(l, PEAK).bow.points[24]![1]).toBeGreaterThan(55);
    const narrow = layoutFor(262);
    expect(narrow.side.y - read(narrow, PEAK).bow.points[24]![1]).toBeGreaterThan(48);
  });
});

describe('mil sahnesi: şerit, renkler, kilit ve dönüş', () => {
  it('şerit: işaretler gerçek yerinde, bant kritik hızın 0,8 ile 1,2 katı arasında, çubuk devre kadar dolu', () => {
    const l = layoutFor(332);
    const at = (speed: number) => l.strip.x + (l.strip.w * speed) / 6000;
    for (const params of [OPEN, END, { speed: 3000, diameter: 40, span: 0.8 }]) {
      const { shapes } = draw(l, params);
      const critical = solve(params).criticalSpeed as number;
      const [now, flag] = [THEME.text, THEME.mark].map((color) => shapes.find((s) => s.kind === 'fill' && s.color === color && s.points.length === 3)!);
      expect([now!.points[0]![0], flag!.points[0]![0]]).toEqual([expect.closeTo(at(params.speed), 6), expect.closeTo(at(critical), 6)]);
      // Devrin işareti üstten, kritik hızınki alttan şeride değer.
      expect(now!.points[0]![1] > now!.points[1]![1] && flag!.points[0]![1] < flag!.points[1]![1]).toBe(true);
      const band = shapes.find((s) => s.kind === 'fillRect' && s.color === 'rgb(244 114 182 / 0.4)')!;
      expect([band.left, band.right]).toEqual([expect.closeTo(at(0.8 * critical), 6), expect.closeTo(at(1.2 * critical), 6)]);
      const filled = shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.text)!;
      expect([filled.left, filled.right]).toEqual([l.strip.x, expect.closeTo(at(params.speed), 6)]);
    }
    // En yüksek kritik hızda bant şeritten taşmaz.
    const { shapes } = draw(l, { speed: 6000, diameter: 40, span: 0.5 });
    expect(shapes.find((s) => s.color === 'rgb(244 114 182 / 0.4)')!.right).toBeCloseTo(l.strip.x + l.strip.w, 6);
  });

  it('yazıların rengi lejanttaki parçanın rengidir', () => {
    const colors = Object.fromEntries(draw(layoutFor(332), END).texts.map(({ text, color }) => [plain(text), color]));
    expect(colors).toEqual({
      yandan: THEME.muted, uçtan: THEME.muted, 'eksen O': THEME.text, 'n = 4500 d/dk': THEME.text,
      'kritik hız 1505 d/dk': THEME.mark, 'ağır yan: içte': THEME.dynamic, 'y = 1,12·e': THEME.staticColor, 'φ = 176°': THEME.dynamic,
      G: expect.any(String),
    });
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['shaft', 'heavy', 'whirl', 'axis', 'critical']);
    const tones: Tone[] = sceneLabels(layoutFor(332), stateOf(END), dejavuMeasure).map(({ tone }) => tone);
    expect(new Set(tones)).toEqual(new Set(['muted', 'text', 'critical', 'heavy', 'shaft']));
  });

  it('kilitliyken turuncu hiçbir şey, eğilme ve açı yok; mil, şerit ve eksen var', () => {
    for (const width of [262, 842]) {
      const { shapes, texts } = draw(layoutFor(width), OPEN, { locked: true });
      expect(shapes.filter((s) => s.color === THEME.dynamic || s.color.startsWith('rgb(255 157 77'))).toEqual([]);
      const view = width < 520 ? '' : ' bakış';
      expect(texts.map(({ text }) => plain(text))).toEqual([`yandan${view}`, 'n = 750 d/dk', 'kritik hız 1505 d/dk', `uçtan${view}`, 'eksen O']);
      expect(shapes.some((s) => s.color === THEME.staticColor)).toBe(true);
    }
    expect(draw(layoutFor(332), OPEN).shapes.filter((s) => s.color === THEME.dynamic).length).toBeGreaterThan(4);
  });

  it('dönüş gerçeğinden 100 kat yavaştır: 1500 d/dk ekranda dört saniyede bir tur; duran karede kavis yukarıdadır', () => {
    expect(SLOWDOWN).toBe(100);
    expect((2 * Math.PI) / screenOmega(1500)).toBeCloseTo(4, 12);
    expect(advance(1, 1500, 4)).toBeCloseTo(1, 12);
    expect(advance(1, 0, 10)).toBe(1);
    const l = layoutFor(332);
    const { shaft } = read(l, PEAK);
    expect([shaft[0], shaft[1] < l.end.y]).toEqual([expect.closeTo(l.end.x, 6), true]);
  });
});

describe('mil metinleri', () => {
  const values = (params: WhirlParams, locked = false) => readoutRows(solve(params), locked).map((row) => plain(row.value));

  it('tablo: açılış, gösteri sonu, duran mil ve kilit', () => {
    expect(readoutRows(solve(END), false).map(({ label, symbol }) => `${label} ${symbol}`)).toEqual([
      'Milin rijitliği k', 'Kritik hız n_kr', 'Hız oranı q', 'Eğilme bölü kaçıklık y/e', 'Kütle merkezinin eksene uzaklığı bölü kaçıklık OG/e', 'Ağır yanın kavisle açısı φ',
    ]);
    expect(values(OPEN)).toEqual(['746 N/mm', '1505 d/dk', '0,50', '0,33', '1,33', '8°']);
    expect(values(END)).toEqual(['746 N/mm', '1505 d/dk', '2,99', '1,12', '0,15', '176°']);
    expect(values({ ...OPEN, speed: 0 })).toEqual(['746 N/mm', '1505 d/dk', '0,00', '0,00', '1,00', '—']);
    expect(values(OPEN, true)).toEqual(['746 N/mm', '1505 d/dk', '0,50', '—', '—', '—']);
  });

  it('tuvalin adı: kilitli, duran, çok yavaş, kritik hızda ve iki yanda', () => {
    const label = (params: WhirlParams, locked = false) => plain(stageLabel(solve(params), locked)).replace('Yandan ve uçtan bakış: iki yatak arasında, ortasında disk taşıyan mil. ', '');
    expect(label(OPEN, true)).toBe('Devir sayısı 750 d/dk, kritik hız 1505 d/dk. Ağır yan ve değerler tahminden sonra görünür.');
    expect(label(OPEN)).toBe('Devir sayısı 750 d/dk, kritik hız 1505 d/dk. Eğilme kaçıklığın 0,33 katı, ağır yan kavisin dış yanında.');
    expect(label(PEAK)).toBe('Devir sayısı 1500 d/dk, kritik hız 1505 d/dk. Eğilme kaçıklığın 4,98 katı, ağır yan kavise dik yönde.');
    expect(label(END)).toBe('Devir sayısı 4500 d/dk, kritik hız 1505 d/dk. Eğilme kaçıklığın 1,12 katı, ağır yan kavisin iç yanında.');
    expect(label({ ...OPEN, speed: 0 })).toBe('Devir sayısı 0 d/dk, kritik hız 1505 d/dk. Mil duruyor ve düz.');
    expect(label({ speed: 50, diameter: 40, span: 0.5 })).toBe('Devir sayısı 50 d/dk, kritik hız 5416 d/dk. Mil neredeyse düz dönüyor, ağır yan kavisin dış yanında.');
  });

  it('ağır yanın yerini söyleyen söz açının kendisinden gelir', () => {
    expect([0.1, 79, 80, 90, 100, 101, 179].map(placeOf)).toEqual(['out', 'out', 'across', 'across', 'across', 'in', 'in']);
    expect(placeOf(Number.NaN)).toBeNull();
  });

  it('özet her kontrolle değişir, uyarıyı yalnızca kritik hızın yakınında ekler; kilitliyken sonucu söylemez', () => {
    const say = (params: WhirlParams, locked = false) => plain(summaryText(solve(params), locked));
    expect(say(END)).toBe('Devir sayısı 4500 d/dk, mil çapı 30 mm, yatak aralığı 0,80 m: kritik hız 1505 d/dk, hız oranı 2,99. Eğilme kaçıklığın 1,12 katı, ağır yan kavisin iç yanında.');
    expect(new Set([END, { ...END, speed: 4450 }, { ...END, diameter: 31 }, { ...END, span: 0.85 }].map((params) => say(params))).size).toBe(4);
    expect(say(PEAK)).toContain(NEAR_TEXT);
    expect(say({ ...OPEN, speed: 1150 })).not.toContain('çok yakın');
    expect(say(OPEN, true)).toBe('Devir sayısı 750 d/dk, mil çapı 30 mm, yatak aralığı 0,80 m: kritik hız 1505 d/dk, hız oranı 0,50.');
    // Uyarının sınırları tanımdakiler, sözü bu aralığın her durumunda doğru: eğilme kaçıklıktan belirgin biçimde büyüktür.
    expect(NEAR_TEXT).toContain('hız oranı 0,80 ile 1,20 arasındayken');
    const near = gridOf(WHIRL_RANGES.speed).map((speed) => solve({ ...OPEN, speed })).filter((q) => q.near);
    expect(near.length).toBeGreaterThan(8);
    expect(Math.min(...near.map((q) => q.bend as number))).toBeGreaterThan(1.5);
  });
});
