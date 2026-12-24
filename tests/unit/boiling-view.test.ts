import { describe, expect, it } from 'vitest';
import { computeLayout, coverage, filmHeight, place, vapourOf } from '@/components/sims/boiling/geometry';
import { collisions, placeLabels } from '@/components/sims/boiling/labels';
import { drawScene } from '@/components/sims/boiling/renderer';
import { stage } from '@/components/sims/boiling/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText, warning } from '@/components/sims/boiling/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { LEIDENFROST, PEAK, Q_MAX, Q_MIN, atExcess } from '@/lib/physics/boiling';
import { boilingSim, type BoilingParams } from '@/lib/sim/boiling.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const WIDTHS = [262, 270, 288, 330, 358, 420, 519, 520, 560, 640, 760, 860];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const temp = (dt: number): BoilingParams => ({ mode: 'sicaklik', dt, q: 100, film: false });
const power = (q: number, film = false): BoilingParams => ({ mode: 'guc', dt: 50, q, film });
const solve = (p: BoilingParams) => boilingSim.solve({ ...p });
const sceneOf = (p: BoilingParams, locked = false) => sceneState(p, solve(p), locked);
const grid: BoilingParams[] = [];
for (let dt = 1; dt <= 250; dt += dt < 90 ? 1 : 10) grid.push(temp(dt));
for (let q = 10; q <= 1500; q += 10) grid.push(power(q), ...(q >= 20 && q < 1260 ? [power(q, true)] : []));

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', staticDeep: '#000088', staticPale: '#ccddff', dynamic: '#ff8800', bad: '#ff0000',
} as Theme;
function draw(p: BoilingParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const texts = recording.texts.map((entry) => entry.text.replace(/\s/g, ' '));
  const { shapes } = recording;
  const arrows = shapes.filter(({ kind, points, color }) => kind === 'fill' && points.length === 3 && color === THEME.bad).map(({ points: [tip, base] }) => ({ tip: tip!, way: tip![0] > base![0] ? 'sağ' : 'sol' }));
  const shafts = shapes.filter(({ kind, color }) => kind === 'stroke' && color === THEME.bad);
  const point = shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.dynamic && points.length === 2).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2]);
  return { l, texts, shapes, arrows, shafts, point };
}

describe('kaynama görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, eğriye, suya, çalışma noktasına ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const p of grid)
        for (const locked of [false, true]) {
          const s = sceneOf(p, locked);
          for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...p, locked }));
        }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('eğri, sıçrama okları ve bütün noktalar grafiğin, kabarcıklar suyun içindedir: %i px', (width) => {
    const l = layoutAt(width);
    const { plot, water } = l;
    const outside: string[] = [];
    for (const p of grid) {
      const s = sceneOf(p);
      const [x, y] = place(l, s.excess, s.flux);
      if (x < plot.x || x > plot.x + plot.w || y < plot.y || y > plot.y + plot.h) outside.push(`nokta ${JSON.stringify(p)}`);
      for (const b of vapourOf(l, s.excess, s.flux * 1000, s.regime).bubbles)
        if (b.x - b.r < water.x || b.x + b.r > water.x + water.w || b.y - b.r < water.y || b.y + b.r > water.y + water.h + 0.1) outside.push(`kabarcık ${JSON.stringify(p)}`);
    }
    expect(outside).toEqual([]);
    expect(plot.h).toBeGreaterThan(120);
    expect(water.h).toBeGreaterThan(70);
  });
});

