import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/curvilinear/geometry';
import { labelBox } from '@/components/sims/curvilinear/labels';
import { LEGEND, drawScene, sceneLabels } from '@/components/sims/curvilinear/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/curvilinear/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { curvilinearSim, parseCurvilinearParams, type CurvilinearParams } from '@/lib/sim/curvilinear.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.curvilinear!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 584, 840];
const ORANGE = '#ff9d4d';
const BLUE = '#6aa8ff';
const GREEN = '#5fd38d';
const PINK = '#f472b6';
const WHITE = '#e8edf7';
const THEME: Theme = {
  text: WHITE, muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: BLUE, staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: ORANGE, elevation: GREEN, loss: '#8e9bb5', mark: PINK, warn: '#fbbf24', bad: '#ff7b7b',
};
const stateOf = (patch: Partial<CurvilinearParams> = {}) => {
  const params = parseCurvilinearParams({ s: 0, v: 15, at: 0, axes: 'polar', ...patch });
  return { params, q: curvilinearSim.solve({ ...params }) };
};
const draw = (l: Layout, patch: Partial<CurvilinearParams>, locked = false) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { ...stateOf(patch), locked }, THEME);
  return recording;
};

type P = readonly [number, number];
const minus = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];
/** Arabanın yeri ve gidiş yönü, ürün kodundan bağımsız [m]; ekranda y ters döner. */
const place = (s: number): P => (s <= 80 ? [s - 40, 0] : [40 + 40 * Math.sin((s - 80) / 40), 40 - 40 * Math.cos((s - 80) / 40)]);
const heading = (s: number): P => (s <= 80 ? [1, 0] : [Math.cos((s - 80) / 40), Math.sin((s - 80) / 40)]);
const onScreen = (l: Layout, [x, y]: P): P => [l.x0 + x * l.metre, l.y0 - y * l.metre];

/** Çizilen ok: ucu, tek beyaz üçgenin ilk köşesidir. Dünya eksenlerinde [m/s²]; ok yoksa null. */
function drawnArrow(l: Layout, shapes: readonly DrawnShape[], s: number): P | null {
  const heads = shapes.filter((shape) => shape.kind === 'fill' && shape.color === WHITE);
  if (heads.length === 0) return null;
  expect(heads).toHaveLength(1);
  const [dx, dy] = minus(heads[0]!.points[0]!, onScreen(l, place(s)));
  return [dx / l.accel, -dy / l.accel];
}
/** Bir renkteki gölge: arabadan çıkan kalın çizgi, dünya eksenlerinde [m/s²]. */
function drawnShadow(l: Layout, shapes: readonly DrawnShape[], color: string, s: number): P {
  const band = shapes.find((shape) => shape.kind === 'stroke' && shape.color === color && shape.lineWidth >= 7);
  if (!band) return [0, 0];
  const [from, to]: [P, P] = [band.points[0]!, band.points[1]!];
  const start = minus(from, onScreen(l, place(s)));
  expect(Math.hypot(...start)).toBeLessThan(1e-6);
  const [dx, dy] = minus(to, from);
  return [dx / l.accel, -dy / l.accel];
}
/** Göstergenin çubuğu: sıfır çizgisinden işaretli uzunluğu [m/s²]. */
function drawnBar(l: Layout, shapes: readonly DrawnShape[], color: string, kind: 'fillRect' | 'strokeRect'): number {
  const bar = shapes.find((shape) => shape.kind === kind && shape.color === color);
  if (!bar) return 0;
  const zero = Math.max(...shapes.filter((shape) => shape.kind === 'stroke' && shape.color === WHITE && shape.left === shape.right).map((shape) => shape.left));
  const reach = Math.abs(bar.right - zero) > Math.abs(bar.left - zero) ? bar.right - zero : bar.left - zero;
  expect(Math.min(Math.abs(bar.left - zero), Math.abs(bar.right - zero))).toBeLessThan(1e-6);
  return reach / l.accel;
}
const near = (a: P, b: P, eps = 1e-6) => Math.hypot(...minus(a, b)) < eps;

const STATES: Array<Pick<CurvilinearParams, 's' | 'v' | 'at'>> = [
  { s: 40, v: 15, at: 0 },
  { s: 10, v: 8, at: -4 },
  { s: 60, v: 16, at: 2.5 },
  { s: 82, v: 6, at: 0 },
  { s: 110, v: 15, at: 0 },
  { s: 110, v: 12, at: -4 },
  { s: 142, v: 16, at: 4 },
];

