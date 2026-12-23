import { describe, expect, it } from 'vitest';
import {
  FORCES, PAIR_FORCES, arrowHead, chipShape, circleGeometry, computeLayout, onScene, planeEnd, sceneArrows, toolShape,
  type Arrow, type ForceId, type Layout, type Point,
} from '@/components/sims/merchant/geometry';
import { NAMES, WAITING, crosses, onRim, placeLabels, type Placed, type SceneState } from '@/components/sims/merchant/labels';
import { LEGEND, drawScene } from '@/components/sims/merchant/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/merchant/text';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { merchantSim, type MerchantParams } from '@/lib/sim/merchant.sim';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const RAD = Math.PI / 180;
const OPEN: MerchantParams = { rake: 0, mu: 0.8, depth: 0.5, tau: '400' };
const END: MerchantParams = { ...OPEN, rake: 15 };
const LARGEST: MerchantParams = { rake: -5, mu: 0.9, depth: 0.5, tau: '400' };
const layoutAt = (width: number): Layout => computeLayout(width, stageBoxHeight(STAGES.merchant!, width));
/** Görünümün çizdiği durum, görünümün kendi işlevinden. Beklenen açılar ondan değil, seçilen değerlerden ve tablodan alınır. */
const stateOf = (p: MerchantParams, locked = false): SceneState => sceneState(p, merchantSim.solve({ ...p }), locked);
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 842: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 842];
const steps = (id: 'rake' | 'mu' | 'depth') => {
  const { min, max, step } = merchantSim.range(id, {});
  return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
};
const states: MerchantParams[] = (['200', '300', '400'] as const).flatMap((tau) =>
  steps('rake').flatMap((rake) => steps('mu').flatMap((mu) => steps('depth').map((depth): MerchantParams => ({ rake, mu, depth, tau })))),
);
const segments = (points: readonly Point[]): Array<[Point, Point]> => points.map((point, i) => [point, points[(i + 1) % points.length]!]);
const MEASURES = [dejavuMeasure, narrowMeasure, wideSpacingMeasure];
const namesOf = (labels: readonly Placed[]) => labels.filter(({ id }) => id.startsWith('name-'));
/** Parça boyunca en çok 1 px arayla noktalar */
const along = ([ax, ay]: Point, [bx, by]: Point): Point[] => {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay));
  return Array.from({ length: n + 1 }, (_, i): Point => [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
};
/** Okun gövdesi ve dolu ucunun kenarları, nokta nokta */
const inkOf = (arrow: Arrow) => {
  const [top, left, right] = arrowHead(arrow);
  return { id: arrow.id, shaft: along(arrow.from, arrow.to), head: [...along(top, left), ...along(left, right), ...along(right, top)] };
};
/** Yazının en yakın noktaya uzaklığı; nokta yazının kutusundaysa 0 */
const gapOf = ({ left, right, top, bottom }: Placed['box'], points: readonly Point[]) =>
  points.reduce((least, [x, y]) => Math.min(least, Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))), Infinity);
const lengthOf = ({ from, to }: Arrow) => Math.hypot(to[0] - from[0], to[1] - from[1]);
const direction = ({ from, to }: Arrow) => Math.atan2(to[1] - from[1], to[0] - from[0]);

