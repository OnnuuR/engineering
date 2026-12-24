import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/ttt/geometry';
import { placeLabels } from '@/components/sims/ttt/labels';
import { LEGEND, drawScene } from '@/components/sims/ttt/renderer';
import { HIDDEN, durationText, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/ttt/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { structureOf, tttSim, type Hold, type TttParams } from '@/lib/sim/ttt.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

type Point = readonly [number, number];
const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGES.ttt!, width));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const TEMPS = Array.from({ length: 141 }, (_, i) => 20 + 5 * i);
const HOLDS: readonly Hold[] = ['1', '10', '100', '1000'];
const statesOf = (temps: readonly number[]): TttParams[] => temps.flatMap((temp) => HOLDS.flatMap((hold) => [false, true].map((quench) => ({ temp, hold, quench }))));
const STATES = statesOf(TEMPS);
const solve = (p: TttParams) => tttSim.solve({ ...p });
const state = (temp: number, hold: Hold, quench = false): TttParams => ({ temp, hold, quench });
const plain = (text: string) => text.replace(/\s/g, ' ');

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', border: '#333333', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', loss: '#888888', mark: '#ff00ff', bad: '#ff0000',
} as Theme;
const [PRODUCT, AUSTENITE, MARTENSITE, WHITE] = ['#0000ff', '#ff8800', '#ff00ff', '#ffffff'];
const [FACE, SOFT_PRODUCT, SOFT_AUSTENITE] = ['rgb(0 0 255 / 0.16)', 'rgb(0 0 255 / 0.6)', 'rgb(255 136 0 / 0.6)'];

/** Eksenler elle: 5,2 on kat genişliğinde logaritmik süre (sol kenar 10^−1,2 s), 0-760 °C doğrusal sıcaklık */
const axes = ({ plot }: Layout) => ({
  X: (time: number) => plot.x + ((Math.log10(time) + 1.2) / 5.2) * plot.w,
  Y: (t: number) => plot.y + plot.h * (1 - t / 760),
  timeOf: (x: number) => 10 ** (((x - plot.x) / plot.w) * 5.2 - 1.2),
  tempOf: (y: number) => 760 * (1 - (y - plot.y) / plot.h),
});

/** `grains` kapalıyken mikroyapının tek tanesi çizilir: yalnızca diyagramı okuyan taramalar on kat hızlanır. */
function draw(p: TttParams, width = 330, { locked = false, grains = true } = {}) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, grains ? l : { ...l, micro: { ...l.micro, rows: 0, cols: 0 } }, sceneState(p, solve(p), locked), THEME);
  const { shapes, texts } = recording;
  const inPlot = ({ points }: DrawnShape) => points.every(([, y]) => y <= l.plot.y + l.plot.h + 8);
  const fills = shapes.filter((shape) => shape.kind === 'fill' && inPlot(shape));
  const strokes = shapes.filter((shape) => shape.kind === 'stroke' && inPlot(shape));
  /** Yolun bantları: aynı köşe sayılı üç birikimli çokgen (bütün en, martenzite dek, perlit/beynite dek) */
  const layers = [AUSTENITE, MARTENSITE, PRODUCT].map((color) => fills.filter((shape) => shape.color === color && shape.points.length > 20));
  const micro = shapes.filter((shape) => !inPlot(shape) || shape.points.some(([x]) => x > l.plot.x + l.plot.w + 8));
  return {
    l, shapes, texts, fills, strokes, layers, micro, ...axes(l),
    start: strokes.find(({ color, lineWidth }) => color === PRODUCT && lineWidth === 2.5)!,
    finish: strokes.find(({ color, dash }) => color === PRODUCT && dash.length > 0)!,
    faces: fills.filter(({ color }) => color === FACE),
    drops: strokes.filter(({ color, dash }) => color === WHITE && dash.length > 0),
    heads: fills.filter(({ color, points }) => color === WHITE && points.length === 3),
    dot: fills.find(({ color, points }) => color === WHITE && points.length === 2)!,
  };
}
const centre = ({ left, right, top, bottom }: Box): Point => [(left + right) / 2, (top + bottom) / 2];

