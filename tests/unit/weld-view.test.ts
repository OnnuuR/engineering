import { describe, expect, it } from 'vitest';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout } from '@/components/sims/weld/geometry';
import { collisions, placeLabels } from '@/components/sims/weld/labels';
import { GLOW, LEGEND, STEEL, drawScene } from '@/components/sims/weld/renderer';
import { stage } from '@/components/sims/weld/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/weld/text';
import { weldSim, type WeldParams } from '@/lib/sim/weld.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 260: 320 px telefon; 330: 390 px; 519/520: dar düzenin eşiği; 840: 1280 px'lik ekran */
const WIDTHS = [260, 288, 300, 330, 358, 370, 420, 519, 520, 584, 640, 700, 760, 840, 872];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const GRID: WeldParams[] = Array.from({ length: 11 }, (_, i) => 10 + 2 * i).flatMap((t) =>
  [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2].flatMap((heat) => Array.from({ length: 14 }, (_, i) => ({ t, heat, t0: 20 + 10 * i }))),
);
const OPEN: WeldParams = { t: 10, heat: 1, t0: 20 };
const SHOWN: WeldParams = { t: 30, heat: 1, t0: 20 };
/** Açılış, gösteri sonu, ön ısıtmalı kalın levha, aralığın iki ucu ve dar ama yavaş soğuyan ITAB */
const CASES: WeldParams[] = [OPEN, SHOWN, { t: 30, heat: 1, t0: 140 }, { t: 10, heat: 1.2, t0: 150 }, { t: 30, heat: 0.6, t0: 20 }, { t: 12, heat: 0.8, t0: 20 }];
const solve = (p: WeldParams) => weldSim.solve({ ...p });
const sceneOf = (p: WeldParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');
const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');

const THEME = { text: '#ffffff', muted: '#aaaaaa', dynamic: '#ff8800', loss: '#888899', staticColor: '#0000ff', mark: '#ff00ff' } as Theme;

/** Ürünün fiziğinden bağımsız ikinci yol: ±24 ayna eşi ve düz arama; uzunluk mm, süre s. */
function own({ t, heat, t0 }: WeldParams) {
  const at = (x: number, y: number, z: number): number => {
    let sum = 0;
    for (let m = -24; m <= 24; m++) {
      const r = Math.hypot(x, y, z - 2 * m * t);
      sum += Math.exp((-5 * 0.0045 * (x + r)) / (2 * 0.041)) / r;
    }
    return t0 + ((5000 * heat) / (2 * Math.PI * 0.041)) * sum;
  };
  const falling = (f: (value: number) => number, low: number, high: number): number => {
    let [near, far] = [low, high];
    for (let i = 0; i < 45; i++) [near, far] = f((near + far) / 2) > 0 ? [(near + far) / 2, far] : [near, (near + far) / 2];
    return near;
  };
  const peak = (y: number, z: number): number => {
    let [best, from] = [-Infinity, 0];
    for (let x = 0; x < 45; x += 0.5) if (at(-x, y, z) > best) [best, from] = [at(-x, y, z), x];
    for (let step = 0.25; step > 0.01; step /= 2) for (const x of [from - step, from + step]) if (at(-x, y, z) > best) [best, from] = [at(-x, y, z), x];
    return best;
  };
  const tail = (temperature: number) => falling((behind) => at(-behind, 0, 0) - temperature, 0.5, 400);
  const half = (temperature: number, z = 0) => falling((y) => peak(y, z) - temperature, 0.01, 25);
  return { tail, half, t85: (tail(500) - tail(800)) / 5 };
}

function draw(p: WeldParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes, texts } = recording;
  const of = (kind: DrawnShape['kind'], color: string) => shapes.filter((entry) => entry.kind === kind && entry.color === color);
  /** Dolu çokgen: kuyruğun ve kesitin bölgeleri çok köşelidir. */
  const region = (color: string) => of('fill', color).filter(({ points }) => points.length > 20);
  const plates = of('fillRect', STEEL.fill);
  const strip = shapes.filter(({ kind, top, bottom }) => kind === 'fillRect' && top === l.strip.top && bottom === l.strip.bottom);
  const inTop = ({ top, bottom }: DrawnShape) => top > l.top.plate.top && bottom < l.top.plate.bottom;
  return {
    l,
    shapes,
    texts,
    said: texts.map(({ text }) => plain(text)),
    find: (name: RegExp) => texts.find(({ text }) => name.test(plain(text)))!,
    plates,
    region,
    comet: { band: region(THEME.dynamic)[0]!, hot: region(GLOW.hot)[0]!, liquid: region(GLOW.liquid)[0]! },
    /** İz: arkın ardında, kuyruğun altından çıkan dikdörtgenler */
    trail: { bead: of('fillRect', THEME.loss).find(inTop)!, haz: shapes.filter((entry) => entry.kind === 'fillRect' && inTop(entry) && entry.color !== THEME.loss) },
    /** Kesitte dolu iki bölge: önce ITAB, üstüne dikiş */
    section: shapes.filter(({ kind, points, top }) => kind === 'fill' && points.length > 20 && Math.abs(top - l.section.surface) < 1e-6),
    /** Parlak baş: en küçük beyaz daire */
    arc: of('fill', '#ffffff').filter(({ points }) => points.length === 2).sort((a, b) => a.right - a.left - (b.right - b.left))[0]!,
    strip,
    marker: of('fill', THEME.text).find(({ points }) => points.length === 3)!,
    /** Yatay ölçü çizgileri */
    span: of('stroke', THEME.dynamic).filter(({ top, bottom }) => top === bottom),
    rule: of('stroke', THEME.text).filter(({ top, bottom, points }) => top === bottom && points.length === 2),
    arrow: of('stroke', THEME.muted),
  };
}
const centre = ({ left, right }: { left: number; right: number }) => (left + right) / 2;
const channels = (color: string) => (color.match(/\d+/g) ?? []).map(Number) as [number, number, number];

