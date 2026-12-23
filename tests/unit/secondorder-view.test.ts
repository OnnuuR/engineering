import { describe, expect, it } from 'vitest';
import { computeLayout, heightY, timeX, type Layout } from '@/components/sims/secondorder/geometry';
import { placeLabels } from '@/components/sims/secondorder/labels';
import { drawScene } from '@/components/sims/secondorder/renderer';
import { readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/secondorder/text';
import { BACKDROP, overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { SecondOrder } from '@/lib/physics/secondorder';
import { secondorderSim } from '@/lib/sim/secondorder.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.secondorder!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const GHOST = 'rgb(232 237 247 / 0.45)';
const CAP = 'rgb(255 123 123 / 0.35)';
const at = (omega: number, zeta: number): SecondOrder => ({ omega, zeta });
const solve = (p: SecondOrder) => secondorderSim.solve({ ...p });
const squash = (text: string) => text.replace(/\s/g, ' ');

function draw(l: Layout, p: SecondOrder, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneState(p, solve(p), locked), THEME);
  return recording;
}
const colored = (shapes: DrawnShape[], color: string, kind: DrawnShape['kind']) => shapes.filter((shape) => shape.color === color && shape.kind === kind);
/** Çizim kaydından: iz en kalın beyaz çizgi, soluk iz, aşım çubuğu, bayrağın direği, kırmızı parçalar ve ip */
const trace = (shapes: DrawnShape[]) => colored(shapes, THEME.text, 'stroke').find((shape) => shape.lineWidth === 3)!.points;
const ghost = (shapes: DrawnShape[]) => colored(shapes, GHOST, 'stroke')[0];
const bar = (shapes: DrawnShape[]) => colored(shapes, THEME.mark, 'stroke').find((shape) => shape.lineWidth === 3);
const pole = (shapes: DrawnShape[]) => colored(shapes, THEME.dynamic, 'stroke')[0];
const caps = (shapes: DrawnShape[]) => colored(shapes, THEME.bad, 'stroke').filter((shape) => shape.lineWidth === 3.5);
const string = (shapes: DrawnShape[]) => colored(shapes, THEME.bad, 'stroke').find((shape) => shape.lineWidth === 1.5)!;
/** Kayıttaki izin en yüksek noktası: ekranda y aşağı büyür. */
const summit = (points: readonly (readonly [number, number])[]) => points.reduce((best, point) => (point[1] < best[1] ? point : best));
const metres = (l: Layout, y: number) => (1.8 * (l.plot.y + l.plot.h - y)) / l.plot.h;
const seconds = (l: Layout, x: number) => (8 * (x - l.plot.x)) / l.plot.w;

/** Izgara çizgisi ve tepe kılavuzu yazının halesinin altında kalabilir; öbür her çizgi ve şekil yazıya engeldir. */
const isGuide = (shape: DrawnShape) => shape.color.endsWith('/ 0.18)') || shape.dash.join() === '2,4';

/** Kutu şekle değiyor mu? Çizgide parça parça bakılır, doldurulan şekilde kabı yeter. */
function touches(box: Box, shape: DrawnShape): boolean {
  const pad = shape.kind === 'stroke' ? shape.lineWidth / 2 : 0;
  if (!overlaps(box, shape, pad)) return false;
  if (shape.kind !== 'stroke') return true;
  return shape.points.slice(1).some(([x1, y1], i) => {
    const [x0, y0] = shape.points[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3));
    return Array.from({ length: n + 1 }, (_, k) => [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n] as const).some(
      ([x, y]) => x + pad > box.left && x - pad < box.right && y + pad > box.top && y - pad < box.bottom,
    );
  });
}

