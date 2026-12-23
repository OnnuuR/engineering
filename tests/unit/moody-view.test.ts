import { describe, expect, it } from 'vitest';
import { computeLayout, eddies, layers, lensY, stones, type Layout } from '@/components/sims/moody/geometry';
import { collisions, placeLabels } from '@/components/sims/moody/labels';
import { drawScene } from '@/components/sims/moody/renderer';
import { stage } from '@/components/sims/moody/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/moody/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { EPS_RANGE, V_RANGE, moodySim, type MoodyParams } from '@/lib/sim/moody.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const WIDTHS = [262, 270, 288, 330, 358, 420, 519, 520, 560, 640, 760, 842, 900];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const oil = (v: number, eps: number): MoodyParams => ({ fluid: 'yag', v, eps });
const water = (v: number, eps: number): MoodyParams => ({ fluid: 'su', v, eps });
const solve = (p: MoodyParams) => moodySim.solve({ ...p });
const sceneOf = (p: MoodyParams, locked = false) => sceneState(p, solve(p), locked);
const steps = ({ min, max, step }: { min: number; max: number; step: number }, every = 1) =>
  Array.from({ length: Math.floor((max - min) / step / every + 1e-9) + 1 }, (_, i) => Math.round((min + i * every * step) * 1e6) / 1e6);
const gridOf = (everyV: number, everyEps: number): MoodyParams[] =>
  (['su', 'yag'] as const).flatMap((fluid) => steps(V_RANGE, everyV).flatMap((v) => steps(EPS_RANGE, everyEps).map((eps) => ({ fluid, v, eps }))));

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', border: '#333333', loss: '#777777', staticColor: '#0000ff', staticPale: '#ccddff', dynamic: '#ff8800', bad: '#ff0000',
} as Theme;
const CALM = withAlpha(THEME.staticColor, 0.34);

/** Diyagramdaki yer, ürünün işlevlerinden bağımsız: dört on katlık Re ekseni, 0,01-0,3 arası f ekseni. */
const at = ({ plot }: Layout, re: number, f: number) =>
  [plot.x + (plot.w * Math.log10(re / 100)) / 4, plot.y + plot.h * (1 - Math.log(f / 0.01) / Math.log(30))] as const;

function draw(p: MoodyParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const of = (kind: string, color: string) => shapes.filter((shape) => shape.kind === kind && shape.color === color);
  const [point] = of('fill', THEME.dynamic).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2] as const);
  return {
    l, shapes, point,
    texts: recording.texts.map(({ text }) => text.replace(/\s/g, ' ')),
    calm: of('fillRect', CALM), grey: of('fill', THEME.loss), bare: of('fill', THEME.bad),
    swirls: of('stroke', THEME.staticPale), curves: of('stroke', THEME.text), references: of('stroke', withAlpha(THEME.muted, 0.7)),
  };
}