describe('Merchant görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, sahnedeki oklara, takıma, talaşa ve en büyük daireye binmez, tuvalden taşmaz: %i px', (width) => {
    const l = layoutAt(width);
    const found = new Map<string, string>();
    const inScene = new Set(['tool', 'work', 'depth', 'chipName', 'phi', 'chip']);
    const check = (p: MerchantParams, labels: readonly Placed[], state: SceneState, tag: string) => {
      const hit = (what: string) => found.set(`${tag} ${what}`, JSON.stringify(p));
      const g = circleGeometry(l, state);
      const solids = [...segments(chipShape(state).outline.map((point) => onScene(l, point))), ...segments(toolShape(p.rake * RAD).map((point) => onScene(l, point)))];
      const arrows = state.locked ? [] : sceneArrows(l, state);
      labels.forEach((a, i) => {
        if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) hit(`${a.id} dışarıda`);
        for (const b of labels.slice(i + 1)) if (overlaps(a.box, b.box, 0)) hit(`${a.id} × ${b.id}`);
        if (inScene.has(a.id)) {
          if (a.box.bottom > l.scene.bottom || a.box.right > l.scene.right) hit(`${a.id} sahnenin dışında`);
          for (const { id, from, to } of arrows) if (crosses(a.box, from, to)) hit(`${a.id} × ok ${id}`);
          if (solids.some(([from, to]) => crosses(a.box, from, to))) hit(`${a.id} × çizgi`);
        } else if (!a.id.startsWith('name-') && !a.id.startsWith('waiting') && onRim(a.box, l.center, g.r)) hit(`${a.id} × daire`);
      });
    };
    for (const [m, measure] of MEASURES.entries()) {
      for (let i = (width + m) % 5; i < states.length; i += 5) {
        const state = stateOf(states[i]!);
        check(states[i]!, placeLabels(l, state, measure), state, `${m}`);
      }
      for (const p of [OPEN, END, LARGEST]) check(p, placeLabels(l, stateOf(p), measure), stateOf(p), `${m}`);
      check(OPEN, placeLabels(l, stateOf(OPEN, true), measure), stateOf(OPEN, true), `${m} kilitli`);
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('dairede hiçbir ad bir oka binmez, her adın en yakın oku kendi okudur: bütün t₀, α ve μ değerlerinde, %i px', (width) => {
    const l = layoutAt(width);
    const wrong: string[] = [];
    let [written, wanted] = [0, 0];
    const grid = states.filter(({ tau }) => tau === '400');
    expect(grid).toHaveLength(26 * 11 * 7);
    for (const [m, measure] of MEASURES.entries()) {
      for (const [i, p] of grid.entries()) {
        // Dar yazı tipi ve geniş aralık ızgarayı üçte bir sıklıkta dolaşır; her t₀ yine sınanır.
        if (m > 0 && i % 3 !== m) continue;
        const state = stateOf(p);
        const g = circleGeometry(l, state);
        const inks = g.arrows.map(inkOf);
        const names = namesOf(placeLabels(l, state, measure));
        for (const { id, text, tone, box } of names) {
          const own = gapOf(box, inks.find((ink) => id === `name-${ink.id}`)!.shaft);
          for (const other of inks) {
            const gap = gapOf(box, other.shaft);
            const partner = id !== `name-${other.id}` && NAMES[other.id][1] === tone;
            if (gap === 0 || gapOf(box, other.head) === 0) wrong.push(`${m} ${text}, ${other.id} okunun üstünde: ${JSON.stringify(p)}`);
            else if (gap < own - 1 || (partner && gap <= own)) wrong.push(`${m} ${text}, ${other.id} okunun adı sanılır: ${JSON.stringify(p)}`);
          }
        }
        // Ad, yalnızca okuna temiz yer kalmayınca düşer: 24 px'ten büyük dairede 18 px'ten uzun okların en az %95'i adlıdır.
        written += names.length;
        if (g.r >= 24) wanted += g.arrows.filter((arrow) => lengthOf(arrow) >= 18).length;
      }
    }
    expect(wrong.slice(0, 12)).toEqual([]);
    expect(written / wanted).toBeGreaterThan(0.95);
  });

  it('parça kutudan geçiyorsa biner; yandan geçen, kenara değen ya da köşenin dışından geçen binmez', () => {
    const box = { left: 0, right: 10, top: 0, bottom: 4 };
    const cases: ReadonlyArray<readonly [Point, Point, boolean]> = [
      [[-5, 2], [15, 2], true], [[4, 1], [6, 3], true], [[5, -3], [5, 1], true], [[-2, 1], [3, 6], true],
      [[-5, 6], [15, 6], false], [[-5, 4], [15, 4], false], [[-2, 3], [3, 8], false], [[-6, 2], [-1, 2], false],
    ];
    expect(cases.map(([a, b]) => crosses(box, a, b))).toEqual(cases.map(([, , hit]) => hit));
    expect(cases.map(([a, b]) => crosses(box, b, a))).toEqual(cases.map(([, , hit]) => hit));
  });

  it.each(WIDTHS)('oklar sahnenin, daire bölmesinin içinde; açılışta ve gösteri sonunda yedi ad da yazılır, hiçbiri dairedeki bir oka binmez: %i px', (width) => {
    const l = layoutAt(width);
    const wrong: string[] = [];
    for (const p of states) {
      const state = stateOf(p);
      for (const { id, from, to } of sceneArrows(l, state)) {
        for (const [x, y] of [from, to]) if (x < 0 || x > l.scene.right || y < 0 || y > l.scene.bottom) wrong.push(`${id} ${JSON.stringify(p)}`);
      }
      const g = circleGeometry(l, state);
      if (l.center[0] - g.r < l.pane.left || l.center[0] + g.r > l.pane.right || l.center[1] - g.r < l.pane.top || l.center[1] + g.r > l.pane.bottom) wrong.push(`daire ${JSON.stringify(p)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    for (const p of [OPEN, END]) {
      const inks = circleGeometry(l, stateOf(p)).arrows.map(inkOf);
      for (const measure of MEASURES) {
        const names = namesOf(placeLabels(l, stateOf(p), measure));
        const where = `${width} ${JSON.stringify(p)}`;
        expect(names.map(({ text }) => text).toSorted(), where).toEqual(['F', 'Fc', 'Fn', 'Fs', 'Ft', 'N', 'R']);
        expect(names.filter(({ box }) => inks.some(({ shaft, head }) => gapOf(box, [...shaft, ...head]) === 0)).map(({ text }) => text), where).toEqual([]);
      }
    }
  });

  it('ölçek sabit: her okun boyu kendi kuvvetiyle orantılı; 390 px telefonda gösteri dairenin çapını 60 pikselden çok küçültür', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      for (const arrowsOf of [(p: MerchantParams) => sceneArrows(l, stateOf(p)), (p: MerchantParams) => circleGeometry(l, stateOf(p)).arrows]) {
        const perNewton = [OPEN, END, LARGEST, { rake: 20, mu: 0.4, depth: 0.2, tau: '200' } as const].flatMap((p) => {
          const q = merchantSim.solve({ ...p });
          const arrows = arrowsOf(p);
          expect(arrows.map(({ id }) => id).toSorted()).toEqual([...FORCES].toSorted());
          return arrows.map((a) => lengthOf(a) / (q[a.id] as number));
        });
        for (const value of perNewton) expect(value).toBeCloseTo(perNewton[0]!, 9);
      }
    }
    const diameter = (width: number, p: MerchantParams) => 2 * circleGeometry(layoutAt(width), stateOf(p)).r;
    expect(diameter(330, OPEN) - diameter(330, END)).toBeGreaterThan(60);
    expect(diameter(262, OPEN) - diameter(262, END)).toBeGreaterThan(48);
    expect(diameter(330, END)).toBeGreaterThan(95);
  });
});

interface Shape { kind: 'fill' | 'stroke'; color: string; width: number; dash: number[]; points: Point[] }
interface Arc { x: number; y: number; r: number; from: number; to: number; ccw: boolean; color: string }

/** Çağrıları kaydeden tuval: hangi renkte hangi çizgi, hangi yay, hangi yazı */
function record(state: SceneState, width = 330) {
  const texts: string[] = [];
  const shapes: Shape[] = [];
  const arcs: Arc[] = [];
  let path: Point[] = [];
  let dash: number[] = [];
  const ctx = {
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1,
    measureText: (text: string) => ({ width: text.length * 7 }),
    fillText: (text: string) => texts.push(text.replace(/\s/g, ' ')),
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([x, y]),
    lineTo: (x: number, y: number) => path.push([x, y]),
    setLineDash: (next: number[]) => (dash = next),
    arc(x: number, y: number, r: number, from: number, to: number, ccw = false) {
      arcs.push({ x, y, r, from, to, ccw, color: String(this.strokeStyle) });
    },
    stroke() {
      if (path.length > 0) shapes.push({ kind: 'stroke', color: String(this.strokeStyle), width: this.lineWidth, dash, points: path });
    },
    fill() {
      if (path.length > 0) shapes.push({ kind: 'fill', color: String(this.fillStyle), width: 0, dash, points: path });
    },
  };
  const noop = () => undefined;
  const proxy = new Proxy(ctx, { get: (target, key) => (key in target ? (target as never)[key] : noop) });
  const theme = { text: '#ffffff', muted: '#aaaaaa', border: '#333333', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', mark: '#ff00aa' } as Theme;
  const layout = layoutAt(width);
  drawScene(proxy as unknown as CanvasRenderingContext2D, layout, state, theme);
  return { texts, shapes, arcs, layout };
}
/** Çizilen okların uçları: dolu üçgenin ilk köşesi */
const heads = (shapes: readonly Shape[], color: string) => shapes.filter((s) => s.kind === 'fill' && s.color === color && s.points.length === 3).map((s) => s.points[0]!);
const near = (a: Point, b: Point, tolerance = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tolerance;
const COLORS: Readonly<Record<ForceId, string>> = {
  resultant: '#ffffff', cutting: '#0000ff', thrust: '#0000ff', shear: '#ff8800', planeNormal: '#ff8800', friction: '#00ff00', normal: '#00ff00',
};

describe('Merchant görünümü: çizim modelin söylediğini söyler', () => {
  const SAMPLES: readonly MerchantParams[] = [OPEN, END, LARGEST, { rake: 20, mu: 0.4, depth: 0.5, tau: '400' }, { rake: 8, mu: 0.65, depth: 0.35, tau: '300' }];

  it('kayma düzlemi kesici kenardan yüzeye φ ile çıkar; φ yayı kesme yönünden düzleme açılır; büyük φ kısa düzlem demektir', () => {
    const planes = SAMPLES.map((p) => {
      const { shapes, arcs, layout: l } = record(stateOf(p));
      const phi = (merchantSim.solve({ ...p }).phi as number) * RAD;
      const plane = shapes.find((s) => s.kind === 'stroke' && s.color === '#ff8800' && s.points.length === 2 && near(s.points[0]!, l.tip))!;
      const [from, to] = plane.points as [Point, Point];
      // Sola ve yukarı: takım sola keser.
      expect(Math.atan2(from[1] - to[1], from[0] - to[0])).toBeCloseTo(phi, 9);
      expect(from[1] - to[1]).toBeCloseTo(p.depth * l.mm, 9);
      const [arc] = arcs.filter((a) => a.color === '#ff00aa');
      expect([arc!.x, arc!.y, arc!.from, arc!.ccw]).toEqual([...l.tip, Math.PI, false]);
      expect(arc!.to - arc!.from).toBeCloseTo(phi, 9);
      // Yayın bittiği yer düzlemin üstünde.
      expect(near([arc!.x + arc!.r * Math.cos(arc!.to), arc!.y + arc!.r * Math.sin(arc!.to)], [from[0] - arc!.r * Math.cos(phi), from[1] - arc!.r * Math.sin(phi)])).toBe(true);
      return { phi, depth: p.depth, length: Math.hypot(to[0] - from[0], to[1] - from[1]) };
    });
    const thick = planes.filter(({ depth }) => depth === 0.5).toSorted((a, b) => a.phi - b.phi);
    expect(thick.length).toBeGreaterThan(3);
    thick.slice(1).forEach((plane, i) => expect(plane.length).toBeLessThan(thick[i]!.length));
  });

  it('talaşın iki yüzü arası modelin talaş kalınlığıdır; dilimler kayma düzlemine paralel doğar; talaş takımdan uzağa, sola kıvrılır', () => {
    for (const p of SAMPLES) {
      const state = stateOf(p);
      const q = merchantSim.solve({ ...p });
      const [thickness, phi, rake] = [q.chip as number, (q.phi as number) * RAD, p.rake * RAD];
      const [d, m] = [[-Math.sin(rake), Math.cos(rake)], [Math.cos(rake), Math.sin(rake)]] as const;
      const { outline, lamellae } = chipShape(state);
      // İlk nokta kesici kenar, son nokta düzlemin yüzeydeki ucu: aralarındaki dik uzaklık t_c.
      expect(outline[0]).toEqual([0, 0]);
      const last = outline.at(-1)!;
      const end = planeEnd(state);
      expect(near(last, end)).toBe(true);
      expect(last[0] * m[0] + last[1] * m[1]).toBeCloseTo(thickness, 9);
      const [first] = lamellae;
      const [a, b] = [first![0]!, first!.at(-1)!];
      // İlk dilim takım yüzünden başlar; düz bölgede kaldığı sürece düzleme paraleldir.
      expect(a[0] * m[0] + a[1] * m[1]).toBeCloseTo(0, 9);
      expect(a[0] * d[0] + a[1] * d[1]).toBeGreaterThan(0);
      expect(Math.atan2(first![1]![1] - a[1], first![1]![0] - a[0])).toBeCloseTo(phi, 6);
      expect(b[0]).toBeGreaterThan(a[0]);
      // x kesme yönünde (sola) artar: talaşın en soldaki noktası düzlemin ucundan ileride.
      expect(Math.max(...outline.map(([x]) => x))).toBeGreaterThan(end[0]);
    }
  });

  it('takım yüzü seçilen talaş açısı kadar yatık çizilir: artı açıda geriye, eksi açıda öne', () => {
    for (const rake of [-5, 0, 8, 15, 20]) {
      const { shapes, layout: l } = record(stateOf({ ...OPEN, rake }));
      const [tip, top] = shapes.find((s) => s.kind === 'fill' && s.color === '#111111')!.points as [Point, Point];
      expect(near(tip, l.tip)).toBe(true);
      // Ekranda sağa kayma: geriye yatık yüz.
      expect(Math.atan2(top[0] - tip[0], tip[1] - top[1]) / RAD).toBeCloseTo(rake, 9);
    }
  });

  it('dairede üç dik köşe de çemberin üstünde ve R bir çap; aynı kuvvet sahnede ve dairede aynı yöne bakar, aynı renktedir', () => {
    for (const p of SAMPLES) {
      const state = stateOf(p);
      const { shapes, arcs, layout: l } = record(state);
      const g = circleGeometry(l, state);
      const [circle, ...more] = arcs.filter((a) => Math.abs(a.to - a.from) > 6);
      expect(more).toEqual([]);
      const onCircle = ([x, y]: Point) => Math.abs(Math.hypot(x - circle!.x, y - circle!.y) - circle!.r);
      const byId = new Map(g.arrows.map((a) => [a.id, a]));
      const r = byId.get('resultant')!;
      expect(lengthOf(r)).toBeCloseTo(2 * circle!.r, 9);
      expect(near([(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2], [circle!.x, circle!.y])).toBe(true);
      for (const [first, second] of Object.values(PAIR_FORCES)) {
        const [a, b] = [byId.get(first)!, byId.get(second)!];
        // İlk parça R'nin kuyruğundan çıkar, ikincisi R'nin ucuna varır; köşe çemberde ve diktir.
        expect([near(a.from, r.from), near(a.to, b.from), near(b.to, r.to)]).toEqual([true, true, true]);
        expect(onCircle(a.to)).toBeLessThan(1e-6);
        expect(Math.abs(Math.cos(direction(a) - direction(b)))).toBeLessThan(1e-6);
      }
      for (const arrow of [...sceneArrows(l, state), ...g.arrows]) {
        if (lengthOf(arrow) < 0.5) continue;
        expect(heads(shapes, COLORS[arrow.id]).some((head) => near(head, arrow.to)), `${arrow.id} ${JSON.stringify(p)}`).toBe(true);
        expect(Math.cos(direction(arrow) - direction(byId.get(arrow.id)!))).toBeCloseTo(1, 9);
      }
    }
  });

  it('yönler: Fc sola, Ft aşağı, Fs düzlem boyunca yukarı, F takım yüzünden aşağı; R\'nin doğrusu kayma düzleminin ortasından geçer', () => {
    for (const p of SAMPLES) {
      const state = stateOf(p);
      const l = layoutAt(842);
      const arrows = Object.fromEntries(sceneArrows(l, state).map((a) => [a.id, a])) as Record<ForceId, Arrow>;
      const unit = (a: Arrow) => [(a.to[0] - a.from[0]) / lengthOf(a), (a.to[1] - a.from[1]) / lengthOf(a)] as const;
      const close = (a: Arrow, x: number, y: number) => {
        expect(unit(a)[0]).toBeCloseTo(x, 9);
        expect(unit(a)[1]).toBeCloseTo(y, 9);
      };
      const [phi, rake] = [(merchantSim.solve({ ...p }).phi as number) * RAD, p.rake * RAD];
      close(arrows.cutting, -1, 0);
      close(arrows.thrust, 0, 1);
      close(arrows.shear, -Math.cos(phi), -Math.sin(phi));
      close(arrows.planeNormal, -Math.sin(phi), Math.cos(phi));
      close(arrows.friction, -Math.sin(rake), Math.cos(rake));
      close(arrows.normal, -Math.cos(rake), -Math.sin(rake));
      // Fs ve Fn düzlemin ortasından çıkar; R takım yüzünden çıkar ve aynı noktaya yönelir.
      const [ex, ey] = planeEnd(state);
      const middle = onScene(l, [ex / 2, ey / 2]);
      expect(near(arrows.shear.from, middle)).toBe(true);
      const { from } = arrows.resultant;
      const [ux, uy] = unit(arrows.resultant);
      expect(Math.abs((middle[0] - from[0]) * uy - (middle[1] - from[1]) * ux)).toBeLessThan(1e-6);
      expect([near(arrows.friction.from, from), near(arrows.normal.from, from)]).toEqual([true, true]);
    }
  });

  it('kilitliyken kuvvet, daire ve değer ne çizilir ne yazılır; kapıdan sonra hepsi gelir', () => {
    const q = merchantSim.solve({ ...OPEN });
    const locked = record(stateOf(OPEN, true));
    for (const color of ['#0000ff', '#00ff00', '#ffffff', '#ff8800']) expect(heads(locked.shapes, color)).toEqual([]);
    expect(locked.arcs.filter((a) => Math.abs(a.to - a.from) > 6)).toEqual([]);
    expect(locked.texts).toEqual(['takım', 'iş parçası', 't₀', 'talaş', ...WAITING]);
    expect(readoutRows(q, true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(q, true)).not.toMatch(/\d/);
    const open = record(stateOf(OPEN));
    expect(open.texts).toEqual(expect.arrayContaining(['φ = 25,7°', 'tc = 1,04 mm', 'Fc = 2497 N', 'R = 3197 N', ...Object.values(NAMES).map(([text]) => text)]));
    expect(heads(open.shapes, '#ffffff')).toHaveLength(2);
    expect(LEGEND).toHaveLength(4);
  });

  it('tablo gösteri sonunda her kuvveti kendi adı, simgesi ve sayısıyla yazar; dairedeki adlar tablonun simgeleridir', () => {
    // Elle: φ = 45° + 15°/2 − 38,66°/2 = 33,17°; R = τ·t₀·w/sin²φ = 600 N/0,2993 = 2004 N; β − α = 23,66°.
    // Fc = R cos 23,66°, Ft = R sin 23,66°; Fs = 600 N/sin φ, Fn = R cos φ; F = R sin β, N = R cos β.
    const rows = readoutRows(merchantSim.solve({ ...END }), false);
    expect(rows.map(({ label, symbol, value }) => `${label} ${symbol} ${value}`.replace(/\s/g, ' '))).toEqual([
      'Kesme kuvveti Fc 1836 N',
      'İtme kuvveti Ft 804 N',
      'Kayma kuvveti Fs 1097 N',
      'Kayma düzlemine dik kuvvet Fn 1678 N',
      'Sürtünme kuvveti F 1252 N',
      'Takım yüzüne dik kuvvet N 1565 N',
      'Bileşke (dairenin çapı) R 2004 N',
      'Kayma açısı φ 33,2°',
      'Talaş kalınlığı tc 0,87 mm',
      'Talaş oranı r 0,58',
    ]);
    expect(FORCES.map((id) => [id, NAMES[id][0]])).toEqual(FORCES.map((id) => [id, rows.find((row) => row.id === id)!.symbol]));
  });

  it('özet her kontrolle değişir; tuvaldeki değerler tablonunkidir; eksi talaş açısı sözle okunur', () => {
    const said = (p: MerchantParams) => summaryText(merchantSim.solve({ ...p }));
    for (const change of [{ rake: 14 }, { mu: 0.75 }, { depth: 0.45 }, { tau: '300' }] as const) expect(said({ ...END, ...change })).not.toBe(said(END));
    const q = merchantSim.solve({ ...END });
    const rows = new Map(readoutRows(q, false).map((row) => [row.id, row.value]));
    const drawn = stateOf(END);
    expect([drawn.phi, drawn.chip, drawn.cutting, drawn.resultant]).toEqual([`φ = ${rows.get('phi')}`, `tc = ${rows.get('chip')}`, `Fc = ${rows.get('cutting')}`, `R = ${rows.get('resultant')}`]);
    expect(stageLabel(q, false)).toContain(rows.get('resultant')!);
  });
});
