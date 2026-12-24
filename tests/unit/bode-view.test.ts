import { describe, expect, it } from 'vitest';
import { RUNGS, computeLayout, dbY, omegaX, type Layout } from '@/components/sims/bode/geometry';
import { BALL, collisions, placeLabels } from '@/components/sims/bode/labels';
import { LEGEND, drawScene } from '@/components/sims/bode/renderer';
import { stage } from '@/components/sims/bode/stage';
import { ratioText, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/bode/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { bodeSim, frequencyAt, type BodeParams, type Walls } from '@/lib/sim/bode.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const THEME = {
  text: '#ffffff', muted: '#888888', border: '#222222', surface: '#111111', staticColor: '#0000ff', staticDeep: '#000099',
  staticPale: '#ccccff', dynamic: '#ff8800', elevation: '#00ff00', loss: '#777777', mark: '#ff00aa', warn: '#ffff00', bad: '#ff0000',
} satisfies Theme;

const at = (logOmega: number, logCorner = 0, walls: Walls = 'bir'): BodeParams => ({ logOmega, logCorner, walls });
const grid = (from: number, to: number) => Array.from({ length: Math.round((to - from) * 10) + 1 }, (_, i) => Math.round(10 * from + i) / 10);
const STATES: BodeParams[] = grid(-1, 2).flatMap((logOmega) => grid(0, 1).flatMap((logCorner) => (['bir', 'iki'] as const).map((walls) => at(logOmega, logCorner, walls))));
const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const solve = (p: BodeParams) => bodeSim.solve({ ...p });
const sceneOf = (p: BodeParams, locked = false) => sceneState(p, solve(p), locked);
/** 390 px'lik telefonda ve 1280 px'lik ekranda ölçülmüş çizim alanı genişlikleri */
const [PHONE, WIDE] = [330, 840];

function draw(width: number, p: BodeParams, locked = false) {
  // Karakter genişliği DejaVu Sans'ın düz yazıdaki ortalaması kadardır; daha genişinde "1/10.000" telefonda "1/10⁴" yazılır.
  const { ctx, recording } = recordingCanvas(6.2);
  const layout = layoutAt(width);
  drawScene(ctx, layout, sceneOf(p, locked), THEME);
  return { ...recording, layout };
}
type Drawn = ReturnType<typeof draw>;
const width = ({ left, right }: { left: number; right: number }) => right - left;
/** Daire köşeleri kutusuyla kaydedilir: merkezi ve yarıçapı */
const discs = (drawn: Drawn, color: string) =>
  drawn.shapes
    .filter((s) => s.kind === 'fill' && s.color === color && s.points.length === 2)
    .map((s) => ({ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2, r: (s.right - s.left) / 2 }));
const ballOf = (drawn: Drawn) => discs(drawn, THEME.text).find((d) => Math.abs(d.r - BALL) < 1e-9)!;
const strokes = (drawn: Drawn, color: string, lineWidth: number): DrawnShape[] => drawn.shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === lineWidth);
const curveOf = (drawn: Drawn) => strokes(drawn, THEME.text, 3)[0]!;
const barOf = (drawn: Drawn, color: string) => drawn.shapes.find((s) => s.kind === 'fillRect' && s.color === color)!;
/** Çıkış panelindeki beyaz dalga ve girişin pembe dalgası */
const waveOf = (drawn: Drawn, color: string) => strokes(drawn, color, 2.5)[0]!;
const amplitudeOf = (wave: DrawnShape) => (Math.max(...wave.points.map(([, y]) => y)) - Math.min(...wave.points.map(([, y]) => y))) / 2;
/** Dalganın ilk tepesinin panelin solundan uzaklığı, tur olarak (iki turluk eksen) */
const crestTurn = (wave: DrawnShape): number => {
  const half = wave.points.slice(0, 61);
  const [x] = half.reduce((top, point) => (point[1] < top[1] ? point : top));
  return (2 * (x - wave.left)) / width(wave);
};
const textsOf = (drawn: Drawn) => drawn.texts.map(({ text }) => text);
type Notch = Record<'x' | 'y' | 'lean', number>;

