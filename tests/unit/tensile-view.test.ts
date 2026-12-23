import { describe, expect, it } from 'vitest';
import { BAR, computeLayout, place, strainX, stressY } from '@/components/sims/tensile/geometry';
import { BAND, collisions, placeLabels } from '@/components/sims/tensile/labels';
import { LEGEND, drawScene } from '@/components/sims/tensile/renderer';
import { stage } from '@/components/sims/tensile/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText, warning } from '@/components/sims/tensile/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { CURVES, MATERIALS, type MaterialId } from '@/lib/physics/tensile';
import { PULL_RANGES, tensileSim, type TensileParams, type View } from '@/lib/sim/tensile.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const WIDTHS = [262, 270, 288, 330, 358, 420, 519, 520, 560, 640, 760, 860];
const IDS = Object.keys(MATERIALS) as MaterialId[];
const layoutAt = (width: number, view: View) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)), view);
const state = (patch: Partial<TensileParams> = {}): TensileParams => ({ view: 'near', pull: 1.5, release: 0, material: 'aluminium', ...patch });
const solve = (p: TensileParams) => tensileSim.solve({ ...p }) as Record<string, number>;
const sceneOf = (p: TensileParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Bütün çekme adımları; bırakılan payın uçları ve aradaki değerler. */
const grid: TensileParams[] = [];
for (const material of IDS)
  for (const view of ['near', 'whole'] as const) {
    const { min, max, step } = PULL_RANGES[view];
    for (let i = 0; i <= Math.round((max - min) / step); i++)
      for (const release of [0, 1, 5, 12, 25, 40, 55, 70, 85, 95, 99, 100]) grid.push({ view, material, release, pull: Math.round((min + i * step) * 100) / 100 });
  }
const scenes = grid.map((p) => ({ p, s: sceneOf(p) }));

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', dynamic: '#ff8800', mark: '#ff00ff', elevation: '#00ff00', bad: '#ff0000',
} as Theme;
const STRIP = withAlpha(THEME.staticColor, 0.3);
function draw(p: TensileParams, width = 330, locked = false) {
  const l = layoutAt(width, p.view);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const of = (kind: DrawnShape['kind'], color: string) => recording.shapes.filter((shape) => shape.kind === kind && shape.color === color);
  return {
    l,
    texts: recording.texts.map((entry) => plain(entry.text)),
    shapes: recording.shapes,
    strips: of('stroke', STRIP).map(({ points }) => points),
    pink: of('fillRect', THEME.mark),
    blue: of('fillRect', THEME.staticColor),
    dot: of('fill', THEME.dynamic).filter(({ points }) => points.length === 2).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2] as const)[0],
    ring: of('stroke', THEME.elevation),
    cut: of('stroke', THEME.dynamic).filter(({ dash, points }) => dash.length === 0 && points[0]![0] === points[1]![0]),
  };
}

