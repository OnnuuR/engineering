import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/impact/geometry';
import { labelBox } from '@/components/sims/impact/labels';
import { drawScene, labelsOf } from '@/components/sims/impact/renderer';
import { LEGEND, READING, lossLine, readoutRows, stageLabel, summaryText } from '@/components/sims/impact/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { impactSim, RANGES, type ImpactParams } from '@/lib/sim/impact.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.impact!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const END: ImpactParams = { e: 0.8, mA: 200, mB: 40 };
const [LIGHTEST, HEAVIEST_A, HEAVIEST_B] = [RANGES.mB.min, RANGES.mA.max, RANGES.mB.max];
/** Uçlar, gösteri, hazır ayarlar ve geri sekmenin en büyük itişi */
const STATES: ImpactParams[] = [0, 0.05, 0.2, 0.5, 0.8, 1].flatMap((e) =>
  [[200, 40], [100, 100], [HEAVIEST_A, LIGHTEST], [HEAVIEST_A, HEAVIEST_B], [50, HEAVIEST_B], [170, HEAVIEST_B], [50, LIGHTEST], [200, 260], [HEAVIEST_A, 100]].map(([mA, mB]) => ({ e, mA: mA!, mB: mB! })),
);
const draw = (l: Layout, params: ImpactParams = END, locked = false) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { params, q: impactSim.solve({ ...params }), locked }, THEME);
  return recording;
};
/** Son hızlar, elle yazılmış çözümden: v_A = 50 m/s, v_B = 0 */
const after = ({ e, mA, mB }: ImpactParams) => ({ a: ((mA - e * mB) / (mA + mB)) * 50, b: (((1 + e) * mA) / (mA + mB)) * 50 });

const [DISC_A, DISC_B, GAP] = ['rgb(255 157 77 / 0.35)', 'rgb(106 168 255 / 0.35)', 'rgb(232 237 247 / 0.08)'];
const [TRACK_A, TRACK_B] = ['rgb(255 157 77 / 0.8)', 'rgb(106 168 255 / 0.8)'];
interface Disc { x: number; y: number; r: number }
const discs = (shapes: readonly DrawnShape[], color: string): Disc[] =>
  shapes.filter((s) => s.kind === 'fill' && s.color === color).map((s) => ({ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2, r: (s.right - s.left) / 2 }));
/** Dokuz satırdan geçen çizgi: pembe kütle merkezi, soluk turuncu ve mavi cisimler */
const path = (shapes: readonly DrawnShape[], color: string) => shapes.find((s) => s.kind === 'stroke' && s.color === color && s.points.length >= 5)!.points;
const shifts = (xs: readonly number[]) => xs.slice(1).map((x, i) => x - xs[i]!);
/** Engel kutuları: satırlardan geçen çizgi satır satır parçalanır, köşegenin tek kutusu sahnenin yarısını kaplardı. */
const inkBoxes = (s: DrawnShape): Box[] =>
  s.kind === 'stroke' && s.points.length >= 5
    ? s.points.slice(1).map(([x, y], i) => {
        const [fromX, fromY] = s.points[i]!;
        return { left: Math.min(x, fromX), right: Math.max(x, fromX), top: Math.min(y, fromY), bottom: Math.max(y, fromY) };
      })
    : [s];
