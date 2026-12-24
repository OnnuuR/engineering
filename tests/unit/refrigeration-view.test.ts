import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/refrigeration/geometry';
import { collisions, placeLabels, type SceneState } from '@/components/sims/refrigeration/labels';
import { LEGEND, drawScene } from '@/components/sims/refrigeration/renderer';
import { stage } from '@/components/sims/refrigeration/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/refrigeration/text';
import { BACKDROP, type Box, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { refrigerationSim, type RefrigerationParams } from '@/lib/sim/refrigeration.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 320 ve 390 px'lik telefon 262 ve 330 px'lik sahne verir; dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere. */
const WIDTHS = [262, 288, 330, 420, 519, 520, 600, 700, 860];
const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const state = (tb: number, ty: number, eta = 70): RefrigerationParams => ({ tb, ty, eta });
const solve = (p: RefrigerationParams) => refrigerationSim.solve({ ...p });
const sceneOf = (p: RefrigerationParams, locked = false): SceneState => sceneState(solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');
/** Sıcaklığın tuvaldeki ve özetteki yazımı: gerçek eksi işaretiyle */
const celsius = (t: number): string => `${String(t).replace('-', '−')} °C`;

const steps = (from: number, to: number, by = 1): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const grid = steps(-30, 0).flatMap((tb) => steps(30, 60).flatMap((ty) => [70, 85, 100].map((eta) => state(tb, ty, eta))));
const scenes = grid.map((p) => ({ p, s: sceneOf(p) }));

/** Taramalar aynı birkaç yazıyı on binlerce kez ölçer. */
const once = (measure: Measure): Measure => {
  const known = new Map<string, number>();
  return (text, size, weight) => {
    const key = `${weight} ${size} ${text}`;
    const width = known.get(key) ?? measure(text, size, weight);
    known.set(key, width);
    return width;
  };
};
const MEASURES = [dejavuMeasure, narrowMeasure, wideSpacingMeasure].map(once);

const THEME = { text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', staticDeep: '#000088', dynamic: '#ff8800', elevation: '#00ff00' } as Theme;

/** Sıcaklığın yüksekliği burada elle yazılır: 60 °C üstten 44 px, −30 °C alttan 74 px (geniş ekranda 80 px) uzaktadır. */
const toY = (l: Layout, t: number): number => {
  const bottom = l.height - (l.width < 520 ? 74 : 80);
  return bottom - ((t + 30) * (bottom - 44)) / 90;
};

function draw(p: RefrigerationParams, width = 330, locked = false, charWidth?: number) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas(charWidth);
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const filled = (color: string, corners: number) => shapes.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === corners);
  /** Blok ok, köşelerinden: ucu ilk köşe, gövdesi dördüncü ve beşinci köşe arasında */
  const arrows = (color: string) =>
    filled(color, 7).map(({ points }) => {
      const [tip, , , from, end] = points as [[number, number], [number, number], [number, number], [number, number], [number, number]];
      return { x: tip[0], tip: tip[1], from: from[1], left: from[0], right: end[0], width: end[0] - from[0], way: tip[1] > from[1] ? 'aşağı' : 'yukarı' };
    });
  return {
    l, shapes, filled, arrows, texts: recording.texts.map((entry) => ({ ...entry, text: plain(entry.text) })),
    /** Akışkanın iki durağı */
    cold: filled(THEME.staticDeep, 2)[0], hot: filled(THEME.dynamic, 2)[0],
    /** Katlar: gri dolu dikdörtgenler, soldan sağa */
    floors: shapes.filter(({ kind, color }) => kind === 'fillRect' && color === THEME.muted).sort((a, b) => a.left - b.left),
  };
}
const STATES = [state(-10, 60), state(-10, 35), state(-10, 45, 100), state(0, 30, 100), state(-30, 60), state(-30, 30), state(-2, 52, 85)];

/** Kutuların hepsini saran kutu */
const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(({ left }) => left)), right: Math.max(...boxes.map(({ right }) => right)),
  top: Math.min(...boxes.map(({ top }) => top)), bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

