import { describe, expect, it } from 'vitest';
import { REST_TIME, computeLayout, type Layout } from '@/components/sims/stall/geometry';
import { collisions, obstaclesOf, placeLabels } from '@/components/sims/stall/labels';
import { LEGEND, drawScene } from '@/components/sims/stall/renderer';
import { stage } from '@/components/sims/stall/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/stall/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { stallSim, type StallParams } from '@/lib/sim/stall.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 262: 320 px telefon; 330: 390 px; 519/520 ve 639/640: eşiklerin iki yanı; 640 ve üstü: eğri kanadın yanında */
const WIDTHS = [262, 288, 330, 358, 420, 519, 520, 600, 639, 640, 760, 860];
const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const ANGLES = Array.from({ length: 21 }, (_, alpha) => alpha);
const SPEEDS = Array.from({ length: 21 }, (_, i) => 30 + i);
/** Çırpınmanın anları [s]: iki periyodu da (0,52 s ve 1,26 s) kapsar */
const TIMES = Array.from({ length: 16 }, (_, i) => REST_TIME + 0.09 * i);
const solve = (p: StallParams) => stallSim.solve({ ...p });
const sceneOf = (p: StallParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');
/** Tablonun satırları öğrencinin okuduğu gibi: ad, simge (alt simge `_` ile) ve değer */
const tableOf = (p: StallParams, locked = false) =>
  readoutRows(solve(p), locked).map(({ label, symbol, sub, after, value }) => `${plain(`${label} ${symbol}${sub && `_${sub}`}${after}`).trim()}: ${plain(value)}`);

/** Ürünün fiziğinden bağımsız ikinci yol: bağıntılar burada elle yazılır. */
const separation = (a: number) => (a <= 15 ? 1 - 0.3 * Math.exp((a - 15) / 3) : 0.04 + 0.66 * Math.exp((15 - a) / 2.3));
const coefficient = (a: number) => ((2 * Math.PI * a * Math.PI) / 180) * ((1 + Math.sqrt(separation(a))) / 2) ** 2;
const lift = (a: number, v: number) => 0.6 * v ** 2 * coefficient(a);

const THEME = { text: '#ffffff', muted: '#aaaaaa', surface: '#121212', warn: '#ffff00', elevation: '#00ff00', mark: '#ff00aa', dynamic: '#ff8800' } as Theme;

type Pair = readonly [number, number];
const middle = ({ left, right, top, bottom }: DrawnShape): Pair => [(left + right) / 2, (top + bottom) / 2];

function draw(p: StallParams, { width = 330, locked = false, time = REST_TIME } = {}) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME, time);
  const { shapes, texts } = recording;
  const strokes = (color: string, lineWidth: number) => shapes.filter((shape) => shape.kind === 'stroke' && shape.color === color && shape.lineWidth === lineWidth);
  const fills = (color: string, points: number) => shapes.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === points);
  const discs = (color: string, radius: number) => fills(color, 2).filter(({ left, right }) => Math.abs(right - left - 2 * radius) < 1e-9);
  const [chord, level] = strokes('rgb(170 170 170 / 0.7)', 1);
  // Veterin iki ucu çizimden: yerler bununla kanadın kendi eksenlerine çevrilir.
  const [tail, nose] = chord!.points as unknown as [Pair, Pair];
  const long = Math.hypot(tail[0] - nose[0], tail[1] - nose[1]);
  const [ux, uy] = [(tail[0] - nose[0]) / long, (tail[1] - nose[1]) / long];
  /** Burundan veter boyunca pay ve vetere dik uzaklık (üst yüz artı), veter birimi */
  const local = ([x, y]: Pair): Pair => [((x - nose[0]) * ux + (y - nose[1]) * uy) / long, ((x - nose[0]) * uy - (y - nose[1]) * ux) / long];
  const levels = shapes.filter(({ kind, color }) => kind === 'stroke' && color === 'rgb(170 170 170 / 0.2)').map(({ top }) => top);
  const axis = strokes('rgb(170 170 170 / 0.6)', 1.5)[0]!;
  return {
    l,
    shapes,
    texts,
    said: texts.map(({ text }) => plain(text)),
    tail,
    nose,
    long,
    local,
    level: level!,
    arc: strokes(THEME.muted, 1.5)[0]!,
    outline: strokes(THEME.text, 1.5)[0]!,
    tufts: shapes.filter(({ kind, lineWidth, points, color }) => kind === 'stroke' && lineWidth === 2.5 && points.length === 13 && color !== THEME.mark),
    separation: discs(THEME.warn, 4.5),
    region: shapes.filter(({ kind, color }) => kind === 'fill' && color.startsWith('gradient')),
    lift: { head: fills(THEME.mark, 3), shaft: strokes(THEME.mark, 4), base: discs(THEME.mark, 3) },
    wind: { head: fills(THEME.dynamic, 3), shaft: strokes(THEME.dynamic, 3) },
    weight: strokes('rgb(255 255 255 / 0.75)', 1.5),
    curve: strokes(THEME.mark, 2.5),
    dot: discs(THEME.mark, 4.5),
    critical: strokes(THEME.warn, 1.5),
    stall: fills('rgb(255 255 0 / 0.14)', 4),
    /** Eğrinin eksenleri: c_l = 0,5 ve 1 çizgilerinin arası, açı ekseninin iki ucu */
    onAxes: ([x, y]: Pair): Pair => [(20 * (x - axis.left)) / (axis.right - axis.left), (0.5 * (axis.top - y)) / (levels[0]! - levels[1]!)],
  };
}

