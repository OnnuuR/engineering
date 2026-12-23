import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/boundarylayer/geometry';
import { collisions, placeLabels } from '@/components/sims/boundarylayer/labels';
import { LEGEND, drawScene } from '@/components/sims/boundarylayer/renderer';
import { stage } from '@/components/sims/boundarylayer/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/boundarylayer/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { boundarylayerSim, type BoundarylayerParams } from '@/lib/sim/boundarylayer.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve üstü: geniş ekran */
const WIDTHS = [262, 288, 330, 358, 420, 519, 520, 599, 640, 760, 860];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const GRID: BoundarylayerParams[] = [4, 4.5, 5, 5.5, 6, 6.5, 7].flatMap((v) => Array.from({ length: 61 }, (_, k) => ({ k, v })));
const solve = (p: BoundarylayerParams) => boundarylayerSim.solve({ ...p });
const sceneOf = (p: BoundarylayerParams, l: Layout, locked = false) => sceneState(p, solve(p), locked, l.compact);
const plain = (text: string) => text.replace(/\s/g, ' ');

const THEME = { text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', mark: '#ff00aa', dynamic: '#ff8800', warn: '#ffff00' } as Theme;
const FORWARD = [THEME.dynamic, 'rgb(255 136 0 / 0.75)'];
const BACKWARD = [THEME.mark, 'rgb(255 0 170 / 0.75)'];

interface DrawnTooth {
  /** Kuyruktan uca boy [px]; ucu sola bakan ok eksidir */
  length: number;
  y: number;
  color: string;
  /** Ucun boyu [px]: en alttaki okta büyüktür */
  size: number;
}
interface DrawnComb {
  x: number;
  plate: number;
  top: number;
  teeth: DrawnTooth[];
}

/** Taraklar çizimden okunur: beyaz sap, ardından profil eğrisi ve alttan üste oklar (üçgen uç, sonra gövde). */
function combsIn(shapes: readonly DrawnShape[]): DrawnComb[] {
  const combs: DrawnComb[] = [];
  let open: DrawnComb | null = null;
  for (const { kind, color, points, left, right, top, bottom } of shapes) {
    if (kind === 'stroke' && color === 'rgb(255 255 255 / 0.35)') combs.push((open = { x: points[0]![0], plate: points[0]![1], top: points[1]![1], teeth: [] }));
    else if (open && kind === 'fill' && [...FORWARD, ...BACKWARD].includes(color)) {
      if (points.length === 2) open.teeth.push({ length: 0, y: (top + bottom) / 2, color, size: right - left });
      else open.teeth.push({ length: points[0]![0] - open.x, y: points[0]![1], color, size: Math.sign(points[0]![0] - points[1]![0]) * (points[2]![1] - points[1]![1]) });
    } else if (kind === 'fill') open = null;
  }
  return combs;
}

function draw(p: BoundarylayerParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, l, locked), THEME);
  const { shapes, texts } = recording;
  const combs = combsIn(shapes);
  const levels = shapes.filter(({ kind, color }) => kind === 'stroke' && color === 'rgb(170 170 170 / 0.2)').map(({ top }) => top);
  return {
    l,
    shapes,
    texts,
    said: texts.map(({ text }) => plain(text)),
    /** Üstteki ve alttaki şerit, tarakların levhasına göre */
    strips: [combs.slice(0, 5), combs.slice(5)] as const,
    /** Tepenin eğrisi ve ölçeği: 10 ve 20 Pa çizgilerinin arası */
    curve: shapes.find(({ kind, color, points }) => kind === 'stroke' && color === THEME.staticColor && points.length > 10)!.points,
    pascal: (levels[0]! - levels[1]!) / 10,
    base: 2 * levels[0]! - levels[1]!,
    drops: shapes.filter(({ kind, color, dash }) => kind === 'stroke' && color === 'rgb(255 255 0 / 0.8)' && dash.length > 0),
    dots: shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.warn && points.length === 2),
    /** Levhanın üstündeki ayrılma işareti */
    marks: shapes.filter(({ kind, color, lineWidth }) => kind === 'stroke' && color === THEME.warn && lineWidth === 3),
    wedges: shapes.filter(({ kind, color }) => kind === 'fill' && color === 'rgb(255 0 170 / 0.22)'),
    edges: shapes.filter(({ kind, color }) => kind === 'stroke' && color === 'rgb(255 255 255 / 0.5)'),
    plates: shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.muted && points.length === 4),
    grit: shapes.filter(({ color }) => color === '#c9a26b'),
    bars: shapes.filter(({ kind, color, points, lineWidth }) => kind === 'stroke' && color === THEME.muted && lineWidth === 1.25 && points[0]![0] === points[1]![0]),
  };
}

