import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AREA_FULL_SCALE,
  ARROW_SPAN,
  MARK_EVERY,
  SLICE_VOLUME,
  SLOW_MOTION,
  STATIONS,
  STATION_RADIUS,
  computeLayout,
  draggedArea,
  drawnFlow,
  flowProfile,
  halfHeight,
  handlePosition,
  sliceSpans,
  wallHalf,
  xToPx,
  type Layout,
} from '@/components/sims/continuity/geometry';
import {
  LABEL_GAP,
  LEGEND,
  MARK_TEXT,
  OUTLINE_WIDTH,
  TAG_WALL_GAP,
  WALL_WIDTH,
  arrowShapes,
  drawScene,
  outlinePoints,
  placeLabels,
  placeMarkTags,
  readTheme,
  referenceSlices,
  sectionLineX,
  slicePolygons,
  stillMarks,
  type MarkTag,
  type Measure,
  type SlicePolygon,
} from '@/components/sims/continuity/renderer';
import { withAlpha, type Box, type Theme } from '@/components/sims/shared/canvas';
import { ParticleField } from '@/components/sims/shared/particles';
import { COMPACT_STAGE_BELOW, stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { CONTINUITY_PROFILE } from '@/lib/physics/continuity';
import { CONTINUITY_A1_CM2, continuitySim, type ContinuityParams } from '@/lib/sim/continuity.sim';
import { formatById } from '@/lib/sim/display';
import { DEJAVU_ADVANCE, RecordedPath, recordingCanvas, type Recording } from './support/recording-canvas';
import { changedFields, deepFreeze } from './support/shared-result';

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
  let from = points[points.length - 1] as readonly [number, number];
  for (const to of points) {
    sum += from[0] * to[1] - to[0] * from[1];
    from = to;
  }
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
    // Tek başına 1 s sürer; yüklü makinede (yanında uçtan uca koşu) 5 s'lik varsayılanı aşabiliyordu.
  }, 30_000);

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
      const flow = drawnFlow(continuitySim.solve({ q: 2, a2 }).v1 as number);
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

  it('çizimdeki hareket: 2 L/s, saniyede bir dilim (0,2 L, 10 kat ağır çekim)', () => {
    const q = continuitySim.solve({ q: 2 });
    expect(SLOW_MOTION).toBe(10);
    expect(drawnFlow(q.v1 as number) / SLICE_VOLUME).toBeCloseTo(1, 12);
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

/** Kaydırıcıların uçları ve sayfanın durumları. */
const STATES: ContinuityParams[] = [
  ...[0.5, 2, 4].flatMap((q) => [5, 5.5, 20, 40].map((a2): ContinuityParams => ({ q, a2 }))),
  { q: 3.9, a2: 5.5 },
  { q: 2.5, a2: 12.5 },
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
    for (const state of STATES) {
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
      for (const params of [{}, { a2: 5 }, { q: 4, a2: 5 }]) {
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

  it('akan işaretli dilimin çizilen alanı öteki dilimlerinkine eşittir (%1 içinde); çizilen pembe dolgular bu dilimlerdir', () => {
    let checked = 0;
    for (const layout of [PHONE, WIDE]) {
      const expected = sliceAreaPx(layout);
      for (const a2 of [5, 7.5, 12.5, 20, 33, 40]) {
        for (let phase = 0; phase < 48; phase++) {
          const flowed = (phase / 48) * MARK_EVERY * SLICE_VOLUME;
          const all = slicePolygons(layout, a2, flowed);
          for (const slice of all.filter((s) => s.marked && s.from > 0 && s.to < 1)) {
            expect(Math.abs(polygonArea(slice.points) / expected - 1), `${layout.width} ${a2}`).toBeLessThan(0.01);
            checked += 1;
          }
          // Akarken pembe dolgular yalnızca akan işaretli dilimlerdir (borunun ucunda kesilenler dahil); sabit
          // dilimler doldurulmaz, çerçevesi çizilir.
          if (phase % 12 === 0) {
            const fills = markFills(draw(layout, { a2 }, false, flowed));
            expect(fills.map((f) => f.points)).toEqual(all.filter((s) => s.marked).map((s) => s.points));
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it('durağan karede akan dilimlerin hiçbiri işaretli değildir; pembe dolgu yalnızca sabit iki dilimdir, duraklatılan karede de', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 20, 40]) {
        for (const flowed of [0, 0.37, 1.234, 5 * SLICE_VOLUME + 0.01]) {
          expect(slicePolygons(layout, a2, flowed, true).filter((s) => s.marked), `${a2} ${flowed}`).toEqual([]);
          const fills = markFills(draw(layout, { a2 }, true, flowed));
          expect(fills.map((f) => f.points), `${layout.width} ${a2} ${flowed}`).toEqual(referenceSlices(layout, a2).map((s) => s.points));
        }
      }
    }
  });

  it('duraklatılan karede gri dilimlerin sınırları sabit dilimlerin sınırlarıdır: pembe dilimin içinde ya da hemen yanında gri sınır kalmaz', () => {
    const separator = withAlpha(THEME.text, 0.45);
    let checked = 0;
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 12.5, 20, 33, 40]) {
        for (const flowed of [0, 0.37, 1.234, 5 * SLICE_VOLUME + 0.01, 7.5 * SLICE_VOLUME, 11.6 * SLICE_VOLUME]) {
          const where = `${layout.width} px, A₂ = ${a2}, akan hacim ${flowed}`;
          const recording = draw(layout, { a2 }, true, flowed);
          const lines = recording.shapes.find((s) => s.kind === 'stroke' && s.color === separator);
          const xs = (lines?.points ?? []).filter((_, i) => i % 2 === 0).map(([x]) => x);
          expect(xs.length, where).toBeGreaterThan(10);
          for (const reference of referenceSlices(layout, a2)) {
            const left = reference.points[0]?.[0] as number;
            const right = reference.points[reference.points.length / 2 - 1]?.[0] as number;
            // Sabit dilimin iki ucunda birer gri sınır vardır; arada ve ucun bir dilim boyundan yakınında yoktur.
            for (const edge of [left, right]) expect(Math.min(...xs.map((x) => Math.abs(x - edge))), where).toBeLessThan(1e-6);
            expect(xs.filter((x) => x > left + 1e-6 && x < right - 1e-6), where).toEqual([]);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBe(2 * 5 * 6 * 2);
  });
});

/**
 * Sayfanın dört genişliğinde (320, 390, 768 ve 1280 px'lik pencere) görünümün ölçtüğü çizim alanı
 * genişliği [px]: tarayıcıda ölçüldü (`.stage canvas` öğesinin `clientWidth`'i).
 */
const PAGE_WIDTHS: Readonly<Record<number, number>> = { 320: 260, 390: 330, 768: 700, 1280: 840 };

describe('sabit iki dilim', () => {
  beforeEach(() => vi.stubGlobal('Path2D', RecordedPath));
  afterEach(() => vi.unstubAllGlobals());

  const p = CONTINUITY_PROFILE;
  const inside = (s: { from: number; to: number }, from: number, to: number) => s.from >= from - 1e-9 && s.to <= to + 1e-9;
  const WIDTHS = [layoutFor(256), ...Object.values(PAGE_WIDTHS).map(layoutFor), layoutFor(1400)];

  function draw(layout: Layout, params: Partial<ContinuityParams>, still: boolean, flowed: number, charWidth = DEJAVU_ADVANCE): Recording {
    const { ctx, recording } = recordingCanvas(charWidth);
    const full = continuitySim.normalize(params) as unknown as ContinuityParams;
    drawScene(ctx, { layout, params: full, quantities: continuitySim.solve({ ...full }), theme: THEME, particles: new ParticleField(30), still, flowed });
    return recording;
  }
  const markFills = (recording: Recording) => recording.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark);
  const markStrokes = (recording: Recording) => recording.shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.mark && s.lineWidth === OUTLINE_WIDTH);
  const tagsIn = (recording: Recording) => recording.texts.filter((t) => t.color === THEME.mark);
  const samePoints = (a: ReadonlyArray<readonly [number, number]>, b: ReadonlyArray<readonly [number, number]>, eps = 1e-6) =>
    a.length === b.length && a.every(([x, y], i) => Math.abs(x - (b[i]?.[0] ?? NaN)) <= eps && Math.abs(y - (b[i]?.[1] ?? NaN)) <= eps);

  it('biri girişin düz kısmında, biri orta bölümün; alanları bir dilimin alanıdır (%1 içinde), boyları oranı A₁/A₂', () => {
    for (const layout of WIDTHS) {
      const expected = sliceAreaPx(layout);
      for (const a2 of AREAS) {
        const where = `${layout.width} px, A₂ = ${a2}`;
        const references = referenceSlices(layout, a2);
        expect(references, where).toHaveLength(2);
        const [inlet, middle] = references as [SliceLike, SliceLike];
        expect(inside(inlet, 0, p.convergeStart), where).toBe(true);
        expect(inside(middle, p.middleStart, p.middleEnd), where).toBe(true);
        for (const slice of references) expect(Math.abs(polygonArea(slice.points) / expected - 1), where).toBeLessThan(0.01);
        const length = (s: SliceLike) => xToPx(layout, s.to) - xToPx(layout, s.from);
        expect(length(middle) / length(inlet), where).toBeCloseTo(CONTINUITY_A1_CM2 / a2, 2);
      }
    }
    // Bölgeye tam sığmayan dilim seçilmez: girişin sonuna ya da orta bölümün başına taşan dilim yoktur.
    expect(stillMarks([{ from: 0.15, to: 0.25 }, { from: 0.3, to: 0.45 }])).toEqual([]);
    expect(stillMarks([{ from: 0.15, to: 0.2 }, { from: 0.55, to: 0.7 }])).toEqual([0]);
  });

  it('akan işaretli dilim her sabit dilimi bir anda tam doldurur', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 7.5, 12.5, 20, 33, 40]) {
        for (const [r, reference] of referenceSlices(layout, a2).entries()) {
          // Akan dilimlerin sınırları her dilim hacminde başa döner: bir turda (12 dilim) bir kez işaretli dilim gelir.
          const instants = Array.from({ length: MARK_EVERY }, (_, k) => k * SLICE_VOLUME).filter((flowed) =>
            slicePolygons(layout, a2, flowed).some((s) => s.marked && samePoints(s.points, reference.points)),
          );
          expect(instants, `${layout.width} px, A₂ = ${a2}, ${r}`).toHaveLength(1);
        }
      }
    }
  });

  it('durağan karede iki pembe dolgu, çevresi metin renginde (zorlanmış renklerde yalnızca renk kalmaz), ikisi de "0,2 L" etiketli', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 20, 40]) {
        const recording = draw(layout, { a2 }, true, 0);
        const fills = markFills(recording);
        expect(fills.map((f) => f.points), `${layout.width} ${a2}`).toEqual(referenceSlices(layout, a2).map((s) => s.points));
        for (const fill of fills) {
          const outline = recording.shapes.find((s) => s.kind === 'stroke' && s.color === THEME.text && samePoints(s.points, fill.points, 0));
          expect(outline, `${layout.width} ${a2}`).toBeDefined();
          expect(outline?.lineWidth).toBeGreaterThanOrEqual(1.5);
        }
        expect(markStrokes(recording), 'durağan karede boş çerçeve yok').toEqual([]);
        expect(tagsIn(recording).map((t) => t.text), `${layout.width} ${a2}`).toEqual(['0,2\u202fL', '0,2\u202fL']);
      }
    }
  });

  it('akarken sabit iki dilim yalnızca pembe çerçevedir; çerçeve duvarın içindedir, ucu dilimin ucudur; etiketler yerinden oynamaz', () => {
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 12.5, 20, 40]) {
        const references = referenceSlices(layout, a2);
        const still = tagsIn(draw(layout, { a2 }, true, 0)).map(({ text, left, top }) => ({ text, left, top }));
        for (const flowed of [0, 0.05, 0.11, 0.17, 0.23, 0.29, 1.234]) {
          const recording = draw(layout, { a2 }, false, flowed);
          const where = `${layout.width} px, A₂ = ${a2}, ${flowed}`;
          const strokes = markStrokes(recording);
          expect(strokes.map((s) => s.points), where).toEqual(references.map(outlinePoints));
          // Sabit dilimin yerinde akan işaretli dilim yoksa orada pembe dolgu da yoktur.
          const fills = markFills(recording);
          for (const reference of references) {
            const filled = fills.some((f) => samePoints(f.points, reference.points));
            const travelling = slicePolygons(layout, a2, flowed).some((s) => s.marked && samePoints(s.points, reference.points));
            expect(filled, where).toBe(travelling);
          }
          expect(tagsIn(recording).map(({ text, left, top }) => ({ text, left, top })), where).toEqual(still);
        }
        for (const [i, reference] of references.entries()) {
          const outline = outlinePoints(reference);
          const half = outline.length / 2;
          const xs = (points: ReadonlyArray<readonly [number, number]>) => points.map(([x]) => x);
          expect(Math.min(...xs(outline))).toBe(Math.min(...xs(reference.points)));
          expect(Math.max(...xs(outline))).toBe(Math.max(...xs(reference.points)));
          // Çerçeve çizgisinin dış kenarı duvar çizgisinin iç kenarına değer, altına girmez; çerçeve borunun içindedir.
          outline.forEach(([px, py], k) => {
            const wall = layout.centerY + (k < half ? -1 : 1) * wallHalf(layout, (px - layout.pipeLeft) / (layout.pipeRight - layout.pipeLeft), a2);
            const away = Math.abs(py - wall);
            expect(away, `${layout.width} ${a2} ${i} ${k}`).toBeGreaterThanOrEqual(WALL_WIDTH / 2 + OUTLINE_WIDTH / 2 - 1e-6);
            expect(Math.abs(py - layout.centerY), `${layout.width} ${a2} ${i} ${k}`).toBeLessThan(Math.abs(wall - layout.centerY));
          });
        }
      }
    }
  });

  /** Etiket taramasının genişlikleri: sayfanın dördü ve 256-1408 px, 24 px adımla */
  const TAG_WIDTHS = [...new Set([...Object.values(PAGE_WIDTHS), ...Array.from({ length: 49 }, (_, i) => 256 + i * 24)])];

  it('belirlenimli: ikinci taramada her genişlik ve A₂’nin dilimleri ile çözümü ilkiyle aynı', () => {
    const sweep = () =>
      AREAS.flatMap((a2) => [
        ...[0.5, 2, 4].map((q) => ({ where: `çözüm, Q = ${q}, A₂ = ${a2}`, result: { quantities: continuitySim.solve({ q, a2 }) } })),
        ...TAG_WIDTHS.map((width) => ({ where: `${width} px, A₂ = ${a2}`, result: { slices: referenceSlices(layoutFor(width), a2) } })),
      ]);
    const first = deepFreeze(sweep());
    const again = sweep();
    const failures = first.filter(({ result }, i) => changedFields<object>(result, again[i]!.result).length > 0).map(({ where }) => where);
    expect(failures.slice(0, 20)).toEqual([]);
  });

  it('etiketler duvarın üstünde, bütün genişlikleri boyunca; yazı bandına, kesit yazılarına, tutamaca, kesit çizgilerine, oklara, birbirine ve kenara binmez', () => {
    const problems: string[] = [];
    const missing: string[] = [];
    let placed = 0;
    // Çözüm yalnızca (Q, A₂)'ye bağlıdır; genişlik ve yazı tipi döngüsünde yeniden hesaplanmaz.
    const solved = new Map(AREAS.map((a2) => [a2, deepFreeze([0.5, 2, 4].map((q) => continuitySim.solve({ q, a2 })))]));
    for (const width of TAG_WIDTHS) {
      const layout = layoutFor(width);
      const span = layout.pipeRight - layout.pipeLeft;
      for (const a2 of AREAS) {
        // Dilimler yazı tipine bağlı değildir: iki yazı genişliği aynı dilimleri kullanır.
        const references = deepFreeze(referenceSlices(layout, a2));
        for (const charWidth of [DEJAVU_ADVANCE, DEJAVU_ADVANCE * 1.25]) {
          const tags = placeMarkTags(layout, a2, references, MARK_TEXT, measureWith(charWidth));
          if (tags.length < 2) missing.push(`${width} px, ${charWidth.toFixed(1)}, A₂ = ${a2}: ${tags.length}`);
          const grip = handlePosition(layout, a2);
          const gripBox = { left: grip.x - 16, right: grip.x + 16, top: grip.y - 16, bottom: grip.y + 16 };
          const arrows = arrowShapes(layout, CONTINUITY_A1_CM2 / a2).map(({ tip, length, head }) => ({ left: tip - length, right: tip, top: layout.centerY - head, bottom: layout.centerY + head }));
          const labels = solved.get(a2)!.flatMap((quantities) => placeLabels(layout, quantities, measureWith(charWidth)).texts);
          tags.forEach((tag, i) => {
            placed += 1;
            const where = `${width} px, ${charWidth.toFixed(1)}, A₂ = ${a2}, ${i}`;
            const owner = references[tag.slice] as SliceLike;
            if (tag.x < xToPx(layout, owner.from) - 1e-9 || tag.x > xToPx(layout, owner.to) + 1e-9) problems.push(`${where}: kendi diliminin üstünde değil`);
            // Duvar, etiketin bütün genişliği boyunca çeyrek piksel adımla: etiket duvarın orta çizgisinin en az
            // 4,5 px üstündedir.
            for (let px = tag.left; px <= tag.right; px += 0.25) {
              const half = wallHalf(layout, Math.min(1, Math.max(0, (px - layout.pipeLeft) / span)), a2);
              const top = layout.centerY - half;
              if (tag.bottom > top - TAG_WALL_GAP + 1e-9) problems.push(`${where}: duvara ${(tag.bottom - top).toFixed(2)} px biniyor (x = ${px})`);
            }
            if (tag.top < layout.bandBottom) problems.push(`${where}: yazı bandında`);
            for (const label of labels) if (overlaps(tag, label)) problems.push(`${where}: "${label.text}" ile`);
            if (overlaps(tag, gripBox)) problems.push(`${where}: tutamacın altında`);
            for (const arrow of arrows) if (overlaps(tag, arrow)) problems.push(`${where}: hız okunun üstünde`);
            for (const station of STATIONS) {
              const x = sectionLineX(layout, station);
              if (tag.left - 3 < x && x < tag.right + 3) problems.push(`${where}: kesit çizgisinin üstünde (${station})`);
            }
            for (const other of tags.slice(i + 1)) if (overlaps(tag, other)) problems.push(`${where}: iki etiket`);
            if (tag.left < 2 || tag.right > layout.width - 2) problems.push(`${where}: kenara taşıyor`);
            if (tag.top < layout.bandBottom || tag.bottom > layout.stationY - STATION_RADIUS) problems.push(`${where}: kesit numaralarına iniyor`);
          });
        }
      }
    }
    expect(problems.slice(0, 20)).toEqual([]);
    expect(placed).toBeGreaterThan(10_000);
    // Sayfanın dört genişliğinde, DejaVu Sans ölçüsüyle iki etiket her A₂'de yerini bulur.
    const atPage = missing.filter((line) => Object.values(PAGE_WIDTHS).some((w) => line.startsWith(`${w} px, ${DEJAVU_ADVANCE.toFixed(1)},`)));
    expect(atPage).toEqual([]);
    // Tek başına 1 s sürer; yüklü makinede 5 s'lik varsayılanı aşmasın.
  }, 30_000);

  it('etiket düştüğünde de iki çerçeve (durağan karede iki dolgu) çizilir', () => {
    // 256 px ve 1,6 kat geniş yazı: bazı A₂'lerde bir etiket yer bulamaz ve düşer.
    const layout = layoutFor(256);
    const charWidth = DEJAVU_ADVANCE * 1.6;
    const a2 = AREAS.find((area) => placeMarkTags(layout, area, referenceSlices(layout, area), MARK_TEXT, measureWith(charWidth)).length < 2);
    expect(a2).toBeDefined();
    const moving = draw(layout, { a2 }, false, 0.11, charWidth);
    expect(markStrokes(moving)).toHaveLength(2);
    expect(tagsIn(moving).length).toBeLessThan(2);
    const still = draw(layout, { a2 }, true, 0, charWidth);
    expect(markFills(still)).toHaveLength(2);
  });

  it('etiket öteki etikete binmez: aynı dilimin iki etiketi ya yan yana kayar ya da ikincisi düşer', () => {
    // Gerçek iki dilimin etiketleri en az 18 px aralıklıdır, bu koruma orada hiç devreye girmez: aynı dilimi
    // iki kez vererek denenir.
    let shifted = 0;
    for (const layout of [PHONE, WIDE]) {
      for (const a2 of [5, 20, 40]) {
        const [inlet, middle] = referenceSlices(layout, a2) as [SlicePolygon, SlicePolygon];
        for (const slice of [inlet, middle]) {
          const tags = placeMarkTags(layout, a2, [slice, slice], MARK_TEXT, measureWith(DEJAVU_ADVANCE));
          const where = `${layout.width} px, A₂ = ${a2}`;
          expect(tags.length, where).toBeGreaterThanOrEqual(1);
          if (tags.length === 2) {
            const [a, b] = tags as [MarkTag, MarkTag];
            expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, where).toBe(false);
            shifted += 1;
          }
        }
      }
    }
    expect(shifted, 'en az bir durumda ikinci etiket kayarak yer bulur').toBeGreaterThan(0);
  });
});

