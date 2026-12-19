import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AREA_FULL_SCALE,
  ARROW_SPAN,
  MARK_EVERY,
  SLICE_VOLUME,
  computeLayout,
  draggedArea,
  drawnFlow,
  flowProfile,
  halfHeight,
  handlePosition,
  sliceSpans,
  xToPx,
  type Layout,
} from '@/components/sims/continuity/geometry';
import {
  LABEL_GAP,
  arrowShapes,
  drawScene,
  markText,
  placeLabels,
  placeMarkTags,
  readTheme,
  slicePolygons,
  stillMarks,
  type Measure,
} from '@/components/sims/continuity/renderer';
import type { Box, Theme } from '@/components/sims/shared/canvas';
import { ParticleField } from '@/components/sims/shared/particles';
import { COMPACT_STAGE_BELOW, stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { CONTINUITY_PROFILE } from '@/lib/physics/continuity';
import { CONTINUITY_A1_CM2, continuitySim, type ContinuityParams } from '@/lib/sim/continuity.sim';
import { formatById } from '@/lib/sim/display';
import { DEJAVU_ADVANCE, RecordedPath, recordingCanvas, type Recording } from './support/recording-canvas';

const STAGE = STAGES.continuity;
if (!STAGE) throw new Error('süreklilik görünümünün çizim alanı kutusu yok');
/** Görünümün ölçtüğü tuval: genişlik ve CSS'in verdiği yükseklik, tam piksele yuvarlanmış. */
const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGE, width)));
const PHONE = layoutFor(288);
const WIDE = layoutFor(760);

const THEME: Theme = {
  text: '#e8edf7',
  muted: '#a3b0cb',
  border: '#2a3757',
  surface: '#121a2e',
  staticColor: '#6aa8ff',
  staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff',
  dynamic: '#ff9d4d',
  elevation: '#5fd38d',
  loss: '#8e9bb5',
  mark: '#f472b6',
  warn: '#fbbf24',
  bad: '#ff7b7b',
};

const A2 = continuitySim.range('a2', {});
const AREAS = Array.from({ length: Math.round((A2.max - A2.min) / A2.step) + 1 }, (_, i) => A2.min + i * A2.step);

/** Çokgenin alanı (ayakkabı bağı formülü) [px²]. */
function polygonArea(points: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  points.forEach(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length] as [number, number];
    sum += x1 * y2 - x2 * y1;
  });
  return Math.abs(sum) / 2;
}

/** Bir dilimin girişte kaplaması gereken alan [px²]: dilim hacmi × boru boyu × giriş yüksekliği. */
const sliceAreaPx = (layout: Layout) =>
  SLICE_VOLUME * (layout.pipeRight - layout.pipeLeft) * 2 * halfHeight(layout, CONTINUITY_A1_CM2);