/** Ayrılma noktaları [m], ürünün dışında hesaplandı (Thwaites 0,12314/k; Stratford bağıntısının kökü); levhada yoksa `null`. */
const POINTS: ReadonlyArray<[BoundarylayerParams, number | null, number | null]> = [
  [{ k: 50, v: 7 }, 0.2463, 0.5604],
  [{ k: 60, v: 7 }, 0.2052, 0.459],
  [{ k: 40, v: 4 }, 0.3079, 0.6784],
  [{ k: 30, v: 4 }, 0.4105, 0.9297],
  [{ k: 20, v: 7 }, 0.6157, null],
  [{ k: 10, v: 7 }, null, null],
  [{ k: 0, v: 7 }, null, null],
];
const STATIONS = [0.1, 0.28, 0.46, 0.64, 0.82];

describe('sınır tabaka görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, levhalara, oklara, tepenin eğrisine, noktalara ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const p of GRID) {
        const s = sceneOf(p, l);
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
      }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('şeritler, tepe ve oklar tuvalin içindedir; ok sonraki tarağa değmez', () => {
    const wrong: string[] = [];
    for (const width of [262, 330, 760])
      for (const p of GRID.filter(({ k }) => k % 10 === 0 || k === 13)) {
        const { shapes, strips, l } = draw(p, width);
        const out = shapes.filter(({ left, right, top, bottom }) => left < 0 || right > l.width || top < 0 || bottom > l.height);
        if (out.length > 0) wrong.push(`dışarıda ${width} ${JSON.stringify(p)}`);
        for (const combs of strips)
          for (const [i, comb] of combs.slice(1).entries())
            for (const [j, tooth] of comb.teeth.entries()) if (comb.x + Math.min(0, tooth.length) <= combs[i]!.x + combs[i]!.teeth[j]!.length) wrong.push(`değiyor ${width} ${JSON.stringify(p)}`);
      }
    expect(wrong).toEqual([]);
  });

  it('telefonda ana etki: gösteri sonunda iki ayrılma noktasının arası 390 px\'te 60, 320 px\'te 48 pikselden çoktur', () => {
    for (const [width, least] of [[330, 60], [262, 48]] as const) {
      const [first, second] = draw({ k: 50, v: 7 }, width).marks;
      expect(second!.left - first!.left).toBeGreaterThan(least);
    }
  });
});