describe('kaynak görünümü: yerleşim', () => {
  const scenes = GRID.map((p) => ({ p, s: sceneOf(p) }));

  it.each(WIDTHS)('yazılar birbirine, levhalara, ölçü çizgilerine, şeride ve kenara binmez: %i px, 1078 ayar', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const { p, s } of scenes) for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabittir: milimetre her ayarda aynı pikseldir; en uzun kuyruk ve en kalın levha tuvale sığar', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const depths = [10, 18, 30].map((t) => {
        const plate = draw({ ...OPEN, t }, width).plates.at(-1)!;
        return (plate.bottom - plate.top) / t;
      });
      for (const depth of depths) expect(depth, `${width} px`).toBeCloseTo(l.section.scale, 9);
      // Kesitin milimetresi üstten bakışınkinden büyüktür: başlığı bunu söyler.
      expect(l.section.scale).toBeGreaterThan(l.top.scale);
      const longest = draw({ t: 10, heat: 1.2, t0: 150 }, width);
      expect(longest.comet.band.left).toBeGreaterThanOrEqual(8);
      expect(longest.comet.band.top).toBeGreaterThan(l.top.plate.top + 3);
      expect(longest.comet.band.bottom).toBeLessThan(l.top.plate.bottom - 3);
      expect(draw({ t: 30, heat: 1.2, t0: 150 }, width).plates.at(-1)!.bottom).toBeLessThan(l.strip.top - 12);
    }
    expect(layoutAt(330).section.scale).toBeGreaterThan(6);
    expect(layoutAt(260).section.scale).toBeGreaterThan(5.9);
  });

  it('390 px telefonda ana etki: turuncu parça 68 pikselden 19 piksele iner, işaret 120 pikselden çok sola kayar', () => {
    const [open, shown] = [draw(OPEN), draw(SHOWN)];
    const length = ({ span }: typeof open) => span[0]!.right - span[0]!.left;
    expect(length(open)).toBeGreaterThan(65);
    expect(length(shown)).toBeLessThan(20);
    expect(centre(open.marker) - centre(shown.marker)).toBeGreaterThan(120);
    // 320 px'te oran aynıdır: 3,7 kat.
    expect(length(draw(OPEN, 260)) / length(draw(SHOWN, 260))).toBeCloseTo(3.7, 1);
  });
});

