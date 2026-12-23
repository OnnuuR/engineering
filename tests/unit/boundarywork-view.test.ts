import { describe, expect, it } from 'vitest';
import { NAIL, computeLayout, tiles, type Tile } from '@/components/sims/boundarywork/geometry';
import { collisions, placeLabels } from '@/components/sims/boundarywork/labels';
import { drawScene } from '@/components/sims/boundarywork/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/boundarywork/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { boundaryworkSim, type BoundaryWorkParams } from '@/lib/sim/boundarywork.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(STAGES.boundarywork!, width)));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const solve = (p: BoundaryWorkParams) => boundaryworkSim.solve({ ...p }) as Record<string, number>;
const sceneOf = (p: BoundaryWorkParams, locked = false) => sceneState(p, solve(p), locked);
const OPEN: BoundaryWorkParams = { f: 100, v2: 0.3, p1: 300 };
const SHOWN: BoundaryWorkParams = { ...OPEN, f: 0 };
const range = (min: number, max: number, step: number) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toFixed(6)));
const grid: BoundaryWorkParams[] = range(0, 100, 5).flatMap((f) => range(0.15, 0.3, 0.01).flatMap((v2) => range(200, 600, 50).map((p1) => ({ f, v2, p1 }))));
/** Yazıların yerini oynatan uçlar ve ara değerler */
const corners = grid.filter(({ f, v2, p1 }) => [0, 5, 50, 95, 100].includes(f) && [0.15, 0.16, 0.18, 0.2, 0.21, 0.25, 0.3].includes(v2) && [200, 250, 350, 450, 600].includes(p1));

const THEME = { text: '#ffffff', muted: '#aaaaaa', staticPale: '#ccccff', dynamic: '#ff8800', elevation: '#00ff00' } as Theme;
const [PATH, TOP, ISO] = ['#ffffff', '#aaaaaa', '#ff8800'];
const [TILE_FILL, TILE_EMPTY] = ['rgb(0 255 0 / 0.55)', 'rgb(0 255 0 / 0.5)'];
/** Çokgenin alanı (ayakkabı bağı) */
const area = (points: ReadonlyArray<readonly [number, number]>) =>
  Math.abs(points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length]![1] - points[(i + 1) % points.length]![0] * y, 0)) / 2;

function draw(p: BoundaryWorkParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const inPlot = ({ top }: { top: number }) => top >= l.plot.y - NAIL - 4 && top < l.bar.y - 12;
  return {
    l,
    shapes,
    texts: recording.texts.map((entry) => ({ ...entry, text: entry.text.replace(/\s/g, ' ') })),
    tiles: shapes.filter(({ kind, color }) => kind === 'fill' && color === TILE_FILL),
    /** Boş karolar yalnızca çerçevedir; çubuktaki boş bölüm diyagramın dışında kalır. */
    empty: shapes.filter((entry) => entry.kind === 'stroke' && entry.color === TILE_EMPTY && inPlot(entry)),
    path: shapes.find(({ kind, color, lineWidth, points }) => kind === 'stroke' && color === PATH && lineWidth === 3 && points.length === 4),
    // Eksenler de üç köşeli gri çizgidir; onlar 1,5 px kalınlıktadır.
    top: shapes.find(({ kind, color, lineWidth, points }) => kind === 'stroke' && color === TOP && lineWidth === 2 && points.length === 3),
    iso: shapes.find(({ kind, color, points }) => kind === 'stroke' && color === ISO && points.length > 10),
    /** Yolun yön okları: dolu üçgenler, ucu ilk köşe */
    ways: shapes
      .filter((entry) => entry.kind === 'fill' && entry.color === PATH && entry.points.length === 3 && inPlot(entry))
      .map(({ points: [tip, a, b] }) => {
        const [dx, dy] = [tip![0] - (a![0] + b![0]) / 2, tip![1] - (a![1] + b![1]) / 2];
        return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'sağ' : 'sol') : dy > 0 ? 'aşağı' : 'yukarı';
      }),
    /** Çivi başları: yarıçapı `NAIL` olan daireler (kayıtta köşegen iki nokta) */
    nails: shapes
      .filter(({ kind, color, points }) => kind === 'fill' && color === PATH && points.length === 2 && Math.abs(points[1]![0] - points[0]![0] - 2 * NAIL) < 1e-9)
      .map(({ points: [a, b] }) => [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2]),
  };
}

