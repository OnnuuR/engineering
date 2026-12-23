import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/instantcenter/geometry';
import { labelBox } from '@/components/sims/instantcenter/labels';
import { LEGEND, drawScene, sceneLabels } from '@/components/sims/instantcenter/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/instantcenter/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { instantcenterSim, parseInstantcenterParams, type InstantcenterParams } from '@/lib/sim/instantcenter.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.instantcenter!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 584, 840];
const [WHITE, MUTED, ORANGE, PINK] = ['#e8edf7', '#a3b0cb', '#ff9d4d', '#f472b6'] as const;
const THEME: Theme = {
  text: WHITE, muted: MUTED, border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: ORANGE, elevation: '#5fd38d', loss: '#8e9bb5', mark: PINK, warn: '#fbbf24', bad: '#ff7b7b',
};
type Patch = Partial<InstantcenterParams>;
const stateOf = (patch: Patch = {}) => {
  const params = parseInstantcenterParams({ omega: 10, v: 5, phi: 90, ...patch });
  return { params, q: instantcenterSim.solve({ ...params }) };
};
const draw = (l: Layout, patch: Patch = {}, { locked = false, marked = true } = {}) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { ...stateOf(patch), locked, marked }, THEME);
  return recording;
};
const squash = (text: string) => text.replaceAll('\u202f', ' ');

type P = readonly [number, number];
const minus = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
const cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0];
const size = (a: P) => Math.hypot(a[0], a[1]);
const middle = ({ points: [a, b] }: DrawnShape): P => [(a![0] + b![0]) / 2, (a![1] + b![1]) / 2];
const near = (a: P, b: P, eps = 1e-6) => size(minus(a, b)) < eps;

/** Çemberdeki yer ve yere göre hız, ürün kodundan bağımsız; açı tepeden, saat yönünde [m, m/s]. */
const rim = (phi: number, radius = 0.5): P => [radius * Math.sin((phi * Math.PI) / 180), radius * Math.cos((phi * Math.PI) / 180)];
const velocity = ([x, y]: P, { omega, v }: InstantcenterParams): P => [v + omega * y, -omega * x];
/** Noktanın 1/50 s'lik pozda aldığı yol [m]: yerin küçük adımlarla toplamı */
const travelled = (phi: number, { omega, v }: InstantcenterParams, radius = 0.5) => {
  const at = (t: number): P => {
    const [x, y] = rim(phi + (omega * t * 180) / Math.PI, radius);
    return [x + v * t, y];
  };
  return Array.from({ length: 400 }, (_, i) => size(minus(at(-0.01 + i * 5e-5 + 5e-5), at(-0.01 + i * 5e-5)))).reduce((a, b) => a + b);
};

/**
 * Çizilen teker: çemberin anları, tellerin anları (`frames[an][tel]`: göbek yanı ve uç) ve tel uçlarının izleri.
 * Göbeğin yeri ve yarıçap çizilen çemberden okunur.
 */
function wheelIn(shapes: readonly DrawnShape[]) {
  const strokes = shapes.filter(({ kind }) => kind === 'stroke');
  const rims = strokes.filter(({ color, lineWidth, points }) => color === MUTED && lineWidth >= 3 && points.length === 2);
  const spokes = strokes.filter(({ color, lineWidth, points }) => color === WHITE && lineWidth < 5 && points.length === 2);
  const tracks = strokes.filter(({ color, lineWidth }) => color === WHITE && lineWidth > 5);
  const frames = Array.from({ length: spokes.length / 16 }, (_, k) => spokes.slice(16 * k, 16 * k + 16).map(({ points }) => points as unknown as [P, P]));
  const centers = rims.map(middle);
  const hub: P = [centers.reduce((sum, [x]) => sum + x, 0) / rims.length, centers.reduce((sum, [, y]) => sum + y, 0) / rims.length];
  const radius = (rims[0]!.points[1]![0] - rims[0]!.points[0]![0] + rims[0]!.lineWidth) / 2;
  return { rims, spokes, frames, tracks, hub, radius, onScreen: ([x, y]: P): P => [hub[0] + 2 * radius * x, hub[1] - 2 * radius * y] };
}
const pathLength = (points: readonly P[]) => points.slice(1).reduce((sum, at, k) => sum + size(minus(at, points[k]!)), 0);
/** Bir renkteki oklar, çizildikleri sırayla: gövdenin başı ve ucun sivri köşesi. */
function arrowsIn(shapes: readonly DrawnShape[], color: string): Array<{ from: P; to: P }> {
  return shapes.flatMap((shape, i) => {
    if (shape.kind !== 'fill' || shape.color !== color || shape.points.length !== 3) return [];
    const [to, left, right] = shape.points as unknown as [P, P, P];
    const neck: P = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
    const shaft = shapes[i - 1];
    const from = shaft?.kind === 'stroke' && shaft.color === color && near(shaft.points.at(-1)!, neck) ? shaft.points[0]! : neck;
    return [{ from, to }];
  });
}
/** Hıza dik iki doğru (düşey çap ve P'den gelen), C'nin halkası ve dik açı işareti */
const pinkIn = (shapes: readonly DrawnShape[]) => {
  const strokes = shapes.filter(({ kind, color }) => kind === 'stroke' && color === PINK);
  return {
    normals: strokes.filter(({ lineWidth, points }) => lineWidth === 1.5 && points.length === 2).map(({ points }) => points as unknown as [P, P]),
    corner: strokes.find(({ points }) => points.length === 3)?.points as unknown as [P, P, P] | undefined,
    ring: strokes.find(({ lineWidth, points }) => lineWidth === 2.5 && points.length === 2),
  };
};

