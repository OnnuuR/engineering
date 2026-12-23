import { describe, expect, it } from 'vitest';
import {
  ARROW_REACH, AT_REST, MAX_TOWER, RATIO_AXIS, STILL_ANGLE, advance, computeLayout, curveOf, momentAt, type Layout, type Moment,
} from '@/components/sims/tmd/geometry';
import { labelBox, sceneLabels } from '@/components/sims/tmd/labels';
import { drawScene } from '@/components/sims/tmd/renderer';
import { LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/tmd/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { Link } from '@/lib/physics/tmd';
import { TMD_RANGES, tmdSim, type TmdParams } from '@/lib/sim/tmd.sim';
import { recordingCanvas, type DrawnShape, type DrawnText, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.tmd!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [BLUE, ORANGE, PINK, GRAY, WHITE] = [THEME.staticColor, THEME.dynamic, THEME.mark, THEME.muted, THEME.text];
const steps = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [FS, RS] = [steps(TMD_RANGES.f), steps(TMD_RANGES.r)];
const at = (link: Link, f = 0.98, r = 1): TmdParams => ({ link, f, r });
const solve = (state: TmdParams) => tmdSim.solve({ ...state }) as Record<string, number>;
/** Ulaşılabilen ayrı durumlar */
const GRID: TmdParams[] = [...RS.map((r) => at('none', 0.98, r)), ...RS.map((r) => at('locked', 0.98, r)), ...FS.flatMap((f) => RS.map((r) => at('free', f, r)))];
const SOME = [at('free'), at('free', 0.8), at('free', 1.2), at('free', 1.14, 0.97), at('free', 0.98, 0.8), at('free', 0.98, 0.93), at('free', 0.88, 1.02), at('locked'), at('locked', 0.98, 0.99), at('none')];

/**
 * İkinci yol: beklenen yer değiştirmeler, iki hareket denkleminin 4 × 4 gerçel doğrusal sisteminden (x = a·cos θ + b·sin θ)
 * çözülür; ürünün karmaşık çözümü kullanılmaz. Dönen işlev, rüzgârın θ açısındaki anı verir.
 */
function motionOf({ link, f, r }: TmdParams): (angle: number) => Moment {
  const [mu, z1, z2] = [0.02, 0.02, 0.086];
  const [k, c] = [mu * f * f, 2 * z2 * mu * f];
  const mass = link === 'locked' ? 1 + mu : 1;
  const free = link === 'free';
  // Bilinmeyenler a₁, b₁, a₂, b₂; satırlar kulenin ve bloğun denkleminin cos ve sin parçaları
  const [kt, ct] = free ? [1 + k - r * r, (2 * z1 + c) * r] : [1 - mass * r * r, 2 * z1 * r];
  const rows = free
    ? [[kt, ct, -k, -c * r, 1], [-ct, kt, c * r, -k, 0], [-k, -c * r, k - mu * r * r, c * r, 0], [c * r, -k, -c * r, k - mu * r * r, 0]]
    : [[kt, ct, 0, 0, 1], [-ct, kt, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0]];
  for (let i = 0; i < 4; i++) {
    const pivot = rows.slice(i).reduce((best, row) => (Math.abs(row[i]!) > Math.abs(best[i]!) ? row : best));
    rows.splice(rows.indexOf(pivot), 1);
    rows.splice(i, 0, pivot);
    for (let j = 0; j < 4; j++) if (j !== i) rows[j] = rows[j]!.map((value, n) => value - (rows[j]![i]! / pivot[i]!) * pivot[n]!);
  }
  const [a1, b1, a2, b2] = rows.map((row, i) => row[4]! / row[i]!) as [number, number, number, number];
  return (angle) => {
    const wave = (a: number, b: number) => a * Math.cos(angle) + b * Math.sin(angle);
    const tower = wave(a1, b1);
    const block = free ? wave(a2, b2) : link === 'locked' ? tower : null;
    return { wind: Math.cos(angle), tower, block, pull: block === null ? 0 : mu * r * r * block };
  };
}

function draw(l: Layout, state: TmdParams, { angle = STILL_ANGLE, locked = false } = {}): Recording {
  const { ctx, recording } = recordingCanvas();
  const q = solve(state);
  const texts = locked ? null : sceneTexts(q, state.link);
  const live = locked
    ? null
    : { r: state.r, tower: q.tower!, bare: q.bare!, locked: q.locked!, block: state.link === 'none' ? null : q.block!, curve: curveOf(l, state), bareCurve: curveOf(l, { ...state, link: 'none' }) };
  drawScene(ctx, l, { link: state.link, moment: locked ? AT_REST : momentAt(state, angle), labels: sceneLabels(l, state.link, texts), live }, THEME);
  return recording;
}

type Shapes = readonly DrawnShape[];
const midX = ({ left, right }: Box) => (left + right) / 2;
const midY = ({ top, bottom }: Box) => (top + bottom) / 2;
const plain = (text: string) => text.replace(/\s/g, ' ');
const text = (texts: readonly DrawnText[], wanted: string) => texts.find((entry) => plain(entry.text) === wanted)!;
/** Kulenin tepe katı ve blok: düz mavi ve turuncu dikdörtgen */
const capOf = (shapes: Shapes) => shapes.filter(({ kind, color }) => kind === 'fillRect' && color === BLUE);
const blockOf = (shapes: Shapes) => shapes.filter(({ kind, color }) => kind === 'fillRect' && color === ORANGE);
/** Saydam bantlar: gri (bloksuz), mavi (kule), turuncu (blok) */
const bandOf = (shapes: Shapes, rgb: string) => shapes.filter(({ kind, color }) => kind === 'fillRect' && color.startsWith(`rgb(${rgb} /`));
const [GRAY_BAND, BLUE_BAND, ORANGE_BAND] = ['163 176 203', '106 168 255', '255 157 77'];
/** Okların uçları: üçgenin ilk köşesi okun ucudur; boyu, kulenin eksenindeki başından ucuna */
const headOf = (shapes: Shapes, color: string) => shapes.filter(({ kind, points, color: own }) => kind === 'fill' && points.length === 3 && own === color);
/** Kulenin ana hattının verilen yükseklikteki ortası: iki yanın doğrusal ara değeri */
function axisAt(shapes: Shapes, y: number): number {
  const outline = shapes.find(({ kind, color }) => kind === 'fill' && color === THEME.surface)!.points;
  const side = (points: ReadonlyArray<readonly [number, number]>) => {
    const i = points.findIndex(([, py], n) => n > 0 && (points[n - 1]![1] - y) * (py - y) <= 0);
    const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
    return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  };
  const half = outline.length / 2;
  return (side(outline.slice(0, half)) + side(outline.slice(half))) / 2;
}
/** Grafiğin ölçeği yalnızca eksen yazılarından okunur. */
function axesOf(texts: readonly DrawnText[]) {
  const [y0, y20] = [midY(text(texts, '0')), midY(text(texts, '20'))];
  const [x0, x1] = [midX(text(texts, '0,8')), midX(text(texts, '1,2'))];
  return { ratio: (y: number) => ((y0 - y) / (y0 - y20)) * 20, r: (x: number) => 0.8 + ((x - x0) / (x1 - x0)) * 0.4 };
}

describe('sönümleyicili kulenin sahnesi', () => {
  it('kule ile blok her anda hareket denklemlerinin verdiği yerdedir: sağa artı, ikisi aynı ölçekte', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const state of SOME) {
        const motion = motionOf(state);
        for (const angle of [STILL_ANGLE, 0, 1.3, 2.9, 4.4]) {
          const { shapes } = draw(l, state, { angle });
          const { tower, block } = motion(angle);
          const where = `${width} ${JSON.stringify(state)} θ=${angle}`;
          const cap = capOf(shapes);
          expect(cap, where).toHaveLength(1);
          expect(midX(cap[0]!) - l.width * (l.compact ? 0.5 : 0) - (l.compact ? 0 : l.cx), where).toBeCloseTo(tower * l.unit, 6);
          const drawn = blockOf(shapes);
          expect(drawn, where).toHaveLength(block === null ? 0 : 1);
          if (block !== null) expect(midX(drawn[0]!) - l.cx, where).toBeCloseTo(block * l.unit, 6);
          // Kulenin gövdesi zemine bağlıdır ve tepesi tepe katının altındadır.
          expect(axisAt(shapes, l.ground - 1e-6)).toBeCloseTo(l.cx, 3);
          expect(axisAt(shapes, l.cap.top + l.cap.h + 1e-6)).toBeCloseTo(midX(cap[0]!), 3);
        }
      }
    }
  });

  it('oklar: rüzgâr ve çekiş kulenin ekseninden başlar, yönleri ve boyları modelin kuvvetleridir', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const state of SOME) {
        const motion = motionOf(state);
        for (const angle of [STILL_ANGLE, 0, 1.3, 2.9, 4.4]) {
          const { shapes } = draw(l, state, { angle });
          const { wind, pull, block } = motion(angle);
          const where = `${width} ${JSON.stringify(state)} θ=${angle}`;
          for (const [color, force, y] of [[PINK, wind, l.force.wind], [ORANGE, pull, l.force.pull]] as const) {
            const heads = headOf(shapes, color);
            const length = force * 20 * l.unit;
            expect(heads, where).toHaveLength(Math.abs(length) < 0.5 ? 0 : 1);
            if (!heads[0]) continue;
            const [tip, ...base] = heads[0].points;
            expect(tip![0] - axisAt(shapes, y), where).toBeCloseTo(length, 1);
            // Uç, tabanın ilerisindedir: sağa itiyorsa sağında, sola itiyorsa solunda.
            for (const [x] of base) expect(Math.sign(tip![0] - x), where).toBe(Math.sign(force));
          }
          // Blok hangi yandaysa çekiş o yanadır.
          if (block) expect(Math.sign(pull)).toBe(Math.sign(block));
        }
      }
    }
    // Durağan karede, ayarlı blokla: rüzgâr sağa, çekiş sola; blok solun ucuna yakındır.
    const still = draw(layoutFor(332), at('free')).shapes;
    const direction = (color: string) => {
      const [tip, base] = headOf(still, color)[0]!.points;
      return Math.sign(tip![0] - base![0]);
    };
    expect([direction(PINK), direction(ORANGE)]).toEqual([1, -1]);
    expect(midX(blockOf(still)[0]!)).toBeLessThan(332 / 2 - 60);
  });

  it('zaman ileri akar: sağ uca önce rüzgâr oku, çeyrek tur sonra kule, bir çeyrek tur sonra blok varır; hız r ile orantılıdır', () => {
    const [l, dt, turn] = [layoutFor(332), 0.01, 2];
    let angle = STILL_ANGLE;
    const seen = Array.from({ length: turn / dt }, () => {
      angle = advance(angle, 1, dt);
      const { shapes } = draw(l, at('free'), { angle });
      const tip = headOf(shapes, PINK)[0]?.points[0]![0];
      return [tip === undefined ? 0 : tip - axisAt(shapes, l.force.wind), midX(capOf(shapes)[0]!), midX(blockOf(shapes)[0]!)] as const;
    });
    const [wind, tower, block] = ([0, 1, 2] as const).map((i) => dt * seen.reduce((best, row, n) => (row[i] > seen[best]![i] ? n : best), 0)) as [number, number, number];
    for (const wait of [tower - wind, block - tower].map((gap) => (gap + turn) % turn)) {
      expect(wait).toBeGreaterThan(0.4);
      expect(wait).toBeLessThan(0.6);
    }
    for (const r of RS) expect(advance(1, r, 0.1) - 1).toBeCloseTo((2 * Math.PI * r * 0.1) / turn, 9);
    expect(advance(6.2, 1, 0.1)).toBeCloseTo(6.2 + 0.1 * Math.PI - 2 * Math.PI, 9);
  });

  it('bantlar tepenin ve bloğun gerçekten süpürdüğü aralıktır; çentik blok kilitliykenki uçtur', () => {
    const angles = Array.from({ length: 720 }, (_, i) => (i * Math.PI) / 360);
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      for (const state of SOME) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes } = draw(l, state);
        const reach = (other: TmdParams, id: 'tower' | 'block') => {
          const motion = motionOf(other);
          return Math.max(...angles.map((angle) => motion(angle)[id] ?? 0)) * l.unit;
        };
        const check = (rgb: string, half: number, name: string) => {
          const [band, ...rest] = bandOf(shapes, rgb);
          expect(rest, `${where} ${name}`).toEqual([]);
          expect(Math.abs(band!.right - l.cx - half), `${where} ${name}`).toBeLessThan(0.01);
          expect(band!.left + band!.right, `${where} ${name}`).toBeCloseTo(2 * l.cx, 6);
        };
        check(BLUE_BAND, reach(state, 'tower'), 'kule');
        check(GRAY_BAND, reach({ ...state, link: 'none' }, 'tower'), 'bloksuz');
        if (state.link === 'none') expect(bandOf(shapes, ORANGE_BAND)).toEqual([]);
        else check(ORANGE_BAND, reach(state, 'block'), 'blok');
        const notches = shapes.filter(({ kind, color, lineWidth, points }) => kind === 'stroke' && color === WHITE && lineWidth === 2 && points.length === 2 && points[0]![0] === points[1]![0] && points[0]![1] < l.force.wind);
        const locked = reach({ ...state, link: 'locked' }, 'tower');
        expect(notches.map(({ left }) => left - l.cx), where).toEqual([expect.closeTo(-locked, 1), expect.closeTo(locked, 1)]);
      }
    }
  });

  it('telefonda ana etki: ayarlı bloğun aralığı kuleninkinin beş katından, bloksuz kuleninki üç katından geniştir', () => {
    for (const [width, least] of [[332, 160], [262, 125]] as const) {
      const { shapes } = draw(layoutFor(width), at('free'));
      const span = (rgb: string) => bandOf(shapes, rgb)[0]!.right - bandOf(shapes, rgb)[0]!.left;
      expect(span(ORANGE_BAND)).toBeGreaterThan(least);
      expect(span(ORANGE_BAND) / span(BLUE_BAND)).toBeGreaterThan(5);
      expect(span(GRAY_BAND) / span(BLUE_BAND)).toBeGreaterThan(3);
      // Kilitli blok kulenin aralığını onda birinden az değiştirmez ama yarıya da indirmez: bant hâlâ geniştir.
      const locked = draw(layoutFor(width), at('locked')).shapes;
      expect((bandOf(locked, BLUE_BAND)[0]!.right - layoutFor(width).cx) / (span(GRAY_BAND) / 2)).toBeCloseTo(22.36 / 25, 3);
    }
  });

  it('ölçek sabittir: ayar, bağlantı ve frekans değişince denge ekseni, eksen yazıları ve birim oynamaz', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const frames = SOME.map((state) => {
        const { shapes, texts } = draw(l, state);
        const [bare] = bandOf(shapes, GRAY_BAND);
        const unit = (bare!.right - bare!.left) / 2 / solve(state).bare!;
        return JSON.stringify([unit.toFixed(6), midX(bare!).toFixed(6), ...['0', '10', '20', '0,8', '1,2'].map((name) => [midX(text(texts, name)), midY(text(texts, name))])]);
      });
      expect(new Set(frames).size, `${width}`).toBe(1);
    }
  });

  it('eğriler modelin genlikleridir: mavi bu kule, gri bloksuz kule; iki nokta o anki frekanstadır', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const state of [...SOME, at('locked', 0.98, 1.1)]) {
        const { shapes, texts } = draw(l, state);
        const axes = axesOf(texts);
        const where = `${width} ${JSON.stringify(state)}`;
        const peakOf = (other: TmdParams) => {
          const motion = motionOf(other);
          return Math.hypot(motion(0).tower, motion(Math.PI / 2).tower);
        };
        for (const [color, lineWidth, link] of [[BLUE, 3, state.link], [GRAY, 2, 'none']] as const) {
          const curve = shapes.find((shape) => shape.kind === 'stroke' && shape.color === color && shape.lineWidth === lineWidth && shape.points.length > 100)!;
          expect(axes.r(curve.left)).toBeCloseTo(0.8, 6);
          expect(axes.r(curve.right)).toBeCloseTo(1.2, 6);
          for (const [x, y] of curve.points) expect(Math.abs(axes.ratio(y) - peakOf({ ...state, link, r: axes.r(x) })), where).toBeLessThan(1e-6);
          const dot = shapes.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === 2 && midY(shape) > l.ground * (l.compact ? 1 : 0)).at(-1)!;
          expect(axes.r(midX(dot)), where).toBeCloseTo(state.r, 6);
          expect(axes.ratio(midY(dot)), where).toBeCloseTo(peakOf({ ...state, link }), 6);
        }
        // Kesikli dikey çizgi kulenin doğal frekansıdır.
        const natural = shapes.find(({ dash }) => dash.join() === '5,4')!;
        expect(axes.r(natural.left)).toBeCloseTo(1, 6);
        expect(natural.left).toBe(natural.right);
      }
    }
  });

  it('yay soldaki dikmeden, sönümleyici sağdakinden bloğa uzanır; ray kuleyle gider, kilitlide ray yoktur', () => {
    const l = layoutFor(332);
    for (const angle of [STILL_ANGLE, 1.3, 2.9, 4.4]) {
      const { shapes } = draw(l, at('free'), { angle });
      const [tower, block] = [midX(capOf(shapes)[0]!), blockOf(shapes)[0]!];
      const posts = shapes.filter(({ kind, color, lineWidth, points }) => kind === 'stroke' && color === WHITE && lineWidth === 3 && points.length === 2 && points[0]![0] === points[1]![0] && points[1]![1] === l.rail.y);
      expect(posts.map(({ left }) => left - tower)).toEqual([expect.closeTo(-l.rail.half, 6), expect.closeTo(l.rail.half, 6)]);
      const spring = shapes.find(({ kind, color, points }) => kind === 'stroke' && color === WHITE && points.length === 18)!;
      expect([spring.points[0]![0], spring.points.at(-1)![0]]).toEqual([expect.closeTo(posts[0]!.left, 6), expect.closeTo(block.left, 6)]);
      const rod = shapes.find(({ kind, color, points }) => kind === 'stroke' && color === WHITE && points.length === 2 && points[0]![1] === points[1]![1] && Math.abs(points[0]![0] - block.right) < 1e-6)!;
      expect(rod.right).toBeGreaterThan(block.right);
      expect(rod.right).toBeLessThan(posts[1]!.left);
    }
    const { shapes, texts } = draw(l, at('locked'));
    expect(shapes.some(({ points }) => points.length === 18)).toBe(false);
    expect(shapes.some(({ kind, points }) => kind === 'stroke' && points.length === 2 && points[0]![1] === l.rail.y && points[1]![1] === l.rail.y)).toBe(false);
    expect(texts.map((entry) => entry.text)).not.toContain('yay');
    // Kilitli blok tepe katına değer ve onun ortasındadır.
    expect(blockOf(shapes)[0]!.bottom).toBe(l.cap.top);
    expect(midX(blockOf(shapes)[0]!)).toBeCloseTo(midX(capOf(shapes)[0]!), 9);
  });

  it('tuvaldeki sayılar tablonun değerleri, renkleri lejantın renkleridir', () => {
    const l = layoutFor(332);
    for (const state of SOME) {
      const { texts } = draw(l, state);
      const values = new Map(readoutRows(solve(state), state.link, false).map(({ id, value }) => [id, plain(value)]));
      const under = (name: string) => {
        const head = texts.filter((entry) => entry.text === name).sort((a, b) => a.top - b.top)[0]!;
        return texts.find((entry) => entry !== head && Math.abs(entry.top - head.top - l.font - 2) < 1e-9 && entry.color === head.color)!;
      };
      expect([plain(under('kule').text), under('kule').color]).toEqual([values.get('tower'), BLUE]);
      expect([plain(under('bloksuz').text), under('bloksuz').color]).toEqual([values.get('bare'), GRAY]);
      const block = texts.find((entry) => entry.text.startsWith('blok '));
      if (state.link === 'none') expect(block).toBeUndefined();
      else expect([plain(block!.text), block!.color]).toEqual([`blok ${values.get('block')}`, ORANGE]);
      expect(text(texts, 'rüzgâr').color).toBe(PINK);
      if (state.link !== 'none') expect(text(texts, 'çekiş').color).toBe(ORANGE);
    }
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['tower', 'block', 'bare', 'wind', 'natural']);
  });

  it('yazılar bütün durumlarda ve hareketin her anında banda, bloğa, raya, oka, gövdeye ve eğriye binmez; hiçbir şey taşmaz', () => {
    const failures = new Set<string>();
    const enters = (box: Box, shape: DrawnShape): boolean => {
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
    };
    let seen = 0;
    const angles = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4 + 0.1);
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      const states = GRID.filter((state, i) => i % (width === 262 || width === 332 ? 5 : 23) === 0 || SOME.some((other) => JSON.stringify(other) === JSON.stringify(state)));
      for (const state of states) {
        const solid = angles.flatMap((angle, i) => {
          const { shapes } = draw(l, state, { angle });
          for (const shape of shapes) if (shape.left < -0.5 || shape.right > l.width + 0.5 || shape.top < -0.5 || shape.bottom > l.height + 0.5) failures.add(`${width} ${JSON.stringify(state)}: ${shape.kind} ${shape.color} taşıyor`);
          // Izgara çizgisi ve grafiğin çerçevesi yazıya değebilir; eğriler ve bantlar ilk andakiyle aynıdır.
          return shapes.filter((shape) => shape.color !== THEME.surface && !/ \/ 0\.(?:22|55|45)\)$/.test(shape.color) && !(shape.color === GRAY && shape.points.length < 5 && shape.lineWidth < 2) && (i === 0 || shape.points.length < 100));
        });
        const bands = bandOf(draw(l, state).shapes, GRAY_BAND);
        seen += solid.length;
        for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
          const boxes = sceneLabels(l, state.link, sceneTexts(solve(state), state.link)).map((label) => ({ id: label.id, box: labelBox(label, measure) }));
          const where = `${width} ${name} ${JSON.stringify(state)}`;
          boxes.forEach(({ id, box }, i) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            for (const other of boxes.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} × ${other.id}`);
            for (const shape of [...solid, ...bands]) if (enters(box, shape)) failures.add(`${where}: ${id} × ${shape.kind} ${shape.color} ${shape.lineWidth}`);
          });
        }
      }
    }
    expect(seen).toBeGreaterThan(100_000);
    expect([...failures].slice(0, 12)).toEqual([]);
  }, 60_000);

  it('yerleşimin sabitleri ızgaranın sınırlarıdır', () => {
    const towers = GRID.map((state) => solve(state).tower!);
    expect(Math.max(...towers)).toBeGreaterThan(MAX_TOWER - 0.1);
    expect(Math.max(...towers)).toBeLessThanOrEqual(MAX_TOWER);
    expect(Math.max(...towers)).toBeLessThan(RATIO_AXIS);
    // Okun ucu: kulenin o yükseklikteki kayması ile okun boyu, turun en uzak anında
    const l = layoutFor(332);
    let farthest = 0;
    for (const state of GRID.filter((_, i) => i < 82 || i % 4 === 0)) {
      for (let i = 0; i < 12; i++) {
        const { shapes } = draw(l, state, { angle: (i * Math.PI) / 12 });
        for (const color of [PINK, ORANGE]) for (const { points } of headOf(shapes, color)) farthest = Math.max(farthest, Math.abs(points[0]![0] - l.cx) / l.unit);
      }
    }
    expect(farthest).toBeLessThanOrEqual(ARROW_REACH);
    expect(farthest).toBeGreaterThan(ARROW_REACH - 3);
  });

  it('kilitliyken yalnızca dik kule, ortadaki blok ve boş eksenler vardır', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, at('free', 0.8), { locked: true });
      expect(midX(capOf(shapes)[0]!)).toBeCloseTo(l.cx, 9);
      expect(midX(blockOf(shapes)[0]!)).toBeCloseTo(l.cx, 9);
      for (const rgb of [GRAY_BAND, BLUE_BAND, ORANGE_BAND]) expect(bandOf(shapes, rgb)).toEqual([]);
      expect([...headOf(shapes, PINK), ...headOf(shapes, ORANGE)]).toEqual([]);
      expect(shapes.filter(({ points }) => points.length > 100)).toEqual([]);
      expect(shapes.filter(({ kind, color, points }) => kind === 'fill' && [BLUE, GRAY].includes(color) && points.length === 2)).toEqual([]);
      expect(texts.map((entry) => plain(entry.text)).sort()).toEqual(
        ['kulenin genlik oranı M₁', '0', '10', '20', '0,8', '0,9', '1,0', '1,1', '1,2', 'frekans oranı r', 'kule', 'yay', 'sönüm', 'blok'].sort(),
      );
    }
  });

  it('metinler: kilitliyken okuma yok; açıkken özet her kontrolle değişir ve uçlarda da doğrudur', () => {
    const q = solve(at('free'));
    expect(new Set(readoutRows(q, 'free', true).map(({ value }) => value))).toEqual(new Set(['—']));
    for (const entry of [stageLabel(q, 'free', true), summaryText(q, at('free'), true)]) expect(plain(entry)).not.toMatch(/6,6|25,0|22,4|36,9|0,74|181/);
    expect(plain(summaryText(q, at('free'), true))).toBe('Serbest blok, ayar oranı 0,98, frekans oranı 1,00.');
    expect(plain(summaryText(q, at('free'), false))).toBe(
      'Serbest blok, ayar oranı 0,98, frekans oranı 1,00: kulenin genlik oranı 6,6, bloksuz 25,0. Bloğunki 36,9; çekişi rüzgârın 0,74 katı, rüzgârın 181° gerisinde, ona neredeyse tam zıt.',
    );
    expect(plain(summaryText(solve(at('none')), at('none'), false))).toBe('Blok yok, frekans oranı 1,00: kulenin genlik oranı 25,0.');
    expect(plain(summaryText(solve(at('locked')), at('locked'), false))).toBe(
      'Kilitli blok, frekans oranı 1,00: kulenin genlik oranı 22,4, bloksuz 25,0. Bloğunki 22,4; çekişi rüzgârın 0,45 katı, rüzgârın 117° gerisinde.',
    );
    // Aralığın uçları: çok yavaş rüzgârda çekiş rüzgârla birlikte, 1,20'de ne birlikte ne zıt.
    expect(plain(stageLabel(solve(at('free', 0.98, 0.8)), 'free', false))).toContain('rüzgârın 22° gerisinde, neredeyse onunla birlikte çekiyor');
    expect(plain(stageLabel(solve(at('free', 0.98, 1.2)), 'free', false))).toContain('rüzgârın 314° gerisinde çekiyor');
    expect(plain(stageLabel(solve(at('none')), 'none', false))).not.toMatch(/Bloğunki|bloksuz olsaydı|NaN|—/);
    const states = [at('free'), at('free', 1), at('free', 0.98, 1.01), at('locked'), at('none')];
    expect(new Set(states.map((state) => summaryText(solve(state), state, false))).size).toBe(states.length);
    expect(readoutRows(solve(at('none')), 'none', false).map(({ value }) => plain(value))).toEqual(['25,0', '25,0', 'blok yok', 'blok yok', 'blok yok', '25,0 (r = 1,00)']);
    expect(readoutRows(q, 'free', false).map(({ value }) => plain(value))).toEqual(['6,6', '25,0', '36,9', '0,74', '181°', '7,6 (r = 0,93)']);
    for (const state of GRID) expect(plain(stageLabel(solve(state), state.link, false) + summaryText(solve(state), state, false))).not.toMatch(/NaN|—|undefined/);
  });
});