describe('dilimler', () => {
  it('borunun içinde tam kalan her dilimin çizilen alanı aynıdır (%1 içinde), her A₂ ve her evrede', () => {
    let checked = 0;
    let worst = 0;
    for (const layout of [PHONE, WIDE]) {
      const expected = sliceAreaPx(layout);
      for (const a2 of AREAS) {
        for (let phase = 0; phase < 200; phase++) {
          const flowed = (phase / 200) * 2 * SLICE_VOLUME;
          for (const polygon of slicePolygons(layout, a2, flowed)) {
            if (polygon.from === 0 || polygon.to === 1) continue;
            const error = Math.abs(polygonArea(polygon.points) / expected - 1);
            worst = Math.max(worst, error);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(100_000);
    expect(worst).toBeLessThan(0.01);
  });

  it('dilimin boyu kesitle ters orantılıdır: orta bölümdeki boy / girişteki boy = A₁/A₂', () => {
    const p = CONTINUITY_PROFILE;
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 10, 12.5, 20, 30, 40]) {
        const lengths = (from: number, to: number) =>
          [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8]
            .flatMap((k) => slicePolygons(layout, a2, k * SLICE_VOLUME))
            .filter((s) => s.from > from && s.to < to)
            .map((s) => xToPx(layout, s.to) - xToPx(layout, s.from));
        const inlet = lengths(0, p.convergeStart);
        const middle = lengths(p.middleStart, p.middleEnd);
        expect(inlet.length, `${a2}`).toBeGreaterThan(0);
        expect(middle.length, `${a2}`).toBeGreaterThan(0);
        for (const length of middle) {
          expect(length / (inlet[0] as number), `${a2}`).toBeCloseTo(CONTINUITY_A1_CM2 / a2, 2);
        }
      }
    }
  });

  it('girişte bir dilim boru boyunun 1/24\'üdür (0,2 L / 20 cm² = 10 cm, boru 2,4 m)', () => {
    const [first] = slicePolygons(WIDE, 20, 0.5 * SLICE_VOLUME).filter((s) => s.from > 0);
    expect((first?.to ?? 0) - (first?.from ?? 0)).toBeCloseTo(1 / 24, 3);
  });

  it('dilimin tonu dilimle birlikte taşınır; borudan çıkana dek değişmez', () => {
    const before = slicePolygons(WIDE, 5, 0.7 * SLICE_VOLUME);
    const after = slicePolygons(WIDE, 5, 1.3 * SLICE_VOLUME);
    for (const slice of before.filter((s) => s.from > 0 && s.to < 0.9)) {
      const moved = after.find((s) => s.from > slice.from && s.from < slice.to);
      expect(moved?.parity).toBe(slice.parity);
    }
    // Ardışık iki dilim farklı tondadır.
    before.slice(1).forEach((slice, i) => expect(slice.parity).not.toBe(before[i]?.parity));
  });

  it('dilim aralıkları borunun tamamını boşluksuz örter', () => {
    for (const volume of [0.6, 1, 1.4]) {
      for (const flowed of [0, 0.01, 0.05, 1.234]) {
        const spans = sliceSpans(flowed, volume);
        expect(spans[0]?.from).toBe(0);
        expect(spans.at(-1)?.to).toBe(volume);
        spans.slice(1).forEach((span, i) => expect(span.from).toBeCloseTo(spans[i]?.to ?? NaN, 12));
      }
    }
  });

  it('parçacıklar dilimlerle birlikte akar: aynı akışta ikisi de girişten aynı hacim kadar ilerler (A₂ = 5 ve 40 cm²)', () => {
    // Görünüm her karede parçacıkları `advance(dt, flow)` ile, dilimleri `flowed += flow·dt` ile yürütür.
    for (const a2 of [5, 40]) {
      const profile = flowProfile(a2);
      const field = new ParticleField(300);
      const flow = drawnFlow(continuitySim.solve({ q: 2, a2 }).v1 as number, 'water');
      const dt = 1 / 60;
      const flowed = 0.37;
      const volume = field.volumes(profile).total;
      const boundaries = (at: number) => sliceSpans(at, volume).map((span) => span.from);
      const sliceShift = (boundaries(flowed + flow * dt)[2] as number) - (boundaries(flowed)[2] as number);
      expect(sliceShift).toBeCloseTo(flow * dt, 12);

      const before = field.volumes(profile).at;
      field.advance(dt, flow, profile);
      const after = field.volumes(profile).at;
      // Çıkıştan girişe dönenler dışında her parçacık, dilim sınırlarıyla aynı hacim kadar ilerler: dilim
      // sınırındaki parçacık sınırda kalır. Bölme unutulursa dar ve geniş boruda parçacıklar dilimlerden kayar.
      const moved = before.map((v, i) => (after[i] as number) - v).filter((d) => d > 0);
      expect(moved.length, `A₂ = ${a2}`).toBeGreaterThan(250);
      for (const d of moved) expect(d, `A₂ = ${a2}`).toBeCloseTo(sliceShift, 5);
    }
  });

  it('çizimdeki hareket: suda 2 L/s, saniyede bir dilim (0,2 L, 10 kat ağır çekim)', () => {
    const q = continuitySim.solve({ q: 2 });
    expect(drawnFlow(q.v1 as number, 'water') / SLICE_VOLUME).toBeCloseTo(1, 12);
    // Havada 100 kat ağır çekim: 20 L/s da saniyede bir dilimdir.
    const air = continuitySim.solve({ fluid: 'air', q: 20 });
    expect(drawnFlow(air.v1 as number, 'air') / SLICE_VOLUME).toBeCloseTo(1, 12);
  });
});

describe('hız okları', () => {
  it('okların boyu hızla orantılıdır: L₂/L₁ = v₂/v₁; giriş oku A₂ ile değişmez', () => {
    for (const layout of [PHONE, WIDE]) {
      const inlet = new Set<number>();
      for (const a2 of AREAS) {
        const velRatio = continuitySim.solve({ a2 }).velRatio as number;
        const [first, middle, last] = arrowShapes(layout, velRatio);
        inlet.add(first?.length ?? NaN);
        expect(last?.length).toBe(first?.length);
        // En kısa ok 4 px'te durur (A₂ = 40'ta telefonda 3,6 px olurdu).
        if ((middle?.length ?? 0) > 4) expect((middle?.length ?? 0) / (first?.length ?? 1)).toBeCloseTo(velRatio, 9);
      }
      expect(inlet.size).toBe(1);
    }
    expect(ARROW_SPAN).toBe(4);
  });

  it('en uzun ok orta bölümün düz kısmında kalır ve tutamacın altına girmez', () => {
    for (const layout of [layoutFor(256), PHONE, WIDE]) {
      for (const a2 of AREAS) {
        const velRatio = continuitySim.solve({ a2 }).velRatio as number;
        const middle = arrowShapes(layout, velRatio)[1];
        if (!middle) throw new Error('ok yok');
        expect(middle.tip).toBeLessThanOrEqual(xToPx(layout, CONTINUITY_PROFILE.middleEnd));
        expect(middle.tip - middle.length).toBeGreaterThanOrEqual(xToPx(layout, CONTINUITY_PROFILE.middleStart));
        const grip = handlePosition(layout, a2);
        expect(grip.x - 13, `${layout.width} ${a2}`).toBeGreaterThan(middle.tip);
      }
    }
  });
});

describe('sürükleme', () => {
  it('tutamacı bir kesitin duvarından ötekine sürüklemek o kesiti verir', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const from of [5, 12.5, 20, 33, 40]) {
        for (const to of [5, 7.5, 20, 25.5, 40]) {
          const delta = handlePosition(layout, to).y - handlePosition(layout, from).y;
          expect(draggedArea(layout, from, delta)).toBeCloseTo(to, 9);
          // Parmakla üç kat uzun yol aynı yere varır.
          expect(draggedArea(layout, from, delta * 3, 3)).toBeCloseTo(to, 9);
        }
      }
    }
  });

  it('kaydırıcının adımına oturur ve aralığından çıkmaz', () => {
    expect(draggedArea(PHONE, 20, -1000)).toBe(A2.max);
    expect(draggedArea(PHONE, 20, 1000)).toBe(A2.min);
    for (let dy = -40; dy <= 40; dy += 0.7) {
      const area = draggedArea(PHONE, 20, dy);
      expect(Math.abs(area / A2.step - Math.round(area / A2.step))).toBeLessThan(1e-9);
    }
    expect(AREA_FULL_SCALE).toBe(A2.max);
  });
});