describe('sınır tabaka görünümü: çizim modelin söylediğini söyler', () => {
  it('üst şerit laminer, alt şerit türbülanslıdır; zımpara yalnızca alt levhanın ön kenarındadır', () => {
    const { texts, strips, plates, grit, l } = draw({ k: 50, v: 7 });
    const [upper, lower] = strips.map((combs) => combs[0]!.plate) as [number, number];
    const rowOf = (name: string) => texts.find(({ text }) => text === name)!;
    expect(rowOf('Laminer').bottom).toBeLessThan(upper);
    expect(rowOf('Türbülanslı').top).toBeGreaterThan(upper);
    expect(rowOf('Türbülanslı').bottom).toBeLessThan(lower);
    expect(plates.map(({ top }) => top)).toEqual([upper, lower]);
    expect(grit).toHaveLength(4);
    for (const { bottom, left, right } of grit) {
      expect(bottom).toBe(lower);
      expect(left).toBeGreaterThanOrEqual(l.left);
      expect(right).toBeLessThan(strips[1][0]!.x);
    }
  });

  it('en alttaki kalın ok ayrılmadan önce ileri, sonra geri bakar; renk yönü izler, tabakanın kenarında ok hep ileridir', () => {
    for (const [p, ...points] of POINTS) {
      const { strips } = draw(p);
      for (const [i, combs] of strips.entries()) {
        const at = points[i] ?? Infinity;
        expect(combs).toHaveLength(5);
        for (const [j, { teeth }] of combs.entries()) {
          const where = `${JSON.stringify(p)} şerit ${i} tarak ${j}`;
          const [bottom, ...rest] = teeth as [DrawnTooth, ...DrawnTooth[]];
          // Ayrılma noktasının dibinde ok bir pikselden kısadır: orada nokta çizilir.
          if (Math.abs(STATIONS[j]! - at) > 0.02) expect(Math.sign(bottom.length), where).toBe(STATIONS[j]! < at ? 1 : -1);
          for (const tooth of teeth) {
            if (tooth.length !== 0) {
              expect((tooth.length > 0 ? FORWARD : BACKWARD).includes(tooth.color), where).toBe(true);
              // Üçgenin ucu, okun gittiği yandadır.
              expect(Math.sign(tooth.size), where).toBe(Math.sign(tooth.length));
            }
          }
          expect(rest.at(-1)!.length, where).toBeGreaterThan(10);
          if (bottom.length !== 0) expect(Math.abs(bottom.size), where).toBeGreaterThan(Math.abs(rest[0]!.size));
          // Dişler alttan üste dizilir, en alttaki yüzeyin hemen üstündedir.
          for (const [n, { y }] of rest.entries()) expect(y, where).toBeLessThan(teeth[n]!.y);
        }
      }
    }
  });

  it('en alttaki ok yokuşta tarak tarak kısalır; yokuş yokken laminerde dış hızın %16\'sı, türbülanslıda %72\'sidir', () => {
    const shares = (p: BoundarylayerParams) => draw(p, 760).strips.map((combs) => combs.map(({ teeth }) => teeth[0]!.length / teeth.at(-1)!.length));
    const [lam, turb] = shares({ k: 0, v: 7 });
    for (const share of lam!) expect(share).toBeCloseTo(0.156, 3);
    for (const share of turb!) expect(share).toBeCloseTo(0.72, 3);
    for (const [p, at] of [[{ k: 20, v: 7 }, 0.6157], [{ k: 13, v: 5 }, 0.947]] as const)
      for (const [i, combs] of shares(p).entries()) {
        const before = combs.filter((_, j) => i === 1 || STATIONS[j]! < at);
        expect(before.length).toBeGreaterThan(2);
        for (const [j, share] of before.slice(1).entries()) expect(share, JSON.stringify(p)).toBeLessThan(before[j]!);
      }
  });

  it('hız okları tek ve sabit ölçektedir: kenardaki ok her durumda, iki şeritte de dış hızla orantılıdır', () => {
    for (const width of [330, 760]) {
      const scales = POINTS.flatMap(([p]) => draw(p, width).strips.flatMap((combs) => combs.map(({ teeth }, j) => teeth.at(-1)!.length / (p.v * (1 - (p.k / 100) * STATIONS[j]!)))));
      for (const scale of scales) expect(scale).toBeCloseTo(scales[0]!, 6);
      // Taraklar levhada 0,1 m'den başlar, 0,18 m aralıklıdır; en uzun ok sonraki tarağa varmadan biter.
      const { strips, l } = draw({ k: 0, v: 7 }, width);
      for (const combs of strips) for (const [j, { x }] of combs.entries()) expect((x - l.left) / l.metre).toBeCloseTo(STATIONS[j]!, 6);
      expect(7 * scales[0]!).toBeLessThan(0.18 * l.metre);
    }
  });

  it('taraklar kendi tabakasının kalınlığıyla uzar: laminerde √x, türbülanslıda x^0,8; kenar çizgisi sapların ucundan geçer', () => {
    const { strips, edges, plates } = draw({ k: 50, v: 7 }, 760);
    for (const [i, power] of [0.5, 0.8].entries()) {
      const combs = strips[i]!;
      const tall = combs.map(({ top, teeth }) => {
        expect(teeth.at(-1)!.y).toBe(top);
        return plates[i]!.top - 2 - top;
      });
      for (const [j, height] of tall.entries()) expect(height / tall[4]!).toBeCloseTo((STATIONS[j]! / 0.82) ** power, 6);
      // Türbülanslı kenar dalgalıdır, ama kalınlığın %5'inden çok sapmaz.
      for (const comb of combs) {
        const near = edges[i]!.points.reduce((best, point) => (Math.abs(point[0] - comb.x) < Math.abs(best[0] - comb.x) ? point : best));
        expect(Math.abs(near[1] - comb.top)).toBeLessThan(0.07 * (plates[i]!.top - comb.top) + 2);
      }
    }
  });

  it('pembe bölge ayrılma noktasında başlar ve levhanın sonuna dek sürer; geri bakan oklar içinde, ileri bakanlar dışındadır', () => {
    for (const [p, ...points] of POINTS) {
      const { wedges, strips, l } = draw(p, 760);
      const expected = points.filter((at): at is number => at !== null);
      expect(wedges, JSON.stringify(p)).toHaveLength(expected.length);
      for (const [i, wedge] of wedges.entries()) {
        expect((wedge.left - l.left) / l.metre).toBeCloseTo(expected[i]!, 3);
        expect(wedge.right).toBeCloseTo(l.right, 6);
        // Tavan: köşelerin ilki (levhada) ile sonuncusu (sağ alt) dışında kalanlar.
        const roof = wedge.points.slice(1, -1);
        const roofAt = (x: number) => {
          const j = roof.findIndex(([px]) => px >= x);
          const [a, b] = [roof[j - 1]!, roof[j]!];
          return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
        };
        for (const { x, teeth } of strips[i]!.filter((comb) => comb.x > wedge.left + 2))
          for (const { y, length } of teeth) if (Math.abs(y - roofAt(x)) > 2) expect(length < 0, `${JSON.stringify(p)} ${i}`).toBe(y > roofAt(x));
      }
    }
  });

  it('ayrılma noktasından inen çizgi, basıncın orada vardığı yükseklikte biter: laminerde 6,8 Pa, türbülanslıda 14 Pa', () => {
    for (const [p, ...points] of POINTS) {
      const { drops, dots, marks, l, pascal, base, plates, texts } = draw(p);
      const expected = points.filter((at): at is number => at !== null);
      expect([dots.length, marks.length], JSON.stringify(p)).toEqual([expected.length, expected.length]);
      for (const [i, at] of expected.entries()) {
        const x = l.left + at * l.metre;
        // Tepe, elle: ½ρ(V² − U²), ρ = 1,2 kg/m³
        const climbed = 0.6 * p.v ** 2 * (1 - (1 - (p.k / 100) * at) ** 2);
        const dot = [(dots[i]!.left + dots[i]!.right) / 2, (dots[i]!.top + dots[i]!.bottom) / 2] as const;
        expect(Math.abs(dot[0] - x)).toBeLessThan(0.05);
        expect((base - dot[1]) / pascal, JSON.stringify(p)).toBeCloseTo(climbed, 1);
        // İşaret kendi levhasının üstündedir; çizgi levhanın altından noktaya iner ve yazıların arkasında kesilir.
        expect([marks[i]!.top, marks[i]!.bottom]).toEqual([plates[i]!.top, plates[i]!.bottom]);
        const line = drops.filter(({ left }) => Math.abs(left - x) < 0.05);
        expect(Math.min(...line.map(({ top }) => top))).toBe(plates[i]!.bottom);
        expect(Math.max(...line.map(({ bottom }) => bottom))).toBeCloseTo(dot[1], 6);
        for (const text of texts) for (const { left, top, bottom } of line) expect(text.left < left && text.right > left && text.top < bottom && text.bottom > top, `${text.text} ${JSON.stringify(p)}`).toBe(false);
      }
    }
    const near = (p: BoundarylayerParams) => {
      const { texts, dots } = draw(p);
      return dots.map((dot) => plain(texts.filter(({ bottom, left, right }) => bottom < dot.top && left < dot.right && right > dot.left).at(-1)!.text));
    };
    expect(near({ k: 50, v: 7 })).toEqual(['6,8 Pa', '≈ 14 Pa']);
    expect(near({ k: 60, v: 4 })).toEqual(['2,2 Pa', '≈ 4 Pa']);
  });

  it('tepe tek ve sabit ölçektedir: eğri her durumda ½ρ(V² − U²) kadar yükselir, yokuş yokken tabandadır', () => {
    for (const [p] of POINTS) {
      const { curve, l, pascal, base } = draw(p);
      for (const [x, y] of curve) {
        const at = (x - l.left) / l.metre;
        expect((base - y) / pascal).toBeCloseTo(0.6 * p.v ** 2 * (1 - (1 - (p.k / 100) * at) ** 2), 6);
      }
    }
  });

  it('kalınlık ölçüsü yalnızca yokuş yokken çizilir; boyu, tabakanın levhanın sonundaki kenarına dek uzanır', () => {
    const { bars, edges, plates, said } = draw({ k: 0, v: 7 });
    expect(bars).toHaveLength(2);
    for (const [i, bar] of bars.entries()) {
      expect(bar.bottom).toBe(plates[i]!.top);
      expect(bar.top).toBeCloseTo(edges[i]!.points.at(-1)![1], 6);
    }
    expect(said).toEqual(expect.arrayContaining(['kalınlık 7 mm', 'kalınlık 27 mm']));
    expect(draw({ k: 1, v: 7 }).bars).toEqual([]);
    expect(draw({ k: 1, v: 7 }).said.join(' ')).not.toContain('kalınlık');
  });
});

