import { describe, expect, it } from 'vitest';
import { computeLayout, momentAt, sceneOf, STROBE, WINDOW, type Layout } from '@/components/sims/doorcloser/geometry';
import { placeLabels } from '@/components/sims/doorcloser/labels';
import { HOLD_SECONDS, REST_SECONDS, timeAt } from '@/components/sims/doorcloser/loop';
import { drawScene } from '@/components/sims/doorcloser/renderer';
import { LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/doorcloser/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { Door } from '@/lib/physics/doorcloser';
import { doorcloserSim } from '@/lib/sim/doorcloser.sim';
import { recordingCanvas, type DrawnShape, type DrawnText } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.doorcloser!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [BLUE, PINK, GREEN, WHITE] = [THEME.staticColor, THEME.mark, THEME.elevation, THEME.text];
const at = (zeta: number, wn: number): Door => ({ zeta, wn });
const solve = (door: Door) => doorcloserSim.solve({ ...door });
/** Açılış, gösteri sonu, sınır, en çabuk kapanan ve aralığın köşeleri */
const DOORS = [at(0.2, 2), at(3, 2), at(1, 2), at(0.68, 2), at(0.1, 3), at(0.1, 1), at(3, 1), at(1.6, 3), at(0.5, 1.4)];

const H = 1e-3;
const tracks = new Map<string, number[]>();
/** Beklenen açılar [°], 1 ms arayla: hareket denkleminin sayısal çözümü (RK4). Ürünün kapalı çözümü kullanılmaz. */
function track({ zeta, wn }: Door): number[] {
  const key = `${zeta}/${wn}`;
  const known = tracks.get(key);
  if (known) return known;
  const accel = (theta: number, v: number) => -wn * wn * theta - 2 * zeta * wn * v;
  let [theta, v] = [90, 0];
  const angles = [theta];
  for (let i = 0; i < 30 / H; i++) {
    const a1 = accel(theta, v);
    const [v2, a2] = [v + (H / 2) * a1, accel(theta + (H / 2) * v, v + (H / 2) * a1)];
    const [v3, a3] = [v + (H / 2) * a2, accel(theta + (H / 2) * v2, v + (H / 2) * a2)];
    const [v4, a4] = [v + H * a3, accel(theta + H * v3, v + H * a3)];
    theta += (H / 6) * (v + 2 * v2 + 2 * v3 + v4);
    v += (H / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    angles.push(theta);
  }
  tracks.set(key, angles);
  return angles;
}
const angleOf = (door: Door, t: number): number => track(door)[Math.round(t / H)]!;
/** ±5° bandına son giriş [s] */
const closingOf = (door: Door): number => (track(door).findLastIndex((angle) => Math.abs(angle) > 5) + 1) * H;

function draw(l: Layout, door: Door, { t = 0, locked = false } = {}) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { scene: sceneOf(l, door), moment: momentAt(door, t), texts: sceneTexts(solve(door), locked) }, THEME);
  return recording;
}
type Shapes = readonly DrawnShape[];
const middle = ({ left, right, top, bottom }: Box) => [(left + right) / 2, (top + bottom) / 2] as const;
const strokes = (shapes: Shapes, color: string, width: number) => shapes.filter((shape) => shape.kind === 'stroke' && shape.color === color && shape.lineWidth === width);
/** Beyaz kanat: menteşeden ucuna kalın çizgi */
const leafOf = (shapes: Shapes) => strokes(shapes, WHITE, 6)[0]!.points as [[number, number], [number, number]];
/** Yelpaze, çizildiği sırayla: menteşeden çıkan mavi ve pembe doğrular */
const fanOf = (shapes: Shapes) => {
  const [hx, hy] = leafOf(shapes)[0];
  return shapes.filter(({ kind, points, color }) => kind === 'stroke' && points.length === 2 && [BLUE, PINK].includes(color) && points[0]![0] === hx && points[0]![1] === hy);
};
/** Menteşeden bakınca çizginin açısı: sağa 0°, yukarı artı */
const drawnAngle = ([[hx, hy], [x, y]]: ReadonlyArray<readonly [number, number]> | [[number, number], [number, number]]): number =>
  (Math.atan2(hy! - y!, x! - hx!) * 180) / Math.PI;