describe('yerleşim', () => {
  it('sıkışık düzene çizim alanı 520 px\'ten darken geçer', () => {
    expect(computeLayout(COMPACT_STAGE_BELOW - 1, 300).compact).toBe(true);
    expect(computeLayout(COMPACT_STAGE_BELOW, 300).compact).toBe(false);
  });

  it('en geniş orta bölüm yazı bandının ve kesit numaralarının arasına sığar; tutamacın çemberi de', () => {
    for (let width = 240; width <= 1400; width += 8) {
      const layout = layoutFor(width);
      const top = layout.centerY - halfHeight(layout, A2.max);
      const bottom = layout.centerY + halfHeight(layout, A2.max);
      expect(top - 13, `${width}`).toBeGreaterThanOrEqual(layout.bandBottom);
      expect(bottom, `${width}`).toBeLessThan(layout.stationY - 9);
      // Giriş en az 40 px yüksektir: dilimler okunur.
      expect(2 * halfHeight(layout, CONTINUITY_A1_CM2), `${width}`).toBeGreaterThanOrEqual(40);
    }
  });
});

/** Kaydırıcıların uçları ve sayfanın durumları; iki akışkan. */
const STATES: ContinuityParams[] = [
  ...[0.5, 2, 4].flatMap((q) => [5, 20, 40].map((a2): ContinuityParams => ({ fluid: 'water', q, a2 }))),
  ...[5, 20, 60].flatMap((q) => [5, 5.5, 20, 40].map((a2): ContinuityParams => ({ fluid: 'air', q, a2 }))),
  { fluid: 'water', q: 3.9, a2: 5.5 },
  { fluid: 'water', q: 2.5, a2: 12.5 },
];

