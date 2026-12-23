import { describe, expect, it } from 'vitest';
import { computeLayout } from '@/components/sims/flexure/geometry';
import { collisions, placeLabels } from '@/components/sims/flexure/labels';
import { LEGEND, drawScene } from '@/components/sims/flexure/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/flexure/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { flexureSim, type FlexureParams } from '@/lib/sim/flexure.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(STAGES.flexure!, width)));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const solve = (p: FlexureParams) => flexureSim.solve({ ...p });
const sceneOf = (p: FlexureParams, locked = false) => sceneState(p, solve(p), locked);
const OPEN: FlexureParams = { h: 0, b: 10, moment: 1000 };
const SHOWN: FlexureParams = { h: 10, b: 10, moment: 1000 };
const TEE: FlexureParams = { h: 100, b: 10, moment: 1000 };
const THICK: FlexureParams = { h: 40, b: 50, moment: 1000 };
const grid: FlexureParams[] = [];
for (const moment of [0, 50, 300, 700, 1000]) for (let b = 10; b <= 100; b += 10) for (let h = 0; h <= 100; h += h < 40 ? 1 : 3) grid.push({ h, b, moment });

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', border: '#333333', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', mark: '#ff00aa',
} as Theme;
const plain = (text: string) => text.replace(/\s/g, ' ');

function draw(p: FlexureParams, width = 330, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, layoutAt(width), sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const strokes = (color: string, points?: number) => shapes.filter((shape) => shape.kind === 'stroke' && shape.color === color && (points === undefined || shape.points.length === points));
  /** Kesitin ana hattı: ilk noktası levhanın sol üst köşesi, üçüncüsü sağ alt köşesidir. */
  const outline = shapes.find(({ kind, color }) => kind === 'fill' && color === withAlpha(THEME.muted, 0.22))!.points;
  const [[left, top], , [right, plate]] = outline as [[number, number], [number, number], [number, number]];
  /** Milimetrenin pikseli, çizilen levhanın kendisinden (100 × 20 mm) */
  const s = (plate - top) / 20;
  const wing = (color: string) => shapes.filter((shape) => shape.kind === 'fill' && shape.color === withAlpha(color, 0.38)).map(({ points }) => points as [[number, number], [number, number], [number, number]]);
  return {
    texts: recording.texts.map(({ text }) => plain(text)), shapes, strokes, outline, left, top, right, s,
    compression: wing(THEME.staticColor), tension: wing(THEME.dynamic),
    /** Kirişin lifleri: 35 noktalı çizgiler (üst yüz mavi, alt yüz turuncu, tarafsız eksen beyaz) */
    fibre: (color: string) => strokes(color, 35)[0]!.points,
  };
}
const lengthOf = (points: readonly (readonly [number, number])[]) => points.reduce((sum, [x, y], i) => (i === 0 ? 0 : sum + Math.hypot(x - points[i - 1]![0], y - points[i - 1]![1])), 0);

describe('eğilme görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, kirişe, kesite, kanatlara, çizgilere ve kenara binmez; kanat ucu tuvalin içinde: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
      for (const p of grid) {
        for (const locked of p.h === 0 && p.b === 10 ? [false, true] : [false]) {
          const s = sceneOf(p, locked);
          const labels = placeLabels(l, s, measure);
          for (const hit of collisions(l, s, labels)) found.set(`${m} ${hit}`, JSON.stringify({ ...p, locked }));
          // Kısa ad yalnızca 320 px'te, geniş harf aralığında kullanılır.
          if ((width > 262 || m < 2) && !labels.some(({ text }) => text === 'tarafsız eksen')) found.set(`${m} kısa ad`, JSON.stringify(p));
          if (l.wing.x0 + s.tension * l.wing.p > l.width - 4 || l.wing.x0 - s.compression * l.wing.p < l.section.x + 100 * l.section.s) found.set('kanat ucu', JSON.stringify(p));
        }
      }
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabit: kanat gerilmeyle orantılı; gösteri turuncu kanadı 390 px telefonda 40, 320 px telefonda 30 piksel uzatır', () => {
    const reach = (p: FlexureParams, width: number) => { const [[, , [x]]] = draw(p, width).tension as [[[number, number], [number, number], [number, number]]]; return x - draw(p, width).tension[0]![1][0]; };
    expect(reach({ ...SHOWN, moment: 500 }, 330) / reach(SHOWN, 330)).toBeCloseTo(0.5, 9);
    expect(reach(SHOWN, 330) / reach(OPEN, 330)).toBeCloseTo(216.867 / 150, 5);
    expect(reach(SHOWN, 330) - reach(OPEN, 330)).toBeGreaterThan(39.5);
    expect(reach(SHOWN, 262) - reach(OPEN, 262)).toBeGreaterThan(30);
    // Kesitin ölçeği de değişmez, düşeyde ve yatayda aynıdır.
    for (const width of WIDTHS) for (const p of [OPEN, SHOWN, TEE]) {
      const { left, right, s, top } = draw(p, width);
      expect((right - left) / s).toBeCloseTo(100, 9);
      expect([s, top]).toEqual([expect.closeTo(draw(OPEN, width).s, 9), expect.closeTo(draw(OPEN, width).top, 9)]);
    }
  });
});