describe('kaynak görünümü: çizim modelin söylediğini söyler', () => {
  it('kuyruk arkın arkasındadır: ok sağı gösterir, 1500, 800 ve 500 °C\'nin uçları arkın solunda ve modelin verdiği uzaklıktadır', () => {
    for (const width of [260, 330, 840])
      for (const p of CASES) {
        const { l, arc, arrow, comet } = draw(p, width);
        const where = `${width} px ${JSON.stringify(p)}`;
        // Okun yönü: gövde iki noktalı, uç üç noktalıdır; ucun ortadaki noktası gövdenin sağ ucundadır.
        const [shaft, head] = [arrow.find(({ points }) => points.length === 2)!, arrow.find(({ points }) => points.length === 3)!];
        const tip = head.points[1]![0];
        const heading = Math.sign(tip - centre(shaft));
        expect([heading, tip > head.points[0]![0], tip > head.points[2]![0]], where).toEqual([1, true, true]);
        const { tail } = own(p);
        for (const [name, temperature] of [['liquid', 1500], ['hot', 800], ['band', 500]] as const) {
          const far = heading > 0 ? comet[name].left : comet[name].right;
          expect((centre(arc) - far) / l.top.scale, `${where} ${temperature}`).toBeCloseTo(heading * tail(temperature), 1);
          // Arkın önünde ısınan yer kuyruktan çok kısadır.
          expect(comet[name].right - centre(arc)).toBeLessThan((centre(arc) - comet[name].left) / 3);
        }
        // Sıcak olan soğuğun içindedir ve üstüne çizilir.
        expect(comet.liquid.left).toBeGreaterThan(comet.hot.left);
        expect(comet.hot.left).toBeGreaterThan(comet.band.left);
      }
    const { shapes, comet } = draw(OPEN);
    expect([comet.band, comet.hot, comet.liquid].map((entry) => shapes.indexOf(entry))).toEqual([comet.band, comet.hot, comet.liquid].map((entry) => shapes.indexOf(entry)).sort((a, b) => a - b));
  });

  it('ölçü çizgisi 800 °C ile 500 °C arasındaki parçadır: boyu süre × 5 mm/s, altındaki yazı tablodaki süre', () => {
    for (const width of [260, 330, 840])
      for (const p of CASES) {
        const { l, span, comet, find } = draw(p, width);
        const where = `${width} px ${JSON.stringify(p)}`;
        expect(span, where).toHaveLength(1);
        const [ruler] = span as [DrawnShape];
        expect([ruler.left, ruler.right], where).toEqual([expect.closeTo(comet.band.left, 6), expect.closeTo(comet.hot.left, 6)]);
        const { t85 } = own(p);
        expect((ruler.right - ruler.left) / l.top.scale / 5, where).toBeCloseTo(t85, 1);
        const said = find(/\d s$/u);
        expect(plain(said.text), where).toMatch(new RegExp(`(?:^800 °C'den 500 °C'ye|^t₈/₅ =) ${comma(t85, 1)} s$`, 'u'));
        expect(said.color).toBe(THEME.dynamic);
        expect(said.top - ruler.bottom, where).toBeGreaterThan(0);
        expect(said.top - ruler.bottom, where).toBeLessThan(14);
        // Yazı ölçtüğü parçanın altındadır: yatayda onunla örtüşür.
        expect(Math.min(said.right, ruler.right) - Math.max(said.left, ruler.left), where).toBeGreaterThan(0);
      }
  });

  it('kesit: dikişin ve ITAB\'ın sınırları modelin 1500 ve 727 °C sınırlarıdır; ölçü çizgisi tam ITAB\'ın üstündedir', () => {
    for (const p of CASES) {
      const { l, section, rule, plates, find } = draw(p);
      const where = JSON.stringify(p);
      const [haz, bead] = section as [DrawnShape, DrawnShape];
      expect(section, where).toHaveLength(2);
      const { half } = own(p);
      const [melted, outer] = [half(1500), half(727)];
      expect((bead.right - bead.left) / 2 / l.section.scale, where).toBeCloseTo(melted, 1);
      expect((haz.right - haz.left) / 2 / l.section.scale, where).toBeCloseTo(outer, 1);
      expect(centre(bead)).toBeCloseTo(centre(haz), 6);
      // Derinlik: 727 °C alt yüze varıyorsa ITAB levhayı baştan başa geçer, varmıyorsa içeride biter.
      const plate = plates.at(-1)!;
      const through = half(727, p.t) > 0.05;
      if (through) expect(haz.bottom, where).toBeCloseTo(plate.bottom, 6);
      else expect(haz.bottom, where).toBeLessThan(plate.bottom - 1);
      expect(bead.bottom, where).toBeLessThan(haz.bottom);
      expect(through, where).toBe(p.t === 10);
      expect([rule[0]!.left, rule[0]!.right], where).toEqual([expect.closeTo(bead.right, 1), expect.closeTo(haz.right, 1)]);
      expect(plain(find(/^ITAB/u).text), where).toBe(`ITAB ${comma(outer - melted, 1)} mm`);
      expect(plain(find(/mm$/u).text), where).toBe(`kalınlık ${p.t} mm`);
    }
  });

  it('iz: dikiş ortada, ITAB iki yanında; genişlikleri kesittekidir ve arkın arkasında kalırlar', () => {
    for (const p of CASES) {
      const { l, trail, section, arc } = draw(p, 840);
      const [haz, bead] = section as [DrawnShape, DrawnShape];
      const [upper, lower] = trail.haz as [DrawnShape, DrawnShape];
      expect(trail.haz).toHaveLength(2);
      const k = l.top.scale / l.section.scale;
      expect(trail.bead.bottom - trail.bead.top).toBeCloseTo((bead.right - bead.left) * k, 1);
      expect(lower.bottom - upper.top).toBeCloseTo((haz.right - haz.left) * k, 1);
      expect([upper.bottom, lower.top]).toEqual([expect.closeTo(trail.bead.top, 6), expect.closeTo(trail.bead.bottom, 6)]);
      for (const strip of [upper, lower, trail.bead]) expect([strip.left, strip.right < centre(arc)]).toEqual([0, true]);
    }
  });

  it('ITAB\'ın rengi soğuma süresinden gelir: iz, kesit ve şeritte işaretin altı aynı renktir; süre kısaldıkça sert uca kayar', () => {
    for (const p of CASES) {
      const { trail, section, strip, marker } = draw(p);
      const [haz] = section as [DrawnShape];
      for (const entry of trail.haz) expect(entry.color, JSON.stringify(p)).toBe(haz.color);
      const under = strip.find(({ left, right }) => centre(marker) >= left && centre(marker) <= right)!;
      const gap = channels(under.color).map((value, i) => Math.abs(value - channels(haz.color)[i]!));
      expect(Math.max(...gap), JSON.stringify(p)).toBeLessThanOrEqual(6);
    }
    // Şeridin sert ucu soldadır ve pembedir (#ff00ff), yumuşak ucu sağdadır ve mavidir (#0000ff); adları da öyle.
    const { l, strip, find } = draw(OPEN, 840);
    expect(channels(strip[0]!.color)[0]).toBeGreaterThan(245);
    expect(channels(strip.at(-1)!.color)[0]).toBeLessThan(10);
    expect([strip[0]!.left, find(/sert$/u).left, find(/^çabuk soğudu/u).left]).toEqual([l.strip.left, l.strip.left, l.strip.left]);
    expect([find(/yumuşak$/u).right, find(/^yavaş soğudu/u).right]).toEqual([expect.closeTo(l.strip.right, 6), expect.closeTo(l.strip.right, 6)]);
    // Bütün ayarlarda: süresi kısa olanın işareti daha soldadır, ITAB'ı daha pembedir; iki uç da şeridin içindedir.
    const rows = GRID.filter(({ t0 }) => t0 % 30 === 20).map((p) => {
      const { marker, section } = draw(p, 840);
      return { t85: solve(p).t85 as number, x: centre(marker), red: channels(section[0]!.color)[0] };
    }).sort((a, b) => a.t85 - b.t85);
    const wrong = rows.slice(1).filter((row, i) => row.x < rows[i]!.x || row.red > rows[i]!.red);
    expect(wrong).toEqual([]);
    expect(rows[0]!.x).toBeGreaterThan(l.strip.left);
    expect(rows.at(-1)!.x).toBeLessThan(l.strip.right);
  });
});