describe('sınır işi görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, yola, eğriye, çivilere, silindire, çubuğa ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const p of corners)
        for (const locked of [false, true]) {
          const s = sceneOf(p, locked);
          for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...p, locked }));
        }
    expect(corners).toHaveLength(5 * 7 * 5);
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('karolar sabit örgüdedir: dolu alan işe, boş alan net işe eşit; açılışta 6, gösteri sonunda 2 bütün karo', () => {
    const work = (list: readonly Tile[]) => list.reduce((sum, { outline }) => sum + area(outline), 0);
    const offGrid = (value: number, origin: number, step: number) => Math.abs((value - origin) / step - Math.round((value - origin) / step)) > 1e-6;
    const wrong = grid.filter(({ f, v2, p1 }) => {
      const p2 = (p1 * 0.1) / v2;
      const vm = 0.1 + (f / 100) * (v2 - 0.1);
      const { full, missing } = tiles(p1, v2, { p2, vm });
      const below = (p2 + (f / 100) * (p1 - p2)) * (v2 - 0.1);
      return (
        Math.abs(work(full) - below) > 1e-9 || Math.abs(work(missing) - (p1 * (v2 - 0.1) - below)) > 1e-9 ||
        full.some(({ outline, whole }) => whole !== (Math.abs(area(outline) - 10) < 1e-6)) ||
        // Her köşe ya örgüdedir ya da yolun bir kenarında.
        [...full, ...missing].some(({ outline }) => outline.some(([v, p]) => (offGrid(v, 0.1, 0.1) && Math.abs(v - vm) > 1e-9 && Math.abs(v - v2) > 1e-9) || (offGrid(p, 0, 100) && Math.abs(p - p1) > 1e-9 && Math.abs(p - p2) > 1e-9)))
      );
    });
    expect(wrong).toEqual([]);
    const whole = (p: BoundaryWorkParams) => sceneOf(p).full.filter((tile) => tile.whole).length;
    expect([whole(OPEN), whole({ ...OPEN, f: 50 }), whole(SHOWN)]).toEqual([6, 4, 2]);
    expect(sceneOf(SHOWN).missing).toHaveLength(4);
    // Basıncın düştüğü hacim karonun içindeyse karo L biçimlidir: %35 payla 550 kPa'dan 0,27 m³'e
    expect(sceneOf({ f: 35, v2: 0.27, p1: 550 }).full.some(({ outline }) => outline.length === 6)).toBe(true);
  });
});