describe('curvilinear sahnesi', () => {
  it('tek ok ve üç gösterge aynı ölçektedir: ok "a" çubuğuyla, teğetsel gölge v̇ çubuğuyla eşit boydadır; r̈ çubuğu r’nin ikinci türevidir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const normal = state.s > 80 ? state.v ** 2 / 40 : 0;
        const { shapes } = draw(l, { ...state, axes: 'nt' });
        const arrow = drawnArrow(l, shapes, state.s) ?? ([0, 0] as const);
        expect(Math.hypot(...arrow), where).toBeCloseTo(Math.hypot(state.at, normal), 6);
        expect(drawnBar(l, shapes, WHITE, 'fillRect'), where).toBeCloseTo(Math.hypot(state.at, normal), 6);
        expect(drawnBar(l, shapes, ORANGE, 'fillRect'), where).toBeCloseTo(state.at, 6);
        expect(Math.hypot(...drawnShadow(l, shapes, ORANGE, state.s)), where).toBeCloseTo(Math.abs(state.at), 6);
        // r̈: uzaklığın merkezi farkla ikinci türevi
        const r = (t: number) => Math.hypot(...minus(place(state.s + state.v * t + (state.at * t * t) / 2), [0, 20]));
        const h = 1e-3;
        expect(drawnBar(l, shapes, GREEN, 'strokeRect'), where).toBeCloseTo((r(h) - 2 * r(0) + r(-h)) / (h * h), 3);
      }
    }
  });

  it('yönler: sabit süratle virajda ok tam virajın içine, frende içe ve geriye, gazda içe ve ileriye bakar; düz yolda sabit süratte ok yoktur', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const s of [82, 110, 142]) {
        const inward: P = [(40 - place(s)[0]) / 40, (40 - place(s)[1]) / 40];
        for (const at of [-4, 0, 4]) {
          const arrow = drawnArrow(l, draw(l, { s, v: 12, at }).shapes, s)!;
          expect(dot(arrow, inward), `${width} ${s} ${at}`).toBeCloseTo(3.6, 6);
          expect(dot(arrow, heading(s)), `${width} ${s} ${at}`).toBeCloseTo(at, 6);
        }
      }
      for (const s of [0, 40, 80]) expect(drawnArrow(l, draw(l, { s, at: 0 }).shapes, s)).toBeNull();
    }
  });

  it('iki takım aynı oku böler: gölgeler birbirine dik, toplamları ok; eksen değişince ok ve göstergeler kıpırdamaz', () => {
    const l = layoutFor(330);
    for (const { s, v, at } of STATES) {
      const [nt, polar] = (['nt', 'polar'] as const).map((axes) => draw(l, { s, v, at, axes }).shapes) as [DrawnShape[], DrawnShape[]];
      const arrow = drawnArrow(l, nt, s) ?? ([0, 0] as const);
      expect(drawnArrow(l, polar, s) ?? [0, 0]).toEqual(arrow);
      for (const [shapes, colors] of [[nt, [ORANGE, BLUE]], [polar, [GREEN, PINK]]] as const) {
        const [a, b] = colors.map((color) => drawnShadow(l, shapes, color, s)) as [P, P];
        expect(near([a[0] + b[0], a[1] + b[1]], arrow), `${s} ${v} ${at}`).toBe(true);
        expect(Math.abs(dot(a, b))).toBeLessThan(1e-9);
      }
      // Radyal gölge radar ile arabayı birleştiren doğru üstündedir.
      const sight = minus(place(s), [0, 20]);
      const radial = drawnShadow(l, polar, GREEN, s);
      expect(Math.abs(radial[0] * sight[1] - radial[1] * sight[0])).toBeLessThan(1e-6);
      const bars = (shapes: DrawnShape[]) => shapes.filter(({ kind, color }) => (kind === 'fillRect' || kind === 'strokeRect') && [ORANGE, GREEN, WHITE].includes(color)).map(({ left, right }) => [left, right]);
      expect(bars(nt)).toEqual(bars(polar));
    }
  });

  it('ana etki: gösteri sonunda ok yokken r̈ çubuğu telefonda en az 100, 320 px’te en az 60 pikseldir; ölçek durumla değişmez', () => {
    for (const [width, least] of [[330, 100], [260, 60]] as const) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, { s: 40 });
      expect(drawnBar(l, shapes, GREEN, 'strokeRect') * l.accel).toBeGreaterThanOrEqual(least);
      expect(drawnBar(l, shapes, WHITE, 'fillRect')).toBe(0);
      expect(texts.map(({ text }) => text)).toContain('a = 0');
      // Virajdaki 5,63 m/s²'lik ok
      expect(5.625 * l.accel).toBeGreaterThanOrEqual(width === 330 ? 55 : 38);
    }
  });

  it.each(WIDTHS)('%i px: yazılar hiçbir durumda birbirine, oklara, ışına ve arabaya binmez; hiçbir şey tuvalden taşmaz', (width) => {
    const l = layoutFor(width);
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    /** Doğru parçasındaki noktalar [px], 3 px arayla */
    const along = (from: P, to: P): P[] => {
      const n = Math.max(1, Math.ceil(Math.hypot(...minus(to, from)) / 3));
      return Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]);
    };
    const span = (min: number, max: number, step: number) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
    for (const s of span(0, 142, 2)) {
      const car = onScreen(l, place(s));
      const t = heading(s);
      const beam = along(onScreen(l, [0, 20]), car);
      for (const v of [6, 9, 12, 14, 16]) {
        const an = s > 80 ? (v * v) / 40 : 0;
        for (const at of [-4, -2, -0.5, 0, 0.5, 2, 4]) {
          const a: P = [at * t[0] - an * t[1], at * t[1] + an * t[0]];
          const arrow = along(car, [car[0] + a[0] * l.accel, car[1] - a[1] * l.accel]);
          for (const axes of ['nt', 'polar'] as const) {
            const scene = { ...stateOf({ s, v, at, axes }), locked: false };
            const labels = sceneLabels(l, scene);
            // Eğrilik yarıçapının harfi yalnızca normal gölge merkeze dayanınca düşebilir.
            const bent = axes === 'nt' && s > 80;
            if (bent && an * l.accel < 0.75 * 40 * l.metre && !labels.some(({ id }) => id === 'rho')) failures.add(`s${s} v${v} at${at}: ρ yok`);
            const middle = bent ? onScreen(l, [40, 40]) : null;
            const out = minus(place(s), [0, 20]);
            const units: P[] = axes === 'nt' ? [t, [-t[1], t[0]]] : [out, [-out[1], out[0]] as P].map(([x, y]) => [x / Math.hypot(...out), y / Math.hypot(...out)]);
            const shadows = units.flatMap((unit) => along(car, [car[0] + unit[0] * dot(a, unit) * l.accel, car[1] - unit[1] * dot(a, unit) * l.accel]));
            const ink = [...beam, ...arrow, ...shadows];
            for (const [name, measure] of measures) {
              const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
              const where = `${name} ${axes} s${s} v${v} at${at}`;
              boxes.forEach(([id, box], i) => {
                if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
                const hit = (x: number, y: number): Box => ({ left: x - 1, right: x + 1, top: y - 1, bottom: y + 1 });
                if (ink.some(([x, y]) => overlaps(box, hit(x, y), 0))) failures.add(`${where}: ${id} çizimin üstünde`);
                if (middle && overlaps(box, { left: middle[0] - 3, right: middle[0] + 3, top: middle[1] - 3, bottom: middle[1] + 3 }, 0)) failures.add(`${where}: ${id} eğrilik merkezinin üstünde`);
                if (overlaps(box, { left: car[0] - 5, right: car[0] + 5, top: car[1] - 5, bottom: car[1] + 5 }, 0)) failures.add(`${where}: ${id} arabanın üstünde`);
              });
            }
          }
        }
      }
      for (const [v, at] of [[16, 4], [16, -4], [6, 4], [6, -4]] as const) {
        for (const axes of ['nt', 'polar'] as const) {
          for (const shape of draw(l, { s, v, at, axes }).shapes) {
            // Yol bilerek tuvalin kenarlarından girip çıkar.
            if (shape.lineWidth >= 1.5 && shape.points.length > 30) continue;
            if (shape.left < 0 || shape.right > l.width || shape.top < 0 || shape.bottom > l.height) failures.add(`s${s} v${v} at${at} ${axes}: ${shape.color} ${shape.kind} taşıyor`);
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken ok, eksen, çubuk ve değer çizilmez; göstergeler boş durur', () => {
    const l = layoutFor(330);
    const { texts } = draw(l, { s: 40 }, true);
    // Oku olan durumda da: ne ok ne gölge ne eksenin ucu; yeşil yalnızca radarın kendisi ve ışınıdır.
    for (const patch of [{ s: 40 }, { s: 110, v: 12, at: -4 }, { s: 110, v: 12, at: -4, axes: 'nt' }] as const) {
      const cue = (locked: boolean) =>
        draw(l, patch, locked).shapes.filter(
          ({ color, kind, lineWidth }) =>
            [ORANGE, BLUE, PINK].includes(color) ||
            (kind === 'fill' && [WHITE, THEME.muted].includes(color)) ||
            (kind === 'fillRect' && color === WHITE) ||
            kind === 'strokeRect' ||
            (color === GREEN && lineWidth >= 7),
        );
      expect(cue(true), JSON.stringify(patch)).toEqual([]);
      expect(cue(false).length, JSON.stringify(patch)).toBeGreaterThan(2);
    }
    expect(texts.map(({ text }) => text)).toEqual(['sürat göstergesi: v̇', 'radar: r̈', 'arabanın ivmesi: a', '−5', '0', '5', '10', 'radar']);
    const open = draw(l, { s: 40 }).texts.map(({ text }) => text.replace('\u202f', ' '));
    expect(open).toEqual(expect.arrayContaining(['11,25 m/s²', '0,00 m/s²', 'r = 20,0 m', 'radyal = 0,00 m/s²', 'enine = 0,00 m/s²', 'r', 'θ', 'a = 0']));
    const curve = draw(l, { s: 110, axes: 'nt' }).texts.map(({ text }) => text.replace('\u202f', ' '));
    expect(curve).toEqual(expect.arrayContaining(['teğetsel = 0,00 m/s²', 'normal = 5,63 m/s²', 't', 'n', 'ρ']));
    expect(curve).not.toContain('a = 0');
  });

  it('okun parçaları tuvalde kendi adlarıyla yazılır: virajda 15 m/s ile radyal −4,36, enine 3,55 m/s²', () => {
    // Elle: a = 15²/40 = 5,625 m/s², virajın içine; radardan arabaya bakan doğrultudaki payı −4,36, ona dik payı 3,55.
    const { texts } = draw(layoutFor(330), { s: 110, v: 15, at: 0, axes: 'polar' });
    expect(texts.map(({ text }) => text.replace('\u202f', ' '))).toEqual(expect.arrayContaining(['radyal = −4,36 m/s²', 'enine = 3,55 m/s²']));
  });
});