describe('Bode görünümü: merdiven, eğri ve top', () => {
  it('basamaklar eşit aralıklıdır ve ölçek durumdan bağımsızdır; solda dB, sağda her basamakta onda bire inen kat yazar', () => {
    for (const w of [PHONE, WIDE]) {
      const { layout: l, texts, shapes } = draw(w, at(1));
      const step = dbY(l, -20) - dbY(l, 0);
      expect(step).toBeGreaterThanOrEqual(w === PHONE ? 50 : 70);
      /** Merdivenin bir yanındaki yazının yüksekliği; "1" altta girişin çubuğunda da yazar */
      const y = (text: string, side: 'left' | 'right') => {
        const found = texts.find((entry) => entry.text === text && entry.top < l.plot.y + l.plot.h && (side === 'left' ? entry.right <= l.plot.x : entry.left >= l.plot.x + l.plot.w))!;
        return (found.top + found.bottom) / 2;
      };
      const pairs = [['0', '1'], ['−20', '1/10'], ['−40', '1/100'], ['−60', '1/1000'], ['−80', '1/10.000']] as const;
      const top = y('0', 'left');
      for (const [i, [db, fold]] of pairs.entries()) for (const height of [y(db, 'left'), y(fold, 'right')]) expect(height, db).toBeCloseTo(top + i * step, 6);
      const rungs = shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === 3 && s.points.length === 2 && s.top === s.bottom);
      expect(rungs.map((s) => Math.round(s.top * 1e6))).toEqual(RUNGS.map((db) => Math.round(dbY(l, db) * 1e6)));
      expect(texts.filter(({ text }) => text === '÷10')).toHaveLength(4);
      // Yatayda da eşit aralık: dekatlar arası hep aynı, 0,1 ile 100 rad/s rayların üstünde.
      const x = [0.1, 1, 10, 100].map((omega) => omegaX(l, omega));
      expect([x[0], x[3]]).toEqual([l.plot.x, l.plot.x + l.plot.w]);
      expect(x[1]! - x[0]!).toBeCloseTo(x[3]! - x[2]!, 9);
      for (const p of [at(-1), at(2, 1, 'iki')]) expect(draw(w, p).layout).toEqual(l);
    }
  });

  it('top eğrinin üstünde ve kendi frekansındadır; gösteride tam bir basamak iner', () => {
    for (const w of [PHONE, WIDE]) {
      const wrong: string[] = [];
      for (const p of STATES) {
        const drawn = draw(w, p);
        const l = drawn.layout;
        const ball = ballOf(drawn);
        const { omega, db } = solve(p) as { omega: number; db: number };
        // Yer, topun kendisinden okunur: yataydan ω, düşeyden dB.
        const read = [10 ** (-1 + (3 * (ball.x - l.plot.x)) / l.plot.w), (-80 * (ball.y - l.plot.y)) / l.plot.h];
        const near = curveOf(drawn).points.reduce((best, point) => (Math.abs(point[0] - ball.x) < Math.abs(best[0] - ball.x) ? point : best));
        if (Math.abs(read[0]! / omega - 1) > 1e-6 || Math.abs(read[1]! - db) > 1e-6 || Math.abs(near[1] - ball.y) > 3) wrong.push(`${w} ${JSON.stringify(p)}`);
      }
      expect(wrong).toEqual([]);
      const step = dbY(layoutAt(w), -20) - dbY(layoutAt(w), 0);
      const [before, after] = [ballOf(draw(w, at(1))), ballOf(draw(w, at(2)))];
      expect((after.y - before.y) / step).toBeCloseTo(1, 2);
    }
  });

  it('eğri düz başlar, köşeden sonra yokuş aşağı iner; ikinci duvar yokuşu iki kat dikleştirir', () => {
    const { layout: l } = draw(WIDE, at(1));
    const heightAt = (drawn: Drawn, omega: number) => curveOf(drawn).points.reduce((best, point) => (Math.abs(point[0] - omegaX(l, omega)) < Math.abs(best[0] - omegaX(l, omega)) ? point : best))[1];
    const drops = (['bir', 'iki'] as const).map((walls) => {
      const drawn = draw(WIDE, at(1, 0, walls));
      expect(curveOf(drawn).points.every(([, y], i, all) => i === 0 || y > all[i - 1]![1])).toBe(true);
      expect(heightAt(drawn, 0.1) - dbY(l, 0)).toBeLessThan(0.5);
      return heightAt(drawn, 100) - heightAt(drawn, 10);
    });
    expect(drops[0]! / (dbY(l, -20) - dbY(l, 0))).toBeCloseTo(1, 2);
    expect(drops[1]! / drops[0]!).toBeCloseTo(2, 9);
    // Turuncu köşeli çizim 0 dB'de köşeye dek düz gider, sonra iner; köşenin noktası ve adı ωₖ'dadır.
    for (const logCorner of [0, 0.4, 1]) {
      const drawn = draw(WIDE, at(1, logCorner));
      const x = omegaX(l, frequencyAt(logCorner));
      const [start, corner, end] = drawn.shapes.find((s) => s.color === THEME.dynamic && s.dash.length > 0 && s.points.length === 3)!.points as [number, number][];
      expect([start![1], corner![1]]).toEqual([dbY(l, 0), dbY(l, 0)]);
      expect(corner![0]).toBeCloseTo(x, 9);
      expect(end![1]).toBeGreaterThan(corner![1] + 60);
      expect(discs(drawn, THEME.dynamic).map((d) => [d.x, d.y])).toEqual([[x, dbY(l, 0)]]);
      const name = drawn.texts.find(({ text }) => text.startsWith('ω_k'))!;
      expect((name.left + name.right) / 2).toBeCloseTo(x, 6);
      expect(name.color).toBe(THEME.dynamic);
    }
  });
});