describe('perdövites görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, kanada, çırpınan ipliklere, oklara, çizgilere, eğriye ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const alpha of ANGLES) {
      const obstacles = obstaclesOf(l, alpha, TIMES);
      for (const v of SPEEDS)
        for (const locked of [false, true]) {
          const s = sceneOf({ alpha, v }, locked);
          for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
            for (const hit of collisions(l, s, placeLabels(l, s, measure), obstacles)) found.set(`${m} ${hit}`, `${alpha}° ${v} m/s`);
        }
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('kanat, iplikler, oklar ve eğri aralığın uçlarında da tuvalin içindedir', () => {
    const wrong: string[] = [];
    for (const width of WIDTHS)
      for (const alpha of [0, 9, 15, 20])
        for (const v of [30, 50])
          for (const time of TIMES.slice(0, 6)) {
            const { shapes, l } = draw({ alpha, v }, { width, time });
            if (shapes.some(({ left, right, top, bottom }) => left < 0 || right > l.width || top < 0 || bottom > l.height)) wrong.push(`${width} ${alpha}° ${v}`);
          }
    expect(wrong).toEqual([]);
  });

  it('telefonda ana etki: gösteride ayrılma noktası 390 px\'te 150, 320 px\'te 120 pikselden çok kaçar', () => {
    for (const [width, least] of [[330, 150], [262, 120]] as const) {
      const at = (alpha: number) => middle(draw({ alpha, v: 38 }, { width }).separation[0]!)[0];
      expect(at(12) - at(18), String(width)).toBeGreaterThan(least);
    }
  });
});