/** Yatay beyaz çizgiler: iki yüzeyin arası, önce üstteki */
const gaps = (shapes: readonly DrawnShape[]) => shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.text && s.points[0]![1] === s.points[1]![1]);
/** Momentum okları: üç köşeli dolu uçlar; ilk köşe ucun kendisidir. Gövde ucun arkasındadır. */
const arrows = (shapes: readonly DrawnShape[], color: string) =>
  shapes
    .filter((s) => s.kind === 'fill' && s.color === color && s.points.length === 3)
    .map((head) => {
      const [[tip, y], [back]] = head.points as [[number, number], [number, number], [number, number]];
      const shaft = shapes.find((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === 5 && s.points[0]![1] === y);
      return { tail: shaft ? shaft.points[0]![0] : back, tip, y, way: Math.sign(tip - back), joined: !shaft || Math.abs(shaft.points[1]![0] - back) < 1e-9 };
    });

describe('çarpışma sahnesi', () => {
  it('her flaşta iki yuvar modelin verdiği yerdedir: önce de sonra da satır başına kayma hızla orantılıdır, çarpmada değerler', () => {
    const failures: string[] = [];
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of STATES) {
        const { shapes } = draw(l, p);
        const [a, b] = [discs(shapes, DISC_A), discs(shapes, DISC_B)];
        const where = `${width} ${JSON.stringify(p)}`;
        if (a.length !== 9 || b.length !== 9) failures.push(`${where}: ${a.length} ve ${b.length} yuvar`);
        const [stepA, stepB] = [shifts(a.map(({ x }) => x)), shifts(b.map(({ x }) => x))];
        // Vuranın çarpmadan önceki kayması 50 m/s'dir; öbür bütün kaymalar bu ölçekle okunur.
        const scale = stepA[0]! / 50;
        const speed = after(p);
        const expected = { a: [50, 50, 50, 50, speed.a, speed.a, speed.a, speed.a], b: [0, 0, 0, 0, speed.b, speed.b, speed.b, speed.b] };
        stepA.forEach((step, i) => { if (!near(step / scale, expected.a[i]!)) failures.push(`${where}: A ${i}. adım ${step / scale}`); });
        stepB.forEach((step, i) => { if (!near(step / scale, expected.b[i]!)) failures.push(`${where}: B ${i}. adım ${step / scale}`); });
        // Satırlar eşit aralıklı ve iki cisim aynı satırda: aynı an. Çarpmada yüzeyler değer, başka hiçbir satırda iç içe girmez.
        const rows = shifts(a.map(({ y }) => y));
        if (!rows.every((row) => near(row, rows[0]!) && row > 2 * l.radius) || !a.every(({ y }, i) => near(y, b[i]!.y))) failures.push(`${where}: satırlar`);
        const clear = a.map(({ x, r }, i) => b[i]!.x - b[i]!.r - (x + r));
        if (!near(clear[4]!, 0) || clear.some((gap) => gap < -1e-6)) failures.push(`${where}: değme ${clear[4]}`);
        // Hacim kütleyle orantılıdır.
        if (!near((a[0]!.r / b[0]!.r) ** 3, p.mA / p.mB)) failures.push(`${where}: yarıçap`);
        // En hızlı vurulan da en geri seken vuran da saat sütunu ile sağ kenarın arasında kalır.
        for (const { x, y, r } of [...a, ...b]) if (x - r < l.axis - 1e-6 || x + r > l.right + 1e-6 || y - r < 0) failures.push(`${where}: taşıyor`);
      }
      // Ölçek hiçbir kontrolle değişmez ve en hızlı vurulan sağ kenara değer.
      const fastest = discs(draw(l, { e: 1, mA: HEAVIEST_A, mB: LIGHTEST }).shapes, DISC_B).at(-1)!;
      expect(fastest.x + fastest.r).toBeCloseTo(l.right, 6);
      expect(new Set(STATES.map((p) => shifts(discs(draw(l, p).shapes, DISC_A).map(({ x }) => x))[0]!.toFixed(6))).size).toBe(1);
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('kütle merkezinin çizgisi çarpmada kırılmaz ve e ile kıpırdamaz; iki cismin çizgisi kırılır', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const [mA, mB] of [[200, 40], [100, 100], [50, 400], [400, 20]] as const) {
        const centre = path(draw(l, { e: 0, mA, mB }).shapes, THEME.mark);
        const scale = shifts(discs(draw(l, { e: 0, mA, mB }).shapes, DISC_A).map(({ x }) => x))[0]! / 50;
        expect(centre).toHaveLength(9);
        for (const step of shifts(centre.map(([x]) => x))) expect(step / scale).toBeCloseTo((50 * mA) / (mA + mB), 6);
        for (const e of [0, 0.3, 0.8, 1]) {
          const { shapes } = draw(l, { e, mA, mB });
          path(shapes, THEME.mark).forEach(([x, y], i) => {
            expect(x).toBeCloseTo(centre[i]![0], 6);
            // Çizgi yuvarların satırlarından ve kütlelerin denge noktasından geçer.
            const [a, b] = [discs(shapes, DISC_A)[i]!, discs(shapes, DISC_B)[i]!];
            expect(y).toBeCloseTo(a.y, 6);
            expect(mA * (x - a.x)).toBeCloseTo(mB * (b.x - x), 4);
          });
          // Baklavalar çizginin üstündedir.
          const marks = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark);
          expect(marks.map((s) => (s.left + s.right) / 2)).toEqual(path(shapes, THEME.mark).map(([x]) => expect.closeTo(x, 6)));
          // Cisimlerin çizgisi çarpma satırında, hızları ne kadar değiştiyse o kadar kırılır.
          const speed = after({ e, mA, mB });
          for (const [color, change] of [[TRACK_A, speed.a - 50], [TRACK_B, speed.b]] as const) {
            const bends = shifts(shifts(path(shapes, color).map(([x]) => x))).map((bend) => bend / scale);
            expect(Math.abs(change)).toBeGreaterThan(2);
            bends.forEach((bend, i) => expect(bend, `${width} ${mA}/${mB} e${e} ${color} ${i}`).toBeCloseTo(i === 3 ? change : 0, 6));
          }
        }
      }
    }
  });

  it('açıklık yuvarların yüzeyleri arasındadır: sondaki baştakinin e katıdır, e = 0 iken yoktur', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of STATES) {
        const { shapes } = draw(l, p);
        const [a, b] = [discs(shapes, DISC_A), discs(shapes, DISC_B)];
        const lines = gaps(shapes);
        const wedges = shapes.filter((s) => s.kind === 'fill' && s.color === GAP);
        expect(lines, JSON.stringify(p)).toHaveLength(p.e === 0 ? 1 : 2);
        expect(wedges).toHaveLength(lines.length);
        lines.forEach((line, i) => {
          const row = i === 0 ? 0 : 8;
          expect(line.left).toBeCloseTo(a[row]!.x + a[row]!.r, 6);
          expect(line.right).toBeCloseTo(b[row]!.x - b[row]!.r, 6);
          expect(line.points[0]![1]).toBeCloseTo(a[row]!.y, 6);
          // Soluk üçgen değme noktasından bu çizgiye açılır.
          expect(wedges[i]!.points[0]).toEqual([expect.closeTo(a[4]!.x + a[4]!.r, 6), expect.closeTo(a[4]!.y, 6)]);
          expect(wedges[i]!.points.slice(1).map(([x]) => x)).toEqual([expect.closeTo(line.left, 6), expect.closeTo(line.right, 6)]);
        });
        if (p.e > 0) expect((lines[1]!.right - lines[1]!.left) / (lines[0]!.right - lines[0]!.left)).toBeCloseTo(p.e, 6);
      }
    }
  });

  it('momentum okları uç ucadır: toplam önce ve sonra aynı çizgide biter; geri seken vuranın oku sola bakar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      /** px/(kg·m/s): 400 g ve 50 m/s'nin 20 kg·m/s'si */
      const full = arrows(draw(l, { e: 0, mA: HEAVIEST_A, mB: LIGHTEST }).shapes, THEME.dynamic)[0]!;
      const unit = (full.tip - full.tail) / 20;
      for (const p of STATES) {
        const { shapes } = draw(l, p);
        const [orange, blue] = [arrows(shapes, THEME.dynamic), arrows(shapes, THEME.staticColor)];
        const speed = after(p);
        const [total, partA, partB] = [(p.mA * 50) / 1000, (p.mA * speed.a) / 1000, (p.mB * speed.b) / 1000];
        const where = `${width} ${JSON.stringify(p)}`;
        const [before, first] = orange;
        expect(before!.tail, where).toBeCloseTo(full.tail, 6);
        expect((before!.tip - before!.tail) / unit, where).toBeCloseTo(total, 6);
        expect(orange, where).toHaveLength(Math.abs(partA) * unit < 0.5 ? 1 : 2);
        if (first) {
          expect(first.tail, where).toBeCloseTo(before!.tail, 6);
          expect((first.tip - first.tail) / unit, where).toBeCloseTo(partA, 6);
          expect(first.way, where).toBe(Math.sign(partA));
          expect(first.y).toBeGreaterThan(before!.y);
        }
        expect(blue, where).toHaveLength(1);
        expect(blue[0]!.way).toBe(1);
        expect(blue[0]!.tail, where).toBeCloseTo(first ? first.tip : before!.tail, 0);
        expect((blue[0]!.tip - blue[0]!.tail) / unit, where).toBeCloseTo(partB, 6);
        expect(blue[0]!.tip, where).toBeCloseTo(before!.tip, 6);
        expect([...orange, ...blue].every(({ joined }) => joined)).toBe(true);
        // Toplamın pembe çizgisi, iki yarıda da okların bittiği yerdedir.
        const end = shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.mark && s.points[0]![0] === s.points[1]![0] && s.top > l.lines.speedsAfter);
        expect(end.map(({ left }) => left)).toEqual([expect.closeTo(before!.tip, 6)]);
        expect(end[0]!.bottom).toBeGreaterThan(blue[0]!.y);
        for (const { tail, tip } of [...orange, ...blue]) expect(Math.max(tail, tip)).toBeLessThanOrEqual(l.right + 1e-6);
      }
    }
  });

  it('gösteri telefonda da makası açar: e 0\'dan 0,8\'e çıkınca vurulan 390 px\'te 60, 320 px\'te 45 pikselden çok kayar', () => {
    const last = (width: number, e: number) => discs(draw(layoutFor(width), { ...END, e }).shapes, DISC_B).at(-1)!.x;
    expect(last(332, 0.8) - last(332, 0)).toBeGreaterThan(60);
    expect(last(262, 0.8) - last(262, 0)).toBeGreaterThan(45);
    // e = 0 iken iki cisim bütün sonraki satırlarda değer.
    const { shapes } = draw(layoutFor(332), { ...END, e: 0 });
    const [a, b] = [discs(shapes, DISC_A), discs(shapes, DISC_B)];
    for (const row of [4, 5, 6, 7, 8]) expect(b[row]!.x - b[row]!.r).toBeCloseTo(a[row]!.x + a[row]!.r, 6);
  });

  it('adlar çizilenin yanındadır: "önce" çarpmanın üstünde, "sonra" altındadır, momentum oklarında da; pembe çizginin adı fotoğraftadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of [END, { e: 1, mA: 50, mB: HEAVIEST_B }, { e: 0, mA: HEAVIEST_A, mB: LIGHTEST }]) {
        const { shapes, texts } = draw(l, p);
        const where = `${width} ${JSON.stringify(p)}`;
        const middle = ({ top, bottom }: Box) => (top + bottom) / 2;
        /** Bir sözün yazıldığı yükseklikler, yukarıdan aşağıya */
        const heights = (word: string) => texts.filter(({ text }) => text === word).map(middle).sort((a, b) => a - b);
        // Satırlar çizilen yuvarlardan okunur; çarpma, yüzeylerin ilk değdiği satırdır.
        const [a, b] = [discs(shapes, DISC_A), discs(shapes, DISC_B)];
        const rows = a.map(({ y }) => y);
        const hit = rows[a.findIndex(({ x, r }, i) => b[i]!.x - b[i]!.r - (x + r) < 1e-6)]!;
        expect(heights('çarpma'), where).toEqual([expect.closeTo(hit, 6)]);
        ['−4', '−3', '−2', '−1', '0', '1', '2', '3', '4'].forEach((time, i) => expect(heights(time), `${where} ${time}`).toEqual([expect.closeTo(rows[i]!, 6)]));

        const [before, after] = [heights('önce'), heights('sonra')];
        expect([before.length, after.length], where).toEqual([2, 2]);
        expect(before[0]! > rows[0]! && before[0]! < hit, `${where}: fotoğrafta önce`).toBe(true);
        expect(after[0]! > hit && after[0]! < rows[8]!, `${where}: fotoğrafta sonra`).toBe(true);
        // Momentumda "önce" vuranın tek okunun, "sonra" uç uca iki okun hizasındadır.
        const [single, second] = arrows(shapes, THEME.dynamic).map(({ y }) => y);
        const [joined] = arrows(shapes, THEME.staticColor).map(({ y }) => y);
        expect(before[1], where).toBeCloseTo(single!, 6);
        expect(after[1]! >= second! && after[1]! <= joined!, `${where}: oklarda sonra`).toBe(true);

        // İki pembe yazı: çizginin adı fotoğrafta, durmuş vurulanın sağında; momentumunki fotoğrafın altında.
        const pink = texts.filter(({ color }) => color === THEME.mark);
        expect(pink.map(({ text }) => text.replace(/ [\d,]+\s.*$/u, '')), where).toEqual(['kütle merkezi', 'toplam momentum']);
        expect(path(shapes, THEME.mark)).toHaveLength(9);
        expect(middle(pink[0]!) > rows[0]! && middle(pink[0]!) < rows[3]! && pink[0]!.left > b[0]!.x + b[0]!.r, `${where}: çizginin adı`).toBe(true);
        expect(pink[1]!.top, where).toBeGreaterThan(rows[8]!);
      }
    }
  });

  it('yazılar hiçbir durumda birbirine, yuvarlara, çizgilere, açıklığa ve oklara binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const p of STATES) {
        for (const locked of [false, true]) {
          const { shapes } = draw(l, p, locked);
          const ink = shapes
            .filter((s) => [DISC_A, DISC_B, TRACK_A, TRACK_B, THEME.dynamic, THEME.staticColor, THEME.mark].includes(s.color) || (s.color === THEME.text && s.kind === 'stroke'))
            .flatMap(inkBoxes);
          for (const [name, measure] of measures) {
            const where = `${width} ${name} ${JSON.stringify(p)}${locked ? ' kilitli' : ''}`;
            const boxes = labelsOf(l, { params: p, q: impactSim.solve({ ...p }), locked }, measure).map((label) => [label.id, labelBox(label, measure)] as const);
            if (!boxes.some(([id]) => id === 'centre')) failures.add(`${where}: kütle merkezinin adı yok`);
            boxes.forEach(([id, box], i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 1, 0)) failures.add(`${where}: ${id} ile ${other}`);
              for (const s of ink) if (overlaps(box, s, 0)) failures.add(`${where}: ${id} çizimin üstünde`);
            });
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken çarpmadan sonrası çizilmez ve yazılmaz; çarpmadan öncesi olduğu gibidir', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const [open, locked] = [draw(l), draw(l, END, true)];
      for (const color of [DISC_A, DISC_B]) expect(discs(locked.shapes, color)).toEqual(discs(open.shapes, color).slice(0, 5));
      for (const color of [THEME.mark, TRACK_A, TRACK_B]) expect(path(locked.shapes, color)).toEqual(path(open.shapes, color).slice(0, 5));
      expect(gaps(locked.shapes)).toHaveLength(1);
      expect(arrows(locked.shapes, THEME.dynamic)).toHaveLength(1);
      expect(arrows(locked.shapes, THEME.staticColor)).toEqual([]);
      const row = l.y0 + 1;
      expect(locked.shapes.filter((s) => s.top > row && s.bottom < l.lines.speedsAfter && s.color !== THEME.border)).toEqual([]);
      // Kilitli resim e'ye bakmaz: cevabı taşıyan hiçbir şey sızmaz.
      expect(draw(l, { ...END, e: 0 }, true)).toEqual(locked);
      expect(locked.texts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual([
        'A: 50,0 m/s', 'B: 0,0 m/s', 'yaklaşma 50,0 m/s', 'ms', '−4', '−3', '−2', '−1', '0', '1', '2', '3', '4', 'kütle merkezi', 'önce', 'çarpma', 'sonra', 'tahminden sonra çizilir', 'toplam momentum 10,0 kg·m/s', 'önce',
      ]);
    }
  });

  it('tuvaldeki sayılar tablonunkilerdir ve cisimlerinin rengindedir; önceki değerler üstte, sonrakiler alttadır', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const p of [END, { e: 1, mA: 50, mB: 400 }, { e: 0, mA: 100, mB: 100 }]) {
        const { texts } = draw(l, p);
        const table = Object.fromEntries(readoutRows(impactSim.solve({ ...p }), false).map((row) => [row.id, row]));
        const seen = texts.filter(({ text }) => /\d\u202f/.test(text)).map(({ text, color, top }) => [text, color, top < l.y0 ? 'üst' : 'alt']);
        expect(seen).toEqual([
          [`A: ${table.vA!.before}`, THEME.dynamic, 'üst'],
          [`B: ${table.vB!.before}`, THEME.staticColor, 'üst'],
          [`yaklaşma ${table.approach!.before}`, THEME.text, 'üst'],
          [`ayrılma ${table.approach!.after}`, THEME.text, 'alt'],
          [`A: ${table.vA!.after}`, THEME.dynamic, 'alt'],
          [`B: ${table.vB!.after}`, THEME.staticColor, 'alt'],
          [`toplam momentum ${table.total!.after}`, THEME.mark, 'alt'],
        ]);
      }
    }
  });
});