describe('Bode görünümü: çubuklar, dalgalar ve duvar', () => {
  it('iki çubuk tek doğrusal ölçektedir: çıkışın boyu girişinkinin M katıdır; gösteride onda birine kısalır', () => {
    for (const w of [PHONE, WIDE]) {
      const wrong: string[] = [];
      for (const p of STATES) {
        const drawn = draw(w, p);
        const [input, output] = [barOf(drawn, THEME.mark), barOf(drawn, THEME.text)];
        const { ratio } = solve(p) as { ratio: number };
        if (Math.abs(width(output) / width(input) / ratio - 1) > 1e-6 || output.left !== input.left || Math.abs(width(input) - drawn.layout.bars.w) > 1e-9) wrong.push(`${w} ${JSON.stringify(p)}`);
      }
      expect(wrong).toEqual([]);
      const [before, after] = [barOf(draw(w, at(1)), THEME.text), barOf(draw(w, at(2)), THEME.text)];
      expect(width(before) / width(after)).toBeCloseTo(10, 1);
    }
    // Ana etki 390 px telefonda: girişin çubuğu 200 px'ten uzun, çıkışınki açılışta 20 px'ten uzun; gösteri sonunda 2-3 px.
    const [open, end] = [draw(PHONE, at(1)), draw(PHONE, at(2))];
    expect(width(barOf(open, THEME.mark))).toBeGreaterThanOrEqual(200);
    expect(width(barOf(open, THEME.text))).toBeGreaterThanOrEqual(20);
    expect(Math.round(width(barOf(end, THEME.text)))).toBe(2);
  });

  it('cetvel dB karşılıklarını çubuğun ölçeğinde gösterir: 0 dB tam boyda, −6 dB yarıda, −20 dB onda birde', () => {
    const drawn = draw(WIDE, at(1));
    const { bars } = drawn.layout;
    for (const text of ['0 dB', '−6 dB', '−20 dB']) {
      const mark = drawn.texts.find((entry) => entry.text === text)!;
      const read = ((mark.left + mark.right) / 2 - bars.x) / bars.w;
      expect(20 * Math.log10(read), text).toBeCloseTo(Number(text.replace('−', '-').replace(' dB', '')), 1);
    }
  });

  it('çıkış dalgası girişle aynı frekanstadır, M kat küçük ve faz kadar geridedir; ok girişin tepesinden sonraya bakar', () => {
    for (const w of [PHONE, WIDE])
      for (const p of [at(0), at(1), at(2), at(0.5, 0.5, 'iki'), at(1, 0, 'iki'), at(2, 0, 'iki')]) {
        const drawn = draw(w, p);
        const where = `${w} ${JSON.stringify(p)}`;
        const [input, output] = [waveOf(drawn, THEME.mark), waveOf(drawn, THEME.text)];
        const { ratio, phase } = solve(p) as { ratio: number; phase: number };
        expect(amplitudeOf(output) / amplitudeOf(input) / ratio, where).toBeCloseTo(1, 2);
        expect(width(output), where).toBeCloseTo(width(input), 9);
        expect(input.right, where).toBeLessThan(output.left);
        expect(crestTurn(input), where).toBeCloseTo(0.25, 2);
        const lag = crestTurn(output) - crestTurn(input);
        expect(Math.abs(lag - -phase / 360), where).toBeLessThan(0.02);
        // Aynı frekans: dalga bir tur sonra kendini yineler.
        const ys = output.points.map(([, y]) => y);
        expect(Math.max(...ys.slice(0, 61).map((y, i) => Math.abs(y - ys[i + 60]!))), where).toBeLessThan(1e-6);
        // Gecikme oku: ucu (üçgenin sivri köşesi) sağdadır, girişin tepesinden çıkışın tepesine gider.
        const head = drawn.shapes.find((s) => s.kind === 'fill' && s.color === THEME.text && s.points.length === 3)!;
        const [tip, ...base] = head.points as [[number, number], ...[number, number][]];
        const shaft = strokes(drawn, THEME.text, 1.75)[0]!;
        const turn = width(output) / 2;
        expect(base.every(([x]) => x < tip[0]), where).toBe(true);
        expect(shaft.points[0]![0], where).toBeCloseTo(output.left + 0.25 * turn, 6);
        expect(tip[0], where).toBeCloseTo(output.left + (0.25 - phase / 360) * turn, 6);
        expect(drawn.texts.map(({ text }) => text), where).toContain(`${Math.round(-phase)}° geride`);
      }
    // Eksenin adı tuvaldedir ve zaman sağa akar: ortadaki duvar yüzünden dalga uzayda ilerliyor diye okunursa, geride
    // kalan tepenin sağda olması "geride" yazısıyla çelişirdi. Dar telefonda yazı kısalır, ad kalır.
    expect([260, PHONE, WIDE].map((w) => textsOf(draw(w, at(1))).filter((text) => /zaman|tur/u.test(text)))).toEqual([['zaman →, 2 tur'], ['zaman →, her frekansta 2 tur'], ['zaman →, her frekansta 2 tur']]);
    // Dalgalar her frekansta aynı sıklıktadır: giriş hiç değişmez, yazı ve eksendeki tur işaretleri bunu söyler.
    for (const w of [PHONE, WIDE]) {
      const [low, high] = [draw(w, at(-1)), draw(w, at(2))];
      expect(waveOf(low, THEME.mark).points).toEqual(waveOf(high, THEME.mark).points);
      const { input } = high.layout;
      const ticks = strokes(high, THEME.muted, 1.5).filter((s) => s.left === s.right && s.right <= input.x + input.w + 1e-9 && s.top > input.y && s.bottom < input.y + input.h);
      expect(ticks.map((s) => (s.left - input.x) / input.w)).toEqual([0, 0.5, 1].map((share) => expect.closeTo(share, 9)));
    }
    // Gecikme birkaç pikselden küçükse ok çizilmez, sayı yazılır.
    const slow = draw(PHONE, at(-1));
    expect(slow.shapes.filter((s) => s.kind === 'fill' && s.points.length === 3)).toEqual([]);
    expect(textsOf(slow)).toContain('6° geride');
  });

  it('duvar iki dalganın arasındadır; sayısı seçilen kadar, kalınlığı zaman sabitiyle orantılıdır', () => {
    for (const w of [PHONE, WIDE])
      for (const walls of ['bir', 'iki'] as const) {
        const thickness = [0, 0.3, 1].map((logCorner) => {
          const drawn = draw(w, at(1, logCorner, walls));
          const bricks = drawn.shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.loss);
          expect(bricks).toHaveLength(walls === 'iki' ? 2 : 1);
          expect(bricks[0]!.left).toBeGreaterThan(waveOf(drawn, THEME.mark).right);
          expect(bricks.at(-1)!.right).toBeLessThan(waveOf(drawn, THEME.text).left);
          expect(textsOf(drawn)).toContain(walls === 'iki' ? '2 duvar' : 'duvar');
          return width(bricks[0]!);
        });
        expect(thickness[0]! / thickness[1]!).toBeCloseTo(2, 9);
        expect(thickness[0]! / thickness[2]!).toBeCloseTo(10, 9);
      }
  });

  it('iki duvarın arası uzak çizilir: açıktır ve aradaki çizgiyi iki eğik çentik keser; tek duvarda bu işaret yoktur', () => {
    /** İki dalganın arasındaki gri çizgiler; panellerin kenarındaki tur işaretleri sayılmaz */
    const marks = (drawn: Drawn) => strokes(drawn, THEME.muted, 1.5).filter((s) => s.left > waveOf(drawn, THEME.mark).right + 1 && s.right < waveOf(drawn, THEME.text).left - 1);
    for (const w of [260, PHONE, WIDE])
      for (const logCorner of [0, 0.3, 1]) {
        const where = `${w} ${logCorner}`;
        expect(marks(draw(w, at(1, logCorner))), where).toEqual([]);
        const drawn = draw(w, at(1, logCorner, 'iki'));
        const [first, second] = drawn.shapes.filter((s) => s.kind === 'fillRect' && s.color === THEME.loss) as [DrawnShape, DrawnShape];
        expect(second.left - first.right, where).toBeGreaterThanOrEqual(20);
        const [notches, rest] = [marks(drawn).filter((s) => s.top !== s.bottom), marks(drawn).filter((s) => s.top === s.bottom)];
        expect([notches.length, rest.length], where).toEqual([2, 2]);
        // Çentikler aynı yöne yatık, aralarında boşluk var; çizgi iki duvardan çıkar ve o boşlukta kesiktir.
        const [a, b] = notches.map((s) => ({ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2, lean: (s.points[1]![0] - s.points[0]![0]) / (s.points[1]![1] - s.points[0]![1]) })) as [Notch, Notch];
        expect(a.lean, where).toBeCloseTo(b.lean, 9);
        expect(b.x - a.x, where).toBeGreaterThanOrEqual(5);
        expect(rest.map((s) => [s.left, s.right, s.top]), where).toEqual([[first.right, a.x, a.y], [b.x, second.left, b.y]].map((line) => line.map((value) => expect.closeTo(value, 9))));
      }
  });
});