describe('kaynak görünümü: kilit ve metin', () => {
  it('kilitliyken yalnızca levha ve ark vardır: kuyruk, iz, kesitte sınır, şerit ve yazı yoktur', () => {
    const { shapes, texts, plates, arc, strip, section } = draw(OPEN, 330, true);
    expect(texts).toEqual([]);
    expect([plates.length, strip, section]).toEqual([2, [], []]);
    expect(arc).toBeDefined();
    const colors = new Set(shapes.map(({ color }) => color));
    expect([...colors].sort()).toEqual(['#ffffff', STEEL.edge, STEEL.fill].sort());
    const q = solve(OPEN);
    expect(readoutRows(q, true).map(({ value }) => value)).toEqual([HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
    expect(plain(stageLabel(q, true))).toBe('Üstten bakış: 10 mm kalınlığında levha, üst yüzünde sağa ilerleyen ark. Altta levhanın kesiti. Kuyruk ve ITAB tahminden sonra çizilir.');
    expect(plain(summaryText(q, true))).toBe('Levha 10 mm, ısı girdisi 1,0 kJ/mm, ön ısıtma sıcaklığı 20 °C.');
  });

  it('tuvaldeki yazılar ve tablo: gösteri sonunda aynı sayılar; dar aralıkta kısalan yazımlar', () => {
    expect(draw(SHOWN, 260).said).toEqual([
      'Üstten bakış', '5 mm/s', "800 °C'den 500 °C'ye 3,1 s", 'Kesit, soğuduktan sonra', 'dikiş', '30 mm', 'ITAB 2,8 mm', 'sert', 'yumuşak',
    ]);
    expect(draw(SHOWN, 840).said).toEqual([
      'Üstten bakış', 'kaynak yönü, 5 mm/s', "800 °C'den 500 °C'ye 3,1 s", 'Kesit (büyütülmüş), soğuduktan sonra', 'dikiş', 'kalınlık 30 mm', 'ITAB 2,8 mm', 'çabuk soğudu: sert', 'yavaş soğudu: yumuşak',
    ]);
    const rows = readoutRows(solve(SHOWN), false).map(({ label, symbol, value }) => [label, symbol, value].map(plain));
    expect(rows).toEqual([
      ["Soğuma süresi, 800 °C'den 500 °C'ye", 't₈/₅', '3,1 s'],
      ['800 ile 500 °C arasındaki parçanın boyu', '', '16 mm'],
      ["ITAB'ın genişliği, dikişin bir yanında", '', '2,8 mm'],
      ['Dikişin genişliği', '', '10,4 mm'],
    ]);
  });

  it('lejant çizilen renkleri sırasıyla adlandırır; eşikler modelinkidir', () => {
    expect(LEGEND.map(({ swatch, text }) => [swatch, plain(text)])).toEqual([
      ['liquid', "1500 °C'nin üstü: erimiş metal"],
      ['hot', "800 °C'nin üstü"],
      ['band', '800 ile 500 °C arası: boyu, soğuma süresi × kaynak hızı'],
      ['bead', 'Dikiş: eriyip katılaşan metal'],
      ['haz', 'ITAB: erimeden yapısı değişen şerit. Rengi soğuma süresinden gelir, sertlik değeri değildir'],
    ]);
  });

  it('resmin adı ve özet durumu söyler; işaretin yeri sözle de çizimdeki yeridir; özet her kontrolle değişir', () => {
    expect(plain(stageLabel(solve(SHOWN), false))).toBe(
      'Üstten bakış: 30 mm kalınlığında levha; ark sağa ilerliyor, sıcak kuyruğu solunda. 800 ile 500 °C arasındaki parçanın boyu 16 mm. ' +
        'Kesit: dikişin genişliği 10,4 mm, iki yanında 2,8 mm genişliğinde ITAB. Soğuma süresi 3,1 s; renk şeridinde işaret sert uca yakın.',
    );
    expect(plain(summaryText(solve(OPEN), false))).toBe(
      "Levha 10 mm, ısı girdisi 1,0 kJ/mm, ön ısıtma sıcaklığı 20 °C: soğuma süresi 11,5 s, ITAB'ın genişliği 3,0 mm. Renk şeridinde işaret yumuşak yarıda.",
    );
    const seen = new Set<string>();
    for (const p of [...CASES, { t: 10, heat: 0.8, t0: 20 }]) {
      const { l, marker } = draw(p);
      // Soldan sağa: sert uç, sert yarı, yumuşak yarı, yumuşak uç
      const at = (centre(marker) - l.strip.left) / (l.strip.right - l.strip.left);
      const place = ['sert uca yakın', 'sert yarıda', 'yumuşak yarıda', 'yumuşak uca yakın'][Math.min(3, Math.floor(at * 4))]!;
      seen.add(place);
      for (const text of [stageLabel(solve(p), false), summaryText(solve(p), false)]) expect(text, JSON.stringify(p)).toMatch(new RegExp(`işaret ${place}\\.$`, 'u'));
    }
    expect(seen.size).toBe(4);
    const base = { t: 16, heat: 0.9, t0: 60 };
    const say = (p: WeldParams) => summaryText(solve(p), false);
    for (const change of [{ t: 18 }, { heat: 1 }, { t0: 70 }]) expect(say({ ...base, ...change }), JSON.stringify(change)).not.toBe(say(base));
  });
});
