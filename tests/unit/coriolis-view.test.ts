import { describe, expect, it } from 'vitest';
import { accelArrows, arrowLength, computeLayout, halvesOf, poseOf, type Layout } from '@/components/sims/coriolis/geometry';
import { labelBox } from '@/components/sims/coriolis/labels';
import { drawScene, sceneLabels } from '@/components/sims/coriolis/renderer';
import { bandLines, observerLines, readoutRows, stageLabel, summaryText } from '@/components/sims/coriolis/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { CORIOLIS_OMEGA_RANGE, CORIOLIS_V_RANGE, coriolisSim, parseCoriolisParams, type CoriolisParams } from '@/lib/sim/coriolis.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.coriolis!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const RS = [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const stateOf = (patch: Partial<CoriolisParams> = {}) => {
  const params = parseCoriolisParams({ ...patch });
  return { params, q: coriolisSim.solve({ ...params }) };
};
const draw = (l: Layout, patch: Partial<CoriolisParams>, locked = false) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { ...stateOf(patch), locked }, THEME);
  return recording;
};
const ORANGE = '#ff9d4d';
const PINK = '#f472b6';
const BLUE = '#6aa8ff';
const GREEN = '#5fd38d';
/** Bir renkteki, tabladaki (iki yarı çiziminde olmayan) çizim noktaları. */
const inkOf = (shapes: readonly DrawnShape[], color: string, inside: (p: readonly [number, number]) => boolean) =>
  shapes.filter((shape) => shape.color === color && shape.points.every(inside)).flatMap((shape) => shape.points);
const near = (l: Layout) => ([x, y]: readonly [number, number]) => Math.hypot(x - l.table.cx, y - l.table.cy) <= l.table.radius * 1.1;

/** Bloktan, o renkteki en uzak noktaya giden vektör: dışa ve dönme yönünde bileşenleri [px]. */
function reachOf(l: Layout, patch: Partial<CoriolisParams>, color: string): { out: number; along: number } {
  const { params } = stateOf(patch);
  // Bloğun yeri elle: dışa giderken merkezden, içe giderken 0,9 m'den; t = 0'da merkez doğrusu dışa giderken aşağı, içe giderken yukarı bakar.
  const time = params.v === 0 ? 0 : (params.r - (params.v > 0 ? 0 : 0.9)) / params.v;
  const angle = (params.v > 0 ? -1 : 1) * (Math.PI / 2) + params.omega * time;
  const [bx, by] = [l.table.cx + params.r * l.table.radius * Math.cos(angle), l.table.cy - params.r * l.table.radius * Math.sin(angle)];
  let best = { out: 0, along: 0 };
  for (const [x, y] of inkOf(draw(l, patch).shapes, color, near(l))) {
    const [dx, dy] = [x - bx, by - y];
    const at = { out: dx * Math.cos(angle) + dy * Math.sin(angle), along: -dx * Math.sin(angle) + dy * Math.cos(angle) };
    if (Math.hypot(at.out, at.along) > Math.hypot(best.out, best.along)) best = at;
  }
  return best;
}

