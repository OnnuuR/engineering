import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/splane/geometry';
import { placeLabels } from '@/components/sims/splane/labels';
import { drawScene } from '@/components/sims/splane/renderer';
import { alertText, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/splane/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { responseAt, type PoleZero } from '@/lib/physics/splane';
import { splaneSim } from '@/lib/sim/splane.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.splane!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [GREEN, RED, SHARE, BARE] = ['rgb(95 211 141 / 0.13)', 'rgb(255 123 123 / 0.1)', 'rgb(106 168 255 / 0.3)', 'rgb(232 237 247 / 0.5)'];
const at = (sigma: number, omega: number, inverse = 0): PoleZero => ({ sigma, omega, inverse });
const OPEN = at(-1, 3, -0.5);
const SHOWN = at(-1, 3, 0.5);
const solve = (p: PoleZero) => splaneSim.solve({ ...p });
const squash = (text: string) => text.replace(/\s/g, ' ');
const steps = (id: keyof PoleZero, every = 1) => {
  const { min, max, step } = splaneSim.range(id, {});
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6).filter((_, i, all) => i % every === 0 || i === all.length - 1);
};
const GRID = steps('sigma').flatMap((sigma) => steps('omega', 2).flatMap((omega) => steps('inverse', 5).map((inverse) => at(sigma, omega, inverse))));

function draw(l: Layout, p: PoleZero, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneState(p, solve(p), locked), THEME);
  return recording;
}
const colored = (shapes: DrawnShape[], color: string, kind: DrawnShape['kind']) => shapes.filter((shape) => shape.color === color && shape.kind === kind);
const middle = ({ left, right, top, bottom }: Box) => [(left + right) / 2, (top + bottom) / 2] as const;

/** Haritanın iki yarısı, çizilen dolgulardan: sınırları düşey eksendir. */
function halves(shapes: DrawnShape[]) {
  const [calm, cliff] = [colored(shapes, GREEN!, 'fillRect')[0]!, colored(shapes, RED!, 'fillRect')[0]!];
  return { calm, cliff, axis: calm.right };
}
/** ×'ler, çizilen kollardan: ikişer kalın turuncu çizgi; önce üstteki */
const crosses = (shapes: DrawnShape[]) => {
  const arms = colored(shapes, THEME.dynamic, 'stroke').filter((shape) => shape.lineWidth === 3);
  return [arms.slice(0, 2), arms.slice(2, 4)].map(([a, b]) => ({ left: Math.min(a!.left, b!.left), right: Math.max(a!.right, b!.right), top: Math.min(a!.top, b!.top), bottom: Math.max(a!.bottom, b!.bottom) })).sort((a, b) => a.top - b.top) as [Box, Box];
};
/** ○, çizilen halkadan */
const ring = (shapes: DrawnShape[]) => colored(shapes, THEME.staticColor, 'stroke')[0];
const curve = (shapes: DrawnShape[]) => colored(shapes, THEME.text, 'stroke').find((shape) => shape.lineWidth === 3);
const bare = (shapes: DrawnShape[]) => colored(shapes, BARE!, 'stroke')[0];
const share = (shapes: DrawnShape[]) => colored(shapes, SHARE!, 'fill')[0];
const envelopes = (shapes: DrawnShape[]) => colored(shapes, THEME.dynamic, 'stroke').filter((shape) => shape.dash.join() === '5,4');
const pole = (shapes: DrawnShape[]) => colored(shapes, THEME.dynamic, 'stroke').find((shape) => shape.lineWidth === 2);
const dip = (shapes: DrawnShape[]) => colored(shapes, THEME.staticColor, 'fill')[0];
/** Grafiğin ölçeği, elle: düşeyde −1,3 ile 3,3, yatayda 0 ile 6 s */
const value = (l: Layout, y: number) => 3.3 - (4.6 * (y - l.plot.y)) / l.plot.h;
const seconds = (l: Layout, x: number) => (6 * (x - l.plot.x)) / l.plot.w;