const curveOf = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'stroke' && shape.lineWidth === 2.5 && [BLUE, PINK].includes(shape.color));
const dashedCurve = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'stroke' && shape.dash.join() === '3,4' && shape.points.length > 2);
const text = (texts: readonly DrawnText[], wanted: string) => texts.find((entry) => entry.text.replace(/\s/g, ' ') === wanted);

/** Grafiğin ölçeği yalnızca eksenlerin yazılarından okunur: 90° ile −90°, 0 ile 10 s. */
function axesOf(texts: readonly DrawnText[]) {
  const y = (name: string) => middle(text(texts, name)!)[1];
  const x = (name: string) => middle(text(texts, name)!)[0];
  const [top, zero, bottom, start, end] = [y('90°'), y('0°'), y('−90°'), x('0'), x('10 s')];
  expect(zero).toBeCloseTo((top + bottom) / 2, 9);
  expect(top).toBeLessThan(bottom);
  return { angle: (py: number) => ((zero - py) / (zero - top)) * 90, time: (px: number) => ((px - start) / (end - start)) * 10 };
}
/** Değerin yanda çizildiği renk: öbür yandaysa pembe; "0°" yazılacak kadar küçük taşma çerçevede sayılır. */
const colorOf = (angle: number): string => (angle <= -0.5 ? PINK : BLUE);