describe('perdövites görünümü: kanat ve iplikler', () => {
  it('burun yukarı kalkar: veter yatayla hücum açısı kadar açı yapar, hava soldan gelir, çeyrek veter noktası yerinde durur', () => {
    const pivots = new Set<string>();
    for (const alpha of ANGLES) {
      const { tail, nose, long, outline, l, level, arc, wind } = draw({ alpha, v: 38 }, { width: 760 });
      expect(nose[0]).toBeLessThan(tail[0]);
      expect((Math.atan2(tail[1] - nose[1], tail[0] - nose[0]) * 180) / Math.PI, String(alpha)).toBeCloseTo(alpha, 9);
      if (alpha > 0) expect(nose[1]).toBeLessThan(tail[1]);
      pivots.add([0, 1].map((i) => (nose[i]! + 0.25 * (tail[i]! - nose[i]!)).toFixed(6)).join(' '));
      expect(long).toBeCloseTo(l.chord, 9);
      // Kanadın dış çizgisi Kanat sayfasınınki: kalınlık veterin yaklaşık %12'si, iki yüz simetrik
      const { local } = draw({ alpha, v: 38 }, { width: 760 });
      const heights = outline.points.map((point) => local(point)[1]);
      expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(0.118, 2);
      expect(Math.max(...heights) + Math.min(...heights)).toBeCloseTo(0, 9);
      // Açının yayı hava yönündeki kesik çizgiden vetere uzanır, ikisi de firar kenarından çıkar.
      expect(level.points[0]).toEqual([...tail]);
      expect([level.top, level.bottom, level.left < tail[0]]).toEqual([tail[1], tail[1], true]);
      const spread = arc.points.map(([x, y]) => (Math.atan2(tail[1] - y, tail[0] - x) * 180) / Math.PI);
      expect([spread[0], spread.at(-1)]).toEqual([expect.closeTo(0, 6), expect.closeTo(alpha, 6)]);
      // Hava oku sağa, kanada doğru bakar.
      const [tip, a, b] = wind.head[0]!.points as unknown as [Pair, Pair, Pair];
      expect(tip[0]).toBeGreaterThan(Math.max(a[0], b[0]));
      expect([wind.shaft[0]!.top, wind.shaft[0]!.bottom]).toEqual([tip[1], tip[1]]);
    }
    expect(pivots.size).toBe(1);
  });

  it('on iplik veterin %5\'inden %95\'ine dizilir; ayrılma noktasının önündekiler yeşil ve yatık, ardındakiler sarı ve ayaktadır', () => {
    for (const alpha of ANGLES)
      for (const time of TIMES) {
        const { tufts, local, outline } = draw({ alpha, v: 38 }, { width: 760, time });
        const upper = outline.points.slice(0, 81).map((point) => local(point));
        const surfaceAt = (x: number) => {
          const i = Math.max(1, upper.findIndex(([at]) => at <= x));
          const [a, b] = [upper[i - 1]!, upper[i]!];
          return x >= 1 ? 0 : a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
        };
        expect(tufts).toHaveLength(10);
        for (const [i, { points, color }] of tufts.entries()) {
          const where = `${alpha}° iplik ${i} t=${time.toFixed(2)}`;
          const strand = points.map((point) => local(point));
          const root = strand[0]!;
          expect(root[0], where).toBeCloseTo((5 + 10 * i) / 100, 6);
          expect(root[1], where).toBeCloseTo(surfaceAt(root[0]), 3);
          const up = (5 + 10 * i) / 100 > separation(alpha);
          expect(color, where).toBe(up ? THEME.warn : THEME.elevation);
          const tip = strand.at(-1)!;
          const height = tip[1] - surfaceAt(tip[0]);
          // Yatan iplik firar kenarına doğru uzanır ve yüzeyden veterin %1'i kadar bile ayrılmaz; ayaktakinin ucu yüzeyden uzaktır.
          if (up) expect(height, where).toBeGreaterThan(0.03);
          else {
            expect(tip[0] - root[0], where).toBeCloseTo(0.08, 6);
            for (const [x, h] of strand) expect(h - surfaceAt(x), where).toBeLessThan(0.01);
          }
          for (const [x, h] of strand.slice(1)) expect(h, where).toBeGreaterThan(surfaceAt(x) - 1e-3);
        }
      }
  });

  it('ayrılma noktası üst yüzde, yatan son iplik ile kalkan ilk ipliğin arasındadır; kopuk bölge ondan firar kenarına ve ötesine uzanır', () => {
    for (const alpha of ANGLES) {
      const { separation: marks, region, local, tufts, l, tail } = draw({ alpha, v: 38 }, { width: 760 });
      expect([marks.length, region.length]).toEqual([1, 1]);
      const dot = middle(marks[0]!);
      expect(local(dot)[0], String(alpha)).toBeCloseTo(separation(alpha), 6);
      expect(local(dot)[1]).toBeGreaterThanOrEqual(0);
      for (const { points, color } of tufts) expect(local(points[0]!)[0] < local(dot)[0]).toBe(color === THEME.elevation);
      expect(region[0]!.left).toBeCloseTo(dot[0], 6);
      expect(region[0]!.top).toBeCloseTo(dot[1], 6);
      expect(region[0]!.right).toBe(l.edge);
      expect(region[0]!.bottom).toBeGreaterThanOrEqual(tail[1] - 1e-6);
    }
  });

  it('ayaktaki iplikler zamanla çırpınır, aynı an aynı kareyi verir; durağan kare de belirlenimlidir', () => {
    const tips = (time: number) => draw({ alpha: 18, v: 38 }, { time }).tufts.map(({ points }) => points.at(-1)!);
    expect(tips(1)).toEqual(tips(1));
    const [first, second] = [tips(1), tips(1.13)];
    const moved = first.map(([x, y], i) => Math.hypot(x - second[i]![0], y - second[i]![1]));
    // Yatan iki iplik bir pikselden az kıpırdar, ayaktaki sekizin her biri daha çok oynar.
    expect(moved.slice(0, 2).every((step) => step < 1)).toBe(true);
    expect(Math.min(...moved.slice(2))).toBeGreaterThan(Math.max(...moved.slice(0, 2)));
  });
});