describe('açıklama', () => {
  it('dört satır: dilim, işaretli dilim, izler ve oklar, ölçek ve ağır çekim; sayılar modelden', () => {
    expect(LEGEND.map((item) => item.text)).toEqual([
      'dilim: her biri 0,2\u202fL su',
      'işaretli dilim: hep aynı 0,2\u202fL, dar yerde uzun ve ince',
      'izler ve oklar: hız (krem: yavaş, turuncu: hızlı)',
      'Çizimde borunun yüksekliği kesit alanıyla orantılıdır: eşit alanlı dilimler eşit hacimdir. Hareket 10 kat yavaşlatılmıştır.',
    ]);
    expect(LEGEND.map((item) => item.swatch)).toEqual(['slice', 'mark', 'flow', null]);
    expect(LEGEND[0]?.text).toContain(MARK_TEXT);
    expect(LEGEND[1]?.text).toContain(MARK_TEXT);
    expect(LEGEND[3]?.text).toContain(`${SLOW_MOTION} kat`);
  });
});

type SliceLike = ReturnType<typeof slicePolygons>[number];

/** Borunun hacmi (boyutsuz, giriş kesiti 1): dilim sınırlarının son noktası. */
function volumeOf(a2: number): number {
  const field = new ParticleField(1);
  return field.volumes(flowProfile(a2)).total;
}