describe('sönümlü kapının sahnesi', () => {
  it('yelpaze yarım saniye arayla kapının yeridir: açık yan yukarıda ve mavi, öbür yan aşağıda ve pembe; kanat 90°\'de yukarı bakar', () => {
    for (const width of [262, 520, 842]) {
      const l = layoutFor(width);
      for (const door of DOORS) {
        const { shapes } = draw(l, door);
        const leaf = leafOf(shapes);
        expect(leaf[1][0]).toBeCloseTo(leaf[0][0], 9);
        expect(leaf[1][1]).toBeLessThan(leaf[0][1] - 90);
        const fan = fanOf(shapes);
        expect(fan).toHaveLength(21);
        fan.forEach(({ points, color, lineWidth }, i) => {
          const expected = angleOf(door, i * 0.5);
          const where = `${width} ${JSON.stringify(door)} ${i * 0.5} s`;
          expect(Math.abs(drawnAngle(points) - expected), where).toBeLessThan(1e-3);
          expect(color, where).toBe(colorOf(expected));
          expect(Math.hypot(points[1]![0] - leaf[0][0], points[1]![1] - leaf[0][1])).toBeCloseTo(leaf[0][1] - leaf[1][1], 6);
          expect(lineWidth, where).toBe(i % 2 === 0 ? 2.25 : 1.25);
        });
      }
    }
    // Az sönümde öbür yana geçen çizgi vardır, kritik ve aşırı sönümde yoktur.
    const pink = (zeta: number) => fanOf(draw(layoutFor(332), at(zeta, 2)).shapes).filter(({ color }) => color === PINK).length;
    expect([0.1, 0.2, 0.5].every((zeta) => pink(zeta) > 0)).toBe(true);
    expect([1, 1.02, 2, 3].map(pink)).toEqual([0, 0, 0, 0]);
  });

  it('eğri aynı kapının zaman grafiğidir: artı açı yukarıda, renkleri yelpazeninki; noktaları yelpazenin anlarındadır', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const door of DOORS) {
        const { shapes, texts } = draw(l, door);
        const axes = axesOf(texts);
        const where = `${width} ${JSON.stringify(door)}`;
        const pieces = curveOf(shapes);
        for (const { points, color } of pieces) {
          points.forEach(([x, y], i) => {
            const angle = angleOf(door, axes.time(x));
            expect(Math.abs(axes.angle(y) - angle), where).toBeLessThan(0.15);
            // Parçanın ilk noktası bir öncekinin sonudur.
            if (i > 0) expect(colorOf(axes.angle(y)), where).toBe(color);
          });
        }
        pieces.slice(1).forEach(({ points }, i) => expect(points[0]).toEqual(pieces[i]!.points.at(-1)));
        expect(axes.time(pieces[0]!.points[0]![0])).toBeCloseTo(0, 9);
        expect(axes.time(pieces.at(-1)!.points.at(-1)![0])).toBeCloseTo(10, 9);
        const dots = shapes.filter(({ kind, color }) => kind === 'fill' && [BLUE, PINK].includes(color));
        expect(dots).toHaveLength(21);
        const fan = fanOf(shapes);
        dots.forEach((dot, i) => {
          const [x, y] = middle(dot);
          expect(axes.time(x)).toBeCloseTo(i * 0.5, 9);
          expect(axes.angle(y), where).toBeCloseTo(drawnAngle(fan[i]!.points), 9);
          expect(dot.color).toBe(fan[i]!.color);
        });
      }
    }
  });

  it('kapanma çizgisi bandın içinde kalınan andadır; kesikli eğri aynı kapının kritik sönümlü hâlidir', () => {
    const l = layoutFor(842);
    for (const door of [...DOORS, at(0.98, 2), at(0.66, 2), at(2.5, 3)]) {
      const where = JSON.stringify(door);
      const { shapes, texts } = draw(l, door);
      const axes = axesOf(texts);
      const closing = closingOf(door);
      const lines = strokes(shapes, GREEN, 2);
      expect(lines, where).toHaveLength(closing > 10 ? 0 : 1);
      if (lines[0]) {
        expect(Math.abs(axes.time(lines[0].left) - closing), where).toBeLessThan(2 * H);
        expect(lines[0].left).toBe(lines[0].right);
      }
      const values = readoutRows(solve(door), false).map(({ value }) => value);
      const written = texts.find((entry) => entry.text.startsWith('kapanma'))!;
      expect(written.text, where).toBe(`kapanma ${values[4]}${closing > 10 ? ' →' : ''}`);
      expect(Math.abs(Number(values[4]!.replace(/\s.*/, '').replace(',', '.')) - closing), where).toBeLessThan(0.0065);
      expect(written.color).toBe(GREEN);
      const [dashed, ...rest] = dashedCurve(shapes);
      expect(rest).toEqual([]);
      if (door.zeta === 1) {
        expect(dashed).toBeUndefined();
        expect(texts.some((entry) => entry.text.startsWith('kritik sönümle '))).toBe(false);
        continue;
      }
      const critical = at(1, door.wn);
      for (const [x, y] of dashed!.points) expect(Math.abs(axes.angle(y) - angleOf(critical, axes.time(x))), where).toBeLessThan(0.1);
      const drop = shapes.filter((shape) => shape.kind === 'stroke' && shape.dash.join() === '3,4' && shape.points.length === 2);
      expect(drop.map((shape) => axes.time(shape.left).toFixed(2)), where).toEqual([closingOf(critical).toFixed(2)]);
      expect(texts.find((entry) => entry.text.startsWith('kritik sönümle'))?.text, where).toBe(`kritik sönümle ${values[5]}`);
    }
  });

  it('yeşil bölge ±5°\'dir: dilim çerçevenin iki yanına, şerit sıfırın iki yanına eşit uzanır', () => {
    for (const width of [262, 842]) {
      const { shapes, texts } = draw(layoutFor(width), at(3, 2));
      const pale = shapes.filter((shape) => shape.color === 'rgb(95 211 141 / 0.3)');
      const wedge = pale.find(({ kind }) => kind === 'fill')!;
      const [hinge, ...rim] = wedge.points;
      const angles = rim.map((point) => drawnAngle([hinge!, point]));
      expect(hinge).toEqual(leafOf(shapes)[0]);
      expect([Math.max(...angles), Math.min(...angles)].map((angle) => angle.toFixed(6))).toEqual(['5.000000', '-5.000000']);
      const band = pale.find(({ kind }) => kind === 'fillRect')!;
      const axes = axesOf(texts);
      expect([axes.angle(band.top), axes.angle(band.bottom)].map((angle) => angle.toFixed(6))).toEqual(['5.000000', '-5.000000']);
    }
  });

  it('o an: kanat ile grafikteki beyaz nokta aynı açıklıktadır; kanat öbür yana geçince aşağıdadır', () => {
    for (const door of [at(0.2, 2), at(3, 2), at(0.1, 3)]) {
      const l = layoutFor(332);
      for (const t of [0, 0.4, 1.6, 3.2, 7, 10]) {
        const { shapes, texts } = draw(l, door, { t });
        const axes = axesOf(texts);
        const [x, y] = middle(shapes.filter(({ kind, color }) => kind === 'fill' && color === WHITE).at(-1)!);
        const leaf = leafOf(shapes);
        expect(axes.time(x)).toBeCloseTo(t, 9);
        expect(Math.abs(axes.angle(y) - angleOf(door, t))).toBeLessThan(1e-3);
        expect(drawnAngle(leaf)).toBeCloseTo(axes.angle(y), 6);
      }
    }
    const leaf = leafOf(draw(layoutFor(332), at(0.2, 2), { t: 1.6 }).shapes);
    expect(leaf[1][1]).toBeGreaterThan(leaf[0][1] + 70);
  });

  it('ölçek sabittir; telefonda açılıştaki taşma en az 70 px, gösteri sonundaki kapı 5 s\'de çerçevenin en az 28 px üstündedir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const frames = DOORS.map((door) => draw(l, door));
      const fixed = frames.map(({ shapes, texts }) => JSON.stringify([leafOf(shapes), ...['90°', '0°', '−90°', '0', '10 s'].map((name) => middle(text(texts, name)!))]));
      expect(new Set(fixed).size, `${width}`).toBe(1);
      const drop = (door: Door, index: number) => {
        const [[, hinge], [, tip]] = fanOf(draw(l, door).shapes)[index]!.points as [[number, number], [number, number]];
        return tip - hinge;
      };
      expect(drop(at(0.2, 2), 3), `${width}`).toBeGreaterThanOrEqual(70);
      expect(-drop(at(3, 2), 10), `${width}`).toBeGreaterThanOrEqual(28);
    }
  });

  it('yelpazenin ucundaki saniye kendi çizgisinin ucundadır; tepenin üstündeki açı eğrinin tepesidir', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const door of DOORS) {
        const { shapes, texts } = draw(l, door);
        const [hinge] = leafOf(shapes);
        const axes = axesOf(texts);
        const marks = texts.filter((entry) => /^\d+\ss$/.test(entry.text) && [BLUE, PINK].includes(entry.color));
        expect(marks.map((entry) => entry.text.replace(/\s/g, ' '))).toContain('0 s');
        for (const mark of marks) {
          const angle = angleOf(door, Number.parseInt(mark.text, 10));
          expect(Math.abs(drawnAngle([hinge, middle(mark)]) - angle), `${width} ${JSON.stringify(door)} ${mark.text}`).toBeLessThan(1e-3);
          expect(mark.color).toBe(colorOf(angle));
        }
        const upper = track(door).slice(0, 10_001).flatMap((angle, i, all) => (i > 0 && i < 10_000 && angle > all[i - 1]! && angle >= all[i + 1]! && angle >= 12 ? [{ t: i * H, angle }] : []));
        const written = texts.filter((entry) => /^\d+°$/.test(entry.text) && entry.color === BLUE);
        expect(written.map((entry) => entry.text), JSON.stringify(door)).toEqual(upper.map(({ angle }) => `${Math.round(angle)}°`));
        written.forEach((entry, i) => {
          const [x, y] = middle(entry);
          expect(Math.abs(axes.time(x) - upper[i]!.t)).toBeLessThan(0.35);
          expect(axes.angle(y)).toBeGreaterThan(upper[i]!.angle);
        });
      }
    }
    // Gösteri sonunda "5 s" yazısı telefonda da okunur: kapı hâlâ 17° açıktır.
    expect(text(draw(layoutFor(262), at(3, 2)).texts, '5 s')).toBeDefined();
  });

  it('yazılar birbirine, yelpazeye, eğriye, duvara, kanada ve kapanma çizgisine binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const zetas = [...Array.from({ length: 16 }, (_, i) => 0.1 + 0.06 * i), 1.02, 1.1, 1.2, 1.4, 1.6, 2, 2.4, 3];
    /** Yazı, çizgilerin kalınlığı kadar büyütülmüş kutusuna girilirse çakışmıştır. */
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
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(l.font).toBeGreaterThanOrEqual(12);
      for (const zeta of zetas) {
        for (const wn of [1, 1.4, 2, 2.6, 3]) {
          const door = at(Math.round(zeta * 100) / 100, wn);
          const { shapes } = draw(l, door);
          const solid = [
            ...fanOf(shapes), ...curveOf(shapes), ...strokes(shapes, GREEN, 2), ...strokes(shapes, WHITE, 6),
            ...shapes.filter(({ kind, color }) => kind === 'fillRect' && color === 'rgb(163 176 203 / 0.35)'),
          ];
          seen += solid.length;
          for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
            const labels = placeLabels(l, sceneOf(l, door), sceneTexts(solve(door), false), measure);
            const where = `${width} ${name} ${JSON.stringify(door)}`;
            labels.forEach(({ id, box }, i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} × ${other.id}`);
              for (const shape of solid) if (enters(box, shape)) failures.add(`${where}: ${id} × ${shape.kind} ${shape.color} ${shape.lineWidth}`);
            });
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(WIDTHS.length * zetas.length * 5 * 24);
    expect([...failures].slice(0, 12)).toEqual([]);
  }, 60_000);

  it('hiçbir çizgi tuvalden taşmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const door of DOORS) {
        for (const shape of draw(l, door, { t: 1.5 }).shapes) {
          if (shape.left < -0.5 || shape.right > l.width + 0.5 || shape.top < -0.5 || shape.bottom > l.height + 0.5) failures.push(`${width} ${JSON.stringify(door)} ${shape.kind} ${shape.color}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('kilitliyken yalnızca 90°\'deki kanat, duvar, yeşil bölge ve boş eksenler vardır', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, at(0.2, 2), { locked: true });
      expect(drawnAngle(leafOf(shapes))).toBeCloseTo(90, 9);
      expect(fanOf(shapes)).toEqual([]);
      expect(curveOf(shapes)).toEqual([]);
      expect(dashedCurve(shapes)).toEqual([]);
      expect(strokes(shapes, GREEN, 2)).toEqual([]);
      expect(shapes.filter(({ kind, color }) => kind === 'fill' && [BLUE, PINK, WHITE].includes(color))).toEqual([]);
      expect(texts.map((entry) => entry.text.replace(/\s/g, ' '))).toEqual(['açık yan', 'öbür yan', '90°', '0°', '−90°', '0', '2', '4', '6', '8', '10 s']);
    }
  });

  it('döngü: kapı önce tutulur, sonra gerçek hızıyla eksenin sonuna gider, durur ve yeniden açılır', () => {
    expect([0, HOLD_SECONDS - 0.01, HOLD_SECONDS].map(timeAt)).toEqual([0, 0, 0]);
    expect(timeAt(HOLD_SECONDS + 3) - timeAt(HOLD_SECONDS + 1)).toBeCloseTo(2, 12);
    expect(timeAt(HOLD_SECONDS + WINDOW + REST_SECONDS / 2)).toBe(WINDOW);
    expect(timeAt(HOLD_SECONDS + WINDOW + REST_SECONDS + 0.01)).toBe(0);
    expect(HOLD_SECONDS).toBeGreaterThanOrEqual(2.5);
  });
});