const STATES: InstantcenterParams[] = [
  { omega: 10, v: 5, phi: 90 },
  { omega: 10, v: 3, phi: 90 },
  { omega: 5, v: 5, phi: 60 },
  { omega: 0, v: 5, phi: 90 },
  { omega: 16, v: 6, phi: 45 },
  { omega: 16, v: 1, phi: 225 },
  { omega: 9, v: 5.5, phi: 300 },
  { omega: 1, v: 6, phi: 270 },
];

describe('instantcenter fotoğrafı', () => {
  it('bulanıklık yoldur: her telin ucu ve izi, o noktanın pozda aldığı yol kadardır; hızlı uç daha soluktur, duran uç net', () => {
    for (const width of [260, 330, 840]) {
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { spokes, frames, rims, tracks, hub, radius } = wheelIn(draw(layoutFor(width), state).shapes);
        expect([frames.length, frames.at(-1)!.length, rims.length, tracks.length], where).toEqual([45, 16, 23, 16]);
        tracks.forEach((track, i) => {
          const tips = frames.map((spokesAt) => spokesAt[i]![1]);
          // Pozun ortası: telin o anki açısından noktanın alması gereken yol
          const at: P = [tips[22]![0] - hub[0], hub[1] - tips[22]![1]];
          const expected = travelled((Math.atan2(at[0], at[1]) * 180) / Math.PI, state);
          expect(Math.abs(pathLength(tips) / (2 * radius) - expected), `${where} tel ${i}`).toBeLessThan(5e-4);
          expect(Math.abs(pathLength(track.points) / (2 * radius) - expected), `${where} iz ${i}`).toBeLessThan(5e-4);
          expect(near(track.points[0]!, tips[0]!) && near(track.points.at(-1)!, tips.at(-1)!), where).toBe(true);
          // Uç, izinin bir yerinde boyunun yola oranı kadar süre durur: opaklığı da o sürededir.
          expect(1 - 0.05 ** Math.min(1, track.lineWidth / pathLength(track.points)), where).toBeCloseTo(track.alpha, 9);
        });
        // Üst üste binen anlar eşit pay taşır; pozda duran parça neredeyse opaktır.
        for (const layer of [spokes, rims]) {
          expect(new Set(layer.map(({ alpha }) => alpha)).size, where).toBe(1);
          expect(1 - (1 - layer[0]!.alpha) ** (layer === spokes ? 45 : 23), where).toBeCloseTo(0.95, 9);
        }
        // İki an arasındaki boşluk telin kalınlığını aşmaz: yelpaze çizgi çizgi görünmez.
        const steps = frames.slice(1).flatMap((spokesAt, k) => spokesAt.map(([, tip], i) => size(minus(tip, frames[k]![i]![1]))));
        expect(Math.max(...steps), where).toBeLessThan(spokes[0]!.lineWidth);
      }
    }
  });

  it('ana etki: yuvarlanmada telefonda en uzun iz (tepede) en az 40, yere değenin yanındaki en çok 2 px; kilitli tekerde bütün izler eşittir', () => {
    const tracks = (width: number, patch: Patch) => {
      const { tracks: drawn, hub, radius } = wheelIn(draw(layoutFor(width), patch).shapes);
      return drawn.map(({ points, alpha }) => ({ height: (hub[1] - (points[5]![1] + points[6]![1]) / 2) / radius, length: pathLength(points), alpha }));
    };
    const rolling = tracks(330, {});
    expect(2 * wheelIn(draw(layoutFor(330)).shapes).radius).toBeGreaterThanOrEqual(200);
    // Alttan üste: iz uzar ve solar.
    const sorted = [...rolling].sort((a, b) => a.height - b.height);
    expect(sorted.at(-1)!.length).toBeGreaterThanOrEqual(40);
    expect(sorted[0]!.length).toBeLessThanOrEqual(2);
    expect(sorted.every(({ length, alpha }, i) => i === 0 || (length > sorted[i - 1]!.length - 1e-6 && alpha <= sorted[i - 1]!.alpha + 1e-9))).toBe(true);
    expect(sorted[0]!.alpha / sorted.at(-1)!.alpha).toBeGreaterThan(2);
    const locked = tracks(330, { omega: 0 }).map(({ length }) => length);
    expect(Math.max(...locked) - Math.min(...locked)).toBeLessThan(1e-6);
    const small = tracks(260, {}).map(({ length }) => length);
    expect(Math.min(...small)).toBeLessThanOrEqual(2);
    expect(Math.max(...small)).toBeGreaterThanOrEqual(30);
  });

  it('net tel yavaş tel demek değildir: tel kendi boyunca kaydığı yerde, çapı GC olan çemberde yayılmaz; süratini ucunun izi söyler', () => {
    /** Çizilen her tel: tepeden açısı, göbekten 0,04-0,50 m arasında santim santim yana yayılması ve ucunun izi [px] */
    const fansOf = (width: number, patch: Patch) => {
      const { frames, tracks, spokes, hub } = wheelIn(draw(layoutFor(width), patch).shapes);
      return tracks.map(({ points }, i) => {
        const [inner, tip] = frames[22]![i]!; // pozun ortası
        const along = minus(tip, inner);
        const spread = Array.from({ length: 47 }, (_, k) => {
          const sides = frames.map((at) => {
            const [a, b] = at[i]!;
            return cross(along, minus([a[0] + (k / 46) * (b[0] - a[0]), a[1] + (k / 46) * (b[1] - a[1])], inner)) / size(along);
          });
          return Math.max(...sides) - Math.min(...sides);
        });
        const mean = spread.reduce((a, b) => a + b) / spread.length;
        return { angle: Math.atan2(tip[0] - hub[0], hub[1] - tip[1]), spread, mean, trail: pathLength(points), thickness: spokes[0]!.lineWidth };
      });
    };
    for (const width of [260, 330, 840]) {
      let necks = 0;
      for (const state of STATES.filter(({ omega }) => omega > 0)) {
        for (const { angle, spread } of fansOf(width, state)) {
          // Hızın tele dik bileşeni v·cos φ + ω·ρ'dur: çapı GC (boyu v/ω) olan çemberin üstünde sıfırdır.
          const expected = (-state.v / state.omega) * Math.cos(angle);
          if (expected < 0.05 || expected > 0.49) continue;
          necks += 1;
          const neck = 0.04 + 0.01 * spread.indexOf(Math.min(...spread));
          expect(Math.abs(neck - expected), `${width} ${JSON.stringify(state)} ${angle}`).toBeLessThan(0.01);
        }
      }
      expect(necks).toBeGreaterThan(30);
      // Kilitli teker: yalnızca iki yatay tel kalınlığından az yayılır; uçlarının izi öbürlerininki kadar uzundur.
      const locked = fansOf(width, { omega: 0 });
      const sharp = locked.filter(({ spread, thickness }) => Math.max(...spread) < thickness);
      expect(sharp.map(({ angle }) => Math.round((angle * 180) / Math.PI)).sort((a, b) => a - b), `${width}`).toEqual([-85, 95]);
      expect(Math.min(...sharp.map(({ trail }) => trail))).toBeCloseTo(Math.max(...locked.map(({ trail }) => trail)), 6);
      // Frende kayma: en net telin ucu, en yavaş ucun neredeyse iki katı yol alır; en yavaş uç değme noktasının yanındadır.
      const skid = fansOf(width, { omega: 5 });
      const [sharpest, slowest] = [skid.reduce((a, b) => (b.mean < a.mean ? b : a)), skid.reduce((a, b) => (b.trail < a.trail ? b : a))];
      expect(Math.round((Math.abs(slowest.angle) * 180) / Math.PI), `${width}`).toBe(175);
      expect(sharpest.trail / slowest.trail, `${width}`).toBeGreaterThan(1.9);
      expect(slowest.mean / sharpest.mean, `${width}`).toBeGreaterThan(4);
    }
  });

  it('hız okları kendi noktalarından çıkar, yönleri ve boyları yere göre hızdır: 10 m/s tekerin yarıçapı kadar', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of [...STATES, { omega: 13, v: 6, phi: 195 }]) {
        const { shapes } = draw(l, state);
        const { onScreen, radius } = wheelIn(shapes);
        const expected = [[0, 0.5], [0, 0], [0, -0.5], rim(state.phi)].flatMap((at) => {
          const from = onScreen(at as P);
          const [vx, vy] = velocity(at as P, state);
          return size([vx, vy]) * (radius / 10) < 0.5 ? [] : [{ from, to: [from[0] + (vx * radius) / 10, from[1] - (vy * radius) / 10] as P }];
        });
        const drawn = arrowsIn(shapes, ORANGE);
        expect(drawn.length, `${width} ${JSON.stringify(state)}`).toBe(expected.length);
        drawn.forEach((arrow, i) => {
          expect(near(arrow.from, expected[i]!.from), `${width} ${JSON.stringify(state)} ok ${i} başı`).toBe(true);
          expect(near(arrow.to, expected[i]!.to), `${width} ${JSON.stringify(state)} ok ${i} ucu`).toBe(true);
        });
      }
    }
    // Sözle: yuvarlanmada üst sağa, P (önde) sağa ve aşağı; patinajda alt sola; değme noktası durunca oku yoktur.
    const ways = (patch: Patch) => arrowsIn(draw(layoutFor(330), patch).shapes, ORANGE).map(({ from, to }) => [Math.sign(Math.round(to[0] - from[0])), Math.sign(Math.round(from[1] - to[1]))].map((s) => s + 0));
    expect(ways({})).toEqual([[1, 0], [1, 0], [1, -1]]);
    expect(ways({ v: 3 })).toEqual([[1, 0], [1, 0], [-1, 0], [1, -1]]);
    expect(ways({ omega: 0 })).toEqual([[1, 0], [1, 0], [1, 0], [1, 0]]);
  });

  it('hıza dik doğrular C’de kesişir ve halka oradadır; C çizimin altındaysa aşağı ok, teker dönmüyorsa paralel iki doğru', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of [...STATES, { omega: 8, v: 5, phi: 165 }, { omega: 16, v: 2, phi: 330 }]) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes, texts } = draw(l, state);
        const { onScreen, radius } = wheelIn(shapes);
        const { normals, ring, corner } = pinkIn(shapes);
        expect(normals, where).toHaveLength(2);
        const [vertical, ray] = normals as [[P, P], [P, P]];
        const p = onScreen(rim(state.phi));
        expect(near(vertical[0], onScreen([0, 0.5])) && near(ray[0], p), where).toBe(true);
        const [down, along] = [minus(vertical[1], vertical[0]), minus(ray[1], ray[0])];
        const [vx, vy] = velocity(rim(state.phi), state);
        expect(Math.abs(dot(along, [vx, -vy])) / (size(along) * size([vx, vy])), `${where}: P’deki doğru hıza dik`).toBeLessThan(1e-9);
        expect(down[0], where).toBeCloseTo(0, 9);
        // Dik açı işareti P'de, bir kenarı doğrunun, öbürü okun üstünde; ikisinden biri kısaysa yoktur.
        const arrow: P = [(vx * radius) / 10, (-vy * radius) / 10];
        if (corner) {
          const [a, , b] = [minus(corner[0], p), corner[1], minus(corner[2], p)];
          expect(dot(a, along) / (size(a) * size(along)), where).toBeCloseTo(1, 9);
          expect(dot(b, arrow) / (size(b) * size(arrow)), where).toBeCloseTo(1, 9);
        } else expect(Math.min(size(along), size(arrow)), where).toBeLessThan(24);

        const letters = texts.filter(({ text }) => text === 'C');
        const heads = arrowsIn(shapes, PINK);
        if (state.omega === 0) {
          expect(cross(down, along), where).toBeCloseTo(0, 9);
          expect([ring, heads.length, letters.length], where).toEqual([undefined, 0, 0]);
          continue;
        }
        const c = onScreen([0, -state.v / state.omega]);
        // İki doğrunun (uzatılmış) kesişimi C'dir.
        const share = cross(minus(p, vertical[0]), along) / cross(down, along);
        expect(near([vertical[0][0] + share * down[0], vertical[0][1] + share * down[1]], c, 1e-4), `${where}: kesişim`).toBe(true);
        expect(letters, where).toHaveLength(1);
        if (ring) {
          expect(near(middle(ring), c), `${where}: halka`).toBe(true);
          expect(near(ray[1], c), where).toBe(true);
          expect(heads, where).toEqual([]);
        } else {
          expect(c[1], where).toBeGreaterThan(l.floor - 6);
          expect(heads, where).toHaveLength(1);
          expect(heads[0]!.to[1] - heads[0]!.from[1], `${where}: ok aşağı bakar`).toBeGreaterThan(10);
          expect([heads[0]!.from[0], heads[0]!.to[0]].every((x) => Math.abs(x - c[0]) < 1e-6), where).toBe(true);
        }
      }
    }
  });

  it('dönme oku tellerin döndüğü yöne, saat yönüne bakar; teker dönmüyorsa yoktur', () => {
    for (const width of WIDTHS) {
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes, texts } = draw(layoutFor(width), state);
        const { frames, rims, hub, radius } = wheelIn(shapes);
        const [arrow, ...more] = arrowsIn(shapes, MUTED);
        expect([more.length, texts.filter(({ text, color }) => text === 'ω' && color === MUTED).length], where).toEqual([0, state.omega === 0 ? 0 : 1]);
        if (state.omega === 0) {
          expect(arrow, where).toBeUndefined();
          continue;
        }
        // Ekranda y aşağıdır: göbekten bakışta artan açı saat yönüdür. Yay tellerin kendisiyle aynı yöne döner.
        const turn = (around: P, from: P, to: P) => Math.sign(cross(minus(from, around), minus(to, around)));
        const spoke = turn([0, 0], minus(...frames[0]![0]!), minus(...frames.at(-1)![0]!)) as number;
        expect([turn(hub, arrow!.from, arrow!.to), spoke], where).toEqual([1, 1]);
        // Çemberin izinin dışında kalır.
        const reach = Math.max(...rims.map((rim) => hub[0] - rim.left)) + 2;
        expect(size(minus(arrow!.to, hub)), where).toBeGreaterThan(Math.min(reach, 1.13 * radius));
      }
    }
  });

  it('kesikli doğru düşey çaptaki okların uçlarından ve C’den geçer; P noktası çemberde, seçilen açıdadır', () => {
    for (const width of [330, 840]) {
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes } = draw(layoutFor(width), state);
        const { onScreen, radius } = wheelIn(shapes);
        const [line] = shapes.filter(({ dash, kind }) => kind === 'stroke' && dash.length > 0);
        const [from, to] = line!.points as unknown as [P, P];
        const tip = (y: number): P => [onScreen([0, y])[0] + (velocity([0, y], state)[0] * radius) / 10, onScreen([0, y])[1]];
        expect(near(from, tip(0.5)), where).toBe(true);
        for (const at of [tip(0), tip(-0.5), ...(state.omega > 0 ? [onScreen([0, -state.v / state.omega])] : [])]) {
          expect(Math.abs(cross(minus(to, from), minus(at, from))) / size(minus(to, from)), where).toBeLessThan(1e-6);
        }
        for (const marked of [true, false]) {
          const dots = draw(layoutFor(width), state, { marked }).shapes.filter(({ kind, color, points }) => kind === 'fill' && color === ORANGE && points.length === 2);
          const biggest = dots.reduce((a, b) => (b.right - b.left > a.right - a.left ? b : a));
          expect(near(middle(biggest), onScreen(rim(state.phi))), `${where} ${marked}`).toBe(true);
        }
      }
    }
  });

  it('tuvaldeki sayılar tablodakidir ve kendi rengindedir: süratler turuncu, C pembe, durum beyaz', () => {
    for (const state of STATES) {
      const { q } = stateOf(state);
      const { texts } = draw(layoutFor(330), state);
      const [top, hub, p, bottom] = readoutRows(q, false);
      const orange = [`üst ${top!.speed}`, `göbek ${hub!.speed}`, `P ${p!.speed}`, `alt ${bottom!.speed.replace(', geriye', ' ←').replace(', ileri', ' →')}`];
      const of = (color: string) => texts.filter((text) => text.color === color).map(({ text }) => text);
      expect(of(ORANGE)).toEqual([...orange, 'P']);
      expect(of(PINK)).toEqual([state.omega === 0 ? 'C yok: teker dönmüyor' : `C: göbeğin ${hub!.distance} altında`, ...(state.omega === 0 ? [] : ['C'])]);
      expect(of(WHITE)).toHaveLength(2);
      expect(of(WHITE)[1]).toBe('G');
      expect(of(MUTED)).toEqual(state.omega === 0 ? [] : ['ω']);
    }
    const regime = (patch: Patch) => draw(layoutFor(330), patch).texts[0]!.text;
    expect([regime({}), regime({ v: 3 }), regime({ omega: 5 }), regime({ omega: 0 })]).toEqual(['kaymadan yuvarlanma', 'patinaj', 'frende kayma', 'kilitli teker']);
  });

  it('kilitliyken tek anlık, bulanıksız teker vardır: ne renk, ne yazı, ne işaret; işaretler gizliyken fotoğraf ve P kalır', () => {
    for (const patch of [{}, { omega: 0 }, { omega: 10, v: 3 }]) {
      const { shapes, texts } = draw(layoutFor(330), patch, { locked: true });
      const { frames, spokes, rims, tracks } = wheelIn(shapes);
      expect([frames.length, rims.length, tracks.length, texts.length]).toEqual([1, 1, 0, 0]);
      expect(new Set([...spokes, ...rims].map(({ alpha }) => alpha))).toEqual(new Set([1]));
      expect(shapes.filter(({ color }) => [ORANGE, PINK].includes(color as never) || color.startsWith('rgb(255 157 77'))).toEqual([]);
      // Bütün tellerin boyu eşittir: hiçbiri öbüründen kısa ya da bulanık değildir.
      const lengths = frames[0]!.map((spoke) => pathLength(spoke));
      expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThan(1e-6);

      const bare = draw(layoutFor(330), patch, { marked: false });
      expect(wheelIn(bare.shapes).frames).toHaveLength(45);
      expect(bare.shapes.filter(({ color }) => color === PINK || color.startsWith('rgb(255 157 77'))).toEqual([]);
      expect(bare.shapes.filter(({ color }) => color === ORANGE)).toHaveLength(1);
      expect(bare.texts.map(({ text }) => text).filter((text) => /C|G|ω/.test(text))).toEqual([]);
      expect(arrowsIn(bare.shapes, MUTED)).toEqual([]);
      expect(bare.texts.map(({ text }) => text)).toContain('P');
    }
  });

  it.each(WIDTHS)('%i px: yazılar hiçbir durumda birbirine, oklara ve doğrulara binmez; harfler kendi noktasının yanındadır, hiçbir şey taşmaz', (width) => {
    const l = layoutFor(width);
    const failures = new Set<string>();
    const { onScreen, radius } = wheelIn(draw(l).shapes);
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    const along = (from: P, to: P): P[] => {
      const n = Math.max(1, Math.ceil(size(minus(to, from)) / 4));
      return Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]);
    };
    for (let omega = 0; omega <= 16; omega++) {
      for (const v of [1, 2, 3, 4.5, 6]) {
        for (let phi = 0; phi <= 360; phi += 15) {
          const state = { omega, v, phi };
          const labels = sceneLabels(l, { ...stateOf(state), locked: false, marked: true });
          const arrow = (at: P) => {
            const [from, [vx, vy]] = [onScreen(at), velocity(at, state)];
            return along(from, [from[0] + (vx * radius) / 10, from[1] - (vy * radius) / 10]);
          };
          const p = onScreen(rim(phi));
          const c: P | null = omega === 0 ? null : onScreen([0, -v / omega]);
          const share = c && c[1] > l.floor ? (l.floor - p[1]) / (c[1] - p[1]) : 1;
          const ray = along(p, c ? [p[0] + (c[0] - p[0]) * share, p[1] + (c[1] - p[1]) * share] : [p[0], l.floor]);
          const arc = omega === 0 ? [] : Array.from({ length: 15 }, (_, i) => onScreen(rim(222 + 2 * i, 0.575)));
          const ink = [...arc, ...arrow([0, 0.5]), ...arrow([0, 0]), ...arrow([0, -0.5]), ...arrow(rim(phi)), ...ray, ...along(onScreen([0, 0.5]), [onScreen([0, 0])[0], l.road])];
          const where = JSON.stringify(state);
          if (ink.some(([x, y]) => x < 1 || x > l.width - 1 || y < 1 || y > l.height - 1)) failures.add(`${where}: çizim taşıyor`);
          const letter = (id: string) => labels.find((label) => label.id === id);
          const from = (id: string, at: P) => size(minus([letter(id)!.x, letter(id)!.y], at));
          const hub = onScreen([0, 0]);
          if (from('G', hub) > 36 || (c && size(minus(c, hub)) > 6 && from('G', hub) >= from('G', c))) failures.add(`${where}: G göbeğin yanında değil`);
          const apart = c && c[1] <= l.floor - 6 && size(minus(c, p)) > 8 ? c : null;
          if (from('P', p) > 36 || (apart && from('P', p) >= from('P', apart))) failures.add(`${where}: P uzakta`);
          if (c && c[1] <= l.floor - 6 && (from('C', c) > 36 || from('C', c) >= from('C', hub))) failures.add(`${where}: C uzakta`);
          if (apart && from('C', apart) >= from('C', p)) failures.add(`${where}: C’nin harfi P’ye daha yakın`);
          for (const [name, measure] of measures) {
            const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
            boxes.forEach(([id, box], i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${name} ${where}: ${id} taşıyor`);
              for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${name} ${where}: ${id} ile ${other}`);
              const hit = ([x, y]: P): Box => ({ left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 });
              if (ink.some((at) => overlaps(box, hit(at), 0))) failures.add(`${name} ${where}: ${id} çizimin üstünde`);
            });
          }
        }
      }
    }
    expect([...failures].slice(0, 12), `${failures.size} ihlal`).toEqual([]);
  });

  it('en uç durumlarda çizilen hiçbir şey tuvalden taşmaz (yol çizgisi dışında)', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const [omega, v] of [[16, 6], [16, 1], [1, 6], [0, 6]] as const) {
        for (let phi = 0; phi < 360; phi += 15) {
          const out = draw(l, { omega, v, phi }).shapes.filter(
            ({ left, right, top, bottom, color, kind }) => !(kind === 'stroke' && top >= l.road && (color === MUTED || color.startsWith('rgb(163 176 203'))) && (left < 0 || right > l.width || top < 0 || bottom > l.height),
          );
          expect(out.length, `${width} ${omega} ${v} ${phi}`).toBe(0);
        }
      }
    }
  });
});

