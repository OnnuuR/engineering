import { describe, expect, it } from 'vitest';
import { computeLayout, momentAt, sceneOf, type Layout } from '@/components/sims/freevib/geometry';
import { labelBox, sceneLabels } from '@/components/sims/freevib/labels';
import { HOLD_SECONDS, PLAY_SECONDS, SLOWDOWN, timeAt } from '@/components/sims/freevib/loop';
import { LEGEND, drawScene } from '@/components/sims/freevib/renderer';
import { readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/freevib/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { freevibSim, type FreevibParams } from '@/lib/sim/freevib.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.freevib!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 600, 840];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const state = (a: number, m: number, k: number): FreevibParams => ({ a, m, k });
const solve = (params: FreevibParams) => freevibSim.solve({ ...params });
/** Aralığın köşeleri, açılış ve gösteri sonu */
const STATES = [10, 20, 60].flatMap((a) => [1, 2, 4].flatMap((m) => [200, 400].map((k) => state(a, m, k))));

function draw(l: Layout, params: FreevibParams, { t = 0, locked = false, slow = true } = {}) {
  const { ctx, recording } = recordingCanvas();
  const scene = sceneOf(l, params);
  const moment = momentAt(params, t);
  drawScene(ctx, l, { labels: sceneLabels(l, scene, moment, sceneTexts(solve(params), locked, slow)), scene, moment, locked }, THEME);
  return recording;
}
type Shapes = readonly DrawnShape[];
/** Eğriler: yüzden çok noktalı çizgiler. Birinci kütleninki mavi, ikincininki turuncudur. */
const curvesIn = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'stroke' && shape.points.length > 100);
const curveOf = (shapes: Shapes, color: RegExp) => curvesIn(shapes).find((shape) => color.test(shape.color))!;
const [BLUE, ORANGE] = [/106 168 255|#6aa8ff/, /#ff9d4d/];
/** Beyaz düğümler: yazı renginde dolu daireler */
const nodesIn = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'fill' && shape.color === THEME.text).map(({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2] as const);
/** Kütleler soldan sağa: çerçevelerin kutusu */
const bodiesIn = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'strokeRect').sort((a, b) => a.left - b.left);
/** Çizilmiş eğrinin `y` düzeyini kestiği yerler [px] */
const cutsAt = (shape: DrawnShape, y: number): number[] =>
  shape.points.slice(1).flatMap(([x1, y1], i) => {
    const [x0, y0] = shape.points[i]!;
    return (y0 - y) * (y1 - y) < 0 || y1 === y ? [x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)] : [];
  });
/** Kesikli yatay çizgi: denge */
const balanceY = (shapes: Shapes): number => shapes.find((shape) => shape.kind === 'stroke' && shape.dash.join() === '5,4')!.top;

/** Çizgi parçası kutuya giriyor mu (kutu, çizginin yarı kalınlığı kadar büyütülür)? */
function enters([x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], box: Box, pad: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, low, high] of [[x0, x1 - x0, box.left - pad, box.right + pad], [y0, y1 - y0, box.top - pad, box.bottom + pad]] as const) {
    if (d === 0) {
      if (p <= low || p >= high) return false;
      continue;
    }
    const [a, b] = [(low - p) / d, (high - p) / d];
    [from, to] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
  }
  return from < to;
}

