import { describe, expect, it } from 'vitest';
import { MAX_FLUX, R_AXIS, chainSpans, computeLayout, profile, sectionSpans, tempY, type Layout } from '@/components/sims/thermalwall/geometry';
import { labelBox, sceneLabels } from '@/components/sims/thermalwall/labels';
import { drawScene } from '@/components/sims/thermalwall/renderer';
import { layerRows, readoutRows, stageLabel, steepest, summaryText } from '@/components/sims/thermalwall/text';
import { overlaps, withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { WALL_RANGES, thermalwallSim, type WallParams } from '@/lib/sim/thermalwall.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.thermalwall!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
const STATES: WallParams[] = grid(WALL_RANGES.brick).flatMap((brick) =>
  grid(WALL_RANGES.ins).flatMap((ins) => grid(WALL_RANGES.tout).flatMap((tout) => [10, 25, 40].map((hout) => ({ brick, ins, tout, hout })))),
);
const START: WallParams = { brick: 20, ins: 0, tout: -5, hout: 25 };
const solve = (patch: Partial<WallParams> = {}) => thermalwallSim.solve({ ...START, ...patch });
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
function draw(l: Layout, patch: Partial<WallParams>, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, solve(patch), locked, THEME);
  return recording;
}
const LAYERS = [THEME.staticColor, THEME.loss, THEME.elevation];

describe('ısıl direnç sahnesi', () => {
  it('sıcaklık çizgisi iner; aynı kalınlıkta düşüş yalıtımda tuğladakinin 20 katıdır (çizim kaydından)', () => {
    for (const width of WIDTHS) {
      const line = draw(layoutFor(width), { ins: 5 }).shapes.find((s) => s.kind === 'stroke' && s.color === THEME.mark)!;
      const p = line.points;
      expect(p).toHaveLength(7);
      const slope = (i: number) => (p[i + 1]![1] - p[i]![1]) / (p[i + 1]![0] - p[i]![0]);
      expect([slope(0), slope(5)]).toEqual([0, 0]);
      for (const i of [1, 2, 3, 4]) expect(slope(i)).toBeGreaterThan(0);
      // Eğim q/k: 0,7 / 0,035 = 20
      expect(slope(3) / slope(2)).toBeCloseTo(20, 6);
    }
  });

  it('zincirin parçaları çizimde dirençlerle orantılıdır; tuğla iki katına çıkınca filmler yerinde sayar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const bars = (patch: Partial<WallParams>) => draw(l, patch).shapes.filter((s) => s.kind === 'fillRect' && LAYERS.includes(s.color));
      const widths = (patch: Partial<WallParams>) => bars(patch).map((s) => s.right - s.left);
      const [a, b, c] = [widths(START), widths({ brick: 40 }), widths({ ins: 5 })];
      const perR = (width - 24) / R_AXIS;
      expect(a.map((w) => w / perR).map((r) => Number(r.toFixed(3)))).toEqual([0.125, 0.286, 0.04]);
      expect(b[1]! / a[1]!).toBeCloseTo(2, 9);
      expect([b[0], b[2]]).toEqual([expect.closeTo(a[0]!, 9), expect.closeTo(a[2]!, 9)]);
      expect(c.map((w) => w / perR).map((r) => Number(r.toFixed(3)))).toEqual([0.125, 0.286, 1.429, 0.04]);
      // Uç uca
      const chain = bars({ ins: 5 });
      chain.slice(1).forEach((s, i) => expect(s.left).toBeCloseTo(chain[i]!.right, 9));
      // En uzun zincir eksenin içinde kalır.
      const longest = chainSpans(l, solve({ brick: 40, ins: 5, hout: 10 })).at(-1)!;
      expect(longest.x + longest.w).toBeLessThanOrEqual(width - l.chain.x);
    }
  });

  it('her katman kendi rengindedir: içeriden dışarıya film, tuğla, yalıtım, film; kesitte ve zincirde aynı sıra', () => {
    const order = [THEME.staticColor, THEME.loss, THEME.elevation, THEME.staticColor];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const colors = (top: number) => draw(l, { ins: 5 }).shapes.filter((s) => s.kind === 'fillRect' && s.top === top).map((s) => s.color);
      expect(colors(l.chain.y)).toEqual(order);
      expect(colors(l.top)).toEqual(order.map((color, i) => withAlpha(color, i === 0 || i === 3 ? 0.16 : 0.34)));
    }
  });

  it('akı oku tek dikdörtgendir, duvarın iki yanına uzanır; kalınlığı akıyla orantılı, sıfırı fizikseldir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const body = (patch: Partial<WallParams>) => draw(l, patch).shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.dynamic);
      const height = (patch: Partial<WallParams>) => body(patch)[0]!.bottom - body(patch)[0]!.top;
      expect(body({})).toHaveLength(1);
      expect(body({})[0]!.left).toBeLessThan(l.wall - l.film);
      const last = sectionSpans(l, solve()).at(-1)!;
      expect(body({})[0]!.right).toBeGreaterThan(last.x + last.w);
      expect(height({ brick: 40 }) / height({})).toBeCloseTo(0.4507142857 / 0.7364285714, 6);
      expect(height({ tout: 10 }) / height({})).toBeCloseTo(10 / 25, 9);
      expect(l.perFlux * MAX_FLUX).toBeCloseTo(34, 9);
    }
    expect(Math.max(...STATES.map((s) => solve(s).flux as number))).toBeLessThanOrEqual(MAX_FLUX);
  });

  it('telefonda ana etki okunur: iki kat tuğla zinciri 390 px’te 1,6 katına (38 px), 5 cm yalıtım 4 katına uzatır', () => {
    const end = (patch: Partial<WallParams>) => {
      const last = chainSpans(layoutFor(332), solve(patch)).at(-1)!;
      return last.x + last.w - layoutFor(332).chain.x;
    };
    expect(end({ brick: 40 }) - end({})).toBeGreaterThan(38);
    expect(end({ brick: 40 }) / end({})).toBeGreaterThan(1.6);
    expect(end({ ins: 5 }) - end({})).toBeGreaterThan(150);
  });

  it('yazılar bütün ızgarada birbirine, sıcaklık çizgisine, oka ve zincire binmez, tuvalden taşmaz', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        for (const state of STATES) {
          // Yerleşimi değiştirmeyen ara değerler atlanır; uçlar ve hazır durumlar kalır.
          if (state.brick % 5 || state.ins % 1 || (state.tout % 5 && state.tout !== 9)) continue;
          const q = solve(state);
          const boxes = sceneLabels(l, q, false).map((label) => [label.id, labelBox(label, measure)] as const);
          const where = `${width} ${name} ${JSON.stringify(state)}`;
          const line = profile(l, q);
          boxes.forEach(([id, box], i) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
            const flowTop = l.arrowY - ((q.flux as number) * l.perFlux) / 2 - 6;
            if (box.bottom > flowTop && box.top < l.arrowY + (l.arrowY - flowTop)) failures.add(`${where}: ${id} okun üstünde`);
            if (box.bottom > l.chain.y && box.top < l.chain.y + l.chain.h) failures.add(`${where}: ${id} zincirin üstünde`);
            for (let s = 0; s < line.length - 1; s++) {
              const [[xa, ya], [xb, yb]] = [line[s]!, line[s + 1]!];
              for (let k = 0; k <= 20; k++) {
                const [x, y] = [xa + ((xb - xa) * k) / 20, ya + ((yb - ya) * k) / 20];
                if (x > box.left - 1 && x < box.right + 1 && y > box.top - 1.5 && y < box.bottom + 1.5) failures.add(`${where}: ${id} çizginin üstünde`);
              }
            }
          });
        }
      }
      expect(l.font).toBeGreaterThanOrEqual(12);
      expect(tempY(l, -15)).toBeLessThan(l.bottom - 15);
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken sıcaklık çizgisi, ok, zincir ve sonuç yazısı çizilmez', () => {
    const l = layoutFor(332);
    const solid = (locked: boolean) => draw(l, {}, locked).shapes.filter((s) => [THEME.mark, THEME.dynamic, ...LAYERS].includes(s.color));
    expect(solid(true)).toEqual([]);
    expect(solid(false).length).toBeGreaterThanOrEqual(7);
    const texts = (locked: boolean) => draw(l, {}, locked).texts.map(({ text }) => text.replace(/\s/g, ' '));
    expect(texts(true).filter((text) => /=|13,1/.test(text))).toEqual([]);
    expect(texts(false)).toEqual(expect.arrayContaining(['q = 55,5 W/m²', 'ΣR = 0,451', '13,1 °C']));
  });
});

