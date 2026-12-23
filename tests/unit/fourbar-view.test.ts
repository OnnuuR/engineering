import { describe, expect, it } from 'vitest';
import { computeLayout, projectOf, restMotion, type Layout } from '@/components/sims/fourbar/geometry';
import { labelBox, sceneLabels, type Live } from '@/components/sims/fourbar/labels';
import { drawScene } from '@/components/sims/fourbar/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/fourbar/text';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { arcsOf, balanceOf, poseAt, transmission, type Linkage, type Motion } from '@/lib/physics/fourbar';
import { fourbarSim } from '@/lib/sim/fourbar.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.fourbar!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const link = (a: number, b: number, c: number, d: number): Linkage => ({ a, b, c, d });
const OPEN = link(3, 6, 5, 7);
const END = link(3, 6, 3, 7);
const DOUBLE_CRANK = link(6, 5, 7, 3);
const DOUBLE_ROCKER = link(7, 3, 6, 5);
const ALL = [OPEN, END, DOUBLE_CRANK, DOUBLE_ROCKER, link(5, 7, 3, 6), link(3, 6, 4, 7), link(7.6, 7.6, 7.6, 7.6), link(2, 7.6, 7.6, 7.6), link(3, 3, 3, 7.6), link(7.6, 3, 3, 3)];
type P = readonly [number, number];
const DEGREE = 180 / Math.PI;

function draw(l: Layout, q: Linkage, { locked = false, motion = restMotion(q) }: { locked?: boolean; motion?: Motion } = {}) {
  const pose = poseAt(q, motion);
  const live: Live = { kind: 'Tür', extremes: '10,0 cm', middles: '9,0 cm', excess: balanceOf(q).excess, mu: Math.round(transmission(pose.mu) * DEGREE) };
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { labels: sceneLabels(l, q.d, locked ? null : live), link: q, pose, arcs: arcsOf(q, motion), locked }, THEME);
  return recording;
}
const length = ([a, b]: readonly P[]) => Math.hypot(b![0] - a![0], b![1] - a![1]);
/** 7 px'lik çizgiler: sabit, çıkış, biyel, giriş sırasıyla; 9 px'likler terazinin kolları */
const strokes = (shapes: readonly DrawnShape[], width: number) => shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === width);
/** Sınır çentikleri: 4 px, 14 px boyunda */
const ticks = (shapes: readonly DrawnShape[], color: string) => strokes(shapes, 4).filter((s) => s.color === color);

