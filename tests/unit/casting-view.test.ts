import { describe, expect, it } from 'vitest';
import { castingOf, computeLayout, type Layout } from '@/components/sims/casting/geometry';
import { collisions, placeLabels } from '@/components/sims/casting/labels';
import { HOLLOW, LEGEND, drawScene } from '@/components/sims/casting/renderer';
import { stage } from '@/components/sims/casting/stage';
import { HIDDEN, pairRows, sceneState, singleRows, stageLabel, summaryText } from '@/components/sims/casting/text';
import type { Box, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { castingSim, type CastingParams } from '@/lib/sim/casting.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 260: 320 px telefon; 330: 390 px; 519/520 ve 759/760: iki eşiğin iki yanı; 840: 1280 px'lik ekran */
const WIDTHS = [260, 288, 300, 330, 358, 370, 420, 519, 520, 584, 640, 700, 759, 760, 840, 872];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const THICKNESSES = [2, 2.5, 3, 3.5, 4, 4.5, 5];
const DIAMETERS = Array.from({ length: 25 }, (_, i) => i / 2);
const DESIGNS = THICKNESSES.flatMap((t) => DIAMETERS.map((d) => ({ t, d })));
const solve = (p: CastingParams) => castingSim.solve({ ...p });
const sceneOf = (p: CastingParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');

const THEME = { text: '#ffffff', muted: '#aaaaaa', dynamic: '#ff8800', loss: '#888899', warn: '#ffff00', bad: '#ff0000' } as Theme;
const [LIQUID, SOLID] = [THEME.dynamic, THEME.loss];

/** Ürünün fiziğinden bağımsız ikinci yol: modüller ve süreler burada elle yazılır. */
const own = ({ t, d }: { t: number; d: number }) => {
  const [slab, round] = [(20 * t) / (40 + 4 * t), d / 6];
  const ratio = Math.round((round / slab) * 1e9) / 1e9;
  return {
    ratio,
    minutes: { plate: 3 * slab ** 2, riser: 3 * round ** 2 },
    volume: { plate: 400 * t, riser: (Math.PI * d ** 3) / 4 },
    place: ratio < 1 ? 'plate' : ratio < 1.2 ? 'unsure' : 'riser',
  } as const;
};

function draw(p: CastingParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes, texts } = recording;
  /** Kesit kumun içindedir; çubuklar altında, geniş tuvalde yanındadır. */
  const inMould = (entry: DrawnShape) => entry.bottom <= l.floor + 1e-6 && entry.right <= l.mould.right + 1e-6;
  const fills = (color: string) => shapes.filter((entry) => entry.kind === 'fill' && entry.color === color && inMould(entry));
  const bars = (color: string) => shapes.filter((entry) => entry.kind === 'fillRect' && entry.color === color && !inMould(entry) && entry.top >= l.bars.riser.top - 1);
  /** Pürüzlü kapalı eğriler: kesitteki ve çubukların ucundaki boşluklar */
  const rims = shapes.filter(({ kind, points }) => kind === 'stroke' && points.length === 32);
  return {
    l,
    shapes,
    texts,
    said: texts.map(({ text }) => plain(text)),
    find: (name: RegExp) => texts.find(({ text }) => name.test(plain(text))),
    solid: fills(SOLID),
    liquid: fills(LIQUID),
    hollows: rims.filter(inMould),
    ends: rims.filter((entry) => !inMould(entry)),
    filled: shapes.filter(({ kind, color }) => kind === 'fill' && color === HOLLOW),
    bars: { solid: bars(SOLID), liquid: bars(LIQUID) },
    cursor: shapes.filter(({ kind, color }) => kind === 'stroke' && color === THEME.warn),
    cut: shapes.filter(({ kind, color, dash, points }) => kind === 'stroke' && color === THEME.text && dash.length > 0 && points.length === 2),
  };
}
const middle = ({ left, right, top, bottom }: Box) => [(left + right) / 2, (top + bottom) / 2] as const;
const within = (box: Box, [x, y]: readonly [number, number]) => x > box.left && x < box.right && y > box.top && y < box.bottom;
/** Dökümün boyunla bağlı çokgeninden iki parçanın kutusu: levha altta tam genişliktedir, besleyici üstte. */
function piecesOf(points: ReadonlyArray<readonly [number, number]>): { plate: Box; riser: Box | null } {
  const box = (list: ReadonlyArray<readonly [number, number]>): Box => ({
    left: Math.min(...list.map(([x]) => x)), right: Math.max(...list.map(([x]) => x)), top: Math.min(...list.map(([, y]) => y)), bottom: Math.max(...list.map(([, y]) => y)),
  });
  if (points.length === 4) return { plate: box(points), riser: null };
  return { plate: box([points[0]!, points[1]!, points[2]!, points[11]!]), riser: box(points.slice(5, 9)) };
}

describe('döküm görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, metale, çubuklara ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      for (const design of DESIGNS)
        // Yazılar süreye yalnızca bütün metal katılaşınca açılan boşlukla bağlıdır.
        for (const time of [0, 12]) {
          const s = sceneOf({ ...design, time });
          for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ ...design, time }));
        }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabittir: santimetre her durumda aynı pikseldir, en yüksek döküm kumun içinde kalır', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const { plate, riser } = piecesOf(draw({ t: 5, d: 12, time: 0 }, width).solid[0]!.points);
      expect(plate.right - plate.left, String(width)).toBeCloseTo(20 * l.scale, 6);
      expect(plate.left).toBeGreaterThanOrEqual(l.mould.left + 3);
      expect(plate.right).toBeLessThanOrEqual(l.mould.right - 3);
      expect(riser!.top).toBeGreaterThanOrEqual(16);
      expect(plate.bottom - riser!.top).toBeCloseTo(18 * l.scale, 6);
    }
    // 390 px telefonda santimetre 16 px, 320 px telefonda 12 pikselden çok.
    expect(layoutAt(330).scale).toBeGreaterThanOrEqual(15.9);
    expect(layoutAt(260).scale).toBeGreaterThan(12.4);
  });

  it('390 px telefonda ana etki: gösteri 120 pikselden büyük sıvıyı bitirir; besleyici küçülünce boşluk 60 pikselden çok yer değiştirir', () => {
    const { riser } = piecesOf(draw({ t: 2, d: 8, time: 0 }).liquid[0]!.points);
    expect(Math.min(riser!.right - riser!.left, riser!.bottom - riser!.top)).toBeGreaterThan(120);
    const [fed, starved] = [draw({ t: 2, d: 8, time: 5.5 }), draw({ t: 2, d: 4.5, time: 5.5 })];
    expect(fed.liquid).toEqual([]);
    const jump = middle(starved.hollows[0]!)[1] - middle(fed.hollows[0]!)[1];
    expect(jump).toBeGreaterThan(60);
    expect(fed.hollows[0]!.right - fed.hollows[0]!.left).toBeGreaterThan(40);
    expect(starved.hollows[0]!.right - starved.hollows[0]!.left).toBeGreaterThan(40);
  });
});