describe('ikinci mertebe sahnesi', () => {
  it('yazılar bütün sönümlerde birbirine, izlere, ipe, çubuğa ve drone’a binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    let seen = 0;
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      for (let i = 0; i <= 28; i++)
        for (const omega of [1, 1.1, 1.3, 1.6, 2, 2.4, 2.8, 3]) {
          const p = at(omega, Math.round(10 + 5 * i) / 100);
          const shapes = draw(l, p).shapes.filter((shape) => !isGuide(shape));
          seen += shapes.length;
          for (const [name, measure] of measures) {
            const labels = placeLabels(l, sceneState(p, solve(p), false), measure);
            const where = `${width} ${name} ${JSON.stringify(p)}`;
            labels.forEach(({ id, box }, k) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const other of labels.slice(k + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} × ${other.id}`);
              for (const shape of shapes) if (touches(box, shape)) failures.add(`${where}: ${id} × ${shape.kind} ${shape.color}`);
            });
          }
        }
    }
    expect(seen).toBeGreaterThan(WIDTHS.length * 29 * 8 * 15);
    expect([...failures].slice(0, 12)).toEqual([]);
  }, 30_000);

  it('gösteri izi sıkıştırır: tepe aynı yükseklikte kalır, zamanı yarılanır; telefonda en az 50 px sola kayar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const [slow, fast] = [draw(l, at(1, 0.3)).shapes, draw(l, at(2, 0.3)).shapes];
      const [before, after] = [summit(trace(slow)), summit(trace(fast))];
      expect(metres(l, after[1]), `${width}`).toBeCloseTo(1.3723, 3);
      expect(Math.abs(after[1] - before[1]), `${width}`).toBeLessThan(0.05);
      expect([seconds(l, before[0]), seconds(l, after[0])].map((t) => Math.round(10 * t) / 10)).toEqual([3.3, 1.6]);
      if (width >= 332) expect(before[0] - after[0]).toBeGreaterThanOrEqual(50);
      // Kaydırıcının bir adımı tepeyi telefonda en çok 3 px oynatır: gösteri akarak sıkıştırır, sıçramaz.
      const next = summit(trace(draw(l, at(1 + secondorderSim.range('omega', {}).step, 0.3)).shapes));
      if (width === 332) expect(before[0] - next[0]).toBeLessThanOrEqual(3);
      // Soluk iz açılıştaki tempodur; tepeleri birleştiren kılavuz yataydır.
      expect(ghost(slow)).toBeUndefined();
      expect(ghost(fast)!.points).toEqual(trace(slow));
      const level = fast.find((shape) => shape.dash.join() === '2,4')!;
      expect(level.bottom - level.top).toBeLessThan(1e-9);
      expect(level.top).toBeCloseTo(after[1], 1);
    }
  });

  it('aşım çubuğu hedeften tepeye uzanır ve ζ küçüldükçe uzar; %37 aşım telefonda en az 50 px’tir', () => {
    const length = (l: Layout, zeta: number) => {
      const { points } = bar(draw(l, at(2, zeta)).shapes)!;
      expect(points[0]![1]).toBeCloseTo(heightY(l, 1), 9);
      return points[0]![1] - points[1]![1];
    };
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(length(l, 0.3), `${width}`).toBeGreaterThanOrEqual(50);
      // Elle: e^(−πζ/√(1−ζ²)), 1 m'nin katı olarak
      for (const [zeta, share] of [[0.1, 0.7292], [0.3, 0.3723], [0.5, 0.163], [0.7, 0.046]] as const)
        expect(length(l, zeta) / (heightY(l, 0) - heightY(l, 1)), `${width}/${zeta}`).toBeCloseTo(share, 4);
      expect(bar(draw(l, at(2, 1)).shapes)).toBeUndefined();
    }
  });

  it('ip 1,20 m’dedir: iz yalnızca onu geçtiği yerde kırmızıdır, geçmiyorsa hiç kırmızı parça yoktur', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      // ζ = 0,1'de üç tepe ipi geçer (1,73, 1,39 ve 1,21 m); ζ = 0,45'te 1,205 m'lik tek tepe; ζ = 0,5'te 1,163 m geçmez.
      for (const [omega, zeta, count] of [[3, 0.1, 3], [1, 0.1, 1], [2, 0.3, 1], [2, 0.45, 1], [2, 0.5, 0], [3, 1.5, 0]] as const) {
        const { shapes } = draw(l, at(omega, zeta));
        const where = `${width}/${omega}/${zeta}`;
        expect(metres(l, string(shapes).top), where).toBeCloseTo(1.2, 9);
        expect([string(shapes).left, string(shapes).right], where).toEqual([l.plot.x, l.width]);
        expect(caps(shapes), where).toHaveLength(count);
        expect(colored(shapes, CAP, 'fill'), where).toHaveLength(count);
        for (const cap of caps(shapes)) {
          expect(cap.bottom, where).toBeCloseTo(string(shapes).top, 9);
          expect(cap.top, where).toBeLessThan(cap.bottom);
        }
        // Kırmızı parçaların dışında kalan her örnek ipin altındadır.
        const over = trace(shapes).filter(([, y]) => y < string(shapes).top);
        expect(over.every(([x]) => caps(shapes).some((cap) => x >= cap.left - 1e-9 && x <= cap.right + 1e-9)), where).toBe(true);
      }
    }
  });

  it('ipe değmeyen tepenin noktası ve çubuğu da ipe değmez; geçen tepenin noktası ipin üstündedir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const line = heightY(l, 1.2);
      const dot = (zeta: number) => colored(draw(l, at(2, zeta)).shapes, BACKDROP, 'fill').at(-1)!;
      expect(dot(0.5).top, `${width}`).toBeGreaterThan(line + 0.75);
      expect((dot(0.45).top + dot(0.45).bottom) / 2, `${width}`).toBeLessThan(line);
    }
  });

  it('bayrak oturma süresindedir: iz ondan sonra ±%2 bandından çıkmaz, hemen önce dışındadır; süre 8 s’yi geçince bayrak yoktur', () => {
    const l = layoutFor(332);
    const band = colored(draw(l, at(2, 0.7)).shapes, 'rgb(244 114 182 / 0.22)', 'fillRect')[0]!;
    [heightY(l, 1.02), heightY(l, 0.98), timeX(l, 0), timeX(l, 8)].forEach((edge, i) => expect([band.top, band.bottom, band.left, band.right][i]).toBeCloseTo(edge, 9));
    // Elle: ωₙt = 5,979 (ζ = 0,7), 10,655 (ζ = 1,5), 11,230 (ζ = 0,3)
    for (const [omega, zeta, time] of [[2, 0.7, 2.989], [2, 1.5, 5.327], [2, 0.3, 5.615], [3, 0.8, 1.252]] as const) {
      const { shapes, texts } = draw(l, at(omega, zeta));
      const flag = pole(shapes)!;
      expect(seconds(l, flag.left), `${zeta}`).toBeCloseTo(time, 2);
      expect([flag.top, flag.bottom]).toEqual([heightY(l, 1), l.plot.y + l.plot.h]);
      const away = (points: readonly (readonly [number, number])[]) => points.map(([, y]) => Math.abs(metres(l, y) - 1));
      const [before, after] = [trace(shapes).filter(([x]) => x < flag.left), trace(shapes).filter(([x]) => x > flag.left)];
      expect(Math.max(...away(after)), `${zeta}`).toBeLessThanOrEqual(0.02);
      expect(away(before).at(-1)!, `${zeta}`).toBeGreaterThan(0.02);
      expect(texts.map(({ text }) => squash(text))).toContain(`oturma ${time.toFixed(1).replace('.', ',')} s`);
    }
    const far = draw(l, at(2, 0.2));
    expect(pole(far.shapes)).toBeUndefined();
    expect(far.texts.map(({ text }) => squash(text))).toContain('oturma 9,8 s →');
  });

  it('ölçek sabit ve orantılıdır: kalkış eksenin altında, en büyük tepe tuvalin içinde; drone izin ucundadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(heightY(l, 0)).toBe(l.plot.y + l.plot.h);
      for (const m of [0.5, 1, 1.2, 1.73]) expect(heightY(l, 0) - heightY(l, m)).toBeCloseTo((m / 1.8) * l.plot.h, 9);
      expect([timeX(l, 0), timeX(l, 8)]).toEqual([l.plot.x, l.plot.x + l.plot.w]);
      expect(l.plot.h, `${width}`).toBeGreaterThanOrEqual(250);
      const { shapes } = draw(l, at(1.6, 0.1));
      const [x, y] = trace(shapes).at(-1)!;
      const body = colored(shapes, THEME.text, 'fillRect')[0]!;
      expect([(body.left + body.right) / 2, body.top + 2]).toEqual([x, y]);
      expect(body.right + 11).toBeLessThanOrEqual(l.width);
    }
  });

  it('kilitliyken iz, tepe, bayrak ve değerler çizilmez; drone yerdedir, hedef ile ip yerindedir', () => {
    const l = layoutFor(332);
    // Kilidin kendisi sınanır: açılış dışındaki bir ayarda da hiçbir sonuç çizilmez.
    expect(draw(l, at(2, 0.1), true).shapes).toEqual(draw(l, at(1, 0.3), true).shapes);
    const { shapes, texts } = draw(l, at(1, 0.3), true);
    expect(colored(shapes, THEME.text, 'stroke').filter((shape) => shape.lineWidth === 3)).toEqual([]);
    expect(shapes.filter((shape) => [GHOST, CAP, THEME.dynamic].includes(shape.color))).toEqual([]);
    expect([bar(shapes), pole(shapes), caps(shapes)]).toEqual([undefined, undefined, []]);
    const body = colored(shapes, THEME.text, 'fillRect')[0]!;
    expect(body.top).toBeGreaterThan(heightY(l, 0.1));
    expect(string(shapes).top).toBeCloseTo(heightY(l, 1.2), 9);
    const target = colored(shapes, THEME.mark, 'stroke');
    expect(target.map((shape) => [shape.dash.length > 0, shape.left, shape.right])).toEqual([[true, timeX(l, 0), timeX(l, 8)]]);
    expect(target[0]!.top).toBeCloseTo(heightY(l, 1), 9);
    expect(texts.map(({ text }) => text)).toEqual(['yükseklik (m)', '0', '0,50', '1,50', 'hedef', '1,00', 'ip', '1,20', '0', '2', '4', '6', '8', 'zaman (s)']);
  });

  it('tuvaldeki canlı yazılar tablonun değerleridir ve kendi çizimlerinin rengindedir', () => {
    const l = layoutFor(842);
    for (const p of [at(2, 0.3), at(2, 0.2), at(3, 0.8), at(1, 0.95), at(2, 1.5)]) {
      const { texts } = draw(l, p);
      const [, overshoot, , settling] = readoutRows(solve(p), false).map((row) => row.value);
      const find = (start: RegExp) => texts.find(({ text }) => start.test(text))!;
      const above = find(/aşım/);
      expect([above.text, above.color]).toEqual([overshoot === 'yok' ? 'aşım yok' : `${overshoot} aşım`, THEME.mark]);
      const flag = find(/^oturma/);
      expect([flag.text.replace(' →', ''), flag.color]).toEqual([`oturma ${settling}`, THEME.dynamic]);
      expect([find(/^ip$/).color, find(/^1,20$/).color, find(/^hedef$/).color, find(/^1,00$/).color]).toEqual([THEME.bad, THEME.bad, THEME.mark, THEME.mark]);
    }
  });
});

describe('ikinci mertebe metinleri', () => {
  it('tablo: gösteri sonu, uçlar ve kilitli durum; "yok" yalnızca ζ ≥ 1 iken yazılır', () => {
    const values = (p: SecondOrder, locked = false) => readoutRows(solve(p), locked).map((row) => squash(row.value));
    expect(values(at(2, 0.3))).toEqual(['1,37 m', '%37', '1,65 s', '5,6 s']);
    expect(values(at(1, 0.3))).toEqual(['1,37 m', '%37', '3,29 s', '11,2 s']);
    expect(values(at(1, 0.1))).toEqual(['1,73 m', '%73', '3,16 s', '38,4 s']);
    expect(values(at(2, 0.95))).toEqual(['1,00 m', '%0', '5,03 s', '2,6 s']);
    expect(values(at(2, 1))).toEqual(['1,00 m', 'yok', 'yok', '2,9 s']);
    expect(values(at(3, 1.5))).toEqual(['1,00 m', 'yok', 'yok', '3,6 s']);
    expect(new Set(values(at(2, 0.3), true))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const text = (p: SecondOrder, locked = false) => squash(summaryText(solve(p), locked));
    expect(text(at(2, 0.3))).toBe('Doğal açısal frekans 2,00 rad/s, sönüm oranı 0,30: aşım %37, en yüksek nokta 1,37 m, tepe zamanı 1,65 s, oturma süresi 5,6 s.');
    expect(text(at(2, 1.5))).toBe('Doğal açısal frekans 2,00 rad/s, sönüm oranı 1,50: aşım yok, oturma süresi 5,3 s.');
    expect(new Set([at(2, 0.3), at(2.02, 0.3), at(2, 0.35)].map((p) => text(p))).size).toBe(3);
    expect(text(at(1, 0.3), true)).toBe('Doğal açısal frekans 1,00 rad/s, sönüm oranı 0,30.');
    expect(stageLabel(solve(at(1, 0.3)), true)).not.toMatch(/%|aşım|tepe|1,37/);
    expect(squash(stageLabel(solve(at(2, 0.3)), false))).toContain(
      "1,65 s sonra 1,37 m yükseklikte tepe yapar; tepe ipin üstündedir. Soluk iz, aynı sönüm oranıyla doğal açısal frekansı 1 rad/s olan drone'undur; iki tepe aynı yüksekliktedir.",
    );
    expect(stageLabel(solve(at(1, 0.5)), false)).toContain('ipin altındadır');
    expect(stageLabel(solve(at(1, 0.5)), false)).not.toContain('Soluk');
    expect(stageLabel(solve(at(2, 1.2)), false)).toContain('hedefe alttan yaklaşır ve onu aşmaz. Soluk iz');
  });
});