describe('curvilinear metinleri', () => {
  const squash = (text: string) => text.replaceAll('\u202f', ' ');

  it('tablo iki takımı ve toplamı yazar; kilitliyken hepsi gizlidir', () => {
    const rows = (patch: Partial<CurvilinearParams>, locked = false) => readoutRows(stateOf(patch).q, locked);
    expect(rows({ s: 110 }).map(({ label, symbol, value }) => `${label} ${symbol.base}${symbol.sub ? `_${symbol.sub}` : ''}${symbol.rest ?? ''}: ${squash(value)}`)).toEqual([
      'Teğetsel ivme a_t = v̇: 0,00 m/s²',
      'Normal ivme a_n = v²/ρ: 5,63 m/s²',
      'Uzaklığın ikinci türevi r̈: −2,37 m/s²',
      'Eksenlerin dönmesi r·ω²: 1,99 m/s²',
      'Radyal ivme a_r = r̈ − r·ω²: −4,36 m/s²',
      'Enine ivme a_θ: 3,55 m/s²',
      'Toplam ivme a: 5,63 m/s²',
    ]);
    expect(new Set(rows({ s: 40 }, true).map(({ value }) => value))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir ve yönleri sözle söyler; kilitliyken ivme ve r̈ söylenmez', () => {
    const say = (patch: Partial<CurvilinearParams>, locked = false) => {
      const { params, q } = stateOf(patch);
      return squash(summaryText(params, q, locked));
    };
    expect(say({ s: 40 })).toBe(
      'Araba düz yolda, yolun 40 m noktasında; sürati 15,0 m/s ve sabit. Toplam ivme 0,00 m/s²: radyal parça sıfır, enine parça sıfır. Radarda uzaklığın ikinci türevi artı 11,25 m/s².',
    );
    expect(say({ s: 110, v: 12, at: -4, axes: 'nt' })).toBe(
      'Araba virajda, yolun 110 m noktasında; sürati 12,0 m/s, azalıyor. Toplam ivme 5,38 m/s²: teğetsel parça geriye 4,00 m/s², normal parça virajın içine 3,60 m/s². Radarda uzaklığın ikinci türevi eksi 4,04 m/s².',
    );
    expect(say({ s: 110, v: 12, at: -4 })).toContain('radyal parça radara doğru 5,32 m/s², enine parça açının azaldığı yöne 0,83 m/s²');
    for (const patch of [{ s: 42 }, { v: 14.5 }, { at: 0.5 }, { axes: 'nt' }] as const) expect(say({ s: 40, ...patch })).not.toBe(say({ s: 40 }));
    expect(say({ s: 40 }, true)).toBe('Araba düz yolda, yolun 40 m noktasında; sürati 15,0 m/s ve sabit.');
    const { params, q } = stateOf({ s: 40 });
    expect(stageLabel(params, q, true)).toMatch(/tahminden sonra görünür\.$/);
    expect(stageLabel(params, q, true)).not.toMatch(/\d|artı|eksi|sıfır/);
    expect(stageLabel(params, q, false)).toContain('Arabanın üstünde ivme oku yok');
    expect(LEGEND).toHaveLength(6);
  });
});