const measureWith =
  (charWidth: number): Measure =>
  (text, _bold, size) =>
    [...text].length * charWidth * (size / 11);

function overlaps(a: Box, b: Box, slack = 0): boolean {
  return Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
}

describe('kesitlerin yazıları', () => {
  it('üç kesitin debisi aynı metindir ve tablodaki hücreyle aynı biçimlendirilmiştir', () => {
    for (const state of STATES.filter((s) => s.fluid === 'water')) {
      const quantities = continuitySim.solve({ ...state });
      const { texts } = placeLabels(WIDE, quantities, measureWith(DEJAVU_ADVANCE));
      const flows = texts.filter((t) => t.bold).map((t) => t.text);
      expect(flows).toHaveLength(3);
      flows.forEach((text, i) => expect(text.endsWith(formatById(continuitySim, quantities, `q${i + 1}`))).toBe(true));
      expect(new Set(flows.map((text) => text.split(' = ').at(-1))).size).toBe(1);
    }
  });

  it('geniş sahnede Q = A·v biçimi tam yazılır', () => {
    const { variant, texts } = placeLabels(WIDE, continuitySim.solve({}), measureWith(DEJAVU_ADVANCE));
    expect(variant).toBe(0);
    expect(texts.map((t) => t.text).slice(0, 3)).toEqual(['A₁ = 20,0\u202fcm²', 'v₁ = 1,00\u202fm/s', 'Q₁ = A₁·v₁ = 2,00\u202fL/s']);
  });

  it('320 px\'ten geniş ekrana, 1,25 kat geniş yazıda bile: yazılar çakışmaz, tuvalden taşmaz, boruya ve tutamaca binmez', () => {
    const problems: string[] = [];
    let narrowest = Infinity;
    for (const charWidth of [DEJAVU_ADVANCE, DEJAVU_ADVANCE * 1.25]) {
      for (let width = 256; width <= 1400; width += 6) {
        const layout = layoutFor(width);
        for (const state of STATES) {
          const quantities = continuitySim.solve({ ...state });
          const { texts } = placeLabels(layout, quantities, measureWith(charWidth));
          const grip = handlePosition(layout, A2.max);
          const gripBox = { left: grip.x - 13, right: grip.x + 13, top: grip.y - 13, bottom: grip.y + 13 };
          const pipeTop = layout.centerY - halfHeight(layout, A2.max);
          texts.forEach((a, i) => {
            const where = `${width} px, ${charWidth.toFixed(1)}, ${JSON.stringify(state)}: "${a.text}"`;
            for (const b of texts.slice(i + 1)) {
              if (a.y === b.y) narrowest = Math.min(narrowest, Math.max(b.left - a.right, a.left - b.right));
              if (overlaps(a, b, 0)) problems.push(`${where} ile "${b.text}"`);
            }
            if (a.left < 0 || a.right > layout.width) problems.push(`${where} taşıyor`);
            if (a.bottom > pipeTop) problems.push(`${where} boruya biniyor`);
            if (overlaps(a, gripBox)) problems.push(`${where} tutamacın altında`);
          });
        }
      }
    }
    expect(problems).toEqual([]);
    expect(narrowest).toBeGreaterThanOrEqual(LABEL_GAP);
  });

  it('havada Ma > 0,3 iken orta bölümün v ve Q satırı şüpheli işaretlenir, ötekiler işaretlenmez', () => {
    const quantities = continuitySim.solve({ fluid: 'air', q: 60, a2: 5 });
    const { texts } = placeLabels(WIDE, quantities, measureWith(DEJAVU_ADVANCE));
    expect(texts.filter((t) => t.doubtful).map((t) => t.text)).toEqual(['v₂ = 120,00\u202fm/s', 'Q₂ = A₂·v₂ = 60,00\u202fL/s']);
    const calm = placeLabels(WIDE, continuitySim.solve({ fluid: 'air', q: 50, a2: 5 }), measureWith(DEJAVU_ADVANCE));
    expect(calm.texts.some((t) => t.doubtful)).toBe(false);
  });
});