describe('Moody görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, eğrilere, noktaya, büyütecin içindekilere ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    // Kilitli karenin yazıları durumdan bağımsızdır: bir durum yeter.
    for (const [p, locked] of [[oil(1, 0.045), true] as const, ...gridOf(7, 12).map((state) => [state, false] as const)]) {
      const s = sceneOf(p, locked);
      for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...p, locked }));
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('nokta diyagramın, çevrintiler pencerenin içindedir; çevrinti sakin tabakaya ve çakıla girmez: %i px', (width) => {
    const l = layoutAt(width);
    const { lens, plot } = l;
    const wrong: string[] = [];
    for (const p of gridOf(5, 4)) {
      const s = sceneOf(p);
      const [x, y] = at(l, s.re, s.f);
      if (x < plot.x + 5 || x > plot.x + plot.w - 5 || y < plot.y + 5 || y > plot.y + plot.h - 5) wrong.push(`nokta ${JSON.stringify(p)}`);
      const [swirls, pebbles] = [eddies(l, s.sublayer, s.eps), stones(l, s.eps)];
      if (swirls.length > 0 !== s.turbulent) wrong.push(`${swirls.length} çevrinti ${JSON.stringify(p)}`);
      for (const e of swirls) {
        if (e.x - e.r < lens.x || e.x + e.r > lens.x + lens.w || e.y - e.r < lens.y || e.y + e.r > lensY(l, s.sublayer)) wrong.push(`çevrinti ${JSON.stringify(p)}`);
        if (pebbles.some((stone) => Math.hypot(stone.x - e.x, stone.y - e.y) < stone.r + e.r)) wrong.push(`çevrinti çakılın üstünde ${JSON.stringify(p)}`);
      }
      for (const line of layers(l, s.eps)) for (const [, height] of line) if (height > lensY(l, s.eps)) wrong.push(`katman çakılın içinde ${JSON.stringify(p)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(plot.h).toBeGreaterThan(140);
    expect(plot.w).toBeGreaterThan(150);
  });
});

describe('Moody görünümü: çizim ve metin', () => {
  it('büyütecin ölçeği sabittir: telefonda 1 mm 400 piksel; çakılın tepesi ε, sakin tabakanın kenarı 5ν/u* yüksekliktedir', () => {
    for (const width of [262, 330, 358]) expect(layoutAt(width).scale).toBe(400);
    for (const p of [water(0.5, 0.05), water(1, 0.26), water(4, 0.3), water(2, 0.045), oil(1, 0.26), oil(4, 0.1)]) {
      const { l, calm, grey } = draw(p);
      const floor = l.lens.y + l.lens.h;
      expect(Math.min(...grey.map(({ points }) => Math.min(...points.map(([, y]) => y))))).toBeCloseTo(floor - p.eps * 400, 6);
      expect(calm).toHaveLength(1);
      expect(calm[0]!.bottom).toBeCloseTo(floor, 6);
      // Yağda sakin akış bütün penceredir; suda u* = V·√(f/8) ile elle.
      const thickness = p.fluid === 'yag' ? 0.5 : 5e-3 / (p.v * Math.sqrt((solve(p).f as number) / 8));
      expect(calm[0]!.bottom - calm[0]!.top).toBeCloseTo(thickness * 400, 6);
    }
  });

  it('pürüzün yalnızca sakin tabakadan taşan kısmı kırmızıdır; yağda en büyük çakıl bile taşmaz', () => {
    for (const p of [water(1, 0.26), water(4, 0.045), water(4, 0.3)]) {
      const { calm, bare } = draw(p);
      expect(bare.length).toBeGreaterThan(2);
      for (const shape of bare) expect(shape.bottom).toBeLessThanOrEqual(calm[0]!.top + 1e-6);
    }
    for (const v of [0.5, 4]) for (const eps of [0.045, 0.3]) expect(draw(oil(v, eps)).bare).toEqual([]);
    // Suda hız artınca tabaka incelir, aynı çakıl dışarı çıkar: 1 m/s'de örtülü, 4 m/s'de değil.
    const visible = (p: MoodyParams) => draw(p).bare.reduce((sum, { top, bottom }) => sum + Math.max(0, bottom - top), 0);
    expect(visible(water(1, 0.045))).toBe(0);
    expect(visible(water(4, 0.045))).toBeGreaterThan(20);
  });

  it('çevrinti yalnızca suda vardır; saat yönünde döner ve üstü akışla sağa gider', () => {
    expect(draw(oil(4, 0.3)).swirls).toEqual([]);
    const { swirls } = draw(water(1, 0.26));
    expect(swirls.length).toBeGreaterThan(4);
    for (const { points } of swirls) {
      const [cx, cy] = [points.at(-1)![0], (Math.min(...points.map(([, y]) => y)) + Math.max(...points.map(([, y]) => y))) / 2];
      const turns = points.slice(1).map(([x, y], i) => (points[i]![0] - cx) * (y - cy) - (points[i]![1] - cy) * (x - cx));
      expect(turns.filter((cross) => cross > 0).length / turns.length).toBeGreaterThan(0.9);
      const [before, last] = points.slice(-2) as [(typeof points)[0], (typeof points)[0]];
      expect(last[0]).toBeGreaterThan(before[0]);
      expect(last[1]).toBeCloseTo(Math.min(...points.map(([, y]) => y)), 6);
    }
  });

  it('ok uçları "akış →" yazısı gibi sağa bakar; laminer katmanlarda duvardan uzaklaştıkça öndedir', () => {
    for (const width of [330, 842])
      for (const p of [oil(1, 0.045), oil(1, 0.26), water(1, 0.26)]) {
        const { shapes, texts } = draw(p, width);
        expect(texts).toContain('akış →');
        const tips = shapes.filter(({ kind, color }) => kind === 'fill' && color === THEME.staticPale).map(({ points }) => {
          expect(points).toHaveLength(3);
          // Üçgenin tek köşesi sağdadır; öbür ikisi onun solunda, üstünde ve altında.
          const [tip, one, two] = [...points].sort((a, b) => b[0] - a[0]) as [(typeof points)[0], (typeof points)[0], (typeof points)[0]];
          expect(tip[0] - one[0]).toBeGreaterThan(3);
          expect(one[0]).toBeCloseTo(two[0], 6);
          expect((one[1] + two[1]) / 2).toBeCloseTo(tip[1], 6);
          return tip;
        });
        expect(tips.length).toBeGreaterThan(2);
        if (p.fluid === 'su') continue;
        // Duvarın dibi yavaş, yukarısı hızlı: her katmanın ucu altındakinden en az 10 piksel ileride.
        const upward = [...tips].sort((a, b) => b[1] - a[1]).map(([x]) => x);
        for (const [i, x] of upward.slice(1).entries()) expect(x).toBeGreaterThan(upward[i]! + 10);
      }
  });

  it('gösteri: çakıllar telefonda 86 piksel büyür, borunun eğrisi yükselir, nokta ve basınç farkı kımıldamaz', () => {
    for (const width of [262, 330, 358]) {
      const [before, after] = [draw(oil(1, 0.045), width), draw(oil(1, 0.26), width)];
      const top = ({ grey }: typeof before) => Math.min(...grey.map((shape) => shape.top));
      expect(top(before) - top(after)).toBeCloseTo(86, 6);
      expect(after.point).toEqual(before.point);
      for (const text of ['Laminer', 'Δp 11,5 kPa', 'Re 500', 'f 0,128', 'çevrinti yok']) for (const frame of [before, after]) expect(frame.texts).toContain(text);
      const end = ({ curves }: typeof before) => curves[1]!.points.at(-1)![1];
      expect(end(before) - end(after)).toBeGreaterThan(15);
    }
  });

  it('nokta modelin yerindedir; aynı hızda yağdan suya geçince taralı bölgenin üstünden sağa sıçrar', () => {
    for (const [width, leap] of [[262, 80], [330, 115], [842, 170]] as const) {
      const [thick, thin] = [draw(oil(1, 0.045), width), draw(water(1, 0.045), width)];
      for (const [frame, p] of [[thick, oil(1, 0.045)], [thin, water(1, 0.045)]] as const) {
        const { re, f } = solve(p) as { re: number; f: number };
        const [x, y] = at(frame.l, re, f);
        expect(frame.point![0]).toBeCloseTo(x, 6);
        expect(frame.point![1]).toBeCloseTo(y, 6);
      }
      expect(thin.point![0] - thick.point![0]).toBeGreaterThan(leap);
      const [from, to] = [at(thick.l, 2300, 0.1)[0], at(thick.l, 4000, 0.1)[0]];
      expect([thick.point![0] < from, thin.point![0] > to]).toEqual([true, true]);
    }
  });

  it('diyagram: 64/Re doğrusu iner ve 2300’de biter; borunun eğrisi 4000’de başlar, Re büyüdükçe yataylaşır; üç soluk eğri', () => {
    const { l, curves, references } = draw(water(2, 0.26));
    expect(curves).toHaveLength(2);
    const [line, own] = curves.map(({ points }) => points) as [[number, number][], [number, number][]];
    for (const [end, re] of [[line[0]!, 64 / 0.3], [line.at(-1)!, 2300]] as const) expect(end).toEqual(at(l, re, 64 / re).map((value) => expect.closeTo(value, 6)));
    expect(own[0]![0]).toBeCloseTo(at(l, 4000, 0.03)[0], 6);
    const slopes = own.slice(1).map(([x, y], i) => (y - own[i]![1]) / (x - own[i]![0]));
    for (const [i, slope] of slopes.entries()) {
      expect(slope).toBeGreaterThan(0);
      if (i > 0) expect(slope).toBeLessThan(slopes[i - 1]!);
    }
    expect(references).toHaveLength(3);
    // Sağ uçta yukarıdan aşağı: 0,005, 0,001, 0; yazıları kendi eğrilerinin ucundadır.
    const ends = references.map(({ points }) => points.at(-1)![1]);
    expect(ends).toEqual([...ends].sort((a, b) => b - a));
    const labels = placeLabels(l, sceneOf(water(2, 0.26)), dejavuMeasure).filter(({ id }) => /^k[\d.]/.test(id));
    expect(labels.map(({ text, y }) => [text, y])).toEqual(['0', '0,001', '0,005'].map((text, i) => [text, expect.closeTo(ends[i]!, 6)]));
  });

  it('kilitliyken akış, eğri, nokta ve değer yok; yalnızca duvar, çakıllar ve boş eksenler', () => {
    const { texts, shapes, point, calm, bare, swirls, curves, references } = draw(oil(1, 0.26), 330, true);
    expect(texts).toEqual(['mm', '0', '0,1', '0,2', '0,3', '0,4', 'boru duvarı', 'f', '0,01', '0,03', '0,1', '0,3', '10²', '10³', '10⁴', '10⁵', '10⁶', 'Re']);
    expect(point).toBeUndefined();
    expect([calm, bare, swirls, curves, references].map(({ length }) => length)).toEqual([0, 0, 0, 0, 0]);
    expect(shapes.some(({ color }) => color.includes(THEME.dynamic) || color.includes(THEME.staticColor))).toBe(false);
    const p = oil(1, 0.26);
    expect(readoutRows(solve(p), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(p, solve(p), true)).not.toMatch(/\d|laminer|çevrinti|sakin/);
    expect(summaryText(p, solve(p), true).replace(/\s/g, ' ')).toBe('Yağ 1,0 m/s, duvarın pürüzü 0,26 mm.');
  });

  it('özet her kontrolü söyler; tablo ve ekran okuyucu adı modelin değerleridir', () => {
    const plain = (text: string) => text.replace(/\s/g, ' ');
    const say = (p: MoodyParams) => plain(summaryText(p, solve(p), false));
    expect(say(oil(1, 0.26))).toBe('Yağ 1,0 m/s, duvarın pürüzü 0,26 mm: akış laminer, Re 500. Sürtünme katsayısı 0,128, basınç farkı 11,5 kPa.');
    expect(say(water(1, 0.26))).toBe('Su 1,0 m/s, duvarın pürüzü 0,26 mm: akış türbülanslı, Re 50.000. Sürtünme katsayısı 0,0325, basınç farkı 3,2 kPa.');
    expect(new Set([oil(1, 0.045), water(1, 0.045), water(1.1, 0.045), water(1, 0.05)].map(say)).size).toBe(4);
    const table = (p: MoodyParams) => readoutRows(solve(p), false).map(({ value }) => plain(value));
    expect(table(oil(1, 0.045))).toEqual(['500', 'laminer', 'tüm kesit', '0,0009', '0,128', '1,30 m', '11,5 kPa']);
    expect(table(water(2, 0.045))).toEqual(['100.000', 'türbülanslı', '0,048 mm', '0,0009', '0,0218', '0,89 m', '8,7 kPa']);
    expect(plain(stageLabel(water(2, 0.045), solve(water(2, 0.045)), false))).toContain('duvarda 0,048 mm kalınlığında sakin bir tabaka, üstünde çevrintiler var');
    expect(stageLabel(oil(1, 0.045), solve(oil(1, 0.045)), false)).toContain('64/Re doğrusunda');
  });
});
