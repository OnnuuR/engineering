import { describe, expect, it } from 'vitest';
import { areas, barLength, computeLayout, pistonY, tempY } from '@/components/sims/carnot/geometry';
import { collisions, placeLabels } from '@/components/sims/carnot/labels';
import { drawScene } from '@/components/sims/carnot/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/carnot/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { cycleAt, type Step } from '@/lib/physics/carnot';
import { carnotSim, type CarnotParams } from '@/lib/sim/carnot.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGES.carnot!, width));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const STEPS: Step[] = [0, 1, 2, 3];
const solve = (p: CarnotParams) => carnotSim.solve({ ...p });
const sceneOf = (p: CarnotParams, l: { compact: boolean }, step: Step = 0, locked = false) => sceneState(p, solve(p), step, locked, l.compact);
const SHOWN: CarnotParams = { th: 600, tl: 300, qh: 1000 };
const grid: CarnotParams[] = [];
for (let th = 550; th <= 1000; th += 50) for (let tl = 200; tl <= 450; tl += 50) for (let qh = 600; qh <= 1200; qh += 200) grid.push({ th, tl, qh });

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', surface: '#111111', staticColor: '#0000ff', staticDeep: '#000088', staticPale: '#ddddff', dynamic: '#ff8800', elevation: '#00ff00',
} as Theme;
function draw(p: CarnotParams, progress = 0.5, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  const state = cycleAt(p, progress);
  drawScene(ctx, l, sceneOf(p, l, state.step, locked), state, THEME);
  return { l, state, texts: recording.texts.map(({ text }) => text.replace(/\s/g, ' ')), shapes: recording.shapes };
}
/** Doldurulmuş dikdörtgenin çizimdeki alanı; `color`, saydamlığıyla. */
const areaOf = (shapes: ReturnType<typeof draw>['shapes'], color: string) => {
  const found = shapes.filter((shape) => shape.kind === 'fillRect' && shape.color === color);
  expect(found, color).toHaveLength(1);
  const [r] = found;
  return { ...r!, area: (r!.right - r!.left) * (r!.bottom - r!.top) };
};
const WORK = 'rgb(0 255 0 / 0.4)';
const REJECTED = 'rgb(0 0 255 / 0.4)';

describe('Carnot görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, çevrimin çizgilerine, çubuklara, silindire ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const p of grid)
        for (const step of STEPS)
          for (const locked of [false, true]) {
            const s = sceneOf(p, l, step, locked);
            for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...p, step, locked }));
          }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('çizilen yazılar, satırın altına taşan alt simgeleriyle birlikte de binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const p of grid)
      for (const step of STEPS) {
        const s = sceneOf(p, l, step);
        const { ctx, recording } = recordingCanvas();
        const labels = drawScene(ctx, l, s, cycleAt(p, step + 0.5), THEME);
        expect(recording.texts).toHaveLength(labels.length);
        for (const hit of collisions(l, s, recording.texts.map((box, i) => ({ id: labels[i]!.id, box })))) found.set(hit, JSON.stringify({ ...p, step }));
      }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('piston modelin hacmini izler: 3. köşede tam strok, 1. köşede en kısa', () => {
    const l = layoutAt(640);
    const height = (corner: number) => l.cylinder.base - pistonY(l, cycleAt(SHOWN, corner));
    expect(height(2)).toBeCloseTo(l.cylinder.stroke, 9);
    // V₂/V₁ = e^(1,667/2,4) = 2,003; V₃/V₂ = 2^1,5 = 2,828.
    expect(height(1) / height(0)).toBeCloseTo(2.003, 3);
    expect(height(2) / height(1)).toBeCloseTo(2.828, 3);
  });
});

