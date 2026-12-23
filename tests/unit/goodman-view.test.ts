import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/goodman/geometry';
import { collisions, placeLabels, type SceneState } from '@/components/sims/goodman/labels';
import { LEGEND, drawScene } from '@/components/sims/goodman/renderer';
import { stage } from '@/components/sims/goodman/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText, warning } from '@/components/sims/goodman/text';
import type { Measure, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { goodmanSim, type GoodmanParams } from '@/lib/sim/goodman.sim';
import { recordingCanvas, type DrawnShape, type DrawnText } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 320 ve 390 px'lik telefon 262 ve 330 px'lik sahne verir; dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere. */
const WIDTHS = [262, 288, 330, 420, 519, 520, 600, 700, 860];
const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const state = (mean: number, amplitude: number, endurance = 200): GoodmanParams => ({ mean, amplitude, endurance });
const solve = (p: GoodmanParams) => goodmanSim.solve({ ...p });
const sceneOf = (p: GoodmanParams, locked = false): SceneState => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Kaydırıcıların bütün genlikleri, ortalamanın ve dayanma sınırının iki ucu ile araları */
const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const grid = steps(0, 400, 20).concat(250).flatMap((mean) => steps(10, 250, 10).flatMap((amplitude) => steps(100, 300, 40).map((endurance) => state(mean, amplitude, endurance))));
const scenes = grid.map((p) => ({ p, s: sceneOf(p) }));

/** Taramalar aynı birkaç yazıyı on binlerce kez ölçer. */
const once = (measure: Measure): Measure => {
  const known = new Map<string, number>();
  return (text, size, weight) => {
    const key = `${weight} ${size} ${text}`;
    const width = known.get(key) ?? measure(text, size, weight);
    known.set(key, width);
    return width;
  };
};
const MEASURES = [dejavuMeasure, narrowMeasure, wideSpacingMeasure].map(once);

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', dynamic: '#ff8800', mark: '#ff00ff', elevation: '#00ff00', bad: '#ff0000',
} as Theme;

/** Ölçek burada elle yazılır: yatay eksen −250…650, düşey eksen 0…320 MPa. */
const toX = (l: Layout, stress: number): number => 8 + ((stress + 250) * (l.width - 16)) / 900;
const toY = (l: Layout, amplitude: number): number => l.attic.bottom - (amplitude * (l.attic.bottom - l.attic.top)) / 320;

function draw(p: GoodmanParams, width = 330, locked = false, charWidth?: number) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas(charWidth);
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const strokes = (color: string, lineWidth: number) => recording.shapes.filter((shape) => shape.kind === 'stroke' && shape.color === color && shape.lineWidth === lineWidth);
  /** Daireler: iki köşeli kayıt, yarıçapı kenarının yarısı */
  const dots = (color: string) =>
    recording.shapes.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === 2)
      .map(({ left, right, top, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2, r: (right - left) / 2, top }));
  return {
    l, shapes: recording.shapes, texts: recording.texts.map((entry) => ({ ...entry, text: plain(entry.text) })), strokes, dots,
    /** Figürün başı: ışının ucundaki işaretlerden ayrı renktedir */
    head: dots(THEME.text).concat(dots(THEME.bad))[0],
    squares: recording.shapes.filter((shape) => shape.kind === 'fillRect' && shape.color === THEME.mark),
  };
}
const textOf = (d: ReturnType<typeof draw>, start: string) => d.texts.find(({ text }) => text.startsWith(start));