describe('instantcenter metinleri', () => {
  it('tablo dört noktanın uzaklığını ve süratini yazar; değme noktasının yönü sözledir; kilitliyken hepsi gizlidir', () => {
    const rows = (patch: Patch, locked = false) => readoutRows(stateOf(patch).q, locked).map(({ label, distance, speed }) => [label, distance, speed].map(squash));
    expect(rows({})).toEqual([
      ['Üst', '1,00 m', '10,0 m/s'],
      ['Göbek G', '0,50 m', '5,0 m/s'],
      ['P', '0,71 m', '7,1 m/s'],
      ['Alt: değme noktası', '0,00 m', '0,0 m/s'],
    ]);
    expect(rows({ v: 3 }).map(([, , speed]) => speed)).toEqual(['8,0 m/s', '3,0 m/s', '5,8 m/s', '2,0 m/s, geriye']);
    expect(rows({ omega: 5 })[3]).toEqual(['Alt: değme noktası', '0,50 m', '2,5 m/s, ileri']);
    expect(rows({ omega: 0 })).toEqual([
      ['Üst', '—', '5,0 m/s'],
      ['Göbek G', '—', '5,0 m/s'],
      ['P', '—', '5,0 m/s'],
      ['Alt: değme noktası', '—', '5,0 m/s, ileri'],
    ]);
    expect(new Set(rows({}, true).flatMap(([, ...values]) => values))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; duran, dönmeyen ve çizimden taşan durumda da doğrudur; kilitliyken cevap söylenmez', () => {
    const say = (patch: Patch, locked = false) => {
      const { params, q } = stateOf(patch);
      return squash(summaryText(params, q, locked));
    };
    expect(say({})).toBe(
      'Göbek 5,0 m/s ile sağa gidiyor, teker saat yönünde 10 rad/s ile dönüyor. P önde, göbek yüksekliğinde. Durum: kaymadan yuvarlanma. Ani dönme merkezi göbeğin 0,50 m altında. P 7,1 m/s ile sağa ve aşağı gidiyor. Üst nokta 10,0 m/s ile sağa gidiyor. Değme noktası o an duruyor.',
    );
    expect(say({ phi: 180 })).toContain('P yere değen noktada. Durum: kaymadan yuvarlanma. Ani dönme merkezi göbeğin 0,50 m altında. P o an duruyor.');
    expect(say({ omega: 0 })).toBe(
      'Göbek 5,0 m/s ile sağa gidiyor, teker dönmüyor. P önde, göbek yüksekliğinde. Durum: kilitli teker. Ani dönme merkezi yok. P 5,0 m/s ile sağa gidiyor. Üst nokta 5,0 m/s ile sağa gidiyor. Değme noktası 5,0 m/s ile ileri kayıyor.',
    );
    expect(say({ v: 3, phi: 180 })).toContain('P 2,0 m/s ile sola gidiyor. Üst nokta 8,0 m/s ile sağa gidiyor. Değme noktası 2,0 m/s ile geriye kayıyor.');
    expect(say({ omega: 1, v: 6, phi: 270 })).toContain('Ani dönme merkezi göbeğin 6,00 m altında. P 6,0 m/s ile sağa ve yukarı gidiyor.');
    for (const patch of [{ omega: 11 }, { v: 5.5 }, { phi: 105 }]) expect(say(patch)).not.toBe(say({}));
    expect(say({}, true)).toBe('Göbek 5,0 m/s ile sağa gidiyor, teker saat yönünde 10 rad/s ile dönüyor. P önde, göbek yüksekliğinde.');

    // P'nin yönü sözle, noktanın kendi hızından
    for (let omega = 0; omega <= 16; omega += 2) {
      for (let phi = 0; phi < 360; phi += 15) {
        const [vx, vy] = velocity(rim(phi), { omega, v: 3, phi });
        const sentence = /P [\d,]+ m\/s ile ([\p{L} ]+) gidiyor|P o an duruyor/u.exec(say({ omega, v: 3, phi }))!;
        const words = [Math.abs(vx) < 0.05 ? '' : vx > 0 ? 'sağa' : 'sola', Math.abs(vy) < 0.05 ? '' : vy > 0 ? 'yukarı' : 'aşağı'].filter(Boolean);
        expect(sentence[1] ?? '', `${omega} ${phi}`).toBe(words.join(' ve '));
      }
    }
  });

  it('tuvalin adı her durumda çizileni söyler', () => {
    const label = (patch: Patch, locked = false, marked = true) => {
      const { params, q } = stateOf(patch);
      return squash(stageLabel(params, q, locked, marked));
    };
    const still = 'Yandan görünen telli bir teker düz yolda sağa gidiyor';
    const scene = `${still}, saat yönünde dönüyor.`;
    expect(label({}, true)).toBe(`${still}. Tellerin bulanıklığı, hız okları ve ani dönme merkezi tahminden sonra görünür.`);
    expect(label({})).toBe(`${scene} Durum: kaymadan yuvarlanma. En uzun iz tepedeki tel uçlarında. C: göbeğin 0,50 m altında. Hız okları C'ye çizilen doğrulara dik. Değerler tabloda.`);
    expect(label({ omega: 1, v: 6 })).toContain('Durum: frende kayma. En uzun iz tepedeki tel uçlarında. C: göbeğin 6,00 m altında.');
    expect(label({ omega: 0 })).toBe(`${still}. Durum: kilitli teker. Bütün tel uçlarının izi aynı uzunlukta. C yok: teker dönmüyor. Hız okları eşit ve paralel; onlara dik doğrular da birbirine paralel. Değerler tabloda.`);
    expect(label({}, false, false)).toBe(`${scene} Durum: kaymadan yuvarlanma. En uzun iz tepedeki tel uçlarında. C ve hız okları gizli. Değerler tabloda.`);
  });

  it('lejant sabitleri ve çizimin renklerini söyler', () => {
    expect(LEGEND.map(({ swatch, text }) => [swatch, squash(text)])).toEqual([
      ['photo', "Teller ve uçları: 1/50 s'lik pozda taradıkları yer (teker yarıçapı 0,50 m). Kendi boyunca kayan tel hızlı gitse de net görünür; süratini ucunun izi gösterir"],
      ['speed', 'Yere göre hız'],
      ['profile', 'Kesikli: düşey çaptaki okların uçları'],
      ['normal', 'Hıza dik doğru'],
      ['center', 'C: ani dönme merkezi'],
    ]);
    // Anahtarların rengi görünümün stilindedir; çizimdeki karşılıkları yukarıdaki testlerde (turuncu ok, pembe doğru ve halka).
    const css = readFileSync(new URL('../../src/components/sims/instantcenter/InstantcenterView.svelte', import.meta.url), 'utf8');
    const rule = (name: string) => new RegExp(`\\.swatch--${name} \\{([^}]*)\\}`).exec(css)![1]!;
    expect(['photo', 'speed', 'profile', 'normal', 'center'].map((name) => /var\((--[\w-]+)\)/.exec(rule(name))![1])).toEqual(['--text', '--c-dynamic', '--c-dynamic', '--c-mark', '--c-mark']);
  });
});