/** Çokgenin, `axis` ekseninde `at` konumundan geçen dik doğruyu kestiği iki uç */
function span(points: readonly Point[], axis: 0 | 1, at: number): [number, number] {
  const other = axis === 0 ? 1 : 0;
  const hits = points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]!;
    return a[axis] <= at === b[axis] <= at ? [] : [a[other] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[other] - a[other])];
  });
  return [Math.min(...hits), Math.max(...hits)];
}
const inside = (points: readonly Point[], [x, y]: Point): boolean =>
  points.reduce((odd, [x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length]!;
    return y1 > y === y2 > y || x > x1 + ((y - y1) / (y2 - y1)) * (x2 - x1) ? odd : !odd;
  }, false);

describe('TTT görünümü: diyagram', () => {
  it.each(WIDTHS)('başlama eğrisi C biçimindedir, burnu sola bakar; sağı dolar, solu boş kalır: %i px', (width) => {
    const { start, finish, faces, X, Y, timeOf, tempOf } = draw(state(700, '10'), width);
    const nose = start.points.reduce((a, b) => (b[0] < a[0] ? b : a));
    expect([timeOf(nose[0]), tempOf(nose[1])]).toEqual([expect.closeTo(1, 9), expect.closeTo(550, 9)]);
    // Elle: 650 °C'de 5,17 s, 400 °C'de 5,42 s (span, eğriyi o yükseklikte keser).
    for (const [t, time] of [[650, 5.17], [400, 5.42], [300, 98.7]] as const) {
      const [x] = span(start.points.slice(1), 1, Y(t));
      expect(timeOf(x) / time, `${t} °C`).toBeCloseTo(1, 1.7);
      // Kesikli bitiş eğrisi aynı sıcaklıkta 7,71 kat sonradır.
      expect(timeOf(span(finish.points.slice(1), 1, Y(t))[0]) / timeOf(x)).toBeCloseTo(7.71, 1);
    }
    expect([start.dash, finish.dash.length]).toEqual([[], 2]);
    // Uçlar: üstte sağ kenar, altta M_s çizgisi.
    expect(timeOf(start.points[0]![0])).toBeCloseTo(1e4, 3);
    expect(tempOf(start.points.at(-1)![1])).toBeCloseTo(220, 9);
    const at = (time: number, t: number) => faces.filter(({ points }) => inside(points, [X(time), Y(t)])).length;
    expect([at(0.6, 550), at(3, 550), at(30, 550), at(9000, 500), at(1, 650), at(1, 400)]).toEqual([0, 1, 2, 2, 0, 0]);
    expect([at(5000, 210), at(5000, 722)]).toEqual([0, 0]);
  });

  it.each(WIDTHS)('eksen sayıları gösterdikleri yerdedir: sıcaklıklar solda kendi yüksekliğinde, süreler altta kendi hizasında; kesikli çizgi 727 °C\'dedir: %i px', (width) => {
    for (const locked of [true, false]) {
      const { l, texts, strokes, X, Y } = draw(state(600, '10'), width, { locked });
      const [left, right, bottom] = [l.plot.x, l.plot.x + l.plot.w, l.plot.y + l.plot.h];
      const beside = texts.filter((box) => box.right < left && box.top > l.plot.y - 6);
      expect(beside.map(({ text }) => text)).toEqual(['727', '600', '500', '400', '300', '200', '100', '0']);
      expect(beside.map((box) => centre(box)[1])).toEqual(beside.map(({ text }) => expect.closeTo(Y(Number(text)), 9)));
      // Eksenin hemen altındaki sıra; adı ("süre (s), logaritmik") bir satır aşağıdadır.
      const below = texts.filter(({ top }) => top > bottom && top < bottom + 15);
      expect(below.map(({ text }) => text)).toEqual(['0,1', '1', '10', '100', '1000', '10⁴']);
      expect(below.slice(0, 5).map((box) => centre(box)[0])).toEqual([0.1, 1, 10, 100, 1000].map((time) => expect.closeTo(X(time), 9)));
      expect([below[5]!.left < X(1e4), below[5]!.right > X(1e4)]).toEqual([true, true]);
      const dashed = strokes.filter(({ color, dash }) => color === THEME.muted && dash.length > 0);
      expect(dashed.map((line) => [line.left, line.right, line.top, line.bottom])).toEqual([[left, right, Y(727), Y(727)].map((value) => expect.closeTo(value, 9))]);
    }
  });

  it('ana etki: 390 px\'te yolun ucu 700 °C\'de yüze 80 px kala durur, 600 °C\'de 45 px içindedir; 320\'de 60 ve 34', () => {
    for (const [width, away, deep] of [[330, 80, 45], [262, 60, 34]] as const) {
      const edge = (p: TttParams) => {
        const { dot, start } = draw(p, width);
        const [x, y] = centre(dot);
        return x - span(start.points.slice(1), 1, y)[0];
      };
      expect(-edge(state(700, '10')), `${width} px`).toBeGreaterThan(away);
      expect(edge(state(600, '10')), `${width} px`).toBeGreaterThan(deep);
    }
  });

  it('nokta her durumda parçanın süresinde ve son sıcaklığındadır; oklar aşağı bakar ve banda ya da M_s\'ye iner', () => {
    const wrong = STATES.filter((p) => {
      const { dot, drops, heads, layers, X, Y, l } = draw(p, 330, { grains: false });
      const [x, y] = centre(dot);
      const final = p.quench ? 20 : p.temp;
      const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
      const cold = p.temp < 220;
      // İlk iniş çizimin tepesinden 0,1 s'de; ikincisi yalnızca M_s'nin üstündeki banyodan suya atılınca, bekleme sonunda.
      const water = p.quench && Y(220) - Y(p.temp) > 14 ? [X(Number(p.hold))] : [];
      const arrows = heads.map(({ points: [tip, ...back] }) => (back.every(([, top]) => top < tip![1]) ? tip! : ([NaN, NaN] as const)));
      const first = cold && Y(p.temp) - Y(220) > 6 ? Y(220) : Y(p.temp) - 5;
      const lands = near(arrows[0]![0], X(0.1)) && near(arrows[0]![1], first) && near(drops[0]!.top, l.plot.y);
      const second = water.every((at) => near(arrows[1]![0], at) && near(arrows[1]![1], Y(220)) && near(drops[1]!.top, Y(p.temp) + 5));
      // Suya iniş bandın altını ortalar: bant, bekleme sonunun yarım bant sağında biter.
      const centred = !p.quench || cold || near(Math.max(...layers[0]![0]!.points.map(([px]) => px)), X(Number(p.hold)) + 5);
      // Banyoda beklerken bant parçanın geçtiği yerdedir; altta 20 °C'ye iner.
      const ends = layers[0]!.some(({ points }) => inside(points, [x - (final === p.temp ? 1 : 0), y - (final === p.temp ? 0 : 1)]));
      return !(near(x, X(Number(p.hold))) && near(y, Y(final)) && lands && second && centred && ends && (water.length > 0 || heads.length <= 2) && heads.length === drops.length);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(draw(state(600, '10')).heads).toHaveLength(1);
    expect(draw(state(150, '10', true)).heads).toHaveLength(1);
  });

  it('bandın şeritleri paylardır: perlit yüzde büyür, martenzit yalnızca M_s\'nin altında ve soğudukça', () => {
    /** Bandın verilen yerinde perlit/beynit, martenzit ve kalan östenit şeritlerinin eni [bandın payı] */
    const shares = ({ layers }: ReturnType<typeof draw>, band: number, axis: 0 | 1, at: number) => {
      const [whole = 0, both = 0, product = 0] = layers.map((layer) => {
        const [low, high] = layer[band] ? span(layer[band].points, axis, at) : [0, 0];
        return high - low;
      });
      return [product, both - product, whole - both].map((value) => value / whole);
    };
    const closeTo = (values: readonly number[]) => values.map((value) => expect.closeTo(value, 2));

    // Açılış: yüze değmeyen yol bütünüyle östenit.
    const open = draw(state(700, '10'));
    for (const time of [0.2, 1, 9]) expect(shares(open, 0, 0, open.X(time))).toEqual(closeTo([0, 0, 1]));
    // Gösteri sonu: perlit eğride %1, uçta %97,7; yatayda altta durur.
    const shown = draw(state(600, '10'));
    for (const [time, pearlite] of [[0.5, 0], [1.389, 0.01], [3, 0.0965], [5, 0.374], [9.9, 0.974]] as const) expect(shares(shown, 0, 0, shown.X(time)), `${time} s`).toEqual(closeTo([pearlite, 0, 1 - pearlite]));
    expect(span(shown.layers[2]![0]!.points, 0, shown.X(5))[1]).toBeCloseTo(shown.Y(600) + 5, 9);
    // Yarıda kesilen: ikinci bantta perlit sabit, martenzit soğudukça büyür.
    const cut = draw(state(630, '10', true));
    expect(cut.layers[0]).toHaveLength(2);
    for (const [t, martensite] of [[219, 0.006], [150, 0.299], [100, 0.408], [21, 0.494]] as const) expect(shares(cut, 1, 1, cut.Y(t)), `${t} °C`).toEqual(closeTo([0.443, martensite, 0.557 - martensite]));
    expect(cut.layers[0]![1]!.top).toBeCloseTo(cut.Y(220), 9);
    expect(cut.layers[0]![1]!.bottom).toBeCloseTo(cut.Y(20), 9);
    // Soğuk banyo: inerken büyür, beklerken değişmez, suda yeniden büyür.
    const cold = draw(state(100, '100', true));
    expect(cold.layers[0]).toHaveLength(1);
    for (const time of [0.3, 5, 70]) expect(shares(cold, 0, 0, cold.X(time)), `${time} s`).toEqual(closeTo([0, 0.733, 0.267]));
    const down = (t: number, x: number) => span(cold.layers[1]![0]!.points.filter(([px]) => Math.abs(px - x) <= 5.001), 1, cold.Y(t));
    expect((down(180, cold.X(0.1))[1] - down(180, cold.X(0.1))[0]) / 10).toBeCloseTo(0.356, 1);
    expect((down(40, cold.X(100))[1] - down(40, cold.X(100))[0]) / 10).toBeCloseTo(0.862, 1);
    // Beynit de perlitin rengindedir.
    const bainite = draw(state(300, '1000'));
    expect(shares(bainite, 0, 0, bainite.X(990))[0]).toBeGreaterThan(0.99);
  });

  it('M_s çizgisi 220 °C\'de martenzitin rengindedir, altı aynı renkle soluk dolar', () => {
    const { strokes, fills, Y, l } = draw(state(700, '10'));
    const line = strokes.find(({ color }) => color === MARTENSITE)!;
    expect([line.top, line.bottom, line.left, line.right]).toEqual([Y(220), Y(220), l.plot.x, l.plot.x + l.plot.w].map((value) => expect.closeTo(value, 9)));
    const zone = fills.find(({ color }) => color === 'rgb(255 0 255 / 0.1)')!;
    expect([zone.top, zone.bottom]).toEqual([expect.closeTo(Y(220), 9), expect.closeTo(Y(0), 9)]);
  });
});

describe('TTT görünümü: mikroyapı', () => {
  /** Kutudaki noktaların en üstteki dolgusu: perlit/beynit, martenzit ya da östenit; paylar sayarak */
  function fractions(p: TttParams, width: number) {
    const { l, micro } = draw(p, width);
    const kinds: Record<string, number> = { [SOFT_PRODUCT!]: 0, [MARTENSITE!]: 1, [SOFT_AUSTENITE!]: 2 };
    const fills = micro.filter(({ kind, color }) => kind === 'fill' && color in kinds).map(({ points, color }) => ({ points, kind: kinds[color]!, box: { left: Math.min(...points.map(([x]) => x)), right: Math.max(...points.map(([x]) => x)), top: Math.min(...points.map(([, y]) => y)), bottom: Math.max(...points.map(([, y]) => y)) } })).reverse();
    const count = [0, 0, 0];
    const n = 160;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const at = [l.micro.x + ((i + 0.5) / n) * l.micro.w, l.micro.y + ((j + 0.5) / n) * l.micro.h] as const;
        const top = fills.find(({ points, box }) => at[0] >= box.left && at[0] <= box.right && at[1] >= box.top && at[1] <= box.bottom && inside(points, at));
        if (top) count[top.kind]!++;
      }
    return count.map((value) => value / n ** 2);
  }

  it('görünen alan oranları modelin paylarıdır (kutuda nokta sayarak)', () => {
    for (const width of [262, 840])
      for (const p of [state(700, '10'), state(600, '10'), state(630, '10', true), state(680, '100', true), state(20, '1', true), state(150, '10'), state(450, '10', true)]) {
        const { transformed, martensite, austenite } = structureOf(p);
        const seen = fractions(p, width);
        [transformed, martensite, austenite].forEach((share, i) => expect(Math.abs(seen[i]! - share), `${width} px, ${JSON.stringify(p)}, ${i}`).toBeLessThan(0.02));
      }
  });

  it('perlit tanenin dışında, martenzit içindedir; perlit çizgisi sürekli, beynit çizgisi kesiktir', () => {
    for (const [p, dashed] of [[state(630, '10', true), false], [state(450, '10', true), true]] as const) {
      const { l, micro } = draw(p);
      const { transformed } = structureOf(p);
      const hexes = (color: string) => micro.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === 6);
      const [outer, core] = [hexes(SOFT_PRODUCT!), hexes(SOFT_AUSTENITE!)];
      expect([outer.length, core.length]).toEqual([21, 21]);
      const radius = ({ points }: DrawnShape) => (points[3]![1] - points[0]![1]) / 2;
      expect(radius(outer[0]!)).toBeCloseTo(l.micro.radius, 9);
      expect((radius(core[0]!) / radius(outer[0]!)) ** 2).toBeCloseTo(1 - transformed, 9);
      expect(core[0]!.points[0]![0]).toBeCloseTo(outer[0]!.points[0]![0], 9);
      const needles = micro.filter(({ kind, color }) => kind === 'fill' && color === MARTENSITE);
      expect(needles.length).toBeGreaterThan(80);
      expect(needles.every(({ points }) => core.some((shape) => points.every(([x, y]) => inside(shape.points, [x + (centre(boxOf(shape))[0] - x) * 1e-6, y + (centre(boxOf(shape))[1] - y) * 1e-6]))))).toBe(true);
      const lines = micro.filter(({ kind, color }) => kind === 'stroke' && color === WHITE);
      expect(lines.length).toBeGreaterThan(100);
      expect(new Set(lines.map(({ dash }) => dash.length > 0))).toEqual(new Set([dashed]));
      // Çizginin kalınlığı aralığın %11,1'idir: sementitin perlitteki payı.
      expect(lines[0]!.lineWidth / 7).toBeCloseTo(0.738 / 6.678, 9);
    }
    // Dönüşüm bitince çekirdek, hiç başlamayınca perlit çizilmez.
    expect(draw(state(650, '100')).micro.filter(({ color }) => color === SOFT_AUSTENITE)).toEqual([]);
    expect(draw(state(20, '1', true)).micro.filter(({ color }) => color === SOFT_PRODUCT || color === WHITE)).toEqual([]);
  });

  it.each(WIDTHS)('kutu tuvalin içindedir ve altıgen döşemenin tam bir tekrarıdır: %i px', (width) => {
    const { micro, plot, height } = layoutAt(width);
    expect((micro.w * micro.h) / ((3 * Math.sqrt(3) * micro.radius ** 2) / 2)).toBeCloseTo(micro.cols * micro.rows, 9);
    expect([micro.radius > 24, plot.h > 230, micro.x + micro.w <= width, micro.y + micro.h < height - 30]).toEqual([true, true, true, true]);
  });
});
const boxOf = ({ points }: DrawnShape): Box => ({ left: Math.min(...points.map(([x]) => x)), right: Math.max(...points.map(([x]) => x)), top: Math.min(...points.map(([, y]) => y)), bottom: Math.max(...points.map(([, y]) => y)) });