describe('çarpışma metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const solve = (patch: Partial<ImpactParams> = {}) => impactSim.solve({ ...END, ...patch });
  const table = (patch: Partial<ImpactParams> = {}, locked = false) => readoutRows(solve(patch), locked).map((row) => [plain(row.label), plain(row.before), plain(row.after)]);

  it('tablo: gösteri sonu, geri seken vuran ve kilit; altındaki satır kaybı ve üst sınırını yazar', () => {
    expect(table()).toEqual([
      ['Vuranın hızı', '50,0 m/s', '35,0 m/s'],
      ['Vurulanın hızı', '0,0 m/s', '75,0 m/s'],
      ['Yaklaşma ve ayrılma hızı', '50,0 m/s', '40,0 m/s'],
      ['Kütle merkezinin hızı', '41,7 m/s', '41,7 m/s'],
      ['Toplam momentum', '10,0 kg·m/s', '10,0 kg·m/s'],
      ['Kinetik enerji', '250,0 J', '235,0 J'],
    ]);
    expect(table({ e: 1, mA: 50, mB: 400 }).map(([, , value]) => value)).toEqual(['−38,9 m/s', '11,1 m/s', '50,0 m/s', '5,6 m/s', '2,5 kg·m/s', '62,5 J']);
    expect(new Set(table({}, true).flatMap(([, before, value]) => [before, value]))).toEqual(new Set(['—']));
    expect(plain(lossLine(solve(), false))).toBe('Kinetik enerji kaybı %6,0. Bu kütlelerle en çok %16,7 olabilir: e = 0 iken.');
    expect(plain(lossLine(solve({ e: 0, mB: 300 }), false))).toBe('Kinetik enerji kaybı %60,0. Bu kütlelerle en çok %60,0 olabilir: e = 0 iken.');
    expect(lossLine(solve(), true)).not.toMatch(/\d/);
  });

  it('tuvalin adı: açık, yapışan, duran, geri seken ve kilitli durumda doğru yönü söyler', () => {
    const head = (mA: number, mB: number) => `Flaşlı fotoğraf: 1 ms arayla dokuz flaş, her biri kendi satırında. Çarpmadan önce ${mA} g kütleli vuran A sağa 50,0 m/s ile gidiyor, ${mB} g kütleli vurulan B duruyor.`;
    const tail = (speed: string) => `Ortak kütle merkezinin çizgisi çarpmada kırılmıyor: hızı önce de sonra da ${speed} m/s. Değerler tabloda.`;
    const label = (patch: Partial<ImpactParams>, locked = false) => plain(stageLabel(solve(patch), locked));
    expect(label({})).toBe(`${head(200, 40)} Çarpmadan sonra A sağa 35,0 m/s ile gidiyor, B sağa 75,0 m/s ile gidiyor. ${tail('41,7')}`);
    expect(label({ e: 0 })).toBe(`${head(200, 40)} Çarpmadan sonra A ile B birlikte sağa 41,7 m/s ile gidiyor. ${tail('41,7')}`);
    expect(label({ e: 1, mA: 100, mB: 100 })).toBe(`${head(100, 100)} Çarpmadan sonra A duruyor, B sağa 50,0 m/s ile gidiyor. ${tail('25,0')}`);
    expect(label({ e: 1, mA: 100, mB: 300 })).toBe(`${head(100, 300)} Çarpmadan sonra A geri sekip sola 25,0 m/s ile gidiyor, B sağa 25,0 m/s ile gidiyor. ${tail('12,5')}`);
    expect(label({}, true)).toBe(`${head(200, 40)} Çarpmadan sonrası tahminden sonra çizilir.`);
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (patch: Partial<ImpactParams> = {}) => plain(summaryText(solve(patch), false));
    expect(say()).toBe(
      'Esneklik katsayısı 0,80, vuran 200 g, vurulan 40 g: çarpışmadan sonra A sağa 35,0 m/s ile gidiyor, B sağa 75,0 m/s ile gidiyor. Kütle merkezinin hızı 41,7 m/s, kinetik enerji kaybı %6,0.',
    );
    expect(new Set([{}, { e: 0.75 }, { mA: 210 }, { mB: 50 }].map(say)).size).toBe(4);
    expect(summaryText(solve(), true)).not.toMatch(/\d/);
  });

  it('lejantın son satırı eğimin okunuşudur; ölçek 1 ms\'de 1 mm, yani 1 m/s\'dir', () => {
    expect(LEGEND.map(({ text }) => text)).toEqual(['Vuran (A)', 'Vurulan (B)', 'Ortak kütle merkezi ve toplam momentum', 'Aralarındaki açıklık']);
    expect(READING).toBe("Her satır bir flaş, yukarıdan aşağıya 1\u202fms arayla: çizgi ne kadar yatıksa cisim o kadar hızlı");
    const l = layoutFor(332);
    const [first, second] = discs(draw(l).shapes, DISC_A);
    expect((second!.x - first!.x) / l.perMm).toBeCloseTo(50, 6);
    // Yuvarların boyu bu ölçekte değildir: 40 g'lık yuvar 390 px'te 25 mm'ye, 1280 px'te 10 mm'ye denk gelir.
    expect([332, 842].map((width) => Math.round((2 * discs(draw(layoutFor(width)).shapes, DISC_B)[0]!.r) / layoutFor(width).perMm))).toEqual([25, 10]);
  });
});