describe('perdövites görünümü: taşıma, ağırlık ve eğri', () => {
  it('taşıma oku yukarı bakar, sabit ölçektedir ve ağırlık çizgisini ancak taşıma 1000 N/m\'yi geçince aşar', () => {
    for (const width of [330, 760]) {
      const scales: number[] = [];
      for (const alpha of ANGLES.slice(1))
        for (const v of [30, 38, 50]) {
          const { lift: arrow, weight, l } = draw({ alpha, v }, { width });
          const [tip, a, b] = arrow.head[0]!.points as unknown as [Pair, Pair, Pair];
          const base = middle(arrow.base[0]!);
          const where = `${alpha}° ${v} m/s`;
          expect(tip[1], where).toBeLessThan(Math.min(a[1], b[1]));
          expect(tip[0], where).toBeCloseTo(base[0], 9);
          scales.push((base[1] - tip[1]) / lift(alpha, v));
          expect(tip[1] < weight[0]!.top, where).toBe(lift(alpha, v) > 1000);
          expect((base[1] - weight[0]!.top) / 1000, where).toBeCloseTo(scales.at(-1)!, 6);
          expect(weight[0]!.dash.length).toBeGreaterThan(0);
          expect([weight[0]!.left, weight[0]!.right]).toEqual([l.wind.x, l.edge - 6]);
        }
      for (const scale of scales) expect(scale).toBeCloseTo(scales[0]!, 9);
    }
    // Taşıma yokken ok çizilmez.
    const { lift: none } = draw({ alpha: 0, v: 50 });
    expect([none.head, none.shaft]).toEqual([[], []]);
  });

  it('hava oku hızla orantılı uzar; hız iplikleri, ayrılma noktasını ve eğrideki noktayı oynatmaz', () => {
    const lengths = [30, 40, 50].map((v) => {
      const { wind } = draw({ alpha: 12, v });
      return (wind.head[0]!.points[0]![0] - wind.shaft[0]!.left) / v;
    });
    for (const length of lengths) expect(length).toBeCloseTo(lengths[0]!, 9);
    for (const alpha of [7, 12, 18]) {
      const [slow, fast] = [draw({ alpha, v: 30 }), draw({ alpha, v: 50 })];
      for (const key of ['tufts', 'separation', 'region', 'curve', 'dot', 'outline'] as const) expect(fast[key], `${alpha}° ${key}`).toEqual(slow[key]);
      expect(fast.lift.head).not.toEqual(slow.lift.head);
    }
  });

  it('eğri elle hesaplanan katsayıdır: tepesi kritik açının çizgisindedir, ötesi boyalıdır, nokta o anki açıdadır', () => {
    for (const width of [330, 760])
      for (const alpha of ANGLES) {
        const { curve, dot, critical, stall, onAxes } = draw({ alpha, v: 38 }, { width });
        const points = curve[0]!.points.map((point) => onAxes(point));
        for (const [a, c] of points) expect(c).toBeCloseTo(coefficient(a), 6);
        const peak = points.reduce((best, point) => (point[1] > best[1] ? point : best));
        expect(peak[0]).toBeCloseTo(15, 6);
        expect([onAxes([critical[0]!.left, 0])[0], critical[0]!.dash.length > 0]).toEqual([expect.closeTo(15, 6), true]);
        expect([onAxes([stall[0]!.left, 0])[0], onAxes([stall[0]!.right, 0])[0]]).toEqual([expect.closeTo(15, 6), expect.closeTo(20, 6)]);
        const [a, c] = onAxes(middle(dot[0]!));
        expect([a, c], String(alpha)).toEqual([expect.closeTo(alpha, 6), expect.closeTo(coefficient(alpha), 6)]);
        expect(middle(dot[0]!)[0] > stall[0]!.left + 1e-6).toBe(alpha > 15);
      }
  });

  it('eğri dar tuvalde kanadın altında, geniş tuvalde yanındadır; açı ekseni soldan sağa 0\'dan 20\'ye yazılır', () => {
    for (const [width, beside] of [[330, false], [639, false], [640, true], [860, true]] as const) {
      const { curve, l, outline, texts } = draw({ alpha: 12, v: 38 }, { width });
      expect(curve[0]!.left > Math.max(...outline.points.map(([x]) => x)), String(width)).toBe(beside);
      expect(curve[0]!.top > outline.bottom, String(width)).toBe(!beside);
      const ticks = ['0°', '5°', '10°', '15°', '20°'].map((text) => texts.find((entry) => entry.text === text)!);
      for (const [i, tick] of ticks.slice(1).entries()) expect(tick.left).toBeGreaterThan(ticks[i]!.right);
      expect(l.curve.base).toBeLessThan(ticks[0]!.top);
    }
  });
});

