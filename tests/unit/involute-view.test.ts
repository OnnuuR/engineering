import { describe, expect, it } from 'vitest';
import { closeProject, computeLayout, momentAt, wholeProject, type Layout } from '@/components/sims/involute/geometry';
import { labelBox, sceneLabels } from '@/components/sims/involute/labels';
import { REST_PHASE, SECONDS_PER_PITCH, phaseAt } from '@/components/sims/involute/loop';
import { drawScene } from '@/components/sims/involute/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/involute/text';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { pointOnLine } from '@/lib/physics/involute';
import { involuteSim, pairOf, type InvoluteParams } from '@/lib/sim/involute.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.involute!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const OPEN: InvoluteParams = { shift: 0, z1: 20, z2: 40, view: 'teeth', alpha: '20' };
const END: InvoluteParams = { ...OPEN, shift: 2 };
const LIVE = { ratio: '2,00', angle: '22,4°', touching: 2 };

function draw(l: Layout, params: InvoluteParams, locked = false, phase = REST_PHASE) {
  const pair = pairOf(params);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { labels: sceneLabels(l, pair, params.view, locked ? null : LIVE), pair, view: params.view, moment: momentAt(pair, phase), locked }, THEME);
  return recording;
}
/** Yakın pencerede çizilen kalın değme yolu */
const path = (l: Layout, params: InvoluteParams) => draw(l, params).shapes.find((s) => s.color === THEME.mark && s.lineWidth === 5)!.points;
const lengthOf = (points: ReadonlyArray<readonly [number, number]>) => Math.hypot(points[1]![0] - points[0]![0], points[1]![1] - points[0]![1]);

