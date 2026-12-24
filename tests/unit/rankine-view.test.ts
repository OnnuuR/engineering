import { describe, expect, it } from 'vitest';
import { barLength, computeLayout, entropyX, tempY } from '@/components/sims/rankine/geometry';
import { collisions, placeLabels } from '@/components/sims/rankine/labels';
import { drawScene } from '@/components/sims/rankine/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/rankine/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { rankineSim, type RankineParams } from '@/lib/sim/rankine.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGES.rankine!, width));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const solve = (p: RankineParams) => rankineSim.solve({ ...p });
const sceneOf = (p: RankineParams, locked = false) => sceneState(p, solve(p), locked);
const SHOWN: RankineParams = { pb: 3, t3: 350, pk: 10 };
const grid: RankineParams[] = [];
for (const pb of [3, 5, 8, 11, 14]) for (let t3 = 350; t3 <= 550; t3 += 40) for (const pk of [5, 10, 25, 50, 75]) grid.push({ pb, t3, pk });

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', loss: '#888888', bad: '#ff0000',
} as Theme;
const [IN, OUT, WORK] = ['#ff8800', '#0000ff', '#00ff00'];
function draw(p: RankineParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const texts = recording.texts.map((entry) => ({ ...entry, text: entry.text.replace(/\s/g, ' ') }));
  /** Enerji okları: yedi köşeli dolu şekil; ucu ilk köşedir. */
  const flows = recording.shapes
    .filter(({ kind, points }) => kind === 'fill' && points.length === 7)
    .map(({ points, color }) => ({ color, tip: points[0]!, thick: points[5]![1] - points[2]![1], tail: points[3]![0] }));
  const heads = recording.shapes
    .filter(({ kind, points }) => kind === 'fill' && points.length === 3)
    .map(({ points: [tip, a, b], color }) => {
      const [dx, dy] = [tip![0] - (a![0] + b![0]) / 2, tip![1] - (a![1] + b![1]) / 2];
      return { x: tip![0], y: tip![1], color, way: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'sağ' : 'sol') : dy > 0 ? 'aşağı' : 'yukarı' };
    });
  return { l, texts, shapes: recording.shapes, flows, heads };
}