/** Adın, çizilen şeklin hangi yanına yapıştığı: ortası şeklin hizasındadır, arada en çok bir satırlık (17 px) boşluk vardır. */
function sideOf(name: Box, shape: Box): string {
  const [x, y] = [(name.left + name.right) / 2, (name.top + name.bottom) / 2];
  const [over, beside] = [x >= shape.left && x <= shape.right, y >= shape.top && y <= shape.bottom];
  const near = (gap: number) => gap >= 0 && gap <= 17;
  if (over && beside) return 'içinde';
  if (over && near(shape.top - name.bottom)) return 'üstünde';
  if (over && near(name.top - shape.bottom)) return 'altında';
  if (beside && near(shape.left - name.right)) return 'solunda';
  return beside && near(name.left - shape.right) ? 'sağında' : 'uzakta';
}

describe('soğutma görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, katlara, duraklara, oklara, boruya ve kenara binmez: %i px', (width) => {
    const l = layoutAt(width);
    const found = new Map<string, string>();
    // Her genişlik ızgaranın başka bir beşte birini tarar; uçlar ve kilit hepsindedir.
    const turn = WIDTHS.indexOf(width) % 5;
    const extra = STATES.map((p) => ({ p, s: sceneOf(p) })).concat({ p: state(-10, 60), s: sceneOf(state(-10, 60), true) });
    for (const { p, s } of [...scenes.filter((_, i) => i % 5 === turn), ...extra])
      for (const [m, measure] of MEASURES.entries())
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each([262, 330, 520, 700])('çizilen yazılar çizilen hiçbir şeklin üstünde değildir (engel listesinden bağımsız): %i px', (width) => {
    const wrong = new Set<string>();
    for (const p of [...STATES, ...grid.filter((_, i) => i % 41 === 0)])
      for (const charWidth of [5.5, 7.2, 8.6]) {
        const { shapes, texts } = draw(p, width, false, charWidth);
        // Okun içindeki simge (koyu yazı) kendi okunun üstündedir.
        for (const text of texts.filter(({ color }) => color !== BACKDROP))
          for (const shape of shapes) {
            const pad = shape.kind === 'stroke' ? shape.lineWidth / 2 : 0;
            if (text.left < shape.right + pad && text.right > shape.left - pad && text.top < shape.bottom + pad && text.bottom > shape.top - pad) wrong.add(`${text.text} ${shape.color} ${charWidth} ${JSON.stringify(p)}`);
          }
      }
    expect([...wrong].slice(0, 8)).toEqual([]);
  });

  it('ısının iki oku her durumda adını taşır; 320 px’te yalnızca kısa ve geniş Q_H oku adsız kalabilir', () => {
    const missing = (width: number, id: string) => scenes.filter(({ s }) => MEASURES.slice(0, 2).some((measure) => !placeLabels(layoutAt(width), s, measure).some((label) => label.id === id))).map(({ p }) => p);
    for (const width of WIDTHS) expect(missing(width, 'QL').slice(0, 3), `${width}`).toEqual([]);
    for (const width of WIDTHS.slice(1)) expect(missing(width, 'QH').slice(0, 3), `${width}`).toEqual([]);
    expect(missing(262, 'QH').filter(({ tb, ty }) => tb > -18 || ty > 34)).toEqual([]);
  });

  it('ölçek sabittir: gösteri kondenseri 390 px’te 85, 320 px’te 80 pikselden çok indirir, işin okunu yarıya inceltir', () => {
    for (const [width, least] of [[330, 85], [262, 80]] as const) {
      const [before, after] = [draw(state(-10, 60), width), draw(state(-10, 35), width)];
      expect(after.hot!.bottom - before.hot!.bottom).toBeGreaterThan(least);
      const [thick, thin] = [before, after].map(({ arrows }) => arrows(THEME.elevation)[0]!.width) as [number, number];
      expect(thin / thick).toBeCloseTo(30.75 / 60.3, 2);
      if (width === 330) expect(thick - thin).toBeGreaterThan(14);
      // Buharlaştırıcı, katlar ve alınan ısının oku yerinden oynamaz.
      for (const part of ['cold', 'floors'] as const) expect(after[part]).toEqual(before[part]);
      expect(after.arrows(THEME.staticColor)[0]).toEqual(before.arrows(THEME.staticColor)[0]);
    }
  });
});