describe('sınır işi görünümü: çizim ve metin', () => {
  it('çizilen karoların alanı işle, boş karolarınki net işle orantılı, ölçek her durumda aynı; çubuğun dolu ve boş boyu da', () => {
    const sum = (list: ReturnType<typeof draw>['tiles']) => list.reduce((total, { points }) => total + area(points), 0);
    const ratios: number[] = [];
    for (const p of [OPEN, SHOWN, { f: 50, v2: 0.15, p1: 600 }, { f: 100, v2: 0.3, p1: 600 }, { f: 35, v2: 0.27, p1: 550 }, { f: 0, v2: 0.15, p1: 200 }]) {
      const { l, tiles: drawn, empty, shapes } = draw(p);
      const { w, wTop, wIso, wNet } = solve(p) as { w: number; wTop: number; wIso: number; wNet: number };
      ratios.push(sum(drawn) / w);
      expect(sum(empty) / ratios.at(-1)!, JSON.stringify(p)).toBeCloseTo(wNet, 6);
      const bar = shapes.filter(({ kind, top, color }) => kind === 'fillRect' && top === l.bar.y && color.startsWith('rgb(0 255 0'));
      expect(bar).toHaveLength(1);
      expect([bar[0]!.left, (bar[0]!.right - bar[0]!.left) / l.bar.w]).toEqual([l.bar.x, expect.closeTo(w / 120, 9)]);
      // Boş bölüm, dolu bölümün bittiği yerden en üst yolun çentiğine uzanır.
      const rest = shapes.filter(({ kind, color, points, top }) => kind === 'stroke' && color === TILE_EMPTY && points.length === 4 && top >= l.bar.y);
      expect(rest.map(({ left, right }) => [left, right])).toEqual(p.f < 100 ? [[w, wTop].map((work) => expect.closeTo(l.bar.x + (l.bar.w * work) / 120, 6))] : []);
      // Çentikler: en üst yol çubuğun üstüne, sabit sıcaklık altına taşar.
      const notch = (color: string) => shapes.filter((entry) => entry.kind === 'stroke' && entry.color === color && entry.top >= l.bar.y - 8 && entry.left === entry.right);
      expect(notch(TOP)).toEqual([expect.objectContaining({ left: expect.closeTo(l.bar.x + (l.bar.w * wTop) / 120, 6), top: l.bar.y - 7, bottom: l.bar.y + l.bar.h })]);
      expect(notch(ISO)).toEqual([expect.objectContaining({ left: expect.closeTo(l.bar.x + (l.bar.w * wIso) / 120, 6), top: l.bar.y, bottom: l.bar.y + l.bar.h + 7 })]);
    }
    for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0]!, 6);
    // Boş karolar iki yolun arasındadır: açılışta yok, gösteri sonunda dört tane, 0,10-0,30 m³ ile 100-300 kPa arasında.
    const { l, empty } = draw(SHOWN);
    expect([draw(OPEN).empty.length, empty.length]).toEqual([0, 4]);
    const { x, y, w, h } = l.plot;
    const edge = (side: 'left' | 'right' | 'top' | 'bottom', pick: (...values: number[]) => number) => pick(...empty.map((tile) => tile[side]));
    expect([edge('left', Math.min), edge('right', Math.max), edge('top', Math.min), edge('bottom', Math.max)]).toEqual([x + w / 3, x + w, y + h / 2, y + (h * 5) / 6].map((value) => expect.closeTo(value, 6)));
  });

  it('pay yolu değiştirir, çivileri değil: %100 önce sağa sonra aşağı, %0 önce aşağı sonra sağa', () => {
    const expected: Array<[number, string[]]> = [[100, ['sağ', 'aşağı']], [50, ['sağ', 'aşağı', 'sağ']], [0, ['aşağı', 'sağ']]];
    for (const width of [262, 330, 640])
      for (const [f, ways] of expected) {
        const { l, ways: drawn, path, nails } = draw({ ...OPEN, f }, width);
        expect(drawn, `${width} px, %${f}`).toEqual(ways);
        const x = (v: number) => l.plot.x + (v / 0.3) * l.plot.w;
        const y = (p: number) => l.plot.y + l.plot.h * (1 - p / 600);
        const [start, end] = [[x(0.1), y(300)], [x(0.3), y(100)]].map(([a, b]) => [expect.closeTo(a!, 6), expect.closeTo(b!, 6)]);
        expect(nails).toEqual([start, end]);
        expect([path!.points[0], path!.points.at(-1)]).toEqual([start, end]);
        expect(path!.points[1]![0]).toBeCloseTo(x(0.1 + 0.002 * f), 6);
      }
    // En dar durumda da basıncın düştüğü yön görünür.
    expect(draw({ f: 0, v2: 0.15, p1: 200 }, 262).ways).toEqual(['aşağı', 'sağ']);
  });

  it('en üst yol kesikli izdir, sabit sıcaklık eğrisi noktalıdır ve P·V sabittir; piston çivilerin hizasındadır', () => {
    for (const p of [SHOWN, { f: 50, v2: 0.22, p1: 450 }]) {
      const { l, top, iso, nails, shapes } = draw(p);
      const at = ([px, py]: readonly [number, number]) => [((px - l.plot.x) / l.plot.w) * 0.3, (1 - (py - l.plot.y) / l.plot.h) * 600] as const;
      expect(top!.dash).toEqual([7, 5]);
      expect(top!.points.map((point) => at(point).map((value) => Number(value.toFixed(6))))).toEqual([[0.1, p.p1], [p.v2, p.p1], [p.v2, Number(((p.p1 * 0.1) / p.v2).toFixed(6))]]);
      expect(iso!.dash).toEqual([2, 4]);
      for (const point of iso!.points) expect(at(point)[0] * at(point)[1]).toBeCloseTo(p.p1 * 0.1, 6);
      const start = shapes.find(({ kind, dash, bottom }) => kind === 'stroke' && dash.length > 0 && bottom <= l.cylinder.y + l.cylinder.h)!;
      const piston = shapes.find(({ kind, left, right, top: y }) => kind === 'fillRect' && y === l.cylinder.y && Math.abs(right - left - 8) < 1e-9)!;
      expect([start.left, piston.left]).toEqual([expect.closeTo(nails[0]![0]!, 6), expect.closeTo(nails[1]![0]!, 6)]);
    }
  });

  it('telefonda ana etki: gösteri yolu en az 75, çubuğu en az 80 piksel kısaltır', () => {
    for (const width of [262, 330]) {
      const [before, after] = [draw(OPEN, width), draw(SHOWN, width)];
      const height = (d: typeof before) => Math.max(...d.tiles.map(({ bottom }) => bottom)) - Math.min(...d.tiles.map(({ top }) => top));
      expect(height(before) - height(after), `${width} px`).toBeGreaterThanOrEqual(75);
      expect((before.l.bar.w * (60 - 20)) / 120).toBeGreaterThanOrEqual(80);
    }
  });

  it('kilitliyken yol, karo, eğri, çubuk ve değer yok; iki çivi ve piston durur', () => {
    const { texts, shapes, tiles: drawn, path, top, iso, nails, l } = draw(OPEN, 330, true);
    expect(texts.map(({ text }) => text)).toEqual(['P', 'V', '0', 'gaz', '1', '2']);
    expect([drawn, path, top, iso]).toEqual([[], undefined, undefined, undefined]);
    expect(nails).toHaveLength(2);
    expect(shapes.some(({ color }) => color.includes('0 255 0') || color === ISO)).toBe(false);
    expect(shapes.filter(({ top: y }) => y >= l.bar.y - 8)).toHaveLength(1);
    expect(readoutRows(solve(OPEN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(solve(OPEN), true)).not.toMatch(/\d|kJ|eşit/);
    expect(summaryText(solve(OPEN), true)).not.toMatch(/işi|kJ|payı|yol/);
  });

  it('özet her kontrolle değişir; tablo, tuvalin adı ve yazıları aynı değerleri yazar', () => {
    const said = (p: BoundaryWorkParams) => summaryText(solve(p), false).replace(/\s/g, ' ');
    for (const change of [{ f: 5 }, { v2: 0.29 }, { p1: 350 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN)).toBe('Başlangıç 300 kPa, bitiş 0,30 m³ ve 100 kPa, yüksek basınçta genişleme payı %0: bu yolun işi 20,0 kJ. En üst yolun işi 60,0 kJ, sabit sıcaklıkta 33,0 kJ.');
    expect(stageLabel(solve(SHOWN), false).replace(/\s/g, ' ')).toBe(
      'P-V diyagramında iki çivi: başlangıç 300 kPa, 0,10 m³; bitiş 100 kPa, 0,30 m³. Aradaki yolun altı 20,0 kJ iş gösteren karolarla dolu. Altta aynı karolar bir çubukta dizili. Değerler tabloda.',
    );
    const values = readoutRows(solve(SHOWN), false).map(({ value }) => value.replace(/\s/g, ' '));
    expect(values).toEqual(['20,0 kJ', '60,0 kJ', '33,0 kJ', '40,0 kJ', '300 kPa, 0,10 m³', '100 kPa, 0,30 m³']);
    expect(draw(SHOWN).texts.map(({ text }) => text)).toEqual([
      'P', 'V', '0', 'gaz', '1', '2', '300 kPa', '100 kPa', '0,10', '0,30 m³', '10 kJ', 'bu yolun işi W = 20,0 kJ', 'en üst yol 60,0 kJ', 'sabit sıcaklık 33,0 kJ',
    ]);
    // İlk karo bütün değilse adı yazılmaz.
    expect(draw({ ...SHOWN, v2: 0.19 }).texts.map(({ text }) => text)).not.toContain('10 kJ');
  });
});