describe('Bode görünümü: kilit', () => {
  it('kilitliyken eğri, top, köşe, çıkış dalgası, çıkış çubuğu ve katlar yoktur; kare seçilen frekansı ele vermez', () => {
    for (const w of [PHONE, WIDE]) {
      const locked = draw(w, at(1), true);
      expect(textsOf(locked).filter((text) => text !== '×10')).toEqual([
        'dB', '0', '−20', '−40', '−60', '−80', 'ω', '0,1', '1', '10', '100\u202frad/s', 'giriş', 'zaman →, her frekansta 2 tur', 'duvar', 'giriş', '1', 'çıkış', 'çıkış',
      ]);
      expect(locked.shapes.filter((s) => s.color === THEME.text || s.color === THEME.dynamic)).toEqual([]);
      expect(strokes(locked, THEME.mark, 2.5)).toHaveLength(1);
      expect(barOf(locked, THEME.mark)).toBeDefined();
      const { layout: _layout, ...frame } = locked;
      const { layout: _other, ...moved } = draw(w, at(2), true);
      expect(moved).toEqual(frame);
    }
    for (const p of [at(1), at(2, 0.5, 'iki')]) {
      expect(new Set(readoutRows(solve(p), true).map((row) => row.value))).toEqual(new Set(['—']));
      expect(stageLabel(p, solve(p), true)).not.toMatch(/kat|onda|oran|geride|−(?:20|40|3)/u);
      expect(summaryText(p, solve(p), true)).not.toMatch(/dB|kat|geride/u);
    }
    expect(LEGEND.map(({ text }) => text).join(' ')).not.toMatch(/kat |onda|10/u);
  });
});

