import { describe, expect, it } from 'vitest';
import { computeLayout, tempY, timeX, type Layout } from '@/components/sims/firstorder/geometry';
import { placeLabels } from '@/components/sims/firstorder/labels';
import { drawScene } from '@/components/sims/firstorder/renderer';
import { readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/firstorder/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { firstorderSim, type FirstorderParams } from '@/lib/sim/firstorder.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.firstorder!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const at = (water: number, tau: number, time: number): FirstorderParams => ({ water, tau, time });
const solve = (p: FirstorderParams) => firstorderSim.solve({ ...p });

function draw(l: Layout, p: FirstorderParams, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneState(p, solve(p), locked), THEME);
  return recording;
}
const colored = (shapes: DrawnShape[], color: string, kind: DrawnShape['kind']) => shapes.filter((shape) => shape.color === color && shape.kind === kind);
/** Sarkıtlar: pembe, doldurulmuş dörtgenler; eğri: en kalın beyaz çizgi. İkisi de çizim kaydındandır. */
const hangers = (shapes: DrawnShape[]) => colored(shapes, THEME.mark, 'fill');
const curve = (shapes: DrawnShape[]) => colored(shapes, THEME.text, 'stroke').find((shape) => shape.lineWidth === 3)!.points;
const pole = (shapes: DrawnShape[]) => colored(shapes, THEME.dynamic, 'stroke').find((shape) => shape.lineWidth === 2)!;
const tangent = (shapes: DrawnShape[]) => colored(shapes, THEME.dynamic, 'stroke').find((shape) => shape.dash.length > 0)!.points;
const middle = (shape: DrawnShape) => (shape.left + shape.right) / 2;
/** Eğrinin `x`teki yüksekliği, kayıttaki noktaların arasında düz çizgiyle */
function heightAt(points: readonly (readonly [number, number])[], x: number): number {
  const i = Math.max(1, points.findIndex(([px]) => px >= x - 1e-9));
  const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Izgara ve noktalı kılavuzlar yazının halesinin altında kalabilir; öbür her çizgi ve şekil yazıya engeldir. */
const isGuide = (shape: DrawnShape) => shape.color.endsWith('/ 0.18)') || ['2,3', '2,4'].includes(shape.dash.join());

/** Kutu şekle değiyor mu? Çizgide parça parça bakılır, doldurulan şekilde kabı yeter. */
function touches(box: Box, shape: DrawnShape): boolean {
  const pad = shape.kind === 'stroke' || shape.kind === 'strokeRect' ? shape.lineWidth / 2 : 0;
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

describe('birinci mertebe sahnesi', () => {
  it('yazılar bütün su ve τ değerlerinde birbirine, eğrilere, sarkıtlara, bayrağa ve termometreye binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    let seen = 0;
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      for (let water = 30; water <= 90; water++)
        for (let tau = 2; tau <= 12; tau++) {
          // Zaman imleci sırayla eksenin iki ucunda, bayrağın yanında ve "su" yazısının hizasındadır.
          const p = at(water, tau, [0, 5, 50, 60][(water + tau) % 4]!);
          const shapes = draw(l, p).shapes.filter((shape) => !isGuide(shape));
          seen += shapes.length;
          for (const [name, measure] of measures) {
            const labels = placeLabels(l, sceneState(p, solve(p), false), measure);
            const where = `${width} ${name} ${JSON.stringify(p)}`;
            labels.forEach(({ id, box }, i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} × ${other.id}`);
              for (const shape of shapes) if (touches(box, shape)) failures.add(`${where}: ${id} × ${shape.kind} ${shape.color}`);
            });
          }
        }
    }
    expect(seen).toBeGreaterThan(WIDTHS.length * 61 * 11 * 15);
    expect([...failures].slice(0, 12)).toEqual([]);
  }, 30_000);

  it('τ’nun katları satırında yüzde hep katının altındadır; telefonda açılışta τ ile %63 ve 3τ ile %95 sığar', () => {
    for (const width of WIDTHS)
      for (let tau = 2; tau <= 12; tau++) {
        const labels = placeLabels(layoutFor(width), sceneState(at(80, tau, 5), solve(at(80, tau, 5)), false), dejavuMeasure);
        const find = (id: string) => labels.find((label) => label.id === id);
        expect(find('k1')?.text, `${width}/${tau}`).toBe('τ');
        for (const [k, percent] of [[1, '%63'], [2, '%86'], [3, '%95'], [4, '%98']] as const) {
          const [above, below] = [find(`k${k}`), find(`p${k}`)];
          if (!below) continue;
          expect([below.text, below.x], `${width}/${tau}/${k}`).toEqual([percent, above?.x]);
        }
        if (tau === 5 && width >= 332) expect([find('p1')?.text, find('p3')?.text]).toEqual(['%63', '%95']);
      }
  });

  it('beş sarkıt suyun sıcaklığından eğriye iner; her biri öncekinin 0,368 katıdır, su ve τ ne olursa olsun', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const [water, tau] of [[30, 12], [40, 5], [80, 5], [80, 9], [90, 2]] as const) {
        const where = `${width}/${water}/${tau}`;
        const { shapes } = draw(l, at(water, tau, 5));
        const five = hangers(shapes);
        expect(five, where).toHaveLength(5);
        for (const [k, hanger] of five.entries()) {
          expect(hanger.top, where).toBeCloseTo(tempY(l, water), 6);
          expect(hanger.bottom, where).toBeGreaterThan(hanger.top);
          expect(hanger.bottom, where).toBeCloseTo(heightAt(curve(shapes), middle(hanger)), 1);
          expect((middle(hanger) - l.plot.x) / l.plot.w, where).toBeCloseTo((k * tau) / 60, 9);
          if (k > 0) expect((hanger.bottom - hanger.top) / (five[k - 1]!.bottom - five[k - 1]!.top), where).toBeCloseTo(0.36788, 4);
        }
        expect(five[0]!.bottom, where).toBeCloseTo(l.plot.y + l.plot.h, 6);
        // Komşu sarkıtlar en kısa τ'da da ayrı kalır.
        expect(five[1]!.left - five[0]!.right, where).toBeGreaterThan(1.5);
      }
    }
  });

  it('gösteri suyu ısıtınca bayrak yerinde kalır, sarkıt ve eğri büyür: telefonda τ anındaki iki değer arası en az 75 px', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const [small, big] = [draw(l, at(40, 5, 5)).shapes, draw(l, at(80, 5, 5)).shapes];
      expect(pole(big).points).toEqual(pole(small).points);
      expect(pole(big).left).toBeCloseTo(timeX(l, 5), 9);
      expect([pole(big).top, pole(big).bottom]).toEqual([l.plot.y, l.plot.y + l.plot.h]);
      expect(pole(draw(l, at(80, 10, 5)).shapes).left).toBeCloseTo(timeX(l, 10), 9);
      expect(hangers(small)[1]!.bottom - hangers(big)[1]!.bottom, `${width}`).toBeGreaterThanOrEqual(75);
      const length = (shapes: DrawnShape[], k: number) => hangers(shapes)[k]!.bottom - hangers(shapes)[k]!.top;
      for (const k of [0, 1, 2]) expect(length(big, k) / length(small, k)).toBeCloseTo(3, 6);
    }
  });

  it('başlangıç teğeti eğrinin ilk eğimiyle çıkar ve suyun sıcaklığına bayrakta varır; eğri gittikçe yatıklaşır', () => {
    const l = layoutFor(842);
    for (const [water, tau] of [[80, 5], [40, 12], [30, 2]] as const) {
      const { shapes } = draw(l, at(water, tau, 5));
      const [from, to] = tangent(shapes) as [[number, number], [number, number]];
      expect(from).toEqual([l.plot.x, l.plot.y + l.plot.h]);
      expect(to[0]).toBeCloseTo(pole(shapes).left, 9);
      expect(to[1]).toBeCloseTo(tempY(l, water), 9);
      const points = curve(shapes);
      const rises = points.slice(1).map(([, y], i) => points[i]![1] - y);
      // Yatık uçta artışlar kayan nokta düzeyindedir; azalma eğrinin ilk 5τ'sunda aranır.
      expect(rises.slice(0, 20 * tau).every((rise, i) => rise > 0 && (i === 0 || rise < rises[i - 1]!))).toBe(true);
      const slope = (from[1] - to[1]) / (to[0] - from[0]);
      const first = rises[0]! / (points[1]![0] - points[0]![0]);
      expect(first / slope).toBeGreaterThan(0.93);
      expect(first / slope).toBeLessThan(1);
    }
  });

  it('eğrideki nokta geçen sürededir, termometre onunla aynı yüksekliktedir; soluk eğri 40 °C’lik suyundur ve 40 °C’de çizilmez', () => {
    const l = layoutFor(332);
    for (const p of [at(80, 5, 5), at(80, 10, 30), at(33, 7, 2)]) {
      const { shapes } = draw(l, p);
      const x = timeX(l, p.time);
      const y = heightAt(curve(shapes), x);
      // Zaman imleci: son beyaz dolgu eğrideki noktadır, noktalı çizgi ondan termometrenin yanına yatay gider.
      const dot = colored(shapes, THEME.text, 'fill').at(-1)!;
      const guide = shapes.find((shape) => shape.dash.join() === '2,4')!.points;
      const drawn = [[middle(dot), (dot.top + dot.bottom) / 2], ...guide].flat();
      [x, y, x, y, l.tube.x - l.tube.half, y].forEach((value, i) => expect(drawn[i], `${JSON.stringify(p)} ${i}`).toBeCloseTo(value, 6));
      const level = colored(shapes, THEME.text, 'fillRect')[0]!;
      expect([level.top, level.bottom].map(Math.round)).toEqual([y, tempY(l, 20)].map(Math.round));
      const gap = colored(shapes, THEME.mark, 'fillRect')[0]!;
      expect([gap.top, gap.bottom].map(Math.round)).toEqual([tempY(l, p.water), y].map(Math.round));
    }
    const faint = (p: FirstorderParams) => draw(l, p).shapes.filter((shape) => shape.color === 'rgb(232 237 247 / 0.45)');
    expect(faint(at(80, 5, 5))).toHaveLength(1);
    expect(faint(at(80, 5, 5))[0]!.points.at(-1)![1]).toBeCloseTo(tempY(l, 40), 1);
    expect(faint(at(80, 5, 5))[0]!.points).toEqual(curve(draw(l, at(40, 5, 5)).shapes));
    expect(faint(at(40, 5, 5))).toEqual([]);
  });

  it('ölçek sabit ve orantılıdır; eksen başlangıç sıcaklığından başlar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const degree = tempY(l, 20) - tempY(l, 21);
      expect(tempY(l, 20)).toBe(l.plot.y + l.plot.h);
      for (const t of [30, 57.9, 100]) expect(tempY(l, 20) - tempY(l, t)).toBeCloseTo((t - 20) * degree, 9);
      expect(l.plot.h, `${width}`).toBeGreaterThanOrEqual(250);
      expect(l.plot.x + l.plot.w + 6).toBeLessThan(l.beaker.x);
    }
  });

  it('kilitliyken eğri, sarkıt, bayrak, teğet, dolgu ve değerler çizilmez', () => {
    const l = layoutFor(332);
    const { shapes, texts } = draw(l, at(80, 5, 5), true);
    expect(shapes.filter((shape) => shape.color === THEME.dynamic || shape.color.startsWith('rgb(255 157 77'))).toEqual([]);
    expect(hangers(shapes)).toEqual([]);
    for (const kind of ['stroke', 'fillRect'] as const) expect(colored(shapes, THEME.text, kind)).toEqual([]);
    expect(colored(shapes, THEME.mark, 'fillRect')).toEqual([]);
    expect(texts.map(({ text }) => text).filter((text) => /[=%τ]|yol/.test(text))).toEqual([]);
    expect(texts.map(({ text }) => text)).toContain('su 80\u202f°C');
  });
});

describe('birinci mertebe metinleri', () => {
  const squash = (text: string) => text.replace(/\s/g, ' ');

  it('tablo: gösteri sonu, uçlar ve kilitli durum', () => {
    const values = (p: FirstorderParams, locked = false) => readoutRows(solve(p), locked).map((row) => squash(row.value));
    expect(values(at(80, 5, 5))).toEqual(['57,9 °C', '%63', '22,1 °C', '4,4 °C/s', '12,0 °C/s', '3,5 s']);
    expect(values(at(40, 5, 5))).toEqual(['32,6 °C', '%63', '7,4 °C', '1,5 °C/s', '4,0 °C/s', '3,5 s']);
    expect(values(at(90, 2, 60))).toEqual(['90,0 °C', '%100', '0,0 °C', '0,0 °C/s', '35,0 °C/s', '1,4 s']);
    expect(values(at(30, 12, 0))).toEqual(['20,0 °C', '%0', '10,0 °C', '0,8 °C/s', '0,8 °C/s', '8,3 s']);
    expect(new Set(values(at(80, 5, 5), true))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const text = (p: FirstorderParams, locked = false) => squash(summaryText(solve(p), locked));
    expect(text(at(80, 5, 5))).toBe('Su 80 °C, zaman sabiti 5 s, geçen süre 5 s: sıcaklık 57,9 °C, alınan yol %63, kalan fark 22,1 °C.');
    expect(new Set([at(80, 5, 5), at(81, 5, 5), at(80, 6, 5), at(80, 5, 6)].map((p) => text(p))).size).toBe(4);
    expect(text(at(40, 5, 5), true)).toBe('Su 40 °C, zaman sabiti 5 s, geçen süre 5 s.');
    expect(stageLabel(solve(at(40, 5, 5)), true)).not.toMatch(/\d|hız|yarı/);
    expect(squash(stageLabel(solve(at(80, 5, 5)), false))).toContain("Bayrak 5 s anındadır; başlangıç teğeti suyun sıcaklığına orada varır. Soluk eğri aynı termometrenin 40 °C'lik sudaki cevabıdır.");
    expect(stageLabel(solve(at(40, 5, 5)), false)).not.toContain('Soluk');
  });
});