describe('soğutma görünümü: çizim modeli söyler', () => {
  it('durakların ısı geçiren yüzü kendi sıcaklığında, katlar 4 ve 25 °C’dedir; akışkan solda dolaptan alçakta, sağda mutfaktan yüksektedir', () => {
    for (const width of [262, 330, 700])
      for (const p of STATES) {
        const { l, cold, hot, floors } = draw(p, width);
        expect([cold!.top, hot!.bottom]).toEqual([expect.closeTo(toY(l, p.tb), 6), expect.closeTo(toY(l, p.ty), 6)]);
        expect(floors.map(({ top, bottom }) => [top, bottom])).toEqual([[toY(l, 4) - 4, toY(l, 4)], [toY(l, 25), toY(l, 25) + 4]].map((pair) => pair.map((y) => expect.closeTo(y, 6))));
        expect([cold!.top > floors[0]!.bottom, hot!.bottom < floors[1]!.top], JSON.stringify(p)).toEqual([true, true]);
        // Dolap solda, mutfak sağdadır; buharlaştırıcı dolabın, kondenser mutfağın hizasına uzanır.
        expect([floors[0]!.right < floors[1]!.left, cold!.left <= floors[0]!.left, hot!.right >= floors[1]!.right]).toEqual([true, true, true]);
      }
  });

  it('iki ısı oku da aşağı, yalnızca işin oku yukarı bakar; her ok kendi katından kendi durağına uzanır; vana aşağı indirir', () => {
    for (const width of [262, 330, 700])
      for (const p of STATES) {
        const { l, arrows, filled } = draw(p, width);
        const where = `${width} ${JSON.stringify(p)}`;
        const [intake, outlet, ...others] = arrows(THEME.staticColor).sort((a, b) => a.x - b.x);
        const work = arrows(THEME.elevation);
        expect([others.length, work.length], where).toEqual([0, 1]);
        expect([intake!.way, outlet!.way, work[0]!.way], where).toEqual(['aşağı', 'aşağı', 'yukarı']);
        expect([intake!.from, intake!.tip], where).toEqual([expect.closeTo(toY(l, 4), 6), expect.closeTo(toY(l, p.tb), 6)]);
        expect([outlet!.from, outlet!.tip], where).toEqual([expect.closeTo(toY(l, p.ty), 6), expect.closeTo(toY(l, 25), 6)]);
        expect([work[0]!.from, work[0]!.tip], where).toEqual([expect.closeTo(toY(l, p.tb), 6), expect.closeTo(toY(l, p.ty), 6)]);
        // Sıra soldan sağa: dolaptan alınan ısı, iş, mutfağa verilen ısı.
        expect(intake!.right < work[0]!.left && work[0]!.right < outlet!.left, where).toBe(true);
        // Vana borusunun oku: gri üçgenin ucu buharlaştırıcıya değer, tabanı üsttedir.
        const [valve] = filled(THEME.muted, 3);
        const [tip, a, b] = valve!.points as [[number, number], [number, number], [number, number]];
        expect([tip[1] > a[1], a[1] === b[1], tip[1]], where).toEqual([true, true, expect.closeTo(toY(l, p.tb), 6)]);
      }
  });

  it('eksenin her sayısı kendi sıcaklığının yüksekliğinde, her ad kendi çiziminin yanındadır', () => {
    const wrong: string[] = [];
    for (const width of [262, 330, 700])
      for (const p of STATES) {
        const { l, shapes, texts, filled, cold, hot, floors } = draw(p, width);
        const where = `${width} ${JSON.stringify(p)}`;
        const numbers = texts.filter(({ text }) => /^−?\d+$/.test(text));
        const scale = [['−30', -30], ['0', 0], ['30', 30], ['60', 60]] as const;
        expect(numbers.map(({ text, top, bottom }) => [text, (top + bottom) / 2]), where).toEqual(scale.map(([text, t]) => [text, expect.closeTo(toY(l, t), 6)]));

        /** Adın kutusu. Sığmayan ad ardışık satırlara bölünür; satırları yukarıdan aşağıya okunur. */
        const boxOf = (name: string): Box | undefined => {
          const first = texts.findIndex(({ text }) => name.startsWith(text));
          const rows = [1, 2, 3].map((n) => texts.slice(first, first + n)).find((part) => part.map(({ text }) => text).join(' ') === name);
          return rows?.every((row, i) => i === 0 || row.top >= rows[i - 1]!.bottom) ? around(rows) : undefined;
        };
        const [intake, outlet] = filled(THEME.staticColor, 7).sort((a, b) => a.left - b.left);
        // Asansör boşluğu gri olmayan tek dolu dikdörtgendir; yeşil ok onun içinde yükselir, adı boşluğun hemen sağındadır.
        const shaft = shapes.find(({ kind, color }) => kind === 'fillRect' && color !== THEME.muted)!;
        if (sideOf(filled(THEME.elevation, 7)[0]!, shaft) !== 'içinde') wrong.push(`${where}: yeşil ok boşluğun dışında`);
        // Vananın simgesi uç uca iki beyaz üçgendir. Isı okunun simgesi boylu okun içinde, kısa okun sağındadır.
        const places: ReadonlyArray<readonly [name: string, sides: readonly string[], shape: Box]> = [
          [`kondenser ${celsius(p.ty)}`, ['üstünde'], hot!], [`buharlaştırıcı ${celsius(p.tb)}`, ['altında'], cold!],
          ['dolabın içi 4 °C', ['üstünde'], floors[0]!], ['mutfak 25 °C', ['altında'], floors[1]!],
          ['kısılma vanası', ['solunda'], around(filled(THEME.text, 3))], ['kompresör', ['sağında'], shaft], ['W', ['sağında'], shaft],
          ['Q_L', ['içinde', 'sağında'], intake!], ['Q_H', ['içinde', 'sağında'], outlet!],
        ];
        for (const [name, sides, shape] of places) {
          const box = boxOf(name);
          const side = box ? sideOf(box, shape) : 'yok';
          if (!sides.includes(side)) wrong.push(`${where}: ${name} ${side}`);
        }
      }
    expect(wrong).toEqual([]);
  });

  it('kalınlık enerjidir: alınan ısı her durumda aynı 100 kJ, mutfağa dökülen okun mavisi o kadar, yeşili iş kadardır', () => {
    for (const width of [262, 330, 700]) {
      const scale = new Set<string>();
      for (const p of STATES) {
        const { arrows, filled } = draw(p, width);
        const [intake, outlet] = arrows(THEME.staticColor).sort((a, b) => a.x - b.x);
        const [work] = arrows(THEME.elevation);
        // İş burada elle yazılır (paketin doğrudan hesabı, 100 kJ için).
        const hand: Record<string, number> = { '-10 60 70': 60.3, '-10 35 70': 30.75, '-10 45 100': 28.44, '0 30 100': 12.78, '-30 60 70': 96.9, '-30 30 70': 47.32 };
        const w = hand[`${p.tb} ${p.ty} ${p.eta}`] ?? (solve(p).w as number);
        const unit = intake!.width / 100;
        scale.add(unit.toFixed(6));
        expect(work!.width / unit).toBeCloseTo(w, 0);
        expect(outlet!.width / unit).toBeCloseTo(100 + w, 0);
        // Yeşil şerit gövdenin sağındadır: mavi pay alınan ısı kadar kalır.
        const [stripe] = filled(THEME.elevation, 5);
        const [split, right] = [stripe!.points[1]![0], stripe!.points[2]![0]];
        expect([(split - outlet!.left) / unit, right]).toEqual([expect.closeTo(100, 6), expect.closeTo(outlet!.right, 6)]);
        expect((right - split) / unit).toBeCloseTo(work!.width / unit, 6);
      }
      expect(scale.size).toBe(1);
    }
  });
});