describe('TTT görünümü: yazılar', () => {
  /** Çizilen çizgi parçaları ve dolu şekiller; soluk dolgular (yüz, martenzit bölgesi) yazının altında kalabilir. */
  const inkOf = ({ shapes, l: { micro } }: ReturnType<typeof draw>) => {
    const segments: Array<[Point, Point, number]> = [];
    const boxes: Box[] = [{ left: micro.x, right: micro.x + micro.w, top: micro.y, bottom: micro.y + micro.h }];
    for (const shape of shapes) {
      // Mikroyapının içindekiler kutusuyla kırpılır: kutunun kendisi engeldir.
      if (shape.left >= micro.x - 0.01 && shape.top >= micro.y - 0.01) continue;
      const solid = shape.kind === 'fill' && !shape.color.startsWith('rgb');
      if (shape.kind === 'stroke' || (solid && shape.points.length > 2)) shape.points.forEach((point, i) => {
        const next = shape.points[i + 1] ?? (solid ? shape.points[0] : undefined);
        if (next) segments.push([point, next, shape.kind === 'stroke' ? shape.lineWidth / 2 : 0]);
      });
      if (solid && shape.points.length < 4) boxes.push(boxOf(shape));
    }
    return { segments, boxes };
  };
  const crosses = (box: Box, [[x1, y1], [x2, y2], half]: [Point, Point, number]): boolean => {
    if (Math.max(x1, x2) + half <= box.left || Math.min(x1, x2) - half >= box.right || Math.max(y1, y2) + half <= box.top || Math.min(y1, y2) - half >= box.bottom) return false;
    const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) + 1;
    return Array.from({ length: n + 1 }, (_, i) => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n] as const).some(([x, y]) => x > box.left - half && x < box.right + half && y > box.top - half && y < box.bottom + half);
  };

  it.each(WIDTHS)('birbirine, eğrilere, yola, noktaya, göze ve kenara binmez: %i px', (width) => {
    const found = new Set<string>();
    const l = layoutAt(width);
    const measures = [dejavuMeasure, narrowMeasure, wideSpacingMeasure];
    // Bütün durumlar en dar telefonda, öbür genişliklerde 15 °C arayla; üç yazı ölçüsü durumdan duruma döner.
    for (const [n, p] of (width === 262 ? STATES : statesOf(TEMPS.filter((_, i) => i % 3 === 0))).entries()) {
      const { segments, boxes } = inkOf(draw(p, width, { grains: false }));
      const labels = placeLabels(l, sceneState(p, solve(p), false), measures[n % 3]!);
      const where = `${n % 3} ${JSON.stringify(p)}`;
      labels.forEach(({ id, box }, i) => {
        if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) found.add(`${id} taşıyor ${where}`);
        for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) found.add(`${id} × ${other.id} ${where}`);
        if (boxes.some((other) => overlaps(box, other, 0))) found.add(`${id} × şekil ${where}`);
        if (segments.some((segment) => crosses(box, segment))) found.add(`${id} × çizgi ${where}`);
      });
    }
    expect([...found].slice(0, 8)).toEqual([]);
  });

  it('burun, perlit, beynit ve M_s olağan yazıda her durumda yazılır; burun ucun solunda, perlit burnun üstünde, beynit altındadır', () => {
    for (const [width, measure] of [[262, narrowMeasure], [262, dejavuMeasure], [330, dejavuMeasure], [840, dejavuMeasure]] as const) {
      const l = layoutAt(width);
      const { X, Y } = axes(l);
      const missing = STATES.filter((p) => {
        const labels = placeLabels(l, sceneState(p, solve(p), false), measure);
        const at = (id: string) => labels.find((label) => label.id === id);
        const [nose, pearlite, bainite, line] = ['burun', 'perlit', 'beynit', 'M_s'].map(at);
        return !(nose && pearlite && bainite && line) || nose.box.right > X(1) || Math.abs(nose.y - Y(550)) > 25 || pearlite.y > Y(550) || bainite.y < Y(550) || bainite.y > Y(220) || Math.abs(line.y - Y(220)) > 32;
      });
      expect(missing.slice(0, 3), `${width}`).toEqual([]);
    }
  });

  it('paylar tablodaki sayılardır; sıfır yazılan pay tuvalde yoktur', () => {
    const wrong = STATES.filter((p) => {
      const rows = Object.fromEntries(readoutRows(p, solve(p), false).map(({ id, value }) => [id, plain(value)]));
      const names = { pearlite: 'perlit', bainite: 'beynit', martensite: 'martenzit', austenite: 'kalan östenit' } as const;
      const want = Object.entries(names).filter(([id]) => rows[id] !== '%0,0').map(([id, name]) => `${name} ${rows[id]}`);
      const got = placeLabels(layoutAt(330), sceneState(p, solve(p), false), dejavuMeasure).filter(({ id }) => id.startsWith('pay')).map(({ text }) => plain(text));
      return JSON.stringify(got) !== JSON.stringify(want);
    });
    expect(wrong.slice(0, 3)).toEqual([]);
  });

  it('kilitliyken eğri, yol, yapı ve pay yok', () => {
    for (const width of [330, 840]) {
      const { texts, shapes } = draw(state(600, '10'), width, { locked: true });
      expect(texts.map(({ text }) => text)).toEqual(['°C', '727', '600', '500', '400', '300', '200', '100', '0', '0,1', '1', '10', '100', '1000', 'süre (s), logaritmik', '10⁴', 'mikroyapı (şema)']);
      expect(new Set(shapes.map(({ color }) => color))).toEqual(new Set([THEME.muted, THEME.border]));
    }
    const p = state(600, '10');
    expect(readoutRows(p, solve(p), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(p, solve(p), true)).not.toMatch(/\d|perlit|burun|burnu/);
    expect(plain(summaryText(solve(p), false, true))).toBe('Banyo 600 °C, 10 s, sonra su yok.');
  });

  it('açıklama listesinin renkleri çizimin renkleridir', () => {
    const source = readFileSync(path.resolve('src/components/sims/ttt/TttView.svelte'), 'utf8');
    const swatch = (name: string) => new RegExp(`\\.swatch--${name} \\{([^}]+)\\}`).exec(source)![1]!.replace(/\s+/g, ' ').trim();
    expect(LEGEND.map((item) => [item.text, swatch(item.swatch)])).toEqual([
      ['Östenit', 'background: var(--c-dynamic);'],
      ['Perlit; beynitte çizgiler kesiktir', 'background: repeating-linear-gradient(90deg, var(--c-static) 0 3px, var(--text) 3px 4px);'],
      ['Martenzit', 'background: var(--c-mark);'],
      ['Başlama eğrisi (yüzün profili): %1 dönüştü; kesikli eğri: %99 dönüştü', 'height: 3px; background: var(--c-static); vertical-align: 0.25em;'],
      ['Bant: parçanın yolu, ucundaki nokta şimdiki yeri; renklerin eni payları gösterir', 'background: linear-gradient(var(--c-dynamic) 50%, var(--c-static) 50%);'],
      ['Kesikli ok: ani iniş, süre işlemez', 'background: conic-gradient(from 330deg at 50% 100%, var(--text) 60deg, transparent 0);'],
    ]);
    const { layers } = draw(state(630, '10', true));
    expect(layers.map((layer) => layer.length)).toEqual([2, 2, 2]);
  });
});