describe('sahne', () => {
  beforeEach(() => vi.stubGlobal('Path2D', RecordedPath));
  afterEach(() => vi.unstubAllGlobals());

  function draw(layout: Layout, params: Partial<ContinuityParams>, still: boolean): Recording {
    const { ctx, recording } = recordingCanvas();
    const full = continuitySim.normalize(params) as unknown as ContinuityParams;
    const particles = new ParticleField(60);
    drawScene(ctx, { layout, params: full, quantities: continuitySim.solve({ ...full }), theme: THEME, particles, still, flowed: 0.3 });
    return recording;
  }

  it('hiçbir şey basıncın mavisiyle çizilmez', () => {
    const blue = [THEME.staticColor, THEME.staticDeep, THEME.staticPale].map((hex) =>
      [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(' '),
    );
    for (const still of [true, false]) {
      for (const params of [{}, { a2: 5 }, { fluid: 'air' as const, q: 60, a2: 5 }]) {
        const { shapes, texts } = draw(WIDE, params, still);
        expect(shapes.length).toBeGreaterThan(5);
        for (const { color } of [...shapes, ...texts]) {
          for (const rgb of blue) expect(color).not.toContain(rgb);
          for (const hex of [THEME.staticColor, THEME.staticDeep, THEME.staticPale]) expect(color).not.toBe(hex);
        }
      }
    }
  });

  it('durağan karede parçacık yerine üç hız oku, hareketli karede parçacık izleri çizilir', () => {
    const arrowsIn = (recording: Recording) =>
      recording.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.dynamic).length;
    const streaksIn = (recording: Recording) => recording.shapes.filter((s) => s.kind === 'stroke' && s.color.startsWith('rgb(255 ')).length;
    const still = draw(PHONE, { a2: 5 }, true);
    const moving = draw(PHONE, { a2: 5 }, false);
    expect(arrowsIn(still)).toBe(1);
    expect(streaksIn(still)).toBe(0);
    expect(arrowsIn(moving)).toBe(0);
    expect(streaksIn(moving)).toBeGreaterThan(0);
  });

  it('tuvaldeki yazılar: üç kesitin A, v, Q satırı ve kesit adları', () => {
    const { texts } = draw(WIDE, { a2: 5 }, true);
    const names = texts.map((t) => t.text);
    expect(names).toEqual(expect.arrayContaining(['giriş', 'orta bölüm', 'çıkış', 'A₂ = 5,0\u202fcm²', 'v₂ = 4,00\u202fm/s']));
    expect(names.filter((name) => name.endsWith('= 2,00\u202fL/s'))).toHaveLength(3);
  });
});

