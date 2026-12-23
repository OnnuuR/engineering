import { describe, expect, it } from 'vitest';
import { computeLayout, restStrips, rulerMarks, type Layout } from '@/components/sims/fin/geometry';
import { labelBox, sceneLabels } from '@/components/sims/fin/labels';
import { momentOf, type Recut } from '@/components/sims/fin/motion';
import { drawScene } from '@/components/sims/fin/renderer';
import { FIXED, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/fin/text';
import { overlaps, parseHex, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { AIR, ROOT, THICKNESS, WIDTH, finSim, type FinParams, type Material } from '@/lib/sim/fin.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.fin!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const START: FinParams = { pieces: 1, length: 10, material: 'aluminyum', h: 50 };
/** Gösteri sonu */
const END: FinParams = { ...START, pieces: 2 };
const solve = (patch: Partial<FinParams> = {}) => finSim.solve({ ...START, ...patch });
const draw = (l: Layout, patch: Partial<FinParams> = {}, { locked = false, recut = null as Recut | null } = {}) => {
  const params = { ...START, ...patch };
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { params, q: solve(params), locked, moment: momentOf(l, params, recut) }, THEME);
  return recording;
};

/** Fiziğin elle yazılmış karşılığı: sönme boyu [cm], sıcaklık payı ve atılan ısı [W] */
const K: Record<Material, number> = { bakir: 400, aluminyum: 200, celik: 15 };
const decayOf = ({ material, h }: FinParams) => 100 * Math.sqrt((K[material] * 0.001) / (2 * h));
const shareAt = (p: FinParams, x: number) => Math.cosh((p.length / p.pieces - x) / decayOf(p)) / Math.cosh(p.length / p.pieces / decayOf(p));
const wattsOf = (p: FinParams) => p.pieces * 0.1 * 60 * Math.sqrt(2 * p.h * K[p.material] * 0.001) * Math.tanh(p.length / p.pieces / decayOf(p));

/** Kanatçıklar: renk geçişiyle doldurulan dikdörtgenler, yukarıdan aşağıya */
const finsIn = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'fillRect' && s.color.startsWith('gradient('));
/** Geçişin iki ucu [px] ve durakları: [payı, rengi] */
function fadeOf(shape: DrawnShape): { from: number; to: number; stops: Array<[number, readonly [number, number, number]]> } {
  const [, ends, rest] = /^gradient\(([^;]+);(.*)\)$/.exec(shape.color)!;
  const [from, , to] = ends!.split(',').map(Number) as [number, number, number];
  const stops = rest!.split(';').map((stop): [number, readonly [number, number, number]] => {
    const [offset, color] = stop.split(':') as [string, string];
    return [Number(offset), color.match(/\d+/g)!.map(Number) as unknown as readonly [number, number, number]];
  });
  return { from, to, stops };
}
/** Okun başları: üç köşe, ilki sivri ucu */
const headsIn = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'fill' && s.color === THEME.dynamic && s.points.length === 3);
const shaftsIn = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.dynamic);
const dashedIn = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.dash.length > 0);
const width = (s: DrawnShape) => s.right - s.left;
const STATES: Partial<FinParams>[] = [{}, END, { pieces: 4 }, { length: 20 }, { material: 'celik' }, { material: 'bakir', h: 10, length: 4, pieces: 4 }, { material: 'celik', h: 100, length: 20, pieces: 3 }];