describe('Goodman görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, figürlere, dalgaya, ışına, tavana ve kenara binmez: %i px', (width) => {
    const l = layoutAt(width);
    const found = new Map<string, string>();
    // Her genişlik ızgaranın başka bir yedide birini tarar; açılış, gösteri sonu ve kilit hepsindedir.
    const turn = WIDTHS.indexOf(width) % 7;
    const extra = [state(0, 50), state(250, 50)].map((p) => ({ p, s: sceneOf(p) })).concat({ p: state(0, 50), s: sceneOf(state(0, 50), true) });
    for (const { p, s } of [...scenes.filter((_, i) => i % 7 === turn), ...extra])
      for (const [m, measure] of MEASURES.entries())
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each([262, 330, 640])('çizilen yazılar çizilen hiçbir düz çizginin üstünde değildir (engel listesinden bağımsız): %i px', (width) => {
    const wrong = new Set<string>();
    for (const p of grid.filter((_, i) => i % 23 === 0).concat(state(250, 50)))
      for (const charWidth of [5.5, 7.2, 9.1]) {
        const { shapes, texts } = draw(p, width, false, charWidth);
        // Saydam ızgara ve kılavuz çizgileri ile kesik uzantılar engel değildir; ışının kesik parçası engeldir.
        const lines = shapes.filter(({ kind, color, dash }) => kind === 'stroke' && !color.includes('/') && (dash.length === 0 || color === THEME.text));
        for (const { points } of lines)
          for (let i = 1; i < points.length; i++) {
            const [a, b] = [points[i - 1]!, points[i]!];
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
            for (let k = 0; k <= n; k++) {
              const [x, y] = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
              const hit = texts.find((t) => x > t.left && x < t.right && y > t.top && y < t.bottom);
              if (hit) wrong.add(`${hit.text} ${charWidth} ${JSON.stringify(p)}`);
            }
          }
      }
    expect([...wrong].slice(0, 8)).toEqual([]);
  });

  it('tavanın yüksekliği 390 px’lik telefonda her durumda, 320 px’te uçtan uca koşunun yazı tipiyle her durumda yazılır', () => {
    const missing = (width: number) => scenes.filter(({ s }) => !placeLabels(layoutAt(width), s, MEASURES[0]!).some(({ id }) => id === 'ceiling')).map(({ p }) => p);
    expect([missing(330), missing(262)]).toEqual([[], []]);
  });

  it('her ad kendi ekseninin yanındadır: gerilme şeridin sayılarının altında, genlik düşey eksenin tepesinde yazar', () => {
    for (const width of WIDTHS)
      for (const locked of [true, false]) {
        const d = draw(state(250, 50), width, locked);
        const { l, texts, strokes } = d;
        const [stress, amplitude, mean] = ['gerilme σ', 'genlik σ_a', 'ortalama σ_m'].map((start) => textOf(d, start)!) as [DrawnText, DrawnText, DrawnText];
        const numbers = texts.filter(({ text, top, bottom }) => /^−?\d+$/.test(text) && top > l.strip.bottom && bottom < stress.top);
        expect(numbers.map(({ text }) => text)).toEqual(['−200', '0', '200', '400', '600']);
        expect((stress.left + stress.right) / 2).toBeCloseTo(toX(l, 200), 6);
        // Genliğin adı çizilen düşey eksenin üstünde başlar ve şeridin adından çok ona yakındır.
        const axis = strokes(THEME.muted, 1.5)[0]!;
        expect([axis.left, axis.right, amplitude.left]).toEqual([toX(l, 0), toX(l, 0), toX(l, 0)].map((x) => expect.closeTo(x, 6)));
        expect(axis.top).toBeGreaterThan(amplitude.bottom);
        expect(axis.top - amplitude.bottom).toBeLessThan(amplitude.top - stress.bottom);
        expect(mean.top).toBeGreaterThan(axis.bottom);
      }
  });

  it('ölçek sabittir: tavanın 200’den 117 MPa’ya inmesi 390 px’te 55, 320 px’te 50 pikselden çoktur', () => {
    for (const [width, least, unit] of [[330, 55, ' MPa'], [262, 50, '']] as const) {
      const heights = [state(0, 50), state(250, 50)].map((p) => textOf(draw(p, width), 'tavan')!.text);
      expect(heights).toEqual(['tavan 200 MPa', `tavan 117${unit}`]);
      const l = layoutAt(width);
      expect(toY(l, 350 / 3) - toY(l, 200)).toBeGreaterThan(least);
      // Aynı gerilme her durumda aynı yerdedir: köşe, akma duvarının ayağı ve zemin oynamaz.
      for (const p of [state(0, 10, 100), state(400, 250, 300)]) {
        const [wall] = draw(p, width).strokes(THEME.mark, 5);
        expect(wall!.points[1]).toEqual([expect.closeTo(toX(l, 400), 6), toY(l, 0)]);
      }
    }
  });
});