describe('Carnot görünümü: çizim ve metin', () => {
  it('çizilen alanlar enerjidir: eksen 0 K\'den başlar, iki alanın oranı W/Q_L, ölçek her durumda aynı', () => {
    const base = draw(SHOWN);
    const perKilojoule = areaOf(base.shapes, WORK).area / 500;
    for (const p of [SHOWN, { th: 1000, tl: 200, qh: 600 }, { th: 550, tl: 450, qh: 1200 }, { th: 830, tl: 300, qh: 1000 }]) {
      const { shapes, l } = draw(p);
      const [work, rejected] = [areaOf(shapes, WORK), areaOf(shapes, REJECTED)];
      // Beklenen enerji elle: Q_L = Q_H·T_L/T_H.
      const ql = (p.qh * p.tl) / p.th;
      expect(rejected.area / perKilojoule).toBeCloseTo(ql, 6);
      expect(work.area / perKilojoule).toBeCloseTo(p.qh - ql, 6);
      // Şerit 0 K çizgisine oturur, işin alanı tam üstündedir.
      expect(rejected.bottom).toBeCloseTo(l.plot.y + l.plot.h, 9);
      expect(work.bottom).toBeCloseTo(rejected.top, 9);
      expect((rejected.bottom - tempY(l, p.th)) / (rejected.bottom - rejected.top)).toBeCloseTo(p.th / p.tl, 9);
    }
  });

  it('çubuklar aynı ölçekte: iş ile atılan ısı uç uca alınan ısı kadar', () => {
    const { shapes } = draw({ th: 830, tl: 300, qh: 1000 });
    const bar = (color: string) => shapes.filter((shape) => shape.kind === 'fillRect' && shape.color === color).at(-1)!;
    const [qh, w, ql] = [bar('#ff8800'), bar('#00ff00'), bar('#0000ff')];
    expect(ql.right).toBeCloseTo(qh.right, 9);
    expect(ql.left).toBeCloseTo(w.right, 9);
    expect((w.right - w.left) / (qh.right - qh.left)).toBeCloseTo(1 - 300 / 830, 9);
  });

  it('telefonda ana etki: gösteri atılan ısı çubuğunu en az 60, 320 px\'te 45 piksel kısaltır; şerit 25 pikselden çok iner', () => {
    for (const [width, least] of [[330, 60], [262, 45]] as const) {
      const l = layoutAt(width);
      const [from, to] = [450, 300].map((tl) => ({ ...SHOWN, tl, ds: 1000 / 600 }));
      expect(barLength(l, 750) - barLength(l, 500)).toBeGreaterThanOrEqual(least);
      expect(areas(l, from!).rejected.h - areas(l, to!).rejected.h).toBeGreaterThan(25);
    }
  });

  it('her adımda blok ve yazı doğru: sıcak kaynak, yalıtım, soğuk kaynak, yalıtım', () => {
    const said = STEPS.map((step) => draw(SHOWN, step + 0.5).texts);
    expect(said.map((texts) => texts.find((text) => /kaynak|yalıtım/.test(text)))).toEqual(['sıcak kaynak', 'yalıtım', 'soğuk kaynak', 'yalıtım']);
    expect(said.map((texts) => texts.find((text) => /genişleme|sıkışma/.test(text)))).toEqual(['genişleme', 'genişleme', 'sıkışma', 'sıkışma']);
    expect(said.map((texts) => texts.find((text) => /girer|çıkar|geçmez/.test(text)))).toEqual(['Q_H girer', 'ısı geçmez', 'Q_L çıkar', 'ısı geçmez']);
    // Durum noktası adımın ortasında kenarın ortasındadır: üst, sağ, alt, sol.
    const dots = STEPS.map((step) => {
      const { shapes, l } = draw(SHOWN, step + 0.5);
      const dot = shapes.filter((shape) => shape.kind === 'fill' && shape.color === '#ffffff').at(-1)!;
      return [Math.round((dot.left + dot.right) / 2 - l.plot.left), Math.round(l.plot.y + l.plot.h - (dot.top + dot.bottom) / 2)];
    });
    const { l } = draw(SHOWN);
    const [dx, k] = [(1000 / 600) * l.plot.sx, l.plot.h / 1000];
    expect(dots).toEqual([[Math.round(dx / 2), Math.round(600 * k)], [Math.round(dx), Math.round(450 * k)], [Math.round(dx / 2), Math.round(300 * k)], [0, Math.round(450 * k)]]);
  });

  it('oklar çevrimin ve ısının yönünü gösterir: 1-2 sağa, 2-3 aşağı, 3-4 sola, 4-1 yukarı; ısı 1-2\'de gaza, 3-4\'te kaynağa', () => {
    /** Dolu üçgenler: ucu ilk köşedir, yön tabanın ortasından uca bakar. */
    const arrows = (step: Step) => {
      const { shapes, l } = draw(SHOWN, step + 0.5);
      const heads = shapes.filter(({ kind, points }) => kind === 'fill' && points.length === 3).map(({ points: [tip, a, b], color }) => {
        const [dx, dy] = [tip![0] - (a![0] + b![0]) / 2, tip![1] - (a![1] + b![1]) / 2];
        expect(Math.min(Math.abs(dx), Math.abs(dy))).toBeLessThan(1e-9);
        return { x: tip![0], y: tip![1], color, way: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'sağ' : 'sol') : dy > 0 ? 'aşağı' : 'yukarı' };
      });
      const inPlot = ({ x, y }: { x: number; y: number }) => Math.abs(x - l.cylinder.cx) > l.cylinder.half || y > l.cylinder.base + 10;
      return { l, edges: heads.filter(inPlot), heat: heads.filter((h) => !inPlot(h)) };
    };
    for (const step of STEPS) {
      const { l, edges } = arrows(step);
      const [x1, x2] = [l.plot.left, l.plot.left + (1000 / 600) * l.plot.sx];
      const on = (hit: (e: (typeof edges)[number]) => boolean) => edges.filter(hit).map(({ way }) => way);
      const flat = (t: number) => on((e) => Math.abs(e.y - tempY(l, t)) < 0.01);
      const upright = (x: number) => on((e) => Math.abs(e.x - x) < 0.01);
      expect(edges).toHaveLength(4);
      expect([flat(600), upright(x2), flat(300), upright(x1)]).toEqual([['sağ'], ['aşağı'], ['sol'], ['yukarı']]);
    }
    const heat = STEPS.map((step) => arrows(step).heat.filter(({ color }) => color !== THEME.text).map(({ color, way }) => `${color} ${way}`));
    expect(heat).toEqual([['#ff8800 yukarı', '#ff8800 yukarı'], [], ['#ddddff aşağı', '#ddddff aşağı'], []]);
    // Okun koyu/açık çevresi de aynı yöne bakar.
    for (const step of STEPS) expect(new Set(arrows(step).heat.map(({ way }) => way)).size).toBe(step % 2 === 0 ? 1 : 0);
  });

  it('kilitliyken dikdörtgen, çubuk ve değer yok', () => {
    const { texts, shapes } = draw(SHOWN, 0.5, 330, true);
    expect(texts).toEqual(['T', '0', 'S', 'sıcak kaynak']);
    expect(shapes.some((shape) => [WORK, REJECTED, '#00ff00', '#0000ff'].includes(shape.color))).toBe(false);
    expect(readoutRows(solve(SHOWN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(solve(SHOWN), true)).not.toMatch(/\d/);
    expect(summaryText(solve(SHOWN), true)).not.toMatch(/iş |verim|%/);
  });

  it('özet her kontrolle değişir; tablo kelvinin yanında °C yazar', () => {
    const said = (p: CarnotParams) => summaryText(solve(p), false);
    for (const change of [{ th: 610 }, { tl: 310 }, { qh: 900 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN).replace(/\s/g, ' ')).toBe('Sıcak kaynak 600 K, soğuk kaynak 300 K, alınan ısı 1000 kJ: iş 500 kJ, atılan ısı 500 kJ, Carnot verimi %50.');
    expect(readoutRows(solve(SHOWN), false).map(({ value }) => value.replace(/\s/g, ' '))).toEqual(['%50', '500 kJ', '500 kJ', '1000 kJ', '600 K (327 °C)', '300 K (27 °C)', '1,67 kJ/K']);
  });
});