describe('coriolis sahnesi', () => {
  it('blok dışa gittikçe çizilen Coriolis oku aynı kalır, merkezcil ok büyür; yönler: yana ve merkeze', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const pink = [0.2, 0.5, 0.8].map((r) => reachOf(l, { r }, PINK));
      const blue = [0.2, 0.5, 0.8].map((r) => reachOf(l, { r }, BLUE));
      for (const at of pink) {
        expect(at.along).toBeCloseTo(pink[0]!.along, 6);
        expect(at.along).toBeGreaterThan(0);
        expect(Math.abs(at.out)).toBeLessThan(1e-6);
      }
      expect(blue[1]!.out / blue[0]!.out).toBeCloseTo(2.5, 6);
      expect(blue[2]!.out / blue[0]!.out).toBeCloseTo(4, 6);
      expect(blue[2]!.out).toBeLessThan(0);
      // r = 0,5'te iki ivme de 2 m/s²: iki ok eşit boydadır.
      expect(-blue[1]!.out).toBeCloseTo(pink[1]!.along, 6);
      // Turuncu yarı okun ortasında biter.
      expect(reachOf(l, { r: 0.5 }, ORANGE).along).toBeCloseTo(pink[1]!.along / 2, 6);
      // İçe giderken ters yön
      expect(reachOf(l, { r: 0.5, v: -0.5 }, PINK).along).toBeCloseTo(-pink[1]!.along, 6);
    }
    // Ana etki: 390 px telefonda taban durumun oku en az 40 px, 320 px'te en az 28.
    expect(reachOf(layoutFor(332), {}, PINK).along).toBeGreaterThanOrEqual(40);
    expect(reachOf(layoutFor(262), {}, PINK).along).toBeGreaterThanOrEqual(28);
  });

  it('izler: olukta tabladaki iz düz, sabit iz eğri; serbest diskte tersi. İkisi de cisimde biter', () => {
    /** Uçlarını birleştiren doğrudan en büyük sapma [px] */
    const bend = (points: ReadonlyArray<readonly [number, number]>) => {
      const [a, b] = [points[0]!, points.at(-1)!];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return Math.max(...points.map(([x, y]) => Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length));
    };
    const l = layoutFor(332);
    for (const guide of ['groove', 'free'] as const) {
      for (const v of [0.5, -0.5]) {
        const { shapes } = draw(l, { r: 0.6, v, guide });
        const fixed = shapes.find((shape) => shape.color === GREEN)!.points;
        const table = shapes.find((shape) => shape.dash.length > 0)!.points;
        const [straight, curved] = guide === 'groove' ? [table, fixed] : [fixed, table];
        expect(bend(straight), `${guide} ${v}`).toBeLessThan(1e-6);
        expect(bend(curved), `${guide} ${v}`).toBeGreaterThan(10);
        for (const trace of [fixed, table]) {
          const end = trace.at(-1)!;
          expect(Math.hypot(end[0] - l.table.cx, end[1] - l.table.cy)).toBeCloseTo(0.6 * l.table.radius, 6);
        }
        expect(Math.hypot(fixed.at(-1)![0] - table.at(-1)![0], fixed.at(-1)![1] - table.at(-1)![1])).toBeLessThan(1e-6);
      }
    }
  });

  it('iki yarı çizimi: renkli iki parça neredeyse eşit boydadır, hızla orantılıdır ve kutusunda kalır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const spanOf = (patch: Partial<CoriolisParams>, color: string) => {
        const points = draw(l, patch).shapes.filter((shape) => shape.color === color && !shape.points.every(near(l))).flatMap((shape) => shape.points);
        return Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));
      };
      for (const omega of grid(CORIOLIS_OMEGA_RANGE)) {
        for (const v of [-0.8, 0.8]) {
          const [turn, grow] = [spanOf({ omega, v, r: 0.5 }, ORANGE), spanOf({ omega, v, r: 0.5 }, PINK)];
          expect(grow, `${width} ${omega} ${v}`).toBeCloseTo(omega * 0.8 * 0.3 * l.speed, 6);
          expect(turn / grow, `${width} ${omega} ${v}`).toBeGreaterThan(0.85);
          expect(turn / grow).toBeLessThan(1.15);
        }
      }
      for (const v of [-0.8, 0.8]) {
        for (const shape of draw(l, { r: 0.9, v, omega: 2.25 }).shapes) {
          expect(shape.left, `${width} ${v}`).toBeGreaterThanOrEqual(0);
          expect(shape.right).toBeLessThanOrEqual(l.width);
          expect(shape.top).toBeGreaterThanOrEqual(0);
          expect(shape.bottom).toBeLessThanOrEqual(l.height);
        }
      }
    }
  });

  it('yönler ekranda: v ters dönünce iki yarının renkli parçaları da ana çizimin Coriolis oku da sağa döner', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const v of [0.5, -0.5]) {
        const { params, q } = stateOf({ r: 0.8, v });
        const h = halvesOf(l, params);
        // Dönme yönü sola: dışa giderken parçalar sola (−), içe giderken sağa (+) bakar.
        const side = v > 0 ? -1 : 1;
        const pose = poseOf(params);
        const main = accelArrows(l, pose, { half: q.half as number, centripetal: q.centripetal as number, sign: Math.sign(v) });
        for (const [name, { from, to }] of Object.entries({ turned: h.turned, grown: h.grown, ana1: main.turning, ana2: main.growing })) {
          expect(Math.sign(to[0] - from[0]), `${width} ${v} ${name}`).toBe(side);
        }
        // Gösteri sonunda da ters çevrilince de blok tablanın üst yanındadır.
        expect(pose.at[1]).toBeGreaterThan(0.7);
        // Yeni çevresel hız (dışa: eski boy + büyüyen parça) dışa giderken eskisinden uzun, içe giderken kısadır.
        const after = h.rimBefore.from[0] - h.grown.to[0];
        expect(Math.sign(after - arrowLength(h.rimBefore)), `${width} ${v}`).toBe(-side);
        expect(after).toBeCloseTo(2 * (0.8 + v * 0.3) * l.speed, 6);
      }
    }
  });

  it.each(WIDTHS)('%i px: yazılar hiçbir durumda birbirine, bloğa ve oklara binmez; tuvalden taşmaz', (width) => {
    const l = layoutFor(width);
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    /** Okun gövdesindeki noktalar [px], 3 px arayla */
    const along = (from: readonly [number, number], to: readonly [number, number]) => {
      const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 3));
      return Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n] as const);
    };
    for (const guide of ['groove', 'free'] as const) {
      for (const omega of grid(CORIOLIS_OMEGA_RANGE)) {
        for (const v of grid(CORIOLIS_V_RANGE)) {
          for (const r of RS) {
            const scene = { ...stateOf({ r, v, omega, guide }), locked: false };
            const labels = sceneLabels(l, scene);
            const pose = poseOf(scene.params);
            const [bx, by] = [l.table.cx + pose.at[0] * l.table.radius, l.table.cy - pose.at[1] * l.table.radius];
            const scale = l.accel;
            const ink = guide === 'free' ? [] : [
              ...along([bx, by], [bx + pose.along[0] * 2 * omega * v * scale, by - pose.along[1] * 2 * omega * v * scale]),
              ...along([bx, by], [bx - pose.out[0] * omega ** 2 * r * scale, by + pose.out[1] * omega ** 2 * r * scale]),
            ];
            for (const [name, measure] of measures) {
              const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
              const where = `${name} ${guide} ω${omega} v${v} r${r}`;
              boxes.forEach(([id, box], i) => {
                if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
                const hit = (x: number, y: number): Box => ({ left: x - 2, right: x + 2, top: y - 2, bottom: y + 2 });
                if (ink.some(([x, y]) => overlaps(box, hit(x, y), 0))) failures.add(`${where}: ${id} ok üstünde`);
              });
            }
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken ok, iz ve değer çizilmez', () => {
    const l = layoutFor(332);
    const colored = (locked: boolean) => draw(l, { r: 0.8 }, locked).shapes.filter(({ color }) => [ORANGE, PINK, BLUE, GREEN].includes(color));
    expect(colored(true)).toEqual([]);
    expect(colored(false).length).toBeGreaterThan(6);
    const titles = (v: number) => draw(l, { v }).texts.map(({ text }) => text);
    expect(titles(0.5)).toEqual(expect.arrayContaining(['v döner', 'ωr büyür']));
    expect(titles(-0.5)).toEqual(expect.arrayContaining(['v döner', 'ωr küçülür']));
    expect(titles(0)).toEqual(expect.arrayContaining(['v = 0', 'ωr sabit']));
    expect(draw(l, {}, true).texts.map(({ text }) => text)).toEqual(['ω']);
    expect(draw(l, { r: 0.8 }).texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['Coriolis = 2,00\u202fm/s²', 'merkezcil = 3,20\u202fm/s²', '2ωv', 'ω²r']));
  });
});