describe('döküm görünümü: çizim modelin söylediğini söyler', () => {
  it('kabuk dört yüzeyden aynı kalınlıkta yürür; içte kalan sıvının hacmi (1 − f)V\'dir', () => {
    const wrong: string[] = [];
    for (const { t, d } of [{ t: 2, d: 8 }, { t: 4, d: 8 }, { t: 5, d: 12 }, { t: 3, d: 3 }])
      for (const time of [0, 0.2, 0.7, 1.5, 3, 5, 7.9]) {
        const { l, solid, liquid } = draw({ t, d, time });
        const { minutes, volume } = own({ t, d });
        const body = piecesOf(solid[0]!.points);
        // Bağlı sıvı tek çokgendir; biri bitince kalan, dikdörtgendir ve yerinden tanınır.
        const pools = liquid.length === 1 && liquid[0]!.points.length === 12 ? piecesOf(liquid[0]!.points) : null;
        for (const piece of ['plate', 'riser'] as const) {
          const outer = body[piece]!;
          const pool = pools ? pools[piece] : (liquid.find((entry) => within(outer, middle(entry))) ?? null);
          const where = `${piece} ${JSON.stringify({ t, d, time })}`;
          if (time >= minutes[piece]) {
            if (pool) wrong.push(`${where}: süresi doldu, sıvı duruyor`);
            continue;
          }
          if (!pool) {
            wrong.push(`${where}: sıvı yok`);
            continue;
          }
          const shells = [pool.left - outer.left, outer.right - pool.right, pool.top - outer.top, outer.bottom - pool.bottom].map((x) => x / l.scale);
          if (Math.max(...shells) - Math.min(...shells) > 1e-6) wrong.push(`${where}: kabuk eşit değil ${shells.join(' ')}`);
          const [w, h] = [(pool.right - pool.left) / l.scale, (pool.bottom - pool.top) / l.scale];
          const left = piece === 'plate' ? w * w * h : (Math.PI / 4) * w * w * h;
          const expected = (1 - Math.sqrt(time / minutes[piece])) * volume[piece];
          if (Math.abs(left - expected) > 1e-3 * volume[piece]) wrong.push(`${where}: sıvı ${left}, beklenen ${expected}`);
        }
      }
    expect(wrong).toEqual([]);
  });

  it('boyundaki sıvı yol iki parça da sıvıyken açıktır, önce katılaşanla birlikte kapanır', () => {
    for (const { t, d } of DESIGNS.filter(({ d }) => d > 0)) {
      const { minutes } = own({ t, d });
      const first = Math.min(minutes.plate, minutes.riser);
      for (const time of [0.5, 2, 4, 6]) {
        const { liquid } = draw({ t, d, time });
        const joined = liquid.some(({ points }) => points.length === 12);
        // Sürenin yazılan değerine 0,1 dk'dan yakın adımlar yuvarlamaya bağlıdır.
        if (Math.abs(time - first) > 0.1) expect(joined, JSON.stringify({ t, d, time })).toBe(time < first);
      }
    }
    const width = (time: number) => {
      const points = draw({ t: 4, d: 8, time }).liquid[0]!.points;
      return points[3]![0] - points[10]![0];
    };
    expect(width(0)).toBeCloseTo(4 * layoutAt(330).scale, 6);
    expect(width(1)).toBeLessThan(width(0));
    // Besleyici 5,3 dk'da bitecek, levhada daha sıvı var: yol besleyiciyle birlikte neredeyse kapanmıştır.
    expect(width(5.2)).toBeLessThan(0.03 * width(0));
  });

  it('boşluk, modülü büyük olanın ortasında açılır; oran 1-1,2 iken iki parçada da kesik kenarlıdır; metal bitmeden yoktur (175 tasarım)', () => {
    const count = { plate: 0, riser: 0, unsure: 0 };
    // Kesik kenarın ne demek olduğunu lejant söyler: sınırlar onun metninden okunur.
    const [low, high] = /^Kesik kenarlı boşluk: modül oranı ([\d,]+) ile ([\d,]+) arasında, yeri kesin değil$/u.exec(LEGEND.find(({ swatch }) => swatch === 'unsure')!.text)!.slice(1).map((text) => Number(text.replace(',', '.'))) as [number, number];
    for (const design of DESIGNS) {
      const { place, minutes, ratio } = own(design);
      count[place] += 1;
      const { l, hollows, filled, ends, cut } = draw({ ...design, time: 12 });
      const where = JSON.stringify(design);
      const { plate, riser } = castingOf(l, design.t, design.d);
      const inside = hollows.map((hollow) => (within(plate, middle(hollow)) ? 'plate' : riser && within(riser, middle(hollow)) ? 'riser' : 'dışarıda'));
      expect(inside, where).toEqual(place === 'unsure' ? ['plate', 'riser'] : [place]);
      expect(hollows.map(({ dash }) => dash.length > 0), where).toEqual(place === 'unsure' ? [true, true] : [false]);
      expect(hollows.some(({ dash }) => dash.length > 0), where).toBe(ratio >= low && ratio < high);
      // Dolu (koyu) boşluk yalnızca yeri kesinse vardır: kesitte ve çubuğun ucunda birer tane.
      expect(filled.length, where).toBe(place === 'unsure' ? 0 : 2);
      // Kırmızı kenar yalnızca parçadaki boşluğundur.
      expect(hollows.map(({ color }) => color), where).toEqual(place === 'plate' ? [THEME.bad] : place === 'riser' ? [THEME.text] : [THEME.text, THEME.text]);
      for (const hollow of hollows) {
        const body = within(plate, middle(hollow)) ? plate : riser!;
        expect(hollow.left > body.left && hollow.right < body.right && hollow.top > body.top && hollow.bottom < body.bottom, `${where}: gövdeden taşar`).toBe(true);
      }
      // Çubuktaki eşi, son katılaşanın süresinin bittiği yerdedir: en uzun çubuğun ucunda.
      if (place !== 'unsure') {
        const end = (middle(ends[0]!)[0] - l.bars.left) / l.bars.minute;
        expect(Math.abs(end - Math.max(minutes.plate, minutes.riser)) * l.bars.minute, where).toBeLessThan(1);
      }
      // Besleyici yalnızca boşluğu kesinlikle o taşıyorsa kesilir.
      expect(cut.length, where).toBe(place === 'riser' ? 1 : 0);
    }
    expect(count).toEqual({ plate: 109, unsure: 22, riser: 44 });
    for (const time of [0, 3, 5.2]) expect(draw({ t: 2, d: 8, time }).hollows, `${time} dk`).toEqual([]);
    expect(draw({ t: 2, d: 8, time: 5.3 }).hollows).toHaveLength(1);
  });

  it('çizilen boşluğun hacmi eksilen hacimdir: besleyicisiz levhada 24 cm³; kesim çizgisi boyundan geçer', () => {
    const size = (hollow: DrawnShape, l: Layout) => [(hollow.right - hollow.left) / l.scale, (hollow.bottom - hollow.top) / l.scale] as const;
    // Elipsoit: iki yatay eksen eşit. Pürüz, eksenleri en çok yüzde 12 oynatır.
    const bare = draw({ t: 2, d: 0, time: 3 });
    const [w, h] = size(bare.hollows[0]!, bare.l);
    expect(((Math.PI / 6) * w * w * h) / 24).toBeGreaterThan(0.8);
    expect(((Math.PI / 6) * w * w * h) / 24).toBeLessThan(1.25);
    const fed = draw({ t: 2, d: 8, time: 5.5 });
    const [a, b] = size(fed.hollows[0]!, fed.l);
    const lost = 0.03 * (800 + (Math.PI * 512) / 4);
    expect(((Math.PI / 6) * a * a * b) / lost).toBeGreaterThan(0.8);
    expect(((Math.PI / 6) * a * a * b) / lost).toBeLessThan(1.25);
    const y = middle(fed.cut[0]!)[1];
    const { plate, riser } = castingOf(fed.l, 2, 8);
    expect([y > riser!.bottom, y < plate.top]).toEqual([true, true]);
  });

  it('çubukların boyu katılaşma süresidir; geçen süreye kadar katı, kalanı sıvı rengindedir; sarı çizgi geçen süredir', () => {
    for (const p of [{ t: 2, d: 8, time: 1 }, { t: 4, d: 8, time: 5.8 }, { t: 5, d: 12, time: 6 }, { t: 3, d: 8.5, time: 12 }, { t: 2, d: 0, time: 1 }]) {
      const { l, bars, cursor } = draw(p);
      const { minutes } = own(p);
      const at = (x: number) => (x - l.bars.left) / l.bars.minute;
      for (const piece of ['riser', 'plate'] as const) {
        const row = (list: DrawnShape[]) => list.filter(({ top }) => Math.abs(top - l.bars[piece].top) < 1e-6).map(({ left, right }) => [at(left), at(right)] as const);
        const [done, rest] = [row(bars.solid), row(bars.liquid)];
        const total = [...done, ...rest].reduce((sum, [from, to]) => sum + to - from, 0);
        const where = `${piece} ${JSON.stringify(p)}`;
        expect(total, where).toBeCloseTo(minutes[piece], 6);
        expect(done.reduce((sum, [from, to]) => sum + to - from, 0), where).toBeCloseTo(Math.min(p.time, minutes[piece]), 6);
        if (done.length > 0) expect(done[0]![0], where).toBeCloseTo(0, 6);
      }
      for (const { left, right } of cursor) expect([at(left), at(right)]).toEqual([expect.closeTo(p.time, 6), expect.closeTo(p.time, 6)]);
      expect(cursor.length).toBe(p.d === 0 ? 1 : 2);
    }
  });

  /** Boşluk besleyicide (iki durum), levhada, kesin değil; henüz sıvı varken; besleyici yokken; hepsi bütün genişliklerde. */
  const shots = () =>
    [{ t: 2, d: 8, time: 5.5 }, { t: 5, d: 12, time: 12 }, { t: 4, d: 8, time: 6.5 }, { t: 2, d: 5.5, time: 6 }, { t: 3, d: 10, time: 1 }, { t: 3, d: 0, time: 4.5 }].flatMap((p) =>
      WIDTHS.map((width) => ({ p, where: `${width} px ${JSON.stringify(p)}`, ...draw(p, width) })),
    );
  /** Yazı, gösterdiğinin hemen yanındadır: arada en çok 8 px. Yerler ürünün yerleşiminden değil, çizilenden okunur. */
  const beside = (gap: number) => gap > -1 && gap <= 8;

  it('kesitteki adlar: "Levha" tam genişlikteki parçanın hemen altında, "Besleyici" üstteki parçanın hemen üstünde; boşluğun adı boşlukta, "kesim" çizginin ucunda', () => {
    const wrong: string[] = [];
    for (const { p, where, solid, hollows, cut, find } of shots()) {
      const check = (fact: boolean, what: string) => void (fact || wrong.push(`${where}: ${what}`));
      const { plate, riser } = piecesOf(solid[0]!.points);
      const [plateName, riserName, cutName] = [find(/^Levha$/u), find(/^Besleyici$/u), find(/^kesim$/u)];
      check(!!plateName && beside(plateName.top - plate.bottom) && plateName.left >= plate.left && plateName.right <= plate.right, '"Levha" levhanın altında değil');
      if (riser) check(!!riserName && beside(riser.top - riserName.bottom) && Math.abs(middle(riserName)[0] - middle(riser)[0]) < 1, '"Besleyici" besleyicinin üstünde değil');
      else check(!riserName, 'besleyici yokken adı yazıyor');
      for (const hollow of hollows) {
        const inPlate = within(plate, middle(hollow));
        const name = find(own(p).place !== 'unsure' ? /^boşluk$/u : inPlate ? /^boşluk\?$/u : /^\?$/u);
        // Levhadaki boşluğun adı levhanın altında, boşluğun hizasındadır; besleyicideki, boşluğun içindedir.
        const target = inPlate && name ? { ...hollow, top: plate.bottom, bottom: plate.bottom + 20 } : hollow;
        check(!!name && within(target, middle(name)), 'boşluğun adı yerinde değil');
      }
      if (cutName) check(cut.length === 1 && Math.abs(middle(cutName)[1] - cut[0]!.top) < 1 && beside(cutName.left - cut[0]!.right), '"kesim" çizginin ucunda değil');
    }
    expect(wrong.slice(0, 12)).toEqual([]);
  });

  it('süre çubukları: başlık kendi süresinin çubuğunun üstündedir, sayılar kendi çentiklerinin altında; 12 dk\'lık çubuk "12 dk" çentiğinde biter', () => {
    const wrong: string[] = [];
    for (const { p, where, shapes, texts, bars, find } of shots()) {
      const check = (fact: boolean, what: string) => void (fact || wrong.push(`${where}: ${what}`));
      // Eksen, düz çizilen tek yatay çizgidir; çentikler ondan aşağı iner.
      const lines = shapes.filter(({ kind, points, dash }) => kind === 'stroke' && points.length === 2 && dash.length === 0);
      const axis = lines.find(({ top, bottom }) => top === bottom)!;
      const ticks = lines.filter(({ left, right, top }) => left === right && top === axis.top);
      const numbers = ticks.map(({ left: x, bottom }) => texts.filter((text) => beside(text.top - bottom) && text.left <= x && text.right >= x).map(({ text }) => plain(text)).join());
      check(numbers.join(' | ') === '0 | 3 | 6 | 9 | 12 dk', `çentiklerin sayıları ${numbers.join(' | ')}`);
      const [zero, twelve] = [ticks[0]!.left, ticks.at(-1)!.left];
      const xOf = (minutes: number) => zero + ((twelve - zero) * minutes) / 12;
      check(ticks.every(({ left }, i) => Math.abs(left - xOf(3 * i)) < 1e-6) && Math.abs(axis.left - zero) < 1e-6 && Math.abs(axis.right - twelve) < 1e-6, 'çentikler ekseni eşit bölmüyor');
      for (const [name, piece] of [['Besleyici', 'riser'], ['Levha', 'plate']] as const) {
        const minutes = own(p).minutes[piece];
        // Başlık süreyi de söyler; besleyici yoksa altında çubuk yoktur.
        const caption = find(new RegExp(minutes > 0 ? `^${name}: .*süre ${minutes.toFixed(1).replace('.', ',')} dk$` : `^${name} yok$`, 'u'));
        const row = [...bars.solid, ...bars.liquid].filter(({ top }) => caption && beside(top - caption.bottom));
        const end = Math.max(zero, ...row.map(({ right }) => right));
        check(!!caption && Math.abs(end - xOf(minutes)) < 1e-6, `"${name}" başlığının altındaki çubuk ${((12 * (end - zero)) / (twelve - zero)).toFixed(1)} dk`);
      }
    }
    expect(wrong.slice(0, 12)).toEqual([]);
  });
});