describe('Bode görünümü: yazılar', () => {
  it('tuval yazıları tablodaki değerlerdir ve lejanttaki renklerdedir', () => {
    for (const p of [at(1), at(2), at(0, 0), at(1, 0, 'iki'), at(2, 0, 'iki'), at(-1, 1)]) {
      const drawn = draw(WIDE, p);
      const rows = Object.fromEntries(readoutRows(solve(p), false).map((row) => [row.id, row.value]));
      const color = (text: string) => drawn.texts.filter((entry) => entry.text === text).map((entry) => entry.color);
      expect(color(rows.db!)).toEqual([THEME.text]);
      expect(color(rows.ratio!)).toContain(THEME.text);
      expect(color(`${rows.phase!.replace('−', '')} geride`)).toEqual([THEME.text]);
    }
    expect(draw(WIDE, at(1)).texts.filter(({ text }) => text === 'giriş').map(({ color }) => color)).toEqual([THEME.mark, THEME.mark]);
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['output', 'Genlik eğrisi, çıkış dalgası ve çıkış çubuğu'],
      ['input', 'Giriş dalgası, çıkıştaki soluk eşi ve giriş çubuğu'],
      ['corner', 'Köşe frekansı ve köşeli yaklaşık çizim (kesikli)'],
      ['wall', 'Duvar: kalınlığı zaman sabitiyle orantılı'],
    ]);
  });

  it('tablonun satırları: açılış, gösteri sonu, hazır ayarlar ve aralığın uçları', () => {
    const table = (p: BodeParams) => readoutRows(solve(p), false).map((row) => row.value.replace('\u202f', ' '));
    expect(readoutRows(solve(at(1)), false).map(({ label, symbol }) => `${label} ${symbol}`.trim())).toEqual([
      'Genlik oranı, desibelle', 'Genlik oranı M', 'Faz φ', 'Köşeye göre frekans ω/ωₖ', 'Bir duvarın zaman sabiti τ',
    ]);
    expect(table(at(1))).toEqual(['−20,0 dB', '0,10', '−84°', '10', '1,00 s']);
    expect(table(at(2))).toEqual(['−40,0 dB', '0,010', '−89°', '100', '1,00 s']);
    expect(table(at(0))).toEqual(['−3,0 dB', '0,71', '−45°', '1', '1,00 s']);
    expect(table(at(-1))).toEqual(['0,0 dB', '1,00', '−6°', '0,1', '1,00 s']);
    expect(table(at(1, 0, 'iki'))).toEqual(['−40,1 dB', '0,0099', '−169°', '10', '1,00 s']);
    expect(table(at(2, 0, 'iki'))).toEqual(['−80,0 dB', '0,00010', '−179°', '100', '1,00 s']);
    expect(table(at(-1, 1))).toEqual(['0,0 dB', '1,00', '−1°', '0,01', '0,10 s']);
    expect([1, 0.996, 0.7071, 0.0995, 0.05, 0.0099995, 0.0099, 0.00009999].map(ratioText)).toEqual(['1,00', '1,00', '0,71', '0,10', '0,050', '0,010', '0,0099', '0,00010']);
  });

  it('ekran okuyucu metni her kontrolü söyler ve aralığın uçlarında da doğrudur', () => {
    const read = (p: BodeParams) => summaryText(p, solve(p), false).replaceAll('\u202f', ' ');
    expect(read(at(1))).toBe('Girişin açısal frekansı 10 rad/s, köşe frekansı 1 rad/s, bir duvar: genlik eğrisi −20,0 dB, çıkışın genliği girişin 0,10 katı, çıkış 84° geride.');
    expect(read(at(2, 0, 'iki'))).toBe('Girişin açısal frekansı 100 rad/s, köşe frekansı 1 rad/s, art arda ve birbirinden uzak iki duvar: genlik eğrisi −80,0 dB, çıkışın genliği girişin 0,00010 katı, çıkış 179° geride.');
    expect(read(at(-1, 1))).toBe('Girişin açısal frekansı 0,1 rad/s, köşe frekansı 10 rad/s, bir duvar: genlik eğrisi 0,0 dB, çıkışın genliği girişin 1,00 katı, çıkış 1° geride.');
    expect(new Set([at(1), at(1.1), at(1, 0.1), at(1, 0, 'iki')].map(read)).size).toBe(4);
    for (const p of [at(1), at(-1, 1), at(2, 0, 'iki')]) expect(stageLabel(p, solve(p), false).replaceAll('\u202f', ' ')).toContain(read(p));
    expect(summaryText(at(1), solve(at(1)), true).replaceAll('\u202f', ' ')).toBe('Girişin açısal frekansı 10 rad/s, köşe frekansı 1 rad/s, bir duvar.');
  });

  it('yazılar hiçbir durumda birbirine, eğriye, topa ve duvara binmez, tuvalden taşmaz', () => {
    const measures = { dejavu: dejavuMeasure, dar: narrowMeasure, 'geniş aralık': wideSpacingMeasure };
    const found: string[] = [];
    const missing: string[] = [];
    const sweep = (w: number, name: keyof typeof measures, states: readonly BodeParams[]) => {
      const l = layoutAt(w);
      for (const p of states) {
        const s = sceneOf(p);
        const labels = placeLabels(l, s, measures[name]);
        const where = `${w} ${name} ${JSON.stringify(p)}`;
        for (const hit of collisions(l, s, labels)) found.push(`${where}: ${hit}`);
        for (const id of ['db', 'output-value', 'lag', 'corner', 'fold0', 'fold-80']) if (!labels.some((label) => label.id === id)) missing.push(`${where}: ${id}`);
        if (!labels.some((label) => label.text.startsWith('zaman →'))) missing.push(`${where}: zaman ekseninin adı`);
      }
      for (const walls of ['bir', 'iki'] as const) {
        const s = sceneOf(at(1, 0, walls), true);
        for (const hit of collisions(l, s, placeLabels(l, s, measures[name]))) found.push(`${w} ${name} kilitli ${walls}: ${hit}`);
      }
    };
    // Bütün durumlar en dar telefonda ve ölçülen iki genişlikte; ara genişliklerde her üçüncü frekans.
    const some = STATES.filter(({ logOmega, logCorner }) => Math.round(10 * logOmega + 10) % 3 === 0 && Math.round(10 * logCorner) % 2 === 0);
    for (const w of [260, PHONE, WIDE]) for (const name of ['dejavu', 'geniş aralık'] as const) sweep(w, name, STATES);
    for (const w of [260, 300, PHONE, 358, 519, 520, 584, 700, 872]) for (const name of ['dejavu', 'dar', 'geniş aralık'] as const) sweep(w, name, some);
    expect([...new Set(found.map((entry) => entry.replace(/\{.*\}/, '')))].slice(0, 30)).toEqual([]);
    expect(found.slice(0, 10)).toEqual([]);
    expect(missing.slice(0, 10)).toEqual([]);
  }, 30_000);
});