describe('işaretli dilim', () => {
  beforeEach(() => vi.stubGlobal('Path2D', RecordedPath));
  afterEach(() => vi.unstubAllGlobals());

  const p = CONTINUITY_PROFILE;
  const inside = (s: { from: number; to: number }, from: number, to: number) => s.from >= from - 1e-9 && s.to <= to + 1e-9;

  function draw(layout: Layout, params: Partial<ContinuityParams>, still: boolean, flowed: number, charWidth = DEJAVU_ADVANCE): Recording {
    const { ctx, recording } = recordingCanvas(charWidth);
    const full = continuitySim.normalize(params) as unknown as ContinuityParams;
    drawScene(ctx, {
      layout,
      params: full,
      quantities: continuitySim.solve({ ...full }),
      theme: THEME,
      particles: new ParticleField(30),
      still,
      flowed,
    });
    return recording;
  }

  const markFills = (recording: Recording) => recording.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark);
  const tagsIn = (recording: Recording) => recording.texts.filter((t) => t.color === THEME.mark);

  it('işaretin rengi sitenin belirtecidir (--c-mark) ve ne basıncın mavisi ne hızın turuncusudur', () => {
    const css = readFileSync(new URL('../../src/styles/global.css', import.meta.url), 'utf8');
    const token = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(css)?.[1];
    const mark = token('--c-mark');
    expect(mark).toMatch(/^#/);
    for (const name of ['--c-static', '--c-static-deep', '--c-static-pale', '--c-dynamic', '--accent']) expect(mark).not.toBe(token(name));
    // Kırmızıya ya da maviye kaymaz: ton açısı 300° ile 345° arasında (pembe).
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt((mark as string).slice(i, i + 2), 16) / 255) as [number, number, number];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const hue = max === r ? (60 * ((g - b) / (max - min)) + 360) % 360 : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4);
    expect(hue).toBeGreaterThan(300);
    expect(hue).toBeLessThan(345);
    // Tuval belirteci okur; okuyamazsa aynı rengi kullanır.
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => (name === '--c-mark' ? ` ${mark} ` : '') }));
    expect(readTheme({} as Element).mark).toBe(mark);
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    expect(readTheme({} as Element).mark).toBe(mark);
  });

  it('akarken her 12 dilimden biri işaretlidir; işaret dilimle taşınır; eşit kesitte boruda hep iki, dörtte bir kesitte bir ile iki işaretli dilim kadar pembe vardır', () => {
    expect(MARK_EVERY).toBe(12);
    for (const [a2, low, high] of [
      [20, 2, 2],
      [5, 1, 2],
    ] as const) {
      for (let phase = 0; phase < 240; phase++) {
        const flowed = (phase / 240) * MARK_EVERY * SLICE_VOLUME + 0.5e-3;
        const spans = sliceSpans(flowed, volumeOf(a2));
        // Borudaki pembe hacim: çıkan dilimin kesik kalanı ile giren dilimin kesik başı birlikte bir dilimdir.
        const marked = spans.filter((s) => s.marked).reduce((sum, s) => sum + (s.to - s.from), 0) / SLICE_VOLUME;
        expect(marked, `A₂ = ${a2}, evre ${phase}`).toBeGreaterThanOrEqual(low - 1e-9);
        expect(marked, `A₂ = ${a2}, evre ${phase}`).toBeLessThanOrEqual(high + 1e-9);
        // İşaretli iki dilim arasında tam 11 dilim vardır.
        const at = spans.map((s, i) => (s.marked ? i : -1)).filter((i) => i >= 0);
        at.slice(1).forEach((i, k) => expect(i - (at[k] as number)).toBe(MARK_EVERY));
      }
    }
    const before = slicePolygons(WIDE, 5, 0.7 * SLICE_VOLUME).filter((s) => s.from > 0 && s.to < 1);
    const after = slicePolygons(WIDE, 5, 1.3 * SLICE_VOLUME);
    for (const slice of before) {
      const moved = after.find((s) => s.from > slice.from && s.from < slice.to);
      if (moved) expect(moved.marked).toBe(slice.marked);
    }
  });

  it('işaretli dilimin çizilen alanı öteki dilimlerinkine eşittir (%1 içinde): akarken ve durağan karede', () => {
    let checked = 0;
    for (const layout of [PHONE, WIDE]) {
      const expected = sliceAreaPx(layout);
      for (const a2 of [5, 7.5, 12.5, 20, 33, 40]) {
        for (const still of [false, true]) {
          for (let phase = 0; phase < 48; phase++) {
            const flowed = (phase / 48) * MARK_EVERY * SLICE_VOLUME;
            const all = slicePolygons(layout, a2, flowed, still);
            const marked = all.filter((s) => s.marked && s.from > 0 && s.to < 1);
            for (const slice of marked) {
              expect(Math.abs(polygonArea(slice.points) / expected - 1), `${layout.width} ${a2} ${still}`).toBeLessThan(0.01);
              checked += 1;
            }
            // Çizilen pembe dolgular bu çokgenlerdir (borunun ucunda kesilenler dahil).
            if (phase % 12 === 0) {
              const fills = markFills(draw(layout, { a2 }, still, flowed));
              expect(fills.map((f) => f.points)).toEqual(all.filter((s) => s.marked).map((s) => s.points));
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('durağan karede tam iki işaretli dilim: biri girişin düz kısmında, biri orta bölümün; boyları oranı A₁/A₂', () => {
    for (const layout of [layoutFor(256), PHONE, WIDE, layoutFor(1400)]) {
      for (const a2 of AREAS) {
        for (const flowed of [0, 0.37, 1.234, 5 * SLICE_VOLUME + 0.01]) {
          const marked = slicePolygons(layout, a2, flowed, true).filter((s) => s.marked);
          const where = `${layout.width} px, A₂ = ${a2}, ${flowed}`;
          expect(marked, where).toHaveLength(2);
          const [inlet, middle] = marked as [SliceLike, SliceLike];
          expect(inside(inlet, 0, p.convergeStart), where).toBe(true);
          expect(inside(middle, p.middleStart, p.middleEnd), where).toBe(true);
          const length = (s: SliceLike) => xToPx(layout, s.to) - xToPx(layout, s.from);
          expect(length(middle) / length(inlet), where).toBeCloseTo(CONTINUITY_A1_CM2 / a2, 2);
          expect(Math.abs(polygonArea(middle.points) / polygonArea(inlet.points) - 1), where).toBeLessThan(0.01);
        }
      }
    }
    // Bölgeye tam sığmayan dilim seçilmez: girişin sonuna ya da orta bölümün başına taşan dilim yoktur.
    expect(stillMarks([{ from: 0.15, to: 0.25 }, { from: 0.3, to: 0.45 }])).toEqual([]);
    expect(stillMarks([{ from: 0.15, to: 0.2 }, { from: 0.55, to: 0.7 }])).toEqual([0]);
  });

  it('durağan karede iki pembe dolgu, ikisinin de çevresi metin renginde çizilir (zorlanmış renklerde yalnızca renk kalmaz) ve ikisi de etiketlidir', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 20, 40]) {
        const recording = draw(layout, { a2 }, true, 0);
        const fills = markFills(recording);
        expect(fills, `${layout.width} ${a2}`).toHaveLength(2);
        for (const fill of fills) {
          const outline = recording.shapes.find(
            (s) => s.kind === 'stroke' && s.color === THEME.text && s.points.length === fill.points.length && s.points.every(([x, y], i) => x === fill.points[i]?.[0] && y === fill.points[i]?.[1]),
          );
          expect(outline, `${layout.width} ${a2}`).toBeDefined();
          expect(outline?.lineWidth).toBeGreaterThanOrEqual(1.5);
        }
        expect(tagsIn(recording).map((t) => t.text), `${layout.width} ${a2}`).toEqual(['0,2\u202fL', '0,2\u202fL']);
      }
    }
  });

  it('etiketin metni: suda "0,2 L", havada açıklamadaki gibi "girişte 0,2 L"', () => {
    expect(markText('water')).toBe('0,2\u202fL');
    expect(markText('air')).toBe('girişte 0,2\u202fL');
    const air = tagsIn(draw(WIDE, { fluid: 'air', q: 60, a2: 5 }, true, 0));
    expect(air.map((t) => t.text)).toEqual(['girişte 0,2\u202fL', 'girişte 0,2\u202fL']);
  });

  it('suda durağan karede iki etiket 256 px\'ten 1400 px\'e her A₂\'de yerini bulur', () => {
    const missing: string[] = [];
    for (let width = 256; width <= 1400; width += 12) {
      const layout = layoutFor(width);
      for (const a2 of AREAS) {
        const tags = placeMarkTags(layout, a2, slicePolygons(layout, a2, 0, true), markText('water'), measureWith(DEJAVU_ADVANCE));
        if (tags.length !== 2) missing.push(`${width} px, A₂ = ${a2}: ${tags.length}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('etiketler kesit yazılarına, tutamaca, birbirine ve tuvalin kenarına binmez; sığmazsa düşer, pembe kalır', () => {
    const problems: string[] = [];
    let dropped = 0;
    for (const charWidth of [DEJAVU_ADVANCE, DEJAVU_ADVANCE * 1.25]) {
      for (let width = 256; width <= 1400; width += 24) {
        const layout = layoutFor(width);
        for (const state of STATES) {
          const quantities = continuitySim.solve({ ...state });
          const labels = placeLabels(layout, quantities, measureWith(charWidth)).texts;
          const grip = handlePosition(layout, state.a2);
          const gripBox = { left: grip.x - 13, right: grip.x + 13, top: grip.y - 13, bottom: grip.y + 13 };
          for (const still of [true, false]) {
            for (const flowed of still ? [0, 0.41] : [0, 0.05, 0.11, 0.17, 0.23, 0.29]) {
              const polygons = slicePolygons(layout, state.a2, flowed, still);
              const tags = placeMarkTags(layout, state.a2, polygons, markText(state.fluid), measureWith(charWidth));
              const full = polygons.filter((s) => s.marked && s.from > 0 && s.to < 1);
              dropped += full.length - tags.length;
              const where = `${width} px, ${charWidth.toFixed(1)}, ${JSON.stringify(state)}, ${still ? 'durağan' : 'akan'} ${flowed}`;
              tags.forEach((tag, i) => {
                if (tag.top < layout.bandBottom) problems.push(`${where}: yazı bandında`);
                for (const label of labels) if (overlaps(tag, label)) problems.push(`${where}: "${label.text}" ile`);
                if (overlaps(tag, gripBox)) problems.push(`${where}: tutamacın altında`);
                for (const other of tags.slice(i + 1)) if (overlaps(tag, other)) problems.push(`${where}: iki etiket`);
                if (tag.left < 0 || tag.right > layout.width) problems.push(`${where}: taşıyor`);
                // Etiketin ortası kendi diliminin üstündedir.
                const owner = full.find((s) => tag.x >= xToPx(layout, s.from) - 1e-9 && tag.x <= xToPx(layout, s.to) + 1e-9);
                if (!owner) problems.push(`${where}: etiket dilimin üstünde değil`);
              });
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);
    // Dar boruda havanın uzun etiketi kimi karede düşer (vurgu yerinde kalır).
    expect(dropped).toBeGreaterThan(0);
  });

  it('etiket düştüğünde de işaretli dilim pembe çizilir', () => {
    // 256 px, havada en uzun etiket, iki işaretli dilim orta bölümde: etiketler birbirine sığmaz.
    let seen = false;
    for (let flowed = 0; flowed < MARK_EVERY * SLICE_VOLUME && !seen; flowed += SLICE_VOLUME / 8) {
      const layout = layoutFor(256);
      const polygons = slicePolygons(layout, 40, flowed);
      const full = polygons.filter((s) => s.marked && s.from > 0 && s.to < 1);
      const tags = placeMarkTags(layout, 40, polygons, markText('air'), measureWith(DEJAVU_ADVANCE * 1.25));
      if (tags.length < full.length) {
        seen = true;
        const recording = draw(layout, { fluid: 'air', q: 20, a2: 40 }, false, flowed, DEJAVU_ADVANCE * 1.25);
        expect(markFills(recording).length).toBe(polygons.filter((s) => s.marked).length);
        expect(tagsIn(recording).length).toBe(tags.length);
      }
    }
    expect(seen).toBe(true);
  });
});

type SliceLike = ReturnType<typeof slicePolygons>[number];

/** Borunun hacmi (boyutsuz, giriş kesiti 1): dilim sınırlarının son noktası. */
function volumeOf(a2: number): number {
  const field = new ParticleField(1);
  return field.volumes(flowProfile(a2)).total;
}