describe('kanatçık sahnesi', () => {
  it('renk kökten uca söner: her durağın rengi oradaki sıcaklıktır; kökte duvarın rengi, 20 °C\'de koyu', () => {
    const [cold, hot] = [parseHex(THEME.border), parseHex(THEME.mark)];
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      for (const patch of STATES) {
        const params = { ...START, ...patch };
        const { shapes } = draw(l, patch);
        const fins = finsIn(shapes);
        expect(fins).toHaveLength(params.pieces);
        for (const fin of fins) {
          const { from, to, stops } = fadeOf(fin);
          expect([from, to]).toEqual([expect.closeTo(fin.left, 9), expect.closeTo(fin.right, 9)]);
          expect(stops[0]![1]).toEqual([...hot]);
          for (const [offset, color] of stops) {
            const share = shareAt(params, (offset * params.length) / params.pieces);
            color.forEach((channel, i) => expect(Math.abs(channel - (cold[i]! + (hot[i]! - cold[i]!) * share)), `${w} ${JSON.stringify(patch)} ${offset}`).toBeLessThanOrEqual(0.51));
          }
        }
        // Duvar da aynı pembedir ve kanatçıkların kökü ona değer.
        const wall = shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.mark)!;
        for (const fin of fins) expect(fin.left).toBe(wall.right);
      }
    }
  });

  it('oklar iki yüzden DIŞARI çıkar; boyları oradaki sıcaklık farkıyla orantılıdır ve uca doğru kısalır', () => {
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      for (const patch of STATES) {
        const params = { ...START, ...patch };
        const piece = params.length / params.pieces;
        const count = Math.max(1, Math.round(piece));
        const { shapes } = draw(l, patch);
        const heads = headsIn(shapes);
        const where = `${w} ${JSON.stringify(patch)}`;
        for (const fin of finsIn(shapes)) {
          const middle = (fin.top + fin.bottom) / 2;
          for (const side of ['top', 'bottom'] as const) {
            // Bu kanatçığın bu yüzündeki oklar, kökten uca
            const own = heads.filter((s) => (side === 'top' ? s.bottom <= fin.top && s.top > middle - l.arrow - l.strip : s.top >= fin.bottom && s.bottom < middle + l.arrow + l.strip));
            const expected = Array.from({ length: count }, (_, i) => ((i + 0.5) * piece) / count).map((x) => ({ x, length: l.arrow * shareAt(params, x) })).filter(({ length }) => length >= 0.4);
            expect(own, `${where} ${side}`).toHaveLength(expected.length);
            let before = Infinity;
            own.forEach((head, i) => {
              const [tip, a, b] = head.points as [[number, number], [number, number], [number, number]];
              // Sivri uç, başın tabanından daha uzaktadır: ısı havaya gider.
              const [far, near] = side === 'top' ? [fin.top - tip[1], fin.top - a[1]] : [tip[1] - fin.bottom, a[1] - fin.bottom];
              expect(far, where).toBeGreaterThan(near);
              expect(near, where).toBeGreaterThanOrEqual(l.gap - 1e-9);
              expect(b[1]).toBe(a[1]);
              expect(far - l.gap, where).toBeCloseTo(expected[i]!.length, 6);
              expect(tip[0] - fin.left, where).toBeCloseTo(expected[i]!.x * l.perCm, 6);
              expect(far).toBeLessThanOrEqual(before + 1e-9);
              before = far;
            });
          }
        }
      }
      // h büyüyünce oklar kalınlaşır, boyları değişmez: kalınlık h ile orantılıdır.
      const shaft = (h: number) => shaftsIn(draw(l, { h, length: 4, material: 'bakir' }).shapes)[0]!;
      expect(shaft(100).lineWidth / shaft(50).lineWidth).toBeCloseTo(2, 9);
      expect(shaft(100).lineWidth / shaft(10).lineWidth).toBeCloseTo(10, 9);
    }
  });

  it('kesilen parçalar duvara takılır: boyları eşit, toplamları şeridin boyu; kesik çizgi eski ucuna dek uzanır', () => {
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      for (const length of [4, 10, 13, 20]) {
        const [single] = finsIn(draw(l, { length }).shapes);
        expect(width(single!) / l.perCm).toBeCloseTo(length, 9);
        expect(dashedIn(draw(l, { length }).shapes)).toEqual([]);
        for (const pieces of [2, 3, 4]) {
          const { shapes } = draw(l, { length, pieces });
          const fins = finsIn(shapes);
          expect(fins).toHaveLength(pieces);
          for (const fin of fins) {
            expect(fin.left).toBe(l.root);
            expect(width(fin)).toBeCloseTo(width(single!) / pieces, 6);
          }
          const [ghost, ...others] = dashedIn(shapes);
          expect(others).toEqual([]);
          expect([ghost!.left, ghost!.right]).toEqual([expect.closeTo(fins[0]!.right, 6), expect.closeTo(single!.right, 6)]);
          expect([ghost!.top, ghost!.bottom]).toEqual([fins[0]!.top, fins[0]!.bottom]);
          // Komşu sıraların okları birbirine değmez: h bu yüzden aynı sayılır.
          const reach = l.strip / 2 + l.gap + l.arrow;
          fins.slice(1).forEach((fin, i) => expect((fin.top + fin.bottom) / 2 - (fins[i]!.top + fins[i]!.bottom) / 2).toBeGreaterThan(2 * reach + 5));
        }
      }
    }
  });

  it('çubuk ısıyı, çerçevesi her yeri 80 °C olan kanatçığın ısısını gösterir; ölçek 240 W için sabittir', () => {
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      const perWatt = (w - 2 * l.bar.x) / 240;
      for (const patch of [...STATES, { length: 20, h: 100 }]) {
        const params = { ...START, ...patch };
        const { shapes } = draw(l, patch);
        const fill = shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.dynamic);
        const frame = shapes.filter((s) => s.kind === 'strokeRect' && s.color === THEME.text);
        expect([fill.length, frame.length]).toEqual([1, 1]);
        expect(width(fill[0]!) / perWatt, JSON.stringify(patch)).toBeCloseTo(wattsOf(params), 6);
        expect(width(frame[0]!) / perWatt).toBeCloseTo(2 * params.h * 0.1 * (params.length / 100) * 60, 6);
        expect(fill[0]!.left).toBe(frame[0]!.left);
        expect(frame[0]!.right).toBeLessThanOrEqual(w - l.bar.x + 1e-6);
      }
    }
  });

  it('cetvelin parlak parçası ℓ, soluk parçası ikinci ℓ kadardır; kökten başlar ve adları çentiklerindedir', () => {
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      for (const patch of STATES) {
        const decay = decayOf({ ...START, ...patch });
        const { shapes, texts } = draw(l, patch);
        const bright = shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.text)!;
        const faint = shapes.find((s) => s.kind === 'fillRect' && s.color === 'rgb(232 237 247 / 0.35)')!;
        expect(bright.left).toBe(l.root);
        expect(width(bright) / l.perCm).toBeCloseTo(decay, 6);
        expect(faint.left).toBeCloseTo(bright.right, 9);
        expect(width(faint) / l.perCm).toBeCloseTo(Math.min(decay, 20 - decay), 6);
        const at = (name: string) => texts.find(({ text }) => text === name);
        expect((at('ℓ')!.left + at('ℓ')!.right) / 2).toBeCloseTo(bright.right, 6);
        if (2 * decay > 20) expect(at('2ℓ')).toBeUndefined();
        else expect(Math.abs(at('2ℓ')!.left - faint.right)).toBeLessThanOrEqual(22);
      }
    }
  });

  it('gösteri: parça duvara varana dek soğuk kalır, sonra ısınır; metal hiç eksilmez', () => {
    const l = layoutFor(332);
    const at = (progress: number) => momentOf(l, END, { before: 1, progress });
    const [old] = restStrips(l, START);
    const [first, second] = at(0).strips as [ReturnType<typeof restStrips>[number], ReturnType<typeof restStrips>[number]];
    // Başta iki yarı uç uca, tek kanatçığın yerinde ve sıcaklığındadır.
    expect([first.x, first.y, second.y]).toEqual([old!.x, old!.y, old!.y]);
    expect(second.x).toBeCloseTo(old!.x + 5 * l.perCm, 9);
    expect(second.share(10)).toBeCloseTo(shareAt(START, 10), 9);
    expect(at(0).heat).toBeCloseTo(wattsOf(START), 9);
    // Kayarken: sola ve aşağı, hep eski sıcaklığıyla.
    const track = [0.1, 0.2, 0.3, 0.4, 0.5].map((progress) => at(progress));
    track.slice(1).forEach(({ strips }, i) => {
      expect(strips[1]!.x).toBeLessThan(track[i]!.strips[1]!.x);
      expect(strips[1]!.y).toBeGreaterThan(track[i]!.strips[1]!.y);
      expect(strips[1]!.share(5)).toBeCloseTo(shareAt(START, 5), 9);
    });
    expect(track.every(({ heat }) => Math.abs(heat - wattsOf(START)) < 1e-9)).toBe(true);
    // Vardıktan sonra uyanır: kökü duvarın sıcaklığına çıkar, çubuk uzar.
    const [arrived, waking, done] = [at(0.62), at(0.8), at(1)];
    expect(arrived.strips[1]!.x).toBeCloseTo(l.root, 9);
    expect(waking.strips[1]!.share(5)).toBeGreaterThan(arrived.strips[1]!.share(5));
    expect(waking.heat).toBeGreaterThan(arrived.heat);
    const rest = momentOf(l, END, null);
    expect(done.heat).toBeCloseTo(wattsOf(END), 9);
    done.strips.forEach((strip, i) => {
      expect([strip.x, strip.y]).toEqual([expect.closeTo(rest.strips[i]!.x, 9), expect.closeTo(rest.strips[i]!.y, 9)]);
      for (const address of [strip.from, strip.to]) expect(strip.share(address)).toBeCloseTo(rest.strips[i]!.share(address), 9);
    });
    // Her kesmede (birleştirmede de) bölümlerin boyları toplamı aynıdır ve yalnızca bütün oklar vardır.
    for (const before of [1, 2, 3, 4]) {
      for (const pieces of [1, 2, 3, 4]) {
        for (const progress of [0, 0.3, 0.7, 1]) {
          const { strips } = momentOf(l, { ...START, length: 13, pieces }, { before, progress });
          expect(strips.reduce((sum, { from, to }) => sum + to - from, 0)).toBeCloseTo(13, 9);
          expect(strips.flatMap(({ arrows }) => arrows)).toEqual(restStrips(l, { ...START, length: 13, pieces }).flatMap(({ arrows }) => arrows));
        }
      }
    }
    // Çizim bu ana uyar: kayan parça duvardan uzaktadır, değer ise tablonunkidir.
    const { shapes, texts } = draw(l, END, { recut: { before: 1, progress: 0.3 } });
    const [, moving] = finsIn(shapes);
    expect(moving!.left).toBeGreaterThan(l.root + 10);
    expect(moving!.right).toBeLessThan(l.root + 10 * l.perCm);
    expect(texts.map(({ text }) => text)).toContain('Q = 43,3\u202fW');
  });

  it('telefonda ana etki: 390 px\'te kesilen yarı 70 px\'ten çok yol alır, ucundaki ok 2,8 katına, çubuk 1,65 katına uzar', () => {
    const l = layoutFor(332);
    const [before, after] = [draw(l), draw(l, END)];
    const [single] = finsIn(before.shapes);
    expect(width(single!) / 2).toBeGreaterThan(70);
    const lastArrow = (shapes: readonly DrawnShape[], fin: DrawnShape) => {
      const [tip] = headsIn(shapes).filter((s) => s.bottom <= fin.top && s.top > fin.top - l.arrow - l.gap - 1).at(-1)!.points as [[number, number]];
      return fin.top - l.gap - tip[1];
    };
    expect(lastArrow(after.shapes, finsIn(after.shapes)[1]!) / lastArrow(before.shapes, single!)).toBeCloseTo(2.8, 1);
    const bar = (shapes: readonly DrawnShape[]) => width(shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.dynamic)!);
    expect(bar(after.shapes) / bar(before.shapes)).toBeCloseTo(1.651, 3);
    expect(bar(after.shapes) - bar(before.shapes)).toBeGreaterThan(20);
    // 320 px'te de okunur; geniş ekranda kanatçık 330 px'ten uzundur.
    expect(5 * layoutFor(262).perCm).toBeGreaterThan(48);
    expect(10 * layoutFor(842).perCm).toBeGreaterThan(330);
  });

  it('yazılar bütün ızgarada birbirine, kanatçıklara, oklara, cetvele ve çubuğa binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    /** Ölçüm tablosunda ℓ yoktur (1 em sayılır); DejaVu'da kalın ℓ 0,47 em'dir, "t" 0,48. */
    const known = (measure: Measure): Measure => (text, size, weight) => measure(text.replaceAll('ℓ', 't'), size, weight);
    const measures = [['dejavu', known(dejavuMeasure)], ['dar', narrowMeasure], ['geniş aralık', known(wideSpacingMeasure)]] as const;
    for (const w of WIDTHS) {
      const l = layoutFor(w);
      for (const material of ['bakir', 'aluminyum', 'celik'] as const) {
        for (const length of [4, 7, 10, 13, 16, 20]) {
          for (const pieces of [1, 2, 3, 4]) {
            for (const h of [10, 20, 50, 100]) {
              const params = { pieces, length, material, h };
              const q = finSim.solve({ ...params });
              const labels = sceneLabels(l, sceneTexts(q, false), restStrips(l, params), rulerMarks(l, q));
              const ink = draw(l, params).shapes.filter((s) => s.color !== 'rgb(232 237 247 / 0.22)');
              for (const [name, measure] of measures) {
                const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
                const where = `${w} ${name} ${JSON.stringify(params)}`;
                boxes.forEach(([id, box], i) => {
                  if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                  for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
                  if (ink.some((s) => overlaps(box, s, 0))) failures.add(`${where}: ${id} çizimin üstünde`);
                });
              }
            }
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken sıcaklık, ok, cetvel, çubuk ve sonuç yoktur; yalnızca duvar, renksiz kanatçık ve boyu', () => {
    for (const w of [332, 842]) {
      const { shapes, texts } = draw(layoutFor(w), {}, { locked: true });
      expect(finsIn(shapes)).toEqual([]);
      expect(shapes.filter((s) => s.kind === 'fillRect').map((s) => s.color)).toEqual([THEME.border, THEME.mark]);
      expect(shapes.filter((s) => s.color.startsWith('rgb(255 157 77') || [THEME.dynamic, THEME.text].includes(s.color) || s.dash.length > 0)).toEqual([]);
      expect(texts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual(['duvar 80 °C', '1 × 10,0 cm', ...(w === 842 ? ['hava 20 °C'] : [])]);
    }
  });

  it('tuvaldeki değerler tablonunkilerdir ve lejantın renkleriyle yazılır: sıcaklık pembe, ısı turuncu', () => {
    for (const w of [332, 842]) {
      for (const patch of STATES) {
        const { texts } = draw(layoutFor(w), patch);
        const colorOf = (text: string) => texts.find((item) => item.text === text)?.color;
        const table = Object.fromEntries(readoutRows(solve(patch), false).map((row) => [row.id, row.value]));
        expect(colorOf(`Q = ${table.heat}`), JSON.stringify(patch)).toBe(THEME.dynamic);
        expect(colorOf(`uç ${table.tip}`)).toBe(THEME.mark);
        expect(colorOf(`η = ${table.efficiency}`)).toBe(THEME.text);
        expect(colorOf('duvar 80\u202f°C')).toBe(THEME.mark);
        expect(texts.some(({ text }) => text.endsWith(`× ${table.piece}`))).toBe(true);
      }
    }
  });
});

describe('kanatçık metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const table = (patch: Partial<FinParams>, locked = false) => readoutRows(solve(patch), locked).map((row) => [row.label, row.symbol, plain(row.value)]);

  it('tablo: açılış, gösteri sonu ve kilit; altındaki satır modelin sabitlerini söyler', () => {
    expect(table({})).toEqual([
      ['Atılan ısı', 'Q', '26,2 W'],
      ['Uç sıcaklığı', '', '32,7 °C'],
      ['Kanatçık verimi', 'η', '0,44'],
      ['Bir parçanın boyu', 'L', '10,0 cm'],
      ['Sönme boyu', 'ℓ', '4,5 cm'],
    ]);
    expect(table(END).map(([, , value]) => value)).toEqual(['43,3 W', '55,4 °C', '0,72', '5,0 cm', '4,5 cm']);
    expect(new Set(table({}, true).map(([, , value]) => value))).toEqual(new Set(['—']));
    expect(plain(FIXED)).toBe(`Her kanatçık ${1000 * THICKNESS} mm kalın ve ${100 * WIDTH} cm geniş. Kök ${ROOT} °C, hava ${AIR} °C.`);
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (patch: Partial<FinParams> = {}, locked = false) => plain(summaryText({ ...END, ...patch }, solve({ ...END, ...patch }), locked));
    expect(say()).toBe('Alüminyum, toplam 10 cm, 2 parça, h = 50 W/(m²·K): atılan ısı 43,3 W, uç 55,4 °C, verim 0,72, sönme boyu 4,5 cm.');
    expect(say({ pieces: 1, material: 'celik' })).toBe('Paslanmaz çelik, toplam 10 cm, tek parça, h = 50 W/(m²·K): atılan ısı 7,3 W, uç 20,0 °C, verim 0,12, sönme boyu 1,2 cm.');
    expect(new Set([{}, { pieces: 3 }, { length: 11 }, { material: 'bakir' as const }, { h: 60 }].map((patch) => say(patch))).size).toBe(5);
    expect(say({}, true)).toBe('Alüminyum, toplam 10 cm, 2 parça, h = 50 W/(m²·K).');
  });

  it('tuvalin ekran okuyucu metni uçlarda da doğrudur: uyuyan uç, sönen uç ve kök kadar sıcak uç', () => {
    const label = (patch: Partial<FinParams>, locked = false) => plain(stageLabel({ ...START, ...patch }, solve(patch), locked));
    expect(label(END)).toBe(
      "Solda 80 °C sıcaklığında duvar; ondan sağa uzanan 2 alüminyum kanatçık, her biri 5,0 cm. Uca doğru soğur; uç 55,4 °C: ısı okları kökten uca kısalır. Kesik çizgi, şeridin tek parçayken uzandığı yeri gösterir. Altta sönme boyunun cetveli ve atılan ısının çubuğu: 43,3 W, her yeri 80 °C olsa 60,0 W. Değerler tabloda.",
    );
    expect(label({ material: 'celik' })).toContain('Uca doğru soğur; uç 20,0 °C, neredeyse hava kadar soğuk: ısı okları kökte uzun, uçta yok denecek kadar kısa. Altta');
    expect(label({ material: 'bakir', length: 4, pieces: 4, h: 10 })).toContain('Uç 79,9 °C, neredeyse kök kadar sıcak: ısı okları kökten uca neredeyse aynı boyda.');
    expect(label({}, true)).toBe('Solda 80 °C sıcaklığında duvar; ondan sağa uzanan tek alüminyum kanatçık, boyu 10,0 cm. Sıcaklıklar ve atılan ısı tahminden sonra çizilir.');
    // Sözler çizimle tutar: "yok denecek kadar kısa" okun boyu kökteki okun onda birini, "aynı boyda" onda dokuzunu sınır alır.
    for (const material of ['bakir', 'aluminyum', 'celik'] as const) {
      for (let length = 4; length <= 20; length++) {
        for (const pieces of [1, 2, 3, 4]) {
          for (const h of [10, 50, 100]) {
            const params = { pieces, length, material, h };
            const share = shareAt(params, length / pieces);
            const text = label(params);
            expect([text.includes('neredeyse hava kadar soğuk'), text.includes('neredeyse kök kadar sıcak')], JSON.stringify(params)).toEqual([share <= 0.1, share >= 0.9]);
          }
        }
      }
    }
  });
});