describe('döküm görünümü: kilit ve metin', () => {
  const open: CastingParams = { t: 2, d: 8, time: 0 };

  it('kilitliyken iki ayrı, bütünüyle sıvı parça vardır; kabuk, boyun, boşluk, çubuk ve yazı yoktur', () => {
    const { l, shapes, texts, solid, liquid, hollows, filled, bars, cursor } = draw(open, 330, true);
    expect(texts).toEqual([]);
    expect([solid, hollows, filled, bars.solid, bars.liquid, cursor]).toEqual([[], [], [], [], [], []]);
    expect(liquid).toHaveLength(2);
    const [plate, riser] = liquid as [DrawnShape, DrawnShape];
    expect(plate.top - riser.bottom).toBeCloseTo(l.scale, 6);
    // Kumun altında hiçbir şey çizilmez: çubuklar cevabı söylerdi.
    expect(shapes.filter(({ top }) => top > l.floor)).toEqual([]);
    const q = solve(open);
    expect(pairRows(q, true).map((row) => [row.plate, row.riser].map(plain))).toEqual([['800 cm³', '402 cm³'], [HIDDEN, HIDDEN], [HIDDEN, HIDDEN], [HIDDEN, HIDDEN]]);
    expect(singleRows(q, true).map(({ value }) => value)).toEqual([HIDDEN, HIDDEN, HIDDEN]);
    for (const text of [stageLabel(q, true), summaryText(q, true)]) expect(text).not.toMatch(/besleyici|dk|modül|boşluk|önce|sonra/iu);
  });

  it('tuvaldeki sayılar tablonunkidir; dar aralıkta başlık kısalır', () => {
    const p = { t: 4, d: 8, time: 6.5 };
    const q = solve(p);
    expect(pairRows(q, false).map((row) => [row.plate, row.riser].map(plain))).toEqual([
      ['1600 cm³', '402 cm³'], ['1120 cm²', '302 cm²'], ['1,43 cm', '1,33 cm'], ['6,1 dk', '5,3 dk'],
    ]);
    expect(singleRows(q, false).map(({ value }) => plain(value))).toEqual(['48 cm³', '0,93', 'levhada']);
    expect(draw(p).said).toEqual([
      'Levha', 'Besleyici', 'boşluk', 'Besleyici: M = 1,33 cm, süre 5,3 dk', 'Levha: M = 1,43 cm, süre 6,1 dk', '0', '3', '6', '9', '12 dk',
    ]);
    expect(draw({ t: 2, d: 8, time: 5.5 }, 840).said).toEqual(expect.arrayContaining(['Katılaşma süresi', 'boşluk', 'kesim', 'Levha: M = 0,83 cm, süre 2,1 dk']));
    const texts = placeLabels(layoutAt(260), sceneOf(p), wideSpacingMeasure).map(({ text }) => plain(text));
    expect(texts).toEqual(expect.arrayContaining(['Besleyici: süre 5,3 dk', 'Levha: süre 6,1 dk']));
    expect(draw({ t: 2, d: 0, time: 3 }).said).toEqual(['Levha', 'boşluk', 'Besleyici yok', 'Levha: M = 0,83 cm, süre 2,1 dk', '0', '3', '6', '9', '12 dk']);
    expect(draw({ t: 2, d: 5, time: 3 }).said.slice(0, 4)).toEqual(['Levha', 'Besleyici', 'boşluk?', '?']);
  });

  it('özet ve resmin adı durumu söyler; özet her kontrolle değişir', () => {
    const say = (p: CastingParams) => plain(summaryText(solve(p), false));
    expect(say({ t: 2, d: 8, time: 5.5 })).toBe(
      'Levhanın kalınlığı 2,0 cm, katılaşma süresi 2,1 dk. Besleyicinin çapı 8,0 cm, katılaşma süresi 5,3 dk. 5,5 dk geçti: bütün metal katı. Çekme boşluğu besleyicide.',
    );
    expect(say({ t: 2, d: 8, time: 1 })).toContain("1,0 dk geçti: levhanın %69 kadarı, besleyicinin %43 kadarı katı.");
    expect(say({ t: 2, d: 0, time: 3 })).toContain('Besleyici yok. 3,0 dk geçti: bütün metal katı. Çekme boşluğu levhada.');
    expect(say({ t: 2, d: 5.5, time: 3 })).toContain('Çekme boşluğunun yeri kesin değil: modül oranı 1 ile 1,2 arasında.');
    expect(plain(stageLabel(solve({ t: 2, d: 0, time: 1 }), false))).toBe('Kum kalıpta kesit: kalınlığı 2,0 cm olan levha, besleyicisi yok. 1,0 dk geçti: levhanın %69 kadarı katı.');
    expect(plain(stageLabel(solve({ t: 4, d: 8, time: 6.5 }), false))).toBe(
      'Kum kalıpta kesit: kalınlığı 4,0 cm olan levha, üstünde çapı 8,0 cm olan besleyici. 6,5 dk geçti: bütün metal katı. Çekme boşluğu levhada.',
    );
    const base = { t: 3, d: 8, time: 2 };
    for (const change of [{ t: 3.5 }, { d: 8.5 }, { time: 2.1 }]) expect(say({ ...base, ...change }), JSON.stringify(change)).not.toBe(say(base));
  });
});