describe('eğilme görünümü: çizim', () => {
  // Beklenen derinlikler ve gerilmeler elle: b 10, h 10 → ȳ = 10,714 mm; b 10, h 100 → ȳ = 30 mm; b 50, h 40 → levha ile
  // gövde 2000'er mm², ȳ = (10 + 40)/2 = 25 mm, I = 1.233.333 mm⁴. `web` gövdenin köşeleridir, levhanın sol üst köşesinden
  // mm: kenarları (100 ∓ b)/2, altı 20 + h.
  const CASES = [
    [OPEN, { axis: 10, depth: 20, top: 150, bottom: 150, web: [] }],
    [SHOWN, { axis: 75 / 7, depth: 30, top: 120.482, bottom: 216.867, web: [[55, 20], [55, 30], [45, 30], [45, 20]] }],
    [TEE, { axis: 30, depth: 120, top: 9.0909, bottom: 27.2727, web: [[55, 20], [55, 120], [45, 120], [45, 20]] }],
    [THICK, { axis: 25, depth: 60, top: 20.2703, bottom: 28.3784, web: [[75, 20], [75, 60], [25, 60], [25, 20]] }],
  ] as const;

  it('kelebek: basma sola ve yukarıda, çekme sağa ve aşağıda; bel ağırlık merkezinde, eğik kenar tek doğru', () => {
    for (const [p, expected] of CASES) {
      const { compression: [upper], tension: [lower], top, s, strokes, left } = draw(p);
      const [waist, cornerTop, tipTop] = upper!;
      const [waistToo, cornerBottom, tipBottom] = lower!;
      expect(waistToo).toEqual(waist);
      expect((waist[1] - top) / s).toBeCloseTo(expected.axis, 3);
      expect([cornerTop[0], cornerBottom[0]]).toEqual([waist[0], waist[0]]);
      expect([(tipTop[1] - top) / s, (tipBottom[1] - top) / s]).toEqual([expect.closeTo(0, 9), expect.closeTo(expected.depth, 9)]);
      expect(tipTop[0]).toBeLessThan(waist[0]);
      expect(tipBottom[0]).toBeGreaterThan(waist[0]);
      expect((tipBottom[0] - waist[0]) / (waist[0] - tipTop[0])).toBeCloseTo(expected.bottom / expected.top, 3);
      // Üç nokta bir doğru üstünde: gerilme uzaklıkla orantılı.
      expect((tipBottom[0] - waist[0]) * (waist[1] - tipTop[1]) - (waist[0] - tipTop[0]) * (tipBottom[1] - waist[1])).toBeCloseTo(0, 6);
      // Tarafsız eksen kesiti ve kelebeği boydan boya geçen tek beyaz çizgi.
      const axis = strokes(THEME.text, 2).filter(({ points: [a, b] }) => a![1] === b![1]);
      expect(axis).toHaveLength(1);
      expect(axis[0]!.points[0]![1]).toBeCloseTo(waist[1], 9);
      expect([axis[0]!.left < left, axis[0]!.right > tipBottom[0] - 1]).toEqual([true, true]);
    }
  });

  it('kesit ölçülerinin biçiminde; üst yüzü mavi, alt yüzü turuncu boyanır; c çizgisi tarafsız eksenden alt yüze iner', () => {
    const [BLUE, ORANGE] = ['0 0 255', '255 136 0'];
    for (const [p, expected] of CASES) {
      const { shapes, strokes, outline, left, top, s } = draw(p);
      const { axis, depth } = expected;
      const where = JSON.stringify(p);
      const mm = (y: number) => (y - top) / s;
      const near = (value: number) => expect.closeTo(value, 6) as number;

      // Dolgu, renk geçişi ve kenar çizgisi aynı köşelerden geçer.
      const corners: ReadonlyArray<readonly [number, number]> = [[0, 0], [100, 0], [100, 20], ...expected.web, [0, 20]];
      const shade = shapes.find(({ color }) => color.startsWith('gradient('))!;
      const [border] = strokes(THEME.muted, outline.length + 1);
      for (const points of [outline, shade.points, border!.points.slice(0, -1)])
        expect(points.map(([x, y]) => [(x - left) / s, mm(y)]), where).toEqual(corners.map(([x, y]) => [near(x), near(y)]));

      // Kaydeden tuval geçişi "gradient(x0,y0,x1,y1;durak:renk;…)" diye yazar. Tarafsız eksende iki renk de saydamdır.
      const [span, ...stops] = shade.color.slice('gradient('.length, -1).split(';');
      const [, from, , to] = span!.split(',').map(Number);
      expect([mm(from!), mm(to!)], where).toEqual([near(0), near(depth)]);
      const painted = stops.map((stop) => /^(.+):rgb\((.+) \/ (.+)\)$/.exec(stop)!.slice(1));
      expect(painted.map(([offset, color]) => [Number(offset), color]), where).toEqual([[0, BLUE], [near(axis / depth), BLUE], [near(axis / depth), ORANGE], [1, ORANGE]]);
      const [upper, ...rest] = painted.map(([, , alpha]) => Number(alpha));
      expect(rest.slice(0, 2), where).toEqual([0, 0]);
      expect(upper! / rest[2]!, where).toBeCloseTo(expected.top / expected.bottom, 1);

      // c'nin ölçü çizgisi ȳ'den H'ye iner; iki ucunda kısa birer çizgi vardır.
      expect(strokes(THEME.elevation).map((shape) => [mm(shape.top), mm(shape.bottom), shape.left === shape.right]), where).toEqual([
        [near(axis), near(depth), true], [near(axis), near(axis), false], [near(depth), near(depth), false],
      ]);
    }
  });

  it('T kesitte tarafsız eksen yüksekliğin ortasının üstünde; dikdörtgende ayrı bir orta çizgisi yok', () => {
    const middle = (p: FlexureParams) => {
      const { shapes, top, s } = draw(p);
      return shapes.filter(({ dash, kind }) => kind === 'stroke' && dash.join() === '2,3').map(({ points: [a] }) => (a![1] - top) / s);
    };
    expect(middle(TEE)).toEqual([expect.closeTo(60, 9)]);
    expect(middle(SHOWN)).toEqual([expect.closeTo(15, 9)]);
    expect([middle(OPEN), middle({ h: 60, b: 100, moment: 1000 })]).toEqual([[], []]);
  });

  it('yandan görünüş: alt yüz uzar, üst yüz kısalır, tarafsız eksenin boyu değişmez; uçlar yukarı kalkar, dik çizgiler düz ve eksene dik', () => {
    for (const [p] of CASES) {
      const { fibre, strokes } = draw(p);
      const [upper, axis, lower] = [THEME.staticColor, THEME.text, THEME.dynamic].map(fibre) as [Array<[number, number]>, Array<[number, number]>, Array<[number, number]>];
      const k = layoutAt(330).beam.k;
      expect(lengthOf(axis) / k).toBeCloseTo(340, 1);
      expect(lengthOf(upper)).toBeLessThan(lengthOf(axis));
      expect(lengthOf(lower)).toBeGreaterThan(lengthOf(axis));
      // Ekran koordinatında yukarı küçük y'dir.
      expect(axis[0]![1]).toBeLessThan(axis[17]![1]);
      expect(axis[34]![1]).toBeCloseTo(axis[0]![1], 9);
      const verticals = strokes(withAlpha(THEME.muted, 0.75), 2);
      expect(verticals).toHaveLength(18);
      const [[x1, y1], [x2, y2]] = verticals.at(-1)!.points as [[number, number], [number, number]];
      const [before, end] = [axis[33]!, axis[34]!];
      const cosine = ((x2 - x1) * (end[0] - before[0]) + (y2 - y1) * (end[1] - before[1])) / Math.hypot(x2 - x1, y2 - y1) / Math.hypot(end[0] - before[0], end[1] - before[1]);
      expect(Math.abs(cosine)).toBeLessThan(0.02);
    }
    // Uzama κ·c·boy, 30 kat büyütülmüş: alt lifin boyu (1 + 30·κ·c) katıdır; κ = M/(E·I).
    const { fibre } = draw(SHOWN);
    expect(lengthOf(fibre(THEME.dynamic)) / lengthOf(fibre(THEME.text))).toBeCloseTo(1 + (30 * 1e6 * 19.2857) / (200_000 * 88_928.57), 4);
    const still = draw({ ...SHOWN, moment: 0 });
    expect(still.strokes(THEME.muted, 35).map(({ points }) => lengthOf(points))).toEqual([expect.closeTo(lengthOf(still.fibre(THEME.text)), 6), expect.closeTo(lengthOf(still.fibre(THEME.text)), 6)]);
    expect(still.strokes(THEME.mark)).toEqual([]);
  });

  it('moment okları alt yüzü çeken yöndedir: iki uçta da dıştan yukarı döner', () => {
    const arcs = draw(SHOWN).strokes(THEME.mark);
    expect(arcs).toHaveLength(2);
    for (const [side, { points }] of arcs.map((arc, i) => [i === 0 ? -1 : 1, arc] as const)) {
      expect(points.at(-1)![1]).toBeLessThan(points[0]![1] - 10);
      const middle = points[4]!;
      expect(Math.sign(middle[0] - points[0]![0])).toBe(side);
    }
  });

  it('yalnız levhanın işareti aynı momentle 150 MPa\'dadır: gösteri sonunda kanat onu aşar, T kesitte altında kalır', () => {
    const marker = (p: FlexureParams) => {
      const { strokes, tension: [wing], compression } = draw(p);
      const [[x0], , [tip]] = wing!;
      const found = strokes(THEME.text, 2).filter(({ points: [a, b] }) => a![0] === b![0]);
      expect(compression).toHaveLength(1);
      return { count: found.length, ratio: ((found[0]?.points[0]![0] ?? x0) - x0) / (tip - x0) };
    };
    expect(marker(SHOWN)).toEqual({ count: 1, ratio: expect.closeTo(150 / 216.867, 5) });
    expect(marker({ ...SHOWN, moment: 400 }).ratio).toBeCloseTo(150 / 216.867, 5);
    expect(marker(TEE)).toEqual({ count: 1, ratio: expect.closeTo(150 / 27.2727, 3) });
    expect(marker(OPEN).count).toBe(0);
    // Geniş çizimde adı da yazılır; telefonda açıklama listesi söyler.
    expect([draw(SHOWN, 840), draw(TEE, 840)].map(({ texts }) => texts.includes('yalnız levha'))).toEqual([true, true]);
    expect(LEGEND.find(({ swatch }) => swatch === 'plain')!.text).toBe('Yalnız levhadaki çekme (aynı M)');
  });

  it('kilitliyken kanat, işaret, c ve değer yok; kesit boyanmaz, tablo ve ekran okuyucu metni cevabı taşımaz', () => {
    const { texts, compression, tension, strokes, shapes } = draw(OPEN, 330, true);
    expect(texts).toEqual(['yandan', 'M = 1000 N·m', 'kesit', 'tarafsız eksen']);
    expect([compression, tension, strokes(THEME.elevation)]).toEqual([[], [], []]);
    expect(shapes.some(({ color }) => color.startsWith('gradient'))).toBe(false);
    expect(draw(OPEN).shapes.some(({ color }) => color.startsWith('gradient'))).toBe(true);
    expect(readoutRows(solve(OPEN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(OPEN, solve(OPEN), true)).not.toMatch(/\d/);
    expect(plain(summaryText(OPEN, solve(OPEN), true))).toBe('Kesit yalnız levha, 100 × 20 mm. Moment 1000 N·m.');
  });
});

describe('eğilme görünümü: metin', () => {
  it('özet her kontrolle değişir; tuvalin ve tablonun değerleri aynı', () => {
    const said = (p: FlexureParams) => plain(summaryText(p, solve(p), false));
    for (const change of [{ h: 11 }, { b: 20 }, { moment: 950 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN)).toBe(
      'Kesit 100 × 20 mm levha ve altında 10 mm kalın, 10 mm yüksek gövde. Moment 1000 N·m. Alt yüzde çekme 216,9 MPa, üst yüzde basma 120,5 MPa. Tarafsız eksen üst yüzden 10,7 mm aşağıda, yüksekliğin ortası 15,0 mm aşağıda.',
    );
    expect(said({ ...SHOWN, moment: 0 })).toContain('Moment yok, gerilme yok.');
    expect(plain(stageLabel(SHOWN, solve(SHOWN), false))).toContain('Alt yüzde çekme 216,9 MPa, üst yüzde basma 120,5 MPa.');
    const rows = readoutRows(solve(SHOWN), false).map(({ label, symbol, value }) => plain(`${label} ${symbol}: ${value}`));
    expect(rows).toEqual([
      'Alt yüzde çekme σ_alt: 216,9 MPa', 'Üst yüzde basma σ_üst: 120,5 MPa', 'Tarafsız eksen, üst yüzden ȳ: 10,7 mm', 'Tarafsız eksen, ortadan yukarı : 4,3 mm',
      'En uzak yüzün eksene uzaklığı c: 19,3 mm', 'Atalet momenti I: 88.929 mm⁴', 'Mukavemet momenti W = I/c: 4611 mm³', 'Kesit alanı A: 2100 mm²',
    ]);
    expect(draw(SHOWN).texts).toEqual(expect.arrayContaining(['basma 120,5 MPa', 'çekme 216,9 MPa', 'orta', 'c']));
  });
});