describe('soğutma görünümü: kilit, metin ve renk', () => {
  it('kilitliyken akışkan, ok, toplam ve COP yok; yalnızca eksen ile iki kat var', () => {
    for (const p of STATES) {
      const { texts, shapes, cold, hot, floors } = draw(p, 330, true);
      expect(texts.map(({ text }) => text)).toEqual(['°C', '−30', '0', '30', '60', 'dolabın içi', '4 °C', 'mutfak 25 °C']);
      expect([cold, hot, floors.length]).toEqual([undefined, undefined, 2]);
      expect(new Set(shapes.map(({ color }) => color))).toEqual(new Set([THEME.muted]));
      const q = solve(p);
      expect(readoutRows(q, true).every(({ value }) => value === HIDDEN)).toBe(true);
      expect(stageLabel(q, true)).not.toMatch(/\d|ısın|yüksel|kompresör/u);
      expect(plain(summaryText(q, true))).toBe(`Buharlaşma ${celsius(p.tb)}, yoğuşma ${p.ty} °C, kompresör verimi %${p.eta}.`);
    }
  });

  it('toplam satırı tablodaki sayılardır; her enerji kendi okunun rengindedir', () => {
    const table = (p: RefrigerationParams) => Object.fromEntries(readoutRows(solve(p), false).map(({ id, value }) => [id, plain(value)]));
    for (const p of STATES)
      for (const width of [262, 330, 700]) {
        const { texts } = draw(p, width);
        const cells = table(p);
        // En dar sahnede geniş yazı tipi simgeleri düşürebilir; sayılar her zaman yazılır.
        const colorOf = (text: string, symbol = '') => texts.filter((entry) => entry.text === `${symbol}${text}` || (width === 262 && entry.text === text)).map(({ color }) => color);
        expect(colorOf(cells.ql!, 'Q_L ')).toEqual([THEME.staticColor]);
        expect(colorOf(cells.w!, 'W ')).toEqual([THEME.elevation]);
        expect(colorOf(cells.qh!, 'Q_H ')).toEqual([THEME.text]);
        expect(colorOf(`COP = Q_L / W = ${cells.cop}`)).toEqual([THEME.text]);
        expect(colorOf('W')).toEqual([THEME.elevation]);
        expect(texts.some(({ text }) => text === `buharlaştırıcı ${celsius(p.tb)}`)).toBe(true);
        expect(texts.some(({ text }) => text === `kondenser ${p.ty} °C`)).toBe(true);
      }
    // Geniş metin aralığında, en dar sahnede simgeler düşer, sayılar kalır.
    const short = placeLabels(layoutAt(262), sceneOf(state(-10, 60)), wideSpacingMeasure).filter(({ id }) => id.startsWith('sum-')).map(({ text }) => plain(text));
    expect(short).toEqual(['100 kJ', '+', '60,3 kJ', '=', '160,3 kJ']);
  });

  it('tablonun her satırında ad, simge ve değer aynı büyüklüğündür', () => {
    // −10 / 45 °C, %70. Değerler paketin tablosuz hesabından (`refrigeration.test.ts`): basınçlar 200,6 ve 1159,9 kPa, 1 kg için ısı 128,72, iş 52,30 kJ, çıkış 65,86 °C.
    expect(readoutRows(solve(state(-10, 45)), false).map(({ id, label, symbol, value }) => [id, label, symbol, plain(value)])).toEqual([
      ['cop', 'Etkinlik katsayısı', 'COP', '2,46'],
      ['carnot', 'Carnot sınırı', '', '4,78'],
      ['ql', 'Dolaptan alınan ısı', 'Q_L', '100 kJ'],
      ['w', 'Kompresörün işi', 'W', '40,6 kJ'],
      ['qh', 'Mutfağa verilen ısı', 'Q_H', '140,6 kJ'],
      ['lift', 'Asansörün yolu', 'T_y − T_b', '55 °C'],
      ['low', 'Buharlaştırıcının basıncı', '', '201 kPa'],
      ['high', 'Kondenserin basıncı', '', '1160 kPa'],
      ['t2', 'Kompresör çıkışının sıcaklığı', 'T₂', '66 °C'],
    ]);
  });

  it('lejantın renkleri çizimin renkleridir', () => {
    // Renk anahtarları görünümün stilindedir; tuval aynı değişkenleri `readTheme` ile okur.
    const source = readFileSync(new URL('../../src/components/sims/refrigeration/RefrigerationView.svelte', import.meta.url), 'utf8');
    const colors = Object.fromEntries([...source.matchAll(/\.swatch--(\w+) \{\s*background: ([^;]+);/g)].map((match) => [match[1], [...match[2]!.matchAll(/--[\w-]+/g)].map(String)]));
    expect(colors).toEqual({ heat: ['--c-static'], work: ['--c-elevation'], both: ['--c-static', '--c-elevation'], cold: ['--c-static-deep'], hot: ['--c-dynamic'] });
    expect(LEGEND.map(({ swatch, text }) => [swatch, plain(text)])).toEqual([
      ['heat', 'Dolaptan alınan ısı Q_L: hep 100 kJ'], ['work', 'Kompresörün işi W'], ['both', 'Mutfağa verilen ısı Q_H: iki şerit birlikte'],
      ['cold', 'Akışkan (R-134a) dolaptan soğuk'], ['hot', 'Akışkan mutfaktan sıcak'],
    ]);
    const { cold, hot, arrows } = draw(state(-10, 45));
    expect([cold !== undefined, hot !== undefined, arrows(THEME.staticColor).length, arrows(THEME.elevation).length]).toEqual([true, true, 2, 1]);
  });

  it('özet her kontrolle değişir; çizimin adı aralığın uçlarında da çizileni söyler', () => {
    const say = (p: RefrigerationParams) => plain(summaryText(solve(p), false));
    const base = state(-10, 45);
    expect(say(base)).toBe('Buharlaşma −10 °C, yoğuşma 45 °C, kompresör verimi %70: dolaptan alınan 100 kJ için iş 40,6 kJ, mutfağa verilen ısı 140,6 kJ, COP 2,46.');
    for (const change of [{ tb: -11 }, { ty: 46 }, { eta: 75 }]) expect(say({ ...base, ...change })).not.toBe(say(base));
    for (const [p, cold, hot] of [[base, '−10 °C', '45 °C'], [state(0, 30), '0 °C', '30 °C'], [state(-30, 60), '−30 °C', '60 °C']] as const)
      expect(plain(stageLabel(solve(p), false))).toBe(
        `Düşey ekseni sıcaklık olan bir ısı asansörü. Solda ısı, dolabın 4 °C'lik içinden aşağıya, ${cold}'deki buharlaştırıcıya akar. Ortada kompresör akışkanı ${hot}'deki kondensere çıkarır. ` +
          `Sağda ısı kondenserden aşağıya, 25 °C'deki mutfağa akar. Kısılma vanası akışkanı geri indirir. Değerler tabloda.`,
      );
  });
});
