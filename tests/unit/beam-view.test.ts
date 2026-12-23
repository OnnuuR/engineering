import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/beam/geometry';
import { collisions, placeLabels } from '@/components/sims/beam/labels';
import { drawScene } from '@/components/sims/beam/renderer';
import { stage } from '@/components/sims/beam/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/beam/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { beamSim, type BeamParams } from '@/lib/sim/beam.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve üstü: geniş ekran */
const WIDTHS = [262, 288, 330, 358, 420, 519, 520, 599, 640, 760, 860];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const PLACES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
const loads: Array<Pick<BeamParams, 'load' | 'a'>> = [{ load: 'spread', a: 2 }, ...PLACES.flatMap((a) => [{ load: 'point', a } as const, { load: 'both', a } as const])];
const CUTS = Array.from({ length: 61 }, (_, i) => i / 10);
const solve = (p: BeamParams) => beamSim.solve({ ...p });
const sceneOf = (p: BeamParams, l: Layout, locked = false) => sceneState(p, solve(p), locked, l.compact);
const plain = (text: string) => text.replace(/\s/g, ' ');

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', surface: '#111111', staticColor: '#0000ff', mark: '#ff00aa', dynamic: '#ff8800', warn: '#ffff00',
} as Theme;
const PLUS = { fill: 'rgb(0 0 255 / 0.45)', line: '#0000ff' };
const MINUS = { fill: 'rgb(255 0 170 / 0.45)', line: '#ff00aa' };

function draw(p: BeamParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, l, locked), THEME);
  const { shapes, texts } = recording;
  /** V bandının altı: bunun altındaki çizgiler M bandındadır */
  const split = l.rows.moment;
  const strokes = shapes.filter(({ kind }) => kind === 'stroke');
  const triangles = shapes.filter(({ kind, points }) => kind === 'fill' && points.length === 3);
  const isPlus = ({ color }: DrawnShape) => color === PLUS.line;
  return {
    l,
    texts,
    said: texts.map(({ text }) => plain(text)),
    shapes,
    painted: shapes.filter(({ kind, color }) => kind === 'fill' && [PLUS.fill, MINUS.fill].includes(color)),
    curves: strokes.filter((entry) => entry.lineWidth === 3 && entry.top >= split && [PLUS.line, MINUS.line].includes(entry.color)),
    pen: shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.text && points.length === 2).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2] as const)[0],
    rollers: strokes.filter(({ lineWidth }) => lineWidth === 7),
    cut: strokes.filter(({ color, dash }) => color === THEME.warn && dash.length > 0),
    /** V'nin sıfırını M'nin tepesine bağlayan noktalı çizgi; kesim çizgisinin kesikliği başkadır */
    link: strokes.filter(({ dash }) => dash.join() === '2,4'),
    /** Kuvvet okları (yük, tepkiler, yüzdeki V): kuyruktan uca boy [px], aşağı artı. Ucun üçgeni gövdeden hemen önce çizilir. */
    forces: shapes.flatMap(({ kind, lineWidth, points, color, alpha }, i) =>
      kind === 'stroke' && lineWidth === 3 && points.length === 2 && points[0]![0] === points[1]![0] ? [{ color, alpha, down: shapes[i - 1]!.points[0]![1] - points[0]![1] }] : [],
    ),
    isPlus,
    /** Kesimin yüzündeki V oku: kirişin hizasında, tek renkli üçgen */
    face: triangles.filter(({ color, top, bottom, points }) => color !== THEME.dynamic && color !== THEME.text && bottom < l.beam.foot && top > 20 && points[0]![0] > l.left),
    arcHead: triangles.filter(({ color, bottom }) => color === THEME.text && bottom < l.beam.foot)[0],
    arc: strokes.filter(({ color, points }) => color === THEME.text && points.length > 8 && points[0]![1] < l.beam.foot + 10)[0],
    heading: triangles.filter(({ color, top }) => color === THEME.text && top > split)[0],
    triangles,
    strokes,
  };
}
/** Köşeleri verilen çokgenin alanı [px²], ayakkabı bağı formülüyle */
const polygon = (points: ReadonlyArray<readonly [number, number]>) =>
  Math.abs(points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length]![1] - points[(i + 1) % points.length]![0] * y, 0)) / 2;