describe('TTT görünümü: metinler', () => {
  it('tablo: gösteri sonu, yarıda kesilen dönüşüm, beynit ve M_s\'nin altı', () => {
    const rows = (p: TttParams) => readoutRows(p, solve(p), false).map(({ value }) => plain(value));
    expect(readoutRows(state(600, '10'), solve(state(600, '10')), false).map(({ label, symbol }) => [label, symbol])).toEqual([
      ['Bu banyoda dönüşüm başlar', ''], ['Perlit', ''], ['Beynit', ''], ['Martenzit', 'W_M'], ['Kalan östenit', ''], ['Parçanın son sıcaklığı', 'T_son'],
    ]);
    expect(rows(state(600, '10'))).toEqual(['1,4 s sonra, perlit', '%97,7', '%0,0', '%0,0', '%2,3', '600 °C']);
    expect(rows(state(630, '10', true))).toEqual(['2,6 s sonra, perlit', '%44,3', '%0,0', '%49,5', '%6,2', '20 °C']);
    expect(rows(state(300, '1000'))).toEqual(['99 s sonra, beynit', '%0,0', '%100,0', '%0,0', '%0,0', '300 °C']);
    expect(rows(state(150, '1'))).toEqual(['hemen, martenzit', '%0,0', '%0,0', '%53,7', '%46,3', '150 °C']);
    expect([9.94, 9.96, 336.1, 999.6, 2781, 14384, 193100].map((s) => plain(durationText(s)))).toEqual(['9,9 s', '10 s', '336 s', '17 dk', '46 dk', '4 saat', '54 saat']);
  });

  it('özet her kontrolle değişir ve payları söyler', () => {
    const said = (p: TttParams) => plain(summaryText(solve(p), p.quench, false));
    expect(said(state(600, '10'))).toBe('Banyo 600 °C, 10 s, sonra su yok: perlit %97,7, kalan östenit %2,3.');
    expect(said(state(630, '10', true))).toBe('Banyo 630 °C, 10 s, sonra su var: perlit %44,3, martenzit %49,5, kalan östenit %6,2.');
    for (const change of [{ temp: 605 }, { hold: '100' as const }, { quench: true }]) expect(said({ ...state(600, '10'), ...change })).not.toBe(said(state(600, '10')));
  });

  it('ekran okuyucu adı yolu, eğrilere göre yerini ve suyu aralığın uçlarında da doğru söyler', () => {
    const said = (p: TttParams) => plain(stageLabel(p, solve(p), false));
    const cases: ReadonlyArray<[TttParams, string]> = [
      [state(700, '10'), 'Parça 700 °C\'lik banyoya bir anda iner, 10 s bekler: başlama eğrisine varmaz, östenit kalır. Parça hâlâ banyoda.'],
      [state(600, '10'), 'başlama eğrisini geçer, bir bölümü perlite döner. Parça hâlâ banyoda.'],
      [state(650, '100', true), 'bitiş eğrisini de geçer, neredeyse bütünüyle perlite döner. Sonra 20 °C\'lik suya iner; yapı değişmez.'],
      [state(450, '10', true), 'başlama eğrisini geçer, bir bölümü beynite döner. Sonra 20 °C\'lik suya iner; kalan östenitin çoğu martenzite döner.'],
      [state(150, '1000'), 'martenzitin başladığı çizginin altında bekler; martenzitin payı beklerken değişmez. Parça hâlâ banyoda.'],
      [state(20, '1', true), 'martenzitin başladığı çizginin altında bekler; martenzitin payı beklerken değişmez. Banyo zaten suyun sıcaklığında.'],
      [state(720, '1000', true), 'başlama eğrisine varmaz, östenit kalır. Sonra 20 °C\'lik suya iner; kalan östenitin çoğu martenzite döner.'],
      [state(25, '10', true), 'martenzitin payı beklerken değişmez. Sonra 20 °C\'lik suya iner; kalan östenitin bir bölümü daha martenzite döner.'],
    ];
    for (const [p, part] of cases) expect(said(p)).toContain(part);
    // Simge değil söz: ekran okuyucu "M_s"yi "M alt çizgi s" diye okurdu.
    expect(STATES.map(said).filter((text) => /[_₀-₉]/u.test(text)).slice(0, 3)).toEqual([]);
    // Eğrilere göre yer, her durumda payla uyuşur: %1 başlama, %99 bitiş.
    const wrong = STATES.filter((p) => {
      const text = said(p);
      const { transformed } = structureOf(p);
      const becomes = p.temp >= 550 ? 'perlite döner' : 'beynite döner';
      const says = /varmaz/.test(text) ? transformed < 0.01 : text.includes(`bir bölümü ${becomes}`) ? transformed >= 0.01 && transformed < 0.99 : text.includes(`bütünüyle ${becomes}`) ? transformed >= 0.99 : p.temp < 220;
      return !says;
    });
    expect(wrong.slice(0, 3)).toEqual([]);
    // Suyun etkisi, her durumda: kalan östenitin suda dönen payı ve tabloda yazan paylar (25 °C'lik banyoda %5,4'ü, 80 °C'de %48,3'ü döner).
    const shares = (p: TttParams) => readoutRows(p, solve(p), false).slice(1, 5).map(({ value }) => value).join();
    const misled = STATES.filter((p) => {
      const [bath, after] = [structureOf({ ...p, quench: false }), structureOf(p)];
      const turned = (after.martensite - bath.martensite) / bath.austenite;
      const claims: ReadonlyArray<readonly [string, boolean]> = [
        ['Parça hâlâ banyoda.', !p.quench],
        ['Banyo zaten suyun sıcaklığında.', p.quench && p.temp === 20],
        ['suya iner; yapı değişmez.', p.quench && shares(p) === shares({ ...p, quench: false })],
        ['suya iner; kalan östenitin çoğu martenzite döner.', p.quench && turned > 0.5],
        ['suya iner; kalan östenitin bir bölümü daha martenzite döner.', p.quench && bath.martensite > 0 && turned > 0],
      ];
      const made = claims.filter(([sentence]) => said(p).includes(sentence));
      return made.length !== 1 || !made[0]![1];
    });
    expect(misled.slice(0, 3)).toEqual([]);
  });
});