describe('dişli sahnesi', () => {
  it('yazılar birbirine ve iki pencereye binmez, tuvalden taşmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const areas = [l.whole, l.close].map((r) => ({ left: r.x, right: r.x + r.w, top: r.y, bottom: r.y + r.h }));
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        const boxes = sceneLabels(l, pairOf(END), 'teeth', LIVE).map((label) => [label.id, labelBox(label, measure)] as const);
        boxes.forEach(([id, box], i) => {
          if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.push(`${width} ${name}: ${id} taşıyor`);
          for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 2, 0)) failures.push(`${width} ${name}: ${id} ile ${other}`);
          if (areas.some((area) => overlaps(box, area, 0))) failures.push(`${width} ${name}: ${id} pencerede`);
        });
      }
    }
    expect(failures).toEqual([]);
  });

  it('en büyük çift de bütün penceresine sığar; ölçek hiçbir kontrolle değişmez', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of [{ ...OPEN, z1: 27, z2: 45, shift: 4 }, { ...OPEN, z1: 18, z2: 28 }]) {
        const pair = pairOf(params);
        const project = wholeProject(l, pair);
        const [left] = project([-pair.gears[0].tip, 0]);
        const [right] = project([pair.center + pair.gears[1].tip, 0]);
        const [, top] = project([0, -pair.gears[1].tip]);
        expect(left).toBeGreaterThanOrEqual(l.whole.x - 1e-6);
        expect(right).toBeLessThanOrEqual(l.whole.x + l.whole.w + 1e-6);
        expect(top).toBeGreaterThanOrEqual(l.whole.y - 1e-6);
        expect(right - left).toBeCloseTo(l.wholeScale * (4 * (params.z1 + params.z2) + 8 + params.shift), 6);
        // Değme yolu yakın pencerenin içinde
        const near = closeProject(l, pair);
        for (const s of [pair.start, pair.end]) {
          const [x, y] = near(pointOnLine(pair, s));
          expect(x > l.close.x && x < l.close.x + l.close.w && y > l.close.y && y < l.close.y + l.close.h, `${width}`).toBe(true);
        }
      }
    }
  });

  it('gösteri: değme yolu telefonda en az 40 px kısalır, kavrama hattı gözle görülür eğilir', () => {
    for (const width of [262, 332]) {
      const l = layoutFor(width);
      expect(lengthOf(path(l, OPEN)) - lengthOf(path(l, END)), `${width}`).toBeGreaterThanOrEqual(40);
    }
    const tilt = (points: ReadonlyArray<readonly [number, number]>) => (Math.atan2(points[1]![0] - points[0]![0], points[1]![1] - points[0]![1]) * 180) / Math.PI;
    const l = layoutFor(332);
    // Hat yukarıda döndürenin, aşağıda döndürülenin tarafındadır.
    expect(tilt(path(l, OPEN))).toBeCloseTo(20, 6);
    expect(tilt(path(l, END))).toBeCloseTo((Math.acos((60 * 2 * Math.cos(Math.PI / 9)) / 122) * 180) / Math.PI, 6);
  });

  it('noktalar her anda hattın üstündedir; oklar hat boyunca, döndürülene doğrudur; iki dişin çizilen yüzü noktada buluşur', () => {
    const l = layoutFor(332);
    for (const params of [OPEN, END, { ...OPEN, alpha: '25' as const, z1: 18 }]) {
      const [a, b] = path(l, params) as unknown as [readonly [number, number], readonly [number, number]];
      const [ux, uy] = [(b[0] - a[0]) / lengthOf([a, b]), (b[1] - a[1]) / lengthOf([a, b])];
      const away = ([x, y]: readonly [number, number]) => Math.abs((x - a[0]) * uy - (y - a[1]) * ux);
      for (const phase of [REST_PHASE, 0.3, 0.7]) {
        const { shapes } = draw(l, params, false, phase);
        const dots = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.text && s.right - s.left === 12).map((s): [number, number] => [(s.left + s.right) / 2, (s.top + s.bottom) / 2]);
        const arrows = shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.dynamic);
        expect(dots.length).toBeGreaterThan(0);
        expect(arrows).toHaveLength(dots.length);
        dots.forEach((dot, i) => {
          expect(away(dot)).toBeLessThan(1e-6);
          const [from, to] = arrows[i]!.points as [[number, number], [number, number]];
          expect(from).toEqual([expect.closeTo(dot[0], 6), expect.closeTo(dot[1], 6)]);
          expect(away(to)).toBeLessThan(1e-6);
          expect([to[0] > from[0], to[1] > from[1]]).toEqual([true, true]);
          for (const color of [THEME.staticColor, THEME.elevation]) {
            const outline = shapes.findLast((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === 2)!.points;
            const gap = Math.min(...outline.map(([x, y], n) => {
              const [px, py] = outline[(n + 1) % outline.length]!;
              const [dx, dy] = [px - x, py - y];
              const t = Math.min(1, Math.max(0, ((dot[0] - x) * dx + (dot[1] - y) * dy) / (dx * dx + dy * dy || 1)));
              return Math.hypot(x + t * dx - dot[0], y + t * dy - dot[1]);
            }));
            expect(gap).toBeLessThan(0.6);
          }
        });
      }
    }
  });

  it('ip çizimi: düğümler hat üstünde temel hatve aralıklıdır, iki evolvent düğümde buluşur; diş ve ok yoktur', () => {
    const l = layoutFor(332);
    const pair = pairOf(END);
    const { knots } = momentAt(pair, REST_PHASE);
    expect(knots.length).toBe(4);
    knots.forEach(({ at, curves }, i) => {
      if (i > 0) expect(Math.hypot(at[0] - knots[i - 1]!.at[0], at[1] - knots[i - 1]!.at[1])).toBeCloseTo(pair.basePitch, 9);
      for (const [k, curve] of curves.entries()) {
        expect(Math.hypot(curve.at(-1)![0] - at[0], curve.at(-1)![1] - at[1])).toBeLessThan(1e-9);
        expect(Math.hypot(curve[0]![0] - (k === 0 ? 0 : pair.center), curve[0]![1])).toBeCloseTo(pair.gears[k]!.base, 9);
      }
    });
    const { shapes } = draw(l, { ...END, view: 'rope' });
    expect(shapes.filter((s) => s.color === THEME.dynamic)).toEqual([]);
    expect(shapes.filter((s) => s.color === THEME.staticColor && s.lineWidth === 3)).toHaveLength(4);
  });

  it('değen çift sayısı yalnızca dişler çizilirken yazılır: ip çiziminde düğüm sayısı ondan çoktur', () => {
    const { contacts, knots } = momentAt(pairOf(END), REST_PHASE);
    expect(knots.length).toBeGreaterThan(contacts.length);
    const written = (view: InvoluteParams['view']) => draw(layoutFor(332), { ...END, view }).texts.map(({ text }) => text);
    expect(written('teeth')).toContain('değen çift: 2');
    expect(written('rope')).toEqual(written('teeth').filter((text) => text !== 'değen çift: 2'));
  });

  it('kilitliyken hat, nokta, ok, açı ve değer yok', () => {
    for (const view of ['teeth', 'rope'] as const) {
      const { shapes, texts } = draw(layoutFor(332), { ...END, view }, true);
      expect(shapes.filter((s) => [THEME.mark, THEME.dynamic].includes(s.color))).toEqual([]);
      expect(shapes.filter((s) => s.kind === 'fill' && s.color === THEME.text)).toEqual([]);
      expect(texts.map(({ text }) => text)).toEqual(['20 diş, döndüren', '40 diş', 'değme bölgesi']);
    }
    expect(draw(layoutFor(332), END).shapes.filter((s) => s.color === THEME.mark).length).toBeGreaterThan(2);
  });

  it('dönme saati: durağan karede iki çift değer (gösteri sonu); bir hatvede bir tur', () => {
    expect(phaseAt(0)).toBe(REST_PHASE);
    expect(phaseAt(SECONDS_PER_PITCH)).toBeCloseTo(REST_PHASE, 12);
    expect(phaseAt(SECONDS_PER_PITCH / 2)).toBeCloseTo(REST_PHASE + 0.5, 12);
    expect(momentAt(pairOf(END), REST_PHASE).contacts).toHaveLength(2);
  });
});