/** Izgara, tarama ve ×'in kılavuzları yazının halesinin altında kalabilir; öbür her çizgi ve şekil yazıya engeldir. */
const isGuide = (shape: DrawnShape) => /\/ 0\.(?:1|13|16|28)\)$/.test(shape.color) || shape.dash.join() === '3,4';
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

describe('s düzlemi sahnesi', () => {
  it('yazılar bütün durumlarda birbirine, işaretlere, sürükleme halkasına ve eğrilere binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    let seen = 0;
    const widths = WIDTHS.filter((width) => width !== 519 && width !== 600);
    for (const width of widths) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      for (const p of GRID) {
        const { shapes } = draw(l, p);
        const [upper] = crosses(shapes);
        const [x, y] = middle(upper);
        // Tutamaç DOM'dadır: yarıçapı 13 px'lik halka, üstteki ×'in çevresinde
        const grip: Box = { left: x - 13, right: x + 13, top: y - 13, bottom: y + 13 };
        const solid = shapes.filter((shape) => !isGuide(shape));
        seen += solid.length;
        for (const [name, measure] of measures) {
          const labels = placeLabels(l, sceneState(p, solve(p), false), measure);
          const where = `${width} ${name} ${JSON.stringify(p)}`;
          labels.forEach(({ id, box }, k) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            if (overlaps(box, grip, 0)) failures.add(`${where}: ${id} × halka`);
            for (const other of labels.slice(k + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} × ${other.id}`);
            for (const shape of solid) if (touches(box, shape)) failures.add(`${where}: ${id} × ${shape.kind} ${shape.color}`);
          });
        }
      }
    }
    expect(seen).toBeGreaterThan(widths.length * GRID.length * 20);
    expect([...failures].slice(0, 12)).toEqual([]);
  }, 60_000);

  it('× ile ○ doğru yarıda ve doğru uzaklıktadır; iki eksenin ölçeği aynıdır, ×’ler gerçek eksene göre eştir', () => {
    const wrong: string[] = [];
    for (const width of [262, 332, 520, 842]) {
      const l = layoutFor(width);
      const [, ground] = l.origin;
      const unit = l.unit;
      expect(unit, `${width}`).toBeGreaterThanOrEqual(25);
      for (const p of GRID) {
        const { shapes } = draw(l, p);
        const { calm, cliff, axis } = halves(shapes);
        const where = `${width} ${JSON.stringify(p)}`;
        const [upper, lower] = crosses(shapes).map(middle) as [readonly [number, number], readonly [number, number]];
        if (Math.abs(upper[0] - axis - p.sigma * unit) > 1e-6 || Math.abs(ground - upper[1] - p.omega * unit) > 1e-6) wrong.push(`${where}: × yanlış yerde`);
        if (Math.abs(lower[0] - upper[0]) > 1e-9 || Math.abs(lower[1] + upper[1] - 2 * ground) > 1e-9) wrong.push(`${where}: eşi yanlış yerde`);
        const half = p.sigma < 0 ? calm : cliff;
        if (p.sigma !== 0 && !(upper[0] > half.left && upper[0] < half.right)) wrong.push(`${where}: × öbür yarıda`);
        const circle = ring(shapes);
        const z = 1 / p.inverse;
        const shown = Number.isFinite(z) && axis + z * unit > 9 && axis + z * unit < cliff.right - 9;
        if (Boolean(circle) !== shown) wrong.push(`${where}: ○ ${circle ? 'çizilmiş' : 'yok'}`);
        if (!circle) continue;
        const [x, y] = middle(circle);
        if (Math.abs(x - axis - z * unit) > 1e-6 || y !== ground || x < axis !== p.inverse < 0) wrong.push(`${where}: ○ yanlış yerde`);
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
  }, 30_000);

  it('uçurum: sol yarı düz yeşil, sağ yarı taralı kırmızıdır; kenarın dişleri sağı gösterir, hükümler kendi yarısındadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, SHOWN);
      const { calm, cliff, axis } = halves(shapes);
      expect([calm.left, cliff.left, cliff.right]).toEqual([0, axis, l.map.w]);
      const hatch = colored(shapes, 'rgb(255 123 123 / 0.28)', 'stroke');
      expect(hatch.length).toBeGreaterThan(15);
      for (const { left, right, top, bottom } of hatch) if (right > left) expect([left >= axis, right <= cliff.right, top >= 0, bottom <= l.map.h], `${width}`).toEqual([true, true, true, true]);
      const teeth = colored(shapes, THEME.bad, 'fill');
      expect(teeth.length).toBeGreaterThan(15);
      for (const { points } of teeth) expect(points.map(([x]) => x > axis)).toEqual([false, true, false]);
      const find = (text: string) => texts.find((entry) => entry.text === text)!;
      expect([find('×: söner').right < axis, find('×: söner').color, find('×: büyür').left > axis, find('×: büyür').color]).toEqual([true, THEME.elevation, true, THEME.bad]);
    }
  });

  it('gösteri ○’yı sağ yarıya taşır, ×’ler kıpırdamaz; eğrinin başı aşağıya döner (telefonda en az 60, 320 px’te 48 px)', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const [before, after] = [draw(l, OPEN).shapes, draw(l, SHOWN).shapes];
      expect(crosses(after)).toEqual(crosses(before));
      const { axis } = halves(before);
      expect([ring(before)!.right < axis, ring(after)!.left > axis]).toEqual([true, true]);
      const [up, down] = [curve(before)!.points, curve(after)!.points];
      // Ekranda y aşağı büyür: açılışta ilk hareket yukarı, sonda aşağıdır.
      expect([up[3]![1] < up[0]![1], down[3]![1] > down[0]![1]]).toEqual([true, true]);
      expect(Math.max(...down.map(([, y], i) => Math.abs(y - up[i]![1]))), `${width}`).toBeGreaterThanOrEqual(width >= 332 ? 60 : 48);
      // İkisi de 1'e oturur.
      for (const points of [up, down]) expect(value(l, points.at(-1)![1])).toBeCloseTo(1, 2);
      // Kaydırıcının bir adımı eğriyi en çok 5 px oynatır: gösteri akar, sıçramaz.
      const next = curve(draw(l, { ...OPEN, inverse: OPEN.inverse + 0.02 }).shapes)!.points;
      expect(Math.max(...next.map(([, y], i) => Math.abs(y - up[i]![1])))).toBeLessThanOrEqual(5);
    }
  });

  it('eğri modelindir; dibin noktası eğrinin ilk dibindedir ve yalnızca sıfır sağdayken çizilir', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const p of [OPEN, SHOWN, at(-2, 1.5, 0.3), at(-1, 2), at(0.25, 2, 0.5), at(-0.25, 4, -0.5)]) {
        const { shapes } = draw(l, p);
        const points = curve(shapes)!.points;
        for (const i of [0, 13, 60, 151, 300]) expect(value(l, points[i]![1]), `${JSON.stringify(p)} ${i}`).toBeCloseTo(responseAt(p, seconds(l, points[i]![0])), 9);
        const mark = dip(shapes);
        expect(Boolean(mark), JSON.stringify(p)).toBe(p.inverse > 0);
        if (!mark) continue;
        const [x, y] = middle(mark);
        const early = points.filter(([px]) => px <= x + 4);
        expect(Math.max(...early.map(([, py]) => py))).toBeLessThanOrEqual(y + 1e-9);
        expect(value(l, y)).toBeLessThan(0);
      }
      const [x, y] = middle(dip(draw(l, SHOWN).shapes)!);
      expect([seconds(l, x), value(l, y)].map((v) => Math.round(100 * v) / 100)).toEqual([0.26, -0.63]);
    }
  });

  it('mavi alan eğri ile sıfırsız eş eğrinin arasıdır; sıfır yoksa ikisi de çizilmez', () => {
    const l = layoutFor(332);
    const { shapes } = draw(l, SHOWN);
    expect(bare(shapes)!.points).toEqual(curve(draw(l, at(-1, 3)).shapes)!.points);
    expect(share(shapes)!.points).toEqual([...curve(shapes)!.points, ...[...bare(shapes)!.points].reverse()]);
    const none = draw(l, at(-1, 3)).shapes;
    expect([share(none), bare(none)]).toEqual([undefined, undefined]);
  });

  it('zarf eğriyi içine alır: ×’in σ’sıyla daralır ya da açılır, ○ yalnızca baştaki boyunu değiştirir', () => {
    const l = layoutFor(842);
    /** Zarfın yarı genişliğinin 1 s'de çarpıldığı sayı, çizimden: örnekler 0,02 s aralıklıdır */
    const ratio = (p: PoleZero, from = 60) => {
      const [upper, lower] = envelopes(draw(l, p).shapes).map((shape) => shape.points) as [DrawnShape['points'], DrawnShape['points']];
      const half = (i: number) => (value(l, upper[i]![1]) - value(l, lower[i]![1])) / 2;
      expect((value(l, upper[from]![1]) + value(l, lower[from]![1])) / 2).toBeCloseTo(1, 9);
      return half(from + 50) / half(from);
    };
    for (const inverse of [-0.5, 0, 0.5]) {
      // Elle: e^−1 = 0,368, e^−2 = 0,135, e^0 = 1, e^0,5 = 1,649; ωd oranı değiştirmez
      for (const [sigma, factor] of [[-1, 0.3679], [-2, 0.1353], [0, 1], [0.5, 1.6487]] as const)
        for (const omega of [1.5, 4]) expect(ratio(at(sigma, omega, inverse)), `${sigma}/${omega}/${inverse}`).toBeCloseTo(factor, 4);
    }
    for (const p of GRID.filter((_, i) => i % 23 === 0)) {
      const { shapes } = draw(l, p);
      const [upper, lower] = envelopes(shapes).map((shape) => shape.points) as [DrawnShape['points'], DrawnShape['points']];
      expect(curve(shapes)!.points.every(([, y], i) => y >= upper[i]![1] - 1e-6 && y <= lower[i]![1] + 1e-6), JSON.stringify(p)).toBe(true);
    }
  });

  it('kararsızken eğri grafiğin dışına taşar ve orada kırpılır; kararlıyken hep içindedir', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      const { y, h } = l.plot;
      const outside = (p: PoleZero) => curve(draw(l, p).shapes)!.points.some(([, py]) => py < y || py > y + h);
      const wrong = GRID.filter((p) => outside(p) !== p.sigma > 0);
      expect(wrong.slice(0, 5)).toEqual([]);
      const drawn = curve(draw(l, at(0.5, 3, 0.5)).shapes)!;
      expect([drawn.top >= y, drawn.bottom <= y + h]).toEqual([true, true]);
    }
  });

  it('bayrak oturma süresindedir: eğri ondan sonra ±%2 bandından çıkmaz; süre 6 s’yi geçince ya da cevap oturmayınca bayrak yoktur', () => {
    const l = layoutFor(842);
    // Elle (sayısal çözümden): 4,66, 4,12, 3,74, 2,11 ve 3,43 s
    for (const [p, time] of [[SHOWN, 4.66], [OPEN, 4.12], [at(-1, 2), 3.74], [at(-2, 2), 2.11], [at(-1, 4), 3.43]] as const) {
      const { shapes, texts } = draw(l, p);
      const flag = pole(shapes)!;
      expect(seconds(l, flag.left), JSON.stringify(p)).toBeCloseTo(time, 1);
      expect([value(l, flag.top), flag.bottom]).toEqual([expect.closeTo(1, 9), l.plot.y + l.plot.h]);
      const away = (from: boolean) => curve(shapes)!.points.filter(([x]) => x > flag.left === from).map(([, y]) => Math.abs(value(l, y) - 1));
      expect(Math.max(...away(true))).toBeLessThanOrEqual(0.02);
      expect(away(false).at(-1)!).toBeGreaterThan(0.019);
      expect(texts.map(({ text }) => squash(text))).toContain(`oturma ${time.toFixed(1).replace('.', ',')} s`);
    }
    const label = (p: PoleZero) => {
      const { shapes, texts } = draw(l, p);
      expect(pole(shapes), JSON.stringify(p)).toBeUndefined();
      return squash(texts.find(({ text }) => text.startsWith('otur'))!.text);
    };
    expect([label(at(-0.25, 4, 0.5)), label(at(0, 2)), label(at(0.25, 2))]).toEqual(['oturma 18,5 s →', 'oturmaz', 'oturmaz']);
  });

  it('haritanın dışına çıkan sıfır, çıktığı kenarda okla ve yeriyle yazılır; sıfır yoksa öyle yazar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const label = (inverse: number) => {
        const { shapes, texts } = draw(l, at(-1, 3, inverse));
        const entry = texts.find(({ text, color }) => color === THEME.staticColor && !text.startsWith('ilk'))!;
        // Dar yerde yazı kısalır: "z = 50,00 →" yerine "50,00 →"
        return { text: entry.text.replace('z = ', ''), circle: Boolean(ring(shapes)), left: entry.left < l.map.w / 4, right: entry.right > (3 * l.map.w) / 4 };
      };
      expect(label(-0.02)).toMatchObject({ text: '← −50,00', circle: false, left: true });
      expect(label(0)).toMatchObject({ text: 'sıfır yok', circle: false });
      expect(label(0.02)).toMatchObject({ text: '50,00 →', circle: false, right: true });
      expect([label(-0.5), label(0.5)].map(({ text, circle }) => [text, circle])).toEqual([['−2,00', true], ['2,00', true]]);
    }
  });

  it('kilitliyken harita çizilir, cevap çizilmez: eğri, eşi, mavi alan, zarf, dip, bayrak ve sonuç yazıları yoktur', () => {
    const l = layoutFor(332);
    const { shapes, texts } = draw(l, OPEN, true);
    expect([curve(shapes), bare(shapes), share(shapes), dip(shapes), pole(shapes), envelopes(shapes)]).toEqual([undefined, undefined, undefined, undefined, undefined, []]);
    expect(crosses(shapes)).toEqual(crosses(draw(l, OPEN).shapes));
    expect(ring(shapes)).toEqual(ring(draw(l, OPEN).shapes));
    expect(texts.map(({ text }) => text)).toEqual(['×: söner', '×: büyür', 'kare: 1 rad/s', 'σ = −1,00', 'ω_d = 3,00', 'z = −2,00', '−1', '0', '1', '2', '3', '0', '2', '4', '6 s']);
    // Kilidin kendisi sınanır: grafiğin bölümü hiçbir ayarda değişmez.
    const plot = (p: PoleZero) => draw(l, p, true).shapes.filter((shape) => shape.top >= l.map.h);
    expect(plot(SHOWN)).toEqual(plot(OPEN));
    expect(plot(at(0.5, 2, 0.5))).toEqual(plot(OPEN));
  });

  it('tuvaldeki sayılar tablonunkilerdir ve kendi çizimlerinin rengindedir', () => {
    for (const p of [OPEN, SHOWN, at(-3, 4, 0.02), at(-0.25, 1.5, 0.4), at(-2, 2)]) {
      const { texts } = draw(layoutFor(842), p);
      const cells = Object.fromEntries(readoutRows(solve(p), false).map((row) => [row.id, squash(row.value)]));
      const find = (start: RegExp) => texts.find(({ text }) => start.test(text))!;
      const [start, settling, zero] = [find(/^ilk hareket/), find(/^oturma/), find(/z = |sıfır yok/)];
      expect([squash(start.text), start.color]).toEqual([`ilk hareket ${cells.start}`, THEME.staticColor]);
      expect([squash(settling.text).replace(' →', ''), settling.color]).toEqual([`oturma ${cells.settling}`, THEME.dynamic]);
      expect([zero.text.replace(/[←→]|z = /g, '').trim(), zero.color]).toEqual([cells.zero!.replace(' rad/s', ''), THEME.staticColor]);
      expect([find(/^σ = /).color, find(/^ω_d = /).color, find(/^1$/).color]).toEqual([THEME.dynamic, THEME.dynamic, THEME.mark]);
    }
  });
});

describe('s düzlemi metinleri', () => {
  const cells = (p: PoleZero, locked = false) => readoutRows(solve(p), locked).map((row) => squash(row.value));

  it('tablo: gösteri sonu, açılış, sıfırsız, eksende, sağda ve kilitli durum', () => {
    expect(readoutRows(solve(OPEN), false).map((row) => [row.label, row.symbol])).toEqual([
      ['Sıfırın yeri', 'z'], ['Zarfın zaman sabiti', '1/|σ|'], ['Salınımın periyodu', ''], ['Oturma süresi', ''], ['İlk hareket', ''], ['Son değer', ''],
    ]);
    expect(cells(SHOWN)).toEqual(['2,00 rad/s', '1,00 s', '2,09 s', '4,7 s', '0,63 aşağı', '1,00']);
    expect(cells(OPEN)).toEqual(['−2,00 rad/s', '1,00 s', '2,09 s', '4,1 s', 'yukarı', '1,00']);
    expect(cells(at(-2, 2))).toEqual(['sıfır yok', '0,50 s', '3,14 s', '2,1 s', 'yukarı', '1,00']);
    expect(cells(at(0, 4, 0.5))).toEqual(['2,00 rad/s', '—', '1,57 s', '—', '1,24 aşağı', '—']);
    expect(cells(at(0.25, 2))).toEqual(['sıfır yok', '—', '3,14 s', '—', 'yukarı', '—']);
    expect(new Set(cells(SHOWN, true))).toEqual(new Set(['—']));
  });

  it('uyarı yalnızca kutuplar solda değilken çıkar; eksende büyümeden söz etmez', () => {
    expect(steps('sigma').filter((sigma) => alertText(solve(at(sigma, 2))) !== null)).toEqual([0, 0.25, 0.5]);
    expect(alertText(solve(at(0, 2)))).toBe('Kararsız: kutuplar tam düşey eksende. Salınım ne söner ne büyür; son değer yoktur.');
    expect(squash(alertText(solve(at(0.25, 2)))!)).toBe("Kararsız: kutuplar düşey eksenin sağında. Zarf 2,8 s'de iki katına çıkar; eğri grafikten taşar, son değer yoktur.");
    expect(squash(alertText(solve(at(0.5, 2)))!)).toContain("Zarf 1,4 s'de");
  });

  it('özet ve tuvalin adı her durumda doğrudur, her kontrolle değişir; kilitliyken cevabı söylemez', () => {
    const text = (p: PoleZero, locked = false) => squash(summaryText(solve(p), locked));
    const where = 'Kutuplar düşey eksenin 1,00 rad/s solunda, gerçek eksenin 3,00 rad/s üstünde ve altında;';
    expect(text(SHOWN)).toBe(`${where} sıfır düşey eksenin 2,00 rad/s sağında. Basamak cevabı önce 0,63 aşağı iner, sonra sönen bir salınımla 1'e oturur; oturma süresi 4,7 s.`);
    expect(text(OPEN)).toBe(`${where} sıfır düşey eksenin 2,00 rad/s solunda. Basamak cevabı hemen yukarı çıkar, sönen bir salınımla 1'e oturur; oturma süresi 4,1 s.`);
    expect(text(at(0, 2))).toBe('Kutuplar tam düşey eksende, gerçek eksenin 2,00 rad/s üstünde ve altında; sıfır yok. Basamak cevabı hemen yukarı çıkar, boyu değişmeyen bir salınım yapar; sistem kararsızdır.');
    expect(text(at(0.25, 2, 0.5))).toContain('sonra büyüyen bir salınımla grafikten taşar; sistem kararsızdır.');
    expect(new Set([SHOWN, at(-1, 3, 0.48), at(-1, 3.25, 0.5), at(-1.25, 3, 0.5)].map((p) => text(p))).size).toBe(4);
    expect(text(OPEN, true)).toBe(`${where} sıfır düşey eksenin 2,00 rad/s solunda.`);
    const label = squash(stageLabel(solve(OPEN), true));
    expect(label).toMatch(/^s düzleminin haritası ve basamak cevabının grafiği\. .*Grafik boştur; eğri ve okumalar tahminden sonra görünür\.$/);
    expect(label).not.toMatch(/aşağı|yukarı|oturur|taşar|sön/);
    expect(squash(stageLabel(solve(SHOWN), false))).toBe(`s düzleminin haritası ve basamak cevabının grafiği. ${text(SHOWN)}`);
  });
});