describe('sınır tabaka görünümü: kilit ve metin', () => {
  it('kilitliyken yokuş, ayrılma ve tırmanılan basınç hiçbir yerde yoktur; k ne olursa olsun düz levha çizilir', () => {
    for (const k of [0, 50]) {
      const { said, wedges, dots, marks, drops, strips, curve, base } = draw({ k, v: 7 }, 330, true);
      expect(said).toEqual(['Laminer', 'kalınlık 7 mm', 'Türbülanslı', 'kalınlık 27 mm', 'Basınç artışı', 'yok', '10 Pa', '20 Pa', '0', '0,2', '0,4', '0,6', '0,8', '1 m']);
      expect([wedges, dots, marks, drops]).toEqual([[], [], [], []]);
      for (const { teeth } of strips.flat()) for (const { length } of teeth) expect(length).toBeGreaterThan(0);
      for (const [, y] of curve) expect(y).toBeCloseTo(base, 6);
    }
    const q = solve({ k: 0, v: 7 });
    expect(readoutRows(q, true).map(({ values }) => values.map(plain))).toEqual([[HIDDEN, HIDDEN], [HIDDEN, HIDDEN], [HIDDEN, HIDDEN], ['0,0 Pa'], ['467.000']]);
    for (const text of [stageLabel(q, true), summaryText(q, true)]) expect(text).not.toMatch(/ayrıl|geri|yapışık/);
  });

  it('tuvaldeki değerler tablodakilerdir; geniş tuval tabakanın adını bütünüyle yazar', () => {
    const cells = (p: BoundarylayerParams) => readoutRows(solve(p), false).map(({ values }) => values.map(plain));
    expect(cells({ k: 50, v: 7 })).toEqual([['0,25 m', '≈ 0,56 m'], ['6,8 Pa', '≈ 14 Pa'], ['%12', '≈ %28'], ['22,1 Pa'], ['467.000']]);
    expect(cells({ k: 20, v: 7 })).toEqual([['0,62 m', 'yok'], ['6,8 Pa', HIDDEN], ['%12', HIDDEN], ['10,6 Pa'], ['467.000']]);
    expect(cells({ k: 0, v: 4 })).toEqual([['yok', 'yok'], [HIDDEN, HIDDEN], [HIDDEN, HIDDEN], ['0,0 Pa'], ['267.000']]);
    for (const [p] of POINTS.filter(([{ k }]) => k > 0)) {
      const { said } = draw(p);
      const [at, climb, , rise] = cells(p) as [string[], string[], string[], string[]];
      expect(said[1], JSON.stringify(p)).toBe(at[0] === 'yok' ? 'ayrılma yok' : `ayrılma ${at[0]}`);
      expect(said[3], JSON.stringify(p)).toBe(at[1] === 'yok' ? 'ayrılma yok' : `ayrılma ${at[1]}`);
      expect(said[5], JSON.stringify(p)).toBe(`en çok ${rise[0]}`);
      expect(said.slice(14), JSON.stringify(p)).toEqual(climb.filter((cell) => cell !== HIDDEN));
    }
    expect(draw({ k: 50, v: 7 }, 640).said).toEqual(expect.arrayContaining(['Laminer sınır tabaka', 'Türbülanslı sınır tabaka']));
  });

  it('ayrılmanın yazıları işaretin rengindedir, ayrılmayan tabakanınki soluktur; tepenin değeri eğrinin rengindedir', () => {
    const { texts } = draw({ k: 20, v: 7 });
    const colorOf = (text: string) => texts.find((entry) => plain(entry.text) === text)!.color;
    expect([colorOf('ayrılma 0,62 m'), colorOf('6,8 Pa'), colorOf('ayrılma yok'), colorOf('en çok 10,6 Pa')]).toEqual([THEME.warn, THEME.warn, THEME.muted, THEME.staticColor]);
    expect(LEGEND.map((item) => [item.swatch, item.text])).toEqual([
      ['speed', 'Hız; kalın ok yüzeyin dibi'],
      ['back', 'Geri akış (biçimi şematik)'],
      ['edge', 'Tabakanın kenarı (büyütülmüş)'],
      ['mark', 'Ayrılma noktası ve tepedeki yeri'],
      ['grit', 'Zımpara şeridi'],
    ]);
  });

  it('özet iki tabakanın ne yaptığını sözle söyler ve her kontrolle değişir', () => {
    const said = (k: number, v: number) => plain(summaryText(solve({ k, v }), false));
    expect(said(50, 7)).toBe('Yokuş %50, hava 7,0 m/s. Laminer tabaka 0,25 m sonra ayrılıyor, türbülanslı tabaka yaklaşık 0,56 m sonra. Levhanın sonunda basınç artışı 22,1 Pa.');
    expect(said(20, 7)).toContain('Laminer tabaka 0,62 m sonra ayrılıyor, türbülanslı tabaka ayrılmıyor.');
    expect(said(10, 7)).toContain('İki tabaka da levhanın sonuna dek yapışık.');
    expect(said(0, 7)).toContain('Basınç levha boyunca sabit, iki tabaka da ayrılmıyor.');
    for (const [k, v] of [[51, 7], [50, 6.5]] as const) expect(said(k, v)).not.toBe(said(50, 7));
    expect(plain(stageLabel(solve({ k: 20, v: 7 }), false))).toContain('Ayrılma noktasından sonra en alttaki oklar geriye bakar. Altta basınç tepesi: levhanın sonunda artış 10,6 Pa.');
    expect(stageLabel(solve({ k: 10, v: 7 }), false)).not.toContain('geriye bakar');
  });
});
