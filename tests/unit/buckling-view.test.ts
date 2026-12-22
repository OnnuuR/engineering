import { describe, expect, it } from 'vitest';
import { computeLayout, effectiveSpan, gaugeY, onColumn, bowOf } from '@/components/sims/buckling/geometry';
import { collisions, placeLabels } from '@/components/sims/buckling/labels';
import { drawScene } from '@/components/sims/buckling/renderer';
import { HIDDEN, noticeOf, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/buckling/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { bucklingSim, parseBucklingParams, type BucklingParams } from '@/lib/sim/buckling.sim';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGES.buckling!, width));
const OPEN = parseBucklingParams({});
const stateOf = (p: BucklingParams, locked = false) => sceneState(p, bucklingSim.solve({ ...p }), locked);
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const columns: BucklingParams[] = [];
for (const ends of ['pinned', 'cantilever', 'fixedPinned', 'fixed'] as const)
  for (const section of ['round', 'flat'] as const)
    for (const material of ['strong', 'steel', 'aluminium'] as const)
      for (let i = 5; i <= 20; i++) columns.push({ load: 0, length: i / 10, ends, section, material });
const LOADS = [0, 0.5, 1, 2, 3, 5, 9, 14, 15, 15.5, 25, 31, 45, 60, 70, 78.5, 80];

describe('Burkulma görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, kolona, göstergeye, kesite ve kenara binmez; kolon göstergeye değmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
      for (const column of columns) {
        for (const load of LOADS) {
          for (const locked of load === 2 ? [false, true] : [false]) {
            const s = stateOf({ ...column, load }, locked);
            for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...column, load, locked }));
            // Çizginin yarı kalınlığı 4 px; okun başı 4,4 px.
            if (l.axis + bowOf(l, s) + 5 > l.bar.left - 3) found.set('kolon × gösterge', JSON.stringify({ ...column, load }));
          }
        }
      }
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabit: boy ve gösterge orantılı; 390 px telefonda gösteri 35 pikselden çok sapma ekler', () => {
    const l = layoutAt(330);
    const height = (length: number) => l.base - onColumn(l, stateOf({ ...OPEN, length }), 1)[1];
    expect(height(2) / height(0.5)).toBeCloseTo(4, 9);
    expect((l.bar.bottom - gaugeY(l, 30)) / (l.bar.bottom - gaugeY(l, 10))).toBeCloseTo(3, 9);
    expect(gaugeY(l, 157)).toBe(l.bar.top);
    const bow = (load: number) => bowOf(l, stateOf({ ...OPEN, load }));
    expect(bow(14) - bow(2)).toBeGreaterThan(35);
    // Büyüme oranı çizimde: 1/(1 − P/P_kr), P_kr = 15,503 kN.
    expect(bow(14) / bow(2)).toBeCloseTo((1 - 2 / 15.503) / (1 - 14 / 15.503), 2);
    // Sınırlı: kritik yükün hemen altında ve üstünde sapma uydurulmaz.
    expect(bow(15)).toBeCloseTo(bow(15.5), 9);
    expect(bow(80)).toBe(bow(16));
  });

  it('etkin boy çizgisi KL boyundadır; konsolda açık uçludur ve yarısı görünür', () => {
    const l = layoutAt(640);
    const span = (ends: BucklingParams['ends']) => effectiveSpan(l, stateOf({ ...OPEN, ends }));
    for (const [ends, k] of [['pinned', 1], ['fixedPinned', 0.7], ['fixed', 0.5]] as const) {
      expect((span(ends).bottom - span(ends).top) / l.s, ends).toBeCloseTo(k, 9);
      expect(span(ends).open, ends).toBe(false);
    }
    expect([(span('cantilever').bottom - span('cantilever').top) / l.s, span('cantilever').open]).toEqual([expect.closeTo(1, 9), true]);
  });
});