describe('Rankine görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, eğrilere, şemaya, oklara, çubuklara ve kenara binmez: %i px', (width) => {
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

  it.each(WIDTHS)('çizilen yazılar, satırın altına taşan alt simgeleriyle birlikte de binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const p of grid) {
      const s = sceneOf(p);
      const { ctx, recording } = recordingCanvas();
      const labels = drawScene(ctx, l, s, THEME);
      expect(recording.texts).toHaveLength(labels.length);
      for (const hit of collisions(l, s, recording.texts.map((box, i) => ({ id: labels[i]!.id, box })))) found.set(hit, JSON.stringify(p));
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('şemanın dört elemanı ve okları tuvalin içindedir, adları kutuya sığar: %i px', (width) => {
    const l = layoutAt(width);
    const boxes = Object.entries(l.scheme.boxes);
    for (const [name, box] of boxes) {
      expect(wideSpacingMeasure(name, l.font, 400)).toBeLessThanOrEqual(box.w);
      expect(box.x - l.scheme.arrow).toBeGreaterThanOrEqual(0);
      expect(box.y + box.h).toBeLessThan(l.bars.y - 20);
    }
    expect(l.scheme.arrow).toBeGreaterThanOrEqual(24);
    expect(l.scheme.boxes.türbin.x - l.scheme.boxes.kazan.x - l.scheme.boxes.kazan.w).toBeGreaterThanOrEqual(20);
  });
});

describe('Rankine görünümü: çizim ve metin', () => {
  it('okların kalınlığı enerjiyle orantılı, ölçek her durumda aynı; pompanınki bir piksellik kıl', () => {
    const ratios: number[] = [];
    for (const p of [SHOWN, { pb: 3, t3: 350, pk: 75 }, { pb: 14, t3: 550, pk: 5 }, { pb: 14, t3: 350, pk: 75 }]) {
      const q = solve(p) as Record<string, number>;
      const { flows, l } = draw(p);
      expect(flows.map(({ color }) => color)).toEqual([IN, WORK, WORK, OUT]);
      const [qin, wt, wp, qout] = flows as [(typeof flows)[0], (typeof flows)[0], (typeof flows)[0], (typeof flows)[0]];
      ratios.push(qin.thick / q.qin!, wt.thick / q.wt!, qout.thick / q.qout!);
      expect(wp.thick).toBe(1);
      expect(wt.thick).toBeGreaterThan(8);
      expect(qin.thick).toBeLessThan(l.scheme.boxes.kazan.h);
      // Isı kazana ve iş pompaya girer; iş türbinden, ısı kondenserden çıkar.
      const { kazan, türbin, kondenser, pompa } = l.scheme.boxes;
      expect(qin.tip[0]).toBeCloseTo(kazan.x - 1, 6);
      expect(wp.tip[0]).toBeCloseTo(pompa.x - 1, 6);
      expect(wt.tail).toBeCloseTo(türbin.x + türbin.w + 1, 6);
      expect(qout.tail).toBeCloseTo(kondenser.x + kondenser.w + 1, 6);
      for (const flow of flows) expect(flow.tip[0]).toBeGreaterThan(flow.tail);
    }
    for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0]!, 9);
  });

  it('çevrim saat yönünde döner: kaynama sağa, türbin aşağı, kondenser sola; şemada pompa, kazan, türbin, kondenser', () => {
    for (const p of [SHOWN, { pb: 14, t3: 350, pk: 75 }]) {
      const { heads, l } = draw(p);
      const plot = heads.filter(({ y }) => y < l.plot.y + l.plot.h);
      expect(plot.map(({ color, way }) => [color, way])).toEqual([[IN, 'sağ'], [WORK, 'aşağı'], [OUT, 'sol']]);
      // Türbin dikey çizgidir (izentropik); 4, 3'ün tam altındadır.
      expect(plot[1]!.x).toBeCloseTo(entropyX(l, sceneOf(p).s3), 6);
      const { kazan, türbin, kondenser, pompa } = l.scheme.boxes;
      const pipes = heads.filter(({ y }) => y > l.plot.y + l.plot.h);
      expect(pipes.map(({ way }) => way)).toEqual(['yukarı', 'sağ', 'aşağı', 'sol']);
      expect(pipes.map(({ x, y }) => [x, y])).toEqual([
        [kazan.x + kazan.w / 2, kazan.y + kazan.h], [türbin.x, türbin.y + türbin.h / 2], [kondenser.x + kondenser.w / 2, kondenser.y], [pompa.x + pompa.w, pompa.y + pompa.h / 2],
      ]);
    }
  });

  it('gösteri kondenser çizgisini indirir, 4\'ü sola değil aynı düşeyde tutar; iki verim çubuğu aynı ölçekte', () => {
    const l = layoutAt(330);
    const [warm, cold] = [sceneOf({ ...SHOWN, pk: 75 }), sceneOf(SHOWN)];
    expect(tempY(l, cold.tk) - tempY(l, warm.tk)).toBeGreaterThan(12);
    expect(warm.s3).toBe(cold.s3);
    expect(barLength(l, cold.efficiency) - barLength(l, warm.efficiency)).toBeGreaterThan(20);
    for (const p of grid) {
      const s = sceneOf(p);
      expect(barLength(l, s.carnot)).toBeLessThanOrEqual(l.bars.w);
      expect(barLength(l, s.efficiency)).toBeLessThan(barLength(l, s.carnot));
    }
    const bars = draw(SHOWN).shapes.filter(({ kind, top }) => kind === 'fillRect' && top >= l.bars.y);
    expect(bars.map(({ left }) => left)).toEqual([l.bars.x, l.bars.x]);
    expect((bars[0]!.right - bars[0]!.left) / (bars[1]!.right - bars[1]!.left)).toBeCloseTo(cold.efficiency / cold.carnot, 9);
  });

  it('kuruluk 0,90\'ın altında kırmızı yazılır ve tabloda uyarır, üstünde uyarı kalkar', () => {
    const shown = (p: RankineParams) => draw(p).texts.find(({ text }) => text.startsWith('x₄'))!;
    expect(shown(SHOWN)).toMatchObject({ text: 'x₄ 0,81', color: '#ff0000' });
    expect(shown({ pb: 3, t3: 550, pk: 10 })).toMatchObject({ text: 'x₄ 0,90', color: '#ffffff' });
    for (const p of grid) {
      const value = readoutRows(solve(p), false).find(({ id }) => id === 'x4')!.value;
      expect(value.includes('aşınır')).toBe(Number(value.slice(0, 4).replace(',', '.')) < 0.9);
    }
  });

  it('kilitliyken çevrim, enerji oku, çubuk ve değer yok', () => {
    const { texts, flows, shapes } = draw(SHOWN, 330, true);
    expect(texts.map(({ text }) => text)).toEqual(['T', '0 °C', 's', 'kazan', 'türbin', 'kondenser', 'pompa', '3', '1', '2', '4']);
    expect(flows).toEqual([]);
    expect(shapes.some(({ color }) => [IN, OUT, WORK].includes(color))).toBe(false);
    expect(readoutRows(solve(SHOWN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(solve(SHOWN), true)).not.toMatch(/\d|ince/);
    expect(summaryText(solve(SHOWN), true)).not.toMatch(/verim|%|kuruluk/);
  });

  it('özet her kontrolle değişir; tablo değerleri', () => {
    const said = (p: RankineParams) => summaryText(solve(p), false).replace(/\s/g, ' ');
    for (const change of [{ pb: 4 }, { t3: 360 }, { pk: 15 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN)).toBe('Kazan 3 MPa, türbin girişi 350 °C, kondenser 10 kPa: Rankine verimi %33,4, Carnot verimi %48,8. Türbin çıkışının kuruluk derecesi 0,81; su damlaları kanatları aşındırır.');
    expect(readoutRows(solve(SHOWN), false).map(({ value }) => value.replace(/\s/g, ' '))).toEqual([
      '%33,4', '%48,8', '0,81 (kanat aşınır)', '980 kJ/kg', '3,0 kJ/kg', '2921 kJ/kg', '1944 kJ/kg', '206 °C', '46 °C',
    ]);
  });
});