describe('perdövites görünümü: kilit ve metin', () => {
  it('kilitliyken taşıma oku, eğri, nokta, kritik açı ve okumalar yoktur; açılıştaki kanat ve iplikler çizilir', () => {
    const { said, lift: arrow, curve, dot, critical, stall, tufts } = draw({ alpha: 18, v: 38 }, { width: 760, locked: true });
    expect(said).toEqual(['hava 38 m/s', 'ağırlık 1000 N/m', 'hücum açısı 18°', 'Taşıma katsayısı', '0,5', '1,0', '0°', '5°', '10°', '15°', '20°']);
    expect([arrow.head, arrow.shaft, arrow.base, curve, dot, critical, stall]).toEqual([[], [], [], [], [], [], []]);
    expect(tufts.filter(({ color }) => color === THEME.warn)).toHaveLength(8);
    expect(tableOf({ alpha: 18, v: 38 }, true)).toEqual([
      `Taşıma L′: ${HIDDEN}`, 'Ağırlık W′: 1000 N/m', `Taşıma katsayısı c_l: ${HIDDEN}`, `Ayrılma noktası x_a/c: ${HIDDEN}`, `Kanat: ${HIDDEN}`,
      `Bu açıda ağırlığı taşıyan hız: ${HIDDEN}`, 'Veter, hava yoğunluğu: 1 m; 1,2 kg/m³',
    ]);
    const q = solve({ alpha: 18, v: 38 });
    expect(plain(stageLabel(q, true))).toBe('Yandan görülen simetrik bir kanat kesiti: burun 18° yukarı, hava soldan geliyor. Üst yüzünde firar kenarından başlayarak on iplikten 8 tanesi ayakta. Okumalar tahminden sonra görünür.');
    expect(plain(summaryText(q, true))).toBe('Kanatta burun 18° yukarı, hava 38 m/s.');
  });

  it('tablo her değeri kendi adı ve simgesiyle yazar; tuvaldeki değerler tablodakilerdir, yazılar temsil ettikleri çizimin rengindedir', () => {
    expect(tableOf({ alpha: 12, v: 38 })).toEqual([
      'Taşıma L′: 1076 N/m', 'Ağırlık W′: 1000 N/m', 'Taşıma katsayısı c_l: 1,24', 'Ayrılma noktası x_a/c: 0,89', 'Kanat: kritik açının altında',
      'Bu açıda ağırlığı taşıyan hız: 36,6 m/s', 'Veter, hava yoğunluğu: 1 m; 1,2 kg/m³',
    ]);
    const cells = (p: StallParams) => readoutRows(solve(p), false).map(({ value }) => plain(value));
    expect(cells({ alpha: 18, v: 50 })).toEqual(['1595 N/m', '1000 N/m', '1,06', '0,22', 'perdöviteste', '39,6 m/s', '1 m; 1,2 kg/m³']);
    expect(cells({ alpha: 15, v: 38 }).slice(3, 6)).toEqual(['0,70', 'kritik açıda', '34,7 m/s']);
    expect(cells({ alpha: 0, v: 30 })).toEqual(['0 N/m', '1000 N/m', '0,00', '1,00', 'kritik açının altında', 'yok', '1 m; 1,2 kg/m³']);
    for (const alpha of ANGLES)
      for (const v of [30, 38, 50]) {
        const { said, texts } = draw({ alpha, v }, { width: 760 });
        const [taken, weight, , , state] = cells({ alpha, v }) as [string, string, string, string, string];
        expect(said, `${alpha}° ${v}`).toEqual(expect.arrayContaining([`hava ${v} m/s`, `taşıma ${taken}`, `ağırlık ${weight}`, `hücum açısı ${alpha}°`, 'kritik açı 15°']));
        expect(said.includes(state), `${alpha}° ${v}`).toBe(alpha >= 15);
        const colorOf = (start: string) => texts.find((entry) => entry.text.startsWith(start))!.color;
        expect(['hava', 'taşıma', 'ağırlık', 'Taşıma katsayısı', 'kritik açı 15'].map(colorOf)).toEqual([THEME.dynamic, THEME.mark, THEME.text, THEME.mark, THEME.warn]);
      }
    // Dar tuvalde havanın yazısı taşıma okuna değmesin diye kısalır.
    expect(draw({ alpha: 18, v: 38 }, { width: 262 }).said).toEqual(expect.arrayContaining(['38 m/s', 'Taşıma katsayısı', 'perdöviteste']));
  });

  it('lejant her rengin neyi gösterdiğini söyler', () => {
    expect(LEGEND.map((item) => [item.swatch, item.text])).toEqual([
      ['lying', 'Yatan iplik: akış yapışık'],
      ['raised', 'Kalkan iplik: akış kopuk (biçimi şematik)'],
      ['point', 'Ayrılma noktası'],
      ['lift', 'Taşıma: ok ve katsayı eğrisi'],
      ['weight', 'Ağırlık: taşıma okunun yetişeceği çizgi'],
      ['wind', 'Gelen hava, hızı V'],
    ]);
  });

  it('özet ve tuvalin adı her durumda doğrudur, aralığın uçlarında da; özet her kontrolle değişir', () => {
    const summary = (alpha: number, v: number) => plain(summaryText(solve({ alpha, v }), false));
    expect(summary(12, 38)).toBe('Kanatta burun 12° yukarı, hava 38 m/s: kanat kritik açının altında, taşıma 1076 N/m, 1000 N/m ağırlığa yetiyor; firar kenarından başlayarak on iplikten 1 tanesi ayakta.');
    expect(summary(0, 30)).toBe('Kanatta veter akışa paralel, hava 30 m/s: kanat kritik açının altında, taşıma 0 N/m, 1000 N/m ağırlığa yetmiyor; on ipliğin hepsi yüzeye yatık.');
    expect(summary(20, 30)).toBe('Kanatta burun 20° yukarı, hava 30 m/s: kanat perdöviteste, taşıma 531 N/m, 1000 N/m ağırlığa yetmiyor; firar kenarından başlayarak on iplikten 9 tanesi ayakta.');
    for (const [alpha, v] of [[13, 38], [12, 39]] as const) expect(summary(alpha, v)).not.toBe(summary(12, 38));
    for (const alpha of ANGLES)
      for (const v of SPEEDS) {
        const label = plain(stageLabel(solve({ alpha, v }), false));
        const where = `${alpha}° ${v} m/s`;
        const up = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95].filter((x) => x / 100 > separation(alpha)).length;
        expect(label.includes(up === 0 ? 'on ipliğin hepsi yüzeye yatık' : `on iplikten ${up} tanesi ayakta`), where).toBe(true);
        expect(label.includes('Taşıma sıfır, ok yok'), where).toBe(alpha === 0);
        expect(label.includes('ağırlık çizgisini geçiyor'), where).toBe(lift(alpha, v) > 1000);
        expect(label.includes('ağırlık çizgisini geçemiyor'), where).toBe(alpha > 0 && lift(alpha, v) < 1000);
        expect(label.endsWith(`nokta ${alpha < 15 ? 'tepenin solunda' : alpha === 15 ? 'tepede' : 'tepenin sağında'}.`), where).toBe(true);
      }
  });
});