/** Çağrıları sayan tuval: yazılar, çizgi renkleri, `rect` ile çizilen kesit ve kesikli çizgiler. */
function record(p: BucklingParams, locked = false) {
  const texts: string[] = [];
  const colors: string[] = [];
  const rects: number[][] = [];
  const dashed: number[][][] = [];
  let dash: number[] = [];
  let points: number[][] = [];
  const ctx = {
    font: '', fillStyle: '', strokeStyle: '',
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string) => texts.push(text.replace(/\s/g, ' ')),
    stroke() {
      colors.push(String(this.strokeStyle));
      if (dash.length > 0) dashed.push(points);
    },
    beginPath: () => { points = []; },
    moveTo: (x: number, y: number) => points.push([x, y]),
    lineTo: (x: number, y: number) => points.push([x, y]),
    setLineDash: (next: number[]) => { dash = next; },
    rect: (...box: number[]) => rects.push(box),
  };
  const noop = () => undefined;
  const proxy = new Proxy(ctx, { get: (target, key) => (key in target ? (target as never)[key] : noop) });
  const theme = { text: '#ffffff', muted: '#aaaaaa', border: '#333333', staticColor: '#0000ff', staticPale: '#ddddff', dynamic: '#ff8800', mark: '#ff00aa', elevation: '#00ff00', bad: '#ff0000' } as Theme;
  drawScene(proxy as unknown as CanvasRenderingContext2D, layoutAt(330), stateOf(p, locked), theme);
  return { texts, colors, rects, dashed };
}

describe('Burkulma görünümü: çizim ve metin', () => {
  it('kilitliyken kritik yük ve ezilme yükü ne çizilir ne yazılır', () => {
    const q = bucklingSim.solve({ ...OPEN });
    const locked = record(OPEN, true);
    expect(locked.texts).toEqual(['P = 2,0 kN', 'kesit', 'KL =', '1,00 m']);
    expect(locked.colors).not.toContain('#ff00aa');
    expect(readoutRows(q, true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(OPEN, q, true)).not.toMatch(/\d/);
    const open = record(OPEN);
    expect(open.texts).toEqual(expect.arrayContaining(['kritik', '15,5 kN', 'ezilme', '157,1 kN']));
    expect(open.colors).toContain('#ff00aa');
    expect(open.colors).not.toContain('#ff0000');
  });

  it('durumlar açıkça gösterilir: burkuldu, bodur (Euler sayısı yok), ezildi', () => {
    const buckled = { ...OPEN, load: 16 };
    const stub: BucklingParams = { load: 20, length: 0.5, ends: 'fixed', section: 'round', material: 'steel' };
    expect(record(buckled).texts).toContain('burkuldu');
    expect(record(buckled).colors).toContain('#ff0000');
    expect(record(stub).texts).toContain('bodur: Euler geçersiz');
    expect(record(stub).texts).not.toContain('kritik');
    expect(record(stub).colors).not.toContain('#ff00aa');
    expect(record({ ...stub, load: 80 }).texts).toContain('ezildi');
    const notice = (p: BucklingParams) => noticeOf(bucklingSim.solve({ ...p }));
    expect(notice(OPEN)).toBeNull();
    expect(notice(buckled)).toMatchObject({ tone: 'bad', text: expect.stringMatching(/^Burkuldu\./) });
    expect(notice(stub)).toMatchObject({ tone: 'warn', text: expect.stringMatching(/λ = 50, sınır 89/) });
    expect(notice({ ...stub, load: 80 })).toMatchObject({ tone: 'bad', text: expect.stringContaining('kolon ezildi') });
  });

  it('lama kesiti: eğilme yönündeki (yatay) kenar kısa olandır; kesikli eksen dikey ve kesitin ortasındadır', () => {
    expect(record(OPEN).rects).toEqual([]);
    const { rects, dashed } = record({ ...OPEN, section: 'flat' });
    expect(rects).toHaveLength(1);
    const [x, y, across, along] = rects[0] as [number, number, number, number];
    expect(along / across).toBeCloseTo(40 / 8, 9);
    // Kesit ilk çizilendir: ilk kesikli çizgi onun eksenidir.
    const [from, to] = dashed[0] as [[number, number], [number, number]];
    expect([from[0], to[0]]).toEqual([expect.closeTo(x + across / 2, 9), expect.closeTo(x + across / 2, 9)]);
    expect(from[1]).toBeLessThan(y);
    expect(to[1]).toBeGreaterThan(y + along);
  });

  it('özet her kontrolle değişir', () => {
    const base: BucklingParams = { load: 3, length: 1.2, ends: 'fixed', section: 'round', material: 'steel' };
    const said = (p: BucklingParams) => summaryText(p, bucklingSim.solve({ ...p }));
    for (const change of [{ load: 4 }, { length: 1.3 }, { ends: 'pinned' }, { section: 'flat' }, { material: 'strong' }, { material: 'aluminium' }] as const) {
      expect(said({ ...base, ...change }), JSON.stringify(change)).not.toBe(said(base));
    }
    expect(said(base)).toMatch(/^1,2\sm boyunda, iki ucu ankastre çelik yuvarlak çubuk, yük 3,0\skN\. Kritik yük 43,1\skN, ezilme yükü 78,5\skN\./);
  });
});