describe('kaynama görünümü: çizim ve metin', () => {
  it('güç kipinde iki sıçrama oku: tepeden sağa, film koluna; en düşük akıdan sola, çekirdekli kola', () => {
    for (const p of [power(100), power(1300), power(300, true)]) {
      const { l, arrows, shafts } = draw(p);
      expect(arrows.map(({ way }) => way)).toEqual(['sağ', 'sol']);
      const [peak, low] = [place(l, PEAK, Q_MAX / 1000), place(l, LEIDENFROST, Q_MIN / 1000)];
      expect(shafts.map(({ points }) => points[0])).toEqual([peak, low].map(([x, y]) => [expect.closeTo(x, 6), expect.closeTo(y, 6)]));
      // Oklar yataydır (akı değişmez) ve uçları eğrinin öbür kolundadır.
      for (const [i, regime, flux] of [[0, 'film', Q_MAX], [1, 'nucleate', Q_MIN]] as const) {
        const { tip } = arrows[i]!;
        expect(tip[1]).toBeCloseTo(shafts[i]!.points[0]![1], 6);
        const excess = 3000 ** ((tip[0] - l.plot.x) / l.plot.w);
        expect(atExcess(excess).regime).toBe(regime);
        expect(atExcess(excess).flux / flux).toBeCloseTo(1, 4);
      }
    }
    expect(draw(temp(50)).arrows).toEqual([]);
  });

  it('gösteri noktayı telefonda en az 40 piksel sağa taşır; tepe ile dip arası en az 60 piksel', () => {
    for (const [width, moved, deep] of [[358, 40, 60], [288, 34, 60]] as const) {
      const [[a], [b], l] = [draw(temp(50), width).point, draw(temp(200), width).point, layoutAt(width)];
      expect(b![0]! - a![0]!).toBeGreaterThan(moved);
      expect(b![1]!).toBeGreaterThan(a![1]!);
      expect(place(l, LEIDENFROST, Q_MIN / 1000)[1] - place(l, PEAK, Q_MAX / 1000)[1]).toBeGreaterThan(deep);
    }
  });

  it('buhar: çekirdekli kolda akıyla çoğalır, geçişte yüzeyi parça parça, filmde kesintisiz örter', () => {
    const l = layoutAt(330);
    const of = (dt: number) => vapourOf(l, dt, atExcess(dt).flux, atExcess(dt).regime);
    const covered = (dt: number) => of(dt).patches.reduce((sum, { from, to }) => sum + to - from, 0) / l.water.w;
    expect(of(2)).toEqual({ bubbles: [], patches: [] });
    const counts = [4, 8, 12, 16, 20].map((dt) => of(dt).bubbles.length);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBeLessThan(8);
    expect(counts.at(-1)).toBeGreaterThan(60);
    for (let dt = 1; dt <= 20; dt++) expect(of(dt).patches).toEqual([]);
    for (let dt = 22; dt < 77; dt++) expect(covered(dt)).toBeGreaterThan(covered(dt - 1));
    expect(covered(22)).toBeLessThan(0.1);
    for (const dt of [78, 200, 250]) expect(of(dt).patches).toEqual([{ from: l.water.x, to: l.water.x + l.water.w, height: filmHeight(l) }]);
    expect(coverage(LEIDENFROST - 1e-9, 'transition')).toBeCloseTo(1, 6);
  });

  it('geçiş bölümü kesikli çizilir, öbür kollar dolu', () => {
    const curve = draw(temp(50)).shapes.filter(({ kind, color }) => kind === 'stroke' && color === THEME.text);
    expect(curve.map(({ points, dash }) => [points.length, dash.length > 0])).toEqual([[2, true], [14, false], [41, false]]);
  });

  it('kilitliyken eğri, kabarcık, nokta ve değer yok', () => {
    const { texts, shapes, point } = draw(temp(200), 330, true);
    expect(texts).toEqual(['su 100 °C', '1', '10', '100', '1000', '1', '10', '100', '1000', 'q (kW/m²)', 'ΔT_e (°C)']);
    expect(point).toEqual([]);
    expect(shapes.some(({ color }) => [THEME.text, THEME.dynamic, THEME.bad, THEME.staticPale].includes(color))).toBe(false);
    expect(readoutRows(temp(200), solve(temp(200)), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(temp(200), solve(temp(200)), true)).not.toMatch(/\d|film|buhar/);
    expect(summaryText(temp(200), solve(temp(200)), true)).not.toMatch(/\d|film/);
    expect(warning(solve(power(1300)), true)).toBeNull();
  });

  it('özet, tablo ve uyarı', () => {
    const plain = (text: string) => text.replace(/\s/g, ' ');
    expect(plain(summaryText(temp(200), solve(temp(200)), false))).toBe('Yüzey 300 °C, ısı akısı 43 kW/m²: film kaynaması.');
    expect(plain(summaryText(power(300), solve(power(300)), false))).toBe('Yüzey 113 °C, ısı akısı 300 kW/m²: çekirdekli kaynama.');
    expect(plain(summaryText(power(1300), solve(power(1300)), false))).toMatch(/film kaynaması\. Bakır bu sıcaklıkta erir\.$/);
    expect(readoutRows(temp(200), solve(temp(200)), false).map(({ value }) => plain(value))).toEqual(['film kaynaması', '43 kW/m²', '300 °C', '100 °C', '200 °C', '1261 kW/m²', '19 kW/m²']);
    for (const p of grid) expect(warning(solve(p), false) !== null).toBe((solve(p).surface as number) > 1085);
    expect(stageLabel(power(100), solve(power(100)), false)).toContain('İki yatay ok');
  });
});