describe('kiriş görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, kirişe, oklara, iki eğriye, ruloya, kaleme ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const load of loads)
        for (const x of CUTS)
          for (const locked of x === 0 ? [false, true] : [false]) {
            const s = sceneOf({ ...load, x }, l, locked);
            for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...load, x, locked }));
          }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabittir: iki bant 1 kN ve 1 kN·m için aynı pikseli kullanır; en büyük değerler bantlara sığar', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const largest = draw({ load: 'both', a: 3, x: 3 }, width);
      const top = Math.min(...largest.curves.map((entry) => entry.top));
      expect(l.momentAxis - top, String(width)).toBeCloseTo(27 * l.unit, 6);
      expect(top).toBeGreaterThan(l.rows.moment + l.font / 2);
      // En büyük |V| 16 kN: V bandı okuma satırının altında başlar, M satırının üstünde biter.
      expect(l.shearAxis - 16 * l.unit).toBeGreaterThanOrEqual(l.rows.shear + l.font / 2);
      expect(l.shearAxis + 16 * l.unit).toBeLessThanOrEqual(l.rows.moment - l.font / 2);
    }
  });

  it('390 px telefonda ana etki: gösteri tepeyi 40 pikselden, boyanan genişliği 260 pikselden çok yapar', () => {
    const { painted, curves, l } = draw({ load: 'spread', a: 2, x: 6 });
    expect(l.momentAxis - Math.min(...curves.map((entry) => entry.top))).toBeGreaterThan(40);
    expect(Math.max(...painted.map((entry) => entry.right)) - Math.min(...painted.map((entry) => entry.left))).toBeGreaterThan(260);
    expect(draw({ load: 'spread', a: 2, x: 0 }).painted).toEqual([]);
  });
});