describe('sönümlü kapının metinleri', () => {
  const squash = (value: string) => value.replace(/\s/g, ' ');
  const values = (door: Door, locked = false) => readoutRows(solve(door), locked).map(({ value }) => squash(value));

  it('tablo: üç rejim ve uçlar; küçük taşma "yok" yazılmaz, kilitliyken bütün hücreler tek tiredir', () => {
    expect(readoutRows(solve(at(3, 2)), false).map(({ label }) => label)).toEqual([
      'Rejim', 'Öbür yana taşma', 'Art arda tepelerin oranı', 'Bir salınımın süresi', 'Kapanma süresi', 'Kritik sönümle kapanma',
    ]);
    expect(values(at(0.2, 2))).toEqual(['az sönümlü', '47°', '%28', '3,21 s', '6,82 s', '2,31 s']);
    expect(values(at(1, 2))).toEqual(['kritik sönümlü', 'yok', 'tepe yok', 'salınmaz', '2,31 s', '2,31 s']);
    expect(values(at(3, 2))).toEqual(['aşırı sönümlü', 'yok', 'tepe yok', 'salınmaz', '8,51 s', '2,31 s']);
    expect(values(at(0.96, 2)).slice(0, 3)).toEqual(['az sönümlü', "1°'den az", "%1'den az"]);
    // "yok" yalnızca kapının gerçekten geçmediği rejimlerde yazılır.
    for (let i = 0; i <= 145; i++) {
      const zeta = Math.round((0.1 + 0.02 * i) * 100) / 100;
      expect(values(at(zeta, 2))[1] === 'yok', `ζ ${zeta}`).toBe(zeta >= 1);
      expect(values(at(zeta, 2))[1], `ζ ${zeta}`).not.toBe('0°');
    }
    expect(new Set(values(at(0.2, 2), true))).toEqual(new Set(['—']));
  });

  it('tuvaldeki rejim ve taşma tablodakidir; yalnızca öbür yana geçen kapının taşması pembedir', () => {
    for (const door of DOORS) {
      const { texts } = draw(layoutFor(842), door);
      const [regime, over] = values(door);
      expect(text(texts, regime!)?.color).toBe(WHITE);
      expect(text(texts, `taşma ${over}`)?.color).toBe(door.zeta < 1 ? PINK : THEME.muted);
      expect(text(texts, 'açık yan')?.color).toBe(BLUE);
      expect(text(texts, 'öbür yan')?.color).toBe(PINK);
      // Açık yanın adı çerçevenin üstünde, öbür yanınki altındadır.
      const [, frame] = middle(text(texts, '0°')!);
      expect(middle(text(texts, 'açık yan')!)[1]).toBeLessThan(frame);
      expect(middle(text(texts, 'öbür yan')!)[1]).toBeGreaterThan(frame);
    }
  });

  it('özet her kontrolle değişir; kilitliyken rejimi, taşmayı ve süreyi söylemez', () => {
    const say = (door: Door, locked = false) => squash(summaryText(solve(door), locked));
    expect(say(at(0.2, 2))).toBe(
      'Sönüm oranı 0,20, doğal açısal frekans 2,0 rad/s: az sönümlü, öbür yana taşma 47°, art arda tepelerin oranı %28. Kapanma süresi 6,82 s, kritik sönümle 2,31 s.',
    );
    expect(say(at(3, 2))).toBe('Sönüm oranı 3,00, doğal açısal frekans 2,0 rad/s: aşırı sönümlü, kapı öbür yana geçmez. Kapanma süresi 8,51 s, kritik sönümle 2,31 s.');
    expect(new Set([at(3, 2), at(2.98, 2), at(3, 2.1)].map((door) => say(door))).size).toBe(3);
    expect(say(at(0.2, 2), true)).toBe('Sönüm oranı 0,20, doğal açısal frekans 2,0 rad/s.');
    expect(stageLabel(solve(at(0.2, 2)), true)).not.toMatch(/taş|süre|salın|sönüm|\d\ss/u);
    expect(squash(stageLabel(solve(at(0.2, 2)), false))).toContain('Kapı çerçeveyi geçer, öbür yanda en çok 47° açılır ve küçülen salınımlarla durur. Kapanma süresi 6,82 s, kritik sönümle 2,31 s.');
    expect(stageLabel(solve(at(3, 2)), false)).toContain('Kapı öbür yana geçmeden, açık yandan çerçeveye yaklaşır.');
  });

  it('lejant çizgilerin aralığını ve kapanmış bölgeyi çizimdeki gibi yazar', () => {
    expect(LEGEND.map((entry) => squash(entry.text))).toEqual([
      `Açık yan: her çizgi kapının ${String(STROBE).replace('.', ',')} s sonraki yeri`, 'Öbür yan: kapı çerçeveyi geçti', "5°'den az açık: kapanmış sayılır", 'Kritik sönümle (ζ = 1) aynı kapı',
    ]);
  });
});