describe('çekme görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, eğriye, iniş yoluna, noktaya, çubuğa ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const layouts = { near: layoutAt(width, 'near'), whole: layoutAt(width, 'whole') };
    // Kilitli kapı yalnızca açılış durumunda görülür: eksenler ve sayıları.
    for (const { p, s } of [...scenes, { p: state(), s: sceneOf(state(), true) }])
      for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
        for (const hit of collisions(layouts[p.view], s, placeLabels(layouts[p.view], s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('iki ölçek sabittir: σ ekseni iki bakışta aynı, ε ekseni bakışın kendi aralığı; bütün eğriler ve çubuk tuvale sığar', () => {
    for (const width of WIDTHS) {
      const [near, whole] = [layoutAt(width, 'near'), layoutAt(width, 'whole')];
      expect([stressY(near, 0), stressY(near, 700)]).toEqual([stressY(whole, 0), stressY(whole, 700)]);
      expect(near.plot.h, `${width}`).toBeGreaterThan(230);
      for (const [l, end] of [[near, 2], [whole, 26]] as const) expect(strainX(l, end)).toBeLessThanOrEqual(l.plot.x + l.plot.w);
      for (const id of IDS) expect(stressY(whole, CURVES[id].peak.stress)).toBeGreaterThan(whole.plot.y);
      for (const pull of [25.5, 26]) for (const { right, bottom } of draw(state({ view: 'whole', pull }), width).shapes) expect([right <= width, bottom <= whole.height]).toEqual([true, true]);
    }
  });
});

describe('çekme görünümü: iniş yolu ve kalıcı uzama', () => {
  it('iniş şeridi ilk rampaya paraleldir; eksende kalıcı uzamada, tepede çubuğun bırakıldığı noktada biter', () => {
    for (const material of IDS)
      for (const [view, pulls] of [['near', [0.42, 1, 1.5, 2]], ['whole', [3, 12, 20]]] as const)
        for (const pull of pulls)
          for (const release of [1, 60, 100]) {
            const p = state({ view, material, pull, release });
            const { l, strips, ring, pink } = draw(p);
            expect(strips).toHaveLength(2);
            const slopes = strips.map(([a, b]) => (a![1] - b![1]) / (b![0] - a![0]));
            expect(slopes[1]! / slopes[0]!, JSON.stringify(p)).toBeCloseTo(1, 6);
            const [ramp, path] = strips as [(typeof strips)[0], (typeof strips)[0]];
            expect(ramp[0]).toEqual([l.plot.x, l.plot.bottom]);
            const { permanent } = solve(p);
            const top = place(l, [pull, solve({ ...p, release: 0 }).stress!]);
            expect(path[0]).toEqual([expect.closeTo(strainX(l, permanent!), 6), l.plot.bottom]);
            expect(path[1]).toEqual([expect.closeTo(top[0], 6), expect.closeTo(top[1], 6)]);
            expect((ring[0]!.left + ring[0]!.right) / 2).toBeCloseTo(top[0], 6);
            // Pembe bant iki şeridin arasında, eksenin üstündedir.
            expect(pink[0]).toMatchObject({ left: l.plot.x, top: l.plot.bottom - BAND, bottom: l.plot.bottom });
            expect(pink[0]!.right).toBeCloseTo(path[0]![0], 6);
          }
  });

  it('akmadan önce ve yük bırakılmamışken iniş şeridi, halka ve bant yoktur', () => {
    for (const p of [state(), state({ pull: 0.4, release: 60 }), state({ view: 'whole', pull: 16 }), state({ view: 'whole', pull: 26, release: 60 })]) {
      const { l, strips, ring, pink } = draw(p);
      expect([strips.length, ring.length]).toEqual([1, 0]);
      expect(pink.filter(({ bottom }) => bottom <= l.plot.bottom)).toEqual([]);
    }
  });

  it('iki çeliğin ilk rampası aynı doğrudur, dayanıklı olanınki iki kat yukarıda biter; alüminyumunki yatıktır', () => {
    const ramp = (material: MaterialId) => draw(state({ material })).strips[0]!;
    const rise = ([a, b]: ReturnType<typeof ramp>) => ({ slope: (a![1] - b![1]) / (b![0] - a![0]), height: a![1] - b![1] });
    const [al, steel, strong] = IDS.map((id) => rise(ramp(id))) as [ReturnType<typeof rise>, ReturnType<typeof rise>, ReturnType<typeof rise>];
    expect(strong.slope).toBeCloseTo(steel.slope, 6);
    expect(strong.height / steel.height).toBeCloseTo(2, 6);
    expect(al.height).toBeCloseTo(steel.height, 6);
    expect(steel.slope / al.slope).toBeCloseTo(200 / 70, 6);
  });

  it('akma yakınında çubuğun ucu her durumda noktanın altındadır; uzaması kalıcı ve elastik pay diye ikiye ayrılır', () => {
    const wrong: string[] = [];
    for (const { p } of scenes.filter(({ p }) => p.view === 'near' && [0, 40, 100].includes(p.release))) {
      const { l, pink, blue, dot } = draw(p);
      const q = solve(p);
      const [left, right] = [pink.at(-1)!, blue.at(-1)!];
      const perPercent = l.plot.w / 2;
      const ok = [
        right.right - dot![0], left.left - l.plot.x, left.right - right.left,
        left.right - left.left - q.permanent! * perPercent, right.right - right.left - q.elastic! * perPercent,
      ].every((error) => Math.abs(error) < 1e-6);
      if (!ok || right.bottom - right.top !== BAR.near) wrong.push(JSON.stringify(p));
    }
    expect(wrong).toEqual([]);
  });

  it('gösteri telefonda okunur: nokta 100, çubuğun ucu 40 pikselden çok geri gelir; rampa 40, kalan boşluk 100 pikselden geniştir', () => {
    for (const [width, back, ramp, gap] of [[330, 60, 50, 135], [262, 45, 40, 100]] as const) {
      const [before, after] = [draw(state(), width), draw(state({ release: 100 }), width)];
      expect(after.dot![1] - before.dot![1]).toBeGreaterThan(100);
      expect(before.blue.at(-1)!.right - after.blue.at(-1)!.right).toBeGreaterThan(back);
      expect(after.strips[0]![1]![0] - after.strips[0]![0]![0]).toBeGreaterThan(ramp);
      expect(after.pink[0]!.right - after.pink[0]!.left).toBeGreaterThan(gap);
      expect(after.texts).toEqual(expect.arrayContaining(['yeni akma 337 MPa', 'kalıcı %1,02', 'yük yok']));
      // Boşluğun adı iki şeridin arasına, uçtan uca koşunun yazı tipiyle iki genişlikte de sığar.
      expect(placeLabels(after.l, sceneOf(state({ release: 100 })), dejavuMeasure).map(({ text }) => text)).toContain('kalıcı uzama');
    }
  });
});

describe('çekme görünümü: bütün eğri ve boyun', () => {
  /** Çubuğun gövdesi: üst ve alt kenarı izleyen dolgu (iki noktalı daire değildir) */
  const body = (p: TensileParams) => draw(p).shapes.filter(({ kind, points }) => kind === 'fill' && points.length > 20);
  const metal = (p: TensileParams) => body(p).filter(({ color }) => color.startsWith('rgb(') && !color.includes('/'));

  it('çubuğun uzaması büyütülmez; tepeye kadar her yeri eşit incelir, sonra ortası', () => {
    for (const material of IDS)
      for (const pull of [0.5, 5, 10, 16, 21]) {
        const p = state({ view: 'whole', material, pull });
        const l = layoutAt(330, 'whole');
        const [bar, ...others] = metal(p);
        expect(others).toEqual([]);
        expect((bar!.right - bar!.left) / l.gauge.length).toBeCloseTo(1 + pull / 100, 6);
        const half = bar!.points.slice(0, bar!.points.length / 2).map(([, y]) => (l.bar.top + l.bar.bottom) / 2 - y);
        const [end, middle] = [half[0]!, Math.min(...half)];
        const { necked, stress, trueStress } = solve(p);
        // İkinci yol: kesitin alanı, kuvvetin gerçek gerilmeye oranıdır.
        expect(middle / (BAR.whole / 2)).toBeCloseTo(Math.sqrt(stress! / trueStress!), 6);
        if (necked) expect(end - middle).toBeGreaterThan(1);
        else expect(end).toBeCloseTo(middle, 6);
        expect(half.indexOf(middle)).toBe(necked ? Math.floor(half.length / 2) : half.indexOf(middle));
      }
  });

  it('en ince kesit çizgisi yalnızca boyunda vardır ve çektikçe kısalır; kopunca çubuk iki parçadır', () => {
    const cut = (pull: number) => draw(state({ view: 'whole', pull })).cut.map(({ top, bottom }) => bottom - top);
    expect([cut(5), cut(16)]).toEqual([[], []]);
    const lengths = [16.5, 18, 20, 22, 24, 25.5].map((pull) => cut(pull)[0]!);
    expect(lengths).toEqual([...lengths].sort((a, b) => b - a));
    expect(lengths.at(-1)! / BAR.whole).toBeCloseTo(0.78, 1);
    const broken = metal(state({ view: 'whole', pull: 26 }));
    expect(broken).toHaveLength(2);
    expect(broken[1]!.left).toBeGreaterThan(broken[0]!.right);
    expect(draw(state({ view: 'whole', pull: 26 })).dot).toBeUndefined();
  });

  it('eğri tepede çekme dayanımını, altta en ince kesitteki gerçek gerilmeyi yazar', () => {
    const { texts } = draw(state({ view: 'whole', pull: 24 }));
    expect(texts).toEqual(expect.arrayContaining(['çekme dayanımı 417 MPa', '366 MPa', 'gerçek gerilme 570 MPa', 'boyun veriyor']));
    expect(draw(state({ view: 'whole', pull: 26 })).texts).toEqual(expect.arrayContaining(['koptu', 'kalıcı %25,34']));
  });
});

describe('çekme görünümü: kilit ve metin', () => {
  it('kilitliyken iniş yolu, yeni akma, kalıcı pay ve değer yok; gösteri sonu verilse de çizilmez', () => {
    for (const p of [state(), state({ release: 100 })]) {
      const { texts, strips, ring, pink, blue, shapes } = draw(p, 330, true);
      expect(texts).toEqual(['0', '0,5', '1', '1,5', '2', '0', '200', '400', '600', 'σ (MPa)', 'ε %']);
      expect([strips.length, ring.length, pink.length, blue.length]).toEqual([1, 0, 0, 0]);
      expect(shapes.filter(({ color, dash }) => color === THEME.staticColor && dash.length > 0)).toEqual([]);
      const q = solve(p);
      expect(readoutRows(p, q, true).every(({ value }) => value === HIDDEN)).toBe(true);
      for (const text of [stageLabel(p, q, true), summaryText(p, q, true)]) expect(text).not.toMatch(/\d|paralel|yeni/u);
    }
    expect(warning(solve(state({ view: 'whole', pull: 26 })), true)).toBeNull();
  });

  it('tablo, durum ve uyarı', () => {
    const rows = (p: TensileParams) => readoutRows(p, solve(p), false).map(({ value }) => plain(value));
    expect(rows(state({ release: 100 }))).toEqual(['yük yok', '0 MPa', '%1,02', '%0,00', '%1,02', '280 MPa', '337 MPa', '417 MPa', '0 MPa']);
    expect(rows(state({ view: 'whole', pull: 24 }))).toEqual(['boyun veriyor', '366 MPa', '%24,00', '%0,52', '%23,48', '280 MPa', '366 MPa', '417 MPa', '570 MPa']);
    expect(rows(state({ view: 'whole', pull: 26 }))).toEqual(['koptu', '0 MPa', '%25,34', '%0,00', '%25,34', '280 MPa', '—', '417 MPa', '0 MPa']);
    const status = (patch: Partial<TensileParams>) => rows(state(patch))[0];
    expect([{ pull: 0 }, { pull: 0.4 }, { pull: 0.42 }, {}, { release: 1 }, { release: 100 }, { view: 'whole', pull: 16.5 }].map((patch) => status(patch as Partial<TensileParams>))).toEqual([
      'yük yok', 'elastik', 'akıyor', 'akıyor', 'elastik', 'yük yok', 'boyun veriyor',
    ]);
    for (const { p } of scenes) expect(warning(solve(p), false) !== null).toBe((solve(p).broken as unknown) === true);
  });

  it('özet ve çizimin adı her kontrolü söyler', () => {
    const base = state({ pull: 1, release: 40 });
    const say = (p: TensileParams) => plain(summaryText(p, solve(p), false));
    expect(say(base)).toBe('Akma yakını: alüminyum çubuk %1 uzamaya çekildi, yükün %40 kadarı bırakıldı. Durum: elastik. Gerilme 192 MPa, uzama %0,82, kalıcı uzama %0,54.');
    for (const patch of [{ pull: 1.2 }, { release: 50 }, { material: 'steel' }, { view: 'whole' }] as const) {
      const next = { ...base, ...patch };
      expect(say(next)).not.toBe(say(base));
      expect(stageLabel(next, solve(next), false)).not.toBe(stageLabel(base, solve(base), false));
    }
    expect(stageLabel(base, solve(base), false)).toContain('ilk rampaya paralel bir yoldan iniyor');
    expect(say(state({ view: 'whole', pull: 26 }))).toBe('Bütün eğri: alüminyum çubuk %26 uzamaya çekildi. Durum: koptu. Üstünde yük yok, kalıcı uzama %25,34.');
    expect(LEGEND.near.map(({ swatch }) => swatch)).toEqual(['curve', 'elastic', 'permanent', 'point']);
  });
});