describe('kiriş görünümü: çizim modelin söylediğini söyler', () => {
  it('boyanan alan, sıfırın altındaki eksi sayılınca, kalemin yüksekliğidir (19 yük, 61 kesim)', () => {
    const wrong: string[] = [];
    for (const load of loads)
      for (const x of CUTS) {
        const { painted, pen, l } = draw({ ...load, x });
        // Alan [kN·m]: piksel karesi, metre ve kN başına piksele bölünür. İşaret, parçanın çizgiye göre yerindendir.
        const area = painted.reduce((sum, { points, bottom, color }) => {
          const above = bottom <= l.shearAxis + 1e-6;
          if (above !== (color === PLUS.fill)) wrong.push(`renk ${JSON.stringify({ ...load, x })}`);
          return sum + ((above ? 1 : -1) * polygon(points)) / (l.metre * l.unit);
        }, 0);
        const height = (l.momentAxis - pen![1]) / l.unit;
        if (Math.abs(area - height) > 1e-6 || Math.abs(height - (solve({ ...load, x }).moment as number)) > 1e-6) wrong.push(`${JSON.stringify({ ...load, x })}: alan ${area}, yükseklik ${height}`);
        if (Math.abs(pen![0] - (l.left + x * l.metre)) > 1e-6) wrong.push(`kalem kesimde değil ${JSON.stringify({ ...load, x })}`);
      }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('M eğrisi V artıyken yükselen mavi, eksiyken inen pembe parçalardan oluşur; tepe renklerin buluştuğu yerdedir, noktalı çizgi V = 0\'ı ona bağlar', () => {
    for (const load of loads) {
      const { curves, isPlus, link, l } = draw({ ...load, x: 6 });
      const peakAt = solve({ ...load, x: 6 }).peakAt as number;
      for (const curve of curves) {
        const ys = curve.points.map(([, y]) => y);
        const way = ys.slice(1).every((y, i) => (isPlus(curve) ? y <= ys[i]! + 1e-6 : y >= ys[i]! - 1e-6));
        expect(way, JSON.stringify(load)).toBe(true);
      }
      const last = curves.filter(isPlus).at(-1)!;
      const first = curves.find((curve) => !isPlus(curve))!;
      expect(last.points.at(-1)).toEqual([expect.closeTo(first.points[0]![0], 6), expect.closeTo(first.points[0]![1], 6)]);
      expect((last.points.at(-1)![0] - l.left) / l.metre).toBeCloseTo(peakAt, 6);
      expect(Math.min(...curves.map((curve) => curve.top))).toBeCloseTo(last.points.at(-1)![1], 6);
      const [at, top] = last.points.at(-1)!.map((value) => expect.closeTo(value, 6));
      expect(link.map(({ points }) => points), JSON.stringify(load)).toEqual([[[at, expect.closeTo(l.shearAxis, 6)], [at, top]]]);
      // Kesim tepeye varmadan ve kapı kilitliyken bu çizgi yoktur: kapının cevabını o söyler.
      expect(CUTS.filter((x) => draw({ ...load, x }).link.length > 0), JSON.stringify(load)).toEqual(CUTS.filter((x) => x >= peakAt));
      expect(draw({ ...load, x: 6 }, 330, true).link).toEqual([]);
    }
  });

  it('tek kesim çizgisi kirişten M bandına iner; rulo, kalem ve kesim aynı x\'tedir; çizgi hiçbir yazıdan geçmez', () => {
    for (const x of [0, 0.7, 1.4, 3, 4.9, 6]) {
      const { cut, rollers, pen, l, texts } = draw({ load: 'both', a: 2, x });
      const at = l.left + x * l.metre;
      expect(Math.min(...cut.map(({ top }) => top))).toBeLessThan(l.beam.top);
      expect(Math.max(...cut.map(({ bottom }) => bottom))).toBeGreaterThan(l.momentAxis);
      for (const entry of [...cut, ...rollers]) expect([entry.left, entry.right]).toEqual([expect.closeTo(at, 6), expect.closeTo(at, 6)]);
      expect(pen![0]).toBeCloseTo(at, 6);
      for (const text of texts) for (const { top, bottom } of cut) expect(text.left < at && text.right > at && text.top < bottom && text.bottom > top, `${text.text} x ${x}`).toBe(false);
    }
  });

  it('kesimin sol yüzünde artı V aşağı, eksi V yukarı; boyu yüklerle aynı ölçekte', () => {
    for (const [load, x, v] of [['spread', 0.5, 5], ['spread', 5.5, -5], ['both', 0, 14], ['point', 5, -4]] as const) {
      const scene = draw({ load, a: 2, x });
      const at = scene.l.left + x * scene.l.metre;
      expect(scene.face).toHaveLength(1);
      expect(scene.face[0]!.color).toBe(v > 0 ? PLUS.line : MINUS.line);
      const tip = scene.face[0]!.points[0]!;
      const neck = scene.face[0]!.points[1]![1];
      // Ekranda y aşağı büyür: artı V'nin ucu gövdesinin altındadır.
      expect(Math.sign(tip[1] - neck), `V ${v}`).toBe(Math.sign(v));
      expect(tip[0] - at).toBeGreaterThan(0);
      expect(tip[0] - at).toBeLessThan(10);
    }
    // 12 kN'luk yük, 14 kN'luk sol tepki ve 14 kN'luk V: boyları oranlıdır; yük aşağı, tepki yukarı bakar.
    const { strokes, triangles, l } = draw({ load: 'both', a: 2, x: 0 });
    /** `near` yakınındaki kalın okun kuyruktan uca uzunluğu; artı: aşağı */
    const lengthOf = (color: string, near: number, from: number, to: number) => {
      const here = ({ color: own, points, top, bottom }: DrawnShape) => own === color && Math.abs(points[0]![0] - near) < 1 && top > from && bottom < to;
      const shaft = strokes.find((entry) => entry.lineWidth === 3 && here(entry))!;
      return triangles.filter(here).at(-1)!.points[0]![1] - shaft.points[0]![1];
    };
    const load = lengthOf(THEME.dynamic, l.left + 2 * l.metre, 0, l.beam.top + 1);
    const reaction = lengthOf(PLUS.line, l.left, l.beam.foot, l.rows.moment);
    const face = lengthOf(PLUS.line, l.left + 5, 0, l.rows.shear);
    expect(load).toBeGreaterThan(25);
    expect([reaction / load, face / load]).toEqual([expect.closeTo(-14 / 12, 6), expect.closeTo(14 / 12, 6)]);
  });

  it('sol parça dengede çizilir: belirgin oklar ile kesime kadarki yayılı yük sıfıra toplanır (19 yük, 61 kesim); kilitliyken bütün kiriş', () => {
    // Ölçek çizimden: 12 kN'luk yükün oku.
    const scale = draw({ load: 'point', a: 3, x: 6 }).forces.find(({ color }) => color === THEME.dynamic)!.down / 12;
    const wrong: string[] = [];
    for (const load of loads)
      for (const x of CUTS)
        for (const locked of x === 0 ? [false, true] : [false]) {
          const { forces, strokes, face, l } = draw({ ...load, x }, 330, locked);
          // Yayılı yükün okları ölçekli değildir: yükü, belirgin üst çizgisinin boyudur (metrede 2 kN).
          const comb = strokes.filter(({ color, alpha, points }) => color === THEME.dynamic && alpha === 1 && points[0]![1] === points[1]![1]);
          const spread = comb.reduce((sum, { left, right }) => sum + (2 * (right - left)) / l.metre, 0);
          const total = forces.filter(({ alpha }) => alpha === 1).reduce((sum, { down }) => sum + down / scale, spread);
          // Boyu 2 pikselden kısa V oku (0,8 kN'dan azı) çizilmez: yalnızca o kadarı eksik kalabilir.
          if (Math.abs(total) > (locked || face.length > 0 ? 0 : 0.8) + 1e-6) wrong.push(`${JSON.stringify({ ...load, x, locked })}: ${total} kN`);
        }
    expect(wrong).toEqual([]);
  });

  it('kesimin sol yüzünde M yayı saat yönünün tersinedir: alttan üste, ucu sola bakar; M sıfırken yoktur', () => {
    for (const p of [{ load: 'spread', a: 2, x: 3 }, { load: 'both', a: 4, x: 5.5 }, { load: 'point', a: 1, x: 0.2 }] as const) {
      const { arc, arcHead, l } = draw(p);
      const at = l.left + p.x * l.metre;
      expect(arc!.points[0]![1]).toBeGreaterThan(l.beam.axis);
      expect(arc!.points.at(-1)![1]).toBeLessThan(l.beam.axis);
      expect(Math.min(...arc!.points.map(([x]) => x))).toBeGreaterThan(at);
      // Dönme yönü: yüzün ortasından uca giden kol ile ucun yönünün çarpımı, y yukarı sayılınca artı (saat yönünün tersi).
      const [tip, a, b] = arcHead!.points as [[number, number], [number, number], [number, number]];
      const way = [tip[0] - (a[0] + b[0]) / 2, tip[1] - (a[1] + b[1]) / 2] as const;
      const arm = [tip[0] - at, tip[1] - l.beam.axis] as const;
      expect(-(arm[0] * way[1] - arm[1] * way[0]), JSON.stringify(p)).toBeGreaterThan(0);
      expect(way[0]).toBeLessThan(0);
    }
    for (const x of [0, 6]) expect(draw({ load: 'spread', a: 2, x }).arcHead).toBeUndefined();
  });

  it('kalemin yönü V\'nin işaretindedir: artıyken yukarı, sıfırken yatay, eksiyken aşağı', () => {
    const risingAt = (p: BeamParams) => {
      const { heading, pen } = draw(p);
      const rise = pen![1] - heading!.points[0]![1];
      expect(heading!.points[0]![0]).toBeGreaterThan(pen![0]);
      return Math.abs(rise) < 1e-6 ? 0 : Math.sign(rise);
    };
    for (const [x, way] of [[0, 1], [1.5, 1], [3, 0], [4.5, -1]] as const) expect(risingAt({ load: 'spread', a: 2, x }), `x ${x}`).toBe(way);
    // Tekil yükün altında: kalem yükselerek gelir, inerek gider.
    expect(risingAt({ load: 'point', a: 2, x: 2 })).toBe(-1);
    expect(risingAt({ load: 'both', a: 1, x: 1 })).toBe(1);
  });

  it('tekil yükün altında rulo iki değeri birden kaplar, M eğrisi kesintisiz geçer ama kırılır', () => {
    const { rollers, l, said } = draw({ load: 'point', a: 2, x: 2 });
    expect(said).toContain('V = 8,0 → −4,0 kN');
    const spans = rollers.map(({ color, top, bottom }) => [color, (l.shearAxis - top) / l.unit, (l.shearAxis - bottom) / l.unit]);
    expect(spans).toEqual([[PLUS.line, expect.closeTo(8, 6), expect.closeTo(0, 6)], [MINUS.line, expect.closeTo(0, 6), expect.closeTo(-4, 6)]]);
    const [up, down] = draw({ load: 'point', a: 2, x: 6 }).curves as [DrawnShape, DrawnShape];
    expect(up.points.at(-1)).toEqual(down.points[0]);
    const slope = ({ points }: DrawnShape) => (points[0]![1] - points.at(-1)![1]) / (points.at(-1)![0] - points[0]![0]);
    expect(slope(up) / slope(down)).toBeCloseTo(8 / -4, 6);
  });

  it('kesimin sağında kalan parça soluktur; kilitliyken bütün kiriş belirgindir', () => {
    const beams = (p: BeamParams, locked = false) => draw(p, 330, locked).shapes.filter(({ kind, color }) => kind === 'fillRect' && color === '#c9a26b');
    const [right, left] = beams({ load: 'both', a: 4, x: 2 }) as [DrawnShape, DrawnShape];
    expect(left.alpha).toBe(1);
    expect(right.alpha).toBeLessThan(0.5);
    expect(left.right).toBeCloseTo(right.left, 6);
    expect(beams({ load: 'both', a: 4, x: 0 }, true).map(({ alpha }) => alpha)).toEqual([1]);
    // Tekil yük, kesim onu geçince belirginleşir. Kesim tam altındayken sağ parçadadır: yüzdeki V, yükün solundaki değerdir.
    const load = (x: number) => draw({ load: 'point', a: 4, x }).triangles.find(({ color }) => color === THEME.dynamic)!.alpha;
    expect([load(3.9), load(4), load(4.1)]).toEqual([right.alpha, right.alpha, 1]);
  });
});

describe('kiriş görünümü: kilit ve metin', () => {
  it('kilitliyken kesim, boya, kalem, M eğrisi ve M\'nin sayısı yoktur; V çizgisi ve yük durur', () => {
    const { said, painted, curves, pen, rollers, cut, arcHead, shapes, l } = draw({ load: 'spread', a: 2, x: 0 }, 330, true);
    expect(said).toEqual(['w = 2 kN/m', 'A', 'B', '6,0 kN', '6,0 kN', 'V (kN)', 'M = ?', '12', '6', '0', '−6', '−12', '0', '1', '2', '3', '4', '5', '6 m']);
    expect([painted, curves, rollers, cut]).toEqual([[], [], [], []]);
    expect([pen, arcHead]).toEqual([undefined, undefined]);
    // M bandında yalnızca x ekseninin çizgisi vardır.
    expect(shapes.filter(({ top }) => top > l.rows.moment)).toHaveLength(1);
    const q = solve({ load: 'spread', a: 2, x: 0 });
    expect(readoutRows(q, true).map(({ value }) => plain(value))).toEqual(['6,0 kN', HIDDEN, HIDDEN, HIDDEN, '6,0 kN', '6,0 kN']);
    for (const text of [stageLabel({ load: 'spread', a: 2, x: 0 }, q, true), summaryText({ load: 'spread', a: 2, x: 0 }, q, true)]) expect(text).not.toMatch(/kN·m|tepe|en büyük/);
  });

  it('tablo, özet ve resmin adı aynı değerleri söyler; geniş tuval büyüklüklerin adını yazar', () => {
    const p = { load: 'both', a: 1, x: 1 } as const;
    expect(readoutRows(solve(p), false).map(({ value }) => plain(value))).toEqual(['14,0 → 2,0 kN', '15,0 kN·m', '15,0 kN·m', '16,0 kN·m', '16,0 kN', '8,0 kN']);
    expect(plain(summaryText(p, solve(p), false))).toBe(
      'Kirişte boydan boya 2 kN/m yayılı yük ve soldan 1,0 m uzakta 12 kN tekil yük. Kesim 1,0 m uzakta: kesme kuvveti yükün solunda 14,0 kN, sağında 2,0 kN, eğilme momenti 15,0 kN·m.',
    );
    expect(plain(stageLabel({ ...p, x: 3 }, solve({ ...p, x: 3 }), false))).toContain('Kesme kuvveti −2,0 kN, işareti eksi. Eğilme momenti, kesime kadar boyanan alan kadar: 15,0 kN·m.');
    expect(draw({ load: 'spread', a: 2, x: 3 }, 640).said).toEqual(expect.arrayContaining(['Kesme kuvveti V = 0,0 kN', 'Eğilme momenti M = 9,0 kN·m']));
  });

  it('özet her kontrolle değişir', () => {
    const base: BeamParams = { load: 'both', a: 2, x: 1 };
    const said = (p: BeamParams) => summaryText(p, solve(p), false);
    for (const change of [{ x: 1.1 }, { a: 2.5 }, { load: 'point' }, { load: 'spread' }] as const) expect(said({ ...base, ...change }), JSON.stringify(change)).not.toBe(said(base));
  });
});