describe('serbest titreşim sahnesi', () => {
  it('iki eğri denge çizgisini aynı yerlerde keser, beyaz noktalar oradadır; tepeleri genliklerle orantılı, periyot ölçüsü bir tur boyundadır', () => {
    for (const width of [260, 330, 840]) {
      const l = layoutFor(width);
      for (const params of STATES) {
        const where = `${width} ${JSON.stringify(params)}`;
        const { shapes } = draw(l, params);
        const eq = balanceY(shapes);
        const [first, second] = [curveOf(shapes, BLUE), curveOf(shapes, ORANGE)];
        const [cuts, others] = [cutsAt(first, eq), cutsAt(second, eq)];
        // Kesişmeler elle hesaptan: T/4, 3T/4, 5T/4… ve 1 saniyelik eksen.
        const quarter = (Math.PI / 2) * Math.sqrt(params.m / params.k);
        const [start, end] = [first.points[0]![0], first.points.at(-1)![0]];
        const expected = [1, 3, 5, 7, 9, 11, 13].map((n) => n * quarter).filter((t) => t < 1).map((t) => start + t * (end - start));
        expect(cuts, where).toHaveLength(expected.length);
        expect(others, where).toHaveLength(expected.length);
        const nodes = nodesIn(shapes);
        expect(nodes, where).toHaveLength(expected.length);
        expected.forEach((x, i) => {
          for (const found of [cuts[i]!, others[i]!, nodes[i]![0]]) expect(Math.abs(found - x), where).toBeLessThan(0.3);
          expect(nodes[i]![1]).toBeCloseTo(eq, 9);
        });
        expect((second.bottom - eq) / (first.bottom - eq), where).toBeCloseTo(params.a / 20, 6);
        // Bırakma aşağıdandır: iki eğri de denge çizgisinin altında başlar.
        for (const curve of [first, second]) expect(curve.points[0]![1]).toBeCloseTo(curve.bottom, 9);
        // Periyot ölçüsü, yazı rengindeki tek yatay çizgi, t = 0'dan bir turun sonuna uzanır: T = 2π√(m/k).
        const measures = shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.text && shape.points.length === 2 && shape.top === shape.bottom);
        const seconds = measures.map(({ left, right }) => [left, right].map((x) => ((x - start) / (end - start)).toFixed(6)));
        expect(seconds, where).toEqual([[0, 4 * quarter].map((t) => t.toFixed(6))]);
      }
    }
  });

  it('denge çizgisi sabit durur, eksende artı yön yukarıdadır; boş yayın ucu ile arası mg/k\'dır, çökme büyüdükçe tavan yükselir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const reference = balanceY(draw(l, state(60, 2, 200)).shapes);
      const millimetre = (curveOf(draw(l, state(60, 2, 200)).shapes, ORANGE).bottom - reference) / 60;
      const seen = STATES.filter(({ a }) => a === 60).map((params) => {
        const { shapes, texts } = draw(l, params);
        expect(balanceY(shapes)).toBe(reference);
        // Eksenin yazıları: "60" denge çizgisinin 60 mm üstünde, "−60" 60 mm altındadır.
        for (const [name, x] of [['60', 60], ['−60', -60]] as const) {
          const { top, bottom } = texts.find(({ text }) => text === name)!;
          expect((reference - (top + bottom) / 2) / millimetre, `${width} ${name}`).toBeCloseTo(x, 6);
        }
        const ruler = shapes.find((shape) => shape.color === THEME.elevation && shape.left === shape.right)!;
        const sag = (params.m * 9.81 * 1000) / params.k;
        expect((ruler.bottom - ruler.top) / millimetre, `${width} ${JSON.stringify(params)}`).toBeCloseTo(sag, 6);
        expect(ruler.bottom).toBeCloseTo(reference, 9);
        // Tavanın alt yüzü: boydan boya giden kalın çizgi
        const ceiling = shapes.find((shape) => shape.kind === 'stroke' && shape.lineWidth === 3 && shape.right - shape.left === l.width)!;
        return { sag, ceiling: ceiling.top };
      });
      const sorted = [...seen].sort((a, b) => a.sag - b.sag);
      for (const [i, { sag, ceiling }] of sorted.entries()) if (i > 0 && sag > sorted[i - 1]!.sag + 1e-9) expect(ceiling).toBeLessThan(sorted[i - 1]!.ceiling);
    }
  });

  it('her anda kütlenin asılma noktası, eğrisinin o andaki noktasıyla aynı yüksekliktedir, rengi de eğrisinindir; ikisi T/4\'te dengededir', () => {
    const l = layoutFor(330);
    for (const params of [state(60, 2, 200), state(45, 1, 400), state(10, 4, 200)]) {
      const T = 2 * Math.PI * Math.sqrt(params.m / params.k);
      for (const t of [0, T / 4, 0.3 * T, T / 2, 0.9 * T]) {
        const { shapes } = draw(l, params, { t });
        const bodies = bodiesIn(shapes);
        expect(bodies).toHaveLength(2);
        [curveOf(shapes, BLUE), curveOf(shapes, ORANGE)].forEach((curve, i) => {
          const [start, end] = [curve.points[0]![0], curve.points.at(-1)![0]];
          const at = start + t * (end - start);
          const index = curve.points.findIndex(([x]) => x >= at - 1e-9);
          const [[x1, y1], [x0, y0]] = [curve.points[index]!, curve.points[Math.max(0, index - 1)]!];
          const y = x1 === x0 ? y1 : y0 + ((y1 - y0) * (at - x0)) / (x1 - x0);
          expect(Math.abs(bodies[i]!.top - y), `${JSON.stringify(params)} t ${t}`).toBeLessThan(0.2);
          // Soldaki kütlenin çerçevesi birinci eğrinin, sağdakininki ikinci eğrinin rengindedir.
          expect(bodies[i]!.color).toMatch([BLUE, ORANGE][i]!);
        });
        if (t === T / 4) for (const body of bodies) expect(body.top).toBeCloseTo(balanceY(shapes), 6);
      }
    }
  });

  it('ölçek sabittir: 60 mm telefonda en az 60 px; kütlenin alanı kütleyle, yay telinin kalınlığı yay katsayısıyla orantılı', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { shapes } = draw(l, state(60, 2, 200));
      expect(curveOf(shapes, ORANGE).bottom - balanceY(shapes), `${width}`).toBeGreaterThanOrEqual(60);
      const area = (m: number) => bodiesIn(draw(l, state(60, m, 200)).shapes).map((body) => (body.right - body.left) * (body.bottom - body.top));
      const [light, heavy] = [area(1), area(4)];
      expect(light[0]).toBeCloseTo(light[1]!, 9);
      expect(heavy[0]! / light[0]!).toBeCloseTo(4, 9);
      const wire = (k: number) => new Set(draw(l, state(60, 2, k)).shapes.filter((shape) => shape.points.length === 18).map((shape) => shape.lineWidth));
      expect([...wire(400)]).toEqual([...wire(200)].map((value) => 2 * value));
    }
  });

  it('hiçbir durumda ve anda çizim tuvalden taşmaz; en kısa yay bile kapanmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of STATES) {
        const T = 2 * Math.PI * Math.sqrt(params.m / params.k);
        for (const t of [0, T / 2]) {
          const { shapes } = draw(l, params, { t });
          const where = `${width} ${JSON.stringify(params)} t ${t.toFixed(2)}`;
          for (const shape of shapes) {
            const hatch = shape.lineWidth === 1 && shape.points.length === 2 && shape.left !== shape.right && shape.top !== shape.bottom;
            if (!hatch && (shape.left < -0.5 || shape.right > l.width + 0.5 || shape.top < -0.5 || shape.bottom > l.height + 0.5)) failures.push(`${where}: ${shape.kind} ${shape.color}`);
          }
          for (const spring of shapes.filter((shape) => shape.points.length === 18)) {
            const pitch = (spring.bottom - spring.top) / 14;
            if (pitch < 1.2 * spring.lineWidth) failures.push(`${where}: yay kapandı (${pitch.toFixed(1)} px)`);
          }
          const [one, two] = bodiesIn(shapes);
          if (one!.right + 4 > two!.left) failures.push(`${where}: kütleler bitişik`);
          if (two!.right + 4 > curveOf(shapes, ORANGE).left) failures.push(`${where}: kütle grafiğin üstünde`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('yazılar birbirine, eğrilere, yaylara, kütlelere, cetvele ve tavana binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of STATES) {
        const T = 2 * Math.PI * Math.sqrt(params.m / params.k);
        for (const t of [0, T / 4, T / 2, 0.98]) {
          const scene = sceneOf(l, params);
          const moment = momentAt(params, t);
          const labels = sceneLabels(l, scene, moment, sceneTexts(solve(params), false, true));
          const { shapes } = draw(l, params, { t });
          const strokes = shapes.filter((shape) => shape.kind === 'stroke');
          const bodies = bodiesIn(shapes);
          for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
            const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
            boxes.forEach(([id, box], i) => {
              const where = `${width} ${name} ${id}`;
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where} taşıyor`);
              for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where} ile ${other}`);
              const inside = /^mass(\d)/.exec(id);
              if (inside) {
                const body = bodies[Number(inside[1]) - 1]!;
                if (box.left < body.left + 1 || box.right > body.right - 1 || box.top < body.top || box.bottom > body.bottom) failures.add(`${where} kütleye sığmıyor`);
                return;
              }
              for (const body of bodies) if (overlaps(box, body, 1)) failures.add(`${where} kütlenin üstünde`);
              for (const shape of strokes) {
                for (let n = 1; n < shape.points.length; n++) {
                  if (enters(shape.points[n - 1]!, shape.points[n]!, box, shape.lineWidth / 2)) {
                    failures.add(`${where} bir çizginin üstünde (${shape.color}, ${shape.points.length} nokta)`);
                    break;
                  }
                }
              }
            });
          }
        }
      }
    }
    expect([...failures]).toEqual([]);
  });

  it('kilitliyken ikinci kütlenin eğrisi, düğümler, süre çizgileri ve süre yazıları yoktur; açılınca vardır', () => {
    const l = layoutFor(330);
    const locked = draw(l, state(20, 2, 200), { locked: true });
    const open = draw(l, state(20, 2, 200));
    expect(curvesIn(locked.shapes).map(({ color }) => BLUE.test(color))).toEqual([true]);
    expect(curvesIn(open.shapes)).toHaveLength(2);
    expect(nodesIn(locked.shapes)).toEqual([]);
    expect(nodesIn(open.shapes)).toHaveLength(3);
    // Yazı renginde yalnızca yaylar kalır: periyot ölçüsü ve ilk geçişin çizgisi çizilmez.
    expect(locked.shapes.filter((shape) => shape.color === THEME.text && shape.points.length !== 18)).toEqual([]);
    const equations = (texts: typeof open.texts) => texts.map(({ text }) => text.replace(/\s/g, ' ')).filter((text) => text.includes('='));
    expect(equations(locked.texts)).toEqual(['δ = 98,1 mm']);
    expect(equations(open.texts)).toEqual(['δ = 98,1 mm', 'T = 0,628 s', 'T/4 = 0,157 s', 'f_n = 1,59 Hz']);
    // Hareket azaltılmışsa ya da kapı kilitliyse "yavaş gösterim" denmez.
    const says = (texts: typeof open.texts) => texts.some(({ text }) => text === 'yavaş gösterim');
    expect([says(open.texts), says(locked.texts), says(draw(l, state(20, 2, 200), { slow: false }).texts)]).toEqual([true, false, false]);
  });

  it('döngü: önce tutulur, sonra eksenin sonuna dek dört kat yavaş oynar ve başa döner', () => {
    expect([0, HOLD_SECONDS - 0.01].map(timeAt)).toEqual([0, 0]);
    expect(timeAt(HOLD_SECONDS + 1)).toBeCloseTo(0.25, 12);
    expect(timeAt(HOLD_SECONDS + PLAY_SECONDS - 1e-9)).toBeCloseTo(1, 6);
    expect(timeAt(HOLD_SECONDS + PLAY_SECONDS)).toBe(0);
    expect(HOLD_SECONDS).toBeGreaterThanOrEqual(2.5);
    // Aralığın en hızlı salınımı ekranda saniyede bir turu geçmez.
    expect((solve(state(60, 1, 400)).freq as number) / SLOWDOWN).toBeLessThan(1);
  });
});