describe('Goodman görünümü: çizim modeli söyler', () => {
  const STATES = [state(0, 50), state(250, 50), state(150, 100), state(200, 160), state(0, 160, 150), state(350, 60), state(120, 200, 300), state(400, 10, 100)];

  it('tavan sağa alçalır: solda σ_D’de başlar, köşede duvarla buluşur, uzantısı zemine σ_ç’de iner', () => {
    for (const p of STATES) {
      const { l, strokes } = draw(p);
      const [roof] = strokes(THEME.elevation, 5);
      const [wall] = strokes(THEME.mark, 5);
      const [from, corner] = roof!.points as [[number, number], [number, number]];
      expect(from).toEqual([expect.closeTo(toX(l, 0), 6), expect.closeTo(toY(l, p.endurance), 6)]);
      // Elle: iki doğrunun kesişimi.
      const mean = (400 - p.endurance) / (1 - p.endurance / 600);
      expect(corner).toEqual([expect.closeTo(toX(l, mean), 6), expect.closeTo(toY(l, 400 - mean), 6)]);
      expect(corner[1]).toBeGreaterThan(from[1]);
      expect(wall!.points[0]).toEqual(corner);
      const slope = (corner[1] - from[1]) / (corner[0] - from[0]);
      expect(from[1] + slope * (toX(l, 600) - from[0])).toBeCloseTo(toY(l, 0), 6);
    }
  });

  it('figürün başının üstü genlikte, ayaklarının yeri ortalamadadır; dalganın orta çizgisi onun tam üstüne düşer', () => {
    for (const width of [262, 330, 700])
      for (const p of STATES) {
        const { l, head, strokes, shapes } = draw(p, width);
        expect([head!.x, head!.top]).toEqual([expect.closeTo(toX(l, p.mean), 6), expect.closeTo(toY(l, p.amplitude), 6)]);
        const middle = strokes(THEME.staticColor, 2)[0]!;
        expect([middle.left, middle.right]).toEqual([head!.x, head!.x]);
        const [curve] = strokes(THEME.text, 2).filter(({ points }) => points.length > 20);
        expect([curve!.left, curve!.right]).toEqual([expect.closeTo(toX(l, p.mean - p.amplitude), 6), expect.closeTo(toX(l, p.mean + p.amplitude), 6)]);
        expect([curve!.top, curve!.bottom]).toEqual([l.strip.top, l.strip.bottom]);
        // Turuncu ok iki yerde aynı genliktir: dalgada ortadan uca (dipten tepeye değil), çatı katında zeminden başa.
        const tips = shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.dynamic && points.length === 3).map(({ points }) => points[0]!);
        const [across, up, ...others] = strokes(THEME.dynamic, 2.5).map(({ points }, i) => ({ from: points[0]!, to: tips[i]! }));
        expect(others).toEqual([]);
        expect([across!.from[0], across!.to[0]]).toEqual([expect.closeTo(toX(l, p.mean), 6), expect.closeTo(toX(l, p.mean + p.amplitude), 6)]);
        expect([up!.from[1], up!.to[1]]).toEqual([expect.closeTo(toY(l, 0), 6), expect.closeTo(toY(l, p.amplitude), 6)]);
        expect([across!.from[1], up!.from[0]]).toEqual([across!.to[1], up!.to[0]]);
      }
  });

  it('ışın köşeden başın üstünden geçer; tavana ve duvara uzaklığı emniyet katı kadardır, ilk engele dek düzdür', () => {
    for (const p of STATES) {
      const { l, strokes, dots, squares, texts } = draw(p);
      const [origin, head] = [[toX(l, 0), toY(l, 0)], [toX(l, p.mean), toY(l, p.amplitude)]] as const;
      const reach = Math.hypot(head[0] - origin[0], head[1] - origin[1]);
      const times = (x: number, y: number) => Math.hypot(x - origin[0], y - origin[1]) / reach;
      const [fatigue, first] = [1 / (p.amplitude / p.endurance + p.mean / 600), 400 / (p.mean + p.amplitude)];
      const ceiling = dots(THEME.elevation).find(({ r }) => r === 5)!;
      expect(times(ceiling.x, ceiling.y), JSON.stringify(p)).toBeCloseTo(fatigue, 6);
      // Duvarın işareti, duvar önce geliyorsa ya da baş tavanı delmişse çizilir; öbür kare emniyet satırının başındadır.
      const line = texts.find(({ text }) => /^akma \d/.test(text))!;
      expect(squares.filter(({ top, bottom }) => top > line.top - 4 && bottom < line.bottom + 4)).toHaveLength(1);
      const wall = squares.filter(({ top }) => top > line.bottom).map(({ left, right, top, bottom }) => times((left + right) / 2, (top + bottom) / 2));
      expect(wall, JSON.stringify(p)).toEqual((first < fatigue || fatigue < 1) && first * p.amplitude <= 320 ? [expect.closeTo(first, 6)] : []);
      const [solid] = strokes(THEME.text, 1.5).filter(({ dash }) => dash.length === 0);
      expect(solid!.points[0]).toEqual([expect.closeTo(origin[0], 6), expect.closeTo(origin[1], 6)]);
      expect(times(...(solid!.points[1] as [number, number]))).toBeCloseTo(Math.min(fatigue, first), 6);
    }
  });

  it('baş tavanı delince figür, dalga akmayı aşınca aşan parçaları uyarı rengindedir', () => {
    for (const { p } of scenes.filter((_, i) => i % 5 === 0)) {
      const { dots, strokes } = draw(p);
      const [pierced, over] = [p.amplitude > p.endurance * (1 - p.mean / 600) * 1.006, p.mean + p.amplitude > 400];
      const touching = Math.abs(p.amplitude / (p.endurance * (1 - p.mean / 600)) - 1) <= 0.006;
      if (!touching) expect([dots(THEME.bad).length, dots(THEME.text).length], JSON.stringify(p)).toEqual(pierced ? [1, 0] : [0, 1]);
      expect(strokes(THEME.bad, 3).length > 0, JSON.stringify(p)).toBe(over);
    }
  });

  it('tavanın yazılan yüksekliği figürün tam üstünde işaretlidir; figür tavanın içinden geçerken işaret çizilmez', () => {
    const marks = (p: GoodmanParams) => {
      const d = draw(p);
      return { l: d.l, found: d.shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.elevation && points.length === 3) };
    };
    for (const p of [state(0, 50), state(250, 50), state(100, 250, 150)]) {
      const { l, found } = marks(p);
      expect(found.map(({ points }) => points[0])).toEqual([[expect.closeTo(toX(l, p.mean), 6), expect.closeTo(toY(l, p.endurance * (1 - p.mean / 600)) - 3, 6)]]);
    }
    for (const p of [state(200, 160), state(250, 120)]) expect(marks(p).found).toEqual([]);
  });

  it('aydınlık yer yalnızca iki sınırın altıdır: köşesi duvarla tavanın buluştuğu yerdedir', () => {
    const { l, shapes } = draw(state(0, 50));
    const room = shapes.find(({ kind, points, color }) => kind === 'fill' && points.length === 4 && color.includes('/'))!;
    expect(room.points).toEqual([[0, 0], [0, 200], [300, 100], [400, 0]].map(([mean, amplitude]) => [expect.closeTo(toX(l, mean!), 6), expect.closeTo(toY(l, amplitude!), 6)]));
  });
});