describe('dişli metinleri', () => {
  const q = (patch: Partial<InvoluteParams> = {}) => involuteSim.solve({ ...END, ...patch });
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('tablo: gösteri sonu, kilitli ve boşta kalan çift', () => {
    const values = (patch: Partial<InvoluteParams>, locked = false) => readoutRows(q(patch), locked).map((row) => plain(row.value));
    expect(values({})).toEqual(['2,00', '22,4°', '1,16', '1,57 mm', '122,0 mm']);
    expect(values({}, true)).toEqual(['—', '—', '—', '—', '122,0 mm']);
    expect(values({ shift: 4 })).toEqual(['—', '24,6°', '0,74', '3,35 mm', '124,0 mm']);
  });

  it('özet her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (patch: Partial<InvoluteParams> = {}, locked = false) => plain(summaryText(q(patch), patch.view ?? 'teeth', locked));
    expect(say()).toBe('20 ve 40 diş, eksen aralığı 122,0 mm: çevrim oranı 2,00, kavrama açısı 22,4°, kavrama oranı 1,16.');
    expect(say({ shift: 4 })).toContain('dişler arada boşta kalıyor, sabit çevrim oranı yok');
    expect(new Set([{}, { shift: 1 }, { z1: 21 }, { z2: 41 }, { view: 'rope' as const }, { alpha: '25' as const }].map((patch) => say(patch))).size).toBe(6);
    expect(say({}, true)).toBe('20 ve 40 diş, eksen aralığı 122,0 mm.');
    expect(stageLabel(q(), 'teeth', true)).not.toMatch(/oran|°/);
    expect(plain(stageLabel(q(), 'teeth', false))).toContain('dik yönle 22,4° açı yapar');
    expect(stageLabel(q(), 'rope', false)).toContain('gergin bir ip');
  });
});