describe('serbest titreşim metinleri', () => {
  const squash = (text: string) => text.replace(/\s/g, ' ');
  const rows = (params: FreevibParams, locked = false) => readoutRows(solve(params), locked).map(({ values }) => values.map(squash).join(' | '));

  it('tablo: iki kütlenin geçiş anı aynı, hızları genlikleriyle orantılı; kilitliyken yalnızca genlik ve çökme', () => {
    expect(rows(state(60, 2, 200))).toEqual(['20 mm | 60 mm', '0,157 s | 0,157 s', '0,20 m/s | 0,60 m/s', '10,00 rad/s', '1,59 Hz', '0,628 s', '98,1 mm']);
    expect(rows(state(20, 2, 200), true)).toEqual(['20 mm | 20 mm', '— | —', '— | —', '—', '—', '—', '98,1 mm']);
    const symbols = (locked: boolean) => readoutRows(solve(state(20, 2, 200)), locked).map(({ symbol }) => symbol);
    expect(symbols(false)).toContain('T/4');
    expect(symbols(true)).not.toContain('T/4');
  });

  it('özet her kontrolle değişir; kilitliyken geçiş anını, hızı ve tempoyu söylemez', () => {
    const text = (params: FreevibParams, locked = false) => squash(summaryText(solve(params), locked));
    expect(text(state(60, 2, 200))).toBe(
      'Kütle 2,0 kg, yay katsayısı 200 N/m, ikinci kütlenin genliği 60 mm: doğal frekans 1,59 Hz, statik çökme 98,1 mm. ' +
        'İki kütle de dengeden ilk kez 0,157 s sonra geçer; en büyük hızları 0,20 m/s ve 0,60 m/s.',
    );
    expect(new Set([state(60, 2, 200), state(59, 2, 200), state(60, 2.1, 200), state(60, 2, 210)].map((params) => text(params))).size).toBe(4);
    expect(text(state(20, 2, 200), true)).toBe('Kütle 2,0 kg, yay katsayısı 200 N/m, ikinci kütlenin genliği 20 mm: statik çökme 98,1 mm.');
    expect(stageLabel(solve(state(20, 2, 200)), true)).not.toMatch(/aynı an|hız|Hz|\d\ss/u);
    expect(squash(stageLabel(solve(state(60, 2, 200)), false))).toContain('İki eğri denge çizgisini aynı anlarda keser, ilk kez 0,157 s sonra.');
  });

  it('lejant birinci kütlenin genliğini tablodaki gibi yazar', () => {
    expect(squash(LEGEND[0].text)).toBe(`Birinci kütle: genliği hep ${rows(state(60, 2, 200))[0]!.split(' | ')[0]}`);
  });
});