describe('Goodman görünümü: kapının iki parçası ve kilit', () => {
  /** A parçasının soluk dalgası: sıfırın iki yanında ±180 */
  const ghostWave = (d: ReturnType<typeof draw>) => d.shapes.filter(({ kind, points, color }) => kind === 'stroke' && points.length > 20 && color.includes('/'));

  it('gösteri boyunca A soluk figür ve soluk dalgadır, 180 MPa zıplar; B harfi yalnızca B’nin yerinde yazılır', () => {
    for (const mean of [0, 120, 250, 400]) {
      const d = draw(state(mean, 50));
      const [wave] = ghostWave(d);
      expect([wave!.left, wave!.right]).toEqual([expect.closeTo(toX(d.l, -180), 6), expect.closeTo(toX(d.l, 180), 6)]);
      const faint = d.shapes.filter(({ kind, points, color }) => kind === 'fill' && points.length === 2 && color.includes('/'));
      expect(faint.map(({ left, right, top }) => [(left + right) / 2, top])).toEqual([[expect.closeTo(toX(d.l, 0), 6), expect.closeTo(toY(d.l, 180), 6)]]);
      const letters = d.texts.map(({ text }) => text).filter((text) => /^[AB]$/.test(text));
      expect(letters).toEqual(mean === 250 ? ['A', 'A', 'B', 'B'] : ['A', 'A']);
    }
    for (const p of [state(250, 60), state(0, 160), state(250, 50, 150)]) {
      const d = draw(p);
      expect(ghostWave(d)).toEqual([]);
      expect(d.texts.some(({ text }) => /^[AB]$/.test(text))).toBe(false);
    }
  });

  it('kilitliyken tavan, duvar, ışın, A parçası ve değer yok; yalnızca eksenler, dalga ve figür var', () => {
    for (const p of [state(0, 50), state(250, 50), state(200, 160)]) {
      const d = draw(p, 330, true);
      const { texts, shapes, squares, dots } = d;
      // Soluk dalga ve soluk figürün başı: gösteri sonu verilse de yok.
      expect([ghostWave(d), shapes.filter(({ kind, points, color }) => kind === 'fill' && points.length === 2 && color.includes('/'))]).toEqual([[], []]);
      expect(texts.map(({ text }) => text)).toEqual(['−200', '0', '200', '400', '600', '0', '200', '400', '600', 'gerilme σ (MPa)', 'genlik σ_a (MPa)', 'ortalama σ_m (MPa)', '100', '200', '300']);
      expect(shapes.filter(({ color }) => [THEME.elevation, THEME.mark, THEME.bad].includes(color))).toEqual([]);
      expect(shapes.filter(({ color }) => /^rgb\((?:0 255 0|255 0 255)/.test(color))).toEqual([]);
      expect([squares.length, dots(THEME.text).length]).toEqual([0, 1]);
      const q = solve(p);
      expect(readoutRows(q, true).every(({ value }) => value === HIDDEN)).toBe(true);
      expect(warning(q, true)).toBeNull();
      for (const text of [stageLabel(q, true), summaryText(q, true)]) expect(text).not.toMatch(/alçal|emniyet|yorul|del|duvar|parça/u);
    }
  });
});

describe('Goodman görünümü: metin ve renk', () => {
  it('tuvaldeki sayılar tablodakilerdir, kendi engelinin rengindedir; geçerli olan kalındır', () => {
    for (const p of [state(250, 50), state(200, 160), state(120, 200, 300), state(350, 60), state(0, 160, 150)]) {
      const d = draw(p, 420);
      const q = solve(p);
      const table = Object.fromEntries(readoutRows(q, false).map(({ id, value }) => [id, plain(value)]));
      const colors = (start: string) => [textOf(d, start)!.text, textOf(d, start)!.color];
      expect(colors('yorulma ')).toEqual([`yorulma ${table.fatigueSafety}`, THEME.elevation]);
      expect(d.texts.filter(({ text }) => /^akma \d/.test(text)).map(({ text, color }) => [text, color])).toEqual([[`akma ${table.yieldSafety}`, THEME.mark]]);
      expect(colors('tavan')).toEqual([`tavan ${table.ceiling}`, THEME.elevation]);
      expect(colors('ortalama ')).toEqual(['ortalama σ_m (MPa)', THEME.muted]);
      expect(d.texts.find(({ text }) => /^ortalama \d/.test(text))).toMatchObject({ text: `ortalama ${p.mean} MPa`, color: THEME.staticColor });
      expect(d.texts.find(({ text }) => /^genlik \d/.test(text))).toMatchObject({ text: `genlik ${p.amplitude} MPa`, color: THEME.dynamic });
      expect(colors('σ_D')).toEqual([`σ_D ${p.endurance}`, THEME.elevation]);
      const bold = placeLabels(d.l, sceneOf(p), dejavuMeasure).filter(({ id, weight }) => ['fatigue', 'yield'].includes(id) && weight === 700).map(({ id }) => id);
      expect(bold).toEqual([400 / (p.mean + p.amplitude) < 1 / (p.amplitude / p.endurance + p.mean / 600) ? 'yield' : 'fatigue']);
    }
  });

  it('lejantın renkleri çizimin renkleridir', () => {
    // Renk anahtarları görünümün stilindedir; tuval aynı değişkenleri `readTheme` ile okur.
    const source = readFileSync(new URL('../../src/components/sims/goodman/GoodmanView.svelte', import.meta.url), 'utf8');
    const colors = Object.fromEntries([...source.matchAll(/\.swatch--(\w+) \{[^}]*?background: var\((--[\w-]+)\);/g)].map((match) => [match[1], match[2]]));
    expect(colors).toEqual({ mean: '--c-static', amplitude: '--c-dynamic', ceiling: '--c-elevation', wall: '--c-mark', ray: '--text', ghost: '--muted' });
    expect(LEGEND.map(({ swatch, text }) => [swatch, text.split(/[:,]/)[0]])).toEqual([
      ['mean', 'Ortalama'], ['amplitude', 'Genlik'], ['ceiling', 'Goodman tavanı'], ['wall', 'Akma duvarı'], ['ray', 'Işın'], ['ghost', 'Soluk figür'],
    ]);
    const { strokes } = draw(state(250, 50));
    for (const [color, width] of [[THEME.staticColor, 4], [THEME.dynamic, 2.5], [THEME.elevation, 5], [THEME.mark, 5], [THEME.text, 1.5]] as const) expect(strokes(color, width).length, color).toBeGreaterThan(0);
  });

  it('tablo, sonuç ve uyarı', () => {
    const rows = (p: GoodmanParams) => readoutRows(solve(p), false).map(({ value }) => plain(value));
    expect(rows(state(250, 50))).toEqual(['sonsuz ömür', '300 MPa', '200 MPa', '117 MPa', '1,50', '1,33', '1,33']);
    expect(rows(state(200, 160))).toEqual(['yorulur', '360 MPa', '40 MPa', '133 MPa', '0,88', '1,11', '0,88']);
    expect(rows(state(350, 60))).toEqual(['ilk çevrimde akar', '410 MPa', '290 MPa', '83 MPa', '1,13', '0,98', '0,98']);
    expect(rows(state(0, 180))[2]).toBe('−180 MPa');
    const warn = (p: GoodmanParams) => plain(warning(solve(p), false) ?? '');
    expect(warn(state(250, 50))).toBe('');
    expect(warn(state(200, 160))).toBe('Figür tavanı deldi: parça yorulur. En büyük gerilme 360 MPa akma dayanımını aşmıyor, ama bu yetmez.');
    expect(warn(state(350, 60))).toBe('İlk çevrimde akar: en büyük gerilme 410 MPa, akma dayanımı 400 MPa. Yorulma emniyeti 1,13 olsa da parça güvenli değil.');
    expect(warn(state(400, 250))).toBe('İlk çevrimde akar: en büyük gerilme 650 MPa, akma dayanımı 400 MPa. Figür tavanı da deldi.');
    const wrong = grid.filter((p) => {
      const q = solve(p);
      const text = warn(p);
      const [within, over] = [/akma dayanımını aşmıyor/.test(text), /^İlk çevrimde akar/.test(text)];
      return (text !== '') !== (q.fatigues || q.yields) || (within && p.mean + p.amplitude > 400) || over !== p.mean + p.amplitude > 400;
    });
    expect(wrong).toEqual([]);
  });

  it('özet her kontrolü, çizimin adı figürün yerini ve ışının ilk engelini söyler', () => {
    const base = state(150, 100);
    const say = (p: GoodmanParams) => plain(summaryText(solve(p), false));
    expect(say(base)).toBe('Figür 150 MPa ortalamada duruyor ve 100 MPa zıplıyor. Dayanma sınırı 200 MPa, bu ortalamada tavan 150 MPa. Yorulma emniyeti 1,33, akma emniyeti 1,60. Sonuç: sonsuz ömür.');
    for (const patch of [{ mean: 160 }, { amplitude: 110 }, { endurance: 210 }]) expect(say({ ...base, ...patch })).not.toBe(say(base));
    const name = (p: GoodmanParams) => plain(stageLabel(solve(p), false));
    expect(name(base)).toContain('Figür 150 MPa ortalamada duruyor ve 100 MPa zıplıyor; başı tavanı delmiyor. Köşeden başına giden ışın önce tavana çarpıyor. Değerler tabloda.');
    // Soluk figür de sözle söylenir; yalnızca çizildiği durumlarda.
    expect(name(state(250, 50))).toContain('ışın önce akma duvarına çarpıyor. Soluk figür sorudaki A parçası: sıfır ortalamada 180 MPa zıplıyor.');
    for (const p of [state(250, 60), state(250, 50, 150)]) expect(name(p)).not.toContain('A parçası');
    expect(name(state(200, 160))).toContain('başı tavanı deliyor');
  });
});