describe('coriolis metinleri', () => {
  const values = (patch: Partial<CoriolisParams>, locked = false) => readoutRows(stateOf(patch).q, locked).map(({ value }) => value.replace('\u202f', ' '));

  it('tablo olukta ve serbest diskte kendi satırlarını yazar; kilitliyken hepsi gizlidir', () => {
    expect(values({ r: 0.8 })).toEqual(['2,00 m/s²', 'dönme yönünde', '3,20 m/s²', '0,40 N']);
    expect(values({ r: 0.8, v: -0.5 })).toEqual(['2,00 m/s²', 'dönmeye ters', '3,20 m/s²', '0,40 N']);
    expect(values({ v: 0 })).toEqual(['0,00 m/s²', 'yok', '0,80 m/s²', '0,00 N']);
    expect(values({ r: 0.8, guide: 'free' })).toEqual(['0,00 N', '0,00 m/s²', '0,50 m/s', '1,68 m/s']);
    expect(new Set(values({}, true))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken ivme ve kuvvet söylenmez', () => {
    const say = (patch: Partial<CoriolisParams>, locked = false) => summaryText(stateOf(patch).params, stateOf(patch).q, locked).replaceAll('\u202f', ' ');
    expect(say({})).toBe('Uzaklık 0,20 m, açısal hız 2,00 rad/s, kütle 0,2 kg; blok merkez doğrusunda 0,5 m/s ile dışa gidiyor: Coriolis ivmesi 2,00 m/s² dönme yönünde, merkezcil ivme 0,80 m/s², yan kuvvet 0,40 N.');
    for (const patch of [{ r: 0.3 }, { v: 0.6 }, { v: -0.5 }, { v: 0 }, { omega: 1 }, { mass: 0.3 }, { guide: 'free' }] as const) expect(say(patch)).not.toBe(say({}));
    expect(say({}, true)).not.toMatch(/ivme|kuvvet/);
    const { params, q } = stateOf({ r: 0.8 });
    expect(stageLabel(params, q, true)).not.toMatch(/\d|yana|merkezcil/);
    expect(stageLabel(params, q, false)).toContain('Coriolis oku yana, dönme yönünde');
    expect(observerLines(stateOf({ guide: 'free', v: 0 }).q).map(({ text }) => text)).toEqual(['yerden: duruyor', 'tabladan: çember']);
    expect(bandLines(stateOf({ guide: 'free' }).q)).toHaveLength(1);
  });
});