describe('ısıl direnç metinleri', () => {
  it('tablolar: değerler elle hesaplananlardır, kilitliyken hepsi gizlidir', () => {
    const squash = (text: string) => text.replace(/\s/g, ' ');
    expect(readoutRows(solve(), false).map((row) => squash(row.value))).toEqual(['55,5 W/m²', '13,1 °C']);
    expect(layerRows(solve({ ins: 5 }), false).map((row) => [row.resistance, row.drop])).toEqual([
      ['0,125', '1,7'], ['0,286', '3,8'], ['1,429', '19,0'], ['0,040', '0,5'], ['1,879', '25,0'],
    ]);
    const hidden = [...readoutRows(solve(), true).map((row) => row.value), ...layerRows(solve(), true).flatMap((row) => [row.resistance, row.drop])];
    expect(new Set(hidden)).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const base = summaryText(solve(), false).replace(/\s/g, ' ');
    expect(base).toBe('Tuğla 20 cm, yalıtım 0,0 cm, dışarısı −5 °C, dış filmin katsayısı 25 W/(m²·K): ısı akısı 55,5 W/m², iç yüzey 13,1 °C; sıcaklık en çok tuğlada düşüyor.');
    for (const patch of [{ brick: 21 }, { ins: 0.5 }, { tout: -4 }, { hout: 30 }]) expect(summaryText(solve(patch), false).replace(/\s/g, ' ')).not.toBe(base);
    expect(summaryText(solve(), true)).not.toMatch(/akısı|yüzey|düşüyor/);
    expect(stageLabel(solve(), true)).not.toMatch(/akı|düşer/);
    expect([solve({ ins: 5 }), solve({ ins: 1 }), solve({ brick: 40 })].map(steepest)).toEqual(['yalıtımda', 'tuğlada ve yalıtımda', 'tuğlada']);
  });
});