describe('dört çubuk sahnesi', () => {
  it('yazılar birbirine binmez, tuvalden taşmaz; tür, açı ve toplamlar mekanizmanın dışındadır', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const area = { left: l.linkage.x, right: l.linkage.x + l.linkage.w, top: l.linkage.y, bottom: l.linkage.y + l.linkage.h };
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        for (const ground of [3, 7.6]) {
          const live: Live = { kind: 'Değişim noktalı', extremes: '15,2 cm', middles: '15,2 cm', excess: 0, mu: 38 };
          const boxes = sceneLabels(l, ground, live).map((label) => [label.id, labelBox(label, measure)] as const);
          boxes.forEach(([id, box], i) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.push(`${width} ${name}: ${id} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 2, 0)) failures.push(`${width} ${name}: ${id} ile ${other}`);
            if (id !== 'input' && id !== 'output' && overlaps(box, area, 0)) failures.push(`${width} ${name}: ${id} mekanizmanın içinde`);
          });
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('her çizim kendi kutusunda, her çubuk kendi rengindedir; iki ölçek hiçbir boyla değişmez', () => {
    const failures: string[] = [];
    /** Sabit, çıkış, biyel, giriş: lejantın renkleri (`dort-cubuk-lab.spec.ts` onları sayfada okur) */
    const colors = [THEME.loss, THEME.elevation, THEME.dynamic, THEME.staticColor];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const q of ALL) {
        for (const phase of [0, 0.7, 1.9, 3, 4.1, 5.5]) {
          const { shapes } = draw(l, q, { motion: { phase, side: 1 } });
          const [linkage, arms] = [strokes(shapes, 7), strokes(shapes, 9)];
          // Biyelin boyu her anda ölçekle orantılıdır.
          const drawn = linkage.map((s) => length(s.points) / l.scale);
          [q.d, q.c, q.b, q.a].forEach((want, i) => Math.abs(drawn[i]! - want) > 1e-6 && failures.push(`${width} ${JSON.stringify(q)}: çubuk ${i}`));
          linkage.forEach((s, i) => s.color !== colors[i] && failures.push(`${width}: çubuk ${i} rengi`));
          const total = arms.reduce((sum, s) => sum + length(s.points), 0) / l.armScale;
          if (Math.abs(total - (q.a + q.b + q.c + q.d)) > 1e-6) failures.push(`${width}: terazi boyu`);
          for (const [rect, parts] of [[l.linkage, [...linkage, ...strokes(shapes, 2), ...strokes(shapes, 3)]], [l.balance, arms]] as const) {
            for (const s of parts) {
              if (s.points.length === 2 && s.color === THEME.text) continue;
              if (rect === l.linkage && s.top > l.linkage.y + l.linkage.h) continue;
              if (s.left < rect.x || s.right > rect.x + rect.w || s.top < rect.y || s.bottom > rect.y + rect.h) failures.push(`${width} ${JSON.stringify(q)} ${phase}: taşma`);
            }
          }
        }
      }
    }
    expect([...new Set(failures)].slice(0, 5)).toEqual([]);
  });

  it('gösteri: girişin yolu daireden iki ucu çentikli yaya döner; açık kalan aralık telefonda en az 40 px', () => {
    for (const width of [262, 332]) {
      const l = layoutFor(width);
      expect(ticks(draw(l, OPEN).shapes, THEME.staticColor)).toEqual([]);
      const { shapes } = draw(l, END);
      const limits = ticks(shapes, THEME.staticColor);
      expect(limits).toHaveLength(2);
      const [low, high] = limits.map((s): P => [(s.points[0]![0] + s.points[1]![0]) / 2, (s.points[0]![1] + s.points[1]![1]) / 2]) as [P, P];
      expect(length([low, high]), `${width}`).toBeGreaterThanOrEqual(40);
      // Sınırlar elle: cos θ = (3² + 7² − 9²)/(2·3·7)
      const [ox, oy] = projectOf(l, END)([0, 0]);
      for (const [x, y] of [low, high]) expect(Math.atan2(Math.abs(oy - y), x - ox)).toBeCloseTo(Math.acos(-23 / 42), 3);
      expect(Math.sign(oy - low[1])).toBe(-Math.sign(oy - high[1]));
    }
  });

  it('tam dönen ucun yolu dairedir, salınanınki çentikli: dört tür', () => {
    const l = layoutFor(332);
    const limited = (q: Linkage) => [THEME.staticColor, THEME.elevation].map((color) => ticks(draw(l, q).shapes, color).length);
    expect(limited(OPEN)).toEqual([0, 2]);
    expect(limited(link(5, 7, 3, 6))).toEqual([2, 0]);
    expect(limited(DOUBLE_CRANK)).toEqual([0, 0]);
    expect(limited(DOUBLE_ROCKER)).toEqual([2, 2]);
    expect(limited(END)).toEqual([2, 2]);
  });

  it('terazi ağır yana eğilir: solda en kısa ile en uzun, sağda öbür ikisi; eğim farkla büyür ve 20°\'de dayanır', () => {
    const l = layoutFor(332);
    const color = { a: THEME.staticColor, b: THEME.dynamic, c: THEME.elevation, d: THEME.loss };
    /** Kolların uçlarının yüksekliği (artı: sol uç aşağıda) ve her koldaki renkler */
    const read = (q: Linkage) => {
      const bars = strokes(draw(l, q).shapes, 9);
      const pivot = bars[0]!.points[0]!;
      const side = (sign: number) => bars.filter((s) => Math.sign(s.points[1]![0] - pivot[0]) === sign);
      const end = (sign: number) => side(sign).map((s) => s.points[1]!).sort((p, r) => sign * (r[0] - p[0]))[0]!;
      const [left, right] = [end(-1), end(1)];
      return { drop: left[1] - pivot[1], rise: right[1] - pivot[1], tilt: Math.atan2(left[1] - pivot[1], pivot[0] - left[0]) * DEGREE, colors: [side(-1), side(1)].map((bar) => bar.map((s) => s.color).sort()) };
    };
    expect(read(OPEN).colors).toEqual([[color.a, color.d].sort(), [color.b, color.c].sort()]);
    expect(read(DOUBLE_CRANK).colors).toEqual([[color.d, color.c].sort(), [color.a, color.b].sort()]);
    // Açılışta 10 < 11: sağ aşağıda. Gösteri sonunda 10 > 9: sol aşağıda.
    expect(read(OPEN).drop).toBeLessThan(0);
    expect(read(OPEN).rise).toBeGreaterThan(0);
    expect(read(END).drop).toBeGreaterThan(0);
    expect(read(END).rise).toBeLessThan(0);
    expect(read(END).tilt).toBeCloseTo(8, 6);
    expect(read(link(4, 5, 6, 7.6)).tilt).toBeCloseTo(0.6 * 8, 6);
    expect(read(link(3, 3, 3, 7.6)).tilt).toBeCloseTo(20, 6);
    expect(read(link(2, 7.6, 7.6, 7.6)).tilt).toBeCloseTo(-20, 6);
    expect(read(link(3, 6, 4, 7)).tilt).toBeCloseTo(0, 6);
  });

  it('aktarma açısının yayı çıkış ekleminde, çizilen iki çubuğun arasındaki dar açıdır; 40°\'nin altında uyarı rengi', () => {
    const l = layoutFor(332);
    const seen = new Set<string>();
    for (const q of [OPEN, END, DOUBLE_CRANK, DOUBLE_ROCKER]) {
      for (let i = 0; i < 24; i++) {
        const { shapes, texts } = draw(l, q, { motion: { phase: (i * Math.PI) / 12 + 0.1, side: 1 } });
        const [, output, coupler] = strokes(shapes, 7);
        const B = output!.points[1]!;
        const [D, A] = [output!.points[0]!, coupler!.points[0]!];
        const between = Math.acos(((A[0] - B[0]) * (D[0] - B[0]) + (A[1] - B[1]) * (D[1] - B[1])) / (length([A, B]) * length([D, B])));
        const narrow = Math.min(between, Math.PI - between);
        const arc = strokes(shapes, 3)[0]!;
        for (const p of arc.points) expect(length([p, B])).toBeCloseTo(24, 6);
        const chord = length([arc.points[0]!, arc.points.at(-1)!]);
        expect(2 * Math.asin(chord / 48)).toBeCloseTo(narrow, 6);
        // Yay çıkış çubuğunun üstünden başlar.
        const start = arc.points[0]!;
        expect(((start[0] - B[0]) * (D[0] - B[0]) + (start[1] - B[1]) * (D[1] - B[1])) / (24 * length([D, B]))).toBeCloseTo(1, 9);
        const low = Math.round(narrow * DEGREE) < 40;
        expect(arc.color).toBe(low ? THEME.bad : THEME.text);
        const written = texts.find(({ text }) => text.startsWith('aktarma açısı'))!;
        expect(written).toMatchObject({ text: `aktarma açısı ${Math.round(narrow * DEGREE)}°${low ? ', düşük' : ''}`, color: low ? THEME.bad : THEME.text });
        seen.add(`${low} ${between > Math.PI / 2}`);
      }
    }
    expect(seen.size).toBe(4);
  });

  it('kilitliyken yol, sınır, aktarma açısı ve değer yok; terazi yatay', () => {
    const { shapes, texts } = draw(layoutFor(332), END, { locked: true });
    expect(texts.map(({ text }) => text)).toEqual(['giriş', 'çıkış']);
    expect([...strokes(shapes, 4), ...strokes(shapes, 3)]).toEqual([]);
    expect(shapes.filter((s) => s.points.length > 4)).toEqual([]);
    const ys = strokes(shapes, 9).flatMap((s) => s.points.map(([, y]) => y));
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-9);
  });
});

describe('dört çubuk metinleri', () => {
  const q = (patch: Partial<Linkage> = {}) => fourbarSim.solve({ ...END, ...patch });
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('tablo: dört tür, gösteri sonu ve kilit', () => {
    const values = (state: Linkage, locked = false) => readoutRows(fourbarSim.solve({ ...state }), locked).map((row) => plain(row.value));
    expect(values(OPEN)).toEqual(['Krank-sarkaç', '360°', '74°', '41,4°', '10,0 cm', '11,0 cm']);
    expect(values(END)).toEqual(['Üçlü sarkaç', '246°', '246°', '0,0°', '10,0 cm', '9,0 cm']);
    expect(values(DOUBLE_CRANK)).toEqual(['Çift krank', '360°', '360°', '21,8°', '10,0 cm', '11,0 cm']);
    expect(values(DOUBLE_ROCKER)).toEqual(['Çift sarkaç', '74°', '89°', '0,0°', '10,0 cm', '11,0 cm']);
    expect(values(link(3, 6, 4, 7))[0]).toBe('Değişim noktalı');
    expect(new Set(values(END, true))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (patch: Partial<Linkage> = {}, locked = false) => plain(summaryText(q(patch), locked));
    expect(say()).toBe('Giriş 3,0 cm, biyel 6,0 cm, çıkış 3,0 cm, sabit çubuk 7,0 cm: üçlü sarkaç. Giriş 246° salınır, çıkış 246° salınır; en küçük aktarma açısı 0,0°.');
    expect(say({ c: 5 })).toContain('krank-sarkaç. Giriş tam tur döner, çıkış 74° salınır');
    expect(new Set([{}, { a: 3.2 }, { b: 6.2 }, { c: 3.2 }, { d: 6.8 }].map((patch) => say(patch))).size).toBe(5);
    expect(say({}, true)).toBe('Giriş 3,0 cm, biyel 6,0 cm, çıkış 3,0 cm, sabit çubuk 7,0 cm.');
    expect(stageLabel(q(), true)).not.toMatch(/salın|döner|sarkaç|Terazi/);
    expect(stageLabel(q(), false)).toContain('Terazi en kısa ile en uzunun yanına eğik.');
    expect(stageLabel(q({ c: 5 }), false)).toContain('Terazi öbür ikisinin yanına eğik.');
    expect(stageLabel(q({ c: 4 }), false)).toContain('Terazi dengede.');
  });
});
